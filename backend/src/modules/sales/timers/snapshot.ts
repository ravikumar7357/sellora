/* THE SNAPSHOT'S PARTS (batch 11b-3, Vishesh; SalesLive.gs). liveSnapshot_ (job.ts) calls them in Apps Script's order:
 * per brand yoy and range, then shopCpc, recent and hist.
 *
 *   yoy · range · hist   VANSH'S OWN FUNCTIONS (modules/sales/live.ts, batch 5: what ?live=yoy / range / hist answer),
 *                        called as they are, with liveSnapshot_'s days, through the timer's view (liveSalesDeps: a side
 *                        run reads side_ copies and side_LIVE_ADS_<b>). What they answer goes into the snapshot as
 *                        brands.<b>.yoy, brands.<b>.range and hist. Not copied here: a change to them is Vansh's.
 *   liveShopCpcTick_     CPC's Shopify store, day by day → the cache shopCPC (the nightly keeps Ridhi's store only).
 *   liveRecentTick_      the last 7 finished Pacific days read again whole: Amazon's Sales API for both brands, Ridhi's
 *                        Shopify store for 3 → the cache recent (liveHist_ lays it over the nightly's figures).
 *
 * READS ONLY. Amazon: getOrderMetrics (GET /sales/v1/orderMetrics, on the read-only list in core/amazon/writes.ts since
 * batch 5). Shopify: GET /orders.json of the two stores, through core/shopify (shopifyDaily_, shopifyGet_). Meta: liveYoy_'s
 * own read, only when META_TOKEN is set. Nothing here changes Amazon, Shopify or Meta. */
import type { Brand } from '../../../core/amazon/types.ts';
import { hasShopSetting, shopifyDaily_ } from '../../../core/shopify/shopify.ts';
import { cacheRead_, cacheWrite_ } from '../../ads/timers/deps.ts';
import { liveHist_, liveIso_, liveMetrics_, liveRange_, liveShift_, liveYoy_ } from '../live.ts';
import { msgOf } from '../plumbing.ts';
import { LIVE_JOB, type J, type LiveCtx } from './deps.ts';

/** x.yoy = liveYoy_(b, day, ly): today by hour against the same weekday last year and last week, the week by day, the ad
 *  figures liveAdsTick_ stored a moment ago (LIVE_ADS_<b>), the brand's Shopify store, Meta. */
export const liveYoyPart = (x: LiveCtx, b?: Brand): Promise<J> => liveYoy_(x.sd, b, x.day, x.ly);
/** x.range = liveRange_(b, from, to, 364): this year's 15 Nov – 1 Dec against the same weekdays a year back. */
export const liveRangePart = (x: LiveCtx, b?: Brand): Promise<J> => liveRange_(x.sd, b, x.from, x.to, 364);
/** out.hist = liveHist_(day): run after shopCPC and recent are written, so it carries this run's. */
export const liveHistPart = (x: LiveCtx): Promise<J> => liveHist_(x.sd, x.day);

/* ---- CPC'S SHOPIFY HISTORY (liveShopCpcTick_) ----
 * A slice at a time so no run takes long: every run reads the last 3 days again (late orders, refunds) and one more 60-day
 * slice further back, until 1 January of last year. Same counting as the nightly (shopifyDaily_: line-item sales, the
 * store's own day, voided orders out). Cache shopCPC: { at, back: the oldest day read, d: { date: [sales, units, orders] } }. */
export async function liveShopCpcTick_(x: LiveCtx): Promise<void> {
  const d = x.d, day = x.day;
  if (!hasShopSetting(d.config, 'CPC_SHOPIFY_TOKEN')) return;                // prop_('CPC_SHOPIFY_TOKEN'): nothing asked, nothing written
  const st: J = (await cacheRead_(d, 'shopCPC')) || {}, dd: J = st.d || {}, fromLy = (Number(day.slice(0, 4)) - 1) + '-01-01';
  const yest = liveShift_(day, -1), deadline = d.now() + 90000;
  const put = (r: J) => { Object.keys(r.dates || {}).forEach(k => { dd[k] = r.dates[k]; }); };
  // Recent days, read again every run (a read cut short by the deadline is left out whole).
  const top = await shopifyDaily_(d, 'CPC_', liveShift_(day, -3), yest, deadline);
  if (!top.more) put(top);
  // One slice further back, until 1 January of last year.
  let back: string = st.back || day;
  if (back > fromLy && d.now() < deadline) {
    const end = liveShift_(back, -1);
    let start = liveShift_(end, -59);
    if (start < fromLy) start = fromLy;
    const r = await shopifyDaily_(d, 'CPC_', start, end, deadline);
    if (!r.more) { put(r); back = start; }
  }
  await cacheWrite_(d, LIVE_JOB, 'shopCPC', { at: new Date(d.now()).toISOString(), back, d: dd });
  x.wrote.push('shopCPC');
}

/* ---- THE LAST DAYS, WHOLE (liveRecentTick_) ----
 * The nightly runs mid-afternoon of the day before in Pacific time, so its newest day is only part of a day. Every run
 * reads the last finished Pacific days again: Amazon from the Sales API by day for both brands (pending orders settle over
 * a few days, so 7 days); Ridhi's Shopify store the way the nightly counts it, 3 days. Cache recent: { at, to: yesterday,
 * d: { SP, CPC, SHOP: { date: [sales, units, orders] } }, err }. */
export const LIVE_RECENT_DAYS = 7, LIVE_RECENT_SHOP_DAYS = 3;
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
  try {
    if (hasShopSetting(d.config, 'SHOPIFY_TOKEN')) {                         // setShopBrand_('SP'); prop_('SHOPIFY_TOKEN')
      const r = await shopifyDaily_(d, '', liveShift_(day, -LIVE_RECENT_SHOP_DAYS), yest, d.now() + 60000), o: J = {};
      if (!r.more) { Object.keys(r.dates || {}).forEach(k => { if (k <= yest) o[k] = r.dates[k]; }); dd.SHOP = o; }
    }
  } catch (e) { errs.push('SHOP: ' + msgOf(e).slice(0, 120)); }
  await cacheWrite_(d, LIVE_JOB, 'recent', { at: new Date(d.now()).toISOString(), to: yest, d: dd, err: errs.join(' · ') });
  x.wrote.push('recent');
}
