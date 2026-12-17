/* CREATE LISTING · DATADIVE — a new listing written from a DataDive niche. NEW (10 Dec 2026): not a port; nothing in Apps
 * Script does this, so there is no parity to compare with (docs/ownership.md: NEW).
 *
 *   GET  ?route=lcreate:ddNiches&search=&asin=&page=   our DataDive niches → { ok, niches: [{ id, label, hero, marketplace,
 *                                                        researched }], page, hasNext }
 *   POST ?route=lcreate:ddPlan   { niche, brand, ours, avoid, max, hlMax, kwMax }
 *        → { ok, niche, plan, keywords, competitors, warnings }      which DataDive keyword goes where. No AI, no money.
 *   POST ?route=lcreate:ddWrite  { …the same…, heads, order, facts, style }
 *        → { ok, niche, plan, listing, options, score, leaderboard, checks, flat, dropped, model, costUsd, monthUsd, limitUsd }
 *        Claude writes 3 titles, 2 options per bullet, 3 highlights, 2 descriptions and the search terms in our house style
 *        (AI_SYSTEM + DD_PROMPT below), working the plan's keywords in; Sellora then keeps, per field, the option with the
 *        most Ranking Juice that passes the checks, and builds the flat file. Costs one Claude call (AI log, monthly limit).
 *   POST ?route=lcreate:ddScore  { niche, brand, title, highlights, bullets, description, kw, max, hlMax, kwMax }
 *        → { ok, score, leaderboard, checks, flat }      the person's edited text scored again. No AI, no money.
 *
 * DATADIVE: the key is DD_API_KEY (the same setting the Keywords page's ?dd= pass-through uses; a setting on the droplet,
 * never in a file). Only READS: GET /v1/niches, /v1/niches/<id>/keywords, /roots, /competitors, /ranking-juices. Nothing
 * here starts a dive, so no Dive ASIN credits are spent (DataDive's docs name credits only for dives, Fast Keywords and AI
 * copy). A niche is kept 7 days in sellora.dd_cache (17 Dec; before: 6 hours in the script cache). Create the niche in DataDive first (Niche Dive, 30 competitors).
 * AMAZON: one READ — Catalog Items for the 8 best-selling competitors (their bullets and description, as lfix:comp reads
 * them). Nothing is sent to Amazon. The finished text goes into the flat file / lcreate:put as before.
 * CLAUDE: the same key, models, AI log (sellora.ai_calls) and monthly limit as ✨ ai:ask (ai.ts). */
import { ddProxy_ } from '../research/datadive.ts';
import type { ResearchDeps } from '../research/plumbing.ts';
import type { Query } from '../../core/router/route-key.ts';
import type { Writer } from '../../core/auth/writer-of.ts';
import { AI_SYSTEM } from './ai-prompts.ts';
import { AI_CACHE_S, AI_STYLE_TAB, aiClaude_, aiCost_, aiCut_, aiHash_, aiLog_, aiMonth_, aiObj_, aiRound_, type AiTask } from './ai.ts';
import { limgSp_, lmGet_, setBrand_, type J, type ListingDeps } from './plumbing.ts';
import { MemoryDdCacheStore, type DdCacheStore } from '../../core/db/dd-cache.ts';
import {
  ddChecks_, ddFlat_, ddPlan_, ddScore_, ddTokens_,
  type DdCheck, type DdFields, type DdKeyword, type DdLimits, type DdOurs, type DdPlan, type DdRoot,
} from './create-dd-score.ts';

export const DD_CACHE_S = 6 * 3600;
export const DD_COMP_TEXT = 8;            // competitors whose bullets and description are read from Amazon (the best sellers)
const AI_STR = { type: 'string' };

/** The Claude task: new_listing's answer shape + `dropped` (the plan's keywords left out as not true of ours). */
export const DD_TASK: AiTask = {
  fast: false, effort: 'medium', page: true, style: true,
  schema: aiObj_({ titles: { type: 'array', items: AI_STR }, bullets: { type: 'array', items: { type: 'array', items: AI_STR } },
    highlights: { type: 'array', items: AI_STR }, descriptions: { type: 'array', items: AI_STR }, kw: AI_STR,
    dropped: { type: 'array', items: AI_STR }, why: AI_STR }),
};

