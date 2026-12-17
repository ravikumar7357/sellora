/* SEARCH TERMS FROM DATADIVE — THE MATHS (no network, no AI). NEW (17 Dec 2026), not a port: nothing in Apps Script does this.
 * Used by st-dd.ts (the routes) and st-dd-hand.ts (`sellora keywords`). The word rules are Create Listing · DataDive's own
 * (create-dd-score.ts) — one set, not two.
 *
 *   stBytes_   bytes as Amazon and Listing Rules count them (listing-rules.js lrKwBytes): the words' UTF-8 bytes; spaces and
 *              ; , . do not count. The limit is "less than 250": 249 (Listing Rules' keyword_bytes max).
 *   stKeep_    our protected words found in TODAY's search terms — our brand names and the hand-block-print words
 *              (listing-rules.js LR_KW_OURS, LR_SW_IDENTITY) — kept ONE time each, even when the title has them (the house rule
 *              the ✨ AI prompt and lrSuggestWords already follow).
 *   stTerms_   the search terms from a niche's Master Keyword List:
 *                1. highest value first: search volume × (0.5 + relevancy) — ddValue_, the same order as ddPlan_ (English, then
 *                   the Spanish keywords, as ddPlan_);
 *                2. only keywords true for our product (ddWhyNot_): no other brand (the niche's competitors' brands + the
 *                   brands the team watches + `avoid`), no colour / material / size / pack that is not ours, no restricted
 *                   word; a claim our own text does not make (memory foam, waterproof …) is held back;
 *                3. never a word of the title or the bullets (singular = plural), never a word twice, no joining word, no
 *                   number, no ASIN;
 *                4. whole keywords only (the words it adds), while they fit in kwMax bytes; one that does not fit is left
 *                   out and a smaller one after it may still fit.
 *              Everything not used is listed with WHY.
 *   stCheck_   Listing Health's "Search terms vs DataDive": the niche's top N keywords true for us that have a word in none
 *              of the title, bullets or search terms (missing), and the bytes the search terms waste (a word the title or
 *              bullets already have, a word said twice, another brand's name, a joining word). Fails at `missing` or more
 *              missing keywords, or `waste` or more wasted bytes (Listing Rules' params; defaults 15 / 3 / 20). */
import {
  DD_CLAIMS, DD_FOREIGN, DD_FOREIGN_STOP, DD_OUR_BRANDS, DD_RESTRICTED, DD_STOP, ddSing_, ddTokens_, ddValue_, ddWhyNot_,
  type DdKeyword, type DdOurs,
} from './create-dd-score.ts';

export const ST_KW_MAX = 249;
/** listing-rules.js LR_KW_OURS — our brands: kept once in the search terms. */
export const ST_OUR_BRANDS = ['Ridhi', 'Whimsical Corner', 'CPC', 'Cotton Print Club'];
/** listing-rules.js LR_SW_IDENTITY — the important words: kept once when today's search terms have them. */
export const ST_IDENTITY = ['hand block print', 'hand block printed', 'handblockprint', 'handblockprinted', 'block print', 'block printed', 'blockprint',
  'blockprinted', 'hand printed', 'handprinted', 'hand print', 'handmade', 'hand made', 'hand', 'block'];
/** kw-win.js KW_FOCUS + kwOthers' fixed name — the other brands the team watches (the page sends its longer list as `avoid`). */
export const ST_OTHER_BRANDS = ['Angry Orange', 'Etopia', 'Maison', "Maison d' Hermine"];
export const ST_CHECK_DEF = { top: 15, missing: 3, waste: 20 } as const;

/** Bytes as Amazon counts them: the words only (spaces and ; , . do not count), UTF-8. */
export const stBytes_ = (text: unknown): number => Buffer.byteLength(String(text == null ? '' : text).replace(/[\s;,.]+/g, ''), 'utf8');

