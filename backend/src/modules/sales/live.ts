/* LIVE VS LAST YEAR — SalesLive.gs, the parts the four routes use, translated line for line (batch 5, 8 Dec 2026).
 *
 *   GET ?live=yoy&brand=&day=&ly=           liveYoy_     Amazon's Sales API (getOrderMetrics) by hour: the day so far, the
 *                                                         same weekday last year, the same day last week; the week by day;
 *                                                         the ad figures the 15-minute job stored (LIVE_ADS_<b>); the brand's
 *                                                         Shopify store by Pacific hour; Meta's ad figures
 *   GET ?live=range&brand=&from=&to=&shift= liveRange_   a run of days against the same run a year back, by day
 *   GET ?live=hist&day=                      liveHist_    the nightly history slice, from the cache tabs only
 *   GET ?live=months                         liveMonths_  month by month per SKU, from the cache tabs only
 *
 * NOT here (batch 11, with the timers — decision 8a: Apps Script keeps writing the live sheet until the page changes):
 * liveSnapshotJob and everything only it runs (liveAdsTick_, liveAdsBackTick_, liveShopCpcTick_, liveRecentTick_,
 * liveMonthsTick_, liveAmzTick_ and its readers, liveSnapshotWrite_, liveMonthsPublish_). Not here either: the POSTs
 * lads:put / lads:drop (liveAdsPut_, liveAdsDrop_), which write.
 *
 * Every day boundary is Amazon.com's day: Pacific time. Last year's figures (which never change) and finished days are kept
 * in the script cache for six hours, so a refresh every few minutes only asks Amazon for today. Nothing here changes
 * Amazon, Shopify or Meta: getOrderMetrics is a GET (core/amazon/writes.ts SP_KNOWN_READS), Shopify and Meta are reached
 * only through their read-only connections (core/shopify/shopify.ts, core/meta/graph.ts). */
import { formatDate } from '../../core/gas/utilities.ts';
import { PACIFIC } from '../../core/lib/time.ts';
import type { Brand } from '../../core/amazon/types.ts';
import { ORDERS_DATA_IDS } from '../../core/data/books.ts';
import { shopifyGet_, shopifyNextPageInfo_, shopPrefix, hasShopSetting, type ShopifyAnswer } from '../../core/shopify/shopify.ts';
import { META_GRAPH, metaGet } from '../../core/meta/graph.ts';
import { cacheRead_, msgOf, setBrand_, setting_, stored_, type J, type SalesDeps } from './plumbing.ts';

export const LIVE_TZ = PACIFIC;

export interface LiveRow { t: string; orders: number; units: number; items: number; sales: number }

/** "2026-11-19" at hh:00 Pacific, as an ISO string with that day's offset (so DST is right). */
export function liveIso_(day: string, hh: number): string {
  const off = formatDate(new Date(day + 'T12:00:00Z'), LIVE_TZ, 'Z');
  return day + 'T' + (hh < 10 ? '0' : '') + hh + ':00:00' + off.slice(0, 3) + ':' + off.slice(3);
}
/** A YYYY-MM-DD moved by n days. */
export function liveShift_(day: string, n: number): string {
  return formatDate(new Date(new Date(day + 'T12:00:00Z').getTime() + n * 864e5), 'UTC', 'yyyy-MM-dd');
}
/** One getOrderMetrics call for the brand. */
export async function liveMetrics_(d: SalesDeps, b: Brand, startIso: string, endIso: string, gran?: string): Promise<LiveRow[]> {
  const path = '/sales/v1/orderMetrics?marketplaceIds=' + d.sp.marketplaceId_(b)
    + '&interval=' + encodeURIComponent(startIso + '--' + endIso)
    + '&granularity=' + encodeURIComponent(gran || 'Hour')
    + '&granularityTimeZone=' + encodeURIComponent('US/Pacific');
  const res = await d.sp.spRetry_<J>(b, path);
  return ((res.payload || []) as J[]).map(x => ({
    t: String(x.interval || '').split('--')[0]!, orders: x.orderCount || 0, units: x.unitCount || 0,
    items: x.orderItemCount || 0, sales: x.totalSales ? Number(x.totalSales.amount) || 0 : 0,
  }));
}
/** A window that is wholly in the past never changes: read it once per six hours. */
export async function liveCached_<T>(d: SalesDeps, key: string, fn: () => Promise<T>): Promise<T> {
  const hit = d.cache.get(key);
  if (hit) { try { return JSON.parse(hit) as T; } catch { /* read again */ } }
  const v = await fn();
  try { d.cache.put(key, JSON.stringify(v), 6 * 3600); } catch { /* over 100 KB: just asked again next time */ }
  return v;
}

