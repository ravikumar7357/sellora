/* THE CATALOG — sellora.catalog (migrations 0002 + 0006): the ERP's Catalog ("Catalog" for Ridhi, "CPC Catalog" for CPC),
 * its 13 columns with the ERP app's hand edits already applied, copied read-only from the ERP every hour by the copy job
 * (core/jobs/erp-copy.ts, batch 2). Each row keeps its place in the ERP's Catalog in `pos`.
 *
 * The CALLERS keep the old logic (which rows count, the order the brands are tried, what an error means): the store only
 * hands back the rows.
 *   rows(brand)              every row, in the ERP's order                    (core/data/books.ts: the Catalog tab)
 *   skuParents(brand)        every { sku, parent_asin } of the brand          (InventoryAge.gs catalogParents_, lh:poll)
 *   skuAsins(brand, limit)   up to `limit` { sku, asin } with an ASIN, by SKU  (SkuPictures.gs skuAsinMap_: its first ASIN;
 *                            with a big limit, the whole map — Market Basket's "mine", batch 7c)
 * WRITE (only the copy job):
 *   replaceAll(brand, rows)  the brand's catalog becomes exactly these rows, in this order (one transaction)
 * A failure throws (the callers catch it, as the old code did). Every read goes page by page (1,000 rows a page). */
import type { Db } from './supabase.ts';
import type { Brand } from '../amazon/types.ts';

/** The ERP's 13 Catalog columns (InvSync.gs INV_CAT_COLS), in order. */
export const CATALOG_COLS = ['SKU', 'ASIN', 'FNSKU', 'ParentASIN', 'Title', 'Brand', 'ImageURL', 'Color', 'Size', 'Sub Category',
  'UpdatedAt', 'Listing Type', 'Parent Title'] as const;

/** One Catalog row as the copy writes it ('' in the ERP → null here). */
export interface CatalogLine {
  sku: string; asin: string | null; fnsku: string | null; parent_asin: string | null; title: string | null;
  brand_name: string | null; image_url: string | null; color: string | null; size: string | null; sub_category: string | null;
  updated_at: string | null;   // ISO time; null when the ERP had 0 / nothing
  listing_type: string | null; parent_title: string | null;
}

export interface CatalogRow extends Partial<CatalogLine> { brand: Brand; sku: string; pos?: number }

export interface CatalogStore {
  rows(brand: Brand): Promise<CatalogLine[]>;
  skuParents(brand: Brand): Promise<{ sku: string; parent_asin: string | null }[]>;
  skuAsins(brand: Brand, limit: number): Promise<{ sku: string; asin: string }[]>;
}

export interface CatalogWriter {
  replaceAll(brand: Brand, rows: CatalogLine[]): Promise<number>;
}

export type CatalogTable = CatalogStore & CatalogWriter;

const LINE_KEYS = ['sku', 'asin', 'fnsku', 'parent_asin', 'title', 'brand_name', 'image_url', 'color', 'size', 'sub_category',
  'updated_at', 'listing_type', 'parent_title'] as const;

/** The columns in the order catalog_replace (migration 0006) reads them. */
export const catalogArray = (l: CatalogLine): unknown[] => LINE_KEYS.map(k => l[k]);

const lineOf = (r: Partial<CatalogLine> & { sku: string }): CatalogLine =>
  Object.fromEntries(LINE_KEYS.map(k => [k, k === 'sku' ? String(r.sku) : r[k] == null ? null : String(r[k])])) as unknown as CatalogLine;

function checkRows(brand: Brand, rows: CatalogLine[]) {
  if (brand !== 'SP' && brand !== 'CPC') throw new Error('catalog: brand must be SP or CPC');
  const seen = new Set<string>();
  for (const r of rows) {
    if (!r.sku) throw new Error('catalog: a row has no SKU');
    if (seen.has(r.sku)) throw new Error('catalog: SKU ' + r.sku + ' is there twice');
    seen.add(r.sku);
  }
}

