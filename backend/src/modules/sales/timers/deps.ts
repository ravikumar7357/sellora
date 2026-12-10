/* THE LIVE JOB'S PLUMBING (batch 11b, Vishesh): Apps Script's liveSnapshotJob (SalesLive.gs) runs here as one of the timers
 * (modules/ads/timers: the same runner, lease, live-or-side rule and by-hand command — `sellora adsjobs live`), so each
 * part gets the timer's deps (TimerDeps: the naming, the stores, the Ads and SP-API clients, the clock).
 *
 * VANSH'S SALES FUNCTIONS ARE REUSED, NOT COPIED (modules/sales/live.ts: liveYoy_, liveRange_, liveHist_, liveMetrics_ …).
 * They take SalesDeps and read the REAL names (cacheRead_('recent'), stored_('LIVE_ADS_SP')). liveSalesDeps hands them the
 * timer's view instead, so none of his files change:
 *   live   the real names: what salesDeps(services) would give.
 *   side   the SIDE VIEW (core/jobs/live.ts): a cache is read from its side copy, or the real (mirrored) one while it has
 *          none; a cache is written to its side copy; a stored value is read and written as side_<NAME>. So a side run
 *          builds what Apps Script built from the same starting point, and never touches a real name. */
import type { CacheDocStore } from '../../../core/gas/cache-doc.ts';
import type { PropertyStore } from '../../../core/gas/properties.ts';
import { readCache, type Naming } from '../../../core/jobs/live.ts';
import { formatDate } from '../../../core/gas/utilities.ts';
import type { Brand } from '../../../core/amazon/types.ts';
import type { TimerDeps } from '../../ads/timers/deps.ts';
import { LIVE_TZ, liveShift_ } from '../live.ts';
import type { J, SalesDeps } from '../plumbing.ts';

/** The runner's job name (job_runs, its lease job:live) and the scratch job: side_live for a side run. */
export const LIVE_JOB = 'live';

/** What every part of a run is handed. */
export interface LiveCtx {
  d: TimerDeps;
  /** Vansh's functions' deps, through the naming (the side view for a side run). */
  sd: SalesDeps;
  /** liveSnapshot_'s days, Pacific: today, the same weekday last year (−364), the same day last week, and this year's
   *  15 Nov – 1 Dec run (the Black Friday / Cyber Monday range). */
  day: string; ly: string; lw: string; from: string; to: string;
  /** The caches this run wrote (real names; the by-hand screen shows them through the naming). */
  wrote: string[];
}

/** One part of the job. The per-brand parts (ads, adsBack, yoy, range) are handed the brand. What yoy, range and hist
 *  answer goes into the snapshot; the other parts write their own caches and stored values. */
export type LivePartFn = (x: LiveCtx, b?: Brand) => Promise<unknown>;

/** The cache store, as the side view: reads fall back to the real copy, writes go to the side copy. Live: unchanged. */
export function sideDocs(docs: CacheDocStore, nm: Naming): CacheDocStore {
  if (!nm.side) return docs;
  return {
    read: (_s, name) => readCache(docs, nm, name),
    write: (_s, name, obj, meta) => docs.write(nm.store(name), nm.cache(name), obj, meta),
    stamp: (_s, name) => docs.stamp(nm.store(name), nm.cache(name)),
    list: s => docs.list(s),
  };
}

/** The stored values, as the side view: every name is side_<NAME>. Live: unchanged. */
export function sideProps(props: PropertyStore, nm: Naming): PropertyStore {
  if (!nm.side) return props;
  return {
    getProperty: k => props.getProperty(nm.state(k)),
    setProperty: (k, v) => props.setProperty(nm.state(k), v),
    deleteProperty: k => props.deleteProperty(nm.state(k)),
  };
}

/** SalesDeps for Vansh's functions, through the timer's naming. */
export function liveSalesDeps(d: TimerDeps): SalesDeps {
  const docs = sideDocs(d.docs, d.nm);
  return {
    config: d.config, sp: d.sp, props: sideProps(d.props, d.nm), cache: d.cache, docs, orders: d.orders, catalog: d.catalog,
    writeDocs: () => docs, aiCalls: d.aiCalls, aiSaved: null, fetch: d.fetch, sleep: d.sleep, log: d.log, now: d.now,
  };
}

/** liveSnapshot_'s days, from the clock now. */
export function liveCtx(d: TimerDeps): LiveCtx {
  const day = formatDate(new Date(d.now()), LIVE_TZ, 'yyyy-MM-dd'), y = day.slice(0, 4);
  return { d, sd: liveSalesDeps(d), day, ly: liveShift_(day, -364), lw: liveShift_(day, -7), from: y + '-11-15', to: y + '-12-01', wrote: [] };
}

export type { J };
