/* ✨ AI WRITING — ListingAI.gs ?ai=ask, translated line for line (batch 7c, 7 Dec 2026): aiAsk_ and everything it calls
 * (aiList_, aiListing_, aiSearchWords_, aiSentenceOf_, aiFacts_, aiClaude_, aiParse_, aiShape_, aiData_, aiExamples_,
 * aiPageFacts_, aiShapePage_, aiw*, aiStyleGet_, aiStyleFor_, aiGuideText_, aiStyleListings_, aiCost_, aiPriceNow_, aiMonth_, aiHash_).
 * Caught up to ridhi-apps adbedce8 (9 Dec 2026): mix_rewrite, the mix / features facts, prices in status.
 * The prompt is ai-prompts.ts (AI_SYSTEM, copied character for character); the tasks, models, limits, prices, texts and the
 * answer's shape are the old ones — test/listing-7c-ai.test.ts checks them against the read-only ListingAI.gs.
 *
 *   GET ?ai=ask&task=…&brand=SP|CPC&sku=… (or &asin=…)   one suggestion, as JSON. Never throws: every failure is
 *                                                         { ok: false, reason }.
 *
 * WHAT CHANGES UNDER IT (the answers do not):
 *   The AI log + the month's spend   one sellora.ai_calls row per Claude call (core/db/ai-calls.ts) instead of the "AI log"
 *                                    tab and the AI_USAGE_<yyyyMM> property: this month (SCRIPT_TZ, Asia/Kolkata) = the sum of
 *                                    its rows' usd. Checked BEFORE any call: at or over AI_MONTH_LIMIT_USD (default 50) → no call.
 *   The key                          CLAUDE_API_KEY from the droplet's environment. Sent only to api.anthropic.com in the
 *                                    x-api-key header; never in an answer, a log line or an ai_calls row.
 *   The 6-hour answer cache          the in-process ScriptCache (CacheService's script cache), same key and time.
 *   learn_style                      (batch 12d) the same checks as aiLearnStart_ (key, a learning already running, an
 *                                    empty cache, the budget); then, ONCE the house-style timer is live here (lmAiStyle and
 *                                    lmAiStyleWork in MIRROR_SKIP), it starts the learning (aiStyleNew_) and its first step
 *                                    60 s later through services.kick — the timer `style` (timers/style.ts). Until then it
 *                                    answers LEARN_LATER (the learning still runs in Apps Script). Not in parity.
 * The house-style learning's steps (aiLearnStyle, aiLearnStyleTick, aiStyleWork_): timers/style.ts (batch 12d), with the
 * helpers here (aiStyleListings_, aiStyleState_, aiStyleEstimate_, aiGuideText_, aiStyleNew_, AI_LEARN).
 * Not ported here: ai:plan (POST, Plan my moves), aiTest / aiStatus / aiMixTest / aiTruthTest (editor only). */
import { formatDate, computeDigest, base64EncodeWebSafe, DigestAlgorithm } from '../../core/gas/utilities.ts';
import { urlFetch } from '../../core/gas/url-fetch.ts';
import { startOfDayUtc } from '../../core/lib/time.ts';
import type { Brand } from '../../core/amazon/types.ts';
import type { Query } from '../../core/router/route-key.ts';
import { AI_SYSTEM } from './ai-prompts.ts';
import { listingAuditFrom_, listingKeywords_ } from './optimiser.ts';
import { lmGet_, type J, type ListingDeps } from './plumbing.ts';
import { liveCheck, mirrorSkipOf, naming, type Naming } from '../../core/jobs/live.ts';
import type { PropertyStore } from '../../core/gas/properties.ts';
import type { CacheDocStore } from '../../core/gas/cache-doc.ts';

export const AI_URL = 'https://api.anthropic.com/v1/messages';
export const AI_VERSION = '2023-06-01';
export const AI_BETA_FALLBACK = 'server-side-fallback-2026-07-01';
export const AI_CACHE_S = 6 * 3600;                 // an answer is kept this long (CacheService's maximum)
export const AI_LIMIT_DEF = 50;                     // US dollars a month, when AI_MONTH_LIMIT_USD is not set
export const AI_MAX_TOKENS = 8000;                  // room for adaptive thinking and the answer (non-streaming)
export const AI_PRICE: Record<string, [number, number, number]> = {   // US dollars per million tokens: [input, output, cache read]
  'claude-opus-5-5': [4, 20, 0.20], 'claude-sonnet-5-5': [2, 10, 0.10], 'claude-haiku-5-5': [0.10, 0.50, 0.01],
  'claude-sonnet-5': [2, 10, 0.20], 'claude-opus-5': [5, 25, 0.50], 'claude-opus-4-8': [5, 25, 0.50],
};
export const AI_PRICE_UNKNOWN: [number, number, number] = [5, 25, 0.50];   // a model not in the table: the dearest price
export const AI_STYLE_TAB = 'lmAiStyle', AI_STYLE_WORK = 'lmAiStyleWork', AI_STYLE_STATE = 'AI_STYLE_STATE';
export const AI_STYLE_BATCH = 60;                   // listings Haiku reads per call
export const AI_STYLE_STEP_MS = 4.5 * 60000;        // one step of the learning (Apps Script stops a run at 6 minutes)
export const AI_EST_NOTES = 0.01, AI_EST_GUIDE = 0.06;   // US dollars, a safe guess per call (the budget check before each call)
/** The house-style timer (batch 12d, timers/style.ts): its job and the caches it writes — live when both are in MIRROR_SKIP. */
export const AI_STYLE_JOB = 'style';
export const AI_STYLE_WRITES = [AI_STYLE_TAB, AI_STYLE_WORK] as const;
/** The one-off timer's wait between two steps (aiStyleTrigger_(true): .after(60 * 1000)). */
export const AI_STYLE_NEXT_MS = 60 * 1000;
export const AI_TPL_PARTS = ['brand', 'product', 'shape', 'material', 'size', 'pattern', 'color', 'uses'];
/** The page's answer to learn_style here, until the house-style timer is live here (batch 12d: lmAiStyle, lmAiStyleWork in
 *  MIRROR_SKIP). */
export const LEARN_LATER = 'Learning the house style still runs on the old backend (batch 12)';
const AI_FETCH_TIMEOUT_MS = 5 * 60000;              // Apps Script stops a run at 6 minutes; Node would wait for ever

/* ----- the tasks: which model, how hard it thinks, the JSON it must answer with ----- */
const AI_STR = { type: 'string' };
export const aiObj_ = (props: Record<string, unknown>) => ({ type: 'object', properties: props, required: Object.keys(props), additionalProperties: false });
export interface AiTask { fast: boolean; effort: string; words?: boolean; page?: boolean; style?: boolean; schema: J }
export const AI_TASKS: Record<string, AiTask> = {
  title:         { fast: false, effort: 'medium', words: true,  schema: aiObj_({ title: AI_STR, why: AI_STR }) },
  bullets:       { fast: false, effort: 'medium', words: true,  schema: aiObj_({ bullets: { type: 'array', items: AI_STR }, why: AI_STR }) },
  description:   { fast: false, effort: 'medium', words: true,  schema: aiObj_({ description: AI_STR, why: AI_STR }) },
  kw:            { fast: false, effort: 'medium', words: true,  schema: aiObj_({ kw: AI_STR, why: AI_STR }) },
  season:        { fast: false, effort: 'medium', words: true,  schema: aiObj_({ text: AI_STR, why: AI_STR }) },
  aplus_text:    { fast: false, effort: 'medium', words: true,  schema: aiObj_({ headline: AI_STR, blocks: { type: 'array', items: aiObj_({ heading: AI_STR, body: AI_STR }) }, why: AI_STR }) },
  ip_rewrite:    { fast: true,  effort: 'low',    words: false, schema: aiObj_({ sentence: AI_STR, why: AI_STR }) },
  error_explain: { fast: true,  effort: 'low',    words: false, schema: aiObj_({ plain: AI_STR, fix: AI_STR, screen: AI_STR }) },
  image_check:   { fast: false, effort: 'low',    words: false, schema: aiObj_({ white_background: { type: 'boolean' }, text_or_watermark: { type: 'boolean' },
                    fill_pct: { type: 'number' }, fills_frame: { type: 'boolean' }, pass: { type: 'boolean' }, notes: AI_STR }) },
};
// PART 2: page tasks (facts from &d=)
AI_TASKS.fix_first = { fast: true, effort: 'low', page: true, schema: aiObj_({ items: { type: 'array', items: aiObj_({ sku: AI_STR, line: AI_STR }) }, why: AI_STR }) };
AI_TASKS.title_template = { fast: false, effort: 'medium', page: true, style: true, schema: aiObj_({ template: AI_STR, why: AI_STR }) };
AI_TASKS.bsr_why = { fast: true, effort: 'low', page: true, schema: aiObj_({ summary: AI_STR, reasons: { type: 'array', items: AI_STR }, missing: { type: 'array', items: AI_STR }, why: AI_STR }) };
AI_TASKS.category_suggest = { fast: false, effort: 'low', page: true, schema: aiObj_({ id: AI_STR, reason: AI_STR, why: AI_STR }) };
AI_TASKS.change_result = { fast: true, effort: 'low', page: true, schema: aiObj_({ verdict: { type: 'string', enum: ['better', 'worse', 'no change', 'not enough data yet'] }, line: AI_STR, why: AI_STR }) };
AI_TASKS.bundle_ideas = { fast: true, effort: 'low', page: true, schema: aiObj_({ pairs: { type: 'array', items: aiObj_({ a: AI_STR, b: AI_STR, why: AI_STR }) }, others: { type: 'array', items: aiObj_({ asin: AI_STR, why: AI_STR }) }, why: AI_STR }) };
AI_TASKS.new_listing = { fast: false, effort: 'medium', page: true, style: true, schema: aiObj_({ titles: { type: 'array', items: AI_STR }, bullets: { type: 'array', items: { type: 'array', items: AI_STR } },
  highlights: { type: 'array', items: AI_STR }, descriptions: { type: 'array', items: AI_STR }, kw: AI_STR, why: AI_STR }) };