export async function liveYoy_(d: SalesDeps, brand: unknown, day: unknown, ly: unknown): Promise<J> {
  const re = /^\d{4}-\d{2}-\d{2}$/;
  if (!re.test(String(day || '')) || !re.test(String(ly || ''))) return { ok: false, error: 'day and ly must be YYYY-MM-DD.' };
  const D = String(day), LY = String(ly);
  const b = setBrand_(brand), nowMs = d.now();
  const start = new Date(liveIso_(D, 0)).getTime();
  if (start >= nowMs) return { ok: false, error: D + ' has not started yet in Pacific time.' };
  const dayEnd = Math.min(nowMs, new Date(liveIso_(liveShift_(D, 1), 0)).getTime());
  const endIso = new Date(dayEnd).toISOString();
  const past = dayEnd < nowMs;                         // a finished day: cache it too
  const lw = liveShift_(D, -7);
  const whole = (x: string, gran: string, back: number) =>   // a closed window: back days before x, through the end of x
    liveCached_(d, 'live_v1_' + b + '_' + gran + '_' + x + '_' + back, () =>
      liveMetrics_(d, b, liveIso_(liveShift_(x, -back), 0), liveIso_(liveShift_(x, 1), 0), gran));
  const out: J = { ok: true, brand: b, asOf: new Date(nowMs).toISOString(), day: D, ly: LY, lw: lw };
  out.now = past ? await whole(D, 'Hour', 0) : await liveMetrics_(d, b, liveIso_(D, 0), endIso, 'Hour');
  out.last = await whole(LY, 'Hour', 0);
  out.lastWeek = await whole(lw, 'Hour', 0);
  // The 7 days to `day` (today so far included), by day — for TACoS yesterday and over the week.
  try { out.week = await liveMetrics_(d, b, liveIso_(liveShift_(D, -6), 0), endIso, 'Day'); } catch { out.week = []; }
  out.ads = await liveAdsRead_(d, b);                  // what the 15-minute job last stored — no Amazon call here
  try { out.shop = await liveShop_(d, b, D, LY, lw, dayEnd, past); } catch (e) { out.shop = { err: msgOf(e).slice(0, 200) }; }
  try { out.meta = await liveMeta_(d, b, D); } catch (e) { out.meta = { configured: true, err: msgOf(e).slice(0, 200) }; }
  return out;
}

/* ---- SHOPIFY ON THE LIVE PAGE ----
 * The brand's own Shopify store (Ridhi → SHOPIFY_*, CPC → CPC_SHOPIFY_*) by PACIFIC hour: today so far, the same weekday
 * last year and the same day last week. Sales = line-item price × quantity (not total_price); voided orders left out.
 * Finished days are kept in the script cache for six hours. Rows are { orders, units, sales }, one per hour. */
interface ShopHour { orders: number; units: number; sales: number }
export async function liveShopHours_(d: SalesDeps, b: Brand, day: string, endMs: number): Promise<ShopHour[]> {
  const prefix = shopPrefix(b);
  const startIso = liveIso_(day, 0), endIso = endMs ? new Date(endMs).toISOString() : liveIso_(liveShift_(day, 1), 0);
  const hours: ShopHour[] = [], fields = 'id,created_at,financial_status,line_items';
  const path = '/orders.json?status=any&limit=250&fields=' + fields
    + '&created_at_min=' + encodeURIComponent(startIso) + '&created_at_max=' + encodeURIComponent(endIso);
  let pageInfo: string | null = null, guard = 0;
  do {
    const r: ShopifyAnswer = await shopifyGet_(d, prefix, pageInfo ? '/orders.json?limit=250&fields=' + fields + '&page_info=' + encodeURIComponent(pageInfo) : path);
    ((r.json.orders || []) as J[]).forEach(o => {
      if (String(o.financial_status || '').toLowerCase() === 'voided') return;
      const at = new Date(o.created_at);
      if (formatDate(at, LIVE_TZ, 'yyyy-MM-dd') !== day) return;
      const h = Number(formatDate(at, LIVE_TZ, 'H'));
      while (hours.length <= h) hours.push({ orders: 0, units: 0, sales: 0 });
      const x = hours[h]!;
      ((o.line_items || []) as J[]).forEach(li => { const q = Number(li.quantity) || 0; x.units += q; x.sales += (Number(li.price) || 0) * q; });
      x.orders += 1;
    });
    pageInfo = shopifyNextPageInfo_(r.link);
  } while (pageInfo && ++guard < 100);
  // Today: an hour row up to the hour now running, even when it had no order. A finished day: all 24.
  const n = endMs ? Number(formatDate(new Date(endMs), LIVE_TZ, 'H')) + 1 : 24;
  while (hours.length < n) hours.push({ orders: 0, units: 0, sales: 0 });
  hours.forEach(x => { x.sales = Math.round(x.sales * 100) / 100; });
  return hours;
}
export async function liveShop_(d: SalesDeps, b: Brand, day: string, ly: string, lw: string, dayEnd: number, past: boolean): Promise<J> {
  const prefix = shopPrefix(b);
  if (!hasShopSetting(d.config, prefix + 'SHOPIFY_TOKEN')) return { err: 'no Shopify store set up for ' + b };
  const whole = (x: string) => liveCached_(d, 'live_shop_v1_' + b + '_' + x, () => liveShopHours_(d, b, x, 0));
  // fourWk: the same weekday four weeks back — the store's first sale was 28 Dec 2025, so until then last year has nothing
  // in it and this is the closest same-day comparison that does.
  const m4 = liveShift_(day, -28);
  const now = past ? await whole(day) : await liveShopHours_(d, b, day, dayEnd);
  const last = await whole(ly), lastWeek = await whole(lw), fourWk = await whole(m4);
  return { now: now, last: last, lastWeek: lastWeek, fourWk: fourWk, fourWkDay: m4 };
}

