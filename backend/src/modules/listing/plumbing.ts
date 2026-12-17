/* THE LISTING PLUMBING — ListingImages.gs section 2 (limgSp_, limgErr_, limgSeller_) and section 1 (the slots), shared by
 * ListingImages, ListingFix, ListingCreate and ListingFeed. Translated line for line: same calls, same texts.
 *
 *   Code.gs setBrand_(p.brand) set a global ACTIVE_PREFIX; here every function is given its brand (brandOf(p.brand)).
 *   prop_('<B>_SELLER_ID')   the .env setting first (port-map 3c), then the value kept in job_cursor when it was found.
 *   skuAsinMap_()           (SkuPictures.gs) read the ERP's Catalog workbooks for ANY ASIN to ask the Fees API with. Here:
 *                            the first ASIN in sellora.catalog (batch 2 fills it) — SP's rows first, as skuAsinMap_.
 *   The catalog is read through the CatalogStore (core/db/catalog.ts): modules never talk to the database directly. */
import type { Services } from '../../core/services.ts';
import type { SpApi } from '../../core/amazon/client.ts';
import type { PropertyStore } from '../../core/gas/properties.ts';
import type { ScriptCache } from '../../core/gas/script-cache.ts';
import type { ListingChangesStore } from '../../core/db/listing-changes.ts';
import type { FetchLike } from '../../core/gas/url-fetch.ts';
import type { Config } from '../../core/config/env.ts';
import type { CatalogStore } from '../../core/db/catalog.ts';
import type { CacheDocStore } from '../../core/gas/cache-doc.ts';
import type { OrdersStore } from '../../core/db/orders.ts';
import type { AiCallStore } from '../../core/db/ai-calls.ts';
import type { FileStore } from '../../core/gas/drive.ts';
import type { DdCacheStore } from '../../core/db/dd-cache.ts';
import { need } from '../../core/services.ts';
import { brandOf, type Brand } from '../../core/amazon/types.ts';

/* Amazon's JSON, read as the old JavaScript reads it: any field may be missing, any shape. The one place `any` is allowed
 * in this module — the ports stay line-for-line with the .gs code instead of re-typing Amazon's documents. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type J = any;

/** Everything a listing route uses, from the services. */
export interface ListingDeps {
  config: Config;
  sp: SpApi;
  props: PropertyStore | null;
  cache: ScriptCache;
  /** sellora.catalog (read-only); null when the data provider has none (no database settings). */
  catalog: CatalogStore | null;
  /** The cache tabs (sellora.cache_doc): cacheRead_ ('main': srchTerm, adGroup …) and lmGet_ ('lm': the Listing cache). null
   *  when the data provider has none: a read then finds nothing, as Apps Script's cacheRead_ with no tab. */
  docs: CacheDocStore | null;
  /** sellora.orders, read through core/data/books.ts bookOpen_ (sales30). null when the data provider has none. */
  orders: OrdersStore | null;
  /** sellora.ai_calls (ai:ask's log and the month's spend). null without a database. */
  aiCalls: AiCallStore | null;
  fetch: FetchLike;
  sleep: (ms: number) => Promise<void>;
  /** sellora.listing_changes; the routes that need it call changes() (a clear error naming the missing settings). */
  changes: () => ListingChangesStore;
  /** The picture storage (Supabase Storage, bucket STORAGE_BUCKET) for limg:upload — DriveApp's folder in Apps Script.
   *  Called only when a picture is saved (a clear error naming the missing settings). */
  files: () => FileStore;
  /** warn: a refused Amazon write (the feed upload's guard) is logged as a warning. */
  log: { info(o: object, msg: string): void; warn?(o: object, msg: string): void };
  now: () => number;
  /** services.kick (batch 12d: learn_style starts the house-style learning's first step through the scheduler). Optional:
   *  deps built elsewhere (the timers' own) have none — nothing is kicked then. */
  kick?: (job: string, delayMs: number) => boolean;
  /** sellora.dd_cache (17 Dec 2026): what Sellora keeps of its DataDive reads and the niches people picked (create-dd.ts,
   *  st-dd.ts). Optional: deps built elsewhere (the timers' own) have none — they never read DataDive. */
  ddCache?: DdCacheStore;
}

export function listingDeps(s: Services, log?: ListingDeps['log']): ListingDeps {
  return {
    config: s.config, sp: s.sp, props: s.props, cache: s.scriptCache, catalog: s.catalog, docs: s.cacheDocs, orders: s.orders, aiCalls: s.aiCalls, fetch: s.fetch, sleep: s.sleep,
    changes: () => need(s, s.listingChanges, 'The listing change log'),
    files: () => need(s, s.files, 'The picture storage (Supabase Storage)'),
    log: log ?? { info: () => undefined },
    now: Date.now,
    kick: (job, ms) => s.kick(job, ms),               // read at the call: src/index.ts connects it after the start
    ddCache: s.ddCache,
  };
}

/** Code.gs cacheRead_(name): the main cache tab, or null (not written yet, or no database). */
export const cacheRead_ = async (d: ListingDeps, name: string): Promise<J> => (d.docs ? d.docs.read('main', name) : null);
/** ListingMatch.gs lmGet_(name): a Listing cache tab, or null. */
export const lmGet_ = async (d: Pick<ListingDeps, 'docs'>, name: string): Promise<J> => (d.docs ? d.docs.read('lm', name) : null);

/** Code.gs setBrand_. */
export const setBrand_ = (b: unknown): Brand => brandOf(b);

