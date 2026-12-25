/* EVERYTHING A ROUTE OR A JOB USES, built once from the settings: the Apps Script services in Node (core/gas), the Amazon
 * clients, the job runner. Routes get it as ctx.services; jobs get it when they are made.
 *
 * A MISSING SETTING NEVER STOPS THE BACKEND: the part that needs it is left out (null) and `missing` names what is not set.
 * Using a part that is left out throws a clear "… is not set up on this backend (not set: NAME, NAME)." — never a value.
 * Tests pass `overrides` (memory stores, a fake fetch): no test reaches Amazon, Supabase or a mail server.
 *
 * PROVIDERS (docs/providers.md) — THE ONE PLACE THAT CHOOSES: every store comes from DATA_PROVIDER (core/data/stores.ts),
 * the sign-in check from AUTH_PROVIDER (core/auth/who-is.ts). Routes and jobs only see the store interfaces and whoIs. */
import type { Logger } from 'pino';
import { jobMailsOn, missingNames, NEEDS, type Config } from './config/env.ts';
import { createDb, type Db } from './db/supabase.ts';
import type { CacheDocStore } from './gas/cache-doc.ts';
import type { PropertyStore } from './gas/properties.ts';
import type { LeaseStore } from './gas/lock.ts';
import type { ScratchStore } from './gas/scratch.ts';
import type { LiveSnapshotStore } from './db/live-snapshot.ts';
import { ScriptCache } from './gas/script-cache.ts';
import { createSession, type Session } from './gas/session.ts';
import { MailApp, type MailLog, type MailTransport } from './gas/mail.ts';
import { smtpTransport } from './gas/smtp.ts';
import type { FileStore } from './gas/drive.ts';
import type { FetchLike } from './gas/url-fetch.ts';
import { SpApi } from './amazon/client.ts';
import { AdsApi } from './ads/login.ts';
import { AmazonCalls } from './amazon/calls.ts';
import { JobRunner, type JobRunLog } from './jobs/runner.ts';
import type { ListingChangesStore } from './db/listing-changes.ts';
import type { CatalogTable } from './db/catalog.ts';
import type { AiCallStore } from './db/ai-calls.ts';
import type { AiSavedStore } from './db/ai-saved.ts';
import type { OrdersTable } from './db/orders.ts';
import type { PermsStore } from './db/perms.ts';
import type { RightsStore } from './db/rights.ts';
import type { ReimbCopyStore } from './db/reimb-copy.ts';
import type { ErpStockStore } from './db/erp-stock.ts';
import type { ReplDocsStore } from './db/repl-docs.ts';
import type { PageDocsStore } from './db/page-docs.ts';
import type { WeeklySaveStore } from './db/weekly-save.ts';
import type { LiveFiguresStore } from './db/live-figures.ts';
import { MemoryDdCacheStore, type DdCacheStore } from './db/dd-cache.ts';
import type { ChangeLogStore } from './db/change-log.ts';
import { ChangeHub, cacheDocsWithChanges, listingChangesWithChanges, liveSnapshotWithChanges, propsWithChanges } from './live/changes.ts';
import { createStores } from './data/stores.ts';
import { createWhoIs, type WhoIs } from './auth/who-is.ts';

