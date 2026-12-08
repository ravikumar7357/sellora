/* PLAN MY MOVES — ListingAI.gs aiPlan_, translated line for line (batch 8, 8 Dec 2026): aiPlan_, aiPlanPct_, aiPlanDay_.
 * The prompt and the task are plan-prompt.ts (copied character for character).
 *
 *   POST { key, idToken, ai: 'plan', brand: 'SP'|'CPC'|'ALL', day: 'yyyy-MM-dd', rows, rules, noTarget, want }
 *        Search Term Analysis (ads/search-terms.js) sends its own top ~50 suggestions; Claude groups and orders them into at
 *        most 7 moves, and a move may only name keys that were in the rows.
 *        { ok: true, model, moves: [{ title, why, keys }], cached, costUsd, monthUsd, limitUsd } or { ok: false, error, … }.
 *        Never throws.
 *
 * IT ONLY WRITES A PLAN. Nothing here calls Amazon: no bid, budget, campaign or keyword changes. The page then ticks the rows
 * a move names, and anything that really changes ads goes through the page's own review list later — not through here.
 * What it writes is Sellora's own: one sellora.ai_calls row per Claude call, today's count (AI_PLAN_DAY) and the 6-hour
 * answer cache. test/ads-8-plan.test.ts checks that the only request it ever sends goes to Claude.
 *
 * THE SAME CLAUDE RULES AS ai:ask (the engine is ListingAI.gs's, shared: modules/listing/ai.ts): CLAUDE_API_KEY empty → "AI
 *   not set up yet"; this month's spend (the sum of sellora.ai_calls) is checked BEFORE any call against AI_MONTH_LIMIT_USD
 *   (default 50); every Claude call is one ai_calls row (the "AI log" tab + AI_USAGE_<yyyyMM> before), with who asked.
 * AT MOST AI_PLAN_MAX_DAY (6) CLAUDE CALLS PER BRAND PER DAY: the Script Property AI_PLAN_DAY, kept as the same stored value
 *   in sellora.job_cursor (core/gas/properties.ts), counted BEFORE the call — a call that fails still counts.
 * The model: AI_MODEL_PLAN, else AI_MODEL_FAST, else claude-haiku-5-5. Code.gs answers "Sign in again — …" before this when
 * nobody is signed in (index.ts), even while REQUIRE_SIGNIN is not 1. */
import { AI_CACHE_S, aiClaude_, aiCost_, aiCut_, aiHash_, aiLog_, aiMonth_, aiRound_ } from '../listing/ai.ts';
import { formatDate } from '../../core/gas/utilities.ts';
import type { Writer } from '../../core/auth/writer-of.ts';
import { prop_, type AdsDeps, type J } from './plumbing.ts';
import { AI_PLAN, AI_PLAN_DAY, AI_PLAN_MAX_DAY, AI_PLAN_SYSTEM } from './plan-prompt.ts';

/** ListingAI.gs aiNum_ (the shared engine keeps its own private): a number, or null when it is not one. */
const aiNum_ = (v: unknown) => { const n = Number(v); return isFinite(n) ? n : null; };

/** A % Sellora sent, or null when it sent none (null, '', not a number). A target or break-even of 0 or less is none too; an ACoS may be 0. */
export function aiPlanPct_(v: unknown, zeroOk?: boolean): number | null {
  if (v == null || v === '') return null;
  const n = Number(v);
  return isFinite(n) && (n > 0 || (zeroOk && n === 0)) ? n : null;
}

/** Today's count of Plan my moves calls per brand (Script Property AI_PLAN_DAY: { day, n: { SP, CPC, ALL } }). add > 0 adds to it. */
export async function aiPlanDay_(d: AdsDeps, brand?: string, day?: string, add?: number): Promise<J> {
  const props = d.stored();
  let st: J;
  try { st = JSON.parse((await props.getProperty(AI_PLAN_DAY)) || '{}') || {}; } catch { st = {}; }
  if (day && st.day !== day) st = { day: day, n: {} };
  st.n = st.n || {};
  if (brand && add) { st.n[brand] = (st.n[brand] || 0) + add; await props.setProperty(AI_PLAN_DAY, JSON.stringify(st)); }
  return st;
}

/**
 * POST { ai: 'plan', brand, day, rows, rules, want } — Code.gs doPost sends it here only for a signed-in person (who.email).
 * Answers { ok: true, model, moves: [{ title, why, keys }], cached, costUsd, monthUsd, limitUsd } or { ok: false, error }.
 * Never throws. A move only ever names keys Sellora sent in rows; a move with none is dropped.
 */
