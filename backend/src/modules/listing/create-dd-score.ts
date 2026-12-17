/* CREATE LISTING · DATADIVE — THE KEYWORD MATHS (no network, no AI). NEW (10 Dec 2026): not a port, nothing in Apps Script does
 * this. Used by create-dd.ts (the routes).
 *
 *   ddPlan_    which DataDive keyword goes where: title → item highlights → bullets → description → backend search terms.
 *              Branded keywords and keywords that contradict our typed facts (another colour, material, size or pack) are
 *              left out; keywords that need a feature we did not type (memory foam, waterproof, with ties …) are "check".
 *   ddScore_   our copy of DataDive's Ranking Juice: each Master Keyword List keyword scores
 *                  search volume × match credit × field weight, ONCE, in the most important field that uses it.
 *              Match credit (DataDive Help, "What is Ranking Juice?"): exact 1 · plural-only 0.7 · phrase (same order) 0.5 ·
 *              broad (all words, any order) 0.3. Field weight: title 3 · bullets 2 · description 1 (DataDive Help);
 *              item highlights 2.5 is OUR GUESS (DataDive counts them but does not publish the number). Backend search terms
 *              score 0 (DataDive does not score them either); a keyword found only there is "indexed".
 *              The numbers are on OUR scale: compare our listing with competitors scored by this same function, never with
 *              DataDive's own Ranking Juice numbers.
 *   ddChecks_  Amazon's title rules (DataDive's title validator) + our absolute rules (no brand, no restricted claim).
 *   ddFlat_    the finished listing as flat-file columns (item_name, title_differentiation, bullet_point1…, product_description,
 *              generic_keywords) and as a tab-delimited text. */

export interface DdKeyword { kw: string; sv: number; rel: number; origin: string }
export interface DdRoot { root: string; freq: number; bsv: number }
export interface DdFields { title: string; highlights: string; bullets: string[]; description: string; kw: string }
export interface DdOurs {
  brand: string; productType: string; product: string; colour: string; size: string; shape: string; material: string;
  design: string; pack: string; print: string; textile: boolean; features: string[];
}
export interface DdLimits { max: number; hlMax: number; kwMax: number }

export const DD_MATCH = { exact: 1, plural: 0.7, phrase: 0.5, broad: 0.3 } as const;
export const DD_FIELD_X = { title: 3, highlights: 2.5, bullets: 2, description: 1 } as const;
export const DD_FIELDS = ['title', 'highlights', 'bullets', 'description'] as const;
type Field = typeof DD_FIELDS[number];
type MatchName = keyof typeof DD_MATCH;

const STOP = new Set(['for', 'and', 'with', 'the', 'of', 'a', 'an', 'in', 'on', 'to', 'or', 'by', 'at', 'from', 'is', 'it', 'its', '&']);
const COLOURS = new Set(['red', 'blue', 'green', 'yellow', 'pink', 'purple', 'orange', 'black', 'white', 'grey', 'gray', 'beige', 'brown',
  'navy', 'teal', 'ivory', 'cream', 'gold', 'golden', 'silver', 'sage', 'maroon', 'khaki', 'tan', 'turquoise', 'aqua', 'coral', 'mustard',
  'olive', 'burgundy', 'lavender', 'mint', 'peach', 'rust', 'charcoal', 'indigo', 'magenta', 'fuchsia', 'taupe', 'mauve', 'emerald']);
const MATERIALS = new Set(['cotton', 'linen', 'polyester', 'velvet', 'silk', 'wool', 'jute', 'leather', 'vinyl', 'plastic', 'bamboo',
  'microfiber', 'satin', 'burlap', 'canvas', 'lace', 'sherpa', 'fleece', 'rattan', 'wood', 'wooden', 'metal', 'glass', 'ceramic',
  'acrylic', 'nylon', 'denim', 'chenille', 'tapestry', 'corduroy', 'suede', 'muslin', 'terry', 'flannel', 'rubber', 'silicone']);
