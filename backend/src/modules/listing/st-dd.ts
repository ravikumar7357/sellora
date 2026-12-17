/* SEARCH TERMS FROM DATADIVE — the routes, finding a product's niche, the ASIN index and DataDive's quota. NEW (17 Dec 2026),
 * not a port: nothing in Apps Script does this, so there is NO parity (docs/ownership.md: NEW); the routes are reached with
 * ?route=…. PR 1 of 2 is the backend and `sellora keywords` (st-dd-hand.ts); the screens come in PR 2. With
 * SEARCH_TERMS_SOURCE=legacy (the default) every screen stays as today and these routes make no DataDive call.
 *
 *   GET  ?route=st:status                → { ok, source, kwMax, kept, quota, quotaError?, index }
 *   GET  ?route=st:index[&refresh=1]     → one step of reading our niches (25 a step): { ok, done, read, of, builtAt, niches, … }
 *   POST ?route=st:terms  { brand, sku | asin, parent?, asins? (competitors), niche?, productType?, title?, bullets?, now?, ours?,
 *                           avoid?, keep?, kwMax?, refresh? }
 *        → { ok, source: 'datadive', niche, kw, bytes, kwMax, kept, used, left, held, warnings, quota }
 *          no niche → { ok: true, niche: null, fallback: 'legacy', note, how, tried };  DataDive down → { ok: false, fallback: 'legacy', error }
 *   POST ?route=st:check  { brand, items: [{ sku, asin?, parent?, title?, bullets?, kw? }] (≤ 50), top?, missing?, waste?, kwMax? }
 *        → { ok, source, results: [{ sku, asin, niche, fail, why, missing, wasted, bytes, suggest }] }   (Listing Health)
 *   POST ?route=st:pick   { brand, asin, niche ('' = forget), label? }  → { ok, pick, kept }   (writes only sellora.dd_cache)
 *
 * DATADIVE, READ ONLY: every call goes through ddRead_ → ddProxy_ (research/datadive.ts), which sends GET /v1/… and nothing
 * else — Sellora cannot start a dive, re-dive a niche or add keywords (POST /v1/niches/<id>/keywords re-dives a stale niche).
 * DataDive's API spec names no Dive-token cost for a GET. Reads: /v1/niches (the list; ?searchAsin=), /v1/niches/<id>/competitors
 * (the index), ddNiche_'s four reads, /v1/quota. The answer shapes come from DataDive's spec and the Keywords page: check them
 * with `sellora keywords <SKU> --raw` before SEARCH_TERMS_SOURCE=datadive.
 *
 * FINDING THE NICHE — the first step that answers wins; several niches → the one researched most recently (the others listed):
 *   given       the niche the request names (Create Listing: the one picked from the list)
 *   pick        the niche a person picked for this product (st:pick; per brand + parent ASIN, else ASIN)
 *   asin, parent, sibling, competitor   the ASIN INDEX: every niche of our DataDive account and the ASINs in it (7 days)
 *   search      DataDive's own ?searchAsin= (one product at a time only: a niche dived since the index was read)
 *   type        our niche rule (17 Dec): ONE NICHE PER PRODUCT TYPE, WITH ONE OF OUR ASINS IN IT — the niche that holds one of our
 *               ASINs of the same Amazon product type
 * No niche → the screen keeps today's search terms: ST_NO_NICHE + the niche rule (stNicheRule_). */
import type { Brand } from '../../core/amazon/types.ts';
import type { Query } from '../../core/router/route-key.ts';
import type { Writer } from '../../core/auth/writer-of.ts';
import type { DdCacheStore } from '../../core/db/dd-cache.ts';
import type { DdOurs } from './create-dd-score.ts';
import { aiListing_ } from './ai.ts';
import { DD_KEEP_MS, ID_RE, ddNiche_, ddRead_, ddStore_, unwrap_, type DdNiche } from './create-dd.ts';
import { lmGet_, setBrand_, type J, type ListingDeps } from './plumbing.ts';
import { ST_KW_MAX, stCheck_, stCheckParams_, stClaimsIn_, stOurs_, stTerms_, type StOpts } from './st-dd-terms.ts';

export const ST_QUOTA_S = 600;                       // DataDive's quota is kept 10 minutes
export const ST_STEP = 25;                           // niches whose competitors one st:index step reads
export const ST_PAGES = 20;                          // at most 20 pages of 50 niches (1,000)
export const ST_FIND_NONE_MS = 24 * 3600 * 1000;     // "no niche holds this ASIN" is asked again after a day (a niche found: 7 days)
export const ST_BUILD_MS = 3600 * 1000;              // an index build not finished within an hour starts again
export const ST_CHECK_MAX = 50;                      // listings per st:check
const ASIN_RE = /^[A-Z0-9]{10}$/;

