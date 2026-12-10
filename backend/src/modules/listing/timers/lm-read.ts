/* lmTick's READING (batch 12a-3, Vishesh): ListingMatch.gs lmItems_, lmCatalogStep_, lmAsinsRead_, lmCatRead_, lmItem_, lmCat_,
 * lmPathOf_, lmIsAsin_, translated line for line. Steps 2 and 3 of a full pass, per brand:
 *   2. every SKU of the SKU list from the Listings Items API (searchListingsItems, 20 SKUs a call, 250 ms apart: it allows
 *      5 a second), into scratch L — a piece per 1,200,000 characters, the reading goes on in the same tick;
 *   3. every ASIN of those listings (and of the All Listings report once it is in) from the Catalog Items API
 *      (searchCatalogItems, 20 ASINs a call, 600 ms apart: it allows 2 a second), into scratch C; a parent ASIN Amazon names
 *      is added to the list as it appears.
 * Both are READS (core/amazon/writes.ts SP_KNOWN_READS: searchListingsItems, searchCatalogItems). Amazon slowing us down
 * (429, after limgSp_'s own 3 waits) ends the tick's reading: the next tick goes on. Any other failure of a call is tried
 * again on the next ticks; after 3 tries those SKUs / ASINs are skipped and keep their last good data at the write. */
import type { Brand } from '../../../core/amazon/types.ts';
import type { PropertyStore } from '../../../core/gas/properties.ts';
import type { TimerDeps } from '../../ads/timers/deps.ts';
import { msgOf } from '../../ads/plumbing.ts';
import { attrVal_ } from '../health.ts';
import { LIMG_ATTR, limgErr_, limgSeller_, limgSp_, type J, type ListingDeps } from '../plumbing.ts';
import {
  LM_CAT_BATCH, LM_CAT_GAP_MS, LM_LABEL, LM_LIST_GAP_MS, LM_PAGE, LM_RANKS_MAX, LM_SCR_MAX, LM_SPEC_ATTRS, LM_TEXT_MAX, LM_TRIES, LM_VAR_ATTRS,
  lmErr_, lmScr_, lmScrAll_, lmScrGet_, lmScrPut_, type LmCtx,
} from './lm-core.ts';

