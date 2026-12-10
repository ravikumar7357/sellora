/* THE ERP'S ORDERS, CATALOG AND STOCK, as FriBooks.gs bookOpen_ and InvSync.gs invReadSet_ read them from the FabriCrush
 * Inventory documents — here through the read-only ERP connection (sync-docs.ts). The document names are InvSync.gs's own:
 *
 *   idx/ord_<B>               the brand's orders summary: { months: { 'yyyy-MM': rows }, at, cols }   (invOrdMerge_)
 *   idx/ord_<B>_<yyyy-MM>     one month's set: { n: chunks, count: rows, at, … }                     (invWriteSet_)
 *   ord/<B>_<yyyy-MM>_<i>     that month's rows, chunk i = 0 … n-1: [[Order ID, Purchase Date/Time, Date, SKU, ASIN,
 *                             Units, Revenue, Order Status, Sales Channel, MCF 1/0], …]
 *   idx/cat_<B>               the catalog set: { n, count, at, cols }
 *   cat/<B>_<i>               the catalog rows: the 13 INV_CAT_COLS
 *   catedit/<B>               the app's hand edits: { sku: { parent, image, color, size, subcat } } — NOT in the chunks:
 *                             they are laid on top here, as the Inventory screens do
 *   idx/inv_<B>               the stock set: { n, count, at, cols, months, … } — `cols` MOVES as the months roll
 *   inv/<B>_<i>               the stock rows, one per SKU, in the order of idx.cols
 * <B> is SP or CPC (InvSync.gs INV.brands).
 *
 * READING A SET (readSet — every set the same way, the ERP team's rule): the INDEX FIRST, then the chunks it names.
 *   - a chunk the index named comes back missing → a rebuild has just cut the set: the index is read ONCE more and the
 *     set started again; still missing → the set is INCOMPLETE;
 *   - a chunk whose update time is STRICTLY newer than its index's → the writer (chunks first, then the index) is half way
 *     through a rebuild, and the index in hand (its count, its `cols`) belongs to the OLD rows: read once more, then
 *     INCOMPLETE. Equal times are fine.
 *   An incomplete set is never copied: Sellora keeps its old copy and tries again next hour (core/jobs/erp-copy.ts).
 *
 * THE SAME RULES AS FriBooks.gs:
 *   orders   only the months whose summary count is above 0, oldest first; a month's rows are padded with blank rows
 *            (['', '', '', '', '', 0, 0, '', '', '']) or cut to the summary's count; Date is kept as text, MCF 1 → 'MCF'.
 *   catalog  the rows as stored, with the hand edits on top (parent, image, color, size, subcat — only when the edit has
 *            a value, and only for SKUs already in the rows).
 * ONE DIFFERENCE, on purpose: FriBooks would read a missing chunk as empty rows; the copy calls the set incomplete.
 *
 * WHAT CHANGED (the change keys): /erp-sync/list gives every chunk's update time without its rows. A set's key is made of
 * its index's update time and each chunk's id + update time (setKey; for an orders month, of its chunks only — the list
 * does not name a month's own index). The same key is made from the documents actually read, so "the list's key = the key
 * kept last time" means nothing moved. */
import { createHash } from 'node:crypto';
import type { Brand } from '../amazon/types.ts';
import type { OrderLine } from '../db/orders.ts';
import type { CatalogLine } from '../db/catalog.ts';
import type { ErpSync, ListAnswer } from './sync-docs.ts';

export const ERP_BRANDS: Brand[] = ['SP', 'CPC'];

const num = (v: unknown) => Number(v) || 0;
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {});

/** An update time as milliseconds (so two spellings of the same instant compare equal) — null when there is none. */
export function timeMs(t: string | null | undefined): number | null {
  const n = t ? Date.parse(t) : NaN;
  return Number.isNaN(n) ? null : n;
}

const chunkNo = (id: string) => Number(/_(\d+)$/.exec(id)?.[1] ?? -1);

/** A set's change key. `indexTime` undefined = the chunks alone (an orders month). `id` is the chunk's id without its
 *  collection ('SP_2026-12_0'). */
export function setKey(indexTime: string | null | undefined, chunks: { id: string; updateTime: string | null }[]): string {
  const parts = chunks.slice().sort((a, b) => chunkNo(a.id) - chunkNo(b.id) || (a.id < b.id ? -1 : 1)).map(c => c.id + '@' + (timeMs(c.updateTime) ?? c.updateTime ?? ''));
  const text = (indexTime === undefined ? '' : 'idx@' + (timeMs(indexTime) ?? indexTime ?? '') + '|') + parts.join('|');
  return createHash('sha1').update(text, 'utf8').digest('hex');
}

/** /erp-sync/list for orders → each month's key (from its chunks). */
export function monthKeys(list: ListAnswer): Map<string, string> {
  const by = new Map<string, ListAnswer['docs']>();
  for (const d of list.docs) {
    const ym = /^[A-Z]+_(\d{4}-\d{2})_\d+$/.exec(d.id)?.[1];
    if (!ym) continue;
    (by.get(ym) ?? by.set(ym, []).get(ym)!).push(d);
  }
  return new Map([...by].map(([ym, docs]) => [ym, setKey(undefined, docs)]));
}