// Create Listing — THE MIX (9 Dec 2026): the page's sentences that came out too close to a competitor's, rewritten in new words (one small
// question, the fast model) — { items: [{ id, text }] } with the ids sent; the page checks each again and uses its own rules' if still close
AI_TASKS.mix_rewrite = { fast: true, effort: 'low', page: true, schema: aiObj_({ items: { type: 'array', items: aiObj_({ id: AI_STR, text: AI_STR }) }, why: AI_STR }) };
AI_TASKS.follow_family = { fast: false, effort: 'medium', page: true, schema: aiObj_({ title: AI_STR, bullets: { type: 'array', items: { type: 'array', items: AI_STR } }, descriptions: { type: 'array', items: AI_STR }, kw: AI_STR,
  highlights: { type: 'array', items: AI_STR }, why: AI_STR }) };
// the writing tasks that follow an approved house style guide
['title', 'bullets', 'description', 'kw', 'season', 'aplus_text', 'ip_rewrite'].forEach(t => { AI_TASKS[t]!.style = true; });

const has = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);
const msgOf = (e: unknown) => String((e as Error)?.message || e);

/* ============================== the route ============================== */

/** ?ai=ask — one suggestion, as JSON. Never throws: every failure is { ok: false, reason }. */
export async function aiAsk_(d: ListingDeps, p: Query): Promise<J> {
  try {
    p = p || {};
    const task = String(p.task || '');
    let def: AiTask | null = has(AI_TASKS, task) ? AI_TASKS[task]! : null;
    if (task === 'style_notes' || task === 'style_guide') def = null;          // the learning's own steps: never from the page
    if (!def && task !== 'status' && task !== 'style_get' && task !== 'learn_style') return { ok: false, reason: 'Unknown AI task "' + task.slice(0, 30) + '"' };
    // the one cheap status call (no Claude call): is the key set, and this month's spend
    // (9 Dec 2026) + the models' prices, for the page's "about $0.06" before a mix
    if (task === 'status') { const st = await aiMonth_(d); return { ok: true, ready: !!d.config.CLAUDE_API_KEY, monthUsd: aiRound_(st.usd), limitUsd: st.limit, tasks: Object.keys(AI_TASKS), price: aiPriceNow_(d) }; }
    if (task === 'style_get') return await aiStyleGet_(d);
    if (task === 'learn_style') return await aiLearnStart_(d, String(p.by || '').slice(0, 80));
    const brand: Brand = String(p.brand || '').toUpperCase() === 'CPC' ? 'CPC' : 'SP';
    const sku = String(p.sku || '').trim();
    const asin = String(p.asin || '').trim().toUpperCase();
    if (sku && !/^[A-Za-z0-9._\-/ ]{1,60}$/.test(sku)) return { ok: false, reason: 'That SKU is not one Sellora sends' };
    if (asin && !/^[A-Z0-9]{10}$/.test(asin)) return { ok: false, reason: 'That ASIN is not one Sellora sends' };
    if (!sku && !asin && !def!.page) return { ok: false, reason: 'No SKU or ASIN given' };
    if (!d.config.CLAUDE_API_KEY) return { ok: false, reason: 'AI not set up yet' };
    const month = await aiMonth_(d);
    if (month.usd >= month.limit) return { ok: false, reason: 'Monthly AI limit reached', monthUsd: aiRound_(month.usd), limitUsd: month.limit };

    const facts = await aiFacts_(d, task, brand, sku, asin, p);
    if (!facts.ok) return { ok: false, reason: facts.reason, monthUsd: aiRound_(month.usd), limitUsd: month.limit };
    // a plain answer the facts give themselves (too little data): no Claude call, no cost
    if (facts.direct) return { ok: true, task: task, result: facts.direct, why: '', model: '', costUsd: 0, cached: false, monthUsd: aiRound_(month.usd), limitUsd: month.limit };
    // our house style for this product type — only an APPROVED guide (the page names it: &style=<product type>@<its date>)
    const style = def!.style ? await aiStyleFor_(d, facts.pt, p.style) : null;
    if (style) facts.facts.houseStyle = style.text;
    const model = def!.fast ? (d.config.AI_MODEL_FAST || 'claude-haiku-5-5') : (d.config.AI_MODEL || 'claude-sonnet-5-5');
    const user = 'TASK: ' + task + (p.field ? ' (field ' + String(p.field).slice(0, 10) + ')' : '') + '\nFACTS: ' + JSON.stringify(facts.facts);

    // the same question (the same facts) within 6 hours: the kept answer, free
    const cache = d.cache;
    const ck = 'ai1_' + aiHash_([task, brand, facts.sku, model, user, facts.image || ''].join('\u0001'));
    const hit = cache.get(ck);
    if (hit) {
      const kept = JSON.parse(hit);
      return { ok: true, task: task, result: kept.result, why: kept.why, model: kept.model, costUsd: 0, cached: true, sku: facts.sku,
        style: style ? { pt: style.pt, at: style.at } : null, monthUsd: aiRound_(month.usd), limitUsd: month.limit };
    }

    const reply = await aiClaude_(d, model, def!, user, facts.image);
    // what Claude used is paid even when the answer is refused, cut off or not usable — counted at the model that answered
    const cost = reply.usage ? aiCost_(reply.model || model, reply.usage) : 0;
    await aiLog_(d, 'ask ' + task, reply.model || model, reply.usage, cost, brand, 'page (' + brand + ' ' + (facts.sku || '') + ')', reply.ok, reply.ok ? 'ok' : reply.reason);
    const now = await aiMonth_(d);
    if (!reply.ok) return { ok: false, reason: reply.reason, model: reply.model || '', costUsd: aiRound_(cost), monthUsd: aiRound_(now.usd), limitUsd: now.limit };
    const result = aiShape_(task, reply.json, facts);
    if (!result.ok) return { ok: false, reason: result.reason, model: reply.model, costUsd: aiRound_(cost), monthUsd: aiRound_(now.usd), limitUsd: now.limit };
    const out = { result: result.result, why: String((reply.json && reply.json.why) || '').slice(0, 300), model: reply.model || model };
    try { cache.put(ck, JSON.stringify(out), AI_CACHE_S); } catch { /* too big to keep: answered anyway */ }
    return { ok: true, task: task, result: out.result, why: out.why, model: out.model, costUsd: aiRound_(cost), cached: false, sku: facts.sku,
      style: style ? { pt: style.pt, at: style.at } : null, monthUsd: aiRound_(now.usd), limitUsd: now.limit };
  } catch (err) {
    return { ok: false, reason: 'The AI request failed: ' + String((err && (err as Error).message) || err).slice(0, 200) };
  }
}