/* ----- step 2: every SKU from the Listings Items API, 20 a call ----- */
export async function lmItems_(x: LmCtx, st: J, b: Brand, xb: J, left: () => number): Promise<void> {
  const K = await lmScrGet_(x, lmScr_(b, 'K'));
  if (!K || !K.list) {
    lmErr_(x, st, LM_LABEL[b] + ': the SKU list scratch tab is gone — reading the listings again');
    xb.kl = 0; xb.kx = 0; xb.ki = 0; xb.kf = 0; xb.i = 0; xb.nL = 0; xb.ca = 0; xb.cx = 0; xb.cf = 0; xb.ci = 0; xb.nC = 0;
    return;
  }
  let skus: string[] = K.list;
  if (!xb.kx && xb.rep.L.st === 'done') {        // the All Listings report is in: its SKUs the list did not have (new since the last pass)
    const R = await lmScrGet_(x, lmScr_(b, 'R'));
    if (!R || !R.L) { xb.rep.L = { st: 'new', t: 0 }; lmErr_(x, st, LM_LABEL[b] + ': the report scratch tab is gone — asking again'); return; }
    const inK: Record<string, number> = {};
    skus.forEach(s => { inK[s] = 1; });
    const extra = Object.keys(R.L.m || R.L).filter(s => !inK[s]).sort();
    if (extra.length) {
      skus = skus.concat(extra);
      try { await lmScrPut_(x, lmScr_(b, 'K'), { list: skus }); }
      catch (we0) { lmErr_(x, st, LM_LABEL[b] + ': could not write the SKU list — next tick: ' + msgOf(we0).slice(0, 120)); return; }
    }
    xb.kx = 1;
  }
  xb.n = skus.length;
  const ld = lmListingDeps(x.d);
  const seller = await limgSeller_(ld, b, '');
  let buf: J = {}, size = 0, i = xb.i, stop = '';
  // a full buffer goes to a scratch piece and the reading goes on in the same tick; xb.i moves only once it is written
  const flush = async (): Promise<boolean> => {
    if (Object.keys(buf).length) {
      try { await lmScrPut_(x, lmScr_(b, 'L'), { items: buf }, xb.nL); xb.nL++; }
      catch (we) { lmErr_(x, st, LM_LABEL[b] + ': could not write the cache sheet — those listings are read again: ' + msgOf(we).slice(0, 120)); return false; }
    }
    buf = {}; size = 0; xb.i = i;
    return true;
  };
  while (i < skus.length && left() > 40000) {
    const batch = skus.slice(i, i + LM_PAGE);
    let r;
    try {
      r = await limgSp_(ld, b, '/listings/2021-08-01/items/' + seller + '?marketplaceIds=' + x.d.sp.marketplaceId_(b) + '&identifiers='
        + batch.map(encodeURIComponent).join(',') + '&identifiersType=SKU&pageSize=' + LM_PAGE + '&includedData=summaries,attributes,issues', 'get');
    } catch (e) { stop = 'Listings page at ' + batch[0] + ': ' + msgOf(e).slice(0, 140) + ' — next tick'; break; }   // what was read is still written below
    if (r.code === 429) { stop = 'Amazon asked us to slow down (Listings) — next tick'; break; }
    if (r.code >= 300) {
      xb.bt = (xb.bt || 0) + 1;
      if (xb.bt < LM_TRIES) { stop = 'Listings page at ' + batch[0] + ': ' + limgErr_(r, 'Listings').error.slice(0, 140) + ' — trying again'; break; }
      lmErr_(x, st, LM_LABEL[b] + ': gave up on ' + batch.length + ' listings from ' + batch[0] + ' after ' + LM_TRIES + ' tries — their last good data is kept');
      xb.miss = (xb.miss || 0) + batch.length; xb.bt = 0; i += batch.length;
      continue;
    }
    xb.bt = 0;
    const now = x.d.now();
    // A SKU Amazon did not return keeps its last good record at write time.
    (r.body.items || []).forEach((it: J) => { const rec = lmItem_(it, now); buf[rec.sku] = rec; size += JSON.stringify(rec).length; });
    i += batch.length;
    if (size >= LM_SCR_MAX && !(await flush())) return;
    await x.d.sleep(LM_LIST_GAP_MS);
  }
  if (stop) lmErr_(x, st, LM_LABEL[b] + ': ' + stop);
  if (!(await flush())) return;
  if (xb.i >= skus.length) { xb.ki = 1; if (xb.kx) xb.kf = 1; }
}

/* ----- step 3: every ASIN from the catalog, 20 a call; parents are added as children name them ----- */
/** Starts once the SKU list is read (the report need not be in); the ASINs of the report and of its new SKUs are added
 *  when the listings are finished (kf), and only then can the catalog finish. */