export interface Services {
  config: Config;
  /** The Supabase client — for core/ stores only, never for modules (test/no-db-in-modules.test.ts). null with
   *  DATA_PROVIDER=memory or without its settings. */
  db: Db | null;
  /** Per part: the setting names that are not set (names only). */
  missing: Record<string, string[]>;
  cacheDocs: CacheDocStore | null;
  props: PropertyStore | null;
  leases: LeaseStore | null;
  files: FileStore | null;
  /** sellora.listing_changes: LIMG_LOG, LFIX_LOG and the feed log sheet (core/db/listing-changes.ts). */
  listingChanges: ListingChangesStore | null;
  /** sellora.catalog (core/db/catalog.ts). Readers use the read side (through core/data/books.ts); only the ERP copy job
   *  (core/jobs/erp-copy.ts) writes. */
  catalog: CatalogTable | null;
  /** sellora.perms: who may save, for AUTH_PROVIDER=supabase (core/db/perms.ts). */
  perms: PermsStore | null;
  /** One person's extra rights ("Apply at Amazon"), from the access record the Access page saves (core/db/rights.ts). Only the
   *  door asks it (core/auth/route-rights.ts). */
  rights: RightsStore | null;
  /** sellora.ai_calls: one row per Claude call; the month's spend (core/db/ai-calls.ts). */
  aiCalls: AiCallStore | null;
  /** sellora.ai_saved: kept AI answers — SAI_KEEP (core/db/ai-saved.ts). */
  aiSaved: AiSavedStore | null;
  /** sellora.orders (core/db/orders.ts). Readers use the read side (through core/data/books.ts); only the ERP copy job
   *  writes. */
  orders: OrdersTable | null;
  /** sellora.job_scratch: the timers' scratch tabs (core/gas/scratch.ts, batch 13). */
  scratch: ScratchStore | null;
  /** sellora.live_snapshot: the live page's snapshot and months rows, written by the live job when it runs LIVE
   *  (core/db/live-snapshot.ts, batch 11b). Every write signals table:live_snapshot. */
  liveSnapshot: LiveSnapshotStore | null;
  /** sellora.reimb_uploads + reimb_cases: the reimbursement screens' Firestore data, written only by the one-time copy
   *  (core/db/reimb-copy.ts, migration 0008). */
  reimbCopy: ReimbCopyStore | null;
  /** sellora.erp_stock: the ERP's stock set per brand, { idx, rows } as invReadSet_ gives it (core/db/erp-stock.ts,
   *  migration 0010). Readers look columns up BY NAME in idx.cols; only the ERP copy job (core/jobs/erp-copy.ts) writes. */
  erpStock: ErpStockStore | null;
  /** sellora.repl_docs(): the Replenish snapshot (repl / replrows) in core.fs_docs, read-only (core/db/repl-docs.ts,
   *  migration 0020). Only the repl bridge of the ERP copy (core/erp/repl.ts) reads it. */
  replDocs: ReplDocsStore | null;
  /** The page's own saved documents (target ACoS, the review list, …), read-only, through the ERP's core.fs_get / fs_list as the page reads
   *  them (core/db/page-docs.ts). Only the ads timers `today` and `weeksave` read it. */
  pageDocs: PageDocsStore | null;
  /** The weekly store's own documents (audit/weekly, weeklyrows/<n>), saved through the ERP's core.rt_save as the page saves them, and no other
   *  document (core/db/weekly-save.ts). Only the ads timer `weeksave` writes. */
  weeklySave: WeeklySaveStore | null;
  /** sellora.page_data(): the live figures Live vs Last Year reads (core/db/live-figures.ts), read only. */
  liveFigures: LiveFiguresStore | null;
  /** sellora.dd_cache: what Sellora keeps of its DataDive reads and the niches people picked (core/db/dd-cache.ts, migration
   *  0011). Never null: without database settings it is kept in this process's memory (gone at a restart; `where` says so). */
  ddCache: DdCacheStore;
  /** sellora.change_log: the listing change log people keep (core/db/change-log.ts, migration 0012). null = no database
   *  settings: the routes then say "not set up yet". */
  changeLog: ChangeLogStore | null;
  /** The sign-in check for AUTH_PROVIDER: token → { email } or { why } (core/auth/who-is.ts). */
  whoIs: WhoIs;
  scriptCache: ScriptCache;
  session: Session;
  mail: MailApp;
  /** The mails about jobs (jobAlert_, core/jobs/job-mails.ts): the same sender behind the switch JOB_MAILS (or MAIL_OUT). Nothing else uses it. */
  jobMail: MailApp;
  sp: SpApi;
  ads: AdsApi;
  /** Notes every call sent to Amazon in sellora.amazon_calls (core/amazon/calls.ts, migration 0022). Never null: with no database
   *  it only sends. close() saves what is waiting before the process ends. */
  amazonCalls: AmazonCalls;
  jobLog: JobRunLog;
  runner: JobRunner;
  fetch: FetchLike;
  /** Live updates: publishChange(topic, brand) — every cache_doc / job_cursor / listing_changes write and every job_runs
   *  finish signals by itself (core/live/changes.ts); a job writing a table of its own calls live.tableWritten(). */
  live: ChangeHub;
  /** Utilities.sleep. Tests pass one that does not wait. */
  sleep: (ms: number) => Promise<void>;
  /** The logger these services were made with (silent when none was given): for a core job's own warnings. */
  log: Quiet;
  /** Batch 12 (Vansh, additive): run a planned job once, delayMs from now (Scheduler.kick; src/index.ts connects it once the
   *  scheduler has started). false = nothing will happen: TIMERS is not 1 or the job is not live here. Until connected (a
   *  by-hand command, tests): always false. */
  kick: (job: string, delayMs: number) => boolean;
}

