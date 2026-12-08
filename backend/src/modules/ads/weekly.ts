/* WeeklyPpc.gs: the Weekly PPC & Organic dashboard and Account trends, translated line for line (batch 6, 8 Dec 2026).
 *
 *   GET ?weekly=keys&weeks=                       weeklyKeys_: the week keys (Sundays), oldest first (date maths only)
 *   GET ?weekly=sales&book=&start=&n=&weeks=      weeklySalesChunk_: one slice of one Orders book, per ASIN per week
 *   GET ?daily=sales&book=&start=&n=&days=        dailySalesChunk_: one slice, whole account per day [sales, units, orders]
 *   GET ?traffic=create&brand=&start=&end=        trafficCreate_: ask for GET_SALES_AND_TRAFFIC_REPORT (a report = a READ)
 *   GET ?traffic=status&brand=&id=                trafficStatus_
 *   GET ?traffic=fetch&brand=&doc=                trafficFetch_: { ASIN: [sessions, pageViews, units, sales, buyBoxViews] }
 *
 * THE ORDERS come through bookOpen_ (core/data/books.ts, FriBooks.gs): book 0 = Ridhi ("Orders"), book 1 = CPC
 * ("CPC Orders"), the same rows, columns and row numbers Apps Script reads, from Sellora's hourly copy of the ERP's orders.
 * Weeks run SUNDAY→SATURDAY (Seller Central's own weeks). Amazon's days are Pacific. */
import { urlFetch } from '../../core/gas/url-fetch.ts';
import { formatDate, ungzip } from '../../core/gas/utilities.ts';
import { ORDERS_DATA_IDS, openBooks, toMs_, type Book, type Sheet } from '../../core/data/books.ts';
import type { Brand } from '../../core/amazon/types.ts';
import { weekKeyOf_ } from './ppc.ts';
import { ASIN_DAY_WINDOW, ORDERS_PT, SALES30_CHUNK, chanOk_, type AdsDeps, type J } from './plumbing.ts';

/** WeeklyPpc.gs WEEKLY_WEEKS: the default number of weeks the dashboard covers. */
export const WEEKLY_WEEKS = 26;

const IDS: readonly string[] = ORDERS_DATA_IDS;

/** The week keys the dashboard covers, oldest first, ending with the week in progress. */
export function weeklyKeys_(d: AdsDeps, weeks: unknown): string[] {
  const n = Math.min(Math.max(Number(weeks) || WEEKLY_WEEKS, 1), 104);
  // Which week we are in is a question about the MARKETPLACE's day: "now" becomes the PT trading date first.
  const todayPt = formatDate(new Date(d.now()), ORDERS_PT, 'yyyy-MM-dd');
  const thisWeek = weekKeyOf_(Date.parse(todayPt + 'T00:00:00Z'));
  const base = new Date(thisWeek + 'T00:00:00Z').getTime();
  const out: string[] = [];
  for (let i = n - 1; i >= 0; i--) out.push(formatDate(new Date(base - i * 7 * 86400000), 'UTC', 'yyyy-MM-dd'));
  return out;
}

export const atPt = (d: AdsDeps) => formatDate(new Date(d.now()), ORDERS_PT, 'yyyy-MM-dd HH:mm') + ' PT';

/** Open book #ix and find its Orders tab, as both readers do. { err } = the answer to send back. */
/** The Orders sheet of book `ix` (FriBooks.gs bookOpen_), or the error answer. Also V2Orders.gs's (timers/v2.ts). */
export async function ordersTab(d: AdsDeps, ix: number): Promise<{ sh: Sheet | null } | { err: J }> {
  const id = IDS[ix];
  if (!id) return { err: { ok: false, error: 'No orders workbook #' + ix + '.' } };
  let ss: Book;
  try { ss = await openBooks({ orders: d.orders, catalog: d.catalog }).bookOpen_(id); }
  catch (e) { return { err: { ok: false, error: 'Could not open orders workbook #' + ix + ': ' + e } }; }
  let sh: Sheet | null = null;
  ['Orders', 'CPC Orders'].forEach(t => { if (!sh) sh = ss.getSheetByName(t); });
  return { sh };
}

/**
 * One bounded slice of the Orders scan, bucketed by week. Follow `next` until it is 0.
 * Shape: { ASIN: { '2026-05-10': [units, revenue], … } }. The per-day breakdown (`asinDays`) is built only when asked for
 * (withDays: only the nightly run asks; the ?weekly=sales route never passes it).
 */
