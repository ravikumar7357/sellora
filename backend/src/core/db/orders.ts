/* THE ORDERS — sellora.orders (migrations 0002 + 0006): the ERP's orders books ("Orders" for Ridhi, "CPC Orders" for CPC),
 * one row per order line, copied read-only from the ERP every hour by the copy job (core/jobs/erp-copy.ts, batch 2).
 *
 * THE ORDER OF THE ROWS IS THE ERP'S. Apps Script's readers get the rows through FriBooks.gs bookOpen_: the months oldest
 * first, and inside a month the ERP's own order (by purchase time). They count an ORDER each time the Order ID changes
 * from one row to the next, so the order matters. Each row keeps its place in `seq` = yyyymm × 1,000,000 + its position
 * in that month (0-based): the rows of a month are seq lo, lo+1, lo+2 … with no gaps.
 *
 * READ (every reader goes through core/data/books.ts bookOpen_, never here directly):
 *   monthCounts(brand)                  { 'yyyy-MM': rows }, the months that have rows
 *   monthRows(brand, ym, from, n)       rows [from, from + n) of that month, in order
 * WRITE (only the copy job):
 *   replaceMonth(brand, ym, lines)      the month becomes exactly these lines, in this order (one transaction)
 * A failure throws. */
import type { Db } from './supabase.ts';
import type { Brand } from '../amazon/types.ts';

/** One order line as the copy writes it: the ERP's 10 columns. */
export interface OrderLine {
  order_id: string;              // col A "Order ID" ('' on a padding row)
  purchased_at: string | null;   // col B "Purchase Date/Time" as an ISO time; null when it was not a time
  day_pt: string | null;         // col C "Date": yyyy-MM-dd, the purchase day in Pacific time; null when it was not a day
  sku: string;                   // col D
  asin: string | null;           // col E
  units: number;                 // col F
  revenue: number;               // col G
  status: string | null;         // col H "Order Status" ("Cancelled" …)
  channel: string | null;        // col I "Sales Channel"
  mcf: boolean | null;           // col J: true = "MCF", false = "Amazon", null = a padding row ('')
}

/** One stored row. */
export interface OrderRow extends OrderLine { brand: Brand; seq: number }

export const SEQ_MONTH = 1_000_000;
export const seqBase = (ym: string) => Number(ym.replace('-', '')) * SEQ_MONTH;
export const ymOfSeq = (seq: number) => { const m = Math.floor(seq / SEQ_MONTH); return String(Math.floor(m / 100)).padStart(4, '0') + '-' + String(m % 100).padStart(2, '0'); };
export const YM_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

export interface OrdersStore {
  monthCounts(brand: Brand): Promise<Record<string, number>>;
  monthRows(brand: Brand, ym: string, from: number, n: number): Promise<OrderRow[]>;
}

export interface OrdersWriter {
  replaceMonth(brand: Brand, ym: string, lines: OrderLine[]): Promise<number>;
}

export type OrdersTable = OrdersStore & OrdersWriter;

function checkMonth(brand: Brand, ym: string, n: number) {
  if (brand !== 'SP' && brand !== 'CPC') throw new Error('orders: brand must be SP or CPC');
  if (!YM_RE.test(ym)) throw new Error('orders: month must be yyyy-MM, not ' + JSON.stringify(ym));
  if (n >= SEQ_MONTH) throw new Error('orders: too many rows for one month (' + n + ')');
}

export class MemoryOrdersStore implements OrdersTable {
  readonly rows: OrderRow[];
  constructor(rows: OrderRow[] = []) { this.rows = rows; }
  async monthCounts(brand: Brand) {
    const out: Record<string, number> = {};
    for (const r of [...this.rows].filter(r => r.brand === brand).sort((a, b) => a.seq - b.seq)) out[ymOfSeq(r.seq)] = (out[ymOfSeq(r.seq)] ?? 0) + 1;
    return out;
  }
  async monthRows(brand: Brand, ym: string, from: number, n: number) {
    const lo = seqBase(ym) + Math.max(0, from), hi = lo + Math.max(0, n);
    return this.rows.filter(r => r.brand === brand && r.seq >= lo && r.seq < hi).sort((a, b) => a.seq - b.seq).map(r => ({ ...r }));
  }
  async replaceMonth(brand: Brand, ym: string, lines: OrderLine[]) {
    checkMonth(brand, ym, lines.length);
    const lo = seqBase(ym);
    for (let i = this.rows.length - 1; i >= 0; i--) {
      const r = this.rows[i]!;
      if (r.brand === brand && r.seq >= lo && r.seq < lo + SEQ_MONTH) this.rows.splice(i, 1);
    }
    lines.forEach((l, i) => this.rows.push({ ...l, brand, seq: lo + i }));
    return lines.length;
  }
}

const PAGE = 1000;   // one database answer carries at most 1,000 rows
const COLS = 'brand,seq,order_id,purchased_at,day_pt,sku,asin,units,revenue,status,channel,mcf';

/** The columns in the order orders_replace_month (migration 0006) reads them. */
export const lineArray = (l: OrderLine): unknown[] =>
  [l.order_id, l.purchased_at, l.day_pt, l.sku, l.asin, l.units, l.revenue, l.status, l.channel, l.mcf];

export class SupabaseOrdersStore implements OrdersTable {
  private readonly db: Db;
  constructor(db: Db) { this.db = db; }
  async monthCounts(brand: Brand) {
    const { data, error } = await this.db.rpc('orders_months', { p_brand: brand });
    if (error) throw new Error('orders_months: ' + error.message);
    const out: Record<string, number> = {};
    for (const r of (data ?? []) as { ym: string; n: number | string }[]) out[r.ym] = Number(r.n);
    return out;
  }
  async monthRows(brand: Brand, ym: string, from: number, n: number) {
    const lo = seqBase(ym) + Math.max(0, from), hi = lo + Math.max(0, n), out: OrderRow[] = [];
    /* By seq, page by page: each month's rows are seq lo … lo + count - 1, so a page is a seq range, not an offset. */
    for (let a = lo; a < hi; a += PAGE) {
      const b = Math.min(hi, a + PAGE);
      const { data, error } = await this.db.from('orders').select(COLS).eq('brand', brand).gte('seq', a).lt('seq', b).order('seq');
      if (error) throw new Error('orders: ' + error.message);
      for (const r of (data ?? []) as unknown as Record<string, unknown>[]) out.push(rowOf(r));
    }
    return out;
  }
  async replaceMonth(brand: Brand, ym: string, lines: OrderLine[]) {
    checkMonth(brand, ym, lines.length);
    const { data, error } = await this.db.rpc('orders_replace_month', { p_brand: brand, p_ym: ym, p_rows: lines.map(lineArray) });
    if (error) throw new Error('orders_replace_month ' + brand + ' ' + ym + ': ' + error.message);
    return Number(data ?? lines.length);
  }
}

/** A database row → OrderRow (numbers come back as numbers or text; days as yyyy-MM-dd). */
function rowOf(r: Record<string, unknown>): OrderRow {
  const s = (v: unknown) => (v == null ? null : String(v));
  return {
    brand: r.brand as Brand, seq: Number(r.seq), order_id: String(r.order_id ?? ''), purchased_at: s(r.purchased_at),
    day_pt: r.day_pt == null ? null : String(r.day_pt).slice(0, 10), sku: String(r.sku ?? ''), asin: s(r.asin),
    units: Number(r.units ?? 0), revenue: Number(r.revenue ?? 0), status: s(r.status), channel: s(r.channel),
    mcf: r.mcf == null ? null : r.mcf === true || r.mcf === 'true',
  };
}
