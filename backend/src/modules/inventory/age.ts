/* InventoryAge.gs: FBA inventory age, translated line for line (batch 4, 8 Dec 2026).
 *
 *   GET ?age=create&brand=        ageCreate_: ask Amazon for GET_FBA_INVENTORY_PLANNING_DATA (a report = a READ)
 *   GET ?age=poll&brand=&id=      agePoll_: the report's state; when DONE, one row per SKU (worst ageing first)
 *
 * The file's own helpers come with it: catalogParents_, parseTsv_, pick_ (and SpApi.gs num_). The listing module has its
 * own copies for Listing Health (batch 7b); inventory keeps these so neither person's change moves the other's route.
 * They move to one shared place after go-live.
 *
 *   Code.gs setBrand_(p.brand) set a global ACTIVE_PREFIX; here the brand is given to each function (brandOf).
 *   bookOpen_(RIDHI_SHEET_ID / CPC_SHEET_ID).getSheetByName('Catalog' / 'CPC Catalog') col A = SKU, col D = Parent:
 *   here the CatalogStore's skuParents(brand) (sellora.catalog, copied from the ERP by batch 2). */
import { urlFetch, type FetchLike } from '../../core/gas/url-fetch.ts';
import { ungzip, type Blob } from '../../core/gas/utilities.ts';
import { brandOf, type Brand } from '../../core/amazon/types.ts';
import type { SpApi } from '../../core/amazon/client.ts';
import type { CatalogStore } from '../../core/db/catalog.ts';
import type { Services } from '../../core/services.ts';

/* Amazon's JSON, read as the old JavaScript reads it: any field may be missing, any shape. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type J = any;

/** Everything an inventory route uses, from the services. */
export interface InventoryDeps {
  sp: SpApi;
  /** sellora.catalog (read-only); null when the data provider has none (no database settings). */
  catalog: CatalogStore | null;
  fetch: FetchLike;
  log: { info(o: object, msg: string): void };
}

export function inventoryDeps(s: Services, log?: { info(o: object, msg: string): void }): InventoryDeps {
  return { sp: s.sp, catalog: s.catalog, fetch: s.fetch, log: log ?? { info: () => undefined } };
}

/** Code.gs setBrand_. */
export const setBrand_ = (b: unknown): Brand => brandOf(b);

const msgOf = (e: unknown) => String((e as Error)?.message || e);

/** SpApi.gs num_: a number, 0 when it is not one. */
export function num_(v: unknown): number { const f = parseFloat(String(v)); return isNaN(f) ? 0 : f; }

/** Kick off the FBA Inventory Planning report (a snapshot: no date range). */
export async function ageCreate_(d: InventoryDeps, brand: Brand): Promise<J> {
  try {
    const r = await d.sp.sp_<J>(brand, '/reports/2021-06-30/reports', 'post', {
      reportType: 'GET_FBA_INVENTORY_PLANNING_DATA',
      marketplaceIds: [d.sp.marketplaceId_(brand)],
    });
    return { ok: true, reportId: r.reportId, brand: brand };
  } catch (e) { return { ok: false, error: msgOf(e).slice(0, 400) }; }
}

/**
 * Poll the ageing report; when DONE, parse the TSV and attach Parent ASIN per SKU from the brand's Catalog. The age-bucket
 * COLUMN NAMES are read from the report itself: Amazon has changed the bucket boundaries over the years, so nothing is
 * hard-coded.
 */