/* ============================== the facts (read here, never from the address) ============================== */

// A small list from the address: "a|b|c" → ['a','b','c'], each cut, at most n. Rule words only (never listing text).
function aiList_(s: unknown, n?: number, each?: number): string[] {
  return String(s || '').split('|').map(x => x.replace(/\s+/g, ' ').trim().slice(0, each || 60))
    .filter(Boolean).slice(0, n || 40);
}

/** ListingMatch.gs lmHash_: the part tab a SKU / ASIN lives in. */
export function lmHash_(s: unknown): number { const t = String(s); let h = 0; for (let i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) >>> 0; return h; }

export async function aiListing_(d: ListingDeps, b: Brand, sku: string, asin?: string): Promise<{ rec: J; cat: J }> {
  const meta = await lmGet_(d, 'lmMeta');
  if (!meta || !meta.parts) return { rec: null, cat: null };
  const tabs: string[] = (meta.parts.listings || {})[b] || [];
  let rec: J = null;
  if (sku && tabs.length) {
    const part = await lmGet_(d, tabs[lmHash_(sku) % tabs.length]!);
    rec = (part && part.items && part.items[sku]) || null;
  }
  if (!rec && !sku && asin) {
    for (let i = 0; i < tabs.length && !rec; i++) {
      const pt = await lmGet_(d, tabs[i]!), items = (pt && pt.items) || {};
      Object.keys(items).some(k => { if (items[k] && items[k].asin === asin && items[k].t) { rec = items[k]; return true; } return false; });
    }
  }
  const a = (rec && rec.asin) || asin;
  const ctabs: string[] = (meta.parts.catalog || {})[b] || [];
  let cat: J = null;
  if (a && ctabs.length) {
    const cp = await lmGet_(d, ctabs[lmHash_(a) % ctabs.length]!);
    cat = (cp && cp.items && cp.items[a]) || null;
  }
  return { rec: rec, cat: cat };
}

/** The search words that brought sales (the Listing Optimiser's reading of the ads caches): [{ t, orders, clicks }] — clean terms only. */
async function aiSearchWords_(d: ListingDeps, brand: Brand, asin: string, rec: J, cat: J): Promise<J[]> {
  if (!asin) return [];
  try {
    const va = rec.va || {};
    const audit = listingAuditFrom_(asin, { title: rec.t, bullets: rec.bl || [], bulletsKnown: true, description: rec.d || '', descriptionKnown: true,
      brand: (cat && cat.brand) || '', itemType: rec.itk || '', size: va.size || '', color: va.color || '', material: va.material || '', images: {} });
    const kw = await listingKeywords_(d, asin, audit, brand);
    if (!kw || !kw.ok) return [];
    return ((kw.terms || []) as J[]).filter(t => t.clean && t.o > 0).slice(0, 25)
      .map(t => ({ t: String(t.t).slice(0, 80), orders: t.o, clicks: t.c }));
  } catch {
    return [];
  }
}

// The sentence (or bullet) of a text that holds a word: { i (bullet index or -1), s, e, sentence } or null.
function aiSentenceOf_(text: string, word: string): J {
  const low = String(text || '').toLowerCase(), w = String(word || '').toLowerCase();
  const at = w ? low.indexOf(w) : -1;
  if (at < 0) return null;
  let s = at, e = at + w.length;
  while (s > 0 && !/[.!?\n]/.test(text.charAt(s - 1))) s--;
  while (e < text.length && !/[.!?\n]/.test(text.charAt(e))) e++;
  if (e < text.length && /[.!?]/.test(text.charAt(e))) e++;
  while (s < e && /\s/.test(text.charAt(s))) s++;
  return { s: s, e: e, sentence: text.slice(s, e) };
}

export const aiCut_ = (v: unknown, n?: number) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n || 120);
const aiNum_ = (v: unknown) => { const n = Number(v); return isFinite(n) ? n : null; };

