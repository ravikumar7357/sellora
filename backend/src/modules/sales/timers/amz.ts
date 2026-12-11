/* MSI: EVERYTHING ELSE AMAZON GIVES, FOR live.html (batch 11b-4, Vishesh; SalesLive.gs liveAmzTick_ and its readers).
 * Per brand, in cache amzPage (live.html gets it inside the months copy: liveMonths_ → liveMonthsPublish_):
 *   tr / trLy  Sales & Traffic (GET_SALES_AND_TRAFFIC_REPORT) for the last 30 finished days and the same 30 days a year back
 *              (364 days, same weekdays): per day sessions, page views, Buy Box %, unit session %, units, ordered sales,
 *              order items, B2B; per child ASIN the same over the 30 days (top 60 by sales).
 *   inv        the inventory figures, at most once an hour (11b-6, decision B done): Apps Script reads the inventory sync's
 *              per-SKU snapshot (Firestore inv_<b>); Sellora reads its own hourly copy of the same set (sellora.erp_stock,
 *              made by `sellora erp-copy` from the ERP's endpoint — the live job never calls that endpoint). No copy yet:
 *              no rows, so inv keeps its last copy, as Apps Script's does with no rows. A failed read: invErr.
 *   age        FBA Inventory Planning: units per age bucket, storage cost, the oldest stock.
 *   sqp        Brand Analytics Search Query Performance for a full month, summed over the brand's ASINs per query.
 *   bask       Brand Analytics Market Basket for a full month: our own pairs, other sellers' products bought with ours.
 * Reports are asked one run and collected a later one (state in cache amzWip); traffic and age once a day, Brand Analytics
 * once a month. Each brand's figures keep their last good copy if a report fails; the error is kept beside them.
 *
 * REUSED, NOT COPIED: trafficCreate_ (modules/ads/weekly.ts, batch 6), ageCreate_ / agePoll_ (modules/inventory/age.ts,
 * batch 4), and Vansh's baCreate_ / sqpAllCollect_ / basketAsk_ / basketAll_ / baPeriodWindow_ (modules/listing/reports.ts).
 * READS ONLY: createReport (Amazon only builds a file; the four types are on the read-only list), getReport,
 * getReportDocument, the file's download. The traffic download, liveAmzDoc_, is in modules/ads/timers/report-doc.ts: no
 * file in modules/sales may fetch by itself (Vansh's guard, test/shopify-meta-readonly.test.ts). */
import type { Brand } from '../../../core/amazon/types.ts';
import { formatDate } from '../../../core/gas/utilities.ts';
import type { TimerDeps } from '../../ads/timers/deps.ts';
import { cacheRead_, cacheWrite_ } from '../../ads/timers/deps.ts';
import { liveAmzDoc_ } from '../../ads/timers/report-doc.ts';
import { trafficCreate_ } from '../../ads/weekly.ts';
import { ageCreate_, agePoll_ } from '../../inventory/age.ts';
import { baCreate_, baPeriodWindow_, basketAll_, basketAsk_, sqpAllCollect_ } from '../../listing/reports.ts';
import { LIVE_TZ, liveShift_ } from '../live.ts';
import { msgOf } from '../plumbing.ts';
import { LIVE_JOB, liveInventoryDeps, liveListingDeps, liveStock_, type J, type LiveCtx } from './deps.ts';

export const LIVE_AMZ_TASKS = ['tr', 'trLy', 'age', 'sqp', 'bask'] as const;
export type LiveAmzTask = typeof LIVE_AMZ_TASKS[number];
const AMZ_BRANDS: readonly Brand[] = ['SP', 'CPC'];
const HOUR = 3600000;

/** The month Brand Analytics is asked for: baPeriodWindow_('MONTH', 1), the full month before last (kept as Apps Script). */
const baMonth_ = (d: TimerDeps) => baPeriodWindow_(d.now(), 'MONTH', 1).start.toISOString().slice(0, 7);

/** What a task's figures are for: Brand Analytics per month, the rest per day. Asked again when this moves on. */
export function liveAmzKey_(d: TimerDeps, t: LiveAmzTask, day: string): string {
  if (t === 'sqp' || t === 'bask') return baMonth_(d);
  return day;
}