export async function aiPlan_(d: AdsDeps, p: J, who: Writer | null): Promise<J> {
  try {
    p = p || {};
    if (!who || !who.email) return { ok: false, error: 'Sign in again — the backend could not confirm who you are' };
    if (!prop_(d, 'CLAUDE_API_KEY')) return { ok: false, error: 'AI not set up yet' };
    const brand = String(p.brand || '').toUpperCase();
    if (brand !== 'SP' && brand !== 'CPC' && brand !== 'ALL') return { ok: false, error: 'brand must be SP, CPC or ALL' };
    const today = formatDate(new Date(d.now()), d.config.SCRIPT_TZ || 'Asia/Kolkata', 'yyyy-MM-dd');
    const day = /^\d{4}-\d{2}-\d{2}$/.test(String(p.day || '')) ? String(p.day) : today;
    // the rows, cleaned: only the fields the prompt names, numbers as numbers, keys kept EXACTLY as Sellora sent them
    // (a plain object, as the old code's: a key every object already has — "constructor", "toString" — counts as seen)
    const keys: J = {}, rows: J[] = [];
    (Array.isArray(p.rows) ? p.rows : []).slice(0, 50).forEach((r: J) => {
      if (!r || typeof r !== 'object') return;
      const k = r.k == null ? '' : String(r.k);
      if (!k || k.length > 200 || keys[k]) return;
      keys[k] = 1;
      rows.push({ k: k, brand: aiCut_(r.brand, 4), what: aiCut_(r.what, 160), type: aiCut_(r.type, 40), next: aiCut_(r.next, 80), kind: aiCut_(r.kind, 40),
        c: aiNum_(r.c), sp: aiNum_(r.sp), o: aiNum_(r.o), s: aiNum_(r.s), acos: aiPlanPct_(r.acos, true),
        // A4 (24 Nov 2026): a target / break-even only when Sellora really sent one. aiNum_(null) is 0, which read as "target 0%".
        tgt: aiPlanPct_(r.tgt), be: aiPlanPct_(r.be), brandLimit: r.brandTerm ? aiPlanPct_(r.brandLimit) : null,
        cp: aiCut_(r.cp, 120), season: aiCut_(r.season, 40), brandTerm: !!r.brandTerm });
    });
    if (!rows.length) return { ok: false, error: 'No rows to plan' };
    // the brands with no target at all (Sellora's noTarget): named to Claude so it never speaks of a target for them
    const noTarget = (Array.isArray(p.noTarget) ? p.noTarget : []).map((b: J) => String(b).toUpperCase())
      .filter((b: string, i: number, a: string[]) => (b === 'SP' || b === 'CPC') && a.indexOf(b) === i);
    const rules = (Array.isArray(p.rules) ? p.rules : []).slice(0, 20).map((x: J) => {
      x = x || {};
      return { id: aiCut_(x.id, 40), title: aiCut_(x.title, 160),
        keys: (Array.isArray(x.keys) ? x.keys : []).map((k: J) => String(k)).filter((k: string) => keys[k]).slice(0, 50) };
    });
    const month = await aiMonth_(d);
    if (month.usd >= month.limit) return { ok: false, error: 'Monthly AI limit reached', monthUsd: aiRound_(month.usd), limitUsd: month.limit };
    // Plan my moves has its own model setting (claude-sonnet-5-5 since 20 Nov), so the quick rewrite button stays on AI_MODEL_FAST
    const model = prop_(d, 'AI_MODEL_PLAN') || prop_(d, 'AI_MODEL_FAST') || 'claude-haiku-5-5';
    const user = 'TASK: plan\nFACTS: ' + JSON.stringify({ brand: brand, day: day, rows: rows, rules: rules, noTarget: noTarget, want: aiCut_(p.want, 300) });
    // the same rows the same day: the kept plan, free (aiplan2_: the prompt changed on 24 Nov, so a plan kept under aiplan1_ is not reused)
    const cache = d.cache;
    const ck = 'aiplan2_' + aiHash_([brand, day, model, user].join('\u0001'));
    const hit = cache.get(ck);
    if (hit) { const kept = JSON.parse(hit); return { ok: true, model: kept.model, moves: kept.moves, cached: true, costUsd: 0, monthUsd: aiRound_(month.usd), limitUsd: month.limit }; }
    const done = ((await aiPlanDay_(d, brand, today)).n || {})[brand] || 0;
    if (done >= AI_PLAN_MAX_DAY) return { ok: false, error: 'Plan my moves was already planned ' + done + ' times today for this brand — Sellora\'s own plan is shown instead', monthUsd: aiRound_(month.usd), limitUsd: month.limit };
    await aiPlanDay_(d, brand, today, 1);                          // counted before the call: a call that fails still counts
    const reply = await aiClaude_(d, model, AI_PLAN, user, '', AI_PLAN_SYSTEM);
    const cost = reply.usage ? aiCost_(reply.model || model, reply.usage) : 0;
    // aiSpend_ + aiLog_ in one: one ai_calls row (what Claude used is paid even when the answer is refused or not usable)
    await aiLog_(d, 'plan ' + brand, reply.model || model, reply.usage, cost, brand, who.email, reply.ok, reply.ok ? 'ok' : reply.reason, who.email);
    const now = await aiMonth_(d);
    if (!reply.ok) return { ok: false, error: reply.reason, costUsd: aiRound_(cost), monthUsd: aiRound_(now.usd), limitUsd: now.limit };
    const moves = ((reply.json && reply.json.moves) || []).map((m: J) => {
      m = m || {};
      const seen: J = {};
      const ks = (Array.isArray(m.keys) ? m.keys : []).map((k: J) => String(k))
        .filter((k: string) => { if (!keys[k] || seen[k]) return false; seen[k] = 1; return true; });
      return { title: aiCut_(m.title, 120), why: aiCut_(m.why, 300), keys: ks };
    }).filter((m: J) => m.title && m.keys.length).slice(0, 7);
    if (!moves.length) return { ok: false, error: 'The AI gave no usable moves — Sellora\'s own plan is shown instead', costUsd: aiRound_(cost), monthUsd: aiRound_(now.usd), limitUsd: now.limit };
    const used = reply.model || model;
    try { cache.put(ck, JSON.stringify({ model: used, moves: moves }), AI_CACHE_S); } catch { /* answered anyway */ }
    return { ok: true, model: used, moves: moves, cached: false, costUsd: aiRound_(cost), monthUsd: aiRound_(now.usd), limitUsd: now.limit };
  } catch (err) {
    return { ok: false, error: 'The AI plan failed: ' + String((err && (err as Error).message) || err).slice(0, 200) };
  }
}