/** Everything Claude is told about this listing for this task: { ok, facts, sku, image (a picture URL), field, spot } or { ok: false, reason }. */
async function aiFacts_(d: ListingDeps, task: string, brand: Brand, sku: string, asin: string, p: Query): Promise<J> {
  if (AI_TASKS[task] && AI_TASKS[task]!.page) return aiPageFacts_(d, task, brand, p);
  const got = await aiListing_(d, brand, sku, asin);
  const rec = got.rec, cat = got.cat;
  if (!rec) return { ok: false, reason: 'This listing is not in the listing cache yet (it is read at 13:00 and 18:00)' };
  const va = rec.va || {}, cv = (cat && cat.vals) || {};
  const one = (k: string) => String(va[k] || cv[k] || '').slice(0, 120);
  const base: J = {
    brand: brand === 'CPC' ? 'CPC' : 'Ridhi', sku: rec.sku, asin: rec.asin || '', productType: rec.pt || '', itemType: rec.itk || '',
    title: rec.t || '', shownTitle: (cat && cat.t) || '', colour: one('color'), size: one('size'), shape: one('item_shape'), material: one('material'),
    pattern: one('pattern') || one('pattern_name'), style: one('style'), category: (cat && cat.bc) || '',
  };
  let f: J = {};
  let image = '';
  let spot: J = null;
  const words = aiList_(p.words, 40), avoid = aiList_(p.avoid, 40);
  if (task === 'title' || task === 'bullets' || task === 'description' || task === 'kw' || task === 'season' || task === 'aplus_text') {
    f = base;
    f.bullets = (rec.bl || []).slice(0, 10);
    f.description = String(rec.d || '').slice(0, 2000);
    f.searchTermsNow = String(rec.kw || '').slice(0, 500);
    f.itemHighlights = (rec.hl || []).slice(0, 5);
    f.words = words;
    f.avoid = avoid;
    f.searchWords = await aiSearchWords_(d, brand, rec.asin, rec, cat);
    // PART 3 (Create Listing): a NEW listing cloned from this one — its own colour and size
    if (p.newsku) {
      f.newListing = { sku: aiCut_(p.newsku, 40), clonedFrom: rec.sku };
      if (p.colour) f.colour = aiCut_(p.colour, 60);
      if (p.size) f.size = aiCut_(p.size, 40);
    }
    // TITLE FACTS (Sellora works them out): the shape from the size, the size as typed, our order, the old values
    if (p.shape) f.shape = aiCut_(p.shape, 30);
    if (p.fmt) f.sizeFormat = aiCut_(p.fmt, 40);
    if (p.order && (task === 'title' || task === 'season')) f.titleOrder = aiCut_(p.order, 200);
    if (p.was) f.neverUse = aiList_(p.was, 6);
    // search terms to CORRECT: Sellora sends the current ones
    if (p.now && task === 'kw') f.searchTermsNow = String(p.now).replace(/\s+/g, ' ').trim().slice(0, 600);
    if (task === 'title' || task === 'season') {
      f.max = Math.min(200, Math.max(60, Number(p.max) || 75));
      f.template = String(p.tpl || '{brand} {product} {shape} {material} {size} {pattern} - {color}').slice(0, 200);
    }
    if (task === 'kw') {
      f.kwMax = Math.min(500, Math.max(50, Number(p.max) || 249));
      f.winningWords = aiList_(p.win, 40, 40);     // Sellora's winning words (Brand Analytics) — words only, best first
    }
    if (task === 'season') {
      f.season = String(p.season || '').slice(0, 40);
      f.field = p.field === 'title' ? 'title' : 'hl';
      f.hlMax = Math.min(500, Math.max(40, Number(p.hlmax) || 125));
      if (!f.season) return { ok: false, reason: 'No season given' };
    }
  } else if (task === 'ip_rewrite') {
    const word = String(p.word || '').trim().slice(0, 60);
    const field = ({ title: 1, bullets: 1, desc: 1, kw: 1, hl: 1 } as Record<string, number>)[String(p.field)] ? String(p.field) : 'title';
    if (!word) return { ok: false, reason: 'No word given' };
    const texts: J[] = field === 'title' ? [rec.t || ''] : field === 'bullets' ? (rec.bl || []) : field === 'desc' ? [rec.d || ''] : field === 'kw' ? [rec.kw || ''] : (rec.hl || []);
    for (let i = 0; i < texts.length && !spot; i++) {
      const hit = aiSentenceOf_(String(texts[i] || ''), word);
      if (hit) { spot = hit; spot.i = i; spot.text = String(texts[i]); }
    }
    if (!spot) return { ok: false, reason: '“' + word + '” is not in the cached ' + field + ' of this listing' };
    f = { brand: base.brand, productType: base.productType, field: field, word: word, sentence: spot.sentence, title: base.title, avoid: avoid };
    spot.field = field;
  } else if (task === 'error_explain') {
    const code = String(p.code || '').slice(0, 40);
    const iss: J[] = rec.iss || [];
    const is = iss.filter(x => x.c === code)[0] || (code ? null : iss[0]);
    if (!is) return { ok: false, reason: code ? 'Amazon\'s issue ' + code + ' is not in the listing cache for this SKU' : 'Amazon reports no issue on this listing in the cache' };
    f = { brand: base.brand, sku: rec.sku, productType: base.productType, title: base.title,
      issue: { code: is.c, severity: is.s, message: is.m, attributes: is.a || [], enforcement: is.e || [] } };
  } else if (task === 'image_check') {
    image = (cat && cat.img && cat.img.MAIN && cat.img.MAIN.u) || (rec.img && rec.img.MAIN) || '';
    if (!/^https:\/\//.test(image)) return { ok: false, reason: 'No MAIN picture in the listing cache for this SKU' };
    f = { brand: base.brand, productType: base.productType, title: base.title, size: base.size, colour: base.colour };
  }
  return { ok: true, facts: f, sku: rec.sku, image: image, spot: spot, pt: String(rec.pt || '') };
}

/* ============================== Claude ============================== */

/** What the Claude engine needs (ai:ask here; ai:sales_insight in modules/sales/insight.ts, batch 9). */
export type AiDeps = Pick<ListingDeps, 'config' | 'fetch' | 'aiCalls' | 'now' | 'log'>;

/** One Messages call: { ok, json, model, usage } or { ok: false, reason }. The key goes only into the x-api-key header.
 *  `system`: ListingAI.gs's 5th argument — another task's own prompt (SalesAI.gs SAI_SYSTEM); AI_SYSTEM when not given. */
export async function aiClaude_(d: AiDeps, model: string, def: AiTask, user: string, image?: string, system?: string): Promise<J> {
  const content = image ? [{ type: 'image', source: { type: 'url', url: image } }, { type: 'text', text: user }] : user;
  const body = {
    model: model, max_tokens: AI_MAX_TOKENS,
    system: [{ type: 'text', text: system || AI_SYSTEM, cache_control: { type: 'ephemeral' } }],
    messages: [{ role: 'user', content: content }],
    output_config: { effort: def.effort, format: { type: 'json_schema', schema: def.schema } },
  };
  const fallback = !def.fast && /sonnet|opus/.test(model) && d.config.AI_FALLBACK === '1';   // off unless asked for
  const send = (withFallback: boolean) => {
    const headers: Record<string, string> = { 'x-api-key': String(d.config.CLAUDE_API_KEY), 'anthropic-version': AI_VERSION };
    const b: J = JSON.parse(JSON.stringify(body));
    if (withFallback) { headers['anthropic-beta'] = AI_BETA_FALLBACK; b.fallbacks = 'default'; }
    return urlFetch(AI_URL, { method: 'post', contentType: 'application/json', headers: headers, payload: JSON.stringify(b), muteHttpExceptions: true, timeoutMs: AI_FETCH_TIMEOUT_MS }, d.fetch);
  };
  let r = await send(fallback);
  let code = r.getResponseCode();
  // a 400 about the fallback itself (not offered on this account / model): asked once more without it
  if (fallback && code === 400 && /fallback|beta/i.test(r.getContentText())) { r = await send(false); code = r.getResponseCode(); }
  let data: J = null;
  try { data = JSON.parse(r.getContentText()); } catch { data = null; }
  if (code === 401 || code === 403) return { ok: false, reason: 'The AI key was not accepted — check CLAUDE_API_KEY' };
  if (code === 429) return { ok: false, reason: 'The AI is busy — try again in a minute' };
  if (code >= 500 || code === 529) return { ok: false, reason: 'The AI service is down for a moment — try again' };
  if (code !== 200 || !data) return { ok: false, reason: 'The AI request failed (' + code + ')' + (data && data.error && data.error.message ? ': ' + String(data.error.message).slice(0, 160) : '') };
  const usage = data.usage || {};
  if (data.stop_reason === 'refusal') return { ok: false, reason: 'The AI declined this one', usage: usage, model: data.model };
  if (data.stop_reason === 'max_tokens') return { ok: false, reason: 'The AI answer was cut off — try again', usage: usage, model: data.model };
  const text = ((data.content || []) as J[]).filter(c => c && c.type === 'text').map(c => c.text).join('');
  const json = aiParse_(text);
  if (!json) return { ok: false, reason: 'The AI did not answer in the expected form — try again', usage: usage, model: data.model };
  return { ok: true, json: json, model: data.model || model, usage: usage };       // data.model: the model that actually answered
}

// JSON from the answer, safely: the whole text, else the first {…} in it; null when neither parses.
function aiParse_(text: unknown): J {
  const t = String(text || '').trim();
  try { const j = JSON.parse(t); return j && typeof j === 'object' ? j : null; } catch { /* try the braces */ }
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a < 0 || b <= a) return null;
  try { const k = JSON.parse(t.slice(a, b + 1)); return k && typeof k === 'object' ? k : null; } catch { return null; }
}

/** The answer in the shape Sellora shows: { ok, result } — trimmed strings, the ip_rewrite sentence put back into its whole field. */
function aiShape_(task: string, j: J, facts: J): J {
  const s = (v: unknown, n?: number) => String(v == null ? '' : v).replace(/\s+$/, '').slice(0, n || 2000);
  const line = (v: unknown, n?: number) => s(v, n).replace(/\s+/g, ' ').trim();
  if (task === 'title') return j.title ? { ok: true, result: { title: line(j.title, 200) } } : { ok: false, reason: 'The AI gave no title' };
  if (task === 'bullets') {
    const bl = ((j.bullets || []) as J[]).map(x => line(x, 600)).filter(Boolean).slice(0, 10);
    return bl.length ? { ok: true, result: { bullets: bl } } : { ok: false, reason: 'The AI gave no bullets' };
  }
  if (task === 'description') return j.description ? { ok: true, result: { description: s(j.description, 2200).trim() } } : { ok: false, reason: 'The AI gave no description' };
  if (task === 'kw') return j.kw ? { ok: true, result: { kw: line(j.kw, 600).replace(/[,;]+/g, ' ').replace(/\s+/g, ' ') } } : { ok: false, reason: 'The AI gave no search terms' };
  if (task === 'season') return j.text ? { ok: true, result: { text: line(j.text, 600), field: facts.facts.field, season: facts.facts.season } } : { ok: false, reason: 'The AI gave no text' };
  if (task === 'aplus_text') {
    const blocks = ((j.blocks || []) as J[]).map(x => ({ heading: line(x && x.heading, 120), body: line(x && x.body, 800) })).filter(x => x.body).slice(0, 4);
    return j.headline || blocks.length ? { ok: true, result: { headline: line(j.headline, 160), blocks: blocks } } : { ok: false, reason: 'The AI gave no A+ text' };
  }
  if (task === 'ip_rewrite') {
    const sp = facts.spot, sen = line(j.sentence, 800);
    if (!sen) return { ok: false, reason: 'The AI gave no sentence' };
    const whole = sp.text.slice(0, sp.s) + sen + sp.text.slice(sp.e);
    return { ok: true, result: { field: sp.field, index: sp.i, before: sp.sentence, sentence: sen, text: whole.replace(/[ \t]{2,}/g, ' ').trim(), word: facts.facts.word } };
  }
  if (task === 'error_explain') return j.plain ? { ok: true, result: { plain: s(j.plain, 600).trim(), fix: s(j.fix, 600).trim(), screen: line(j.screen, 60), code: facts.facts.issue.code } } : { ok: false, reason: 'The AI gave no explanation' };
  if (task === 'image_check') {
    return { ok: true, result: { white_background: !!j.white_background, text_or_watermark: !!j.text_or_watermark, fill_pct: Math.max(0, Math.min(100, Number(j.fill_pct) || 0)),
      fills_frame: !!j.fills_frame, pass: !!j.white_background && !j.text_or_watermark && !!j.fills_frame, notes: s(j.notes, 400).trim(), image: facts.image } };
  }
  return aiShapePage_(task, j, facts);
}