export async function weeklySalesChunk_(d: AdsDeps, bookIx: unknown, startRow: unknown, nRows: unknown, weeks: unknown, withDays?: unknown): Promise<J> {
  const ix = Number(bookIx) || 0;
  const t = await ordersTab(d, ix);
  if ('err' in t) return t.err;
  const sh = t.sh;
  if (!sh) return { ok: true, book: ix, lastRow: 0, read: 0, next: 0, done: true, asins: {} };

  const lastRow = sh.getLastRow();
  const start = Math.max(2, Number(startRow) || 2);
  if (lastRow < 2 || start > lastRow) {
    return { ok: true, book: ix, lastRow: lastRow, read: 0, next: 0, done: true, asins: {} };
  }
  const n = Math.min(Math.max(1, Math.min(Number(nRows) || SALES30_CHUNK, SALES30_CHUNK)), lastRow - start + 1);

  const keys = weeklyKeys_(d, weeks), first = keys[0]!;
  const want: Record<string, number> = {};
  keys.forEach(k => { want[k] = 1; });

  const wantDays = !!withDays && String(withDays) !== 'false' && String(withDays) !== '0';
  const dayFrom = wantDays ? formatDate(new Date(d.now() - ASIN_DAY_WINDOW * 86400000), ORDERS_PT, 'yyyy-MM-dd') : '';

  const out: Record<string, Record<string, number[]>> = {}, outDays: Record<string, Record<string, number[]>> = {};
  const data = await sh.getRange(start, 1, n, 10).getValues();
  for (let i = 0; i < data.length; i++) {
    const r = data[i]!;
    const asin = String(r[4] || '').trim().toUpperCase(); if (!asin) continue;
    if (String(r[9] || '').toUpperCase() === 'MCF') continue;
    if (!chanOk_(r[8])) continue;                    // other marketplaces, other currencies
    if (String(r[7] || '').toLowerCase() === 'cancelled') continue;
    const dMs = toMs_(r[2], d.config.SCRIPT_TZ); if (!dMs) continue;
    const units = Number(r[5]) || 0, rev = Number(r[6]) || 0;

    // toMs_ hands back UTC midnight of the calendar date the cell holds, so formatting it in UTC returns that date.
    if (wantDays) {
      const day = formatDate(new Date(dMs), 'UTC', 'yyyy-MM-dd');
      if (day >= dayFrom) {
        const ad = outDays[asin] || (outDays[asin] = {});
        const bd = ad[day] || (ad[day] = [0, 0]);
        bd[0]! += units; bd[1]! += rev;
      }
    }

    const wk = weekKeyOf_(dMs);
    if (wk < first || !want[wk]) continue;          // outside the window
    const a = out[asin] || (out[asin] = {});
    const b = a[wk] || (a[wk] = [0, 0]);
    b[0]! += units;
    b[1]! += rev;
  }

  const next = start + n;
  return {
    ok: true, book: ix, books: IDS.length, weeks: keys,
    lastRow: lastRow, read: n, next: next > lastRow ? 0 : next, done: next > lastRow,
    at: atPt(d),
    asins: out, asinDays: wantDays ? outDays : undefined, dayFrom: dayFrom,
  };
}

/**
 * Account trends: one row per DAY, whole account: { 'yyyy-MM-dd': [sales, units, orders] }. Orders are counted DISTINCT
 * by Order ID (a change of order id between neighbouring lines is a new order).
 */
export async function dailySalesChunk_(d: AdsDeps, bookIx: unknown, startRow: unknown, nRows: unknown, days: unknown): Promise<J> {
  const ix = Number(bookIx) || 0;
  const t = await ordersTab(d, ix);
  if ('err' in t) return t.err;
  const sh = t.sh;
  if (!sh) return { ok: true, book: ix, lastRow: 0, read: 0, next: 0, done: true, dates: {} };

  const lastRow = sh.getLastRow();
  const start = Math.max(2, Number(startRow) || 2);
  if (lastRow < 2 || start > lastRow) {
    return { ok: true, book: ix, lastRow: lastRow, read: 0, next: 0, done: true, dates: {} };
  }
  const n = Math.min(Math.max(1, Math.min(Number(nRows) || SALES30_CHUNK, SALES30_CHUNK)), lastRow - start + 1);

  const back = Math.min(Math.max(Number(days) || 400, 1), 800);
  const todayStr = formatDate(new Date(d.now()), ORDERS_PT, 'yyyy-MM-dd');
  const cutoff = new Date(todayStr + 'T00:00:00Z').getTime() - back * 86400000;

  const out: Record<string, number[]> = {};
  let firstOrder = '', lastOrder = '', prevOrder = '';
  let lastMs = -1, lastDay = '';
  const data = await sh.getRange(start, 1, n, 10).getValues();
  for (let i = 0; i < data.length; i++) {
    const r = data[i]!;
    if (String(r[9] || '').toUpperCase() === 'MCF') continue;
    if (!chanOk_(r[8])) continue;                    // other marketplaces, other currencies
    if (String(r[7] || '').toLowerCase() === 'cancelled') continue;
    const dMs = toMs_(r[2], d.config.SCRIPT_TZ); if (!dMs || dMs < cutoff) continue;
    if (dMs !== lastMs) { lastMs = dMs; lastDay = formatDate(new Date(dMs), 'UTC', 'yyyy-MM-dd'); }
    const b = out[lastDay] || (out[lastDay] = [0, 0, 0]);   // sales, units, orders
    b[0]! += Number(r[6]) || 0;
    b[1]! += Number(r[5]) || 0;
    const oid = r[0] ? String(r[0]) : '';
    if (oid) {
      if (!firstOrder) firstOrder = oid;
      if (oid !== prevOrder) { b[2]! += 1; prevOrder = oid; }
      lastOrder = oid;
    }
  }
  Object.keys(out).forEach(k => { out[k]![0] = Math.round(out[k]![0]! * 100) / 100; });

  const next = start + n;
  return {
    ok: true, book: ix, books: IDS.length,
    lastRow: lastRow, read: n, next: next > lastRow ? 0 : next, done: next > lastRow,
    // The caller uses these to avoid counting one order twice when its lines straddle a chunk edge.
    firstOrder: firstOrder, lastOrder: lastOrder,
    at: atPt(d),
    dates: out,
  };
}

