/* ALL SETTINGS COME FROM THE ENVIRONMENT, checked once at start (zod). No key is ever written in code or in a file in git:
 * locally they sit in .env (git-ignored; copy .env.example), on a server in its secret store.
 *
 * Names match Apps Script's Script Properties where the thing is the same (API_KEY, WRITE_KEY, REQUIRE_SIGNIN,
 * FIREBASE_WEB_KEY, SP_*, CPC_*), so a value can be copied one for one when a route moves.
 *
 * NEVER LOG A VALUE: describeConfig() says only which names are set. */
import { z } from 'zod';

/* An empty string (docker compose's "${NAME:-}") counts as not set. */
const opt = () => z.preprocess(v => (typeof v === 'string' && v.trim() === '' ? undefined : v), z.string().min(1).optional());
const flag = (dflt: '0' | '1') => z.preprocess(v => (typeof v === 'string' && v.trim() === '' ? undefined : v), z.enum(['0', '1']).default(dflt));

export const ENV_SCHEMA = z.object({
  /* the server */
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  HOST: z.string().default('0.0.0.0'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  /* who may call from a browser: comma-separated origins, e.g. http://localhost:8081,https://price-research-48ff3.web.app */
  CORS_ORIGINS: z.string().default('http://localhost:8081,http://localhost:8080'),

  /* the same door as Code.gs */
  API_KEY: opt(),               // ?key= on every GET (Script Property API_KEY)
  WRITE_KEY: opt(),             // key on every POST; falls back to API_KEY while unset (Script Property WRITE_KEY)
  REQUIRE_SIGNIN: flag('0'),    // 1 = a POST without a valid signed-in person is refused (Script Property REQUIRE_SIGNIN)
  DEBUG_ROUTES: flag('0'),      // 1 = diagnostic GET routes allowed (Script Property DEBUG_ROUTES)

  /* PROVIDERS (docs/providers.md): where the data lives and who checks a sign-in. Chosen here only; the modules never know. */
  DATA_PROVIDER: z.preprocess(v => (typeof v === 'string' && v.trim() === '' ? undefined : v), z.enum(['supabase', 'memory']).default('supabase')),
  AUTH_PROVIDER: z.preprocess(v => (typeof v === 'string' && v.trim() === '' ? undefined : v), z.enum(['firebase', 'supabase', 'none']).default('firebase')),

  /* who is writing (writerOf_) */
  FIREBASE_WEB_KEY: opt(),      // the apps' public web key — lets Google say whose ID token it is
  FIREBASE_PROJECT_ID: z.string().default('price-research-48ff3'),
  AUTH_ALWAYS_ALLOW: opt(),     // comma-separated emails accepted without a perms/<email> record (Code.gs has one)

  /* Supabase (schema sellora) */
  SUPABASE_URL: opt(),
  SUPABASE_SERVICE_KEY: opt(),

  /* THE THREE SWITCHES — all 0 unless set. Only the live server ever sets them to 1. */
  AMAZON_WRITES: flag('0'),     // 1 = calls that CHANGE Amazon (listing patch / put, feeds, Ads changes) are sent
  MAIL_OUT: flag('0'),          // 1 = mails are really sent (0 = written to the log only)
  /* A switch of its own (24 Dec 2026): with MAIL_OUT = 0, 1 still sends ONE kind of mail, "a job failed", to ALERT_TO (core/jobs/job-mails.ts). */
  JOB_MAILS: flag('0'),
  TIMERS: flag('0'),            // 1 = scheduled jobs run on their own (0 = only by hand: npm run mirror …)
  /* 17 Dec 2026: with TIMERS = 0, these jobs ONLY still run on their own schedule. Allowed: cacheMirror (Apps Script's caches
   * → sellora.cache_doc every 15 min; reads Apps Script only) and jobRunsTrim (daily). Nothing else may be named: a job that
   * calls Amazon, mails or copies the ERP needs TIMERS = 1. Comma-separated; not set = none. */
  TIMERS_ONLY: z.preprocess(v => (typeof v === 'string' && v.trim() === '' ? undefined : v),
    z.string().regex(/^\s*(cacheMirror|jobRunsTrim)\s*(,\s*(cacheMirror|jobRunsTrim)\s*)*$/,
      'TIMERS_ONLY may only name cacheMirror and jobRunsTrim (comma-separated)').optional()),
  /* Taking turns at Amazon's SP-API (core/amazon/gateway.ts): off = as without it; measure = nothing waits, each call's row in
   * sellora.amazon_calls says how long it would have waited; on = calls wait their turn, people's clicks first, 60 s at most. */
  AMAZON_LIMITER: z.preprocess(v => (typeof v === 'string' && v.trim() === '' ? undefined : typeof v === 'string' ? v.trim().toLowerCase() : v),
    z.enum(['off', 'measure', 'on']).default('measure')),
  /* How many days of sellora.job_runs the daily trim keeps (core/jobs/job-runs-trim.ts). Not set = 30; a whole number, 7 or more. */
  JOB_RUNS_KEEP_DAYS: opt(),
  /* Apps Script's script time zone (appsscript.json): job schedules and Session.getScriptTimeZone() */
  SCRIPT_TZ: z.string().default('Asia/Kolkata'),

  /* Amazon SP-API, per brand (SP = Ridhi, CPC) — SpApi.gs reads <brand>_CLIENT_ID … the same way */
  SP_CLIENT_ID: opt(), SP_CLIENT_SECRET: opt(), SP_REFRESH_TOKEN: opt(),
  CPC_CLIENT_ID: opt(), CPC_CLIENT_SECRET: opt(), CPC_REFRESH_TOKEN: opt(),
  SP_REGION: opt(), CPC_REGION: opt(),                 // na | eu | fe; not set = na (spHost_)
  SP_MARKETPLACE_ID: opt(), CPC_MARKETPLACE_ID: opt(), // not set = ATVPDKIKX0DER (marketplaceId_)
  SP_SELLER_ID: opt(), CPC_SELLER_ID: opt(),           // not set = asked of Amazon once and kept in job_cursor (limgSeller_)

  /* Amazon Ads API, per brand — AdsApi.gs reads <brand>_ADS_* the same way */
  SP_ADS_CLIENT_ID: opt(), SP_ADS_CLIENT_SECRET: opt(), SP_ADS_REFRESH_TOKEN: opt(),
  CPC_ADS_CLIENT_ID: opt(), CPC_ADS_CLIENT_SECRET: opt(), CPC_ADS_REFRESH_TOKEN: opt(),
  SP_ADS_REGION: opt(), CPC_ADS_REGION: opt(),         // not set = <brand>_REGION, then na (adsHost_)
  SP_ADS_PROFILE_ID: opt(), CPC_ADS_PROFILE_ID: opt(), // not set = found from /v2/profiles (adsProfileId_)
  SP_ADS_COUNTRY: opt(), CPC_ADS_COUNTRY: opt(),       // not set = US

  /* Other outside services (used by the module batches; listed now so every name is in one place) */
  CLAUDE_API_KEY: opt(), DD_API_KEY: opt(), META_TOKEN: opt(), SHOPIFY_TOKEN: opt(), CPC_SHOPIFY_TOKEN: opt(),
  AI_MONTH_LIMIT_USD: opt(),    // Claude spend cap per month for THIS environment (test: small); not set = $50 (SalesAI.gs)
  AI_MODEL: opt(),              // ai:ask writing tasks' model (ListingAI.gs); not set = claude-sonnet-5-5
  AI_MODEL_FAST: opt(),         // ai:ask quick tasks' model; not set = claude-haiku-5-5
  AI_MODEL_PLAN: opt(),         // POST ai:plan's own model (ListingAI.gs aiPlan_, batch 8); not set = AI_MODEL_FAST, then claude-haiku-5-5
  AI_FALLBACK: opt(),           // '1' = Anthropic's server-side refusal fallback on Sonnet / Opus (off by default)
  /* Shopify (batch 5, Shopify.gs — READ-ONLY here: core/shopify/shopify.ts): the store's address, Ridhi's and CPC's.
   * "mystore.myshopify.com" (the admin.shopify.com URL is also understood). Settings, not secrets. */
  SHOPIFY_STORE: opt(), CPC_SHOPIFY_STORE: opt(),
  /* Meta ads on Live vs Last Year (batch 5, SalesLive.gs liveMeta_ — READ-ONLY: core/meta/graph.ts). "act_123…" or the
   * number; not set = the page shows "not configured". META_API_VERSION not set = v23.0. Settings, not secrets. */
  META_AD_ACCOUNT: opt(), CPC_META_AD_ACCOUNT: opt(), META_API_VERSION: opt(),

  /* Mail (MailApp) — used only when MAIL_OUT or JOB_MAILS is 1. SMTP_PORT not set = 587 (core/gas/smtp.ts) */
  SMTP_HOST: opt(), SMTP_PORT: opt(), SMTP_USER: opt(), SMTP_PASS: opt(), MAIL_FROM: opt(),
  ALERT_TO: opt(),              // job-failure mails (Notifications.gs jobAlert_); not set = MAIL_FROM

  /* Files (DriveApp → Supabase Storage) */
  STORAGE_BUCKET: z.string().default('listing-images'),

  /* Which version is running (GET /version): set when the image is built (Dockerfile build args), never by hand */
  SELLORA_COMMIT: opt(),        // the git commit the image was built from
  SELLORA_BUILT_AT: opt(),      // when it was built (ISO time)

  /* Orders, catalog + stock: copied every hour from the FabriCrush Inventory documents through the ERP team's endpoint
   * ERP_SYNC (docs/erp-sync-endpoint-2026-12-10.md; READ-ONLY — core/erp/sync-docs.ts). `none` = that part is not copied.
   * The readers never know the source. Other sources (12 Dec, the hybrid plan) plug in through core/jobs/sources.ts:
   *   amazon  Sellora asks Amazon itself (orders, catalog, stock)
   *   repl    the Replenish snapshot (repl/replrows in core.fs_docs) — a BRIDGE for catalog + stock until `amazon` is built
   * A source that is not built yet leaves the copy out, with the name (never fatal). */
  ORDERS_SOURCE: z.preprocess(v => (typeof v === 'string' && v.trim() === '' ? undefined : v), z.enum(['erp-sync', 'none', 'amazon']).default('erp-sync')),
  CATALOG_SOURCE: z.preprocess(v => (typeof v === 'string' && v.trim() === '' ? undefined : v), z.enum(['erp-sync', 'none', 'repl', 'amazon']).default('erp-sync')),
  STOCK_SOURCE: z.preprocess(v => (typeof v === 'string' && v.trim() === '' ? undefined : v), z.enum(['erp-sync', 'none', 'repl', 'amazon']).default('erp-sync')),
  /* STOCK_SOURCE=amazon: the ERP's meta/settings for the stock's selling months and Air / Sea plan, e.g.
   * "air=15,sea=80,awd=7,cutoff=20" (transit days, cutoff day). Empty or a part missing = the ERP's defaults (those). */
  AMAZON_STOCK_SETTINGS: opt(),
  /* Where the screens' search terms (Amazon's hidden generic_keyword) come from (17 Dec 2026, modules/listing/st-dd.ts):
   *   legacy    today's rules on every screen; the st:* routes make no DataDive call (the default, until checked)
   *   datadive  the product's DataDive niche (read only); no niche or DataDive down → today's rules, said on the screen
   * `sellora keywords` shows the DataDive answer whatever this says. */
  SEARCH_TERMS_SOURCE: z.preprocess(v => (typeof v === 'string' && v.trim() === '' ? undefined : v), z.enum(['legacy', 'datadive']).default('legacy')),
  /* A wrong value here never stops the backend: only the ERP copy is left out, with the NAME (UNUSABLE below). */
  ERP_SYNC_URL: opt(),          // the endpoint's base, ending in /erp-sync (TEST on the test server, LIVE on live)
  ERP_SYNC_TOKEN: opt(),        // Sellora's own token for it: only in the Authorization header (core/erp/sync-docs.ts)

  /* The old backend: tools/parity.ts and the cache mirror read it (GET ?cache= only) */
  APPS_SCRIPT_URL: opt(),
  MIRROR_SKIP: opt(),           // comma-separated cache names the mirror must leave alone (their writer runs here now)
});

export type Config = z.infer<typeof ENV_SCHEMA>;

/** Names whose VALUES are secret. The rest are settings (safe to show). */
export const SECRET_NAMES = [
  'API_KEY', 'WRITE_KEY', 'FIREBASE_WEB_KEY', 'SUPABASE_SERVICE_KEY',
  'SP_CLIENT_ID', 'SP_CLIENT_SECRET', 'SP_REFRESH_TOKEN', 'CPC_CLIENT_ID', 'CPC_CLIENT_SECRET', 'CPC_REFRESH_TOKEN',
  'SP_ADS_CLIENT_ID', 'SP_ADS_CLIENT_SECRET', 'SP_ADS_REFRESH_TOKEN', 'CPC_ADS_CLIENT_ID', 'CPC_ADS_CLIENT_SECRET', 'CPC_ADS_REFRESH_TOKEN',
  'CLAUDE_API_KEY', 'DD_API_KEY', 'META_TOKEN', 'SHOPIFY_TOKEN', 'CPC_SHOPIFY_TOKEN', 'SMTP_PASS', 'ERP_SYNC_TOKEN',
] as const;

/** The values of the settings above that are set (a mail's text is searched for them: core/jobs/mail-text.ts). Never log this. */
export const secretValues = (cfg: Config): string[] => SECRET_NAMES.map(n => cfg[n] ?? '').filter(v => v.length >= 6);

/** Are mails about jobs sent here? */
export const jobMailsOn = (cfg: Pick<Config, 'MAIL_OUT' | 'JOB_MAILS'>): boolean => cfg.MAIL_OUT === '1' || cfg.JOB_MAILS === '1';
export const MAIL_PART = 'mail (only when MAIL_OUT or JOB_MAILS is 1)';
export const ERP_COPY_PART = 'the orders, catalog + stock copy (reads the ERP)';

/** What each part of the backend needs. A part whose names are missing is SKIPPED (and says which names), never fatal. */
export const NEEDS: Record<string, (cfg: Config) => (keyof Config)[]> = {
  'the door (every GET)': () => ['API_KEY'],
  'who is writing (POST sign-in check)': cfg => (cfg.AUTH_PROVIDER === 'firebase' ? ['FIREBASE_WEB_KEY']
    : cfg.AUTH_PROVIDER === 'supabase' ? ['SUPABASE_URL', 'SUPABASE_SERVICE_KEY'] : []),
  'the database (cache, state, job log)': cfg => (cfg.DATA_PROVIDER === 'supabase' ? ['SUPABASE_URL', 'SUPABASE_SERVICE_KEY'] : []),
  'Amazon SP-API, Ridhi (SP)': () => ['SP_CLIENT_ID', 'SP_CLIENT_SECRET', 'SP_REFRESH_TOKEN'],
  'Amazon SP-API, CPC': () => ['CPC_CLIENT_ID', 'CPC_CLIENT_SECRET', 'CPC_REFRESH_TOKEN'],
  'Amazon Ads, Ridhi (SP)': () => ['SP_ADS_CLIENT_ID', 'SP_ADS_CLIENT_SECRET', 'SP_ADS_REFRESH_TOKEN'],
  'Amazon Ads, CPC': () => ['CPC_ADS_CLIENT_ID', 'CPC_ADS_CLIENT_SECRET', 'CPC_ADS_REFRESH_TOKEN'],
  'the cache mirror (reads old Apps Script)': () => ['APPS_SCRIPT_URL', 'API_KEY', 'SUPABASE_URL', 'SUPABASE_SERVICE_KEY'],
  [ERP_COPY_PART]: cfg => (cfg.ORDERS_SOURCE === 'none' && cfg.CATALOG_SOURCE === 'none' && cfg.STOCK_SOURCE === 'none' ? []
    : [...([cfg.ORDERS_SOURCE, cfg.CATALOG_SOURCE, cfg.STOCK_SOURCE].includes('erp-sync') ? ['ERP_SYNC_URL', 'ERP_SYNC_TOKEN'] as const : []),
      ...(cfg.DATA_PROVIDER === 'supabase' ? ['SUPABASE_URL', 'SUPABASE_SERVICE_KEY'] as const : [])]),
  [MAIL_PART]: cfg => (jobMailsOn(cfg) ? ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS', 'MAIL_FROM'] : []),
};

/** The endpoint's base from ERP_SYNC_URL (no slash at the end), or null when it cannot be used: it must be https, with
 *  no login, question mark or # in it, and end in /erp-sync. */
export function erpSyncBase(url: string | undefined): string | null {
  let u: URL;
  try { u = new URL(String(url ?? '').trim()); } catch { return null; }
  const path = u.pathname.replace(/\/+$/, '');
  if (u.protocol !== 'https:' || u.username || u.password || u.search || u.hash || !path.endsWith('/erp-sync')) return null;
  return u.origin + path;
}

/** A name that is SET but cannot be used: why (never the value). Such a name counts as missing for its part — the part is
 *  left out and /health lists the name with the reason; the backend still starts. */
export const UNUSABLE: Partial<Record<keyof Config, (cfg: Config) => string | null>> = {
  ERP_SYNC_URL: cfg => (erpSyncBase(cfg.ERP_SYNC_URL) ? null : 'set, but not usable: it must be https and end in /erp-sync'),
  ERP_SYNC_TOKEN: cfg => (/^[\x21-\x7e]{1,4096}$/.test(cfg.ERP_SYNC_TOKEN ?? '') ? null : 'set, but not usable: a space or a character a header cannot carry'),
};

/** One part: the names it needs that are not set, or set but unusable ("NAME (why)"). Names only, never values. */
export function missingFor(cfg: Config, part: string): string[] {
  const need = NEEDS[part];
  if (!need) return [];
  return need(cfg).flatMap(n => {
    if (!cfg[n]) return [String(n)];
    const why = UNUSABLE[n]?.(cfg);
    return why ? [`${String(n)} (${why})`] : [];
  });
}

/** Per part: the names it needs that are not set (or not usable). Parts with nothing missing are left out. Never values. */
export function missingNames(cfg: Config): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const part of Object.keys(NEEDS)) {
    const miss = missingFor(cfg, part);
    if (miss.length) out[part] = miss;
  }
  return out;
}