/** Added after AI_SYSTEM (which stays exactly the old prompt): every house rule above still holds. */
export const DD_PROMPT = [
  '',
  'DATADIVE LISTING (task dd_listing, 10 Dec 2026): the same job, rules and answer shape as NEW LISTING FROM COMPETITORS and THE',
  '   WRITING above (titles = exactly 3, bullets = one entry per bullet with exactly 2 options each and exactly the headings FACTS.heads',
  '   when given, highlights = exactly 3, descriptions = exactly 2, kw = one set), PLUS the keyword plan FACTS.datadive, built from',
  '   DataDive\'s Master Keyword List for this product\'s niche (the keywords up to 30 competitors rank for; sv = searches a month).',
  '   Amazon gives a keyword the most credit when it is written EXACTLY (same words, same order), and in the title three times what',
  '   a bullet gets. So:',
  '   TITLE: work the FACTS.datadive.title phrases into each title EXACTLY as written, inside our title order (FACTS.titleOrder),',
  '   the highest sv first; the 3 titles may mix them differently. Never stuff: the title must still read as our house title.',
  '   HIGHLIGHTS: build them from FACTS.datadive.highlights (never a word of the title, as THE WRITING says).',
  '   BULLETS: use each FACTS.datadive.bullets phrase once, exactly as written, in the bullet where it fits naturally — inside a',
  '   real sentence, never a list of keywords.',
  '   DESCRIPTION: use the FACTS.datadive.description phrases once each, naturally.',
  '   KW: start with the words of FACTS.datadive.backend (already free of title words), then THE WRITING\'s order; at most',
  '   FACTS.kwMax bytes.',
  '   TRUE ONLY: a phrase that states a fact FACTS.ours does not give (a colour, size, count, material, or a feature such as memory',
  '   foam, waterproof, outdoor, with ties) is left out. FACTS.datadive.check are phrases that need such a fact: use one only when',
  '   FACTS.ours or FACTS.ours.features says it. FACTS.datadive.notOurs are NOT true of ours: never use them or their claim.',
  '   dropped = the FACTS.datadive phrases you left out because they are not true of ours, exactly as written.',
].join('\n');

/* ============================== DataDive (reads only) ============================== */

const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const msgOf = (e: unknown) => String((e as Error)?.message || e);
const enc = encodeURIComponent;
export const ID_RE = /^[A-Za-z0-9_-]{4,40}$/;

/** DataDive's answer without its wrapper: { data: X } → X; a one-item list of the result → the result. */
export function unwrap_(b: J): J {
  let x = b && typeof b === 'object' && 'data' in b ? b.data : b;
  if (Array.isArray(x) && x.length === 1 && x[0] && typeof x[0] === 'object' && !Array.isArray(x[0])) x = x[0];
  return x;
}

export async function ddRead_(d: ListingDeps, path: string): Promise<{ ok: true; data: J } | { ok: false; error: string }> {
  const r = await ddProxy_(d as unknown as ResearchDeps, path);
  return r.ok ? { ok: true, data: r.data } : { ok: false, error: String(r.error || 'DataDive call failed') };
}

export interface DdNiche {
  id: string; label: string; researched: string; marketplace: string;
  keywords: DdKeyword[]; roots: DdRoot[]; outliers: number;
  competitors: { asin: string; brand: string; title: string; price: number; sales: number; rating: number; reviews: number; kwP1: number; svP1: number }[];
  ddJuice: { optimized: number; best: number; byAsin: Record<string, number> } | null;
  warnings: string[];
}

/** (17 Dec 2026) A niche is kept 7 days in sellora.dd_cache (migration 0011), then read again; Refresh reads it at once. A niche
 *  only changes when somebody dives it again in DataDive, so a week-old copy is the same list. */
export const DD_KEEP_MS = 7 * 24 * 3600 * 1000;
const DD_FALLBACK = new MemoryDdCacheStore();
/** The DataDive store: the server's (sellora.dd_cache, or its memory without a database). */
export const ddStore_ = (d: Pick<ListingDeps, 'ddCache'>): DdCacheStore => d.ddCache ?? DD_FALLBACK;
const day_ = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export interface DdNicheGot { ok: true; niche: DdNiche; cached: boolean; readAt: number; stale?: boolean }