async function liveAmzAsk_(d: TimerDeps, b: Brand, t: LiveAmzTask, day: string): Promise<J> {
  if (t === 'tr') return trafficCreate_(d, b, liveShift_(day, -30), liveShift_(day, -1));
  if (t === 'trLy') return trafficCreate_(d, b, liveShift_(day, -394), liveShift_(day, -365));
  if (t === 'age') return ageCreate_(liveInventoryDeps(d), b);
  if (t === 'sqp') return baCreate_(liveListingDeps(d), b, 'sqp', 'MONTH', '', 1);
  return basketAsk_(liveListingDeps(d), b, 'MONTH', 1);
}

/** Sales & Traffic → { days: [[date, sessions, pageViews, buyBox%, unitSession%, units, sales, orderItems, b2bSales, b2bUnits]],
 *  asins: [[asin, sessions, pageViews, buyBox%, unitSession%, units, sales, b2bSales]] }. */
export function liveAmzTraffic_(text: string): J {
  const j: J = JSON.parse(text || '{}'), n = (v: unknown) => Number(v) || 0, r2 = (v: number) => Math.round(v * 100) / 100;
  const days = ((j.salesAndTrafficByDate || []) as J[]).map(x => {
    const s = x.salesByDate || {}, t = x.trafficByDate || {};
    return [String(x.date || '').slice(0, 10), n(t.sessions), n(t.pageViews), r2(n(t.buyBoxPercentage)), r2(n(t.unitSessionPercentage)),
      n(s.unitsOrdered), r2(n((s.orderedProductSales || {}).amount)), n(s.totalOrderItems), r2(n((s.orderedProductSalesB2B || {}).amount)), n(s.unitsOrderedB2B)];
  }).filter(r => r[0]).sort((a, b) => (a[0]! < b[0]! ? -1 : 1));
  const by: J = {};
  ((j.salesAndTrafficByAsin || []) as J[]).forEach(x => {
    const a = String(x.childAsin || x.parentAsin || '').trim().toUpperCase(); if (!a) return;
    const s = x.salesByAsin || {}, t = x.trafficByAsin || {}, o = by[a] || (by[a] = [a, 0, 0, 0, 0, 0, 0, 0, 0]);
    o[1] += n(t.sessions); o[2] += n(t.pageViews); o[5] += n(s.unitsOrdered); o[6] += n((s.orderedProductSales || {}).amount);
    o[7] += n((s.orderedProductSalesB2B || {}).amount);
    o[8] += n(t.buyBoxPercentage) * n(t.pageViews);   // Buy Box % weighted by page views, divided out below
  });
  const asins = Object.keys(by).map(a => {
    const o = by[a];
    return [a, o[1], o[2], o[2] ? r2(o[8] / o[2]) : 0, o[1] ? r2(o[5] / o[1] * 100) : 0, o[5], r2(o[6]), r2(o[7])];
  }).sort((x, y) => y[6] - x[6]).slice(0, 60);
  return { days, asins, nAsins: Object.keys(by).length };
}

/** FBA Inventory Planning → { cols, tot, storage, available, skus, oldest: the 25 SKUs with most units in the two oldest buckets }. */
export async function liveAmzAge_(d: TimerDeps, b: Brand, id: string): Promise<J> {
  const g: J = await agePoll_(liveInventoryDeps(d), b, id);
  if (!g.ok) return { dead: g.error || 'failed' };
  if (g.status !== 'done') return { wait: g.status };
  const cols: string[] = g.ageCols || [], tot = cols.map(() => 0);
  let storage = 0, avail = 0;
  ((g.rows || []) as J[]).forEach(({ age, storage: cost, available }) => { cols.forEach((c, i) => { tot[i]! += age[c] || 0; }); storage += cost || 0; avail += available || 0; });
  const old = cols.slice(-2);                            // the two oldest buckets Amazon reports
  const top = ((g.rows || []) as J[]).map(r => ({ r, o: old.reduce((t, c) => t + (r.age[c] || 0), 0) }))
    .filter(q => q.o > 0).sort((p, q) => q.o - p.o).slice(0, 25)
    .map(({ r: { sku, asin, available, age, storage: cost } }) => [sku, asin, available, cols.map(c => age[c] || 0), Math.round((cost || 0) * 100) / 100]);
  return { v: { cols, tot, storage: Math.round(storage * 100) / 100, available: avail, skus: g.total || 0, oldest: top } };
}

