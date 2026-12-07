/* THE VARIATION EXPLORER — Research.gs catGet_, relOf_, resolveVariation_, childAttrs_, attrVal_, bsrOf_ and
 * exploreChildren_. Translated line for line (batch 3, 7 Dec 2026).
 *
 *   GET ?children=<ASIN or any Amazon link>   → the whole variation family: each child's title, colour, size, price, BSR
 *                                                and the seller's OWN last-30-day sales of it
 *
 * Amazon: catalogue GETs only (one item, then the family 20 at a time) and one offers GET per child, 0.7 s apart.
 * THE ORDERS: the 30-day sales come from sales30ByAsin_ (listing/sales30.ts), which reads both brands' orders through
 * bookOpen_ (core/data/books.ts), as Research.gs does. It does NOT read the catalog table: the family comes from Amazon.
 * Always Ridhi's (SP) keys: Code.gs does not call setBrand_ here (plumbing.ts BRAND). */
import { num_ } from './prices.ts';
import { asinFromUrl_, fetchOffers_ } from './lookups.ts';
import { marketplaceId_, spRetry_, type J, type ResearchDeps } from './plumbing.ts';
import { sales30ByAsin_ } from '../listing/sales30.ts';

/** Generic Catalog Items get for one ASIN with the given includedData. Returns {} on failure. */
export async function catGet_(d: ResearchDeps, asin: string, included: string): Promise<J> {
  try {
    return await spRetry_<J>(d, '/catalog/2022-04-01/items/' + asin + '?marketplaceIds=' + marketplaceId_(d) +
      '&includedData=' + included, 'get');
  } catch (e) { d.log.info({ error: String((e as Error)?.message ?? e).slice(0, 300) }, 'catGet ' + asin); return {}; }
}

/** The variation relationship array for this marketplace, flattened. */
export function relOf_(item: J): J[] {
  const rels: J[] = (item.relationships || []).filter(() => true);
  const out: J[] = [];
  rels.forEach(block => { (block.relationships || []).forEach((r: J) => { out.push(r); }); });
  return out;
}

/**
 * From any ASIN in a variation family, resolve → { parent, theme, children:[asin,…], title }. The pasted link is usually a
 * CHILD, so: read its relationships; if it lists children it IS the parent; if it lists a parent, fetch that parent's
 * children; if neither, it's a standalone listing.
 */
export async function resolveVariation_(d: ResearchDeps, asin: string): Promise<{ parent: string; theme: string; children: string[]; title: string }> {
  const item = await catGet_(d, asin, 'relationships,summaries');
  const rels = relOf_(item);
  let kids: string[] = [], parent = asin, theme = '';
  rels.forEach(r => {
    if (r.childAsins && r.childAsins.length) { kids = r.childAsins.slice(); if (r.variationTheme) theme = r.variationTheme.theme || ''; }
    if (r.parentAsins && r.parentAsins.length) parent = r.parentAsins[0];
  });
  if (!kids.length && parent !== asin) {
    const pit = await catGet_(d, parent, 'relationships');
    relOf_(pit).forEach(r => {
      if (r.childAsins && r.childAsins.length) { kids = r.childAsins.slice(); if (r.variationTheme) theme = r.variationTheme.theme || ''; }
    });
  }
  if (!kids.length) kids = [asin];                        // standalone listing → just itself
  const title = (item.summaries && item.summaries[0] && item.summaries[0].itemName) || '';
  return { parent: parent, theme: theme, children: kids, title: title };
}

/** Colour / size / BSR / title for a batch of child ASINs (up to 20 per Catalog call). */
export async function childAttrs_(d: ResearchDeps, asins: string[]): Promise<Record<string, { title: string; color: string; size: string; bsr: number }>> {
  const out: Record<string, { title: string; color: string; size: string; bsr: number }> = {};
  for (let i = 0; i < asins.length; i += 20) {
    const batch = asins.slice(i, i + 20);
    let r: J;
    try {
      r = await spRetry_<J>(d, '/catalog/2022-04-01/items?marketplaceIds=' + marketplaceId_(d) +
        '&identifiers=' + batch.join(',') + '&identifiersType=ASIN&pageSize=20' +
        '&includedData=summaries,attributes,salesRanks', 'get');
    } catch (e) { d.log.info({ error: String((e as Error)?.message ?? e).slice(0, 300) }, 'childAttrs'); r = {}; }
    (r.items || []).forEach((it: J) => {
      const s: J = (it.summaries && it.summaries[0]) || {}, a: J = it.attributes || {};
      out[it.asin] = {
        title: s.itemName || '',
        color: s.color || attrVal_(a, 'color') || '',
        size: s.size || attrVal_(a, 'size') || attrVal_(a, 'size_name') || '',
        bsr: bsrOf_(it),
      };
    });
    if (i + 20 < asins.length) await d.sleep(600);
  }
  return out;
}

export function attrVal_(a: J, key: string): J {
  const v = a[key];
  if (Array.isArray(v) && v.length) return v[0].value != null ? v[0].value : v[0];
  return '';
}

/** Best (lowest) sales rank across the item's display-group / classification ranks. 0 if none. */
export function bsrOf_(it: J): number {
  let best = 0;
  ((it.salesRanks && it.salesRanks[0]) ? (it.salesRanks[0].displayGroupRanks || []).concat(it.salesRanks[0].classificationRanks || []) : [])
    .forEach((r: J) => { const n = num_(r.rank); if (n > 0 && (best === 0 || n < best)) best = n; });
  return best;
}

/** ?children=: the variation family of any ASIN, capped at 60 children. */
export async function exploreChildren_(d: ResearchDeps, input: unknown): Promise<J> {
  const asin = asinFromUrl_(input);
  if (!asin) return { ok: false, error: 'No ASIN found in "' + input + '".' };
  const v = await resolveVariation_(d, asin);
  const kids = v.children.slice(0, 60);                        // safety cap
  const attrs = await childAttrs_(d, kids);

  const wantSet: Record<string, number> = {}; kids.forEach(a => { wantSet[a] = 1; });
  const sales = await sales30ByAsin_(d, wantSet);              // one Orders scan for the whole family

  const rows: J[] = [];
  for (const a of kids) {                                      // one by one, as Apps Script (the offers pace)
    const at: J = attrs[a] || {}, s = sales[a] || null;
    let price = 0;
    try { const off = await fetchOffers_(d, a); price = off.buyBox || off.lowest; } catch { /* the price stays 0 */ }
    await d.sleep(700);                                        // Offers ~0.5-1 req/sec
    rows.push({
      asin: a, title: at.title || '', color: at.color || '', size: at.size || '',
      price: price, bsr: at.bsr || 0,
      qty30: s ? s.qty : null, amt30: s ? s.amt : null,        // null = not in the seller's own sales
    });
  }

  return {
    ok: true, parent: v.parent, theme: v.theme, title: v.title,
    count: rows.length, truncated: v.children.length > kids.length, children: rows,
  };
}
