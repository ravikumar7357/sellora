/* ListingFix.gs — the READ routes, translated line for line, and Code.gs's inline ?lfix=cat.
 *
 *   GET ?lfix=get&brand=&sku=            lfixGet_: product type, status, every issue, every attribute's current value
 *   GET ?lfix=schema&brand=&pt=&attrs=   lfixSchema_: what Amazon allows for those attributes (Product Type Definitions)
 *   GET ?lfix=history[&sku=]             lfixHistory_: every change sent from the app (LFIX_LOG)
 *   GET ?lfix=content&brand=&skus=A,B    lfixContent_: title, bullets, description, search terms for up to 20 SKUs
 *   GET ?lfix=cat&brand=&asins=A,B       Code.gs:242 (inline): catalog relationships + attributes for up to 20 ASINs
 * POST lfix=patch is batch 10. */
import type { Query } from '../../core/router/route-key.ts';
import { urlFetch } from '../../core/gas/url-fetch.ts';
import type { Brand } from '../../core/amazon/types.ts';
import { limgErr_, limgSp_, sellerOrError, setBrand_, type J, type ListingDeps } from './plumbing.ts';
import { readPropertyLog } from './logs.ts';

export function lfixIssue_(i: J): J {
  return { severity: i.severity, code: i.code, message: i.message, attrs: i.attributeNames || [],
    cats: i.categories || [], enforced: !!(i.enforcements && i.enforcements.actions && i.enforcements.actions.length),
    acts: ((i.enforcements && i.enforcements.actions) || []).map((x: J) => String((x && x.action) || '')).filter(Boolean) };
}

export async function lfixGet_(d: ListingDeps, p: Query): Promise<J> {
  const brand = setBrand_(p.brand);
  const sku = String(p.sku || '').trim();
  if (!sku) return { ok: false, error: 'Give a SKU.' };
  const so = await sellerOrError(d, brand, '');
  if ('err' in so) return so.err;
  const r = await limgSp_(d, brand, '/listings/2021-08-01/items/' + so.seller + '/' + encodeURIComponent(sku) + '?marketplaceIds=' + d.sp.marketplaceId_(brand) +
    '&includedData=summaries,attributes,issues', 'get');
  if (r.code >= 300) return limgErr_(r, 'Reading listing ' + sku);
  const b = r.body, s = (b.summaries && b.summaries[0]) || {};
  return {
    ok: true, brand: brand, sku: b.sku || sku, asin: s.asin || '', productType: s.productType || '',
    status: s.status || [], title: s.itemName || '', mainImage: s.mainImage ? s.mainImage.link : '',
    issues: (b.issues || []).map(lfixIssue_), attributes: b.attributes || {},
  };
}

/* ---- what Amazon allows: the product type's JSON schema, cut down to the attributes asked for ---- */
export async function lfixSchemaDoc_(d: ListingDeps, brand: Brand, pt: string): Promise<{ schema: J; required: J }> {
  const r = await limgSp_(d, brand, '/definitions/2020-09-01/productTypes/' + encodeURIComponent(pt) + '?marketplaceIds=' + d.sp.marketplaceId_(brand) +
    '&requirements=LISTING&locale=en_US', 'get');
  if (r.code >= 300) throw new Error(limgErr_(r, 'Product type ' + pt).error);
  const link = r.body.schema && r.body.schema.link && r.body.schema.link.resource;
  if (!link) throw new Error('Amazon sent no schema for ' + pt);
  const s = await urlFetch(link, { muteHttpExceptions: true }, d.fetch);
  if (s.getResponseCode() >= 300) throw new Error('The schema for ' + pt + ' could not be read (' + s.getResponseCode() + ')');
  return { schema: JSON.parse(s.getContentText()), required: r.body.schema && r.body.schema.required };
}

/** The useful part of one attribute's schema: a flat list of its fields, each with type, allowed values, limits. */
export function lfixAttrShape_(name: string, def: J): J {
  const out: J = { name: name, title: def.title || name, description: String(def.description || '').slice(0, 400), fields: [] };
  const item = (def.items && def.items.properties) ? def.items : null;
  if (!item) return out;
  out.required = (item.required || []).slice();
  Object.keys(item.properties).forEach(f => {
    if (f === 'marketplace_id' || f === 'language_tag') return;
    const dd = item.properties[f], fd: J = { field: f, title: dd.title || f, type: dd.type || '' };
    if (dd.enum) { fd.enum = dd.enum.slice(0, 400); fd.enumNames = (dd.enumNames || []).slice(0, 400); }
    if (dd.anyOf) dd.anyOf.forEach((a: J) => { if (a.enum) { fd.enum = (fd.enum || []).concat(a.enum).slice(0, 400); fd.enumNames = (fd.enumNames || []).concat(a.enumNames || a.enum).slice(0, 400); } });
    if (dd.maxLength) fd.maxLength = dd.maxLength;
    if (dd.minimum != null) fd.minimum = dd.minimum;
    if (dd.maxUtf8ByteLength) fd.maxBytes = dd.maxUtf8ByteLength;
    out.fields.push(fd);
    /* One level down (e.g. unit_count.type.value): Amazon nests the allowed values there. */
    const sub = (dd.properties) || (dd.items && dd.items.properties) || null;
    if (sub) Object.keys(sub).forEach(g => {
      const e = sub[g], gd: J = { field: f + '.' + g, title: (dd.title || f) + ' · ' + (e.title || g), type: e.type || '' };
      if (e.enum) { gd.enum = e.enum.slice(0, 400); gd.enumNames = (e.enumNames || []).slice(0, 400); }
      if (e.maxLength) gd.maxLength = e.maxLength;
      out.fields.push(gd);
    });
  });
  if (def.maxItems) out.maxItems = def.maxItems;
  return out;
}

