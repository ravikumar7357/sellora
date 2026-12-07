/* PRODUCT RESEARCH (keyword → market) — Research.gs researchProducts_ and its helpers: round2_, attrFirst_, PR_OUTER_KEYS,
 * PR_INNER_KEYS, PR_FILL_RE, materialsOf_, sameMat_, fabricSeg_, matchTerm_, editDist_, matchesMaterials_, packOf_,
 * parentChildCounts_, catWeight_, salesFromBsr_. Translated line for line (batch 3, 7 Dec 2026).
 *
 *   GET ?research=<keywords>&count=&fo=&fi=   → up to `count` (1–100, default 20) catalogue hits: brand, size, pack,
 *                                               outer / inner material, weight, price, BSR, family size, est. sales
 *
 * Amazon: the catalogue keyword search (GET, up to 6 pages, 0.6 s apart), the catalogue items GET for parents' family
 * sizes, and the prices (pricesForAsins_, ported in 7a: the batch offers POST, a read). Always Ridhi's (SP) keys: Code.gs
 * does not call setBrand_ here (plumbing.ts BRAND). The sales figure is a rough guess from the BSR, NOT a measurement. */
import { num_, pricesForAsins_ } from './prices.ts';
import { attrVal_, bsrOf_, relOf_ } from './children.ts';
import { BRAND, marketplaceId_, spRetry_, type J, type ResearchDeps } from './plumbing.ts';

export async function researchProducts_(d: ResearchDeps, query: unknown, countRaw: unknown, foRaw: unknown, fiRaw: unknown): Promise<J> {
  const q = String(query || '').trim();
  if (!q) return { ok: false, error: 'Enter a product name / keywords to search.' };
  const want = Math.min(Math.max(parseInt(countRaw as string, 10) || 20, 1), 100);   // hard safety cap 100
  const fo = String(foRaw || '').trim(), fi = String(fiRaw || '').trim();   // outer / inner material filters
  const dbg = { want: want, pages: 0, scanned: 0, raw: 0, priced: 0, filtered: !!(fo || fi), pageErr: '', priceErr: '' };

  // A catalog page holds ≤20 hits; walk pages via nextToken until we have `want` MATCHING hits (or Amazon runs out).
  // When a material filter is set, only hits that actually match it are kept.
  let items: J[] = [], token = '';
  for (let page = 0; items.length < want && page < 6; page++) {
    const path = '/catalog/2022-04-01/items?marketplaceIds=' + marketplaceId_(d) +
      '&keywords=' + encodeURIComponent(q) + '&pageSize=20' +
      '&includedData=summaries,attributes,salesRanks,dimensions,relationships' +
      (token ? '&pageToken=' + encodeURIComponent(token) : '');
    let r: J;
    try { r = await spRetry_<J>(d, path, 'get'); dbg.pages++; }
    catch (e) {
      dbg.pageErr = String((e as Error)?.message || e).slice(0, 160);
      if (!items.length) return { ok: false, error: 'Amazon catalog search failed: ' + ((e as Error)?.message || e) };
      break;                                              // keep the pages we already got
    }
    (r.items || []).forEach((it: J) => {
      dbg.scanned++;
      if (matchesMaterials_(it, fo, fi)) items.push(it);
    });
    token = (r.pagination && r.pagination.nextToken) || '';
    if (!token || items.length >= want) break;
    await d.sleep(600);
  }
  dbg.raw = items.length;
  items = items.slice(0, want);

  // "How many listings in that family" = variation child-count. Each hit's own relationships tell us if it's a parent
  // (has childAsins) or a child (has parentAsins); for children we batch-look-up the parent's child-count once.
  const selfKids: Record<string, number> = {}, parentOf: Record<string, string> = {};
  items.forEach(it => {
    let kids = 0, par = '';
    relOf_(it).forEach(r => {
      if (r.childAsins && r.childAsins.length) kids = r.childAsins.length;
      if (r.parentAsins && r.parentAsins.length) par = r.parentAsins[0];
    });
    if (kids) selfKids[it.asin] = kids;
    if (par) parentOf[it.asin] = par;
  });
  const needParents: Record<string, number> = {};
  Object.keys(parentOf).forEach(a => { const p = parentOf[a]!; if (p && !selfKids[p]) needParents[p] = 1; });
  const parentKids = await parentChildCounts_(d, Object.keys(needParents));
  function varCountFor(asin: string): number {
    if (selfKids[asin]) return selfKids[asin]!;
    const p = parentOf[asin];
    if (p) { if (selfKids[p]) return selfKids[p]!; if (parentKids[p]! > 0) return parentKids[p]!; }
    return 1;                                             // standalone listing = just itself
  }

  const rows = items.map(it => {
    const s: J = (it.summaries && it.summaries[0]) || {}, a: J = it.attributes || {};
    const bsr = bsrOf_(it), mat = materialsOf_(a);
    return {
      asin: it.asin || '',
      title: s.itemName || '',
      brand: s.brandName || s.brand || attrFirst_(a, ['brand']) || '',
      size: s.size || attrFirst_(a, ['size', 'size_name']) || '',
      pack: packOf_(a, s.itemName),                       // units per pack (Set of N / Pack of N)
      outer: mat.outer,
      inner: mat.inner,
      weight: round2_(catWeight_(it)),
      price: 0,                                           // filled from batch pricing below
      bsr: bsr,
      variations: varCountFor(it.asin),                   // # of ASINs in that variation family
      saleQtyEst: bsr > 0 ? salesFromBsr_(bsr) : null,    // null = no rank ⇒ can't even guess
    };
  });

  // Selling price — the catalog search carries none, so batch the Pricing API (≤20 ASINs/call). Dedupe + validate first:
  // a malformed or duplicate ASIN makes the whole pricing batch 400.
  const seen: Record<string, number> = {}, asins: string[] = [];
  rows.forEach(x => {
    const a = x.asin;
    if (a && /^[A-Z0-9]{10}$/.test(a) && !seen[a]) { seen[a] = 1; asins.push(a); }
  });
  const priceMap = await pricesForAsins_(d.sp, BRAND, asins, d.sleep, d.log, dbg);
  rows.forEach(x => { x.price = round2_(priceMap[x.asin] || 0); });
  dbg.priced = rows.filter(x => x.price > 0).length;

  return { ok: true, query: q, count: rows.length, rows: rows, dbg: dbg };
}