const key_ = (w: string) => ddSing_(w);
const isNum_ = (w: string) => /^\d/.test(w);
const isAsin_ = (w: string) => /^b0[a-z0-9]{8}$/.test(w);
const joining_ = (w: string) => DD_STOP.has(w) || DD_FOREIGN_STOP.has(w) || w === '#';
const contig_ = (k: string[], t: string[], at: number) => k.length > 0 && at + k.length <= t.length && k.every((w, j) => t[at + j] === w);

/** Our protected words in today's search terms, in their order, each once (a phrase keeps its words: hand block print). */
export function stKeep_(now: unknown): string[] {
  const t = ddTokens_(now).filter(w => w !== '#');
  const phrases = [...ST_OUR_BRANDS, ...ST_IDENTITY].map(p => ddTokens_(p)).filter(p => p.length).sort((a, b) => b.length - a.length);
  const out: string[] = [], seen = new Set<string>();
  for (let i = 0; i < t.length;) {
    const p = phrases.find(x => contig_(x, t, i));
    if (!p) { i++; continue; }
    p.forEach(w => { if (!seen.has(key_(w))) { seen.add(key_(w)); out.push(w); } });
    i += p.length;
  }
  return out;
}

/** The claims (create-dd-score.ts CLAIMS) our own text makes: they are true of ours, so keywords with them may be used. */
export function stClaimsIn_(text: unknown): string[] {
  const j = ' ' + ddTokens_(text).join(' ') + ' ';
  return DD_CLAIMS.filter(c => j.includes(' ' + c + ' '));
}

/** Our facts as ddWhyNot_ reads them, from what Sellora knows of a listing (any part may be empty: that check is then skipped). */
export function stOurs_(f: { brand?: string; productType?: string; product?: string; colour?: string; size?: string; material?: string; shape?: string;
  design?: string; pack?: string; text?: string; features?: string[] }): DdOurs {
  const s = (v: unknown, n: number) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);
  return { brand: s(f.brand, 40), productType: s(f.productType, 60), product: s(f.product, 80), colour: s(f.colour, 60), size: s(f.size, 40),
    shape: s(f.shape, 30), material: s(f.material, 60), design: s(f.design, 60), pack: s(f.pack, 40), print: '', textile: true,
    features: [...new Set([...(f.features || []).map(x => s(x, 60)).filter(Boolean), ...stClaimsIn_(f.text)])].slice(0, 30) };
}

/** A restricted word (our absolute rules / Amazon's) in a keyword, or ''. The same test as ddChecks_. */
function restricted_(kw: string): string {
  const words = ' ' + ddTokens_(kw).join(' ') + ' ', low = ' ' + kw.toLowerCase() + ' ';
  return DD_RESTRICTED.find(r => (/^[a-z ]+$/.test(r) ? words.includes(' ' + r + ' ') : low.includes(r))) || '';
}

const isForeign_ = (kw: string) => ddTokens_(kw).some(w => DD_FOREIGN.has(w));

export interface StOpts {
  title: string; bullets: string[];
  /** today's search terms (their protected words are kept once) */
  now?: string;
  ours: DdOurs;
  /** other brands: the niche's competitors' brands (ST_OTHER_BRANDS is added here) */
  brands: string[];
  avoid?: string[];
  /** more words to keep first (the page's own protected list) */
  keep?: string[];
  kwMax?: number;
}
export interface StUsed { kw: string; sv: number; rel: number; value: number; words: string[] }
export interface StLeft { kw: string; sv: number; why: string }
export interface StHeld { kw: string; sv: number; claim: string }
export interface StTerms { kw: string; bytes: number; kwMax: number; kept: string[]; used: StUsed[]; left: StLeft[]; held: StHeld[]; of: number }

const clampMax_ = (v: unknown) => Math.min(500, Math.max(50, Math.floor(Number(v)) || ST_KW_MAX));

/** The keywords ranked: one per wording (the first of the same words wins), English by value, then the Spanish ones by value. */
export function stRanked_(kws: DdKeyword[]): DdKeyword[] {
  const seen = new Set<string>(), en: DdKeyword[] = [], es: DdKeyword[] = [];
  for (const k of kws) {
    const kk = ddTokens_(k.kw).join(' ');
    if (!kk || seen.has(kk)) continue;
    seen.add(kk);
    (isForeign_(k.kw) ? es : en).push(k);
  }
  const by = (a: DdKeyword, b: DdKeyword) => ddValue_(b) - ddValue_(a);
  return [...en.sort(by), ...es.sort(by)];
}