export async function lfixSchema_(d: ListingDeps, p: Query): Promise<J> {
  const brand = setBrand_(p.brand);
  const pt = String(p.pt || '').trim().toUpperCase();
  const attrs = String(p.attrs || '').split(',').map(a => a.trim()).filter(Boolean).slice(0, 20);
  if (!pt || !attrs.length) return { ok: false, error: 'Give a product type and the attributes.' };
  const cache = d.cache, out: J = {}, todo: string[] = [];
  attrs.forEach(a => {
    const c = cache.get('lfix2_' + brand + '_' + pt + '_' + a);
    if (c) out[a] = JSON.parse(c); else todo.push(a);
  });
  if (todo.length) {
    let doc;
    try { doc = await lfixSchemaDoc_(d, brand, pt); } catch (e) { return { ok: false, error: String((e as Error)?.message || e) }; }
    const props = (doc.schema && doc.schema.properties) || {};
    todo.forEach(a => {
      out[a] = props[a] ? lfixAttrShape_(a, props[a]) : { name: a, missing: true };
      try { cache.put('lfix2_' + brand + '_' + pt + '_' + a, JSON.stringify(out[a]).slice(0, 95000), 21600); } catch { /* too big to cache */ }
    });
    out._required = (doc.schema && doc.schema.required) || [];
  }
  return { ok: true, productType: pt, attrs: out };
}

/** GET ?lfix=history[&sku=] */
export async function lfixHistory_(d: ListingDeps, sku: string | undefined): Promise<J> {
  let list = await readPropertyLog(d, 'LFIX_LOG');
  if (sku) list = list.filter(r => r.sku === sku);
  return { ok: true, rows: list };
}

/* ---- content in bulk: title, bullets, description, search terms for up to 20 SKUs in one call ---- */
export const LFIX_CONTENT = ['item_name', 'bullet_point', 'product_description', 'generic_keyword'];

export async function lfixContent_(d: ListingDeps, p: Query): Promise<J> {
  const brand = setBrand_(p.brand);
  const skus = String(p.skus || '').split(',').map(s => s.trim()).filter(Boolean).slice(0, 20);
  if (!skus.length) return { ok: false, error: 'Give the SKUs.' };
  const so = await sellerOrError(d, brand, '');
  if ('err' in so) return so.err;
  const r = await limgSp_(d, brand, '/listings/2021-08-01/items/' + so.seller + '?marketplaceIds=' + d.sp.marketplaceId_(brand) +
    '&identifiers=' + skus.map(encodeURIComponent).join(',') + '&identifiersType=SKU&pageSize=20&includedData=summaries,attributes', 'get');
  if (r.code >= 300) return limgErr_(r, 'Reading content');
  const out: J = {};
  (r.body.items || []).forEach((it: J) => {
    const s = (it.summaries && it.summaries[0]) || {}, at = it.attributes || {}, row: J = { productType: s.productType || '', asin: s.asin || '' };
    LFIX_CONTENT.forEach(k => { row[k] = at[k] || []; });
    out[it.sku] = row;
  });
  return { ok: true, items: out, missing: skus.filter(s => !out[s]) };
}

/** Code.gs:242 — `?lfix=cat`, written inline there. */
export async function lfixCat_(d: ListingDeps, p: Query): Promise<J> {
  const brand = setBrand_(p.brand);
  const r = await limgSp_(d, brand, '/catalog/2022-04-01/items?marketplaceIds=' + d.sp.marketplaceId_(brand) + '&identifiers='
    + String(p.asins || '').split(',').map(s => s.trim()).filter(s => /^[A-Z0-9]{10}$/.test(s)).slice(0, 20).join(',')
    + '&identifiersType=ASIN&pageSize=20&includedData=relationships,attributes', 'get');
  return r.code >= 300 ? limgErr_(r, 'Reading catalog') : { ok: true, items: r.body.items || [] };
}
