/* Research.gs lhImages_ and catParents_, translated line for line (batch 6, 8 Dec 2026). Both owned by ads (the deal
 * planner and the parent lookups), though they live in Research.gs; the research module (batch 3) has the rest of it.
 *
 *   GET ?imgs=<asins>&brand=      lhImages_: the MAIN photo per ASIN (smallest ≥ 150 px wide), up to 20, + children
 *   GET ?parents=<asins>&brand=   catParents_: the variation parent per ASIN, up to 20
 * One catalogue search each (searchCatalogItems: a read, on the read-only list since batch 3), through spRetry_. */
import type { Brand } from '../../core/amazon/types.ts';
import { msgOf, type AdsDeps, type J } from './plumbing.ts';

/** The ASINs asked for: upper-cased, only real 10-character ones (Amazon rejects the WHOLE batch for one bad one), ≤ 20. */
const asinsOf = (csv: unknown): string[] => String(csv || '').split(',').map(s => s.trim().toUpperCase())
  .filter(s => /^[A-Z0-9]{10}$/.test(s)).slice(0, 20);

/** MAIN photo per ASIN, up to 20 at a time; `kids` = up to 6 child ASINs per variation parent. */
export async function lhImages_(d: AdsDeps, brand: Brand, asinsCsv: unknown): Promise<J> {
  const asins = asinsOf(asinsCsv);
  if (!asins.length) return { ok: false, error: 'no valid ASINs in the request' };
  let r: J;
  try {
    r = await d.sp.spRetry_<J>(brand, '/catalog/2022-04-01/items?marketplaceIds=' + d.sp.marketplaceId_(brand) +
      '&identifiers=' + asins.join(',') + '&identifiersType=ASIN&pageSize=20' +
      '&includedData=images,relationships', 'get');
  } catch (e) { return { ok: false, error: msgOf(e).slice(0, 300) }; }

  const out: Record<string, string> = {}, kids: Record<string, string[]> = {};
  (r.items || []).forEach((it: J) => {
    ((it.relationships && it.relationships[0] && it.relationships[0].relationships) || []).forEach((rel: J) => {
      if (rel && rel.childAsins && rel.childAsins.length) {
        kids[it.asin] = (kids[it.asin] || []).concat(rel.childAsins.slice(0, 6));
      }
    });
  });
  (r.items || []).forEach((it: J) => {
    const imgs: J[] = (it.images && it.images[0] && it.images[0].images) || [];
    let best: { w: number; link: string } | null = null;
    imgs.forEach(im => {
      if (!im || im.variant !== 'MAIN' || !im.link) return;
      const w = Number(im.width) || 0;
      if (w < 150) return;
      if (!best || w < best.w) best = { w: w, link: im.link };
    });
    // No MAIN at 150px+: take the largest MAIN there is rather than showing nothing.
    if (!best) {
      imgs.forEach(im => {
        if (!im || im.variant !== 'MAIN' || !im.link) return;
        const w = Number(im.width) || 0;
        if (!best || w > best.w) best = { w: w, link: im.link };
      });
    }
    const got = best as { w: number; link: string } | null;
    if (got) out[it.asin] = got.link;
  });
  // "No photo" and "Amazon has never heard of this ASIN under these credentials" are kept apart.
  const returned: Record<string, number> = {};
  (r.items || []).forEach((it: J) => { returned[it.asin] = 1; });
  return {
    ok: true, images: out, kids: kids,
    noImage: asins.filter(x => returned[x] && !out[x]),
    notFound: asins.filter(x => !returned[x]),
    missing: asins.filter(x => !out[x]),
  };
}

/**
 * PARENT ASIN per ASIN, up to 20 at a time, from Amazon's catalogue (relationships only). Three answers kept apart:
 * parents[asin] = the variation parent; single = known, with no parent; notFound = Amazon returned nothing for it.
 */
export async function catParents_(d: AdsDeps, brand: Brand, asinsCsv: unknown): Promise<J> {
  const asins = asinsOf(asinsCsv);
  if (!asins.length) return { ok: false, error: 'no valid ASINs in the request' };
  let r: J;
  try {
    r = await d.sp.spRetry_<J>(brand, '/catalog/2022-04-01/items?marketplaceIds=' + d.sp.marketplaceId_(brand) +
      '&identifiers=' + asins.join(',') + '&identifiersType=ASIN&pageSize=20&includedData=relationships', 'get');
  } catch (e) { return { ok: false, error: msgOf(e).slice(0, 300) }; }
  const parents: Record<string, string> = {}, seen: Record<string, number> = {};
  (r.items || []).forEach((it: J) => {
    seen[it.asin] = 1;
    (it.relationships || []).forEach((block: J) => {
      (block.relationships || []).forEach((rel: J) => {
        if (!parents[it.asin] && rel && rel.parentAsins && rel.parentAsins.length) parents[it.asin] = rel.parentAsins[0];
      });
    });
  });
  return {
    ok: true, parents: parents,
    single: asins.filter(x => seen[x] && !parents[x]),
    notFound: asins.filter(x => !seen[x]),
  };
}