// a claim we may make only when our typed facts or ticked features say it
const CLAIMS = ['memory foam', 'gel', 'cooling', 'waterproof', 'water resistant', 'outdoor', 'heated', 'orthopedic', 'non slip', 'nonslip',
  'anti slip', 'skid', 'with ties', 'ties', 'zipper', 'zippered', 'removable cover', 'machine washable', 'washable', 'thick', 'thin',
  'tufted', 'reversible', 'insert', 'inserts', 'filled', 'stain resistant', 'wrinkle free', 'fade resistant', 'handmade', 'organic'];
const FOREIGN = new Set(['para', 'de', 'del', 'la', 'las', 'los', 'el', 'con', 'sillas', 'silla', 'cojines', 'cojin', 'mesa', 'cocina',
  'comedor', 'manteles', 'mantel', 'almohadas', 'cortinas', 'servilletas', 'cubre', 'juego']);
const FOREIGN_STOP = new Set(['de', 'del', 'la', 'las', 'los', 'el', 'con']);
// our absolute rules (ai-prompts.ts rules 3 and 4) and Amazon's title rules
const RESTRICTED = ['organic', 'eco friendly', 'eco-friendly', 'non toxic', 'non-toxic', 'antibacterial', 'antimicrobial', 'hypoallergenic',
  'chemical free', 'chemical-free', 'sustainable', 'biodegradable', 'fda', 'certified', '#1', 'best seller', 'bestseller', 'best',
  'guaranteed', 'cures', 'prevents', 'black friday', 'cyber monday', 'prime day', 'deal', 'sale', 'discount', 'clearance', '% off',
  'free shipping', 'cheap'];
const NUMBER_WORDS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'twelve'];
const OUR_BRANDS = ['ridhi', 'cpc', 'cotton print club', 'whimsical corner'];
// (17 Dec 2026) the same lists for the search terms from DataDive (st-dd-terms.ts): one set of word rules, not two
export { STOP as DD_STOP, CLAIMS as DD_CLAIMS, FOREIGN as DD_FOREIGN, FOREIGN_STOP as DD_FOREIGN_STOP, RESTRICTED as DD_RESTRICTED, OUR_BRANDS as DD_OUR_BRANDS };

/** A keyword's value, highest first: search volume × (0.5 + relevancy), relevancy as a 0–1 share. The plan (ddPlan_) and the
 *  search terms from DataDive (st-dd-terms.ts) rank with this one number, so they agree. */
export const ddValue_ = (k: Pick<DdKeyword, 'sv' | 'rel'>): number => k.sv * (0.5 + Math.min(1, Math.max(0, k.rel)));

/* ============================== words ============================== */

