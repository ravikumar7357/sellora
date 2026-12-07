/* EVERYTHING A ROUTE OR A JOB USES, built once from the settings: the Apps Script services in Node (core/gas), the Amazon
 * clients, the job runner. Routes get it as ctx.services; jobs get it when they are made.
 *
 * A MISSING SETTING NEVER STOPS THE BACKEND: the part that needs it is left out (null) and `missing` names what is not set.
 * Using a part that is left out throws a clear "… is not set up on this backend (not set: NAME, NAME)." — never a value.
 * Tests pass `overrides` (memory stores, a fake fetch): no test reaches Amazon, Supabase or a mail server. */
import type { Logger } from 'pino';
import { missingNames, NEEDS, type Config } from './config/env.ts';
import { createDb, type Db } from './db/supabase.ts';
import { SupabaseCacheDocStore, type CacheDocStore } from './gas/cache-doc.ts';
import { SupabasePropertyStore, type PropertyStore } from './gas/properties.ts';
import { SupabaseLeaseStore, type LeaseStore } from './gas/lock.ts';
import { ScriptCache } from './gas/script-cache.ts';
import { createSession, type Session } from './gas/session.ts';
import { MailApp, type MailLog, type MailTransport } from './gas/mail.ts';
import { SupabaseFileStore, type FileStore } from './gas/drive.ts';
import type { FetchLike } from './gas/url-fetch.ts';
import { SpApi } from './amazon/client.ts';
import { AdsApi } from './ads/login.ts';
import { JobRunner, MemoryJobRunLog, SupabaseJobRunLog, type JobRunLog } from './jobs/runner.ts';
import { SupabaseListingChanges, type ListingChangesStore } from './db/listing-changes.ts';
import { ChangeHub, MemoryChangeStore, SupabaseChangeStore, cacheDocsWithChanges, listingChangesWithChanges, propsWithChanges } from './live/changes.ts';

export interface Services {
  config: Config;
  db: Db | null;
  /** Per part: the setting names that are not set (names only). */
  missing: Record<string, string[]>;
  cacheDocs: CacheDocStore | null;
  props: PropertyStore | null;
  leases: LeaseStore | null;
  files: FileStore | null;
  /** sellora.listing_changes: LIMG_LOG, LFIX_LOG and the feed log sheet (core/db/listing-changes.ts). */
  listingChanges: ListingChangesStore | null;
  scriptCache: ScriptCache;
  session: Session;
  mail: MailApp;
  sp: SpApi;
  ads: AdsApi;
  jobLog: JobRunLog;
  runner: JobRunner;
  fetch: FetchLike;
  /** Live updates: publishChange(topic, brand) — every cache_doc / job_cursor / listing_changes write and every job_runs
   *  finish signals by itself (core/live/changes.ts); a job writing a table of its own calls live.tableWritten(). */
  live: ChangeHub;
  /** Utilities.sleep. Tests pass one that does not wait. */
  sleep: (ms: number) => Promise<void>;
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
  const db = o.db !== undefined ? o.db : createDb(config);
  const scriptCache = o.scriptCache ?? new ScriptCache();
  const leases = o.leases !== undefined ? o.leases : db ? new SupabaseLeaseStore(db) : null;
  const sleep = o.sleep ?? ((ms: number) => new Promise<void>(r => setTimeout(r, Math.max(0, ms))));
  const jobLog = o.jobLog ?? (db ? new SupabaseJobRunLog(db) : new MemoryJobRunLog());
  const live = o.live ?? new ChangeHub(db ? new SupabaseChangeStore(db) : new MemoryChangeStore(), { log: logger });
  const cacheDocs = o.cacheDocs !== undefined ? o.cacheDocs : db ? new SupabaseCacheDocStore(db) : null;
  const props = o.props !== undefined ? o.props : db ? new SupabasePropertyStore(db) : null;
  const listingChanges = o.listingChanges !== undefined ? o.listingChanges : db ? new SupabaseListingChanges(db) : null;
  return {
    config,
    db,
    missing: missingNames(config),
    cacheDocs: cacheDocs ? cacheDocsWithChanges(cacheDocs, live) : null,
    props: props ? propsWithChanges(props, live) : null,
    leases,
    files: o.files !== undefined ? o.files : db ? new SupabaseFileStore(db, config.STORAGE_BUCKET) : null,
    listingChanges: listingChanges ? listingChangesWithChanges(listingChanges, live) : null,
    scriptCache,
    session: o.session ?? createSession(config),
    mail: o.mail ?? new MailApp(config, logger as unknown as MailLog, opts.mailTransport ?? null),
    sp: o.sp ?? new SpApi({ config, fetch: doFetch, cache: scriptCache, log: logger, sleep }),
    ads: o.ads ?? new AdsApi({ config, fetch: doFetch, cache: scriptCache, log: logger }),
    jobLog,
    runner: o.runner ?? new JobRunner({ log: jobLog, ...(leases ? { leases } : {}), logger, publish: (topic: string) => live.publishChange(topic) }),
    fetch: doFetch,
    live,
    sleep,
  };
}

const DB_PART = 'the database (cache, state, job log)';

/** The part, or a clear error naming the settings that are missing. */
export function need<T>(s: Services, part: T | null, what: string): T {
  if (part) return part;
  const names = NEEDS[DB_PART]!(s.config).filter(n => !s.config[n]);
  throw new Error(`${what} is not set up on this backend (not set: ${names.join(', ') || 'SUPABASE_URL, SUPABASE_SERVICE_KEY'}).`);
}