/** Why a keyword is not for us ('' = fine; 'check:<claim>' = held back), with the restricted words added. */
function whyNot_(kw: string, o: StOpts, kwMax: number): string {
  const r = restricted_(kw);
  if (r) return 'restricted word "' + r + '"';
  return ddWhyNot_(kw, { brands: [...o.brands, ...ST_OTHER_BRANDS], ours: o.ours, avoid: o.avoid || [], max: 200, hlMax: 125, kwMax });
}

/** THE SEARCH TERMS from a niche's keywords (see the top of this file). */
export function stTerms_(kws: DdKeyword[], o: StOpts): StTerms {
  const kwMax = clampMax_(o.kwMax);
  const inText = new Set(ddTokens_([o.title, ...(o.bullets || [])].join(' # ')).filter(w => !joining_(w)).map(key_));
  const seen = new Set<string>(), out: string[] = [], kept: string[] = [];
  let bytes = 0;
  for (const w of [...stKeep_(o.now), ...(o.keep || []).flatMap(x => ddTokens_(x))]) {
    const k = key_(w);
    if (seen.has(k) || joining_(w) || bytes + stBytes_(w) > kwMax) continue;
    seen.add(k); out.push(w); kept.push(w); bytes += stBytes_(w);
  }
  const used: StUsed[] = [], left: StLeft[] = [], held: StHeld[] = [];
  const ranked = stRanked_(kws);
  for (const k of ranked) {
    const why = whyNot_(k.kw, o, kwMax);
    if (why.startsWith('check:')) { held.push({ kw: k.kw, sv: k.sv, claim: why.slice(6) }); continue; }
    if (why) { left.push({ kw: k.kw, sv: k.sv, why }); continue; }
    const content = ddTokens_(k.kw).filter(w => !joining_(w));
    const words = content.filter(w => !isNum_(w) && !isAsin_(w));
    if (!words.length) { left.push({ kw: k.kw, sv: k.sv, why: 'only a number' }); continue; }
    const fresh: string[] = [], here = new Set<string>();
    for (const w of words) { const kk = key_(w); if (!inText.has(kk) && !seen.has(kk) && !here.has(kk)) { here.add(kk); fresh.push(w); } }
    if (!fresh.length) {
      left.push({ kw: k.kw, sv: k.sv, why: words.every(w => inText.has(key_(w))) ? 'already in the title or bullets' : 'its words are already in the search terms or the title' });
      continue;
    }
    const add = stBytes_(fresh.join(''));
    if (bytes + add > kwMax) { left.push({ kw: k.kw, sv: k.sv, why: 'no room: needs ' + add + ' bytes, ' + (kwMax - bytes) + ' left' }); continue; }
    fresh.forEach(w => seen.add(key_(w)));
    out.push(...fresh); bytes += add;
    used.push({ kw: k.kw, sv: k.sv, rel: k.rel, value: Math.round(ddValue_(k)), words: fresh });
  }
  const kw = out.join(' ');
  return { kw, bytes: stBytes_(kw), kwMax, kept, used, left, held, of: ranked.length };
}

export interface StCheckParams { top: number; missing: number; waste: number }
export interface StWaste { w: string; why: 'in the title or bullets' | 'said twice' | 'another brand' | 'a joining word'; bytes: number }
export interface StCheck {
  top: { kw: string; sv: number }[];
  missing: { kw: string; sv: number; words: string[] }[];
  wasted: { bytes: number; words: StWaste[] };
  bytes: number; fail: boolean; why: string;
}