export interface Incomplete {
  state: 'incomplete';
  why: string;
  /** The index document ('idx/inv_SP') and its update time. */
  index: string;
  indexTime: string | null;
  /** The chunk that showed it, and its update time (null for a missing chunk). */
  chunk?: string;
  chunkTime?: string | null;
}
export type SetRead =
  | { state: 'none' }
  | Incomplete
  | { state: 'ok'; idx: Record<string, unknown>; indexTime: string | null; rows: unknown[]; chunks: { id: string; updateTime: string | null }[] };

const MAX_CHUNKS = 5000;

/** One chunked set, the index first (see the header). `coll`/`base` name the chunks (<coll>/<base>_<i>), `idxName` the
 *  index (idx/<idxName>). 'none' = the index does not exist (or holds nothing). */
export async function readSet(erp: ErpSync, coll: 'ord' | 'cat' | 'inv', base: string, idxName: string): Promise<SetRead> {
  const index = 'idx/' + idxName;
  let last: Incomplete | null = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    const top = (await erp.docs([index])).docs.get(index);
    if (!top || top.json == null) return { state: 'none' };
    const idx = obj(top.json), n = num(idx.n);
    if (!Number.isInteger(n) || n < 0 || n > MAX_CHUNKS) throw new Error(`ERP document ${index}: n is not a number of chunks`);
    const ids = Array.from({ length: n }, (_, i) => coll + '/' + base + '_' + i);
    const got = n ? await erp.docs(ids) : null;
    const rows: unknown[] = [], chunks: { id: string; updateTime: string | null }[] = [];
    const idxMs = timeMs(top.updateTime);
    last = null;
    for (const id of ids) {
      const d = got!.docs.get(id);
      if (!d) { last = { state: 'incomplete', why: 'a chunk the index named is missing', index, indexTime: top.updateTime, chunk: id, chunkTime: null }; break; }
      if (!Array.isArray(d.json)) { last = { state: 'incomplete', why: 'a chunk holds no rows', index, indexTime: top.updateTime, chunk: id, chunkTime: d.updateTime }; break; }
      const cMs = timeMs(d.updateTime);
      if (idxMs != null && cMs != null && cMs > idxMs) {
        last = { state: 'incomplete', why: 'a chunk is newer than its index (a rebuild is half way)', index, indexTime: top.updateTime, chunk: id, chunkTime: d.updateTime };
        break;
      }
      for (const r of d.json) rows.push(r);
      chunks.push({ id: id.slice(coll.length + 1), updateTime: d.updateTime });
    }
    if (!last) return { state: 'ok', idx, indexTime: top.updateTime, rows, chunks };
  }
  return last!;
}

/* ================================ orders ================================ */

export interface OrdersTop {
  /** Every month the summary names ('yyyy-MM') with its row count — 0 too. */
  counts: Record<string, number>;
  updateTime: string | null;
}

/** The brand's orders summary (idx/ord_<B>) — null when the ERP has none. */
export async function ordersTop(erp: ErpSync, b: Brand): Promise<OrdersTop | null> {
  const top = (await erp.docs(['idx/ord_' + b])).docs.get('idx/ord_' + b);
  if (!top || top.json == null) return null;
  const months = obj(obj(top.json).months), counts: Record<string, number> = {};
  for (const ym of Object.keys(months).sort()) if (/^\d{4}-\d{2}$/.test(ym)) counts[ym] = num(months[ym]);
  return { counts, updateTime: top.updateTime };
}

/** One ERP order row (FriBooks.gs monthRows) → an order line. */
export function orderLine(r: unknown): OrderLine {
  const a = Array.isArray(r) ? r : [];
  const text = (v: unknown) => (v == null ? '' : String(v));
  const pm = Date.parse(text(a[1]));
  const day = text(a[2]);
  const okDay = /^\d{4}-\d{2}-\d{2}$/.test(day) && !Number.isNaN(Date.parse(day + 'T00:00:00Z'))
    && new Date(day + 'T00:00:00Z').toISOString().slice(0, 10) === day;
  const units = num(a[5]);
  return {
    order_id: text(a[0]),
    purchased_at: Number.isNaN(pm) ? null : new Date(pm).toISOString(),
    day_pt: okDay ? day : null,
    sku: text(a[3]),
    asin: text(a[4]) || null,
    units: Number.isInteger(units) ? units : Math.round(units),
    revenue: num(a[6]),
    status: text(a[7]) || null,
    channel: text(a[8]) || null,
    mcf: a[9] === 1,
  };
}

/** FriBooks.gs's padding row: ['', '', '', '', '', 0, 0, '', '', ''] — MCF '' (not 'Amazon'). */
export const PAD_LINE: OrderLine = { order_id: '', purchased_at: null, day_pt: null, sku: '', asin: null, units: 0, revenue: 0, status: null, channel: null, mcf: null };