/** Search Query Performance → per query over the brand's ASINs: the 40 with most orders, the 20 biggest with none. */
export async function liveAmzSqp_(d: TimerDeps, b: Brand, id: string): Promise<J> {
  const p: J = await sqpAllCollect_(liveListingDeps(d), b, id, '');
  if (!p.ok) return { dead: p.error || 'failed' };
  if (p.status !== 'done') return { wait: p.status };
  const by: J = {};
  Object.keys(p.d || {}).forEach(a => {
    ((p.d[a] || []) as J[]).forEach(r => {
      const q = by[r.q] || (by[r.q] = { q: r.q, vol: 0, i: 0, c: 0, cart: 0, o: 0, mktI: 0, mktC: 0, mktO: 0, asins: 0 });
      q.vol = Math.max(q.vol, r.vol); q.mktI = Math.max(q.mktI, r.mktI); q.mktC = Math.max(q.mktC, r.mktC); q.mktO = Math.max(q.mktO, r.mktO);
      q.i += r.i; q.c += r.c; q.cart += r.cart; q.o += r.o; q.asins++;
    });
  });
  const list: J[] = Object.keys(by).map(k => by[k]);
  const row = (q: J) => [q.q, q.vol, q.i, q.mktI, q.c, q.mktC, q.cart, q.o, q.mktO, q.asins];
  const top = list.slice().sort((x, y) => (y.o - x.o) || (y.vol - x.vol)).slice(0, 40).map(row);
  const miss = list.filter(q => q.vol > 0 && q.o === 0).sort((x, y) => y.vol - x.vol).slice(0, 20).map(row);
  return { v: { month: baMonth_(d), queries: list.length, top, missed: miss } };
}

/** Market Basket → our own pairs (top 20) and other sellers' products bought with ours (top 20). */
export async function liveAmzBasket_(d: TimerDeps, b: Brand, id: string): Promise<J> {
  const g: J = await basketAll_(liveListingDeps(d), b, id);
  if (!g.ok) return { dead: g.error || 'failed' };
  if (g.status !== 'done') return { wait: g.status };
  const pairs = ((g.pairs || []) as J[]).slice(0, 20).map(x => [x.a, x.aSku || '', x.b, x.bSku || '', x.share || 0, String(x.title || '').slice(0, 80)]);
  const gaps = ((g.gaps || []) as J[]).slice(0, 20).map(x => [x.asin, String(x.title || '').slice(0, 80), x.n || 0, x.best || 0]);
  return { v: { month: baMonth_(d), pairs, gaps } };
}

/** The inventory figures from the ERP's stock set { idx, rows } (SalesLive.gs liveAmzInv_, line for line, without its read
 *  invReadSet_): every column looked up BY NAME in idx.cols (the monthly "Rec." columns move the rest); the totals; the
 *  SKUs out of stock that still sold in the last 30 days (most sold first) and the low ones (under 21 days of stock by air,
 *  fewest days first), 30 of each; at = the ERP's idx.at. No rows (or no set) → null. */
export function liveAmzInvFrom_(set: { idx?: J; rows?: unknown[][] } | null): J | null {
  const S: J = set || {}, cols: string[] = (S.idx || {}).cols || [], rows: J[] = S.rows || [];
  if (!rows.length) return null;
  const ix: J = {}; cols.forEach((c, i) => { ix[c] = i; });
  const g = (r: J, c: string): number => (ix[c] == null ? 0 : (Number(r[ix[c]]) || 0));
  const s = (r: J, c: string): string => (ix[c] == null ? '' : String(r[ix[c]] || ''));
  const T = { skus: 0, total: 0, ful: 0, res: 0, uns: 0, inbound: 0, awd: 0, awdT: 0, l30: 0, l90amt: 0, oos: 0, oosSelling: 0 };
  const low: J[] = [], out: J[] = [];
  rows.forEach(r => {
    T.skus++; T.total += g(r, 'Total Stock'); T.ful += g(r, 'fulfillable'); T.res += g(r, 'reserved'); T.uns += g(r, 'Unsellable');
    T.inbound += g(r, 'inbound_working') + g(r, 'inbound_shipped') + g(r, 'inbound_receiving');
    T.awd += g(r, 'AWD Available'); T.awdT += g(r, 'AWD Transit'); T.l30 += g(r, 'Last 30 Days'); T.l90amt += g(r, 'Last 90 Days $');
    const l30 = g(r, 'Last 30 Days'), ful = g(r, 'fulfillable'), dos = g(r, 'Air DoS');
    const row = [s(r, 'SKU'), s(r, 'ASIN'), s(r, 'Color'), s(r, 'Size'), ful, g(r, 'inbound_working') + g(r, 'inbound_shipped') + g(r, 'inbound_receiving'), g(r, 'AWD Available') + g(r, 'AWD Transit'), l30, Math.round(dos)];
    if (ful <= 0) { T.oos++; if (l30 > 0) { T.oosSelling++; out.push(row); } }
    else if (l30 > 0 && dos > 0 && dos < 21) low.push(row);
  });
  out.sort((a, b) => b[7] - a[7]); low.sort((a, b) => a[8] - b[8] || b[7] - a[7]);
  T.l90amt = Math.round(T.l90amt);
  return { at: (S.idx || {}).at || 0, t: T, out: out.slice(0, 30), low: low.slice(0, 30) };
}