export class MemoryCatalogStore implements CatalogTable {
  readonly rows_: CatalogRow[];
  constructor(rows: CatalogRow[] = []) { this.rows_ = rows; }
  /** The rows as given (tests push to it). */
  get all(): CatalogRow[] { return this.rows_; }
  private of(brand: Brand) {
    return this.rows_.map((r, i) => ({ r, i })).filter(x => x.r.brand === brand)
      .sort((a, b) => (a.r.pos ?? a.i) - (b.r.pos ?? b.i)).map(x => x.r);
  }
  async rows(brand: Brand) { return this.of(brand).map(lineOf); }
  async skuParents(brand: Brand) {
    return this.of(brand).map(r => ({ sku: r.sku, parent_asin: r.parent_asin ?? null }));
  }
  async skuAsins(brand: Brand, limit: number) {
    return this.of(brand).filter(r => r.asin != null)
      .sort((a, b) => (a.sku < b.sku ? -1 : a.sku > b.sku ? 1 : 0)).slice(0, limit)
      .map(r => ({ sku: r.sku, asin: r.asin! }));
  }
  async replaceAll(brand: Brand, rows: CatalogLine[]) {
    checkRows(brand, rows);
    for (let i = this.rows_.length - 1; i >= 0; i--) if (this.rows_[i]!.brand === brand) this.rows_.splice(i, 1);
    rows.forEach((l, pos) => this.rows_.push({ ...l, brand, pos }));
    return rows.length;
  }
}

const PAGE = 1000;

export class SupabaseCatalogStore implements CatalogTable {
  private readonly db: Db;
  constructor(db: Db) { this.db = db; }

  /** Every page of a select, in a fixed order, up to `limit` rows. */
  private async pages<T>(cols: string, brand: Brand, order: string[], limit = Infinity, notNull?: string): Promise<T[]> {
    const out: T[] = [];
    for (let i = 0; i < limit; i += PAGE) {
      const n = Math.min(PAGE, limit - i);
      let q = this.db.from('catalog').select(cols).eq('brand', brand);
      if (notNull) q = q.not(notNull, 'is', null);
      for (const o of order) q = q.order(o);
      const { data, error } = await q.range(i, i + n - 1);
      if (error) throw new Error(error.message);
      const rows = (data ?? []) as unknown as T[];
      out.push(...rows);
      if (rows.length < n) break;
    }
    return out;
  }
  async rows(brand: Brand) {
    const got = await this.pages<Record<string, unknown> & { sku: string }>(LINE_KEYS.join(','), brand, ['pos', 'sku']);
    return got.map(r => lineOf({ ...(r as Partial<CatalogLine>), sku: r.sku }));
  }
  async skuParents(brand: Brand) {
    return this.pages<{ sku: string; parent_asin: string | null }>('sku,parent_asin', brand, ['sku']);
  }
  async skuAsins(brand: Brand, limit: number) {
    /* Page by page: skuAsinMap_ (batch 7c, Market Basket) reads them all.
     * BY SKU IN CHARACTER-CODE ORDER, as the Catalog sheet (and MemoryCatalogStore) has them: "RTC177-48102" before
     * "amzn.gr.RTC177-48102-…" (capitals come first). The database's own text order ignores case and put the amzn.gr
     * resale SKU first, so Market Basket named it as the ASIN's SKU (parity 7c, 16 Dec 2026). So: read every row,
     * sort here, then cut to the limit. */
    const all = await this.pages<{ sku: string; asin: string }>('sku,asin', brand, ['sku'], Infinity, 'asin');
    return all.sort((a, b) => (a.sku < b.sku ? -1 : a.sku > b.sku ? 1 : 0)).slice(0, limit);
  }
  async replaceAll(brand: Brand, rows: CatalogLine[]) {
    checkRows(brand, rows);
    const { data, error } = await this.db.rpc('catalog_replace', { p_brand: brand, p_rows: rows.map(catalogArray) });
    if (error) throw new Error('catalog_replace ' + brand + ': ' + error.message);
    return Number(data ?? rows.length);
  }
}