/** Everything Create Listing (and the search terms from DataDive) needs from one niche: read once and kept 7 days (before 17 Dec:
 *  6 hours in the script cache). The keywords are required; roots, competitors and DataDive's own Ranking Juice are added when
 *  DataDive gives them (a missing one is a warning). o.refresh = read DataDive again now. DataDive down (the keywords cannot be
 *  read) with a kept copy → the kept copy, with a warning and stale: true. Reads only (GET): never a dive. */
export async function ddNiche_(d: ListingDeps, id: string, o: { refresh?: boolean } = {}): Promise<DdNicheGot | { ok: false; error: string }> {
  const store = ddStore_(d);
  let kept: { data: unknown; readAt: number } | null = null;
  try { kept = await store.get('niche', id); } catch { kept = null; }       // the store cannot be read: DataDive is read instead
  const keptNiche = kept && kept.data && Array.isArray((kept.data as DdNiche).keywords) ? kept.data as DdNiche : null;
  if (keptNiche && !o.refresh && d.now() - kept!.readAt < DD_KEEP_MS) return { ok: true, niche: keptNiche, cached: true, readAt: kept!.readAt };
  const base = '/v1/niches/' + enc(id);
  const [kwR, rootR, compR, rjR] = await Promise.all(['/keywords', '/roots', '/competitors', '/ranking-juices'].map(p => ddRead_(d, base + p)));
  if (!kwR!.ok) {
    if (keptNiche) return { ok: true, niche: { ...keptNiche, warnings: [...keptNiche.warnings, 'DataDive could not be read (' + kwR!.error.slice(0, 120) + ') — the copy kept on ' + day_(kept!.readAt) + ' is used'] },
      cached: true, readAt: kept!.readAt, stale: true };
    return { ok: false, error: kwR!.error };
  }
  const warnings: string[] = [];
  const kwB = unwrap_(kwR!.data) || {};
  const all: J[] = Array.isArray(kwB.keywords) ? kwB.keywords : (Array.isArray(kwB) ? kwB : []);
  let outliers = 0;
  const keywords: DdKeyword[] = [];
  for (const k of all) {
    const origin = String((k && k.origin) || 'mkl');
    if (origin === 'outlier' || origin === 'residue' || k?.relevancy === 'Outlier') { outliers++; continue; }
    const rel = num(k && k.relevancy);
    keywords.push({ kw: String((k && k.keyword) || '').trim(), sv: num(k && k.searchVolume), rel: rel > 1 ? rel / 100 : rel, origin });
  }
  const kws = keywords.filter(k => k.kw).sort((a, b) => b.sv - a.sv).slice(0, 600);
  let roots: DdRoot[] = [];
  if (rootR!.ok) {
    const rb = unwrap_(rootR!.data) || {};
    roots = ((rb.normalizedRoots || rb.roots || []) as J[]).map(r => ({ root: String(r.root || ''), freq: num(r.frequency), bsv: num(r.broadSearchVolume) }))
      .filter(r => r.root).sort((a, b) => b.bsv - a.bsv).slice(0, 300);
  } else warnings.push('Roots: ' + rootR!.error);
  let competitors: DdNiche['competitors'] = [];
  const label = '';
  let marketplace = '';
  if (compR!.ok) {
    const cb = unwrap_(compR!.data) || {};
    marketplace = String(cb.marketplace || '');
    competitors = ((cb.competitors || []) as J[]).map(c => ({ asin: String(c.asin || '').toUpperCase(), brand: String(c.brand || ''), title: String(c.title || ''),
      price: num(c.price), sales: num(c.sales), rating: num(c.rating), reviews: num(c.reviewCount), kwP1: num(c.kwRankedOnP1), svP1: num(c.svRankedOnP1) }))
      .filter(c => /^[A-Z0-9]{10}$/.test(c.asin)).sort((a, b) => b.sales - a.sales);
  } else warnings.push('Competitors: ' + compR!.error);
  let ddJuice: DdNiche['ddJuice'] = null;
  if (rjR!.ok) {
    const jb = unwrap_(rjR!.data) || {};
    const byAsin: Record<string, number> = {};
    ((jb.competitors || []) as J[]).forEach(c => { byAsin[String(c.asin || '').toUpperCase()] = num(c.listing && c.listing.rankingJuice); });
    const vals = Object.values(byAsin);
    ddJuice = { optimized: num(jb.optimizedListing && jb.optimizedListing.rankingJuice), best: vals.length ? Math.max(...vals) : 0, byAsin };
  } else warnings.push('Ranking Juice: ' + rjR!.error);
  const niche: DdNiche = { id, label, researched: String(kwB.latestResearchDate || ''), marketplace, keywords: kws, roots, outliers, competitors, ddJuice, warnings };
  const at = d.now();
  try { await store.put('niche', id, niche, { at }); } catch { /* cannot be kept: read again next time */ }
  return { ok: true, niche, cached: false, readAt: at };
}

