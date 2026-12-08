/* SALES ANALYSIS — SalesAnalysis.gs saCatalog_ / saChunk_, translated line for line (batch 5, 8 Dec 2026).
 *
 *   GET ?sales=cat&brand=SP                     → { ok, map: { SKU: { asin, color, size, subcat } }, n, tab, book }
 *   GET ?sales=chunk&book=0&start=2&rows=20000  → { ok, book, lastRow, read, next, done, d: { SKU: { 'YYYY-MM': [qty, amt] } } }
 *
 * Monthly units and revenue per SKU, from the brand's orders, plus the Catalog that says what colour and article a SKU is —
 * both through bookOpen_ (core/data/books.ts, batch 2: Sellora's copy of the ERP's orders and catalog). READ IN CHUNKS: the
 * browser calls ?sales=chunk repeatedly and adds the pieces up. The same exclusions as every sales figure: MCF, cancelled and
 * other marketplaces are left out. A chunk's revenue is NOT rounded (a partial sum). */
import { formatDate } from '../../core/gas/utilities.ts';
import { CPC_SHEET_ID, ORDERS_DATA_IDS, RIDHI_SHEET_ID, openBooks, toMs_, type Book, type Sheet } from '../../core/data/books.ts';
import { SALES30_CHUNK, chanOk_ } from '../listing/sales30.ts';
import type { J, SalesDeps } from './plumbing.ts';

const books = (d: SalesDeps) => openBooks({ orders: d.orders, catalog: d.catalog });

export async function saCatalog_(d: SalesDeps, brand: unknown): Promise<J> {
  const isCpc = String(brand || '').toUpperCase() === 'CPC';
  // The Catalog tab lives in the brand's MAIN workbook (the same books and tab names skuAsinMap_ uses).
  const bookId = isCpc ? CPC_SHEET_ID : RIDHI_SHEET_ID;
  const tab = isCpc ? 'CPC Catalog' : 'Catalog';
  let ss: Book | null = null, sh: Sheet | null = null;
  try { ss = await books(d).bookOpen_(bookId); sh = ss.getSheetByName(tab); }
  catch (e) { return { ok: false, error: 'Could not open the ' + (isCpc ? 'CPC' : 'Ridhi') + ' workbook: ' + e }; }
  if (!sh) return { ok: false, error: 'No "' + tab + '" tab in the ' + (isCpc ? 'CPC' : 'Ridhi') + ' workbook.' };
  if (sh.getLastRow() < 2) return { ok: true, map: {}, n: 0, tab: sh.getName() };

  const nc = Math.min(13, sh.getLastColumn());
  const vals = await sh.getRange(2, 1, sh.getLastRow() - 1, nc).getValues();
  const map: J = {};
  let n = 0;
  for (let i = 0; i < vals.length; i++) {
    const r = vals[i]!;
    const sku = String(r[0] || '').trim();
    if (!sku) continue;
    map[sku] = {
      asin: String(r[1] || '').trim(),
      color: String(r[7] || '').trim(),
      size: String(r[8] || '').trim(),
      subcat: String(r[9] || '').trim(),
    };
    n++;
  }
  return { ok: true, map: map, n: n, tab: sh.getName(), book: ss.getName() };
}

export async function saChunk_(d: SalesDeps, bookIx: unknown, startRow: unknown, nRows: unknown): Promise<J> {
  const ix = Number(bookIx) || 0;
  const id = ORDERS_DATA_IDS[ix as 0 | 1];
  if (!id) return { ok: false, error: 'No orders workbook #' + ix + '.' };
  let ss: Book;
  try { ss = await books(d).bookOpen_(id); }
  catch (e) { return { ok: false, error: 'Could not open orders workbook #' + ix + ': ' + e }; }

  let sh: Sheet | null = null;
  ['Orders', 'CPC Orders'].forEach(t => { if (!sh) sh = ss.getSheetByName(t); });
  if (!sh) return { ok: true, book: ix, lastRow: 0, read: 0, next: 0, done: true, d: {} };
  const sheet: Sheet = sh;

  const lastRow = sheet.getLastRow();
  const start = Math.max(2, Number(startRow) || 2);
  if (lastRow < 2 || start > lastRow) return { ok: true, book: ix, lastRow: lastRow, read: 0, next: 0, done: true, d: {} };
  const n = Math.min(Math.max(1, Math.min(Number(nRows) || SALES30_CHUNK, SALES30_CHUNK)), lastRow - start + 1);

  const out: J = {};
  // The month string is derived from the date, and the same date repeats for thousands of rows — the last one is remembered.
  let lastMs = -1, lastMk = '';
  const data = await sheet.getRange(start, 1, n, 10).getValues();
  for (let i = 0; i < data.length; i++) {
    const r = data[i]!;
    const sku = String(r[3] || '').trim();
    if (!sku) continue;
    if (String(r[9] || '').toUpperCase() === 'MCF') continue;
    if (String(r[7] || '').toLowerCase() === 'cancelled') continue;
    if (!chanOk_(r[8])) continue;
    const dMs = toMs_(r[2], d.config.SCRIPT_TZ); if (!dMs) continue;
    if (dMs !== lastMs) { lastMs = dMs; lastMk = formatDate(new Date(dMs), 'UTC', 'yyyy-MM'); }
    const m = out[sku] || (out[sku] = {});
    const b = m[lastMk] || (m[lastMk] = [0, 0]);
    b[0] += Number(r[5]) || 0;      // units
    b[1] += Number(r[6]) || 0;      // revenue
  }
  const next = start + n;
  return { ok: true, book: ix, lastRow: lastRow, read: n, next: next > lastRow ? 0 : next,
    done: next > lastRow, d: out };
}