/** liveAmzInv_: the inventory figures from Sellora's copy of the ERP's stock (liveStock_). Never copied = no rows → null
 *  (amzPage.<b>.inv keeps its last copy). No store, or a store that fails: it throws (→ invErr, as in Apps Script). */
export async function liveAmzInv_(d: TimerDeps, b: Brand): Promise<J | null> {
  return liveAmzInvFrom_(await liveStock_(d, b));   // never copied (null): no rows → null
}

export async function liveAmzTick_(x: LiveCtx): Promise<void> {
  const d = x.d, day = formatDate(new Date(d.now()), LIVE_TZ, 'yyyy-MM-dd'), deadline = d.now() + 100000;
  const page: J = (await cacheRead_(d, 'amzPage')) || {}, wip: J = (await cacheRead_(d, 'amzWip')) || {};
  let changed = false;
  for (const b of AMZ_BRANDS) {
    const P = page[b] || (page[b] = {}), W = wip[b] || (wip[b] = {});
    // Inventory: from the snapshot, at most once an hour.
    if (d.now() < deadline && (!P.invReadAt || d.now() - P.invReadAt > HOUR)) {
      try { const iv = await liveAmzInv_(d, b); if (iv) { P.inv = iv; changed = true; } P.invReadAt = d.now(); P.invErr = ''; }
      catch (e) { P.invErr = msgOf(e).slice(0, 200); P.invReadAt = d.now(); }
    }
    for (const t of LIVE_AMZ_TASKS) {
      if (d.now() > deadline) continue;
      const w = W[t] || (W[t] = {}), want = liveAmzKey_(d, t, day);
      try {
        if (w.id) {
          let got: J;
          if (t === 'tr' || t === 'trLy') { const doc = await liveAmzDoc_(d, b, w.id); got = doc.dead ? { dead: doc.dead } : doc.wait ? { wait: doc.wait } : { v: liveAmzTraffic_(doc.text) }; }
          else if (t === 'age') got = await liveAmzAge_(d, b, w.id);
          else if (t === 'sqp') got = await liveAmzSqp_(d, b, w.id);
          else got = await liveAmzBasket_(d, b, w.id);
          if (got.wait && d.now() - (w.askedMs || 0) < 6 * HOUR) continue;      // still building: next run
          if (got.v) { got.v.from = w.from || ''; got.v.to = w.to || ''; P[t] = got.v; P[t + 'At'] = new Date(d.now()).toISOString(); P[t + 'Err'] = ''; changed = true; }
          else P[t + 'Err'] = got.dead ? String(got.dead).slice(0, 300) : 'report took too long';
          w.id = ''; w.done = w.key; continue;
        }
        if (w.done === want) continue;
        const r = await liveAmzAsk_(d, b, t, day);
        if (r && r.reportId) {
          w.id = r.reportId; w.key = want; w.askedMs = d.now();
          w.from = t === 'tr' ? liveShift_(day, -30) : t === 'trLy' ? liveShift_(day, -394) : '';
          w.to = t === 'tr' ? liveShift_(day, -1) : t === 'trLy' ? liveShift_(day, -365) : '';
        } else { P[t + 'Err'] = String((r && r.error) || 'no report id').slice(0, 300); w.done = want; changed = true; }
      } catch (e) { P[t + 'Err'] = msgOf(e).slice(0, 300); w.id = ''; w.done = want; changed = true; }
    }
  }
  if (changed) { page.at = new Date(d.now()).toISOString(); await cacheWrite_(d, LIVE_JOB, 'amzPage', page); x.wrote.push('amzPage'); }
  await cacheWrite_(d, LIVE_JOB, 'amzWip', wip);
  x.wrote.push('amzWip');
}
