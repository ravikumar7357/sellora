/* WHAT THE ADS TIMERS USE (batch 13, 8 Dec 2026): the ads plumbing (modules/ads/plumbing.ts) plus the stores a timer keeps
 * between ticks, and the Nightly.gs helpers every timer shares, translated:
 *
 *   nowStamp_()          'yyyy-MM-dd HH:mm' on the script's clock (SCRIPT_TZ, Asia/Kolkata), no zone written
 *   cacheRead_(name)     the main / Ads cache, through the timer's naming (core/jobs/live.ts): live = the real name, side =
 *                        its side copy or, while it has none, the real (mirrored) one
 *   cacheWrite_(name, o) written under the naming's name, in the store ?cache= reads it from
 *   state get / save     a stored value in sellora.job_cursor (NIGHTLY_STATE …): JSON.parse(prop || '{}'), {} when bad
 *   acc*                 the scratch tabs, now sellora.job_scratch (core/gas/scratch.ts), job = the naming's job name
 * Modules never talk to the database directly: every store comes from core's services. */
import type { Services } from '../../../core/services.ts';
import { need } from '../../../core/services.ts';
import type { CacheDocStore } from '../../../core/gas/cache-doc.ts';
import type { PropertyStore } from '../../../core/gas/properties.ts';
import { readAll, type ScratchStore } from '../../../core/gas/scratch.ts';
import { readCache, writeCache, type Naming } from '../../../core/jobs/live.ts';
import { startAlert } from '../../../core/jobs/alert.ts';
import { secretValues } from '../../../core/config/env.ts';
import { formatDate } from '../../../core/gas/utilities.ts';
import { adsDeps, type AdsDeps, type J } from '../plumbing.ts';

export interface TimerLog { info(o: object, msg: string): void; warn?(o: object, msg: string): void }

export interface TimerDeps extends AdsDeps {
  docs: CacheDocStore;
  props: PropertyStore;
  scratch: ScratchStore;
  nm: Naming;
  /** Session.getScriptTimeZone(). */
  tz: string;
  sleep: (ms: number) => Promise<void>;
  /** Notifications.gs jobAlert_ (core/jobs/alert.ts): mails only when JOB_MAILS or MAIL_OUT is 1, at most once in 6 hours per problem.
   *  It answers nothing: the timer goes on at once and never waits for the mail (startAlert). */
  alert: (job: string, msg: string) => void;
  /** The leases (sellora.job_cursor), for the by-hand reset that waits for a running tick. */
  leases: Services['leases'];
  /** sellora.live_snapshot (the live job, batch 11b: written only when it runs LIVE); null without a database. */
  liveSnapshot: Services['liveSnapshot'];
  /** sellora.erp_stock: the ERP's stock, copied every hour by `sellora erp-copy` (the live job's MSI inventory reads it,
   *  11b-6); null without a database. A copy, not one of the timers' caches: a side run reads the same real rows. */
  erpStock: Services['erpStock'];
  /** The page's own saved documents, read-only (core/db/page-docs.ts): what the timer `today` makes its lists from. */
  pageDocs: Services['pageDocs'];
  /** The weekly store's documents, saved as the page saves them (core/db/weekly-save.ts): the timer `weeksave` alone. */
  weeklySave: Services['weeklySave'];
  /** sellora.page_data(): the live feed's figures and how its last reads went, read-only (the timer `figures` alone). */
  liveFigures: Services['liveFigures'];
  /** Ctrl-C on a by-hand run (HandIo.signal). Only waits that are safe to cut short use it (stopWait_): the live job's
   *  2-minute watch of Apps Script's caches (12-0). A tick's own waits never do. */
  stop?: AbortSignal;
  /** v2 only (13b): where the MAIN nightly's state comes from. Not set = Sellora's NIGHTLY_STATE (through the naming); a
   *  side run sets it to Apps Script's ?cacheState, because the main pass is still Apps Script's. */
  mainNightly?: () => Promise<J>;
}