/* ---- META ADS ON THE LIVE PAGE (ready before the token is: it switches itself on) ----
 * Needs META_TOKEN and META_AD_ACCOUNT for Ridhi / CPC_META_AD_ACCOUNT for CPC ("act_123…" or the number). Optional
 * META_API_VERSION. Without them: { configured: false }. Answers { configured, at, days: { 'YYYY-MM-DD': { spend, clicks,
 * impressions, purchases, value } } } for the 8 days to `day`. Meta's own figures move every ~15 min: kept 5 minutes. */
export async function liveMeta_(d: SalesDeps, b: Brand, day: string): Promise<J> {
  const token = setting_(d, 'META_TOKEN');
  let acct = setting_(d, (b === 'CPC' ? 'CPC_' : '') + 'META_AD_ACCOUNT');
  if (!token || !acct) return { configured: false };
  acct = String(acct).replace(/^act_/, '');
  const ver = setting_(d, 'META_API_VERSION') || 'v23.0';
  const tr = JSON.stringify({ since: liveShift_(day, -7), until: day });
  const url = META_GRAPH + ver + '/act_' + acct + '/insights?level=account&time_increment=1'
    + '&fields=' + encodeURIComponent('spend,clicks,impressions,actions,action_values')
    + '&time_range=' + encodeURIComponent(tr);
  const ckey = 'live_meta_' + b + '_' + day;
  const cached = d.cache.get(ckey);
  if (cached) { try { return JSON.parse(cached); } catch { /* ask again */ } }
  const res = await metaGet(d.fetch, url, token);
  const body: J = JSON.parse(res.getContentText() || '{}');
  if (res.getResponseCode() >= 300) throw new Error('Meta ' + res.getResponseCode() + ': ' + ((body.error && body.error.message) || '').slice(0, 160));
  const pick = (list: J[] | undefined) => {          // the purchase count / value Meta reports, by the usual action types
    let v = 0; (list || []).forEach(a => { if (a.action_type === 'purchase' || a.action_type === 'omni_purchase') v = Math.max(v, Number(a.value) || 0); });
    return v;
  };
  const days: J = {};
  ((body.data || []) as J[]).forEach(r => {
    days[r.date_start] = { spend: Number(r.spend) || 0, clicks: Number(r.clicks) || 0, impressions: Number(r.impressions) || 0,
      purchases: pick(r.actions), value: pick(r.action_values) };
  });
  const out = { configured: true, at: new Date(d.now()).toISOString(), days: days };
  try { d.cache.put(ckey, JSON.stringify(out), 300); } catch { /* asked again next time */ }
  return out;
}

/* ---- AD SPEND ON THE LIVE PAGE ----
 * Apps Script's liveSnapshotJob (liveAdsTick_, batch 11) asks the Ads API for three daily campaign reports per brand
 * (Products, Brands, Display) and keeps them in the Script Property LIVE_ADS_<b>: { t: { sp|sb|sd: { days: {date: {impressions,
 * clicks, spend, orders, sales}}, at, pendingId, … err } } }. This only READS what was stored, and adds the three up.
 * ON THIS BACKEND NOTHING WRITES LIVE_ADS_<b> UNTIL BATCH 11 (a stored value, not a cache: the mirror cannot copy it), so
 * `ads` is null here until then — README: ?live=yoy is "SHADOW: switch only after batch 11". */