type Quiet = Pick<Logger, 'info' | 'warn' | 'error'>;
const silent: Quiet = { info: () => undefined, warn: () => undefined, error: () => undefined } as unknown as Quiet;

export interface ServiceOptions {
  logger?: Quiet;
  fetch?: FetchLike;
  mailTransport?: MailTransport;
  overrides?: Partial<Services>;
}

export function createServices(config: Config, opts: ServiceOptions = {}): Services {
  const logger = opts.logger ?? silent;
  const o = opts.overrides ?? {};
  const doFetch = opts.fetch ?? o.fetch ?? fetch;
  const db = o.db !== undefined ? o.db : config.DATA_PROVIDER === 'supabase' ? createDb(config) : null;
  const st = createStores(config, db);
  const pick = <K extends keyof typeof st>(k: K): (typeof st)[K] => (o[k as keyof Services] !== undefined ? o[k as keyof Services] as (typeof st)[K] : st[k]);
  const scriptCache = o.scriptCache ?? new ScriptCache();
  const leases = pick('leases');
  const sleep = o.sleep ?? ((ms: number) => new Promise<void>(r => setTimeout(r, Math.max(0, ms))));
  const smtp = opts.mailTransport ?? smtpTransport(config);
  const jobLog = pick('jobLog');
  const live = o.live ?? new ChangeHub(st.changes, { log: logger });
  const cacheDocs = pick('cacheDocs'), props = pick('props'), listingChanges = pick('listingChanges'), perms = pick('perms');
  const liveSnapshot = pick('liveSnapshot');
  const amazonCalls = o.amazonCalls ?? new AmazonCalls({ store: st.amazonCalls, log: logger });
  return {
    config,
    db,
    missing: missingNames(config),
    cacheDocs: cacheDocs ? cacheDocsWithChanges(cacheDocs, live) : null,
    props: props ? propsWithChanges(props, live) : null,
    leases,
    files: pick('files'),
    listingChanges: listingChanges ? listingChangesWithChanges(listingChanges, live) : null,
    catalog: pick('catalog'),
    perms,
    rights: pick('rights'),
    aiCalls: pick('aiCalls'),
    aiSaved: pick('aiSaved'),
    orders: pick('orders'),
    scratch: pick('scratch'),
    liveSnapshot: liveSnapshot ? liveSnapshotWithChanges(liveSnapshot, live) : null,
    reimbCopy: pick('reimbCopy'),
    erpStock: pick('erpStock'),
    replDocs: pick('replDocs'),
    pageDocs: pick('pageDocs'),
    weeklySave: pick('weeklySave') ?? null,
    liveFigures: pick('liveFigures'),
    ddCache: pick('ddCache') ?? new MemoryDdCacheStore(),
    changeLog: pick('changeLog'),
    whoIs: o.whoIs ?? createWhoIs(config, { perms }),
    scriptCache,
    session: o.session ?? createSession(config),
    mail: o.mail ?? new MailApp(config, logger as unknown as MailLog, smtp),
    jobMail: o.jobMail ?? o.mail ?? new MailApp({ ...config, MAIL_OUT: jobMailsOn(config) ? '1' : '0' }, logger as unknown as MailLog, smtp),
    sp: o.sp ?? new SpApi({ config, fetch: doFetch, cache: scriptCache, log: logger, sleep, calls: amazonCalls }),
    ads: o.ads ?? new AdsApi({ config, fetch: doFetch, cache: scriptCache, log: logger, calls: amazonCalls }),
    amazonCalls,
    jobLog,
    runner: o.runner ?? new JobRunner({ log: jobLog, ...(leases ? { leases } : {}), logger, publish: (topic: string) => live.publishChange(topic) }),
    fetch: doFetch,
    live,
    sleep,
    log: o.log ?? logger,
    kick: o.kick ?? (() => false),
  };
}

const DB_PART = 'the database (cache, state, job log)';

/** The part, or a clear error naming the settings that are missing. */
export function need<T>(s: Services, part: T | null, what: string): T {
  if (part) return part;
  const names = NEEDS[DB_PART]!(s.config).filter(n => !s.config[n]);
  throw new Error(`${what} is not set up on this backend (not set: ${names.join(', ') || 'SUPABASE_URL, SUPABASE_SERVICE_KEY'}).`);
}