/** One month's lines, padded or cut to `count` (the summary's), with the month's change key — or why it is incomplete. */
export async function ordersMonth(erp: ErpSync, b: Brand, ym: string, count: number): Promise<{ state: 'ok'; lines: OrderLine[]; key: string } | Incomplete> {
  const idxName = 'ord_' + b + '_' + ym;
  const set = await readSet(erp, 'ord', b + '_' + ym, idxName);
  if (set.state === 'incomplete') return set;
  const lines: OrderLine[] = set.state === 'ok' ? set.rows.map(orderLine) : [];
  // the summary says rows, the month's set says none: not written yet
  if (count > 0 && (set.state === 'none' || !set.chunks.length)) {
    return { state: 'incomplete', why: 'the summary counts rows, the month has no set yet', index: 'idx/' + idxName, indexTime: set.state === 'ok' ? set.indexTime : null };
  }
  while (lines.length < count) lines.push({ ...PAD_LINE });
  if (lines.length > count) lines.length = count;
  return { state: 'ok', lines, key: setKey(undefined, set.state === 'ok' ? set.chunks : []) };
}

/* ================================ catalog ================================ */

export type CatalogEdits =
  | { state: 'unchanged' }
  | { state: 'none' }
  | { state: 'doc'; edits: Record<string, unknown>; updateTime: string };

/** catedit/<B>. With `since` (its update time kept last time) an edit document that did not move is 'unchanged' and its
 *  body is not sent. It is not part of any set, so /erp-sync/list does not name it. */
export async function catalogEdits(erp: ErpSync, b: Brand, since?: string): Promise<CatalogEdits> {
  const path = 'catedit/' + b;
  const got = await erp.docs([path], since ? { since } : {});
  if (got.unchanged.has(path)) return { state: 'unchanged' };
  const d = got.docs.get(path);
  if (!d) return { state: 'none' };
  return { state: 'doc', edits: obj(d.json), updateTime: d.updateTime ?? '' };
}

const iso = (v: unknown) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? new Date(n).toISOString() : null; };

/** The catalog rows as FriBooks.gs friMainBook_ shows them: the hand edits on top. */
export function catalogLines(rows: unknown[], edits: Record<string, unknown>): CatalogLine[] {
  const cell = (v: unknown) => (v == null ? '' : String(v));
  const orNull = (v: unknown) => cell(v) || null;
  return rows.map(raw => {
    const r = Array.isArray(raw) ? raw : [];
    const o = r.slice(), e = obj(edits[cell(r[0])]);
    if (e.parent) o[3] = e.parent; if (e.image) o[6] = e.image; if (e.color) o[7] = e.color; if (e.size) o[8] = e.size; if (e.subcat) o[9] = e.subcat;
    return {
      sku: cell(o[0]), asin: orNull(o[1]), fnsku: orNull(o[2]), parent_asin: orNull(o[3]), title: orNull(o[4]), brand_name: orNull(o[5]),
      image_url: orNull(o[6]), color: orNull(o[7]), size: orNull(o[8]), sub_category: orNull(o[9]), updated_at: iso(o[10]),
      listing_type: orNull(o[11]), parent_title: orNull(o[12]),
    };
  });
}

/** The brand's catalog set (cat/<B>_<i>), with its change key — 'none' when the ERP has no catalog for the brand. */
export async function catalogSet(erp: ErpSync, b: Brand): Promise<{ state: 'ok'; rows: unknown[]; key: string } | { state: 'none' } | Incomplete> {
  const set = await readSet(erp, 'cat', b, 'cat_' + b);
  if (set.state !== 'ok') return set;
  return { state: 'ok', rows: set.rows, key: setKey(set.indexTime, set.chunks) };
}

/* ================================ stock ================================ */

/** The brand's stock set as invReadSet_('inv', b, 'inv_' + b) gives it ({ idx, rows }), with its change key. Checked
 *  before it is handed over: idx.cols is a list of column names (readers look columns up BY NAME), every row is a list,
 *  and there are as many rows as the index counts — else it is incomplete. */
export async function stockSet(erp: ErpSync, b: Brand): Promise<{ state: 'ok'; idx: Record<string, unknown>; rows: unknown[][]; key: string } | { state: 'none' } | Incomplete> {
  const index = 'idx/inv_' + b;
  const set = await readSet(erp, 'inv', b, 'inv_' + b);
  if (set.state !== 'ok') return set;
  const bad = (why: string): Incomplete => ({ state: 'incomplete', why, index, indexTime: set.indexTime });
  const cols = set.idx.cols;
  if (!Array.isArray(cols) || !cols.length || cols.some(c => typeof c !== 'string')) return bad('the index has no column names (cols)');
  if (set.rows.some(r => !Array.isArray(r))) return bad('a stock row is not a list');
  if (set.idx.count != null && num(set.idx.count) !== set.rows.length) return bad(`the index counts ${num(set.idx.count)} rows, the chunks hold ${set.rows.length}`);
  return { state: 'ok', idx: set.idx, rows: set.rows as unknown[][], key: setKey(set.indexTime, set.chunks) };
}