/* ============================== PART 2: the page tasks (facts from &d=) ============================== */

// The page's facts: &d= as JSON (numbers, ids, rule names — never listing text), at most 8,000 characters. {} when none; null when unreadable.
function aiData_(s: unknown): J {
  if (!s) return {};
  const t = String(s);
  if (t.length > 8000) return null;
  try { const d = JSON.parse(t); return d && typeof d === 'object' ? d : null; } catch { return null; }
}

/** Our own titles of one product type (the good ones first: live, in stock, no Amazon error) — the examples of a template draft. */
async function aiExamples_(d: ListingDeps, brand: Brand, pt: string, n?: number): Promise<string[]> {
  const g = await aiStyleListings_(d, [brand]);
  return ((g.groups[pt] || []).slice().sort((a: J, b: J) => b.good - a.good).map((x: J) => x.t).filter(Boolean)).slice(0, n || 30);
}

/** The facts of a page task: { ok, facts, pt, direct (an answer with no call) } or { ok: false, reason }. */
async function aiPageFacts_(d0: ListingDeps, task: string, brand: Brand, p: Query): Promise<J> {
  const d = aiData_(p.d);
  if (d === null) return { ok: false, reason: 'The page sent facts that could not be read' };
  const label = brand === 'CPC' ? 'CPC' : 'Ridhi';
  if (task === 'fix_first') {
    const items = ((d.items || []) as J[]).slice(0, 20).map(x => {
      return { sku: aiCut_(x.sku, 60), level: x.level === 'crit' ? 'Critical' : x.level === 'imp' ? 'Important' : 'Can wait', problems: ((x.problems || []) as J[]).slice(0, 6).map(w => aiCut_(w, 80)),
        stock: aiNum_(x.stock), sales: aiNum_(x.sales), sessions: aiNum_(x.sessions), live: !!x.live };
    }).filter(x => x.sku);
    if (!items.length) return { ok: false, reason: 'Nothing Critical or Important to choose from' };
    return { ok: true, facts: { brand: label, items: items, salesOld: !!d.salesOld }, pt: '' };
  }
  if (task === 'title_template') {
    const pt = String(p.pt || d.pt || '').toUpperCase().replace(/[^A-Z0-9_]/g, '').slice(0, 60);
    if (!pt) return { ok: false, reason: 'No product type given' };
    const ex = await aiExamples_(d0, brand, pt, 30);
    if (!ex.length) return { ok: false, reason: 'No listing of this product type in the listing cache yet' };
    return { ok: true, facts: { brand: label, productType: pt, examples: ex, parts: AI_TPL_PARTS, max: 75 }, pt: pt };
  }
  if (task === 'bsr_why') {
    const keep = JSON.parse(JSON.stringify({ parent: d.parent, title: aiCut_(d.title, 120), weekA: d.weekA, weekB: d.weekB, changes: (d.changes || []).slice(0, 20),
      price: d.price, stock: d.stock, ads: d.ads, deals: d.deals }));
    if (!d.weekA || !d.weekB) return { ok: false, reason: 'Two weeks of rank are needed (week A and week B)' };
    return { ok: true, facts: keep, pt: '' };
  }
  if (task === 'category_suggest') {
    const options = ((d.options || []) as J[]).filter(o => o && /^\d{3,20}$/.test(String(o.id))).slice(0, 20)
      .map(o => ({ id: String(o.id), path: aiCut_(o.path, 200), n: aiNum_(o.n) }));
    if (!options.length) return { ok: false, reason: 'No Amazon category to choose from' };
    return { ok: true, facts: { brand: label, family: aiCut_(d.family, 120), productType: aiCut_(d.pt, 60), colour: aiCut_(d.colour, 60), size: aiCut_(d.size, 40),
      current: d.current ? { id: String(d.current.id || ''), path: aiCut_(d.current.path, 200) } : null, options: options }, pt: '' };
  }
  if (task === 'change_result') {
    const b = d.before || {}, a = d.after || {};
    const days = (x: J) => aiNum_(x.days) || 0;
    const sess = (x: J) => aiNum_(x.sessions) || 0;
    // too little to judge: said here, with no call (never a guess)
    if (days(b) < 14 || days(a) < 14 || sess(b) + sess(a) < 30) {
      return { ok: true, pt: '', direct: { verdict: 'not enough data yet', line: 'Not enough data yet — ' + (days(b) < 14 || days(a) < 14 ? 'it needs 14 days before and after the change' : 'too few sessions to tell') + '.' } };
    }
    return { ok: true, facts: { field: aiCut_(d.field, 40), at: aiCut_(d.at, 20), before: b, after: a, note: aiCut_(d.note, 200) }, pt: '' };
  }
  if (task === 'bundle_ideas') {
    const row = (x: J) => ({ asin: aiCut_(x.asin, 12), name: aiCut_(x.name, 80), n: aiNum_(x.n), share: aiNum_(x.share) });
    const ours = ((d.ours || []) as J[]).slice(0, 25).map(row), others = ((d.others || []) as J[]).slice(0, 25).map(row);
    if (!ours.length && !others.length) return { ok: false, reason: 'No bought-together data on the page yet' };
    return { ok: true, facts: { brand: label, asin: aiCut_(d.asin, 12), name: aiCut_(d.name, 80), ours: ours, others: others }, pt: '' };
  }
  if (task === 'new_listing') {
    const o = d.ours || {};
    const our = { brand: label, productType: aiCut_(o.productType, 60), product: aiCut_(o.product, 60), colour: aiCut_(o.colour, 60), size: aiCut_(o.size, 40),
      shape: aiCut_(o.shape, 30), material: aiCut_(o.material, 60), design: aiCut_(o.design, 60), pack: aiCut_(o.pack, 40), print: aiCut_(o.print, 40),
      textile: o.textile !== false,          // the page says whether the product type is one of our textiles (a page from before: a textile)
      features: ((o.features || []) as J[]).slice(0, 20).map(x => aiCut_(x, 60)).filter(Boolean) };   // (9 Dec 2026, 2nd) the points ticked as TRUE of ours
    if (our.textile && (!our.productType || !our.colour || !our.size)) return { ok: false, reason: 'Type the product type, colour and size first' };
    if (!our.textile && (!our.productType || !our.product)) return { ok: false, reason: 'Type the product type and the product name first' };
    const comps = ((d.competitors || []) as J[]).slice(0, 5).map(c => {
      // (9 Dec 2026) + their Item Highlights and the start of their description (the page took their brand names out)
      return { title: aiCut_(c.t, 160), highlights: aiCut_(c.h, 150), bullets: ((c.b || []) as J[]).slice(0, 5).map(x => aiCut_(x, 170)), description: aiCut_(c.d, 300), attributes: aiCut_(c.a, 240) };
    });
    const mix = d.mix ? { of: aiNum_(d.mix.of), points: ((d.mix.points || []) as J[]).slice(0, 12).map(x => ({ p: aiCut_(x && x.p, 60), n: aiNum_(x && x.n) })).filter(x => x.p),
      never: ((d.mix.never || []) as J[]).slice(0, 20).map(w => aiCut_(w, 60)).filter(Boolean),
      notOurs: ((d.mix.notOurs || []) as J[]).slice(0, 20).map(w => aiCut_(w, 60)).filter(Boolean) } : null;   // (9 Dec 2026, 2nd) not true of ours
    return { ok: true, pt: our.productType, facts: { ours: our, titleOrder: aiCut_(d.order, 200), max: Math.min(200, Math.max(60, Number(d.max) || 75)),
      hlMax: Math.min(500, Math.max(40, Number(d.hlMax) || 125)), kwMax: Math.min(500, Math.max(50, Number(d.kwMax) || 249)),
      words: ((d.words || []) as J[]).slice(0, 20).map(w => aiCut_(w, 40)), avoid: ((d.avoid || []) as J[]).slice(0, 30).map(w => aiCut_(w, 40)),
      common: ((d.common || []) as J[]).slice(0, 30).map(w => aiCut_(w, 30)), win: ((d.win || []) as J[]).slice(0, 25).map(w => aiCut_(w, 40)), competitors: comps,
      facts: aiwFacts_(d.facts), ppc: aiwWords_(d.ppc), scout: aiwWords_(d.scout), themes: aiwWords_(d.themes),
      heads: ((d.heads || []) as J[]).slice(0, 10).map(h => aiCut_(h, 40)), mix: mix } };
  }
  if (task === 'mix_rewrite') {
    const mi = ((d.items || []) as J[]).slice(0, 12).map(x => ({ id: aiCut_(x && x.id, 10), text: aiCut_(x && x.text, 400), theirs: aiCut_(x && x.theirs, 300), field: aiCut_(x && x.field, 10),
      drop: (((x && x.drop) || []) as J[]).slice(0, 6).map(w => aiCut_(w, 40)).filter(Boolean) }))   // (9 Dec 2026, 2nd) claims not true of ours
      .filter(x => x.id && x.text);
    if (!mi.length) return { ok: false, reason: 'No sentence to rewrite' };
    const mo = d.ours || {};
    return { ok: true, pt: '', facts: { brand: label, items: mi, ours: { product: aiCut_(mo.product, 60), colour: aiCut_(mo.colour, 60), size: aiCut_(mo.size, 40), material: aiCut_(mo.material, 60),
      features: ((mo.features || []) as J[]).slice(0, 20).map(x => aiCut_(x, 60)).filter(Boolean) },
      avoid: ((d.avoid || []) as J[]).slice(0, 30).map(w => aiCut_(w, 60)).filter(Boolean) } };
  }
  if (task === 'follow_family') {
    const fm = d.model || {}, fo = d.ours || {}, fw = d.was || {};
    const keep = (v: unknown, n: number) => String(v == null ? '' : v).replace(/[ \t]+/g, ' ').trim().slice(0, n);      // the description's line breaks kept
    const fbl = ((fm.bullets || []) as J[]).slice(0, 10).map(x => aiCut_(x, 450)).filter(Boolean);
    if (!fm.title || !fbl.length) return { ok: false, reason: 'No model text from the family' };
    if (!fo.colour && !fo.size) return { ok: false, reason: 'Type the new colour or size first' };
    return { ok: true, pt: '', facts: { brand: label, heads: ((d.heads || []) as J[]).slice(0, 10).map(h => aiCut_(h, 40)),
      model: { title: aiCut_(fm.title, 220), bullets: fbl, description: keep(fm.description, 1800), kw: aiCut_(fm.kw, 300), highlights: aiCut_(fm.highlights, 300) },
      ours: { colour: aiCut_(fo.colour, 60), size: aiCut_(fo.size, 40), shape: aiCut_(fo.shape, 30), product: aiCut_(fo.product, 60), pattern: aiCut_(fo.pattern, 60), pack: aiCut_(fo.pack, 40) },
      was: { colour: aiCut_(fw.colour, 60), size: aiCut_(fw.size, 40), shape: aiCut_(fw.shape, 30) },
      max: Math.min(200, Math.max(60, Number(d.max) || 200)), kwMax: Math.min(500, Math.max(50, Number(d.kwMax) || 249)),
      facts: aiwFacts_(d.facts), ppc: aiwWords_(d.ppc), scout: aiwWords_(d.scout), hlMax: 125 } };
  }
  return { ok: false, reason: 'Unknown AI task' };
}