export const LIVE_ADS_TYPES: Record<string, { name: string }> = { sp: { name: 'Products' }, sb: { name: 'Brands' }, sd: { name: 'Display' } };
export const liveAdsKey_ = (b: Brand) => 'LIVE_ADS_' + b;
/** The three types added up, by day — what ?live=yoy hands the page. */
export async function liveAdsRead_(d: SalesDeps, b: Brand): Promise<J> {
  let s: J;
  try { s = JSON.parse((await stored_(d, liveAdsKey_(b))) || 'null'); } catch { return null; }
  if (!s || !s.t) return null;
  const days: J = {}, types: string[] = [], errs: string[] = [];
  let at = '';
  Object.keys(LIVE_ADS_TYPES).forEach(k => {
    const x = s.t[k]; if (!x) return;
    if (x.err) errs.push(LIVE_ADS_TYPES[k]!.name + ': ' + x.err);
    if (!x.days) return;
    types.push(LIVE_ADS_TYPES[k]!.name);
    if (x.at && (!at || x.at < at)) at = x.at;        // the oldest of the three is how fresh the total is
    Object.keys(x.days).forEach(dd => {
      const r = x.days[dd], t = days[dd] || (days[dd] = { impressions: 0, clicks: 0, spend: 0, orders: 0, sales: 0 });
      for (const f in t) t[f] += Number(r[f]) || 0;
    });
  });
  Object.keys(days).forEach(dd => { days[dd].spend = Math.round(days[dd].spend * 100) / 100; days[dd].sales = Math.round(days[dd].sales * 100) / 100; });
  return types.length ? { at: at, days: days, types: types, err: errs.join(' · ') } : (errs.length ? { err: errs.join(' · ') } : null);
}

/* ---- WEEK / MONTH / QUARTER / YEAR ----
 * The nightly run keeps every day's totals (cache "daily": { SP, CPC, SHOP: { date: [sales, units, orders] } }, about 800
 * days) and the last ~93 days of Sponsored Products spend per day ("ads"). This hands the page the slice it needs: finished
 * days only (today always comes from the live figures), the last days read again whole ("recent") laid over the nightly's,
 * CPC's Shopify store ("shopCPC"), and the daily ad archive's three types added up ("adsDay"). Nothing is asked of Amazon. */
export async function liveHist_(d: SalesDeps, dayIn: unknown): Promise<J> {
  let day = String(dayIn || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) day = formatDate(new Date(d.now()), LIVE_TZ, 'yyyy-MM-dd');
  const fromLy = liveShift_(day, -800);
  const cut = (o: J) => { const r: J = {}; Object.keys(o || {}).forEach(x => { if (x >= fromLy && x < day) r[x] = o[x]; }); return r; };
  const daily: J = (await cacheRead_(d, 'daily')) || {}, dd: J = daily.d || {}, ads: J = (await cacheRead_(d, 'ads')) || {}, ad: J = ads.d || {};
  const cpc: J = (await cacheRead_(d, 'shopCPC')) || {};
  const rec: J = (await cacheRead_(d, 'recent')) || {}, rd: J = rec.d || {}, hd: J = { SP: cut(dd.SP), CPC: cut(dd.CPC), SHOP: cut(dd.SHOP) };
  ['SP', 'CPC', 'SHOP'].forEach(k => { const r = cut(rd[k]); Object.keys(r).forEach(x => { hd[k][x] = r[x]; }); });
  let last = '';
  ['SP', 'CPC', 'SHOP'].forEach(k => { Object.keys(hd[k]).forEach(x => { if (x > last) last = x; }); });
  // Ad spend per day: the daily archive's three types added up (uploads included), else the nightly Products figure.
  const arc: J = (await cacheRead_(d, 'adsDay')) || {}, adOut: J = {};
  ['SP', 'CPC'].forEach(b => {
    const o = cut(ad[b]), A: J = arc[b] || {};
    Object.keys(A).forEach(x => {
      if (x < fromLy || x > day) return;
      const t = [0, 0, 0, 0, 0]; let any = false;
      ['sp', 'sb', 'sd'].forEach(k => { const r = A[x][k]; if (r) { any = true; for (let i = 0; i < 5; i++) t[i]! += Number(r[i]) || 0; } });
      if (any) { t[2] = Math.round(t[2]! * 100) / 100; t[4] = Math.round(t[4]! * 100) / 100; o[x] = t; }
    });
    adOut[b] = o;
  });
  return { ok: true, at: daily.at || '', through: last, from: fromLy,      // ok: Sellora's baCall reads any answer without it as a failure
    d: { SP: hd.SP, CPC: hd.CPC, SHOP: hd.SHOP, SHOP_CPC: cut(cpc.d) }, shopCpcFrom: cpc.back || '', recentAt: rec.at || '',
    ads: adOut, adsAt: ads.at || '' };
}