export const ST_NO_NICHE = 'No DataDive niche for this product.';
export const ST_LEGACY_NOTE = 'Search terms come from today\'s rules (SEARCH_TERMS_SOURCE is legacy): DataDive is not asked.';
/** Our DataDive niche rule (Vansh, 17 Dec 2026), with how many Dive tokens are left when DataDive said. */
export function stNicheRule_(left: number | null | undefined): string {
  return 'Make a Niche Dive in DataDive: 15 competitors for big sellers (tablecloths, cushion covers), 10 for others; always include one of '
    + 'our own ASINs; one niche per product type; it uses Dive tokens (' + (left == null ? 'DataDive did not say how many are left' : left.toLocaleString('en-US') + ' left') + ').';
}

export const stSource_ = (d: Pick<ListingDeps, 'config'>): 'datadive' | 'legacy' => (d.config.SEARCH_TERMS_SOURCE === 'datadive' ? 'datadive' : 'legacy');
const msgOf = (e: unknown) => String((e as Error)?.message || e);
const day_ = (ms: number | null | undefined) => (ms ? new Date(ms).toISOString().slice(0, 10) : '');
const asinOf_ = (v: unknown) => { const a = String(v == null ? '' : v).trim().toUpperCase(); return ASIN_RE.test(a) ? a : ''; };
const cut_ = (v: unknown, n: number) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);
const list_ = (v: unknown, n: number, each: number) => (Array.isArray(v) ? v : []).slice(0, n).map(x => cut_(x, each)).filter(Boolean);
const newest_ = <T extends { researched: string }>(a: T, b: T) => String(b.researched).localeCompare(String(a.researched));

/* ============================== DataDive's quota ============================== */

export interface StQuota { used: number | null; capacity: number | null; left: number | null; refresh: string }
export type StQuotaGot = { ok: true; quota: StQuota; raw: J } | { ok: false; error: string; raw?: J };

/** GET /v1/quota (DataDive's spec: { nextRefreshDate, features: { DIVED_ASINS: { used, capacity } … } } — not yet checked against
 *  a real answer). Kept 10 minutes. A shape Sellora does not know is said, never guessed. */
export async function stQuota_(d: ListingDeps): Promise<StQuotaGot> {
  const ck = 'st1_quota';
  const hit = d.cache.get(ck);
  if (hit) { try { return JSON.parse(hit) as StQuotaGot; } catch { /* read again */ } }
  const r = await ddRead_(d, '/v1/quota');
  if (!r.ok) return { ok: false, error: r.error };
  const top = r.data || {};
  const b = top.data && typeof top.data === 'object' && !Array.isArray(top.data) ? top.data : top;
  const f = b.features || {}, dv = f.DIVED_ASINS || f.divedAsins || f.dived_asins;
  if (!dv || typeof dv !== 'object') return { ok: false, error: 'DataDive answered the quota in a shape Sellora does not know (no features.DIVED_ASINS)', raw: top };
  const n = (v: unknown) => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
  const used = n(dv.used), capacity = n(dv.capacity);
  const out: StQuotaGot = { ok: true, quota: { used, capacity, left: used != null && capacity != null ? Math.max(0, capacity - used) : null, refresh: String(b.nextRefreshDate || '') }, raw: top };
  try { d.cache.put(ck, JSON.stringify(out), ST_QUOTA_S); } catch { /* too big to keep */ }
  return out;
}
const quotaOut_ = (q: StQuotaGot) => (q.ok ? { quota: q.quota } : { quota: null, quotaError: q.error });

/* ============================== the ASIN index ============================== */

export interface StNicheMeta { id: string; label: string; hero: string; researched: string; marketplace: string }
export interface StOurAsin { asin: string; b: Brand; pt: string; sku: string }
export interface StIndexNiche extends StNicheMeta { n: number; ours: StOurAsin[]; asins?: string[]; err?: string }
export interface StIndex { v: 1; startedAt: number; builtAt: number | null; next: number; niches: StIndexNiche[]; byAsin: Record<string, string[]>; byType: Record<string, string[]> }

const metaOf_ = (n: J): StNicheMeta => ({ id: String((n && (n.nicheId || n.id)) || ''), label: cut_(n && (n.nicheLabel || n.heroKeyword || n.nicheId), 120),
  hero: cut_(n && n.heroKeyword, 120), researched: String((n && n.latestResearchDate) || ''), marketplace: String((n && n.marketplace) || '') });
const listOf_ = (b: J): J[] => (Array.isArray(b && b.data) ? b.data : Array.isArray(b && b.items) ? b.items : Array.isArray(b) ? b : []);

