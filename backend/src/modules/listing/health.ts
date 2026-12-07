/* ListingHealth.gs — Listing Health, translated line for line (lhAplus_ is NOT ported: nothing calls it — retire).
 *
 *   GET ?lh=create&brand=          lhCreate_: ask Amazon for GET_MERCHANT_LISTINGS_ALL_DATA (a report: a READ)
 *   GET ?lh=poll&brand=&id=        lhPoll_: the report's state; when DONE, one row per SKU (facts only)
 *   GET ?lh=content&brand=&asins=  lhContent_: content quality for up to 20 ASINs (catalog)
 *   GET ?lh=bsr&brand=&asins=      lhBsr_: sales rank + its category for up to 20 ASINs
 *   GET ?lh=aplusasin&brand=&asins= lhAplusAsins_: live A+ per ASIN (publish records), up to 10
 * Plus their helpers from other files: InventoryAge.gs parseTsv_ / pick_ / catalogParents_, Research.gs attrVal_. */
import { urlFetch } from '../../core/gas/url-fetch.ts';
import { ungzip, type Blob } from '../../core/gas/utilities.ts';
import type { Brand } from '../../core/amazon/types.ts';
import { num_ } from '../research/prices.ts';
import { catalogParents_, type J, type ListingDeps } from './plumbing.ts';

const msgOf = (e: unknown) => String((e as Error)?.message || e);

/** InventoryAge.gs parseTsv_: TSV text → array of objects keyed by lowercased header. */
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

/** InventoryAge.gs pick_: first non-empty value among candidate keys. */
export function pick_(o: Record<string, unknown>, names: string[]): unknown {
  for (let i = 0; i < names.length; i++) if (o[names[i]!] !== undefined && o[names[i]!] !== '') return o[names[i]!];
  return '';
}

/** Research.gs attrVal_: the first value of an attribute — or the first ENTRY itself when it has no value. */
export function attrVal_(a: J, key: string): J {
  const v = a[key];
  if (Array.isArray(v) && v.length) return v[0].value != null ? v[0].value : v[0];
  return '';
}

/** Ask Amazon for the full listings report (every listing, active and inactive). */
export async function lhCreate_(d: ListingDeps, brand: Brand): Promise<J> {
  try {
    const r = await d.sp.sp_<J>(brand, '/reports/2021-06-30/reports', 'post', {
      reportType: 'GET_MERCHANT_LISTINGS_ALL_DATA',
      marketplaceIds: [d.sp.marketplaceId_(brand)],
    });
    return { ok: true, reportId: r.reportId, brand: brand };
  } catch (e) { return { ok: false, error: msgOf(e).slice(0, 400) }; }
}

/** BLANK IS NOT ZERO: an absent cell is null ("unknown"), only a real 0 is 0. */
function numOrNull_(v: unknown): number | null {
  if (v === undefined || v === null || String(v).trim() === '') return null;
  const f = parseFloat(String(v));
  return isNaN(f) ? null : f;
}

/** Poll the listings report; when DONE, one row per SKU. */
export async function lhPoll_(d: ListingDeps, brand: Brand, id: string | undefined): Promise<J> {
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
    try { blob = ungzip(blob.setContentType('application/x-gzip')); } catch { /* kept as it is */ }
  }
  const rows = parseTsv_(blob.getDataAsString('UTF-8'));
  if (!rows.length) return { ok: true, status: 'done', rows: [], total: 0 };

  const parents = await catalogParents_(d, brand);
  const out = rows.map(x => {
    const sku = String(pick_(x, ['seller-sku', 'sku', 'msku']) || '').trim();
    if (!sku) return null;
    const status = String(pick_(x, ['status', 'listing-status', 'item-status']) || '').trim();
    return {
      sku: sku,
      asin: String(pick_(x, ['asin1', 'asin', 'product-id']) || '').trim(),
      parent: parents[sku] || '',
      title: String(pick_(x, ['item-name', 'product-name']) || '').slice(0, 200),
      price: numOrNull_(pick_(x, ['price', 'item-price'])),
      qty: numOrNull_(pick_(x, ['quantity', 'afn-fulfillable-quantity'])),
      status: status,
      channel: String(pick_(x, ['fulfillment-channel', 'fulfilment-channel']) || '').trim(),
      opened: String(pick_(x, ['open-date', 'open_date']) || '').slice(0, 10),
    };
  }).filter(Boolean) as { price: number | null; qty: number | null }[];

  const sample: Record<string, string> = {};
  const hdrs = Object.keys(rows[0]!);
  hdrs.forEach(h => { sample[h] = String(rows[0]![h] == null ? '' : rows[0]![h]).slice(0, 60); });
  let withPrice = 0, withQty = 0;
  out.forEach(x => { if (x.price != null) withPrice++; if (x.qty != null) withQty++; });

  return { ok: true, status: 'done', rows: out.slice(0, 3000), total: out.length,
    headers: hdrs, sample: sample, withPrice: withPrice, withQty: withQty };
}

