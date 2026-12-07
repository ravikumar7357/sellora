/* THE 30-DAY SALES SCAN — Research.gs sales30All_ / sales30Chunk_ (+ sales30ByAsin_, toMs_, Code.gs chanOk_), translated
 * line for line (batch 7c, 7 Dec 2026; onto bookOpen_ in batch 2). For the Listing launch review (listing/launch.js): every
 * ASIN that sold in the last 30 days, [units, revenue].
 *
 *   GET ?sales30=chunk&book=&start=&n=   sales30Chunk_: ONE bounded slice of one book (the caller follows `next` until 0)
 *   GET ?sales30=1                        sales30All_: the whole scan in one go
 *
 * THE ORDERS come through bookOpen_ (core/data/books.ts — FriBooks.gs): book 0 = Ridhi ("Orders"), book 1 = CPC
 * ("CPC Orders"), the same rows, columns, row numbers and order Apps Script reads, from Sellora's copy of the ERP's orders
 * (sellora.orders, filled every hour by core/jobs/erp-copy.ts). No database settings → bookOpen_ throws, and the scan
 * answers as Apps Script answers a workbook it cannot open (chunk: "Could not open orders workbook #…"; the whole scan:
 * that book is skipped).
 *
 * Same rules as today: MCF rows, other sales channels (only amazon.com, or no channel at all, count) and cancelled orders
 * are left out; the last 30 days by the Pacific day; a chunk's revenue is NOT rounded (it is a partial sum). */
import { formatDate } from '../../core/gas/utilities.ts';
import { PACIFIC } from '../../core/lib/time.ts';
import { ORDERS_DATA_IDS, openBooks, toMs_, type Sheet } from '../../core/data/books.ts';
import type { J, ListingDeps } from './plumbing.ts';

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

/** What the scan reads: the orders (and the catalog bookOpen_ takes), the clock, the log, SCRIPT_TZ. The research module's
 *  ?children= uses sales30ByAsin_ too (batch 3), with its own services. */
export type Sales30Deps = Pick<ListingDeps, 'config' | 'orders' | 'catalog' | 'log' | 'now'>;

const books = (d: Sales30Deps) => openBooks({ orders: d.orders, catalog: d.catalog });
const tz = (d: Sales30Deps) => d.config.SCRIPT_TZ;

/** sales30ByAsin_(wantSet): every ASIN that sold in the last 30 days, both books (or only the ASINs in wantSet). */
export async function sales30ByAsin_(d: Sales30Deps, wantSet: Record<string, unknown> | null): Promise<Record<string, { qty: number; amt: number }>> {
  const all = !wantSet;
  const map: Record<string, { qty: number; amt: number }> = {};
  const todayStr = formatDate(new Date(d.now()), ORDERS_PT, 'yyyy-MM-dd');
  const cutoff = new Date(todayStr + 'T00:00:00Z').getTime() - 30 * 86400000;
  const bk = books(d);
  for (const id of ORDERS_DATA_IDS) {
    let ss;
    try { ss = await bk.bookOpen_(id); } catch (e) { d.log.info({ book: id, error: String(e) }, 'sales30: openById failed'); continue; }
    for (const tab of ['Orders', 'CPC Orders']) {          // each workbook holds only its brand's tab
      const sh = ss.getSheetByName(tab); if (!sh || sh.getLastRow() < 2) continue;
      /* FabriCrush Inventory's orders (FriBooks.gs) start at the month of the cutoff, not at 2025 */
      const from = sh.friFirstRow ? Math.max(2, sh.friFirstRow(formatDate(new Date(cutoff), 'UTC', 'yyyy-MM-dd'))) : 2;
      if (from > sh.getLastRow()) continue;
      const data = await sh.getRange(from, 1, sh.getLastRow() - from + 1, 10).getValues();
      for (let i = 0; i < data.length; i++) {
        const r = data[i]!;
        const asin = String(r[4] || '').trim().toUpperCase(); if (!asin || (!all && !wantSet![asin])) continue;
        if (String(r[9] || '').toUpperCase() === 'MCF') continue;
        if (!chanOk_(r[8])) continue;                // other marketplaces, other currencies
        if (String(r[7] || '').toLowerCase() === 'cancelled') continue;
        const dMs = toMs_(r[2], tz(d)); if (!dMs || dMs < cutoff) continue;
        const b = map[asin] || { qty: 0, amt: 0 };
        b.qty += Number(r[5]) || 0; b.amt += Number(r[6]) || 0;
        map[asin] = b;
      }
    }
  }
  return map;
}

/** Every ASIN that sold in the last 30 days: { asin: [units, revenue] } (pairs, not objects: half the JSON). */
export async function sales30All_(d: ListingDeps): Promise<J> {
  const map = await sales30ByAsin_(d, null);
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
  const id = ORDERS_DATA_IDS[ix as 0 | 1];
  if (!id) return { ok: false, error: 'No orders workbook #' + ix + ' (there are ' + ORDERS_DATA_IDS.length + ').' };

  let ss;
  try { ss = await books(d).bookOpen_(id); }
  catch (e) { return { ok: false, error: 'Could not open orders workbook #' + ix + ': ' + e }; }

  // Each workbook holds only its own brand's tab, so the first one that exists is the right one.
  let sh: Sheet | null = null;
  ['Orders', 'CPC Orders'].forEach(t => { if (!sh) sh = ss.getSheetByName(t); });
  if (!sh) return { ok: true, book: ix, lastRow: 0, read: 0, next: 0, done: true, asins: {} };
  const sheet: Sheet = sh;

  const lastRow = sheet.getLastRow();
  const start = Math.max(2, Number(startRow) || 2);
  if (lastRow < 2 || start > lastRow) {
    return { ok: true, book: ix, lastRow: lastRow, read: 0, next: 0, done: true, asins: {} };
  }
  const want = Number(nRows) || SALES30_CHUNK;
  const n = Math.min(Math.max(1, Math.min(want, SALES30_CHUNK)), lastRow - start + 1);

  const todayStr = formatDate(new Date(d.now()), ORDERS_PT, 'yyyy-MM-dd');
  const cutoff = new Date(todayStr + 'T00:00:00Z').getTime() - 30 * 86400000;

  const out: Record<string, [number, number]> = {};
  const data = await sheet.getRange(start, 1, n, 10).getValues();
  for (let i = 0; i < data.length; i++) {
    const r = data[i]!;
    const asin = String(r[4] || '').trim().toUpperCase(); if (!asin) continue;
    if (String(r[9] || '').toUpperCase() === 'MCF') continue;
    if (!chanOk_(r[8])) continue;                    // other marketplaces, other currencies
    if (String(r[7] || '').toLowerCase() === 'cancelled') continue;
    const dMs = toMs_(r[2], tz(d)); if (!dMs || dMs < cutoff) continue;
    const b = out[asin] || (out[asin] = [0, 0]);
    b[0] += Number(r[5]) || 0;
    b[1] += Number(r[6]) || 0;
  }

  const next = start + n;
  return {
    ok: true, book: ix, books: ORDERS_DATA_IDS.length, tab: sheet.getName(),
    lastRow: lastRow, read: n, next: next > lastRow ? 0 : next, done: next > lastRow,
    at: formatDate(new Date(d.now()), ORDERS_PT, 'yyyy-MM-dd HH:mm') + ' PT',
    asins: out,
  };
}