export function round2_(n: unknown): number { return Math.round(num_(n) * 100) / 100; }

/** First non-empty attribute value across candidate keys (attributes vary wildly by product type). */
export function attrFirst_(a: J, keys: string[]): string {
  for (let i = 0; i < keys.length; i++) { const v = attrVal_(a, keys[i]!); if (v) return String(v); }
  return '';
}
// OUTER = the COVER/shell only. Deliberately NO generic `material`/`fabric_type` here — on an insert those usually describe
// the FILL. Better blank than wrong.
export const PR_OUTER_KEYS = ['outer_material', 'cover_material', 'outer_material_type', 'shell_material', 'outer_shell_material'];
export const PR_INNER_KEYS = ['inner_material', 'fill_material', 'filling_material', 'fill_material_type', 'pillow_filling', 'stuffing'];

// Fill/stuffing words — a generic "material" string containing one of these describes the FILL, so it must never be shown
// as the cover/outer.
export const PR_FILL_RE = /down|feather|fiber ?fill|fiberfill|polyester fiber|microfiber|hollow ?fiber|memory foam|\bfoam\b|alternative|stuffing/i;

/**
 * Resolve {outer, inner} for a listing. Cover-specific attrs first; then parse a combined `fabric_type` ("Cover : 100%
 * Cotton, Filling: …"); then a GENERIC material as a last resort for the cover — but only when it isn't just the fill
 * repeated and doesn't itself read as a fill word.
 */
export function materialsOf_(a: J): { outer: string; inner: string } {
  let outer = attrFirst_(a, PR_OUTER_KEYS), inner = attrFirst_(a, PR_INNER_KEYS);
  const ft = attrFirst_(a, ['fabric_type', 'material_composition']);
  if (!outer) outer = fabricSeg_(ft, 'outer');
  if (!inner) inner = fabricSeg_(ft, 'inner');
  if (!outer) {
    const gen = attrFirst_(a, ['material', 'fabric_type', 'material_type', 'material_composition']);
    if (gen) {
      if (inner && sameMat_(gen, inner)) { /* the fill repeated → not the cover, leave blank */ }
      else if (PR_FILL_RE.test(gen)) { if (!inner) inner = gen; }   // a fill word → belongs to inner
      else outer = gen;                                             // a real cover/shell fabric
    }
  }
  return { outer: outer, inner: inner };
}
/** Two material strings equal ignoring case/punctuation/spacing. */
export function sameMat_(x: unknown, y: unknown): boolean {
  const n = (s: unknown) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
  return n(x) === n(y);
}

/** Pull the cover ("outer") or fill ("inner") half out of a "Cover: X, Filling: Y" fabric string. */
export function fabricSeg_(s: unknown, which: 'outer' | 'inner'): string {
  const t = String(s || ''); if (!t) return '';
  const m = t.match(/^([\s\S]*?)(?:filling|fill)\s*:?\s*([\s\S]*)$/i);
  if (!m) return '';                                     // no cover/fill split → don't guess
  if (which === 'inner') return m[2]!.replace(/[,;|]\s*$/, '').trim();
  return m[1]!.replace(/cover\s*:?/i, '').replace(/[,;|]\s*$/, '').trim();  // outer = the part before "filling"
}

