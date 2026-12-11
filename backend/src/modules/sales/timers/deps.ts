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
import type { LiveSnapshotId } from '../../../core/db/live-snapshot.ts';
import type { StockSet } from '../../../core/db/erp-stock.ts';
import { readCache, writeCache, type Naming } from '../../../core/jobs/live.ts';
import { formatDate } from '../../../core/gas/utilities.ts';
import type { Brand } from '../../../core/amazon/types.ts';
import type { TimerDeps } from '../../ads/timers/deps.ts';
import type { InventoryDeps } from '../../inventory/age.ts';
import type { ListingDeps } from '../../listing/plumbing.ts';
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

/** The deps of the readers MSI reuses (liveAmzTick_, 11b-4): ageCreate_ / agePoll_ (modules/inventory/age.ts) and Vansh's
 *  baCreate_ / sqpAllCollect_ / basketAsk_ / basketAll_ (modules/listing/reports.ts). They read Amazon and the catalog only:
 *  no stored value, no cache document (props and docs null, so not even a side run could write a real name through them). */
export const liveInventoryDeps = (d: TimerDeps): InventoryDeps => ({ sp: d.sp, catalog: d.catalog, fetch: d.fetch, log: d.log });
export function liveListingDeps(d: TimerDeps): ListingDeps {
  const unused = (what: string) => (): never => { throw new Error('the live job does not use ' + what); };
  return {
    config: d.config, sp: d.sp, props: null, cache: d.cache, catalog: d.catalog, docs: null, orders: d.orders, aiCalls: d.aiCalls,
    fetch: d.fetch, sleep: d.sleep, changes: unused('the listing change log'), files: unused('the picture storage'), log: d.log, now: d.now,
  };
}

/** A side run's copies of the live page's two rows (cache documents, never the table). */
export const LIVE_SIDE_DOCS: Record<LiveSnapshotId, string> = { snapshot: 'liveSnapshot', months: 'liveMonths' };

/** Where liveSnapshotWrite_ / liveMonthsPublish_ wrote the sheet. LIVE: the row of sellora.live_snapshot. SIDE: the cache
 *  document side_liveSnapshot / side_liveMonths — a side run never writes the table. */
export async function livePut_(x: LiveCtx, id: LiveSnapshotId, data: J): Promise<void> {
  const d = x.d;
  if (d.nm.side) {
    await writeCache(d.docs, d.nm, LIVE_SIDE_DOCS[id], data, LIVE_JOB);
    x.wrote.push(LIVE_SIDE_DOCS[id]);
    return;
  }
  if (!d.liveSnapshot) throw new Error('The live page table (sellora.live_snapshot) is not set up on this backend (not set: SUPABASE_URL, SUPABASE_SERVICE_KEY).');
  await d.liveSnapshot.write(id, data, new Date(d.now()));
  x.wrote.push('live_snapshot.' + id);
}

/** liveSnapshot_'s days, from the clock now. */
export function liveCtx(d: TimerDeps): LiveCtx {
  const day = formatDate(new Date(d.now()), LIVE_TZ, 'yyyy-MM-dd'), y = day.slice(0, 4);
  return { d, sd: liveSalesDeps(d), day, ly: liveShift_(day, -364), lw: liveShift_(day, -7), from: y + '-11-15', to: y + '-12-01', wrote: [] };
}

/** The ERP's stock set of a brand (11b-6): Sellora's copy in sellora.erp_stock, made every hour by `sellora erp-copy` —
 *  { idx, rows } as Apps Script's invReadSet_('inv', b, 'inv_' + b) gives it; null when that brand was never copied. The
 *  live job reads this copy, never the ERP's endpoint. A side run reads the same real rows: they are a copy of the ERP's
 *  data, not one of the job's caches (the job never writes them). No store (no database on this server): it says so. */
export async function liveStock_(d: TimerDeps, b: Brand): Promise<StockSet | null> {
  if (!d.erpStock) throw new Error('no stock copy on this server: Sellora\'s database is not set up here (sellora.erp_stock)');
  return d.erpStock.get(b);
}

export type { J };