async function getIdx_(store: DdCacheStore, name: 'all' | 'build'): Promise<StIndex | null> {
  try { const k = await store.get('index', name); const x = k && k.data as StIndex; return x && x.v === 1 && Array.isArray(x.niches) ? x : null; } catch { return null; }
}
/** The index in use (or null when it was never read). */
export const stIndexOf_ = (d: Pick<ListingDeps, 'ddCache'>) => getIdx_(ddStore_(d), 'all');

export function stIndexSum_(x: StIndex, now: number) {
  return { builtAt: x.builtAt ? new Date(x.builtAt).toISOString() : null, old: !x.builtAt || now - x.builtAt >= DD_KEEP_MS, niches: x.niches.length,
    asins: Object.keys(x.byAsin).length, types: Object.keys(x.byType).sort(), withOurs: x.niches.filter(n => n.ours.length).length,
    failed: x.niches.filter(n => n.err).map(n => ({ id: n.id, error: n.err })) };
}

/** Our ASINs, both brands: ListingMatch's listings (with their Amazon product type) first, then the ERP catalog copy. */
async function ourAsins_(d: ListingDeps): Promise<Map<string, StOurAsin>> {
  const out = new Map<string, StOurAsin>();
  const meta = await lmGet_(d, 'lmMeta');
  for (const b of ['SP', 'CPC'] as Brand[]) {
    for (const tab of (((meta && meta.parts && meta.parts.listings) || {})[b] || []) as string[]) {
      const part = await lmGet_(d, tab), items = (part && part.items) || {};
      for (const k of Object.keys(items)) {
        const r = items[k], a = asinOf_(r && r.asin);
        if (a && !out.has(a)) out.set(a, { asin: a, b, pt: String((r && r.pt) || '').toUpperCase(), sku: String((r && r.sku) || k) });
      }
    }
    if (d.catalog) {
      try { for (const row of await d.catalog.skuAsins(b, 100000)) { const a = asinOf_(row.asin); if (a && !out.has(a)) out.set(a, { asin: a, b, pt: '', sku: row.sku }); } } catch { /* ListingMatch's only */ }
    }
  }
  return out;
}

async function finish_(d: ListingDeps, x: StIndex, now: number): Promise<StIndex> {
  const ours = await ourAsins_(d);
  const niches = [...x.niches].sort(newest_);
  const byAsin: Record<string, string[]> = {}, byType: Record<string, string[]> = {};
  for (const n of niches) {
    n.ours = (n.asins || []).map(a => ours.get(a)).filter((o): o is StOurAsin => !!o);
    for (const a of n.asins || []) { const l = (byAsin[a] = byAsin[a] || []); if (!l.includes(n.id)) l.push(n.id); }
    for (const o of n.ours) if (o.pt) { const l = (byType[o.pt] = byType[o.pt] || []); if (!l.includes(n.id)) l.push(n.id); }
    delete n.asins;
  }
  return { v: 1, startedAt: x.startedAt, builtAt: now, next: niches.length, niches, byAsin, byType };
}

/** ONE STEP of reading our niches into the ASIN index. The first step lists our niches (≤ 20 pages of 50); each next step reads 25
 *  niches' competitors (5 at a time); the last one adds our own ASINs (both brands) and their product types. The index in use
 *  stays until a new one is finished. o.refresh starts a new one even when the index in use is not 7 days old. */
export async function stIndexStep_(d: ListingDeps, o: { refresh?: boolean } = {}): Promise<J> {
  const store = ddStore_(d), now = d.now();
  const all = await getIdx_(store, 'all'), build = await getIdx_(store, 'build');
  let live = build && now - build.startedAt < ST_BUILD_MS ? build : null;
  if (!live) {
    if (all && all.builtAt && now - all.builtAt < DD_KEEP_MS && !o.refresh) return { ok: true, done: true, read: all.niches.length, of: all.niches.length, ...stIndexSum_(all, now) };
    const niches: StIndexNiche[] = [];
    for (let page = 1; page <= ST_PAGES; page++) {
      const r = await ddRead_(d, '/v1/niches?pageSize=50&currentPage=' + page);
      if (!r.ok) return { ok: false, error: r.error };
      const list = listOf_(r.data);
      list.forEach(n => { const m = metaOf_(n); if (m.id && ID_RE.test(m.id) && !niches.some(x => x.id === m.id)) niches.push({ ...m, n: 0, ours: [] }); });
      if (!(r.data && r.data.hasNext) || !list.length) break;
    }
    live = { v: 1, startedAt: now, builtAt: null, next: 0, niches, byAsin: {}, byType: {} };
    if (niches.length) { await store.put('index', 'build', live, { at: now }); return { ok: true, done: false, read: 0, of: niches.length }; }
  }
  const chunk = live.niches.slice(live.next, live.next + ST_STEP);
  for (let i = 0; i < chunk.length; i += 5) {
    await Promise.all(chunk.slice(i, i + 5).map(async n => {
      const r = await ddRead_(d, '/v1/niches/' + encodeURIComponent(n.id) + '/competitors');
      if (!r.ok) { n.err = r.error.slice(0, 160); n.asins = []; return; }
      const cb = unwrap_(r.data) || {};
      const cs: J[] = Array.isArray(cb.competitors) ? cb.competitors : Array.isArray(cb) ? cb : [];
      n.asins = [...new Set(cs.map(c => asinOf_(c && c.asin)).filter(Boolean))];
      n.n = n.asins.length;
      delete n.err;
    }));
  }
  live.next += chunk.length;
  if (live.next < live.niches.length) { await store.put('index', 'build', live, { at: live.startedAt }); return { ok: true, done: false, read: live.next, of: live.niches.length }; }
  const done = await finish_(d, live, now);
  await store.put('index', 'all', done, { at: now });
  try { await store.drop('index', 'build'); } catch { /* an old build is started again after an hour anyway */ }
  return { ok: true, done: true, read: done.niches.length, of: done.niches.length, ...stIndexSum_(done, now) };
}