export class ConfigError extends Error {
  readonly problems: string[];
  constructor(problems: string[]) {
    super('Settings are not valid: ' + problems.join('; '));
    this.name = 'ConfigError';
    this.problems = problems;
  }
}

/** Read and check the settings. A bad one stops the start, naming the setting — never its value. */
export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  /* an empty value (docker compose's "${NAME:-}", a blank line in .env) counts as not set, so its default applies */
  const given = Object.fromEntries(Object.entries(env).filter(([, v]) => typeof v === 'string' && v.trim() !== ''));
  const r = ENV_SCHEMA.safeParse(given);
  if (!r.success) throw new ConfigError(r.error.issues.map(i => `${i.path.join('.') || '(settings)'}: ${i.message}`));
  if (r.data.DATA_PROVIDER === 'memory' && r.data.NODE_ENV === 'production')
    throw new ConfigError(['DATA_PROVIDER: memory keeps nothing after a restart — for a PC or tests only, never with NODE_ENV=production']);
  return r.data;
}

/** For logs and /health: which names are set. Values are never included. */
export function describeConfig(cfg: Config): Record<string, 'set' | 'not set'> {
  const out: Record<string, 'set' | 'not set'> = {};
  for (const name of SECRET_NAMES) out[name] = cfg[name] ? 'set' : 'not set';
  out.SUPABASE_URL = cfg.SUPABASE_URL ? 'set' : 'not set';
  return out;
}

/** Which providers are in use, for the start-up log and /health. */
export const providers = (cfg: Config) => ({ DATA_PROVIDER: cfg.DATA_PROVIDER, AUTH_PROVIDER: cfg.AUTH_PROVIDER });

/** The three switches, for the start-up log and /health. */
export const switches = (cfg: Config) => ({ AMAZON_WRITES: cfg.AMAZON_WRITES, MAIL_OUT: cfg.MAIL_OUT, TIMERS: cfg.TIMERS });
/** TIMERS_ONLY as a list (only the two allowed names can be in it: the setting is checked when read). */
export const timersOnlyOf = (cfg: Config): string[] => (cfg.TIMERS_ONLY ?? '').split(',').map(s => s.trim()).filter(Boolean);

export const corsOrigins = (cfg: Config) => cfg.CORS_ORIGINS.split(',').map(s => s.trim()).filter(Boolean);