/** GET lcreate:ddNiches — one page of our DataDive niches (50 at a time), newest dive first. */
export async function ddNiches_(d: ListingDeps, p: Query): Promise<J> {
  const page = Math.max(1, Math.min(50, Math.floor(num(p.page)) || 1));
  let path = '/v1/niches?pageSize=50&currentPage=' + page;
  const search = String(p.search || '').trim().slice(0, 80), asin = String(p.asin || '').trim().toUpperCase();
  if (search) path += '&searchText=' + enc(search);
  if (asin) { if (!/^[A-Z0-9]{10}$/.test(asin)) return { ok: false, error: 'That is not an ASIN: "' + asin.slice(0, 20) + '"' }; path += '&searchAsin=' + asin; }
  const r = await ddRead_(d, path);
  if (!r.ok) return { ok: false, error: r.error };
  const b = r.data || {};
  const list: J[] = Array.isArray(b.data) ? b.data : (Array.isArray(b.items) ? b.items : (Array.isArray(b) ? b : []));
  const niches = list.map(n => ({ id: String(n.nicheId || n.id || ''), label: String(n.nicheLabel || n.heroKeyword || n.nicheId || ''),
    hero: String(n.heroKeyword || ''), marketplace: String(n.marketplace || ''), researched: String(n.latestResearchDate || '') })).filter(n => n.id);
  return { ok: true, niches, page, hasNext: !!b.hasNext };
}

/* ============================== the request ============================== */

interface DdAsk { niche: string; brand: 'SP' | 'CPC'; label: string; ours: DdOurs; avoid: string[]; lim: DdLimits }

const list_ = (v: unknown, n: number, each: number) => (Array.isArray(v) ? v : []).slice(0, n).map(x => aiCut_(x, each)).filter(Boolean);

/** The body every POST shares: the niche, the brand and our facts (new_listing's `ours`, the same names). */
function ddAsk_(b: J): { ok: true; ask: DdAsk } | { ok: false; error: string } {
  b = b || {};
  const niche = String(b.niche || '').trim();
  if (!niche) return { ok: false, error: 'Choose a DataDive niche first.' };
  if (!ID_RE.test(niche)) return { ok: false, error: 'That is not a DataDive niche id: "' + niche.slice(0, 40) + '"' };
  const brand = setBrand_(b.brand) === 'CPC' ? 'CPC' : 'SP';
  const label = brand === 'CPC' ? 'CPC' : 'Ridhi';
  const o = b.ours || {};
  const ours: DdOurs = { brand: aiCut_(o.brand, 40) || label, productType: aiCut_(o.productType, 60), product: aiCut_(o.product, 60), colour: aiCut_(o.colour, 60),
    size: aiCut_(o.size, 40), shape: aiCut_(o.shape, 30), material: aiCut_(o.material, 60), design: aiCut_(o.design, 60), pack: aiCut_(o.pack, 40),
    print: aiCut_(o.print, 40), textile: o.textile !== false, features: list_(o.features, 20, 60) };
  const clamp = (v: unknown, lo: number, hi: number, def: number) => Math.min(hi, Math.max(lo, Number(v) || def));
  const lim = { max: clamp(b.max, 60, 200, 75), hlMax: clamp(b.hlMax, 40, 500, 125), kwMax: clamp(b.kwMax, 50, 500, 249) };
  return { ok: true, ask: { niche, brand, label, ours, avoid: list_(b.avoid, 30, 40), lim } };
}