export async function lmCatalogStep_(x: LmCtx, st: J, b: Brand, xb: J, left: () => number): Promise<void> {
  let A: J = xb.ca ? await lmScrGet_(x, lmScr_(b, 'A')) : null;
  if (xb.ca && (!A || !A.list)) { lmErr_(x, st, LM_LABEL[b] + ': the ASIN list is gone — reading the catalog again'); xb.ca = 0; xb.cx = 0; xb.ci = 0; xb.nC = 0; A = null; }
  if (!xb.ca || (xb.kf && !xb.cx)) {
    // every ASIN of a listing read so far (and of the All Listings report once it is in); parents are added as Amazon names them
    const cur: string[] = A ? A.list : [], had: Record<string, number> = {};
    cur.forEach(a => { had[a] = 1; });
    const R = xb.rep.L.st === 'done' ? await lmScrGet_(x, lmScr_(b, 'R')) : null;
    const more = (await lmAsinsRead_(x, b, xb, R)).filter(a => !had[a]);
    A = { list: cur.concat(more) };
    try { await lmScrPut_(x, lmScr_(b, 'A'), A); } catch { lmErr_(x, st, LM_LABEL[b] + ': could not write the ASIN list — next tick'); return; }
    if (!xb.ca) { xb.ca = 1; xb.ci = 0; }
    if (xb.kf) xb.cx = 1;
  }
  const list: string[] = A.list, have: Record<string, number> = {};
  list.forEach(a => { have[a] = 1; });
  let buf: J = {}, size = 0, i = xb.ci, stop = '', added = 0;
  const flush = async (): Promise<boolean> => {
    try {
      if (Object.keys(buf).length) { await lmScrPut_(x, lmScr_(b, 'C'), { items: buf }, xb.nC); xb.nC++; }
      if (added) await lmScrPut_(x, lmScr_(b, 'A'), { list });
    } catch (we) { lmErr_(x, st, LM_LABEL[b] + ': could not write the cache sheet — those entries are read again: ' + msgOf(we).slice(0, 120)); return false; }
    buf = {}; size = 0; added = 0; xb.ci = i; xb.cn = list.length;
    return true;
  };
  const ld = lmListingDeps(x.d);
  while (i < list.length && left() > 40000) {
    const batch = list.slice(i, i + LM_CAT_BATCH);
    let r;
    try { r = await lmCatRead_(ld, b, batch); }
    catch (e) { stop = 'Catalog batch at ' + batch[0] + ': ' + msgOf(e).slice(0, 140) + ' — next tick'; break; }
    if (r.code === 429) { stop = 'Amazon asked us to slow down (Catalog) — next tick'; break; }
    if (r.code >= 300) {
      xb.cbt = (xb.cbt || 0) + 1;
      if (xb.cbt < LM_TRIES) { stop = 'Catalog batch at ' + batch[0] + ': answered ' + r.code + ' — trying again'; break; }
      lmErr_(x, st, LM_LABEL[b] + ': gave up on ' + batch.length + ' catalog entries from ' + batch[0] + ' — their last good data is kept');
      xb.cbt = 0; i += batch.length;
      continue;
    }
    xb.cbt = 0;
    const now = x.d.now();
    (r.body.items || []).forEach((it: J) => {
      const c = lmCat_(it, now);
      buf[c.asin] = c; size += JSON.stringify(c).length;
      (c.pa || []).forEach((p: string) => { if (lmIsAsin_(p) && !have[p]) { have[p] = 1; list.push(p); added++; } });
    });
    i += batch.length;
    if (size >= LM_SCR_MAX && !(await flush())) return;
    await x.d.sleep(LM_CAT_GAP_MS);
  }
  if (stop) lmErr_(x, st, LM_LABEL[b] + ': ' + stop);
  if (!(await flush())) return;
  if (xb.ci >= list.length && xb.cx) xb.cf = 1;
}

/** Every ASIN of a listing read in this pass (scratch L) and, once it is in, of the All Listings report — sorted. */
export async function lmAsinsRead_(x: LmCtx, b: Brand, xb: J, R: J): Promise<string[]> {
  const asins: Record<string, number> = {}, L_ = await lmScrAll_(x, lmScr_(b, 'L'));
  for (let n = 0; n < xb.nL; n++) {
    const part = L_.get(n);
    Object.keys((part && part.items) || {}).forEach(s => { const a = part.items[s].asin; if (lmIsAsin_(a)) asins[a] = 1; });
  }
  const L = R && R.L ? (R.L.m || R.L) : {};
  Object.keys(L).forEach(s => { const a = L[s][0]; if (lmIsAsin_(a)) asins[a] = 1; });
  return Object.keys(asins).sort();
}

export function lmCatRead_(ld: ListingDeps, b: Brand, asins: string[]) {
  return limgSp_(ld, b, '/catalog/2022-04-01/items?marketplaceIds=' + ld.sp.marketplaceId_(b) + '&identifiers=' + asins.join(',')
    + '&identifiersType=ASIN&pageSize=' + LM_CAT_BATCH + '&includedData=summaries,images,relationships,attributes,classifications,salesRanks', 'get');
}

