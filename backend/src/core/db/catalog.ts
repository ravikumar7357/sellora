/* THE CATALOG — sellora.catalog (migration 0002): the main workbooks' Catalog rows, copied read-only from the ERP's data
 * by batch 2. Until then it is empty, and the readers answer as Apps Script does without Sheets access (nothing found).
 *
 * Read-only here, and only what the ported code asks for. The CALLERS keep the old logic (which rows count, the order
 * the brands are tried, what an error means): the store only hands back the rows.
 *   skuParents(brand)        every { sku, parent_asin } of the brand          (InventoryAge.gs catalogParents_)
 *   skuAsins(brand, limit)   up to `limit` { sku, asin } with an ASIN, by SKU  (SkuPictures.gs skuAsinMap_'s first ASIN)
 * A failure throws (the callers catch it, as the old code did). */
import type { Db } from './supabase.ts';
import type { Brand } from '../amazon/types.ts';

export interface CatalogRow { brand: Brand; sku: string; asin?: string | null; parent_asin?: string | null }

export interface CatalogStore {
  skuParents(brand: Brand): Promise<{ sku: string; parent_asin: string | null }[]>;
  skuAsins(brand: Brand, limit: number): Promise<{ sku: string; asin: string }[]>;
}

export class MemoryCatalogStore implements CatalogStore {
  readonly rows: CatalogRow[];
  constructor(rows: CatalogRow[] = []) { this.rows = rows; }
  async skuParents(brand: Brand) {
    return this.rows.filter(r => r.brand === brand).map(r => ({ sku: r.sku, parent_asin: r.parent_asin ?? null }));
  }
  async skuAsins(brand: Brand, limit: number) {
    return this.rows.filter(r => r.brand === brand && r.asin != null)
      .sort((a, b) => (a.sku < b.sku ? -1 : a.sku > b.sku ? 1 : 0)).slice(0, limit)
      .map(r => ({ sku: r.sku, asin: r.asin! }));
  }
}

export class SupabaseCatalogStore implements CatalogStore {
  private readonly db: Db;
  constructor(db: Db) { this.db = db; }
  async skuParents(brand: Brand) {
    const { data, error } = await this.db.from('catalog').select('sku,parent_asin').eq('brand', brand);
    if (error) throw new Error(error.message);
    return (data ?? []) as { sku: string; parent_asin: string | null }[];
  }
  async skuAsins(brand: Brand, limit: number) {
    const { data, error } = await this.db.from('catalog').select('sku,asin').eq('brand', brand).not('asin', 'is', null).order('sku').limit(limit);
    if (error) throw new Error(error.message);
    return (data ?? []) as { sku: string; asin: string }[];
  }
}