/* ?live=range&brand=SP|CPC&from=YYYY-MM-DD&to=YYYY-MM-DD&shift=364|365
 *   → { ok, brand, asOf, from, to, lyFrom, lyTo, dates:[…], lyDates:[…], now:{date: row}, last:{lyDate: row} }
 * A run of days this year (up to now — days still to come are simply absent) against the same run `shift` days earlier
 * (364 = same weekday, 365 = same date). */
export async function liveRange_(d: SalesDeps, brand: unknown, fromIn: unknown, toIn: unknown, shiftIn: unknown): Promise<J> {
  const re = /^\d{4}-\d{2}-\d{2}$/;
  if (!re.test(String(fromIn || '')) || !re.test(String(toIn || ''))) return { ok: false, error: 'from and to must be YYYY-MM-DD.' };
  const from = String(fromIn), to = String(toIn);
  if (from > to) return { ok: false, error: 'from is after to.' };
  const shift = Number(shiftIn) || 364;
  if (shift < 360 || shift > 371) return { ok: false, error: 'shift must be about a year (364 or 365 days).' };
  const n = Math.round((new Date(to + 'T12:00:00Z').getTime() - new Date(from + 'T12:00:00Z').getTime()) / 864e5) + 1;
  if (n > 62) return { ok: false, error: 'Pick 62 days or fewer.' };
  const b = setBrand_(brand), nowMs = d.now();
  const dates: string[] = [], lyDates: string[] = [];
  for (let i = 0; i < n; i++) { dates.push(liveShift_(from, i)); lyDates.push(liveShift_(from, i - shift)); }
  const lyFrom = lyDates[0]!, lyTo = lyDates[n - 1]!;
  const byDay = (rows: LiveRow[]) => { const o: J = {}; rows.forEach(r => { o[String(r.t).slice(0, 10)] = r; }); return o; };
  const out: J = { ok: true, brand: b, asOf: new Date(nowMs).toISOString(), from: from, to: to, lyFrom: lyFrom, lyTo: lyTo,
    dates: dates, lyDates: lyDates, now: {}, last: {} };
  out.last = byDay(await liveCached_(d, 'live_v1_' + b + '_range_' + lyFrom + '_' + lyTo, () =>
    liveMetrics_(d, b, liveIso_(lyFrom, 0), liveIso_(liveShift_(lyTo, 1), 0), 'Day')));
  const start = new Date(liveIso_(from, 0)).getTime();
  if (start < nowMs) {
    const endMs = new Date(liveIso_(liveShift_(to, 1), 0)).getTime();
    out.now = byDay(endMs <= nowMs
      ? await liveCached_(d, 'live_v1_' + b + '_range_' + from + '_' + to, () => liveMetrics_(d, b, liveIso_(from, 0), liveIso_(liveShift_(to, 1), 0), 'Day'))
      : await liveMetrics_(d, b, liveIso_(from, 0), new Date(nowMs).toISOString(), 'Day'));
  }
  return out;
}

/* ---- MONTH BY MONTH, PER ASIN AND SKU ----
 * Apps Script's liveMonthsTick_ (batch 11) builds cache "monthAsin" a slice at a time (work in progress in "monthWip");
 * uploaded Ads console reports are in "monthAds"; live.html's MSI data in "amzPage". This only reads them. */
export const LIVE_MONTHS_FROM = '2025-01';
export async function liveMonths_(d: SalesDeps): Promise<J> {
  const c: J = (await cacheRead_(d, 'monthAsin')) || {}, a: J = (await cacheRead_(d, 'monthAds')) || {}, w: J = (await cacheRead_(d, 'monthWip')) || {};
  return { ok: true, at: c.at || '', from: LIVE_MONTHS_FROM, d: c.d || null, ads: a.d || {}, adsAt: a.at || '', files: a.files || [],
    building: w.day ? { book: w.book, row: w.row, of: ORDERS_DATA_IDS.length } : null,
    amz: (await cacheRead_(d, 'amzPage')) || null };                // live.html's MSI tab rides along
}