/** The whole index, step after step (the by-hand command; a route answers one step at a time). */
export async function stIndexAll_(d: ListingDeps, o: { refresh?: boolean; step?: (r: J) => void } = {}): Promise<J> {
  let r = await stIndexStep_(d, { refresh: o.refresh });
  for (let n = 0; r.ok && !r.done && n < 100; n++) { if (o.step) o.step(r); r = await stIndexStep_(d); }
  return r;
}

/* ============================== finding the niche ============================== */

export type StVia = 'given' | 'pick' | 'asin' | 'parent' | 'sibling' | 'competitor' | 'search' | 'type';
export interface StFound extends StNicheMeta { via: StVia; by: string; others: StNicheMeta[] }
export interface StLook {
  brand: Brand; niche?: string; asin?: string; parent?: string; siblings?: string[]; competitors?: string[]; productType?: string;
  /** may ask DataDive's ?searchAsin= (one product at a time; never in Listing Health's bulk check) */
  search: boolean; refresh?: boolean;
}
export interface StFind { found: StFound | null; tried: string[]; indexAt: string | null; error?: string }

const pickKey_ = (b: Brand, asin: string) => b + '|' + asin;

/** DataDive's ?searchAsin= for one ASIN, kept 7 days (1 day when no niche holds it). */
async function searchAsin_(d: ListingDeps, store: DdCacheStore, asin: string, refresh: boolean): Promise<{ ok: true; niches: StNicheMeta[] } | { ok: false; error: string }> {
  let kept: { data: unknown; readAt: number } | null = null;
  try { kept = await store.get('find', asin); } catch { kept = null; }
  const ks = kept && Array.isArray((kept.data as J)?.niches) ? (kept.data as { niches: StNicheMeta[] }).niches : null;
  if (ks && !refresh && d.now() - kept!.readAt < (ks.length ? DD_KEEP_MS : ST_FIND_NONE_MS)) return { ok: true, niches: ks };
  const r = await ddRead_(d, '/v1/niches?pageSize=50&currentPage=1&searchAsin=' + asin);
  if (!r.ok) return ks ? { ok: true, niches: ks } : { ok: false, error: r.error };
  const niches = listOf_(r.data).map(metaOf_).filter(m => m.id && ID_RE.test(m.id)).sort(newest_);
  try { await store.put('find', asin, { niches }, { at: d.now() }); } catch { /* asked again next time */ }
  return { ok: true, niches };
}

