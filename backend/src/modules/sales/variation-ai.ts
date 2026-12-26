/* NEW (16 Dec 2026, no Apps Script original): "✨ Insights" on Sales → Variation Insights — Claude's 3–6 plain-English points
 * about the numbers on the screen.
 *
 *   POST { key, idToken, ai:'variation_insight', brand:'SP'|'CPC'|'ALL', facts }
 *        The page (sales/variation-insights.js) works out everything itself: the totals and its findings (restock, ad money
 *        wasted, growing, shrinking, a missing size, dead stock, the colour / size / category mix), each finding one plain
 *        sentence with its numbers already written as text. It sends ONLY those. Claude (AI_MODEL_FAST, default
 *        claude-haiku-5-5) writes 3–6 short points; nothing is read or changed anywhere else. The answer is refused when it
 *        names a number that is not in the facts (the page checks the same again).
 *        { ok: true, points, model, cached, costUsd, monthUsd, limitUsd } or { ok: false, error }. Never throws.
 *
 * THE SAME CLAUDE RULES AS ai:sales_insight (the engine is modules/listing/ai.ts, shared): CLAUDE_API_KEY empty →
 *   "AI not set up yet"; this month's spend (sellora.ai_calls) is checked BEFORE any call against AI_MONTH_LIMIT_USD (default
 *   50); every call is one ai_calls row (a refusal adds its own $0 row); the same facts within 6 hours → the kept answer, free.
 *   Nothing is kept longer (no ai_saved rows): the page asks only when someone clicks, after seeing the price.
 * Signed-in people only (index.ts), as ai:sales_insight: it spends the Claude budget. Nothing here reaches Amazon. */
import { AI_CACHE_S, aiClaude_, aiCost_, aiCut_, aiHash_, aiLog_, aiMonth_, aiObj_, aiRound_, type AiTask } from '../listing/ai.ts';
import type { Writer } from '../../core/auth/writer-of.ts';
import type { J, SalesDeps } from './plumbing.ts';
import { saiNumbersOk_ } from './insight.ts';

export const VAI_FINDINGS_MAX = 14;   // findings the page may send
export const VAI_FINDING_LEN = 220;   // characters of one finding at most
export const VAI_POINTS_MAX = 6;      // points kept from the answer
export const VAI_POINT_LEN = 260;     // characters of one point at most
/* the totals the page may send, each a short text ("$123,456", "+12.3%", "1,234") */
export const VAI_TOTALS = ['sales', 'salesChange', 'units', 'unitsChange', 'adSpend', 'adSales', 'tacos', 'acos', 'notSplit'] as const;

export const VAI_SYSTEM = [
  'You help an Amazon seller (brands Ridhi and CPC: hand block print home textiles) decide what to do next with their product variations:',
  'colours, sizes, categories and products.',
  'FACTS were worked out by the seller\'s own code from the screen they are looking at: the brand, the period and what it is compared with,',
  'the totals, and a list of findings. Each finding is already one plain sentence with its numbers (restock, ad money wasted, growing,',
  'shrinking, a missing size, dead stock, the colour, size and category mix).',
  'Write three to six short points for a busy owner, the most urgent first: what to do, and the number behind it. One idea per point, at most',
  'thirty words each.',
  'RULES: use ONLY the facts given. Copy every number EXACTLY as it is written in FACTS (the same $, %, day and size text) — never round,',
  'add, subtract or work out a new number, never a number that is not in FACTS. No guesses about causes the facts do not state, no sale',
  'words, no emojis, no headings, no numbering.',
  'Answer ONLY with the JSON object: { "points": ["…", "…"] }.',
].join('\n');

// The task's settings for aiClaude_.
export function vaiTask_(): AiTask { return { fast: true, effort: 'low', schema: aiObj_({ points: { type: 'array', items: { type: 'string' } } }) }; }

