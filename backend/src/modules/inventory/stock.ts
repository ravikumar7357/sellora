/* NEW SELLORA'S OWN STOCK, FOR THE PAGE (16 Dec 2026) — GET ?route=stock:get&brand=SP|CPC. A new route (no Apps Script one).
 *
 * WHY: the Forecast and Inventory Guard read the stock from the shared saved copy stock/{brand}, which the Replenish app
 * reads too, so the test site may not refresh it (on the test site it was last written on 2 Dec). New Sellora already keeps
 * each brand's stock in its own Supabase (sellora.erp_stock), refreshed by each run of its copy (sellora erp-copy: every hour once
 * TIMERS=1 or a cron runs it; by hand until then; STOCK_SOURCE: repl, erp-sync or amazon). This route hands the page that stock in the shape of stock/{brand}, so the page reads Amazon's stock the rule's
 * way: Amazon → Supabase → backend → page. READ ONLY: no Amazon call, nothing written anywhere.
 *
 * Answer: { ok: true, brand, m: { sku: fulfillable }, in: { sku: [working, shipped, receiving] } | null, n, at, copiedAt }
 *   m    the "fulfillable" column (what Amazon can ship today: the Forecast's AVAILABLE), every SKU of the set
 *   in   the three inbound columns, only SKUs with units on the way (as core/stock-doc.js stockInMap); null when the set has
 *        none of the three columns ("Inbound: unknown", never 0)
 *   at   when the stock itself was read (the set's own time, idx.at); copiedAt when Sellora stored it
 *   a    (17 Dec) { sku: ASIN } from the set's own ASIN column — Amazon's ASIN for that SKU, as the stock report gives it — for
 *        the SKUs that have one; null when the set has no ASIN column. The page joins a stock SKU to its product with it
 *        when Listing Health's snapshot does not list that SKU (it is Amazon's own pairing, not a guess).
 *   rsv  (17 Dec) { sku: [fcTransfer, 0] } — the units Amazon holds back between its warehouses: "reserved" minus
 *        "reserved_orders" (Amazon's total reserved minus the part kept for customer orders = FC transfer + FC processing,
 *        both coming back to fulfillable within days). Only SKUs with such units are listed (a missing SKU = 0). null when
 *        the set lacks either column (the Replenish snapshot, STOCK_SOURCE=repl, has no "reserved"): FC transfer unknown.
 * Nothing stored for the brand yet: { ok: true, brand, none: true, note } (the page's "none saved yet").
 * Errors (ok:false): no brand / another brand; no database; the set has no SKU or fulfillable column, or no SKU at all. Columns are found BY NAME in idx.cols, never by position (as SalesLive.gs liveAmzInv_ does). */
import type { Brand } from '../../core/amazon/types.ts';
import type { ErpStockStore } from '../../core/db/erp-stock.ts';

type J = Record<string, unknown>;
const BRAND_NAME: Record<Brand, string> = { SP: 'Ridhi', CPC: 'Cotton Print Club' };

/** The brand asked for: SP or CPC exactly (any case); anything else is refused, never guessed. */
export function stockBrand(b: unknown): Brand | null {
  const s = String(b ?? '').trim().toUpperCase();
  return s === 'SP' || s === 'CPC' ? s : null;
}

/** A time as the set holds it (ms, seconds, or text) → ISO text; '' when it is not a time. */
export function isoOf(v: unknown): string {
  if (v == null || v === '') return '';
  let n = typeof v === 'number' ? v : /^\d+(\.\d+)?$/.test(String(v).trim()) ? Number(v) : NaN;
  if (!isNaN(n)) { if (n < 1e12) n *= 1000; const d = new Date(n); return isNaN(d.getTime()) ? '' : d.toISOString(); }
  const d = new Date(String(v));
  return isNaN(d.getTime()) ? '' : d.toISOString();
}

const num = (v: unknown) => { const f = parseFloat(String(v)); return isNaN(f) ? 0 : f; };

/** { idx, rows } as sellora.erp_stock holds them → the page's stock/{brand} shape. */
export interface StockDoc {
  m: Record<string, number>; in: Record<string, [number, number, number]> | null; n: number;
  a: Record<string, string> | null; rsv: Record<string, [number, number]> | null;
}
export function stockDocOf(idx: J, rows: unknown[][]): StockDoc | { error: string } {
  const cols = (Array.isArray(idx.cols) ? idx.cols : []).map(c => String(c ?? '').trim().toLowerCase());
  const at = (name: string) => cols.indexOf(name);
  const iSku = at('sku'), iFul = at('fulfillable');
  if (iSku < 0 || iFul < 0) return { error: `the stored stock has no ${iSku < 0 ? 'SKU' : 'fulfillable'} column` };
  const iIn = ['inbound_working', 'inbound_shipped', 'inbound_receiving'].map(at);
  const hasIn = iIn.some(i => i >= 0);
  const iAsin = at('asin'), iRes = at('reserved'), iResO = at('reserved_orders'), hasRsv = iRes >= 0 && iResO >= 0;
  const m: Record<string, number> = {}, inMap: Record<string, [number, number, number]> = {};
  const asins: Record<string, string> = {}, rsv: Record<string, [number, number]> = {};
  for (const r of rows) {
    if (!Array.isArray(r)) continue;
    const sku = String(r[iSku] ?? '').trim();
    if (!sku || sku.toUpperCase() === 'TOTAL') continue;
    m[sku] = num(r[iFul]);
    if (iAsin >= 0) { const a = String(r[iAsin] ?? '').trim().toUpperCase(); if (/^[A-Z0-9]{10}$/.test(a)) asins[sku] = a; }
    if (hasRsv) { const fc = Math.max(0, num(r[iRes]) - num(r[iResO])); if (fc) rsv[sku] = [fc, 0]; }
    if (hasIn) {
      const v = iIn.map(i => (i >= 0 ? num(r[i]) : 0)) as [number, number, number];
      if (v[0] || v[1] || v[2]) inMap[sku] = v;
    }
  }
  return { m, in: hasIn ? inMap : null, n: Object.keys(m).length, a: iAsin >= 0 ? asins : null, rsv: hasRsv ? rsv : null };
}

export async function stockGet(store: ErpStockStore | null, brandIn: unknown): Promise<J> {
  const brand = stockBrand(brandIn);
  if (!brand) return { ok: false, error: 'Missing or unknown brand: use brand=SP or brand=CPC.' };
  if (!store) return { ok: false, error: 'Sellora\'s database is not connected on this server, so there is no stored stock.' };
  const [set, info] = await Promise.all([store.get(brand), store.info(brand)]);
  if (!set) return { ok: true, brand, none: true, note: `No stock is stored for ${BRAND_NAME[brand]} yet: its copy from Amazon (sellora erp-copy) has not run.` };
  const doc = stockDocOf(set.idx, set.rows);
  if ('error' in doc) return { ok: false, error: `The stored stock for ${BRAND_NAME[brand]} cannot be read: ${doc.error}.` };
  if (!doc.n) return { ok: false, error: `The stored stock for ${BRAND_NAME[brand]} has no SKUs.` };
  return { ok: true, brand, m: doc.m, in: doc.in, a: doc.a, rsv: doc.rsv, n: doc.n, at: isoOf(set.idx.at) || isoOf(info?.erpAt) || isoOf(info?.copiedAt), copiedAt: isoOf(info?.copiedAt) };
}