export function timerDeps(s: Services, nm: Naming, o: { log?: TimerLog; now?: () => number; stop?: AbortSignal } = {}): TimerDeps {
  const log = o.log ?? { info: () => undefined };
  const base = adsDeps(s, log);
  const now = o.now ?? base.now;
  return {
    ...base, now, nm,
    docs: need(s, s.cacheDocs, 'The cache (sellora.cache_doc)'),
    props: need(s, s.props, 'The stored-values table (sellora.job_cursor)'),
    scratch: need(s, s.scratch, 'The scratch table (sellora.job_scratch)'),
    tz: s.session.getScriptTimeZone(),
    sleep: s.sleep,
    alert: (job, msg) => startAlert({ config: s.config, mail: s.jobMail, scriptCache: s.scriptCache, session: s.session, hide: secretValues(s.config),
      log: { warn: (x, m) => (log.warn ?? log.info)(x, m) }, now: () => new Date(now()) }, job, msg),
    leases: s.leases,
    liveSnapshot: s.liveSnapshot,
    erpStock: s.erpStock,
    pageDocs: s.pageDocs,
    weeklySave: s.weeklySave,
    liveFigures: s.liveFigures,
    ...(o.stop ? { stop: o.stop } : {}),
  };
}

/** d.sleep(ms), cut short by Ctrl-C on a by-hand run (d.stop). true = stopped. */
export async function stopWait_(d: Pick<TimerDeps, 'sleep' | 'stop'>, ms: number): Promise<boolean> {
  const stop = d.stop;
  if (stop?.aborted) return true;
  if (!stop) { await d.sleep(ms); return false; }
  await Promise.race([d.sleep(ms), new Promise<void>(res => stop.addEventListener('abort', () => res(), { once: true }))]);
  return stop.aborted;
}

export const nowStamp_ = (d: Pick<TimerDeps, 'now' | 'tz'>) => formatDate(new Date(d.now()), d.tz, 'yyyy-MM-dd HH:mm');
export const todayLocal = (d: Pick<TimerDeps, 'now' | 'tz'>) => formatDate(new Date(d.now()), d.tz, 'yyyy-MM-dd');
export const hourLocal = (d: Pick<TimerDeps, 'now' | 'tz'>) => Number(formatDate(new Date(d.now()), d.tz, 'H'));

export const cacheRead_ = (d: TimerDeps, name: string): Promise<J> => readCache(d.docs, d.nm, name) as Promise<J>;
export const cacheWrite_ = (d: TimerDeps, job: string, name: string, obj: unknown): Promise<number> => writeCache(d.docs, d.nm, name, obj, job);

export async function stateGet(d: TimerDeps, key: string): Promise<J> {
  const v = await d.props.getProperty(d.nm.state(key));
  try { return JSON.parse(v || '{}'); } catch { return {}; }
}
export const stateSave = (d: TimerDeps, key: string, st: unknown) => d.props.setProperty(d.nm.state(key), JSON.stringify(st));

/* The scratch tabs. `job` is the timer's own name ('nightly', 'v2'); the naming makes it 'side_…' for a side run. */
export const accAppend_ = (d: TimerDeps, job: string, name: string, obj: unknown) => d.scratch.append(d.nm.job(job), name, obj);
export const accReadAll_ = (d: TimerDeps, job: string, name: string): Promise<J[]> => readAll<J>(d.scratch, d.nm.job(job), name);
export const accReadRaw_ = (d: TimerDeps, job: string, name: string): Promise<J[]> => d.scratch.readRaw(d.nm.job(job), name) as Promise<J[]>;
export const accClear_ = (d: TimerDeps, job: string, name: string) => d.scratch.clear(d.nm.job(job), name);
/** Nightly.gs accStart_: clear the accumulator on the FIRST append of each phase in this pass (tracked in st.acc). */
export async function accStart_(d: TimerDeps, job: string, st: J, name: string): Promise<void> {
  st.acc = st.acc || {};
  if (st.acc[name]) return;
  await accClear_(d, job, name);
  st.acc[name] = 1;
}