/** The facts the page sent, cleaned to exactly the fields the prompt names (text cut). null when not usable. */
export function vaiFacts_(f: J): J {
  if (!f || typeof f !== 'object') return null;
  const brand = ['Ridhi', 'CPC', 'Ridhi + CPC'].indexOf(String(f.brand)) >= 0 ? String(f.brand) : '';
  const period = ['week', 'month', 'quarter', 'year to date', 'custom range'].indexOf(String(f.period)) >= 0 ? String(f.period) : '';
  const compare = ['previous period', 'same period last year', 'no comparison'].indexOf(String(f.compare)) >= 0 ? String(f.compare) : '';
  const totals: J = {};
  const t = f.totals && typeof f.totals === 'object' ? f.totals : {};
  for (const k of VAI_TOTALS) { const v = aiCut_(t[k], 24); if (v) totals[k] = v; }
  const findings = (Array.isArray(f.findings) ? f.findings : []).map((x: unknown) => aiCut_(x, VAI_FINDING_LEN)).filter(Boolean).slice(0, VAI_FINDINGS_MAX);
  const out: J = { brand, period, window: aiCut_(f.window, 80), compare, totals, findings };
  if (!brand || !period || !out.window || !compare || !findings.length) return null;
  return out;
}

/** POST { ai: 'variation_insight', brand: 'SP' | 'CPC' | 'ALL', facts } — signed-in people only (index.ts). */
export async function vaiInsight_(d: SalesDeps, p: J, who: Writer | null): Promise<J> {
  try {
    p = p || {};
    if (!who || !who.email) return { ok: false, error: 'Sign in again — the backend could not confirm who you are' };
    const brand = String(p.brand || '').toUpperCase();
    if (brand !== 'SP' && brand !== 'CPC' && brand !== 'ALL') return { ok: false, error: 'brand must be SP, CPC or ALL' };
    const facts = vaiFacts_(p.facts);
    if (!facts) return { ok: false, error: 'The findings sent are not in the expected form' };
    if (!d.config.CLAUDE_API_KEY) return { ok: false, error: 'AI not set up yet' };
    const month = await aiMonth_(d);
    const model = d.config.AI_MODEL_FAST || 'claude-haiku-5-5';
    const user = 'TASK: variation_insight\nFACTS: ' + JSON.stringify(facts);
    // the same question within 6 hours (asked again, or another browser): the kept answer, free — checked before the limit
    const cache = d.cache;
    const ck = 'vai1_' + aiHash_([brand, model, user].join('\u0001'));
    const hit = cache.get(ck);
    if (hit) { const c = JSON.parse(hit); return { ok: true, points: c.points, model: c.model, cached: true, costUsd: 0, monthUsd: aiRound_(month.usd), limitUsd: month.limit }; }
    if (month.usd >= month.limit) return { ok: false, error: 'Monthly AI limit reached', monthUsd: aiRound_(month.usd), limitUsd: month.limit };
    const reply = await aiClaude_(d, model, vaiTask_(), user, '', VAI_SYSTEM);
    const cost = reply.usage ? aiCost_(reply.model || model, reply.usage) : 0;
    // one ai_calls row per call (what Claude used is paid even when the answer is refused or not usable)
    await aiLog_(d, 'variation_insight ' + brand, reply.model || model, reply.usage, cost, brand, who.email, reply.ok, reply.ok ? 'ok' : reply.reason, who.email);
    const now = await aiMonth_(d);
    const spent = { costUsd: aiRound_(cost), monthUsd: aiRound_(now.usd), limitUsd: now.limit };
    if (!reply.ok) return { ok: false, error: reply.reason, ...spent };
    const raw: unknown[] = reply.json && Array.isArray(reply.json.points) ? reply.json.points : [];
    const points = raw.map(x => aiCut_(x, VAI_POINT_LEN)).filter(Boolean).slice(0, VAI_POINTS_MAX);
    if (!points.length) return { ok: false, error: 'The AI gave no points', ...spent };
    if (!saiNumbersOk_(points.join('\n'), facts)) {
      await aiLog_(d, 'variation_insight ' + brand, reply.model || model, null, 0, brand, who.email, false, 'refused: a number not in the facts', who.email);
      return { ok: false, error: 'The AI named a number that is not on the screen — Sellora\'s own points are shown', ...spent };
    }
    const used = reply.model || model;
    try { cache.put(ck, JSON.stringify({ points, model: used }), AI_CACHE_S); } catch { /* answered anyway */ }
    return { ok: true, points, model: used, cached: false, ...spent };
  } catch (err) {
    return { ok: false, error: 'The AI points failed: ' + String((err && (err as Error).message) || err).slice(0, 200) };
  }
}