/** The product's niche (see the top of this file). Reads only. */
export async function stFind_(d: ListingDeps, L: StLook): Promise<StFind> {
  const store = ddStore_(d), tried: string[] = [];
  const idx = await getIdx_(store, 'all');
  const indexAt = idx && idx.builtAt ? new Date(idx.builtAt).toISOString() : null;
  const meta = (id: string): StNicheMeta => (idx && idx.niches.find(n => n.id === id)) || { id, label: '', hero: '', researched: '', marketplace: '' };
  const strip = (m: StNicheMeta): StNicheMeta => ({ id: m.id, label: m.label, hero: m.hero, researched: m.researched, marketplace: m.marketplace });
  const hit = (ids: StNicheMeta[], via: StVia, by: string): StFind => ({ found: { ...strip(ids[0]!), via, by, others: ids.slice(1, 6).map(strip) }, tried, indexAt });
  const asin = asinOf_(L.asin), parent = asinOf_(L.parent);
  if (L.niche) {
    const id = String(L.niche).trim();
    if (ID_RE.test(id)) return hit([meta(id)], 'given', id);
    tried.push('given: "' + id.slice(0, 40) + '" is not a DataDive niche id');
  }
  for (const k of [parent, asin].filter(Boolean)) {
    let p: { data: unknown } | null = null;
    try { p = await store.get('pick', pickKey_(L.brand, k)); } catch { p = null; }
    const id = p && (p.data as J)?.niche;
    if (id && ID_RE.test(String(id))) { const m = meta(String(id)); return hit([{ ...m, label: m.label || cut_((p!.data as J).label, 120) }], 'pick', pickKey_(L.brand, k)); }
    tried.push('pick ' + pickKey_(L.brand, k) + ': none');
  }
  const steps: [string, StVia][] = [[asin, 'asin'], [parent, 'parent'], ...(L.siblings || []).map(s => [asinOf_(s), 'sibling'] as [string, StVia]),
    ...(L.competitors || []).map(c => [asinOf_(c), 'competitor'] as [string, StVia])];
  if (idx) {
    for (const [a, via] of steps) {
      if (!a) continue;
      const ids = idx.byAsin[a];
      if (ids && ids.length) return hit(ids.map(meta), via, a);
    }
    tried.push('index (' + idx.niches.length + ' niches, read ' + day_(idx.builtAt) + '): none of ' + steps.filter(s => s[0]).length + ' ASIN(s)');
  } else tried.push('index: not read yet');
  let error: string | undefined;
  if (L.search) {
    const ask = (asin || parent) ? [asin, parent].filter(Boolean) : (L.competitors || []).map(asinOf_).filter(Boolean).slice(0, 3);
    for (const a of ask) {
      const r = await searchAsin_(d, store, a, !!L.refresh);
      if (!r.ok) { error = r.error; tried.push('search ' + a + ': ' + r.error.slice(0, 80)); continue; }
      if (r.niches.length) return hit(r.niches, 'search', a);
      tried.push('search ' + a + ': none');
    }
  }
  const pt = String(L.productType || '').trim().toUpperCase();
  if (idx && pt) {
    const ids = idx.byType[pt];
    if (ids && ids.length) return hit(ids.map(meta), 'type', pt);
    tried.push('product type ' + pt + ': no niche holds one of our ASINs of this type');
  }
  return { found: null, tried, indexAt, ...(error ? { error } : {}) };
}

/* ============================== the product ============================== */

export interface StProduct {
  brand: Brand; sku: string; asin: string; parent: string; siblings: string[]; productType: string;
  title: string; bullets: string[]; now: string; ours: DdOurs; from: 'listing' | 'catalog' | 'none';
}

type CatRow = { sku: string; asin: string | null; parent_asin: string | null; title: string | null; color: string | null; size: string | null };
async function catRows_(d: ListingDeps, b: Brand): Promise<CatRow[]> {
  if (!d.catalog) return [];
  try { return await d.catalog.rows(b); } catch { return []; }
}

/** What Sellora knows of one of our listings: the ListingMatch record (title, bullets, search terms, product type, facts) and the
 *  ERP catalog copy (parent ASIN, siblings). Reads only Sellora's own copies — no Amazon call. */
export async function stProduct_(d: ListingDeps, brand: Brand, sku: string, asin: string, rows?: CatRow[]): Promise<StProduct> {
  let got: { rec: J; cat: J } = { rec: null, cat: null };
  try { got = await aiListing_(d, brand, sku, asin); } catch { /* not in the listing cache */ }
  const rec = got.rec, cat = got.cat;
  const all = rows || await catRows_(d, brand);
  const row = all.find(r => (sku && r.sku === sku) || (!sku && asin && asinOf_(r.asin) === asin));
  const a = asinOf_((rec && rec.asin) || (row && row.asin) || asin);
  const parent = asinOf_((row && row.parent_asin) || (cat && Array.isArray(cat.pa) && cat.pa[0]));
  const siblings = parent ? [...new Set(all.filter(r => asinOf_(r.parent_asin) === parent).map(r => asinOf_(r.asin)).filter(x => x && x !== a))].slice(0, 40) : [];
  const va = (rec && rec.va) || {};
  const title = String((rec && rec.t) || (row && row.title) || '');
  const bullets = ((rec && rec.bl) || []).map((x: J) => String(x));
  const text = [title, ...bullets, String((rec && rec.d) || ''), ...((rec && rec.hl) || [])].join(' ');
  return {
    brand, sku: String((rec && rec.sku) || (row && row.sku) || sku || ''), asin: a, parent, siblings, productType: String((rec && rec.pt) || '').toUpperCase(),
    title, bullets, now: String((rec && rec.kw) || ''),
    ours: stOurs_({ brand: brand === 'CPC' ? 'CPC' : 'Ridhi', productType: rec && rec.pt, product: rec && rec.itk, colour: va.color || va.color_name || (row && row.color),
      size: va.size || va.size_name || (row && row.size), material: va.material, shape: va.item_shape, pack: va.number_of_items || va.item_package_quantity, text }),
    from: rec ? 'listing' : row ? 'catalog' : 'none',
  };
}