const brandsOf_ = (n: DdNiche) => [...new Set(n.competitors.map(c => c.brand.trim()).filter(Boolean))];
const nicheOut_ = (n: DdNiche, label?: unknown) => ({ id: n.id, label: aiCut_(label, 120) || n.label, marketplace: n.marketplace, researched: n.researched, keywords: n.keywords.length,
  outliers: n.outliers, competitors: n.competitors.length, roots: n.roots.length });

function planOf_(n: DdNiche, a: DdAsk): DdPlan {
  return ddPlan_(n.keywords, { brands: brandsOf_(n), ours: a.ours, avoid: a.avoid, ...a.lim });
}

/** POST lcreate:ddPlan — the niche and its keyword plan; no AI, no money. */
export async function ddPlanRoute_(d: ListingDeps, body: J): Promise<J> {
  const got = ddAsk_(body);
  if (!got.ok) return got;
  const a = got.ask;
  const nr = await ddNiche_(d, a.niche);
  if (!nr.ok) return { ok: false, error: nr.error };
  const n = nr.niche;
  if (!n.keywords.length) return { ok: false, error: 'This niche has no Master Keyword List keywords yet — dive it in DataDive first.' };
  const plan = planOf_(n, a);
  return { ok: true, niche: nicheOut_(n, (body || {}).nicheLabel), plan, keywords: n.keywords.slice(0, 100), roots: n.roots.slice(0, 30),
    competitors: n.competitors.slice(0, 30).map(c => ({ asin: c.asin, brand: c.brand, title: c.title, sales: c.sales, price: c.price, svP1: c.svP1 })),
    ddJuice: n.ddJuice ? { optimized: n.ddJuice.optimized, best: n.ddJuice.best } : null, warnings: n.warnings };
}

/* ============================== the competitors' text (Amazon, read only) ============================== */

interface CompText { asin: string; brand: string; title: string; highlights: string; bullets: string[]; description: string }

/** The best sellers' listing text: Catalog Items (one read, as lfix:comp). A failure keeps DataDive's titles only. */
const compKey_ = (brand: string, id: string) => 'dd1_comp_' + brand + '_' + id;
const compBase_ = (n: DdNiche): CompText[] => n.competitors.map(c => ({ asin: c.asin, brand: c.brand, title: c.title, highlights: '', bullets: [], description: '' }));

/** The competitors' text kept by an earlier ddWrite (6 hours), else DataDive's titles only. Never reads Amazon. */
function compCached_(d: ListingDeps, brand: string, n: DdNiche): { items: CompText[]; note: string } {
  try { const k = d.cache.get(compKey_(brand, n.id)); if (k) return { items: JSON.parse(k), note: '' }; } catch { /* titles only */ }
  return { items: compBase_(n), note: 'competitors scored on titles only (write the listing once to read their bullets)' };
}

async function compText_(d: ListingDeps, brand: 'SP' | 'CPC', n: DdNiche): Promise<{ items: CompText[]; note: string }> {
  const kept = compCached_(d, brand, n);
  if (!kept.note) return kept;
  const top = n.competitors.slice(0, DD_COMP_TEXT);
  const base = compBase_(n);
  if (!top.length) return { items: base, note: 'no competitors in the niche' };
  try {
    const r = await limgSp_(d, brand, '/catalog/2022-04-01/items?marketplaceIds=' + d.sp.marketplaceId_(brand) + '&identifiers=' + top.map(c => c.asin).join(',')
      + '&identifiersType=ASIN&pageSize=20&includedData=attributes,summaries', 'get');
    if (r.code >= 300) return { items: base, note: 'Amazon answered ' + r.code + ' — scored on titles only' };
    const val = (a: J, k: string) => ((a && a[k]) || []).map((x: J) => String((x && x.value) || '')).filter(Boolean);
    for (const it of (r.body && r.body.items) || []) {
      const c = base.find(x => x.asin === it.asin);
      if (!c) continue;
      const at = it.attributes || {};
      c.title = val(at, 'item_name')[0] || ((it.summaries || [])[0] || {}).itemName || c.title;
      c.bullets = val(at, 'bullet_point').slice(0, 10);
      c.description = val(at, 'product_description')[0] || '';
    }
    try { d.cache.put(compKey_(brand, n.id), JSON.stringify(base), DD_CACHE_S); } catch { /* too big to keep */ }
    return { items: base, note: '' };
  } catch (e) { return { items: base, note: 'Amazon could not be read (' + msgOf(e).slice(0, 80) + ') — scored on titles only' }; }
}