/** One SKU from the Listings Items API (what the seller set). */
export function lmItem_(it: J, now: number): J {
  const s = (it.summaries && it.summaries[0]) || {}, at = it.attributes || {};
  const vals = (k: string, max?: number): string[] => (at[k] || []).map((v: J) => String(v && v.value != null ? v.value : '').slice(0, max || 500)).filter(Boolean);
  const one = (k: string, f?: string): string => { const v = at[k]; return v && v[0] ? String((f ? v[0][f] : v[0].value) || '') : ''; };
  const img: J = {};
  Object.keys(LIMG_ATTR).forEach(slot => { const v = at[LIMG_ATTR[slot]!]; if (v && v[0] && v[0].media_location) img[slot] = v[0].media_location; });
  const va: J = {};
  LM_VAR_ATTRS.forEach(k => { const v = one(k); if (v) va[k] = v.slice(0, 120); });
  const rel = at.child_parent_sku_relationship && at.child_parent_sku_relationship[0];
  // filled = any value besides the marketplace / language tags (the same test as the Workspace's live ?lfix=get read)
  const filled = (k: string) => (at[k] || []).some((e: J) => e && Object.keys(e).some(f => f !== 'marketplace_id' && f !== 'language_tag' && e[f] != null && e[f] !== ''));
  return {
    sku: it.sku, asin: s.asin || '', as: (s.status || []).join(','), pt: s.productType || '',
    sp: LM_SPEC_ATTRS.filter(filled),
    t: String(s.itemName || one('item_name')).slice(0, 300),
    bl: vals('bullet_point', 500), d: vals('product_description', LM_TEXT_MAX).join('\n').slice(0, LM_TEXT_MAX),
    hl: vals('title_differentiation', 200), kw: vals('generic_keyword', 500).join(' '),
    lvl: one('parentage_level'), psku: rel ? String(rel.parent_sku || '') : '', theme: one('variation_theme', 'name'), va, img,
    itk: one('item_type_keyword').slice(0, 80),            // Amazon's word for what the product is (the Listing Optimiser's title rules)
    // e = Amazon's enforcement action names (SEARCH_SUPPRESSED, LISTING_SUPPRESSED, …), only when it names some
    iss: (it.issues || []).slice(0, 12).map((i: J) => {
      const o: J = { c: String(i.code || ''), s: String(i.severity || ''), m: String(i.message || '').slice(0, 300), a: (i.attributeNames || []).slice(0, 4) };
      const e = ((i.enforcements && i.enforcements.actions) || []).map((y: J) => String((y && y.action) || '')).filter(Boolean);
      if (e.length) o.e = e;
      return o;
    }),
    upd: s.lastUpdatedDate || '', cr: s.createdDate || '', readAt: now,
  };
}