/* ============================== the routes ============================== */

const nicheOut_ = (f: StFound, n: DdNiche, got: { cached: boolean; readAt: number; stale?: boolean }) => ({
  id: f.id, label: f.label || n.label, hero: f.hero, researched: f.researched || n.researched, marketplace: f.marketplace || n.marketplace, via: f.via, by: f.by,
  keywords: n.keywords.length, outliers: n.outliers, competitors: n.competitors.length, readAt: new Date(got.readAt).toISOString(), cached: got.cached,
  ...(got.stale ? { stale: true } : {}), others: f.others,
});
const brandsOf_ = (n: DdNiche) => [...new Set(n.competitors.map(c => c.brand.trim()).filter(Boolean))];
const noKey_ = (d: ListingDeps) => (d.config.DD_API_KEY ? null : 'DD_API_KEY is not set on the backend (Script Properties).');

/** GET st:status — the setting, where things are kept, DataDive's quota (not in legacy: no DataDive call) and the index. */
export async function stStatus_(d: ListingDeps): Promise<J> {
  const source = stSource_(d), now = d.now();
  const idx = await stIndexOf_(d);
  const build = await getIdx_(ddStore_(d), 'build');
  const out: J = { ok: true, source, kwMax: ST_KW_MAX, kept: ddStore_(d).where, index: idx ? stIndexSum_(idx, now) : null,
    building: build && now - build.startedAt < ST_BUILD_MS ? { read: build.next, of: build.niches.length } : null };
  if (source === 'legacy') return { ...out, note: ST_LEGACY_NOTE };
  const k = noKey_(d);
  if (k) return { ...out, quota: null, quotaError: k };
  return { ...out, ...quotaOut_(await stQuota_(d)) };
}

/** GET st:index — one step of reading our niches (call again while done is false). */
export async function stIndexRoute_(d: ListingDeps, p: Query): Promise<J> {
  if (stSource_(d) === 'legacy') return { ok: true, source: 'legacy', note: ST_LEGACY_NOTE };
  const k = noKey_(d);
  if (k) return { ok: false, error: k };
  try { return { ...(await stIndexStep_(d, { refresh: String(p.refresh || '') === '1' })), source: 'datadive' }; } catch (e) { return { ok: false, error: 'Reading the DataDive niches failed: ' + msgOf(e).slice(0, 200) }; }
}

/** The search terms for one product (the route and the by-hand command): the niche found, read (kept 7 days) and turned into search
 *  terms. No niche / DataDive down → said, with fallback 'legacy'. */
export async function stTermsFor_(d: ListingDeps, P: StProduct, x: { niche?: string; competitors?: string[]; avoid?: string[]; keep?: string[]; kwMax?: number; refresh?: boolean; search?: boolean }): Promise<J> {
  const quota = await stQuota_(d);
  const f = await stFind_(d, { brand: P.brand, niche: x.niche, asin: P.asin, parent: P.parent, siblings: P.siblings, competitors: x.competitors, productType: P.productType,
    search: x.search !== false, refresh: x.refresh });
  if (!f.found) {
    if (f.error) return { ok: false, source: 'datadive', fallback: 'legacy', error: 'DataDive could not be read: ' + f.error.slice(0, 200), tried: f.tried };
    return { ok: true, source: 'datadive', niche: null, fallback: 'legacy', note: ST_NO_NICHE, how: stNicheRule_(quota.ok ? quota.quota.left : null), tried: f.tried, indexAt: f.indexAt, ...quotaOut_(quota) };
  }
  const got = await ddNiche_(d, f.found.id, { refresh: x.refresh });
  if (!got.ok) return { ok: false, source: 'datadive', fallback: 'legacy', error: 'DataDive could not be read: ' + got.error.slice(0, 200), niche: { ...f.found }, tried: f.tried };
  const n = got.niche;
  const niche = nicheOut_(f.found, n, got);
  if (!n.keywords.length) return { ok: true, source: 'datadive', niche, fallback: 'legacy', note: 'This niche has no Master Keyword List keywords yet — dive it in DataDive first.', tried: f.tried, ...quotaOut_(quota) };
  const o: StOpts = { title: P.title, bullets: P.bullets, now: P.now, ours: P.ours, brands: brandsOf_(n), avoid: x.avoid || [], keep: x.keep || [], kwMax: x.kwMax };
  const t = stTerms_(n.keywords, o);
  return { ok: true, source: 'datadive', brand: P.brand, sku: P.sku, asin: P.asin, niche, kw: t.kw, bytes: t.bytes, kwMax: t.kwMax, kept: t.kept,
    used: t.used, left: t.left.slice(0, 80), leftCount: t.left.length, held: t.held.slice(0, 30), of: t.of, warnings: n.warnings, tried: f.tried, ...quotaOut_(quota) };
}