/** A page task's answer in Sellora's shape, checked against what was sent (a SKU, a category id or a part that was not offered is refused). */
function aiShapePage_(task: string, j: J, facts: J): J {
  const line = (v: unknown, n?: number) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n || 300);
  const f = facts.facts || {};
  if (task === 'fix_first') {
    const known: Record<string, number> = {};
    ((f.items || []) as J[]).forEach(x => { known[x.sku] = 1; });
    const items = ((j.items || []) as J[]).filter(x => x && known[x.sku]).slice(0, 10).map(x => ({ sku: x.sku, line: line(x.line, 160) }));
    return items.length ? { ok: true, result: { items: items } } : { ok: false, reason: 'The AI picked no listing from the list' };
  }
  if (task === 'title_template') {
    const t = line(j.template, 200);
    const parts = (t.match(/\{(\w+)\}/g) || []).map(x => x.slice(1, -1));
    if (!parts.length || parts.some(k => AI_TPL_PARTS.indexOf(k) < 0)) return { ok: false, reason: 'The AI template uses parts Sellora does not have' };
    if (parts.indexOf('brand') < 0 || parts.indexOf('product') < 0) return { ok: false, reason: 'The AI template has no {brand} or no {product}' };
    return { ok: true, result: { template: t, pt: f.productType, examples: (f.examples || []).slice(0, 3) } };
  }
  if (task === 'bsr_why') return { ok: true, result: { summary: line(j.summary, 300), reasons: ((j.reasons || []) as J[]).slice(0, 6).map(x => line(x, 200)), missing: ((j.missing || []) as J[]).slice(0, 6).map(x => line(x, 160)) } };
  if (task === 'category_suggest') {
    const pick = ((f.options || []) as J[]).filter(o => o.id === String(j.id || ''))[0];
    return pick ? { ok: true, result: { id: pick.id, path: pick.path, reason: line(j.reason, 300) } } : { ok: false, reason: 'The AI picked a category that is not one of the options' };
  }
  if (task === 'change_result') return { ok: true, result: { verdict: j.verdict || 'no change', line: line(j.line, 300) } };
  if (task === 'bundle_ideas') {
    return { ok: true, result: { pairs: ((j.pairs || []) as J[]).slice(0, 8).map(x => ({ a: line(x.a, 80), b: line(x.b, 80), why: line(x.why, 200) })),
      others: ((j.others || []) as J[]).slice(0, 8).map(x => ({ asin: line(x.asin, 12), why: line(x.why, 200) })) } };
  }
  if (task === 'new_listing') {
    const titles = ((j.titles || []) as J[]).map(x => line(x, 200)).filter(Boolean).slice(0, 3);
    const bl = aiwOptions_(j.bullets, 600).slice(0, 7);
    if (!titles.length || !bl.length) return { ok: false, reason: 'The AI gave no titles or no bullets' };
    return { ok: true, result: { titles: titles, bullets: bl, highlights: aiwList_(j.highlights, 600).slice(0, 3), descriptions: aiwTexts_(j.descriptions || j.description).slice(0, 2),
      kw: line(j.kw, 600).replace(/[,;]+/g, ' ').replace(/\s+/g, ' ') } };
  }
  if (task === 'mix_rewrite') {
    const ids: Record<string, number> = {};
    ((f.items || []) as J[]).forEach(x => { ids[x.id] = 1; });
    const mx = ((j.items || []) as J[]).filter(x => x && ids[String(x.id)]).slice(0, 12).map(x => ({ id: String(x.id), text: line(x.text, 450) }))
      .filter(x => x.text);
    return mx.length ? { ok: true, result: { items: mx } } : { ok: false, reason: 'The AI rewrote no sentence' };
  }
  if (task === 'follow_family') {
    const hs: string[] = f.heads || [];
    // each bullet's options that keep its heading exactly; a bullet with none is left empty (Sellora writes it by its rules)
    const fb = aiwOptions_(j.bullets, 600).slice(0, hs.length || 10).map((opts, i) => opts.filter(x => !hs[i] || x.indexOf(hs[i]!) === 0));
    if (!line(j.title, 200) || !fb.length) return { ok: false, reason: 'The AI gave no title or no bullets' };
    if (fb.length !== hs.length || !fb.some(o => o.length)) return { ok: false, reason: 'The AI changed the family\'s headings' };
    return { ok: true, result: { title: line(j.title, 200), bullets: fb, descriptions: aiwTexts_(j.descriptions || j.description).slice(0, 2),
      kw: line(j.kw, 600).replace(/[,;]+/g, ' ').replace(/\s+/g, ' '), highlights: aiwList_(j.highlights, 600).slice(0, 3) } };
  }
  return { ok: false, reason: 'Unknown AI task' };
}

