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

  /* who is writing (writerOf_) */
  FIREBASE_WEB_KEY: opt(),      // the apps' public web key — lets Google say whose ID token it is
  FIREBASE_PROJECT_ID: z.string().default('price-research-48ff3'),
  AUTH_ALWAYS_ALLOW: opt(),     // comma-separated emails accepted without a perms/<email> record (Code.gs has one)

  /* Supabase (schema sellora) */
  SUPABASE_URL: opt(),
  SUPABASE_SERVICE_KEY: opt(),

  /* Amazon SP-API, per brand (SP = Ridhi, CPC) — Step 1 never uses them: the Amazon client is a stub */
  SP_CLIENT_ID: opt(), SP_CLIENT_SECRET: opt(), SP_REFRESH_TOKEN: opt(),
  CPC_CLIENT_ID: opt(), CPC_CLIENT_SECRET: opt(), CPC_REFRESH_TOKEN: opt(),
  SP_REGION: z.enum(['na', 'eu', 'fe']).default('na'),
  SP_MARKETPLACE_ID: z.string().default('ATVPDKIKX0DER'),

  /* Amazon Ads API, per brand — Step 1 never uses them: the Ads login is a stub */
  SP_ADS_CLIENT_ID: opt(), SP_ADS_CLIENT_SECRET: opt(), SP_ADS_REFRESH_TOKEN: opt(),
  CPC_ADS_CLIENT_ID: opt(), CPC_ADS_CLIENT_SECRET: opt(), CPC_ADS_REFRESH_TOKEN: opt(),

  /* tools/parity.ts only */
  APPS_SCRIPT_URL: opt(),
});

export type Config = z.infer<typeof ENV_SCHEMA>;

/** Names whose VALUES are secret. The rest are settings (safe to show). */
export const SECRET_NAMES = [
  'API_KEY', 'WRITE_KEY', 'FIREBASE_WEB_KEY', 'SUPABASE_SERVICE_KEY',
  'SP_CLIENT_ID', 'SP_CLIENT_SECRET', 'SP_REFRESH_TOKEN', 'CPC_CLIENT_ID', 'CPC_CLIENT_SECRET', 'CPC_REFRESH_TOKEN',
  'SP_ADS_CLIENT_ID', 'SP_ADS_CLIENT_SECRET', 'SP_ADS_REFRESH_TOKEN', 'CPC_ADS_CLIENT_ID', 'CPC_ADS_CLIENT_SECRET', 'CPC_ADS_REFRESH_TOKEN',
] as const;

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
  return r.data;
}

/** For logs and /health: which names are set. Values are never included. */
export function describeConfig(cfg: Config): Record<string, 'set' | 'not set'> {
  const out: Record<string, 'set' | 'not set'> = {};
  for (const name of SECRET_NAMES) out[name] = cfg[name] ? 'set' : 'not set';
  out.SUPABASE_URL = cfg.SUPABASE_URL ? 'set' : 'not set';
  return out;
}

export const corsOrigins = (cfg: Config) => cfg.CORS_ORIGINS.split(',').map(s => s.trim()).filter(Boolean);
