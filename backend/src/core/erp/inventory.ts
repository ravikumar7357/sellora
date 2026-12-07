/* THE ERP'S ORDERS AND CATALOG, as FriBooks.gs bookOpen_ reads them from the FabriCrush Inventory documents — here through
 * the read-only ERP connection (fs-docs.ts). The document names are InvSync.gs's own:
 *
 *   idx/ord_<B>               the brand's orders summary: { months: { 'yyyy-MM': rows }, at, cols }   (invOrdMerge_)
 *   idx/ord_<B>_<yyyy-MM>     one month's set: { n: chunks, count: rows, at, … }                     (invWriteSet_)
 *   ord/<B>_<yyyy-MM>_<i>     that month's rows, chunk i = 0 … n-1: [[Order ID, Purchase Date/Time, Date, SKU, ASIN,
 *                             Units, Revenue, Order Status, Sales Channel, MCF 1/0], …]
 *   idx/cat_<B>               the catalog set: { n, count, at, cols }
 *   cat/<B>_<i>               the catalog rows: the 13 INV_CAT_COLS
 *   catedit/<B>               the app's hand edits: { sku: { parent, image, color, size, subcat } }
 * <B> is SP or CPC (InvSync.gs INV.brands).
 *
 * THE SAME RULES AS FriBooks.gs:
 *   orders   only the months whose summary count is above 0, oldest first; a month's rows are padded with blank rows
 *            (['', '', '', '', '', 0, 0, '', '', '']) or cut to the summary's count; Date is kept as text, MCF 1 → 'MCF'.
 *   catalog  the rows as stored, with the hand edits on top (parent, image, color, size, subcat — only when the edit has
 *            a value, and only for SKUs already in the rows).
 * ONE DIFFERENCE, on purpose: a chunk that is missing (the ERP was half way through writing the set) makes the month (or
 * the catalog) INCOMPLETE — FriBooks would read it as empty rows; the copy keeps the old copy and tries again next hour. */
import type { Brand } from '../amazon/types.ts';
import type { OrderLine } from '../db/orders.ts';
import type { CatalogLine } from '../db/catalog.ts';
import type { ErpDocs } from './fs-docs.ts';

export const ERP_BRANDS: Brand[] = ['SP', 'CPC'];

export interface MonthInfo { count: number; key: string }
export interface OrdersSummary { months: Record<string, MonthInfo> }

const num = (v: unknown) => Number(v) || 0;
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {});

/** The brand's months with rows (count > 0) and each month's change key — null when the ERP has no orders summary. */
export async function ordersSummary(erp: ErpDocs, b: Brand): Promise<OrdersSummary | null> {
  const top = (await erp.get('idx', ['ord_' + b])).get('ord_' + b);
  if (!top || top.json == null) return null;
  const counts = obj(obj(top.json).months);
  const months = Object.keys(counts).filter(ym => num(counts[ym]) > 0 && /^\d{4}-\d{2}$/.test(ym)).sort();
  const idx = await erp.get('idx', months.map(ym => 'ord_' + b + '_' + ym));
  const out: OrdersSummary = { months: {} };
  for (const ym of months) {
    const d = idx.get('ord_' + b + '_' + ym), j = obj(d?.json);
    // what changes when the ERP rewrites the month: its set's time and size, and the summary's count
    out.months[ym] = { count: num(counts[ym]), key: JSON.stringify([j.at ?? null, j.n ?? null, j.count ?? null, num(counts[ym]), d?.updateTime ?? null]) };
  }
  return out;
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

/** One month's lines, padded or cut to `count` — null when a chunk is missing (incomplete). */
export async function ordersMonth(erp: ErpDocs, b: Brand, ym: string, count: number): Promise<OrderLine[] | null> {
  const set = (await erp.get('idx', ['ord_' + b + '_' + ym])).get('ord_' + b + '_' + ym);
  const n = num(obj(set?.json).n);
  const lines: OrderLine[] = [];
  if (n > 0) {
    const ids = Array.from({ length: n }, (_, i) => b + '_' + ym + '_' + i);
    const got = await erp.get('ord', ids);
    for (const id of ids) {
      const d = got.get(id);
      if (!d || !Array.isArray(d.json)) return null;
      for (const r of d.json) lines.push(orderLine(r));
    }
  } else if (count > 0) {
    return null;   // the summary says rows, the month's set says none: not written yet
  }
  while (lines.length < count) lines.push({ ...PAD_LINE });
  if (lines.length > count) lines.length = count;
  return lines;
}

/** The catalog's change key (its set and the hand edits) — null when the ERP has no catalog for the brand. */
export async function catalogKey(erp: ErpDocs, b: Brand): Promise<string | null> {
  const idx = (await erp.get('idx', ['cat_' + b])).get('cat_' + b);
  if (!idx || idx.json == null) return null;
  const ed = (await erp.get('catedit', [b])).get(b);
  const j = obj(idx.json);
  return JSON.stringify([j.at ?? null, j.n ?? null, j.count ?? null, idx.updateTime, ed?.updateTime ?? null, ed ? JSON.stringify(ed.json).length : 0]);
}

const iso = (v: unknown) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? new Date(n).toISOString() : null; };

/** The brand's catalog as FriBooks.gs friMainBook_ shows it (edits on top) — null when incomplete or not there. */
export async function catalogRows(erp: ErpDocs, b: Brand): Promise<CatalogLine[] | null> {
  const idx = (await erp.get('idx', ['cat_' + b])).get('cat_' + b);
  if (!idx || idx.json == null) return null;
  const n = num(obj(idx.json).n);
  const ids = Array.from({ length: n }, (_, i) => b + '_' + i);
  const got = await erp.get('cat', ids);
  const rows: unknown[][] = [];
  for (const id of ids) {
    const d = got.get(id);
    if (!d || !Array.isArray(d.json)) return null;
    for (const r of d.json) rows.push(Array.isArray(r) ? r : []);
  }
  const edits = obj((await erp.get('catedit', [b])).get(b)?.json);
  const cell = (v: unknown) => (v == null ? '' : String(v));
  const orNull = (v: unknown) => cell(v) || null;
  return rows.map(r => {
    const o = r.slice(), e = obj(edits[cell(r[0])]);
    if (e.parent) o[3] = e.parent; if (e.image) o[6] = e.image; if (e.color) o[7] = e.color; if (e.size) o[8] = e.size; if (e.subcat) o[9] = e.subcat;
    return {
      sku: cell(o[0]), asin: orNull(o[1]), fnsku: orNull(o[2]), parent_asin: orNull(o[3]), title: orNull(o[4]), brand_name: orNull(o[5]),
      image_url: orNull(o[6]), color: orNull(o[7]), size: orNull(o[8]), sub_category: orNull(o[9]), updated_at: iso(o[10]),
      listing_type: orNull(o[11]), parent_title: orNull(o[12]),
    };
  });
}