/** POST st:terms — the search terms from DataDive for one product (an existing listing by SKU / ASIN, or a new one by its
 *  competitors' ASINs or a niche picked). What the request sends (title, bullets, today's terms, facts) wins over Sellora's copy. */
export async function stTermsRoute_(d: ListingDeps, body: J): Promise<J> {
  if (stSource_(d) === 'legacy') return { ok: true, source: 'legacy', note: ST_LEGACY_NOTE };
  const k = noKey_(d);
  if (k) return { ok: false, source: 'datadive', fallback: 'legacy', error: k };
  try {
    const b = body || {};
    const brand = setBrand_(b.brand);
    const sku = cut_(b.sku, 60), asin = asinOf_(b.asin);
    const competitors = list_(b.asins, 30, 12).map(asinOf_).filter(Boolean);
    const niche = cut_(b.niche, 60);
    if (!sku && !asin && !competitors.length && !niche) return { ok: false, error: 'Give a SKU, an ASIN, the competitors\' ASINs or a DataDive niche.' };
    if (b.asin && !asin) return { ok: false, error: 'That is not an ASIN: "' + cut_(b.asin, 20) + '"' };
    const P: StProduct = sku || asin ? await stProduct_(d, brand, sku, asin)
      : { brand, sku: '', asin: '', parent: '', siblings: [], productType: '', title: '', bullets: [], now: '', ours: stOurs_({}), from: 'none' };
    if (b.parent) P.parent = asinOf_(b.parent) || P.parent;
    if (b.productType) P.productType = cut_(b.productType, 60).toUpperCase();
    if (b.title != null) P.title = cut_(b.title, 300);
    if (Array.isArray(b.bullets)) P.bullets = list_(b.bullets, 10, 600);
    if (b.now != null) P.now = cut_(b.now, 800);
    if (b.ours && typeof b.ours === 'object') {
      const o = b.ours;
      P.ours = stOurs_({ brand: brand === 'CPC' ? 'CPC' : 'Ridhi', productType: o.productType || P.productType, product: o.product || P.ours.product, colour: o.colour ?? P.ours.colour,
        size: o.size ?? P.ours.size, material: o.material ?? P.ours.material, shape: o.shape ?? P.ours.shape, design: o.design, pack: o.pack ?? P.ours.pack,
        features: list_(o.features, 20, 60), text: [P.title, ...P.bullets].join(' ') });
    }
    // a claim the text in use makes (the request's own title / bullets too) is true of ours
    P.ours = { ...P.ours, features: [...new Set([...P.ours.features, ...stClaimsIn_([P.title, ...P.bullets].join(' '))])].slice(0, 30) };
    return await stTermsFor_(d, P, { niche, competitors, avoid: list_(b.avoid, 60, 60), keep: list_(b.keep, 20, 40), kwMax: Number(b.kwMax) || ST_KW_MAX, refresh: !!b.refresh });
  } catch (e) {
    return { ok: false, source: 'datadive', fallback: 'legacy', error: 'The search terms from DataDive failed: ' + msgOf(e).slice(0, 200) };
  }
}

/** POST st:check — LISTING HEALTH's "Search terms vs DataDive" for up to 50 listings: the niche from a pick or the index only (no
 *  DataDive search per listing), each niche read once (kept 7 days). Each result has the check and the suggested search terms. */