/* ---------- Sessions: SP-API Sales & Traffic, one report per week ---------- */

export async function trafficCreate_(d: AdsDeps, brand: Brand, startDate: unknown, endDate: unknown): Promise<J> {
  const body = {
    reportType: 'GET_SALES_AND_TRAFFIC_REPORT',
    marketplaceIds: [d.sp.marketplaceId_(brand)],
    dataStartTime: String(startDate) + 'T00:00:00Z',     // no start= → 'undefinedT00:00:00Z', as Apps Script sends it
    dataEndTime: String(endDate) + 'T23:59:59Z',
    reportOptions: { asinGranularity: 'CHILD', dateGranularity: 'DAY' },
  };
  const r = await d.sp.sp_<J>(brand, '/reports/2021-06-30/reports', 'post', body);
  return { ok: true, brand: brand, reportId: r.reportId || '', start: startDate, end: endDate };
}

export async function trafficStatus_(d: AdsDeps, brand: Brand, id: unknown): Promise<J> {
  if (!id) return { ok: false, error: 'No reportId given.' };
  const r = await d.sp.sp_<J>(brand, '/reports/2021-06-30/reports/' + encodeURIComponent(String(id)));
  const s = r.processingStatus || '';
  return {
    ok: true, status: s, ready: s === 'DONE', doc: r.reportDocumentId || '',
    // FATAL usually means "no data for this range"; the caller decides.
    dead: s === 'FATAL' || s === 'CANCELLED',
  };
}

/** Shape: { ASIN: [sessions, pageViews, unitsOrdered, orderedProductSales, buyBoxPageViews] }. buyBoxPageViews =
 *  buyBoxPercentage × pageViews / 100 (a count, so sizes and weeks add up). */
export async function trafficFetch_(d: AdsDeps, brand: Brand, docId: unknown): Promise<J> {
  if (!docId) return { ok: false, error: 'No document id given.' };
  const doc = await d.sp.sp_<J>(brand, '/reports/2021-06-30/documents/' + encodeURIComponent(String(docId)));
  if (!doc.url) return { ok: false, error: 'Report document carries no download url.' };
  const resp = await urlFetch(doc.url, { muteHttpExceptions: true }, d.fetch);
  if (resp.getResponseCode() >= 300) throw new Error('Report download failed (' + resp.getResponseCode() + ').');
  let text: string;
  if (String(doc.compressionAlgorithm || '').toUpperCase() === 'GZIP') {
    text = ungzip(resp.getBlob().setContentType('application/x-gzip')).getDataAsString();
  } else {
    text = resp.getContentText();
  }
  const j: J = JSON.parse(text || '{}');
  const rows: J[] = j.salesAndTrafficByAsin || [];
  const out: Record<string, number[]> = {};
  for (let i = 0; i < rows.length; i++) {
    const x = rows[i];
    const asin = String(x.childAsin || x.parentAsin || '').trim().toUpperCase(); if (!asin) continue;
    const tr = x.trafficByAsin || {}, s = x.salesByAsin || {};
    const b = out[asin] || (out[asin] = [0, 0, 0, 0, 0]);
    b[0]! += Number(tr.sessions) || 0;
    b[1]! += Number(tr.pageViews) || 0;
    b[2]! += Number(s.unitsOrdered) || 0;
    b[3]! += Number((s.orderedProductSales || {}).amount) || 0;
    b[4]! += (Number(tr.buyBoxPercentage) || 0) * (Number(tr.pageViews) || 0) / 100;
  }
  Object.keys(out).forEach(a => {
    out[a]![3] = Math.round(out[a]![3]! * 100) / 100;
    out[a]![4] = Math.round(out[a]![4]!);
  });
  return { ok: true, n: Object.keys(out).length, asins: out };
}
