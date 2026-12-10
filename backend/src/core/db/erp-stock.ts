/* THE ERP'S STOCK, COPIED (sellora.erp_stock, migration 0010) — one row per brand: the FabriCrush Inventory app's stock set
 * exactly as InvSync.gs reads it back (invReadSet_('inv', b, 'inv_' + b) → { idx, rows }):
 *
 *   idx    the index document idx/inv_<B> as the ERP wrote it: { n, count, at, cols, brand, months, fbaSkus, … }
 *   rows   every chunk's rows (inv/<B>_0 … _n-1), in order — one array per SKU
 *
 * THE COLUMNS MOVE: a row's monthly "Rec." columns change as the months roll, so everything after them shifts. A reader
 * must look a column up BY NAME in idx.cols (as SalesLive.gs liveAmzInv_ does), never by position.
 *
 * Only the hourly ERP copy (core/jobs/erp-copy.ts) writes, a whole brand at a time — one row, one write, so a reader never
 * sees half a copy. Readers (the live job's MSI part) read this copy, never the ERP's endpoint.
 *
 *   get(brand)                 { idx, rows } or null when that brand was never copied
 *   info(brand)                rows, bytes, the ERP's own time (idx.at) and when it was copied — without reading the rows
 *   replace(brand, idx, rows)  writes the brand's row; answers its info
 * A failure throws. */
import type { Brand } from '../amazon/types.ts';
import type { Db } from './supabase.ts';

export interface StockSet { idx: Record<string, unknown>; rows: unknown[][] }
export interface StockInfo { rows: number; bytes: number; erpAt: string | null; copiedAt: string }

export interface ErpStockStore {
  get(brand: Brand): Promise<StockSet | null>;
  info(brand: Brand): Promise<StockInfo | null>;
  replace(brand: Brand, idx: Record<string, unknown>, rows: unknown[][]): Promise<StockInfo>;
}

/** Over this, the copy says so (one row of jsonb this big is slow to read every hour: tell the team). */
export const STOCK_BIG_BYTES = 5 * 1024 * 1024;

const checkBrand = (b: Brand): Brand => { if (b !== 'SP' && b !== 'CPC') throw new Error('erp_stock: not a brand: ' + String(b).slice(0, 20)); return b; };
const isoOrNull = (v: unknown): string | null => { const n = Number(v); return Number.isFinite(n) && n > 0 ? new Date(n).toISOString() : null; };

/** What goes in the row: the texts are made once, so the size is the size that is stored. */
function row(brand: Brand, idx: Record<string, unknown>, rows: unknown[][], now: Date) {
  if (!idx || typeof idx !== 'object' || Array.isArray(idx)) throw new Error('erp_stock: the index is not an object');
  if (!Array.isArray(rows)) throw new Error('erp_stock: the rows are not a list');
  const idxText = JSON.stringify(idx), rowsText = JSON.stringify(rows);
  return {
    brand: checkBrand(brand), idxText, rowsText, row_count: rows.length,
    bytes: Buffer.byteLength(idxText, 'utf8') + Buffer.byteLength(rowsText, 'utf8'),
    erp_at: isoOrNull(idx.at), copied_at: now.toISOString(),
  };
}

export class MemoryErpStockStore implements ErpStockStore {
  readonly stock = new Map<Brand, { idx: string; rows: string; info: StockInfo }>();
  private readonly now: () => Date;
  constructor(now: () => Date = () => new Date()) { this.now = now; }
  async get(brand: Brand) {
    const r = this.stock.get(checkBrand(brand));
    return r ? { idx: JSON.parse(r.idx) as Record<string, unknown>, rows: JSON.parse(r.rows) as unknown[][] } : null;
  }
  async info(brand: Brand) {
    const r = this.stock.get(checkBrand(brand));
    return r ? { ...r.info } : null;
  }
  async replace(brand: Brand, idx: Record<string, unknown>, rows: unknown[][]) {
    const r = row(brand, idx, rows, this.now());
    const info: StockInfo = { rows: r.row_count, bytes: r.bytes, erpAt: r.erp_at, copiedAt: r.copied_at };
    this.stock.set(r.brand, { idx: r.idxText, rows: r.rowsText, info });
    return { ...info };
  }
}

export class SupabaseErpStockStore implements ErpStockStore {
  private readonly db: Db;
  constructor(db: Db) { this.db = db; }

  async get(brand: Brand) {
    const { data, error } = await this.db.from('erp_stock').select('idx,rows').eq('brand', checkBrand(brand)).maybeSingle();
    if (error) throw new Error('erp_stock read: ' + error.message);
    const r = data as { idx: unknown; rows: unknown } | null;
    if (!r) return null;
    const parsed = (v: unknown) => (typeof v === 'string' ? JSON.parse(v) : v);
    return { idx: (parsed(r.idx) ?? {}) as Record<string, unknown>, rows: (parsed(r.rows) ?? []) as unknown[][] };
  }

  async info(brand: Brand) {
    const { data, error } = await this.db.from('erp_stock').select('row_count,bytes,erp_at,copied_at').eq('brand', checkBrand(brand)).maybeSingle();
    if (error) throw new Error('erp_stock read: ' + error.message);
    const r = data as { row_count: number | string; bytes: number | string; erp_at: string | null; copied_at: string } | null;
    return r ? { rows: Number(r.row_count), bytes: Number(r.bytes), erpAt: r.erp_at == null ? null : new Date(r.erp_at).toISOString(), copiedAt: new Date(r.copied_at).toISOString() } : null;
  }

  async replace(brand: Brand, idx: Record<string, unknown>, rows: unknown[][]) {
    const r = row(brand, idx, rows, new Date());
    const { error } = await this.db.from('erp_stock').upsert(
      { brand: r.brand, idx, rows, row_count: r.row_count, bytes: r.bytes, erp_at: r.erp_at, copied_at: r.copied_at },
      { onConflict: 'brand' });
    if (error) throw new Error('erp_stock write: ' + error.message);
    return { rows: r.row_count, bytes: r.bytes, erpAt: r.erp_at, copiedAt: r.copied_at };
  }
}