/** A competitor's text without its own brand name (never shown to Claude with a brand in it). */
function noBrand_(s: string, brands: string[]): string {
  let t = String(s || '');
  brands.filter(b => b.length >= 2).forEach(b => { t = t.replace(new RegExp('\\b' + b.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'gi'), ''); });
  return t.replace(/\s+/g, ' ').trim();
}

function leaderboard_(ours: number, comps: CompText[], n: DdNiche) {
  const rows = comps.map(c => ({ asin: c.asin, brand: c.brand, juice: ddScore_({ title: c.title, bullets: c.bullets, description: c.description }, n.keywords).total,
    from: c.bullets.length || c.description ? 'title + bullets + description' : 'title only' }));
  rows.sort((a, b) => b.juice - a.juice);
  const rank = 1 + rows.filter(r => r.juice > ours).length;
  return { rank, of: rows.length + 1, best: rows[0] || null, rows: rows.slice(0, 30) };
}

/* ============================== the house style (an APPROVED guide only) ============================== */

/** ai.ts aiStyleFor_'s rule: only the guide the page names (&style=<PRODUCT TYPE>@<its date>) for this product type. */
async function ddStyle_(d: ListingDeps, pt: string, given: unknown): Promise<string> {
  const m = String(given || '').match(/^([A-Z0-9_]+)@(\d{10,15})$/);
  if (!m || !pt || m[1] !== String(pt).toUpperCase()) return '';
  const tab = await lmGet_(d, AI_STYLE_TAB);
  const g = tab && tab.guides && tab.guides[m[1]!];
  if (!g || String(g.at) !== m[2]) return '';
  if (g.text) return String(g.text).slice(0, 3000);
  const x = g.guide || {}, l = (v: J) => ((v || []) as J[]).filter(Boolean).join('; ');
  return ['House style for ' + m[1] + ':', 'Title: ' + (x.title_pattern || '') + ' (' + (x.title_length || '') + ').', 'Size: ' + (x.size_style || '') + '.',
    'Bullets: ' + l(x.bullets) + '.', 'Description: ' + (x.description || '') + '.', 'Always use: ' + l(x.always) + '.', 'Never use: ' + l(x.never) + '.',
    'Our best titles: ' + l(x.examples) + '.'].join('\n').slice(0, 3000);
}

/* ============================== picking the best option per field ============================== */

const clean_ = (v: unknown, n: number) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);
const keepLines_ = (v: unknown, n: number) => String(v == null ? '' : v).replace(/[ \t]+/g, ' ').trim().slice(0, n);

/** The backend search terms: Claude's words, then the plan's, never a title word, each once, ≤ kwMax bytes. */
export function ddKw_(claude: string, plan: string, title: string, brands: string[], kwMax: number): string {
  const ban = new Set(ddTokens_(title).map(w => w.replace(/s$/, '')));
  const brandW = new Set(brands.flatMap(b => ddTokens_(b)));
  const out: string[] = [];
  let bytes = 0;
  for (const w of ddTokens_(claude + ' ' + plan)) {
    const s = w.replace(/s$/, '');
    if (ban.has(s) || brandW.has(w) || /^\d/.test(w) || w === '#') continue;
    ban.add(s);
    const add = Buffer.byteLength(w, 'utf8') + (out.length ? 1 : 0);
    if (bytes + add > kwMax) continue;
    out.push(w); bytes += add;
  }
  return out.join(' ');
}

const errorsIn_ = (checks: DdCheck[], field: string) => checks.some(c => c.level === 'error' && (c.field === field || c.field.startsWith(field)));