/* ---- 1. SLOTS ---- */
export const LIMG_SLOTS = ['MAIN', 'PT01', 'PT02', 'PT03', 'PT04', 'PT05', 'PT06', 'PT07', 'PT08', 'SWCH'] as const;
export const LIMG_ATTR: Record<string, string> = {
  MAIN: 'main_product_image_locator',
  PT01: 'other_product_image_locator_1', PT02: 'other_product_image_locator_2',
  PT03: 'other_product_image_locator_3', PT04: 'other_product_image_locator_4',
  PT05: 'other_product_image_locator_5', PT06: 'other_product_image_locator_6',
  PT07: 'other_product_image_locator_7', PT08: 'other_product_image_locator_8',
  SWCH: 'swatch_product_image_locator',
};

/* ---- 2. AMAZON PLUMBING ---- */

export interface SpAnswer { code: number; body: J }

/** limgSp_: status + body, never throws on a status (the write guard and a missing login still throw). */
export const limgSp_ = (d: ListingDeps, brand: Brand, path: string, method = 'get', payload?: unknown): Promise<SpAnswer> =>
  d.sp.limgSp_<J>(brand, path, method, payload);

export function limgErr_(r: SpAnswer, what: string): J {
  const errs: J[] = (r.body && r.body.errors) || [];
  const msg = errs.map(e => (e.code || '') + ': ' + (e.message || '')).join(' | ')
    || String(JSON.stringify(r.body)).slice(0, 300);
  const out: J = { ok: false, status: r.code, error: what + ' — Amazon answered ' + r.code + ': ' + msg };
  if (r.code === 403) {
    out.role = false;
    out.error += ' (403 means the SP-API app does not have the Product Listing role for this brand,'
      + ' or the refresh token was issued before the role was added and must be re-authorised.)';
  }
  return out;
}

/** skuAsinMap_()'s first ASIN — any ASIN will do: the fees answer names the seller who asks. '' when there is none. */
async function firstCatalogAsin(catalog: CatalogStore | null): Promise<string> {
  if (!catalog) return '';
  for (const brand of ['SP', 'CPC'] as const) {
    try {
      const rows = await catalog.skuAsins(brand, 50);
      for (const r of rows) {
        const asin = String(r.asin || '').trim().toUpperCase();
        if (String(r.sku || '').trim() && /^[A-Z0-9]{10}$/.test(asin)) return asin;
      }
    } catch { /* skuAsinMap_ notes the error and goes on */ }
  }
  return '';
}

/** InventoryAge.gs catalogParents_: SKU → parent ASIN from the brand's Catalog (the ERP workbook's col A = SKU,
 *  col D = Parent; here sellora.catalog sku / parent_asin, filled by batch 2). Any failure → {} ("parents just stay
 *  blank"), as Apps Script does without Sheets access. */
export async function catalogParents_(d: ListingDeps, brand: Brand): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  if (!d.catalog) return out;
  try {
    for (const row of await d.catalog.skuParents(brand) as { sku: unknown; parent_asin: unknown }[]) {
      const sku = String(row.sku || '').trim();
      if (sku) out[sku] = (row.parent_asin || '') as string;
    }
  } catch (e) { d.log.info({ error: String((e as Error)?.message ?? e) }, 'catalogParents_'); }
  return out;
}

/** ListingMatch.gs lmCut_: whitespace folded to one space; over n → n-1 characters + '…'. */
export function lmCut_(s: unknown, n: number): string {
  const t = String(s == null ? '' : s).replace(/\s+/g, ' ');
  return t.length > n ? t.slice(0, n - 1) + '…' : t;
}

/** limgSeller_: the brand's seller id — the setting / kept value first, otherwise asked of the Fees API once and kept. */
export async function limgSeller_(d: ListingDeps, brand: Brand, asinHint: string): Promise<string> {
  const key = brand + '_SELLER_ID';
  const have = String((d.config as Record<string, unknown>)[key] ?? '').trim()
    || (d.props ? String((await d.props.getProperty(key)) ?? '').trim() : '');
  if (have) return have;
  let asin = asinHint;
  if (!asin) asin = await firstCatalogAsin(d.catalog);
  if (!asin) throw new Error('No ASIN to ask Amazon for the seller id with. Set Script Property ' + key + '.');
  const r = await limgSp_(d, brand, '/products/fees/v0/items/' + asin + '/feesEstimate', 'post', {
    FeesEstimateRequest: {
      MarketplaceId: d.sp.marketplaceId_(brand), IsAmazonFulfilled: true, Identifier: 'seller-id-' + d.now(),
      PriceToEstimateFees: { ListingPrice: { CurrencyCode: 'USD', Amount: 20 } },
    },
  });
  const id = r.body && r.body.payload && r.body.payload.FeesEstimateResult &&
    r.body.payload.FeesEstimateResult.FeesEstimateIdentifier &&
    r.body.payload.FeesEstimateResult.FeesEstimateIdentifier.SellerId;
  if (!id) throw new Error('Amazon did not name the seller id (fees answered ' + r.code + '). Set Script Property ' + key + '.');
  if (d.props) await d.props.setProperty(key, id);
  return id;
}

/** The answer to `try { seller = limgSeller_(…) } catch (e) { return { ok: false, error: String(e.message || e) } }`. */
export async function sellerOrError(d: ListingDeps, brand: Brand, asinHint: string): Promise<{ seller: string } | { err: J }> {
  try { return { seller: await limgSeller_(d, brand, asinHint) }; } catch (e) {
    return { err: { ok: false, error: String((e as Error)?.message || e) } };
  }
}