export const stCheckParams_ = (p: Partial<Record<keyof StCheckParams, unknown>> = {}): StCheckParams => {
  const n = (v: unknown, lo: number, hi: number, def: number) => { const x = Math.floor(Number(v)); return Number.isFinite(x) && x >= lo ? Math.min(hi, x) : def; };
  return { top: n(p.top, 1, 50, ST_CHECK_DEF.top), missing: n(p.missing, 1, 50, ST_CHECK_DEF.missing), waste: n(p.waste, 1, 500, ST_CHECK_DEF.waste) };
};

/** LISTING HEALTH's "Search terms vs DataDive" for one listing (see the top of this file). o.now = its search terms today. */
export function stCheck_(kws: DdKeyword[], o: StOpts, p: StCheckParams = { ...ST_CHECK_DEF }): StCheck {
  const kwMax = clampMax_(o.kwMax);
  const now = String(o.now || '');
  // the top keywords true for us (English only: a Spanish keyword never fails the check)
  const top: { kw: string; sv: number }[] = [];
  for (const k of stRanked_(kws)) {
    if (top.length >= p.top) break;
    if (isForeign_(k.kw) || whyNot_(k.kw, o, kwMax)) continue;
    if (!ddTokens_(k.kw).some(w => !joining_(w) && !isNum_(w))) continue;
    top.push({ kw: k.kw, sv: k.sv });
  }
  const covered = new Set(ddTokens_([o.title, ...(o.bullets || []), now].join(' # ')).map(key_));
  const missing = top.map(k => ({ kw: k.kw, sv: k.sv, words: [...new Set(ddTokens_(k.kw).filter(w => !joining_(w) && !isNum_(w) && !covered.has(key_(w))))] }))
    .filter(k => k.words.length);
  // wasted bytes in today's search terms
  const t = ddTokens_(now).filter(w => w !== '#');
  const inText = new Set(ddTokens_([o.title, ...(o.bullets || [])].join(' # ')).filter(w => !joining_(w)).map(key_));
  const keep = new Set(stKeep_(now).map(key_));
  const brandAt = new Map<number, string>();
  for (const b of [...o.brands, ...ST_OTHER_BRANDS]) {
    const bt = ddTokens_(b);
    if (!bt.length || DD_OUR_BRANDS.includes(bt.join(' '))) continue;
    for (let i = 0; i < t.length; i++) if (contig_(bt, t, i)) bt.forEach((_, j) => brandAt.set(i + j, b));
  }
  const words: StWaste[] = [], said = new Set<string>();
  t.forEach((w, i) => {
    const k = key_(w);
    const why: StWaste['why'] | '' = brandAt.has(i) ? 'another brand' : said.has(k) ? 'said twice' : DD_STOP.has(w) || DD_FOREIGN_STOP.has(w) ? 'a joining word'
      : inText.has(k) && !keep.has(k) ? 'in the title or bullets' : '';
    said.add(k);
    if (why) words.push({ w, why, bytes: stBytes_(w) });
  });
  const wb = words.reduce((a, x) => a + x.bytes, 0);
  const fail = missing.length >= p.missing || wb >= p.waste;
  const parts: string[] = [];
  if (missing.length) parts.push(missing.length + ' of DataDive\'s top ' + top.length + ' keywords missing (' + missing.slice(0, 3).map(m => m.kw).join(', ') + (missing.length > 3 ? ' …' : '') + ')');
  if (wb) {
    const by = (why: StWaste['why']) => words.filter(x => x.why === why).reduce((a, x) => a + x.bytes, 0);
    const bits = (['in the title or bullets', 'said twice', 'another brand', 'a joining word'] as const).map(w => [w, by(w)] as const).filter(([, n]) => n)
      .map(([w, n]) => n + ' ' + (w === 'in the title or bullets' ? 'on title / bullet words' : w === 'said twice' ? 'said twice' : w === 'another brand' ? 'on another brand' : 'on joining words'));
    parts.push(wb + ' bytes wasted (' + bits.join(', ') + ')');
  }
  return { top, missing, wasted: { bytes: wb, words }, bytes: stBytes_(now), fail, why: parts.join('; ') || 'Covers DataDive\'s top ' + top.length + ' keywords; no bytes wasted.' };
}
