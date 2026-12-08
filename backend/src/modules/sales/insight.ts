/* "THIS WEEK IN PLAIN ENGLISH" — SalesAI.gs, translated line for line (batch 9, 8 Dec 2026): saiInsight_ and what it
 * calls (saiFacts_, saiNums_, saiNumbersOk_, saiKeepAll_, saiKeepPut_, saiTask_). saiTest (editor only) is not ported.
 *
 *   POST { key, idToken, ai:'sales_insight', brand:'SP'|'CPC'|'ALL', week:'yyyy-MM-dd' (the week's Sunday), facts }
 *        Sellora (sales/sales-insight.js) works out last week's movers itself and sends ONLY those facts, every number
 *        already written as text. Claude (AI_MODEL_FAST, default claude-haiku-5-5) writes 2–3 sentences; nothing is read or
 *        changed anywhere else. The answer is refused when it names a number that is not in the facts.
 *        { ok: true, text, model, cached, costUsd, monthUsd, limitUsd } or { ok: false, error[, kept] }. Never throws.
 *
 * THE SAME CLAUDE RULES AS ai:ask (the engine is ListingAI.gs's, shared: modules/listing/ai.ts): CLAUDE_API_KEY empty →
 *   "AI not set up yet"; this month's spend (sellora.ai_calls) is checked BEFORE any call against AI_MONTH_LIMIT_USD
 *   (default 50); every call is one ai_calls row (the "AI log" tab + AI_USAGE_<yyyyMM> before); the 6-hour answer cache.
 * AT MOST ONE CLAUDE CALL PER BRAND PER WEEK: the answer is kept in sellora.ai_saved (kind 'sales_insight', one row per
 *   brand-week: Script Property SAI_KEEP before), the newest SAI_KEEP_MAX. The same facts again → the kept text, free.
 *   Different facts for a week already written → no new call: { ok: false, error, kept }.
 * The prompt SAI_SYSTEM is copied character for character (test/sales-9.test.ts checks it against SalesAI.gs).
 * Code.gs answers "Sign in again — …" before this when nobody is signed in (index.ts). Nothing here reaches Amazon. */
import { AI_CACHE_S, aiClaude_, aiCost_, aiCut_, aiHash_, aiLog_, aiMonth_, aiObj_, aiRound_, type AiTask } from '../listing/ai.ts';
import type { Writer } from '../../core/auth/writer-of.ts';
import type { J, SalesDeps } from './plumbing.ts';

export const SAI_KEEP_PROP = 'SAI_KEEP';          // the Script Property's name: ai_saved kind 'sales_insight' now
export const SAI_KEEP_MAX = 12;                   // brand-weeks kept (a property held at most 9 KB; the limit is kept)
export const SAI_TEXT_MAX = 700;                  // characters of summary at most
export const SAI_MOVERS_MAX = 8;

export const SAI_SYSTEM = [
  'You explain, in plain English, why an Amazon seller\'s weekly revenue changed (brands Ridhi and CPC: hand block print home textiles).',
  'FACTS were worked out by the seller\'s own code: the week, the week before, the brand\'s change in $ and %, the biggest movers (a product',
  'or parent each: its change in $ and %, and its driver — what the data shows, or "no clear driver"), "everythingElse" (the rest of the',
  'products together) and topMoverShare (how much of the whole change the biggest mover is).',
  'Write 2 or 3 short sentences for a busy owner: what happened to revenue, how much of the change the top mover explains (use',
  'topMoverShare when it is given), and the one or two drivers that matter most.',
  'RULES: use ONLY the facts given. Copy every number EXACTLY as it is written in FACTS (the same $ and % text) — never round, add,',
  'subtract or work out a new number, never a number that is not in FACTS. Name a driver only as FACTS states it; a mover with "no clear',
  'driver" has none. No advice beyond what the drivers show, no guesses about causes, no sale words, no emojis, no lists, no headings.',
  'Answer ONLY with the JSON object: { "summary": "…" }.',
].join('\n');

// The task's settings for aiClaude_.
export function saiTask_(): AiTask { return { fast: true, effort: 'low', schema: aiObj_({ summary: { type: 'string' } }) }; }

