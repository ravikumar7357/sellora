/* THE ORDERS — sellora.orders (migration 0002): the ERP's "Orders Data" workbooks (Code.gs ORDERS_DATA_IDS), one row per
 * order line, copied read-only by batch 2. BATCH 7c ADDS ONLY THE INTERFACE AND A MEMORY VERSION (for the tests and
 * DATA_PROVIDER=memory); batch 2 writes the Supabase version, fills the table, and adds it to the shared store tests.
 * Until then the Supabase provider has no orders store (null): sales30 answers as Apps Script does when a workbook cannot
 * be opened.
 *
 * THE BOOKS. Apps Script reads two workbooks, each with one tab: book 0 = Ridhi ("Orders"), book 1 = CPC ("CPC Orders").
 * A sheet has row numbers; a table does not. So a book's rows are numbered from 2 (row 1 was the header) in ONE fixed
 * order — day_pt, then order_id, then sku — and sales30:chunk's start / n / lastRow / next mean what they meant.
 *
 *   count(brand)               how many rows the brand has (the sheet's lastRow - 1)
 *   slice(brand, offset, n)    rows [offset, offset + n) in the fixed order (offset 0 = sheet row 2)
 *   since(brand, day)          every row with day_pt >= day (a yyyy-MM-dd Pacific day), in the fixed order
 * A failure throws (the callers answer as Apps Script answers a workbook that cannot be opened). */
import type { Brand } from '../amazon/types.ts';

export interface OrderRow {
  brand: Brand;
  order_id: string;
  sku: string;
  day_pt: string | null;      // yyyy-MM-dd, the purchase day in Pacific time (the sheet's col C, "Purchase Date")
  asin: string | null;        // col E
  units: number | null;       // col F
  revenue: number | null;     // col G
  status: string | null;      // col H ("Cancelled" …)
  channel: string | null;     // col I, "Sales Channel"
  mcf: boolean | null;        // col J = "MCF"
}

export interface OrdersStore {
  count(brand: Brand): Promise<number>;
  slice(brand: Brand, offset: number, n: number): Promise<OrderRow[]>;
  since(brand: Brand, day: string): Promise<OrderRow[]>;
}

const cmp = (a: string | null, b: string | null) => (String(a ?? '') < String(b ?? '') ? -1 : String(a ?? '') > String(b ?? '') ? 1 : 0);
export const orderOrder = (a: OrderRow, b: OrderRow) => cmp(a.day_pt, b.day_pt) || cmp(a.order_id, b.order_id) || cmp(a.sku, b.sku);

export class MemoryOrdersStore implements OrdersStore {
  readonly rows: OrderRow[];
  constructor(rows: OrderRow[] = []) { this.rows = rows; }
  private of(brand: Brand) { return this.rows.filter(r => r.brand === brand).sort(orderOrder); }
  async count(brand: Brand) { return this.of(brand).length; }
  async slice(brand: Brand, offset: number, n: number) { return this.of(brand).slice(Math.max(0, offset), Math.max(0, offset) + Math.max(0, n)); }
  async since(brand: Brand, day: string) { return this.of(brand).filter(r => r.day_pt != null && r.day_pt >= day); }
}