/** Content quality for up to 20 ASINs: title, distinct image variants, bullets, description length, brand. */
export async function lhContent_(d: ListingDeps, brand: Brand, asinsCsv: string | undefined): Promise<J> {
  const asins = String(asinsCsv || '').split(',').map(s => s.trim()).filter(Boolean).slice(0, 20);
  if (!asins.length) return { ok: false, error: 'no asins' };
  let r: J;
  try {
    r = await d.sp.spRetry_<J>(brand, '/catalog/2022-04-01/items?marketplaceIds=' + d.sp.marketplaceId_(brand) +
      '&identifiers=' + asins.join(',') + '&identifiersType=ASIN&pageSize=20' +
      '&includedData=summaries,attributes,images', 'get');
  } catch (e) { return { ok: false, error: msgOf(e).slice(0, 300) }; }

  const out: J = {};
  (r.items || []).forEach((it: J) => {
    const s = (it.summaries && it.summaries[0]) || {}, a = it.attributes || {};
    const variants: J = {};
    ((it.images && it.images[0] && it.images[0].images) || []).forEach((im: J) => {
      if (im && im.variant) variants[im.variant] = 1;
    });
    const bullets = Array.isArray(a.bullet_point) ? a.bullet_point.filter((b: J) => b && String(b.value == null ? b : b.value).trim()).length : 0;
    const desc = attrVal_(a, 'product_description');
    const title = s.itemName || attrVal_(a, 'item_name') || '';
    out[it.asin] = {
      title: String(title).slice(0, 200),
      titleLen: String(title).length,
      images: Object.keys(variants).length,
      bullets: bullets,
      descLen: String(desc || '').length,
      brand: s.brandName || attrVal_(a, 'brand') || '',
    };
  });
  const missing = asins.filter(x => !out[x]);
  return { ok: true, content: out, missing: missing };
}

/** Sales rank for up to 20 ASINs: the department (main) and the browse node (sub) ranks, never mixed. */
export async function lhBsr_(d: ListingDeps, brand: Brand, asinsCsv: string | undefined): Promise<J> {
  const asins = String(asinsCsv || '').split(',').map(s => s.trim()).filter(Boolean).slice(0, 20);
  if (!asins.length) return { ok: false, error: 'no asins' };
  let r: J;
  try {
    r = await d.sp.spRetry_<J>(brand, '/catalog/2022-04-01/items?marketplaceIds=' + d.sp.marketplaceId_(brand) +
      '&identifiers=' + asins.join(',') + '&identifiersType=ASIN&pageSize=20' +
      '&includedData=salesRanks,summaries', 'get');
  } catch (e) { return { ok: false, error: msgOf(e).slice(0, 300) }; }

  const pick = (list: J[]) => {
    let best = 0, cat: J = '';
    (list || []).forEach(x => {
      const n = num_(x.rank);
      if (n > 0 && (best === 0 || n < best)) { best = n; cat = x.title || x.classificationId || ''; }
    });
    return { rank: best, cat: String(cat).slice(0, 60) };
  };
  const out: J = {};
  (r.items || []).forEach((it: J) => {
    const block = (it.salesRanks && it.salesRanks[0]) || {};
    const main = pick(block.displayGroupRanks), sub = pick(block.classificationRanks);
    // rank 0 means "no rank returned", which is NOT rank zero
    if (main.rank > 0 || sub.rank > 0) {
      out[it.asin] = { rank: main.rank || 0, cat: main.cat, sub: sub.rank || 0, subCat: sub.cat };
    }
  });
  return { ok: true, map: out };
}

/** Does each ASIN have LIVE A+ content? One call per ASIN, up to 10. An ASIN whose lookup errors is left OUT. */
export async function lhAplusAsins_(d: ListingDeps, brand: Brand, asinsCsv: string | undefined): Promise<J> {
  const asins = String(asinsCsv || '').split(',').map(s => s.trim()).filter(Boolean).slice(0, 10);
  if (!asins.length) return { ok: false, error: 'no asins' };
  const mkt = d.sp.marketplaceId_(brand), map: J = {}, errs: string[] = [];
  let roleMissing = false;
  for (const asin of asins) {
    try {
      const r = await d.sp.spRetry_<J>(brand, '/aplus/2020-11-01/contentPublishRecords?marketplaceId=' + mkt +
        '&asin=' + encodeURIComponent(asin), 'get');
      map[asin] = ((r.publishRecordList || []).length > 0);
    } catch (e) {
      const msg = msgOf(e);
      if (/403|Access to requested resource is denied|Unauthorized/i.test(msg)) roleMissing = true;
      if (errs.length < 3) errs.push(asin + ': ' + msg.slice(0, 120));
    }
  }
  return { ok: true, map: map, errors: errs, roleMissing: roleMissing };
}