/**
 * Every word of `term` present in `haystack` — as an exact substring OR within a small edit distance of some haystack word
 * (so "polyster" still matches "polyester"). Empty term ⇒ no constraint.
 */
export function matchTerm_(term: unknown, haystack: unknown): boolean {
  const t = String(term || '').toLowerCase().trim();
  if (!t) return true;
  const hs = String(haystack || '').toLowerCase();
  const words = hs.split(/[^a-z0-9]+/).filter(Boolean);
  return t.split(/\s+/).every(w => {
    if (!w) return true;
    if (hs.indexOf(w) >= 0) return true;                          // exact substring
    const tol = w.length >= 8 ? 2 : (w.length >= 5 ? 1 : 0);      // typo tolerance scales with length
    if (!tol) return false;
    return words.some(hw => editDist_(w, hw) <= tol);
  });
}

/** Levenshtein edit distance (bounded use — short material words only). */
export function editDist_(a: string, b: string): number {
  const m = a.length, n = b.length;
  if (Math.abs(m - n) > 3) return 99;                             // early out — can't be within tol
  const prev: number[] = [], cur: number[] = [];
  let i, j;
  for (j = 0; j <= n; j++) prev[j] = j;
  for (i = 1; i <= m; i++) {
    cur[0] = i;
    for (j = 1; j <= n; j++) {
      const cost = a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1;
      cur[j] = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + cost);
    }
    for (j = 0; j <= n; j++) prev[j] = cur[j]!;
  }
  return prev[n]!;
}

/**
 * Does a catalog hit match the outer/inner material filters? Each term is matched against the COMBINED haystack (outer +
 * inner + title). Both terms must still appear (fuzzily).
 */
export function matchesMaterials_(it: J, fo: string, fi: string): boolean {
  if (!fo && !fi) return true;
  const s: J = (it.summaries && it.summaries[0]) || {}, a: J = it.attributes || {};
  const mat = materialsOf_(a);
  const hay = mat.outer + ' ' + mat.inner + ' ' + (s.itemName || '');
  return matchTerm_(fo, hay) && matchTerm_(fi, hay);
}

/** Units per pack: from pack attributes, else parsed from the title ("Set of 2", "Pack of 10"). 1 default. */
export function packOf_(a: J, title: unknown): number {
  const keys = ['number_of_items', 'item_package_quantity', 'unit_count'];
  for (let i = 0; i < keys.length; i++) { const n = parseInt(attrVal_(a, keys[i]!), 10); if (n > 0) return n; }
  const t = String(title || '');
  const m = t.match(/set of (\d+)/i) || t.match(/pack of (\d+)/i) ||
          t.match(/(\d+)\s*[- ]?(?:count|pack|pcs|pieces|pc)\b/i);
  const k = m ? parseInt(m[1]!, 10) : 0;
  return k > 0 ? k : 1;
}

/** Batch-fetch relationships for parent ASINs → {parentAsin: childCount}. */
export async function parentChildCounts_(d: ResearchDeps, asins: string[]): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  for (let i = 0; i < asins.length; i += 20) {
    const batch = asins.slice(i, i + 20);
    let r: J;
    try {
      r = await spRetry_<J>(d, '/catalog/2022-04-01/items?marketplaceIds=' + marketplaceId_(d) +
        '&identifiers=' + batch.join(',') + '&identifiersType=ASIN&pageSize=20&includedData=relationships', 'get');
    } catch (e) { d.log.info({ error: String((e as Error)?.message ?? e).slice(0, 300) }, 'parentKids'); r = {}; }
    (r.items || []).forEach((it: J) => {
      let kids = 0;
      relOf_(it).forEach(rr => { if (rr.childAsins && rr.childAsins.length) kids = rr.childAsins.length; });
      out[it.asin] = kids;
    });
    if (i + 20 < asins.length) await d.sleep(600);
  }
  return out;
}

/** Package weight (lb) preferred, else item weight, from a catalog item's dimensions block. 0 if none. */
export function catWeight_(it: J): number {
  const dm: J = (it.dimensions && it.dimensions[0]) || {};
  const w: J = (dm.package && dm.package.weight) || (dm.item && dm.item.weight) || null;
  return w && w.value ? num_(w.value) : 0;
}

/**
 * ROUGH monthly sale-qty ASSUMED from a BSR (US Home-&-Kitchen-ish curve). A heuristic tier ladder, NOT a measurement —
 * the page labels it "est.".
 */
export function salesFromBsr_(rank: number): number {
  const tiers = [
    [50, 2000], [200, 1000], [500, 600], [1000, 350], [2000, 200], [5000, 100],
    [10000, 50], [20000, 25], [50000, 12], [100000, 5],
  ];
  for (let i = 0; i < tiers.length; i++) if (rank <= tiers[i]![0]!) return tiers[i]![1]!;
  return 2;   // deep in the long tail
}