export async function stCheckRoute_(d: ListingDeps, body: J): Promise<J> {
  if (stSource_(d) === 'legacy') return { ok: true, source: 'legacy', note: ST_LEGACY_NOTE };
  const k = noKey_(d);
  if (k) return { ok: false, source: 'datadive', error: k };
  try {
    const b = body || {};
    const brand = setBrand_(b.brand);
    const items: J[] = Array.isArray(b.items) ? b.items : [];
    if (!items.length) return { ok: false, error: 'No listings to check.' };
    if (items.length > ST_CHECK_MAX) return { ok: false, error: 'At most ' + ST_CHECK_MAX + ' listings in one check (got ' + items.length + ').' };
    const idx = await stIndexOf_(d);
    if (!idx) return { ok: false, source: 'datadive', needIndex: true, error: 'Read the DataDive niches first (st:index, 25 niches a step).' };
    const params = stCheckParams_({ top: b.top, missing: b.missing, waste: b.waste });
    const kwMax = Number(b.kwMax) || ST_KW_MAX;
    const rows = await catRows_(d, brand);
    const niches = new Map<string, Awaited<ReturnType<typeof ddNiche_>>>();
    const results: J[] = [];
    for (const it of items) {
      const sku = cut_(it && it.sku, 60), asin = asinOf_(it && it.asin);
      if (!sku && !asin) { results.push({ sku, asin, error: 'Give a SKU or an ASIN.' }); continue; }
      const sent = it.title != null;
      const P = sent ? null : await stProduct_(d, brand, sku, asin, rows);
      const row = rows.find(r => (sku && r.sku === sku) || (!sku && asin && asinOf_(r.asin) === asin));
      const a = asin || (P && P.asin) || asinOf_(row && row.asin);
      const parent = asinOf_(it.parent) || (P && P.parent) || asinOf_(row && row.parent_asin);
      const siblings = P ? P.siblings : parent ? [...new Set(rows.filter(r => asinOf_(r.parent_asin) === parent).map(r => asinOf_(r.asin)).filter(x => x && x !== a))].slice(0, 40) : [];
      const title = sent ? cut_(it.title, 300) : P!.title, bullets = sent ? list_(it.bullets, 10, 600) : P!.bullets, now = sent ? cut_(it.kw, 800) : P!.now;
      const pt = cut_(it.productType, 60).toUpperCase() || (P && P.productType) || '';
      const f = await stFind_(d, { brand, asin: a, parent, siblings, productType: pt, search: false });
      if (!f.found) { results.push({ sku, asin: a, niche: null, note: ST_NO_NICHE }); continue; }
      if (!niches.has(f.found.id)) niches.set(f.found.id, await ddNiche_(d, f.found.id));
      const got = niches.get(f.found.id)!;
      if (!got.ok) { results.push({ sku, asin: a, niche: { id: f.found.id, label: f.found.label, via: f.found.via }, error: 'DataDive could not be read: ' + got.error.slice(0, 160) }); continue; }
      const ours = P ? P.ours : stOurs_({ brand: brand === 'CPC' ? 'CPC' : 'Ridhi', colour: it.colour, size: it.size, material: it.material, text: [title, ...bullets].join(' ') });
      const o: StOpts = { title, bullets, now, ours, brands: brandsOf_(got.niche), avoid: list_(b.avoid, 60, 60), kwMax };
      const c = stCheck_(got.niche.keywords, o, params);
      const s = stTerms_(got.niche.keywords, o);
      results.push({ sku, asin: a, niche: { id: f.found.id, label: f.found.label || got.niche.label, via: f.found.via, by: f.found.by, researched: f.found.researched || got.niche.researched },
        fail: c.fail, why: c.why, missing: c.missing, wasted: c.wasted, bytes: c.bytes, top: c.top.length, suggest: { kw: s.kw, bytes: s.bytes, kwMax: s.kwMax } });
    }
    return { ok: true, source: 'datadive', params, indexAt: idx.builtAt ? new Date(idx.builtAt).toISOString() : null, indexOld: !idx.builtAt || d.now() - idx.builtAt >= DD_KEEP_MS, results };
  } catch (e) {
    return { ok: false, source: 'datadive', error: 'The DataDive check failed: ' + msgOf(e).slice(0, 200) };
  }
}

/** POST st:pick — the niche a person picked for a product (brand + parent ASIN, else ASIN), or '' to forget it. Writes only
 *  sellora.dd_cache; never DataDive, never Amazon. */
export async function stPickRoute_(d: ListingDeps, body: J, who: Writer | null): Promise<J> {
  if (stSource_(d) === 'legacy') return { ok: true, source: 'legacy', note: ST_LEGACY_NOTE };
  const b = body || {};
  const brand = setBrand_(b.brand), asin = asinOf_(b.asin), niche = cut_(b.niche, 60);
  if (!asin) return { ok: false, error: 'Give the product\'s ASIN (its parent ASIN for a family).' };
  if (niche && !ID_RE.test(niche)) return { ok: false, error: 'That is not a DataDive niche id: "' + niche.slice(0, 40) + '"' };
  const store = ddStore_(d), key = pickKey_(brand, asin);
  try {
    if (!niche) { await store.drop('pick', key); return { ok: true, pick: null, kept: store.where }; }
    const pick = { niche, label: cut_(b.label, 120) };
    await store.put('pick', key, pick, { at: d.now(), by: (who && who.email) || null });
    return { ok: true, pick: { key, ...pick, by: (who && who.email) || '' }, kept: store.where };
  } catch (e) {
    return { ok: false, error: 'The pick could not be saved: ' + msgOf(e).slice(0, 200) };
  }
}
