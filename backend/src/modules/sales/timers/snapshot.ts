/* THE SNAPSHOT'S PARTS (batch 11b-3, Vishesh; SalesLive.gs). liveSnapshot_ (job.ts) calls them in Apps Script's order:
 * per brand yoy and range, then recent and hist.
 *
 *   yoy · range · hist   VANSH'S OWN FUNCTIONS (modules/sales/live.ts, batch 5: what ?live=yoy / range / hist answer),
 *                        called as they are, with liveSnapshot_'s days, through the timer's view (liveSalesDeps: a side
 *                        run reads side_ copies and side_LIVE_ADS_<b>). What they answer goes into the snapshot as
 *                        brands.<b>.yoy, brands.<b>.range and hist. Not copied here: a change to them is Vansh's.
 *   liveRecentTick_      the last 7 finished Pacific days read again whole: Amazon's Sales API for both brands → the cache
 *                        recent (liveHist_ lays it over the nightly's figures).
 * NO SHOPIFY (19 Dec 2026, Vansh — a deliberate change, not a translation): we sell only on Amazon. liveShopCpcTick_ (CPC's
 * store → the cache shopCPC) is gone, and liveRecentTick_ no longer reads Ridhi's store for 3 days: the cache recent holds
 * SP and CPC only (an old SHOP part in it is dropped at the next write).
 *
 * READS ONLY. Amazon: getOrderMetrics (GET /sales/v1/orderMetrics, on the read-only list in core/amazon/writes.ts since
 * batch 5). Meta: liveYoy_'s own read, only when META_TOKEN is set. Nothing here changes Amazon or Meta. */
import type { Brand } from '../../../core/amazon/types.ts';
import { cacheRead_, cacheWrite_ } from '../../ads/timers/deps.ts';
import { liveHist_, liveIso_, liveMetrics_, liveRange_, liveShift_, liveYoy_ } from '../live.ts';
import { msgOf } from '../plumbing.ts';
import { LIVE_JOB, type J, type LiveCtx } from './deps.ts';

/** x.yoy = liveYoy_(b, day, ly): today by hour against the same weekday last year and last week, the week by day, the ad
 *  figures liveAdsTick_ stored a moment ago (LIVE_ADS_<b>), Meta. */
export const liveYoyPart = (x: LiveCtx, b?: Brand): Promise<J> => liveYoy_(x.sd, b, x.day, x.ly);
/** x.range = liveRange_(b, from, to, 364): this year's 15 Nov – 1 Dec against the same weekdays a year back. */
export const liveRangePart = (x: LiveCtx, b?: Brand): Promise<J> => liveRange_(x.sd, b, x.from, x.to, 364);
/** out.hist = liveHist_(day): run after recent is written, so it carries this run's. */
export const liveHistPart = (x: LiveCtx): Promise<J> => liveHist_(x.sd, x.day);

/* ---- THE LAST DAYS, WHOLE (liveRecentTick_) ----
 * The nightly runs mid-afternoon of the day before in Pacific time, so its newest day is only part of a day. Every run
 * reads the last finished Pacific days again: Amazon from the Sales API by day for both brands (pending orders settle over
 * a few days, so 7 days). Cache recent: { at, to: yesterday, d: { SP, CPC: { date: [sales, units, orders] } }, err }. */
export const LIVE_RECENT_DAYS = 7;
const RECENT_BRANDS: readonly Brand[] = ['SP', 'CPC'];

export async function liveRecentTick_(x: LiveCtx): Promise<void> {
  const d = x.d, day = x.day;
  const st: J = (await cacheRead_(d, 'recent')) || {}, dd: J = st.d || {}, yest = liveShift_(day, -1), errs: string[] = [];
  const from = liveShift_(day, -LIVE_RECENT_DAYS);
  for (const b of RECENT_BRANDS) {
    try {
      const o: J = {};
      (await liveMetrics_(x.sd, b, liveIso_(from, 0), liveIso_(day, 0), 'Day')).forEach(r => {
        const k = String(r.t).slice(0, 10);
        if (k >= from && k <= yest) o[k] = [Math.round(r.sales * 100) / 100, r.units, r.orders];
      });
      if (Object.keys(o).length) dd[b] = o;                                    // nothing back: the last figures stand
    } catch (e) { errs.push(b + ': ' + msgOf(e).slice(0, 120)); }            // the nightly figures stand meanwhile
  }
  delete dd.SHOP;                                                            // no Shopify (19 Dec 2026): an old part goes
  await cacheWrite_(d, LIVE_JOB, 'recent', { at: new Date(d.now()).toISOString(), to: yest, d: dd, err: errs.join(' · ') });
  x.wrote.push('recent');
}