/** Per field, the option with the most Ranking Juice whose own checks pass (else the best one, flagged by the final checks). */
function pick_(j: J, n: DdNiche, a: DdAsk, brands: string[], plan: DdPlan) {
  const titles = ((j.titles || []) as J[]).map(x => clean_(x, 200)).filter(Boolean).slice(0, 3);
  const bullets = ((j.bullets || []) as J[]).map(b => (Array.isArray(b) ? b : [b]).map(x => clean_(x, 600)).filter(Boolean)).filter(o => o.length).slice(0, 10);
  const hls = ((Array.isArray(j.highlights) ? j.highlights : [j.highlights]) as J[]).map(x => clean_(x, 600)).filter(Boolean).slice(0, 3);
  const descs = ((Array.isArray(j.descriptions) ? j.descriptions : [j.descriptions || j.description]) as J[]).map(x => keepLines_(x, 2200)).filter(Boolean).slice(0, 2);
  const empty: DdFields = { title: '', highlights: '', bullets: [], description: '', kw: '' };
  const best = (opts: string[], make: (o: string) => Partial<DdFields>, field: string) => {
    const scored = opts.map(o => {
      const f = { ...empty, ...make(o) };
      return { o, juice: ddScore_(f, n.keywords).total, bad: errorsIn_(ddChecks_({ ...f, title: f.title || 'x' }, a.lim, brands), field) };
    });
    scored.sort((x, y) => Number(x.bad) - Number(y.bad) || y.juice - x.juice);
    return scored[0] ? scored[0].o : '';
  };
  const listing: DdFields = {
    title: best(titles, o => ({ title: o }), 'title'),
    highlights: best(hls, o => ({ highlights: o }), 'highlights'),
    bullets: bullets.map(opts => best(opts, o => ({ bullets: [o] }), 'bullet ')),
    description: best(descs, o => ({ description: o }), 'description'),
    kw: '',
  };
  listing.kw = ddKw_(clean_(j.kw, 800), plan.backend, listing.title, brands, a.lim.kwMax);
  return { listing, options: { titles, highlights: hls, bullets, descriptions: descs } };
}

/* ============================== the routes that write and score ============================== */

/** POST lcreate:ddWrite — the whole listing, written by Claude from the niche's keywords, checked, scored and as a flat file. */
export async function ddWrite_(d: ListingDeps, body: J, who: Writer | null): Promise<J> {
  try {
    const got = ddAsk_(body);
    if (!got.ok) return got;
    const a = got.ask, o = a.ours;
    if (o.textile && (!o.productType || !o.colour || !o.size)) return { ok: false, error: 'Type the product type, colour and size first' };
    if (!o.textile && (!o.productType || !o.product)) return { ok: false, error: 'Type the product type and the product name first' };
    if (!d.config.CLAUDE_API_KEY) return { ok: false, error: 'AI not set up yet' };
    const month = await aiMonth_(d);
    if (month.usd >= month.limit) return { ok: false, error: 'Monthly AI limit reached', monthUsd: aiRound_(month.usd), limitUsd: month.limit };
    const nr = await ddNiche_(d, a.niche);
    if (!nr.ok) return { ok: false, error: nr.error };
    const n = nr.niche;
    if (!n.keywords.length) return { ok: false, error: 'This niche has no Master Keyword List keywords yet — dive it in DataDive first.' };
    const brands = brandsOf_(n);
    const plan = planOf_(n, a);
    const comps = await compText_(d, a.brand, n);
    const b = body || {};
    const houseStyle = await ddStyle_(d, o.productType, b.style);
    const facts: J = {
      ours: { ...o, brand: a.label }, titleOrder: aiCut_(b.order, 200), max: a.lim.max, hlMax: a.lim.hlMax, kwMax: a.lim.kwMax,
      words: list_(b.words, 20, 40), avoid: [...a.avoid, ...brands].slice(0, 60), heads: list_(b.heads, 10, 40),
      competitors: comps.items.slice(0, DD_COMP_TEXT).map(c => ({ title: aiCut_(noBrand_(c.title, brands), 160), highlights: '',
        bullets: c.bullets.slice(0, 5).map(x => aiCut_(noBrand_(x, brands), 170)), description: aiCut_(noBrand_(c.description, brands), 300), attributes: '' })),
      facts: { material: aiCut_(b.facts && b.facts.material, 60), care: aiCut_(b.facts && b.facts.care, 160), seats: aiCut_(b.facts && b.facts.seats, 12),
        handBlock: !!(b.facts && b.facts.handBlock), madeInIndia: !!(b.facts && b.facts.madeInIndia), pattern: aiCut_(b.facts && b.facts.pattern, 30),
        brandName: aiCut_(b.facts && b.facts.brandName, 40) },
      datadive: { title: plan.title, highlights: plan.highlights, bullets: plan.bullets, description: plan.description, backend: plan.backend,
        check: plan.check.map(x => x.kw), notOurs: plan.dropped.filter(x => !/another brand/.test(x.why)).map(x => x.kw).slice(0, 30) },
    };
    if (houseStyle) facts.houseStyle = houseStyle;
    const model = d.config.AI_MODEL || 'claude-sonnet-5-5';
    const user = 'TASK: dd_listing\nFACTS: ' + JSON.stringify(facts);
    const system = AI_SYSTEM + '\n' + DD_PROMPT;
    const ck = 'ddw1_' + aiHash_([a.brand, model, user].join('\u0001'));
    let json: J = null, cost = 0, cached = false, used = model;
    const hit = d.cache.get(ck);
    if (hit) { try { const k = JSON.parse(hit); json = k.json; used = k.model; cached = true; } catch { json = null; } }
    if (!json) {
      const reply = await aiClaude_(d, model, DD_TASK, user, undefined, system);
      cost = reply.usage ? aiCost_(reply.model || model, reply.usage) : 0;
      await aiLog_(d, 'lcreate ddWrite', reply.model || model, reply.usage, cost, a.brand, 'page (' + a.brand + ' niche ' + a.niche + ')', reply.ok, reply.ok ? 'ok' : reply.reason, who && who.email);
      if (!reply.ok) { const now = await aiMonth_(d); return { ok: false, error: reply.reason, costUsd: aiRound_(cost), monthUsd: aiRound_(now.usd), limitUsd: now.limit }; }
      json = reply.json; used = reply.model || model;
      try { d.cache.put(ck, JSON.stringify({ json, model: used }), AI_CACHE_S); } catch { /* too big to keep */ }
    }
    const now = await aiMonth_(d);
    const picked = pick_(json, n, a, brands, plan);
    if (!picked.listing.title || !picked.listing.bullets.length) return { ok: false, error: 'The AI gave no titles or no bullets', costUsd: aiRound_(cost), monthUsd: aiRound_(now.usd), limitUsd: now.limit };
    const out = scoreAll_(picked.listing, n, a, brands, comps);
    return { ok: true, niche: nicheOut_(n, b.nicheLabel), plan, listing: picked.listing, options: picked.options, ...out,
      dropped: list_(json.dropped, 40, 120), why: clean_(json.why, 300), compText: comps.note, warnings: n.warnings,
      model: used, cached, costUsd: aiRound_(cost), monthUsd: aiRound_(now.usd), limitUsd: now.limit };
  } catch (err) {
    return { ok: false, error: 'The DataDive listing failed: ' + msgOf(err).slice(0, 200) };
  }
}