/** The facts Sellora sent, cleaned to exactly the fields the prompt names (text cut, numbers kept as Sellora wrote them). null when not usable. */
export function saiFacts_(f: J): J {
  if (!f || typeof f !== 'object') return null;
  const money = /^[+−-]?\$[\d,]+$/, pct = /^([+−-]?\d+(\.\d+)?%|—)$/;
  const week = /^[A-Z][a-z]{2} \d{1,2}-([A-Z][a-z]{2} )?\d{1,2}$/;
  const dir = String(f.direction || '');
  const out: J = {
    brand: ['Ridhi', 'CPC', 'Ridhi + CPC'].indexOf(String(f.brand)) >= 0 ? String(f.brand) : '',
    week: week.test(String(f.week || '')) ? String(f.week) : '',
    weekBefore: week.test(String(f.weekBefore || '')) ? String(f.weekBefore) : '',
    direction: ['fell', 'rose', 'held'].indexOf(dir) >= 0 ? dir : '',
    change: money.test(String(f.change || '')) ? String(f.change) : '',
    changePct: pct.test(String(f.changePct || '')) ? String(f.changePct) : '',
    topMoverShare: /^\d{1,4}%$/.test(String(f.topMoverShare || '')) ? String(f.topMoverShare) : '',
    movers: [],
    everythingElse: money.test(String(f.everythingElse || '')) ? String(f.everythingElse) : '',
  };
  (Array.isArray(f.movers) ? f.movers : []).slice(0, SAI_MOVERS_MAX).forEach((m: J) => {
    m = m || {};
    if (!money.test(String(m.change || ''))) return;
    out.movers.push({ name: aiCut_(m.name, 60), change: String(m.change), changePct: pct.test(String(m.changePct || '')) ? String(m.changePct) : '',
      driver: aiCut_(m.driver, 140) || 'no clear driver' });
  });
  if (!out.brand || !out.week || !out.weekBefore || !out.direction || !out.change || !out.movers.length) return null;
  return out;
}

// The numbers in a text: "$9,400", "12.3%", "16-22" → [9400, 12.3, 16, 22].
export function saiNums_(text: unknown): number[] {
  return (String(text || '').match(/\d[\d,]*(?:\.\d+)?/g) || []).map(s => Number(s.replace(/,/g, ''))).filter(n => isFinite(n));
}
/** True when every number in `text` is one of the numbers in the facts (Sellora checks the same again). */
export function saiNumbersOk_(text: unknown, facts: J): boolean {
  const allowed: Record<string, number> = {};
  saiNums_(JSON.stringify(facts)).forEach(n => { allowed[n] = 1; });
  return !!String(text || '').trim() && saiNums_(text).every(n => allowed[n] === 1);
}

/** SAI_KEEP as one object { "SP|2026-11-15": { h, text, model, at } } — {} when it cannot be read (as a property that did
 *  not parse). */
async function saiKeepAll_(d: SalesDeps): Promise<J> {
  try { return (d.aiSaved ? await d.aiSaved.all('sales_insight') : {}) || {}; } catch { return {}; }
}
/** Keeps one brand-week, and only the newest SAI_KEEP_MAX. A failure throws (the answer then says so). */
async function saiKeepPut_(d: SalesDeps, key: string, v: J): Promise<void> {
  if (!d.aiSaved) throw new Error('the kept AI answers (sellora.ai_saved) are not set up on this backend (not set: SUPABASE_URL, SUPABASE_SERVICE_KEY)');
  const all = await saiKeepAll_(d);
  all[key] = v;
  const keys = Object.keys(all).sort((a, b) => (all[b].at || 0) - (all[a].at || 0));
  await d.aiSaved.put('sales_insight', key, v);
  await d.aiSaved.drop('sales_insight', keys.slice(SAI_KEEP_MAX));
}