/** Lower case words: letters and digits; "16 x 15" → "16x15"; a decimal point kept inside a number. */
export function ddTokens_(s: unknown): string[] {
  return String(s == null ? '' : s).toLowerCase().replace(/['’]/g, '')
    .replace(/(\d)\s*[x×*]\s*(?=\d)/g, '$1x').replace(/(\d)\s*("|inch|inches|in\b)/g, '$1 inch')
    .replace(/[^a-z0-9.%#]+/g, ' ').replace(/(^|[^0-9])\.|\.(?![0-9])/g, '$1 ').split(' ').filter(Boolean);
}

/** One word in the singular (Amazon's "plural" match): cushions → cushion, covers → cover, dishes → dish, pillows → pillow. */
export function ddSing_(w: string): string {
  if (w.length <= 3 || /\d/.test(w)) return w;
  if (/ies$/.test(w) && w.length > 4) return w.slice(0, -3) + 'y';
  if (/(ss|us|is)$/.test(w)) return w;
  if (/(sh|ch|x|z|ss)es$/.test(w)) return w.slice(0, -2);
  if (/s$/.test(w)) return w.slice(0, -1);
  return w;
}
const content_ = (ws: string[]) => ws.filter(w => !STOP.has(w));

/** A field read once for matching: its words, their singulars, and the content singulars as a set. "#" marks a boundary
 *  (between two bullets): no exact or phrase match runs across it. */
export interface Prepared { t: string[]; s: string[]; c: string[]; set: Set<string> }
export function ddPrep_(parts: string | string[]): Prepared {
  const t: string[] = [];
  (Array.isArray(parts) ? parts : [parts]).forEach((p, i) => { if (i) t.push('#'); t.push(...ddTokens_(p).filter(w => w !== '#')); });
  const s = t.map(ddSing_);
  const c = s.filter(w => !STOP.has(w));
  return { t, s, c, set: new Set(c.filter(w => w !== '#')) };
}

function contig_(k: string[], t: string[]): boolean {
  outer: for (let i = 0; i + k.length <= t.length; i++) {
    for (let j = 0; j < k.length; j++) if (t[i + j] !== k[j]) continue outer;
    return true;
  }
  return false;
}
// the keyword's words in the same order, with at most a few other words between, inside one part (never across "#")
function inOrder_(k: string[], t: string[]): boolean {
  const room = k.length * 2 + 2;
  for (let i = 0; i < t.length; i++) {
    if (t[i] !== k[0]) continue;
    let j = 1;
    for (let n = i + 1; n < t.length && n - i < room && j < k.length; n++) {
      if (t[n] === '#') break;
      if (t[n] === k[j]) j++;
    }
    if (j === k.length) return true;
  }
  return false;
}

/** How a keyword is found in a field: 'exact' | 'plural' | 'phrase' | 'broad' | '' (not found). */
export function ddMatch_(kw: string, f: Prepared): MatchName | '' {
  const k = ddTokens_(kw);
  if (!k.length || !f.t.length) return '';
  if (contig_(k, f.t)) return 'exact';
  const ks = k.map(ddSing_);
  if (contig_(ks, f.s)) return 'plural';
  const kc = content_(ks);
  if (!kc.length) return '';
  if (kc.length > 1 && inOrder_(kc, f.c)) return 'phrase';
  if (kc.every(w => f.set.has(w))) return kc.length === 1 ? 'plural' : 'broad';   // a one-word keyword present = only its form differs
  return '';
}

/* ============================== the plan ============================== */

export interface DdPlanOpts extends DdLimits { brands: string[]; ours: DdOurs; avoid: string[] }
export interface DdPlanItem { kw: string; sv: number }
export interface DdPlan {
  title: DdPlanItem[]; highlights: DdPlanItem[]; bullets: DdPlanItem[]; description: DdPlanItem[]; backend: string;
  check: DdPlanItem[]; dropped: { kw: string; sv: number; why: string }[]; used: number; of: number;
}

const phraseIn_ = (phrase: string[], ws: string[]) => phrase.length > 0 && contig_(phrase, ws);
const numbersOf_ = (s: string) => (String(s || '').toLowerCase().match(/\d+(\.\d+)?/g) || []);

/** Why a keyword is not for us: a competitor's brand, a word the person said never to use, or a fact that is not ours.
 *  '' = fine; 'check:' + the claim = usable only when our facts say it. */
export function ddWhyNot_(kw: string, o: DdPlanOpts): string {
  const t = ddTokens_(kw), s = t.map(ddSing_);
  for (const b of o.brands) {
    const bt = ddTokens_(b);
    if (bt.length && !OUR_BRANDS.includes(bt.join(' ')) && phraseIn_(bt, t)) return 'another brand (' + b + ')';
  }
  for (const a of o.avoid) { const at = ddTokens_(a).map(ddSing_); if (phraseIn_(at, s)) return 'never use "' + a + '"'; }
  const ours = o.ours;
  const ourWords = new Set(ddTokens_([ours.colour, ours.material, ours.design, ours.product, ours.productType, ours.print, ...ours.features].join(' ')).map(ddSing_));
  if (ours.colour) { const c = s.find(w => COLOURS.has(w) && !ourWords.has(w)); if (c) return 'colour "' + c + '" is not ours'; }
  if (ours.material) { const m = s.find(w => MATERIALS.has(w) && !ourWords.has(w)); if (m) return 'material "' + m + '" is not ours'; }
  const allowed = new Set([...numbersOf_(ours.size), ...numbersOf_(ours.pack)]);
  const nums = t.flatMap(w => numbersOf_(w));
  if (nums.length && (ours.size || ours.pack)) { const n = nums.find(x => !allowed.has(x)); if (n) return 'number ' + n + ' is not our size or pack'; }
  const feats = ' ' + ddTokens_(ours.features.join(' ') + ' ' + ours.material + ' ' + ours.product).join(' ') + ' ';
  const joined = ' ' + t.join(' ') + ' ';
  for (const c of CLAIMS) if (joined.includes(' ' + c + ' ') && !feats.includes(' ' + c + ' ')) return 'check:' + c;
  return '';
}

const isForeign_ = (kw: string) => ddTokens_(kw).some(w => FOREIGN.has(w));

/** Our own fixed title words (brand, colour, print, shape, product, size) — the plan's title budget is what is left. */
export function ddFixed_(o: DdOurs): string[] {
  return [o.brand, o.colour, o.textile ? (o.print || 'Hand Block Print') : '', o.textile ? o.shape : '', o.product || o.productType,
    o.size ? o.size + (o.textile && !/[a-z]/i.test(o.size) ? ' Inch' : '') : '', o.pack].map(x => String(x || '').trim()).filter(Boolean);
}

/** Which keyword goes where. The highest value first: search volume × (0.5 + relevancy), relevancy as a 0–1 share. */
export function ddPlan_(kws: DdKeyword[], o: DdPlanOpts): DdPlan {
  const dropped: DdPlan['dropped'] = [], check: DdPlanItem[] = [], foreign: DdPlanItem[] = [];
  const good: (DdPlanItem & { v: number })[] = [];
  const seen = new Set<string>();
  for (const k of kws) {
    const key = ddTokens_(k.kw).join(' ');
    if (!key || seen.has(key)) continue;
    seen.add(key);
    const why = ddWhyNot_(k.kw, o);
    const item = { kw: k.kw, sv: k.sv };
    if (why.startsWith('check:')) { check.push(item); continue; }
    if (why) { dropped.push({ ...item, why }); continue; }
    if (isForeign_(k.kw)) { foreign.push(item); continue; }
    good.push({ ...item, v: ddValue_(k) });
  }
  good.sort((a, b) => b.v - a.v);
  const fixed = ddFixed_(o.ours);
  const fixedWords = new Set(ddTokens_(fixed.join(' ')).map(ddSing_));
  const covered = (kw: string, words: Set<string>) => content_(ddTokens_(kw).map(ddSing_)).every(w => words.has(w));
  const take = (from: typeof good, n: number, budget: number, words: Set<string>, notWords?: Set<string>) => {
    const out: DdPlanItem[] = [];
    let left = budget;
    for (const k of from) {
      if (out.length >= n) break;
      const ws = content_(ddTokens_(k.kw).map(ddSing_));
      if (notWords && ws.some(w => notWords.has(w))) continue;
      const fresh = ws.filter(w => !words.has(w));
      const cost = fresh.reduce((a, w) => a + w.length + 1, 0);
      if (cost > left) continue;
      left -= cost;
      fresh.forEach(w => words.add(w));
      out.push({ kw: k.kw, sv: k.sv });
    }
    return out;
  };
  // the title: what is left after our own fixed words, at most 4 phrases
  const fixedLen = fixed.join(' ').length;
  const titleWords = new Set(fixedWords);
  const title = take(good, 4, Math.max(0, o.max - fixedLen - 1), titleWords);
  const used = new Set(title.map(x => x.kw));
  let rest = good.filter(k => !used.has(k.kw) && !covered(k.kw, titleWords));
  // item highlights: never a word of the title (our house rule)
  const highlights = take(rest, 4, o.hlMax - 20, new Set(), titleWords);
  highlights.forEach(x => used.add(x.kw));
  // few whole phrases left without a title word: the best single words that are not in the title (their searches summed)
  if (highlights.length < 2) {
    const sum: Record<string, number> = {};
    rest.forEach(k => content_(ddTokens_(k.kw)).forEach(w => {
      if (!titleWords.has(ddSing_(w)) && !/\d/.test(w) && !FOREIGN.has(w) && w.length > 2) sum[w] = (sum[w] || 0) + k.sv;
    }));
    Object.keys(sum).sort((a, b) => sum[b]! - sum[a]!).slice(0, 10 - highlights.length).forEach(w => highlights.push({ kw: w, sv: sum[w]! }));
  }
  rest = rest.filter(k => !used.has(k.kw));
  const bullets = rest.slice(0, 15).map(k => ({ kw: k.kw, sv: k.sv }));
  const description = rest.slice(15, 25).map(k => ({ kw: k.kw, sv: k.sv }));
  // backend search terms: words of the keywords still left (then the foreign ones), never a title word, each once, ≤ kwMax bytes
  const brandWords = new Set(o.brands.flatMap(b => ddTokens_(b)));
  const bwords: string[] = [];
  const bseen = new Set<string>(titleWords);
  let bytes = 0;
  for (const k of [...rest.slice(25), ...rest.slice(0, 25), ...foreign]) {
    for (const w of ddTokens_(k.kw)) {
      const sw = ddSing_(w);
      if (STOP.has(w) || FOREIGN_STOP.has(w) || bseen.has(sw) || brandWords.has(w) || /^\d/.test(w)) continue;
      const add = Buffer.byteLength(w, 'utf8') + (bwords.length ? 1 : 0);
      if (bytes + add > o.kwMax) continue;
      bseen.add(sw); bwords.push(w); bytes += add;
    }
  }
  return { title, highlights, bullets, description, backend: bwords.join(' '), check: check.slice(0, 25), dropped: dropped.slice(0, 60),
    used: good.length + foreign.length, of: kws.length };
}

/* ============================== the score ============================== */

export interface DdScoreRow { kw: string; sv: number; field: Field | 'backend' | ''; match: MatchName | ''; juice: number }
export interface DdScore {
  total: number; title: number; highlights: number; bullets: number; description: number;
  exacts: number; exactsPct: number; svPct: number; rootsUsed: number; rootsOf: number; rows: DdScoreRow[];
}

/** Our Ranking Juice for one listing against the niche's keywords (see the top of this file). */
export function ddScore_(f: Partial<DdFields>, kws: DdKeyword[], roots: DdRoot[] = []): DdScore {
  const parts: Record<Field, Prepared> = {
    title: ddPrep_(f.title || ''), highlights: ddPrep_(f.highlights || ''), bullets: ddPrep_(f.bullets || []), description: ddPrep_(f.description || ''),
  };
  const back = ddPrep_(f.kw || '');
  const by: Record<Field, number> = { title: 0, highlights: 0, bullets: 0, description: 0 };
  const rows: DdScoreRow[] = [];
  let total = 0, exacts = 0, svAll = 0, svHit = 0;
  for (const k of kws) {
    svAll += k.sv;
    let row: DdScoreRow = { kw: k.kw, sv: k.sv, field: '', match: '', juice: 0 };
    for (const fl of DD_FIELDS) {                     // the most important field that uses it, once
      const m = ddMatch_(k.kw, parts[fl]);
      if (!m) continue;
      const juice = k.sv * DD_MATCH[m] * DD_FIELD_X[fl];
      row = { kw: k.kw, sv: k.sv, field: fl, match: m, juice: Math.round(juice) };
      by[fl] += juice; total += juice;
      if (m === 'exact' || m === 'plural') { exacts++; svHit += k.sv; }
      break;
    }
    if (!row.field && ddMatch_(k.kw, back)) row.field = 'backend';
    rows.push(row);
  }
  const visible = new Set([...parts.title.set, ...parts.highlights.set, ...parts.bullets.set, ...parts.description.set]);
  const multi = roots.filter(r => content_(ddTokens_(r.root)).length >= 2);
  const rootsUsed = multi.filter(r => content_(ddTokens_(r.root).map(ddSing_)).every(w => visible.has(w))).length;
  const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : 0);
  return { total: Math.round(total), title: Math.round(by.title), highlights: Math.round(by.highlights), bullets: Math.round(by.bullets),
    description: Math.round(by.description), exacts, exactsPct: pct(exacts, kws.length), svPct: pct(svHit, svAll), rootsUsed, rootsOf: multi.length,
    rows: rows.sort((a, b) => b.juice - a.juice || b.sv - a.sv) };
}

/* ============================== the checks ============================== */

export interface DdCheck { field: string; level: 'error' | 'warn'; text: string }

export function ddChecks_(f: DdFields, lim: DdLimits, brands: string[]): DdCheck[] {
  const out: DdCheck[] = [];
  const add = (field: string, level: DdCheck['level'], text: string) => out.push({ field, level, text });
  const t = f.title || '';
  if (!t.trim()) add('title', 'error', 'No title.');
  if (t.length > lim.max) add('title', 'error', 'Title is ' + t.length + ' characters; the limit is ' + lim.max + '.');
  const sym = t.match(/[!$?{}^~<>*]/g);
  if (sym) add('title', 'error', 'Title has special symbols: ' + [...new Set(sym)].join(' ') + '.');
  const counts: Record<string, number> = {};
  ddTokens_(t).forEach(w => { if (!STOP.has(w) && !/^\d/.test(w)) counts[w] = (counts[w] || 0) + 1; });
  Object.keys(counts).filter(w => counts[w]! > 2).forEach(w => add('title', 'error', '"' + w + '" is in the title ' + counts[w] + ' times (at most 2).'));
  const tw = ddTokens_(t);
  NUMBER_WORDS.filter(n => tw.includes(n)).forEach(n => add('title', 'warn', 'Write "' + n + '" as a number.'));
  if ((f.highlights || '').length > lim.hlMax) add('highlights', 'error', 'Item highlights are ' + f.highlights.length + ' characters; the limit is ' + lim.hlMax + '.');
  (f.bullets || []).forEach((b, i) => { if (b.length > 500) add('bullet ' + (i + 1), 'error', 'Bullet ' + (i + 1) + ' is ' + b.length + ' characters (at most 500).'); });
  if ((f.bullets || []).filter(Boolean).length < 5) add('bullets', 'warn', 'Fewer than 5 bullets.');
  if ((f.description || '').length > 2000) add('description', 'error', 'Description is ' + f.description.length + ' characters (at most 2000).');
  const kb = Buffer.byteLength(f.kw || '', 'utf8');
  if (kb > lim.kwMax) add('kw', 'error', 'Search terms are ' + kb + ' bytes; the limit is ' + lim.kwMax + '.');
  const fields: [string, string][] = [['title', t], ['highlights', f.highlights || ''], ['bullets', (f.bullets || []).join(' # ')], ['description', f.description || ''], ['kw', f.kw || '']];
  for (const [name, text] of fields) {
    const words = ' ' + ddTokens_(text).join(' ') + ' ';
    const low = ' ' + String(text).toLowerCase() + ' ';
    const bad = RESTRICTED.filter(r => (/^[a-z ]+$/.test(r) ? words.includes(' ' + r + ' ') : low.includes(r)));
    if (bad.length) add(name, 'error', 'Restricted words: ' + bad.join(', ') + '.');
    const br = brands.filter(b => { const bt = ddTokens_(b); return bt.length && !OUR_BRANDS.includes(bt.join(' ')) && words.includes(' ' + bt.join(' ') + ' '); });
    if (br.length) add(name, 'error', 'Names another brand: ' + br.join(', ') + '.');
    if (/\p{Extended_Pictographic}/u.test(text)) add(name, 'error', 'Has an emoji.');
  }
  return out;
}

/* ============================== the flat file ============================== */

export interface DdFlat { columns: string[]; row: string[]; tsv: string; attributes: Record<string, unknown> }

/** The listing as flat-file columns. The variation rows (colours × sizes) and Amazon's own template stay Create Listing's
 *  flat-file card's job on the page: this is the text every row starts from. */
export function ddFlat_(f: DdFields, o: { brand: string; productType: string }): DdFlat {
  const bl = (f.bullets || []).filter(Boolean);
  const columns = ['feed_product_type', 'brand_name', 'item_name', 'title_differentiation', ...bl.map((_, i) => 'bullet_point' + (i + 1)), 'product_description', 'generic_keywords'];
  const row = [o.productType.toLowerCase(), o.brand, f.title, f.highlights, ...bl, f.description, f.kw];
  const cell = (v: string) => String(v == null ? '' : v).replace(/\t/g, ' ').replace(/\r?\n/g, ' ').trim();
  return {
    columns, row,
    tsv: columns.join('\t') + '\n' + row.map(cell).join('\t') + '\n',
    attributes: { item_name: f.title, title_differentiation: f.highlights, bullet_point: bl, product_description: f.description, generic_keyword: f.kw },
  };
}