function scoreAll_(f: DdFields, n: DdNiche, a: DdAsk, brands: string[], comps: { items: CompText[] }) {
  const score = ddScore_(f, n.keywords, n.roots);
  return {
    score: { ...score, rows: score.rows.slice(0, 80) },
    leaderboard: leaderboard_(score.total, comps.items, n),
    checks: ddChecks_(f, a.lim, brands),
    flat: ddFlat_(f, { brand: a.ours.brand || a.label, productType: a.ours.productType }),
  };
}

/** POST lcreate:ddScore — the person's edited text scored again (no AI). Competitors are scored on DataDive's titles plus any
 *  text already read in this process; no new Amazon read. */
export async function ddScoreRoute_(d: ListingDeps, body: J): Promise<J> {
  const got = ddAsk_(body);
  if (!got.ok) return got;
  const a = got.ask, b = body || {};
  const f: DdFields = { title: clean_(b.title, 300), highlights: clean_(b.highlights, 600),
    bullets: (Array.isArray(b.bullets) ? b.bullets : []).slice(0, 10).map((x: J) => clean_(x, 800)).filter(Boolean),
    description: keepLines_(b.description, 2500), kw: clean_(b.kw, 800) };
  if (!f.title && !f.bullets.length) return { ok: false, error: 'Nothing to score: give at least a title or a bullet.' };
  const nr = await ddNiche_(d, a.niche);
  if (!nr.ok) return { ok: false, error: nr.error };
  const n = nr.niche;
  const comps = compCached_(d, a.brand, n);
  return { ok: true, niche: nicheOut_(n, b.nicheLabel), ...scoreAll_(f, n, a, brandsOf_(n), comps), compText: comps.note };
}