/** One ASIN from the Catalog Items API (what shoppers see). */
export function lmCat_(it: J, now: number): J {
  const s = (it.summaries && it.summaries[0]) || {}, a = it.attributes || {};
  const img: J = {};
  ((it.images && it.images[0] && it.images[0].images) || []).forEach((im: J) => {
    if (!im || !im.variant || !im.link) return;
    const w = Number(im.width) || 0;
    if (!img[im.variant] || w > img[im.variant].w) img[im.variant] = { u: im.link, w, h: Number(im.height) || 0 };
  });
  const pa: string[] = [], kids: string[] = [];
  let theme = '', tattrs: string[] = [];
  ((it.relationships && it.relationships[0] && it.relationships[0].relationships) || []).forEach((rel: J) => {
    (rel.parentAsins || []).forEach((p: string) => { if (pa.indexOf(p) < 0) pa.push(p); });
    (rel.childAsins || []).forEach((c: string) => { if (kids.indexOf(c) < 0) kids.push(c); });
    if (rel.variationTheme) { theme = rel.variationTheme.theme || theme; tattrs = rel.variationTheme.attributes || tattrs; }
  });
  const vals: J = {};
  LM_VAR_ATTRS.concat(tattrs).forEach(k => { const v = attrVal_(a, k); if (v !== '' && v != null) vals[k] = String(v).slice(0, 120); });
  const best = (list: J[]): J => {
    let r = 0, c = '', id = '';
    (list || []).forEach(y => { const n = Number(y.rank) || 0; if (n > 0 && (!r || n < r)) { r = n; c = y.title || y.classificationId || ''; id = String(y.classificationId || ''); } });
    if (!r) return null;
    const o: J = { r, c: String(c).slice(0, 80) };
    if (id) o.id = id;                                   // the category's id (classification ranks only; a department rank has none)
    return o;
  };
  const ranks = (it.salesRanks && it.salesRanks[0]) || {};
  const path = lmPathOf_(it);
  // EVERY category rank Amazon gives (not only the best), each with its category id — Sellora's Categories tab matches them to the path by id
  const rks = (ranks.classificationRanks || []).filter((y: J) => y && Number(y.rank) > 0).slice(0, LM_RANKS_MAX).map((y: J) => (
    { id: String(y.classificationId || ''), c: String(y.title || y.classificationId || '').slice(0, 80), r: Number(y.rank) }));
  return {
    asin: it.asin, t: String(s.itemName || attrVal_(a, 'item_name') || '').slice(0, 300), brand: s.brand || s.brandName || '',
    img, pa, kids, theme, tattrs, vals,
    bc: path.names.join(' › '), bcIds: path.ids, bcId: (s.browseClassification && s.browseClassification.classificationId) || '',
    rk: { main: best(ranks.displayGroupRanks), sub: best(ranks.classificationRanks) }, rks,
    aplus: null, readAt: now,
  };
}

/** The browse path from the classification's parent chain: { names: ['Home & Kitchen', …, 'Tablecloths'], ids: the category
 *  id of each name, in the same order ('' where Amazon gives none) }. `bc` is the names joined with " › "; `bcIds` the ids. */
export function lmPathOf_(it: J): { names: string[]; ids: string[] } {
  const cls = (it.classifications && it.classifications[0] && it.classifications[0].classifications) || [];
  let c = cls[0];
  const names: string[] = [], ids: string[] = [];
  for (let g = 0; c && g < 12; g++) { if (c.displayName) { names.unshift(c.displayName); ids.unshift(String(c.classificationId || '')); } c = c.parent; }
  const bcl = it.summaries && it.summaries[0] && it.summaries[0].browseClassification;
  if (!names.length && bcl && bcl.displayName) { names.push(bcl.displayName); ids.push(String(bcl.classificationId || '')); }
  return { names, ids };
}

export const lmIsAsin_ = (a: unknown): boolean => /^[A-Z0-9]{10}$/.test(String(a || ''));

/** Vansh's listing plumbing (limgSeller_, limgSp_) for the timer. The seller id (Script Property <B>_SELLER_ID, kept by
 *  limgSeller_ when Amazon names it): a side run reads its side_ copy, else the real one, and keeps what it learns under
 *  side_ only (a side run never writes a real name). No cache documents, change log or pictures: lmTick does not use them. */
export function lmListingDeps(d: TimerDeps): ListingDeps {
  const unused = (what: string) => (): never => { throw new Error('lmTick does not use ' + what); };
  const props: PropertyStore = !d.nm.side ? d.props : {
    getProperty: async k => (await d.props.getProperty(d.nm.state(k))) ?? d.props.getProperty(k),
    setProperty: (k, v) => d.props.setProperty(d.nm.state(k), v),
    deleteProperty: k => d.props.deleteProperty(d.nm.state(k)),
  };
  return {
    config: d.config, sp: d.sp, props, cache: d.cache, catalog: d.catalog, docs: null, orders: d.orders, aiCalls: d.aiCalls,
    fetch: d.fetch, sleep: d.sleep, changes: unused('the listing change log'), files: unused('the picture storage'), log: d.log, now: d.now,
  };
}
