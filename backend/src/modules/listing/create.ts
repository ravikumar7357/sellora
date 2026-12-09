/* ListingCreate.gs — the READ route, translated line for line.
 *
 *   GET ?lfix=comp&brand=SP|CPC&asins=A,B,… (1–5 ASINs of OTHER sellers) → { ok, items: [{ asin, title, brand, pt, browse,
 *   path, rank: { r, c }, price, attributes, imgN, dims: { weight, length, width, height } }], notFound: [] } — Catalog
 *   Items and the buy-box price (Research.gs pricesForAsins_, ported in modules/research/prices.ts). Nothing is sent.
 * (9 Dec 2026, ridhi-apps 4328fc1d) + images and dimensions → imgN, dims. Not ported: lcreateCompTest (editor only).
 * POST lcreate=put is batch 10. */
import type { Query } from '../../core/router/route-key.ts';
import { pricesForAsins_ } from '../research/prices.ts';
import { limgErr_, limgSp_, setBrand_, type J, type ListingDeps } from './plumbing.ts';

export async function lcreateComp_(d: ListingDeps, p: Query): Promise<J> {
  const brand = setBrand_(p.brand);
  const asins = String(p.asins || '').split(',').map(s => s.trim().toUpperCase())
    .filter((s, i, a) => /^[A-Z0-9]{10}$/.test(s) && a.indexOf(s) === i).slice(0, 5);
  if (!asins.length) return { ok: false, error: 'Give 1 to 5 ASINs.' };
  const r = await limgSp_(d, brand, '/catalog/2022-04-01/items?marketplaceIds=' + d.sp.marketplaceId_(brand) + '&identifiers=' + asins.join(',')
    + '&identifiersType=ASIN&pageSize=20&includedData=attributes,summaries,salesRanks,productTypes,classifications,images,dimensions', 'get');
  if (r.code >= 300) return limgErr_(r, 'Reading the competitors');
  let prices: Record<string, number> = {};
  try { prices = (await pricesForAsins_(d.sp, brand, asins, d.sleep, d.log)) || {}; } catch { prices = {}; }
  const seen: Record<string, number> = {};
  const items = (r.body.items || []).map((it: J) => {
    seen[it.asin] = 1;
    const s = (it.summaries || [])[0] || {};
    const pt = ((it.productTypes || [])[0] || {}).productType || '';
    const sr = (it.salesRanks || [])[0] || {};
    const rk = (sr.classificationRanks || [])[0] || (sr.displayGroupRanks || [])[0] || null;
    const cl = (((it.classifications || [])[0] || {}).classifications || [])[0] || null;
    const path: string[] = [];
    for (let n = cl; n && path.length < 8; n = n.parent) path.unshift(n.displayName || '');
    const attrs: J = {};
    Object.keys(it.attributes || {}).forEach(k => { if (!/image|locator/.test(k)) attrs[k] = (it.attributes[k] || []).slice(0, 10); });
    // (9 Dec 2026) the number of pictures (each variant once: MAIN, PT01 …) and the catalogue's measured weight / dimensions
    const vs: Record<string, number> = {};
    ((((it.images || [])[0] || {}).images || []) as J[]).forEach(im => { if (im && im.variant) vs[im.variant] = 1; });
    const dm = ((it.dimensions || [])[0] || {}).item || {};
    return { asin: it.asin, title: s.itemName || '', brand: s.brand || s.brandName || '', pt: pt,
      browse: (s.browseClassification && s.browseClassification.displayName) || (cl && cl.displayName) || '', path: path.filter(Boolean).join(' › '),
      rank: rk ? { r: Number(rk.rank) || 0, c: rk.title || '' } : null, price: Number(prices[it.asin]) || 0, attributes: attrs,
      imgN: (it.images || []).length ? Object.keys(vs).length : null,
      dims: { weight: dm.weight || null, length: dm.length || null, width: dm.width || null, height: dm.height || null } };
  });
  return { ok: true, items: items, notFound: asins.filter(a => !seen[a]) };
}