/** POST { ai: 'sales_insight', brand: 'SP' | 'CPC' | 'ALL', week: 'yyyy-MM-dd' (the week's Sunday), facts } — signed-in people only (Code.gs). */
export async function saiInsight_(d: SalesDeps, p: J, who: Writer | null): Promise<J> {
  try {
    p = p || {};
    if (!who || !who.email) return { ok: false, error: 'Sign in again — the backend could not confirm who you are' };
    const brand = String(p.brand || '').toUpperCase();
    if (brand !== 'SP' && brand !== 'CPC' && brand !== 'ALL') return { ok: false, error: 'brand must be SP, CPC or ALL' };
    const wk = String(p.week || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(wk)) return { ok: false, error: 'week must be the week\'s Sunday, yyyy-MM-dd' };
    const facts = saiFacts_(p.facts);
    if (!facts) return { ok: false, error: 'The movers sent are not in the expected form' };
    if (!d.config.CLAUDE_API_KEY) return { ok: false, error: 'AI not set up yet' };
    const h = aiHash_(JSON.stringify(facts));
    const key = brand + '|' + wk;
    const kept = (await saiKeepAll_(d))[key];
    const month = await aiMonth_(d);
    // one call per brand per week: the same facts → the kept text; other facts for a week already written → no new call
    if (kept && kept.h === h) return { ok: true, text: kept.text, model: kept.model, cached: true, costUsd: 0, monthUsd: aiRound_(month.usd), limitUsd: month.limit };
    if (kept) return { ok: false, error: 'This week was already summarised once — Sellora\'s own summary is shown for the new figures', kept: kept.text, monthUsd: aiRound_(month.usd), limitUsd: month.limit };
    if (month.usd >= month.limit) return { ok: false, error: 'Monthly AI limit reached', monthUsd: aiRound_(month.usd), limitUsd: month.limit };
    const model = d.config.AI_MODEL_FAST || 'claude-haiku-5-5';
    const user = 'TASK: sales_insight\nFACTS: ' + JSON.stringify(facts);
    // the same question within 6 hours (another browser at the same moment): the kept answer, free
    const cache = d.cache;
    const ck = 'sai1_' + aiHash_([key, model, user].join('\u0001'));
    const hit = cache.get(ck);
    if (hit) { const c = JSON.parse(hit); return { ok: true, text: c.text, model: c.model, cached: true, costUsd: 0, monthUsd: aiRound_(month.usd), limitUsd: month.limit }; }
    const reply = await aiClaude_(d, model, saiTask_(), user, '', SAI_SYSTEM);
    const cost = reply.usage ? aiCost_(reply.model || model, reply.usage) : 0;
    // aiSpend_ + aiLog_ in one: one ai_calls row (what Claude used is paid even when the answer is refused or not usable)
    await aiLog_(d, 'sales_insight ' + brand, reply.model || model, reply.usage, cost, brand, who.email, reply.ok, reply.ok ? 'ok' : reply.reason, who.email);
    const now = await aiMonth_(d);
    if (!reply.ok) return { ok: false, error: reply.reason, costUsd: aiRound_(cost), monthUsd: aiRound_(now.usd), limitUsd: now.limit };
    const text = aiCut_(reply.json && reply.json.summary, SAI_TEXT_MAX);
    if (!text) return { ok: false, error: 'The AI gave no summary', costUsd: aiRound_(cost), monthUsd: aiRound_(now.usd), limitUsd: now.limit };
    if (!saiNumbersOk_(text, facts)) {
      await aiLog_(d, 'sales_insight ' + brand, reply.model || model, null, 0, brand, who.email, false, 'refused: a number not in the facts', who.email);
      return { ok: false, error: 'The AI summary named a number that is not in the movers — Sellora\'s own summary is shown', costUsd: aiRound_(cost), monthUsd: aiRound_(now.usd), limitUsd: now.limit };
    }
    const used = reply.model || model;
    await saiKeepPut_(d, key, { h: h, text: text, model: used, at: d.now() });
    try { cache.put(ck, JSON.stringify({ text: text, model: used }), AI_CACHE_S); } catch { /* answered anyway */ }
    return { ok: true, text: text, model: used, cached: false, costUsd: aiRound_(cost), monthUsd: aiRound_(now.usd), limitUsd: now.limit };
  } catch (err) {
    return { ok: false, error: 'The AI summary failed: ' + String((err && (err as Error).message) || err).slice(0, 200) };
  }
}