export async function agePoll_(d: InventoryDeps, brand: Brand, id: string | undefined): Promise<J> {
  if (!id) return { ok: false, error: 'no report id' };
  let r: J;
  try { r = await d.sp.sp_<J>(brand, '/reports/2021-06-30/reports/' + id, 'get'); }
  catch (e) { return { ok: false, error: msgOf(e).slice(0, 300) }; }
  const st = r.processingStatus;
  if (st === 'FATAL' || st === 'CANCELLED') return { ok: false, status: st, error: 'Report ended as ' + st };
  if (st !== 'DONE') return { ok: true, status: 'processing' };

  let doc: J;
  try { doc = await d.sp.sp_<J>(brand, '/reports/2021-06-30/documents/' + r.reportDocumentId, 'get'); }
  catch (e) { return { ok: false, error: 'document: ' + msgOf(e).slice(0, 200) }; }
  let blob: Blob = (await urlFetch(doc.url, { muteHttpExceptions: true }, d.fetch)).getBlob();
  if (doc.compressionAlgorithm === 'GZIP') {
    try { blob = ungzip(blob.setContentType('application/x-gzip')); } catch { /* may already be plain */ }
  }
  const rows = parseTsv_(blob.getDataAsString('UTF-8'));
  if (!rows.length) return { ok: true, status: 'done', rows: [], ageCols: [], total: 0 };

  const headers = Object.keys(rows[0]!);
  const ageCols = headers.filter(h => /inv[-_ ]?age|inventory[-_ ]?age/i.test(h));
  // Estimated storage cost: the money side of ageing, so it belongs next to the buckets.
  const storageCol = headers.filter(h => /storage/i.test(h) && /cost|fee|charge/i.test(h) && !/long.?term/i.test(h))[0]
    || headers.filter(h => /storage/i.test(h))[0] || '';
  const parents = await catalogParents_(d, brand);

  /* WHICH COLUMN IS "AVAILABLE": `afn-fulfillable-quantity` (what Amazon can pick today) first, `available` only as a
   * fallback (it counts more than Seller Central's Available). The name used rides back as availCol. */
  const AVAIL_PREF = ['afn-fulfillable-quantity', 'sellable-quantity', 'available'];
  let availCol = '';
  for (let ai = 0; ai < AVAIL_PREF.length && !availCol; ai++) {
    for (let hi = 0; hi < headers.length; hi++) {
      if (String(headers[hi]).trim().toLowerCase() === AVAIL_PREF[ai]) { availCol = headers[hi]!; break; }
    }
  }

  /* STOCK ON THE WAY (25 Nov 2026, Sellora's Forecast): inb: [working, shipped, receiving], one EXTRA field per row, only
   * when the report carries at least one of the three columns ("unknown" is never read as 0). */
  const INB_NAMES = [['inbound-working'], ['inbound-shipped'], ['inbound-received', 'inbound-receiving']];
  const inbCols = INB_NAMES.map(names => {
    for (let ni = 0; ni < names.length; ni++) {
      for (let hj = 0; hj < headers.length; hj++) {
        if (String(headers[hj]).trim().toLowerCase() === names[ni]) return headers[hj]!;
      }
    }
    return '';
  });
  const hasInb = inbCols.some(c => !!c);

  const out = (rows.map(x => {
    const sku = String(pick_(x, ['sku', 'msku', 'seller-sku']) || '').trim();
    if (!sku) return null;
    // FNSKU: the code on the label stuck to the piece (the Replenishment app's scanner reads it).
    const o: J = { sku: sku, asin: pick_(x, ['asin']) || '', parent: parents[sku] || '', fnsku: String(pick_(x, ['fnsku', 'fn-sku']) || '').trim(),
      product: String(pick_(x, ['product-name', 'item-name']) || '').slice(0, 90),
      available: availCol ? num_(x[availCol]) : num_(pick_(x, AVAIL_PREF)),
      storage: storageCol ? num_(x[storageCol]) : 0,
      age: {}, total: 0 };
    ageCols.forEach(h => { const v = num_(x[h]); o.age[h] = v; o.total += v; });
    if (hasInb) o.inb = inbCols.map(c => (c ? num_(x[c]) : 0));
    return o;
  }).filter(Boolean) as J[]).sort((a, b) => b.total - a.total);   // worst ageing first
  // EVERY ROW (2 Jan 2027): Apps Script sent the first 3,000 and nobody was told; the pages add these rows up, so each one is sent.

  return { ok: true, status: 'done', rows: out, ageCols: ageCols,
    storageCol: storageCol, availCol: availCol, inbCols: hasInb ? inbCols : [], headers: headers, total: out.length };
}

/** SKU → Parent ASIN from the brand's Catalog (the ERP workbook's col A = SKU, col D = Parent; here sellora.catalog
 *  sku / parent_asin). Any failure → {} ("parents just stay blank"), as Apps Script does without Sheets access. */
export async function catalogParents_(d: Pick<InventoryDeps, 'catalog' | 'log'>, brand: Brand): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  if (!d.catalog) return out;
  try {
    for (const row of await d.catalog.skuParents(brand)) {
      const sku = String(row.sku || '').trim();
      if (sku) out[sku] = (row.parent_asin || '') as string;
    }
  } catch (e) { d.log.info({ error: msgOf(e) }, 'catalogParents_'); }
  return out;
}

/** TSV text → array of objects keyed by lowercased header. */
export function parseTsv_(text: unknown): Record<string, string | undefined>[] {
  const lines = String(text || '').split(/\r?\n/);
  if (lines.length < 2) return [];
  const headers = lines[0]!.split('\t').map(h => h.trim().toLowerCase());
  const out: Record<string, string | undefined>[] = [];
  for (let i = 1; i < lines.length; i++) {
    if (!lines[i]) continue;
    const c = lines[i]!.split('\t'), o: Record<string, string | undefined> = {};
    for (let j = 0; j < headers.length; j++) o[headers[j]!] = c[j];
    out.push(o);
  }
  return out;
}

/** First non-empty value among candidate keys of an object. */
export function pick_(o: Record<string, unknown>, names: string[]): unknown {
  for (let i = 0; i < names.length; i++) if (o[names[i]!] !== undefined && o[names[i]!] !== '') return o[names[i]!];
  return '';
}