/* THE WRITING's helpers (new_listing / follow_family): the facts it may state, a list of words, the options of an answer */
function aiwFacts_(x: J): J {
  x = x || {};
  return { material: aiCut_(x.material, 60), care: aiCut_(x.care, 160), seats: aiCut_(x.seats, 12), handBlock: !!x.handBlock, madeInIndia: !!x.madeInIndia,
    pattern: aiCut_(x.pattern, 30), brandName: aiCut_(x.brandName, 40) };
}
function aiwWords_(l: unknown): string[] { return (Array.isArray(l) ? l : []).slice(0, 15).map(w => aiCut_(w, 40)).filter(Boolean); }
// a list of short texts (an older answer: one text → a list of one)
function aiwList_(v: unknown, n: number): string[] { return (Array.isArray(v) ? v : [v]).map(x => String(x == null ? '' : x).replace(/\s+/g, ' ').trim().slice(0, n)).filter(Boolean); }
// descriptions keep their line breaks
function aiwTexts_(v: unknown): string[] { return (Array.isArray(v) ? v : [v]).map(x => String(x == null ? '' : x).replace(/\s+$/, '').slice(0, 2200).trim()).filter(Boolean); }
// bullets: one entry per bullet, each a list of options (an older answer: one text per bullet → one option each)
function aiwOptions_(v: unknown, n: number): string[][] { return (Array.isArray(v) ? v : []).map(x => aiwList_(x, n)).filter(o => o.length); }

/* ============================== PART 2: the house style ============================== */

// The learning's two Claude questions (ListingAI.gs AI_LEARN): notes per 60 listings (the fast model), one guide per product type.
export const AI_LEARN: Record<'notes' | 'guide', AiTask> = {
  notes: { fast: true, effort: 'low', schema: aiObj_({ notes: { type: 'array', items: AI_STR } }) },
  guide: { fast: false, effort: 'medium', schema: aiObj_({ title_pattern: AI_STR, title_length: AI_STR, size_style: AI_STR, colour_shape_material: AI_STR,
    bullets: { type: 'array', items: AI_STR }, description: AI_STR, always: { type: 'array', items: AI_STR }, never: { type: 'array', items: AI_STR },
    examples: { type: 'array', items: AI_STR } }) },
};

/** Where the house style is kept, for the route (the real names: no nm) and the timer (its naming: side_ copies in a side
 *  run). lmAiStyle / lmAiStyleWork live in the Listing cache's store `lm` (?ai=ask&task=style_get reads it there); a side
 *  copy is in `main` (?cache=side_lmAiStyle). */
export interface StyleDeps { props: PropertyStore | null; docs: CacheDocStore | null; now: () => number; nm?: Naming }
const styleNm_ = (d: StyleDeps): Naming => d.nm ?? naming(false);
/** lmGet_(AI_STYLE_TAB / AI_STYLE_WORK): a side run reads its side copy, or the real one while it has none. */
export async function aiStyleGetDoc_(d: StyleDeps, name: string): Promise<J> {
  if (!d.docs) return null;
  const nm = styleNm_(d);
  if (!nm.side) return d.docs.read('lm', name);
  const own = await d.docs.read('main', nm.cache(name));
  return own != null ? own : d.docs.read('lm', name);
}
/** lmPut_(AI_STYLE_TAB / AI_STYLE_WORK), written as job `style` (side_style in a side run). */
export async function aiStylePut_(d: StyleDeps, name: string, obj: unknown): Promise<void> {
  if (!d.docs) throw new Error('The cache (sellora.cache_doc) is not set up on this backend (not set: SUPABASE_URL, SUPABASE_SERVICE_KEY).');
  const nm = styleNm_(d);
  await d.docs.write(nm.side ? 'main' : 'lm', nm.cache(name), obj, { job: nm.job(AI_STYLE_JOB) });
}

/** Every listing of these brands from the ListingMatch cache, in short, grouped by product type: { n, groups: { PT: [listing] } }.
 *  good = live (BUYABLE), in stock, no Amazon ERROR. */
export async function aiStyleListings_(d: Pick<ListingDeps, 'docs'>, brands?: Brand[]): Promise<{ n: number; groups: Record<string, J[]> }> {
  const meta = await lmGet_(d, 'lmMeta');
  const out: { n: number; groups: Record<string, J[]> } = { n: 0, groups: {} };
  if (!meta || !meta.parts) return out;
  for (const b of (brands || ['SP', 'CPC'] as Brand[])) {
    for (const tab of ((meta.parts.listings || {})[b] || []) as string[]) {
      const part = await lmGet_(d, tab), items = (part && part.items) || {};
      Object.keys(items).forEach(k => {
        const r = items[k];
        if (!r || !r.t || r.lvl === 'parent') return;
        const va = r.va || {};
        const stock = Number(r.fba != null ? r.fba : r.qty) || 0;
        const good = /BUYABLE/.test(String(r.as || '')) && stock > 0 && !((r.iss || []) as J[]).some(i => String(i.s || '').toUpperCase().charAt(0) === 'E');
        const pt = String(r.pt || 'OTHER').toUpperCase();
        (out.groups[pt] = out.groups[pt] || []).push({ b: b, sku: r.sku, t: String(r.t).slice(0, 200), bl: ((r.bl || []) as J[]).slice(0, 5).map(x => String(x).slice(0, 220)),
          d: String(r.d || '').slice(0, 300), kw: String(r.kw || '').slice(0, 200), hl: (r.hl || []).slice(0, 2), colour: va.color || '', size: va.size || '',
          shape: va.item_shape || '', material: va.material || '', good: good ? 1 : 0 });
        out.n++;
      });
    }
  }
  return out;
}

// The guide in words, for a writing prompt.
export function aiGuideText_(g: J, pt: string): string {
  g = g || {};
  const list = (a: J) => ((a || []) as J[]).filter(Boolean).join('; ');
  return ['House style for ' + pt + ':', 'Title: ' + (g.title_pattern || '') + ' (' + (g.title_length || '') + ').', 'Size: ' + (g.size_style || '') + '.',
    'Colour, shape, material: ' + (g.colour_shape_material || '') + '.', 'Bullets: ' + list(g.bullets) + '.', 'Description: ' + (g.description || '') + '.',
    'Always use: ' + list(g.always) + '.', 'Never use: ' + list(g.never) + '.', 'Our best titles: ' + list(g.examples) + '.'].join('\n').slice(0, 3000);
}

export async function aiStyleState_(d: Pick<StyleDeps, 'props' | 'nm'>): Promise<J> {
  try { return JSON.parse((d.props ? await d.props.getProperty((d.nm ?? naming(false)).state(AI_STYLE_STATE)) : null) || 'null'); } catch { return null; }
}
export async function aiStyleSaveState_(d: Pick<StyleDeps, 'props' | 'nm'>, st: J): Promise<void> {
  if (!d.props) throw new Error('The stored-values table (sellora.job_cursor) is not set up on this backend (not set: SUPABASE_URL, SUPABASE_SERVICE_KEY).');
  await d.props.setProperty((d.nm ?? naming(false)).state(AI_STYLE_STATE), JSON.stringify(st));
}

/** For style_get: the guides and the learning's state (no Claude call). */
async function aiStyleGet_(d: ListingDeps): Promise<J> {
  const tab = (await lmGet_(d, AI_STYLE_TAB)) || { guides: {} };
  const st = await aiStyleState_(d);
  return { ok: true, style: tab, learning: st ? { run: st.run, at: st.at, done: st.i, of: (st.queue || []).length, finished: !!st.finished, stopped: st.stopped || '', costUsd: aiRound_(st.cost) } : null };
}

/** The APPROVED guide for this product type: `given` = "<PT>@<the guide's date>" from the page. { pt, at, text } or null. */
async function aiStyleFor_(d: ListingDeps, pt: string, given: unknown): Promise<J> {
  const gv = String(given || '');
  const m = gv.match(/^([A-Z0-9_]+)@(\d{10,15})$/);
  if (!m || !pt || m[1] !== String(pt).toUpperCase()) return null;
  const tab = await lmGet_(d, AI_STYLE_TAB);
  const g = tab && tab.guides && tab.guides[m[1]!];
  if (!g || String(g.at) !== m[2]) return null;
  return { pt: m[1], at: g.at, text: g.text || aiGuideText_(g.guide, m[1]!) };
}

// What the whole learning would cost, about: one Haiku call per 60 listings, one Sonnet call per product type.
export function aiStyleEstimate_(g: { groups: Record<string, J[]> }): number {
  let calls = 0;
  Object.keys(g.groups).forEach(pt => { calls += Math.ceil(g.groups[pt]!.length / AI_STYLE_BATCH); });
  return calls * AI_EST_NOTES + Object.keys(g.groups).length * AI_EST_GUIDE;
}

