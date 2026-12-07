/* THE 30-DAY SALES SCAN — Research.gs sales30All_ / sales30Chunk_ (+ sales30ByAsin_, toMs_, Code.gs chanOk_), translated
 * line for line (batch 7c, 7 Dec 2026). For the Listing launch review (listing/launch.js): every ASIN that sold in the last
 * 30 days, [units, revenue].
 *
 *   GET ?sales30=chunk&book=&start=&n=   sales30Chunk_: ONE bounded slice of one book (the caller follows `next` until 0)
 *   GET ?sales30=1                        sales30All_: the whole scan in one go
 *
 * THE ORDERS come from the OrdersStore (core/db/orders.ts), not from the ERP's two workbooks: book 0 = Ridhi ("Orders"),
 * book 1 = CPC ("CPC Orders"); a book's rows are numbered from 2 in the store's fixed order (day, order id, SKU), so
 * start / n / lastRow / next keep their meaning. Batch 2 builds the Supabase orders store; until then there is none, and
 * the scan answers as Apps Script answers a workbook it cannot open (chunk: "Could not open orders workbook #…";
 * the whole scan: that book is skipped).
 *
 * Same rules as today: MCF rows, other sales channels (only amazon.com, or no channel at all, count) and cancelled orders
 * are left out; the last 30 days by the Pacific day; a chunk's revenue is NOT rounded (it is a partial sum). */
import { formatDate } from '../../core/gas/utilities.ts';
import { PACIFIC, addDays } from '../../core/lib/time.ts';
import type { Brand } from '../../core/amazon/types.ts';
import type { OrderRow, OrdersStore } from '../../core/db/orders.ts';
import type { J, ListingDeps } from './plumbing.ts';

/** Code.gs ORDERS_DATA_IDS: the two "Orders Data" workbooks, one tab each — here one book per brand. */
export const ORDERS_BOOKS: { brand: Brand; tab: string }[] = [
  { brand: 'SP', tab: 'Orders' },          // Ridhi Orders Data
  { brand: 'CPC', tab: 'CPC Orders' },     // CPC Orders Data
];
export const ORDERS_PT = PACIFIC;
export const SALES30_CHUNK = 20000;   // rows per request

/** Code.gs ORDERS_CHANNELS / chanOk_: only amazon.com counts (other marketplaces are in other currencies); a row with NO
 *  channel is kept (the column was added part way through the workbook's life). */
const ORDERS_CHANNELS = ['amazon.com'];
export function chanOk_(v: unknown): boolean {
  const s = String(v == null ? '' : v).trim().toLowerCase();
  if (!s) return true;
  return ORDERS_CHANNELS.indexOf(s) >= 0;
}

function store(d: ListingDeps): OrdersStore {
  if (!d.orders) throw new Error('the orders table is not set up on this backend yet (batch 2)');
  return d.orders;
}

/** The first day that counts: today in Pacific time, less 30 days (Research.gs: cutoff = today 00:00 - 30 days). */
const cutoffDay = (nowMs: number) => addDays(formatDate(new Date(nowMs), ORDERS_PT, 'yyyy-MM-dd'), -30);

/** The row counts toward the 30 days: the same tests, in the same order, as the sheet loop (cols E, J, I, H, C). */
function counts(r: OrderRow, cutoff: string): string {
  const asin = String(r.asin || '').trim().toUpperCase(); if (!asin) return '';
  if (r.mcf === true) return '';
  if (!chanOk_(r.channel)) return '';
  if (String(r.status || '').toLowerCase() === 'cancelled') return '';
  if (!r.day_pt || r.day_pt < cutoff) return '';
  return asin;
}

/** sales30ByAsin_(null): every ASIN that sold in the last 30 days, both books. A book that cannot be read is skipped. */
async function sales30ByAsin_(d: ListingDeps): Promise<Record<string, { qty: number; amt: number }>> {
  const map: Record<string, { qty: number; amt: number }> = {};
  const cutoff = cutoffDay(d.now());
  for (const book of ORDERS_BOOKS) {
    let rows: OrderRow[];
    try { rows = await store(d).since(book.brand, cutoff); } catch (e) { d.log.info({ book: book.tab, error: String((e as Error)?.message || e) }, 'sales30: orders book skipped'); continue; }
    for (const r of rows) {
      const asin = counts(r, cutoff); if (!asin) continue;
      const b = map[asin] || { qty: 0, amt: 0 };
      b.qty += Number(r.units) || 0; b.amt += Number(r.revenue) || 0;
      map[asin] = b;
    }
  }
  return map;
}

/** Every ASIN that sold in the last 30 days: { asin: [units, revenue] } (pairs, not objects: half the JSON). */
export async function sales30All_(d: ListingDeps): Promise<J> {
  const map = await sales30ByAsin_(d);
  const out: Record<string, [number, number]> = {};
  let n = 0;
  Object.keys(map).forEach(a => {
    out[a] = [map[a]!.qty, Math.round(map[a]!.amt * 100) / 100];
    n++;
  });
  return { ok: true, days: 30, n: n,
    at: formatDate(new Date(d.now()), ORDERS_PT, 'yyyy-MM-dd HH:mm') + ' PT',
    asins: out };
}

/** ONE bounded slice of the 30-day scan: rows [start, start+n) of one book. Revenue UNROUNDED. */
export async function sales30Chunk_(d: ListingDeps, bookIx: unknown, startRow: unknown, nRows: unknown): Promise<J> {
  const ix = Number(bookIx) || 0;
  const book = ORDERS_BOOKS[ix];
  if (!book) return { ok: false, error: 'No orders workbook #' + ix + ' (there are ' + ORDERS_BOOKS.length + ').' };

  let lastRow: number;
  try { lastRow = (await store(d).count(book.brand)) + 1; }      // row 1 was the header
  catch (e) { return { ok: false, error: 'Could not open orders workbook #' + ix + ': ' + e }; }

  const start = Math.max(2, Number(startRow) || 2);
  if (lastRow < 2 || start > lastRow) {
    return { ok: true, book: ix, lastRow: lastRow, read: 0, next: 0, done: true, asins: {} };
  }
  const want = Number(nRows) || SALES30_CHUNK;
  const n = Math.min(Math.max(1, Math.min(want, SALES30_CHUNK)), lastRow - start + 1);

  const cutoff = cutoffDay(d.now());
  const out: Record<string, [number, number]> = {};
  const data = await store(d).slice(book.brand, start - 2, n);
  for (const r of data) {
    const asin = counts(r, cutoff); if (!asin) continue;
    const b = out[asin] || (out[asin] = [0, 0]);
    b[0] += Number(r.units) || 0;
    b[1] += Number(r.revenue) || 0;
  }

  const next = start + n;
  return {
    ok: true, book: ix, books: ORDERS_BOOKS.length, tab: book.tab,
    lastRow: lastRow, read: n, next: next > lastRow ? 0 : next, done: next > lastRow,
    at: formatDate(new Date(d.now()), ORDERS_PT, 'yyyy-MM-dd HH:mm') + ' PT',
    asins: out,
  };
}