// A new learning: every product type queued, the biggest first. The guides learnt before stay until their product type is learnt again.
export async function aiStyleNew_(d: StyleDeps, g: { n: number; groups: Record<string, J[]> }, by: string): Promise<J> {
  const pts = Object.keys(g.groups).sort((a, b) => g.groups[b]!.length - g.groups[a]!.length || (a < b ? -1 : 1));
  const st = { run: d.now(), at: d.now(), by: by || '', queue: pts, i: 0, batch: 0, read: g.n, cost: 0, finished: false, stopped: '' };
  await aiStyleSaveState_(d, st);
  await aiStylePut_(d, AI_STYLE_WORK, { run: st.run, notes: {} });
  const tab = (await aiStyleGetDoc_(d, AI_STYLE_TAB)) || { guides: {} };
  tab.v = 1; tab.run = st.run; tab.startedAt = st.run; tab.status = 'learning'; tab.read = g.n; tab.costUsd = 0; tab.stopped = '';
  await aiStylePut_(d, AI_STYLE_TAB, tab);
  return st;
}

/** The steps this server's scheduler is to run as a chain (aiStyleTrigger_(true)): the job's name → when. The timer's own
 *  check (timers/style.ts styleRate_) lets such a step through; any other scheduled step only resumes a LOST chain. */
export const AI_STYLE_CHAIN = new Map<string, number>();
/** aiStyleTrigger_(true) here: the next step AI_STYLE_NEXT_MS later, through the scheduler (TIMERS=1 and style live only). */
export function aiStyleNext_(kick: (job: string, ms: number) => boolean, nm: Naming, now: number): boolean {
  AI_STYLE_CHAIN.set(nm.job(AI_STYLE_JOB), now + AI_STYLE_NEXT_MS);
  return kick(nm.job(AI_STYLE_JOB), AI_STYLE_NEXT_MS);
}
/** Is the house-style timer live here (lmAiStyle and lmAiStyleWork in MIRROR_SKIP)? */
export const aiStyleLive_ = (d: Pick<ListingDeps, 'config'>): boolean => liveCheck(AI_STYLE_WRITES, mirrorSkipOf(d.config), []).live;

/** "Learn again" from the Listing Rules page: budget-checked, then the learning starts on a timer (the request does not wait
 *  for it). Here: only once the house-style timer is live (else LEARN_LATER: Apps Script's learning is the one in use); the
 *  first step is the scheduler's, 60 s later (services.kick: TIMERS=1 and live; otherwise the hourly check resumes it). */
async function aiLearnStart_(d: ListingDeps, by: string): Promise<J> {
  if (!d.config.CLAUDE_API_KEY) return { ok: false, reason: 'AI not set up yet' };
  const cur = await aiStyleState_(d);
  if (cur && !cur.finished && !cur.stopped && d.now() - (cur.at || 0) < 30 * 60000) return { ok: true, running: true, learning: { done: cur.i, of: (cur.queue || []).length } };
  const g = await aiStyleListings_(d);
  if (!g.n) return { ok: false, reason: 'The listing cache is empty — nothing to learn from yet' };
  const est = aiStyleEstimate_(g), month = await aiMonth_(d);
  if (month.usd + est > month.limit) return { ok: false, reason: 'Monthly AI limit reached — learning would cost about $' + aiRound_(est).toFixed(2) + ', $' + aiRound_(month.limit - month.usd).toFixed(2) + ' is left', monthUsd: aiRound_(month.usd), limitUsd: month.limit };
  if (!aiStyleLive_(d)) return { ok: false, reason: LEARN_LATER, monthUsd: aiRound_(month.usd), limitUsd: month.limit };
  await aiStyleNew_(d, g, by);
  aiStyleNext_(d.kick ?? (() => false), naming(false), d.now());
  return { ok: true, started: true, estimateUsd: aiRound_(est), listings: g.n, productTypes: Object.keys(g.groups).length, monthUsd: aiRound_(month.usd), limitUsd: month.limit };
}

/* ============================== the money ============================== */

/** What one call cost in US dollars, at the price of the model Anthropic says answered. With a fallback the usage may list
 *  each step (usage.iterations): then each step at its own model's price. */
export function aiCost_(model: string, u: J): number {
  u = u || {};
  const steps: J[] = Array.isArray(u.iterations) ? u.iterations.filter((x: J) => x && (x.input_tokens != null || x.output_tokens != null)) : [];
  if (steps.length) return steps.reduce((sum, x) => sum + aiCostOne_(x.model || model, x), 0);
  return aiCostOne_(model, u);
}
function aiCostOne_(model: string, u: J): number {
  u = u || {};
  const m = String(model || '');
  const price = AI_PRICE[m] || AI_PRICE[m.replace(/-\d{8}$/, '')] || AI_PRICE_UNKNOWN;
  const inTok = Number(u.input_tokens) || 0, outTok = Number(u.output_tokens) || 0;
  const write = Number(u.cache_creation_input_tokens) || 0, read = Number(u.cache_read_input_tokens) || 0;
  return (inTok * price[0] + write * price[0] * 1.25 + read * price[2] + outTok * price[1]) / 1e6;
}
/** (9 Dec 2026) The models' prices now (US $ per million tokens: [input, output, cache read]) — the status reply's, for the page's
 *  cost line. The models come from the settings AI_MODEL / AI_MODEL_FAST (Script Properties in ListingAI.gs). */
function aiPriceNow_(d: AiDeps): J {
  const main = d.config.AI_MODEL || 'claude-sonnet-5-5', fast = d.config.AI_MODEL_FAST || 'claude-haiku-5-5';
  const at = (m: string) => AI_PRICE[m] || AI_PRICE[String(m).replace(/-\d{8}$/, '')] || AI_PRICE_UNKNOWN;
  return { main: at(main), fast: at(fast), models: { main: main, fast: fast } };
}
export function aiRound_(usd: unknown): number { return Math.round((Number(usd) || 0) * 10000) / 10000; }

/** The first moment of this month in the script's time zone (aiMonthKey_'s month), as an ISO time. */
export function aiMonthStart_(nowMs: number, tz: string): string {
  return startOfDayUtc(tz, formatDate(new Date(nowMs), tz, 'yyyy-MM') + '-01').toISOString();
}

/** This month's spend and the limit: { usd, calls, limit } — the sum of this month's ai_calls rows. No AI log (no
 *  database) → an error: the limit cannot be checked, so nothing is spent. */
export async function aiMonth_(d: AiDeps): Promise<{ usd: number; calls: number; limit: number }> {
  if (!d.aiCalls) throw new Error('the AI log (sellora.ai_calls) is not set up on this backend (not set: SUPABASE_URL, SUPABASE_SERVICE_KEY)');
  const u = await d.aiCalls.spentSince(aiMonthStart_(d.now(), d.config.SCRIPT_TZ));
  const lim = Number(d.config.AI_MONTH_LIMIT_USD);
  return { usd: Number(u.usd) || 0, calls: u.calls, limit: lim > 0 ? lim : AI_LIMIT_DEF };
}

/** One row of the AI log (aiLog_ + aiSpend_ in one): the log never stops an answer — a failed write is logged (no key).
 *  brand: 'SP' / 'CPC' (ai:ask), or 'ALL' (ai:sales_insight); userEmail: the signed-in person, when there is one. */
export async function aiLog_(d: AiDeps, route: string, model: string, usage: J, usd: number, brand: Brand | 'ALL', who: string, ok: boolean, result: string, userEmail?: string | null): Promise<void> {
  const u = usage || {};
  const cut = (v: unknown, n: number) => String(v == null ? '' : v).replace(/\s+/g, ' ').slice(0, n);
  try {
    await d.aiCalls!.add({ at: new Date(d.now()).toISOString(), route: cut(route, 60), model: cut(model, 60), brand: brand, user_email: userEmail ? cut(userEmail, 120) : null, who: cut(who, 80),
      in_tokens: Number(u.input_tokens) || 0, out_tokens: Number(u.output_tokens) || 0, cache_tokens: Number(u.cache_read_input_tokens) || 0,
      cache_write_tokens: Number(u.cache_creation_input_tokens) || 0, usd: Math.round((Number(usd) || 0) * 1e6) / 1e6, ok: ok, note: cut(result, 120) });
  } catch (e) { d.log.info({ route, error: msgOf(e).slice(0, 200) }, 'ai: the AI log row was not written'); }
}

// A short hash for the cache key.
export function aiHash_(s: string): string {
  return base64EncodeWebSafe(computeDigest(DigestAlgorithm.SHA_256, String(s))).slice(0, 40);
}
