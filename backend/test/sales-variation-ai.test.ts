/* NEW (16 Dec 2026): POST ai:variation_insight — Claude's 3–6 points for Sales → Variation Insights, through the real door
 * with stand-ins only (memory stores, a stand-in Claude, a stand-in sign-in check). No real Claude call, no Amazon request.
 * Uses the shared sales stand-in (test/sales-standin.ts) as it is: imported, not changed. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MemoryAiCallStore } from '../src/core/db/ai-calls.ts';
import { MemoryAiSavedStore } from '../src/core/db/ai-saved.ts';
import * as VAI from '../src/modules/sales/variation-ai.ts';
import { routes } from '../src/modules/sales/index.ts';
import { salesServer, same, type ClaudeAnswer, type ClaudeReq } from './sales-standin.ts';
import type { Writer } from '../src/core/auth/writer-of.ts';

const PAT: Writer = { email: 'pat@ridhi.test' };
const KEY = { CLAUDE_API_KEY: 'sk-test-NEVER-SHOWN' };
const FINDINGS = [
  'Restock Sage Green 60x90: 12 days of stock left, sells 9 a day',
  'Red gets 22% of ad spend but 6% of sales ($1,240 of ads)',
  'Blue sales +38% vs the same period last year ($4,560 more)',
];
function facts(window: string, o: Record<string, unknown> = {}) {
  return { brand: 'Ridhi', period: 'month', window, compare: 'previous period',
    totals: { sales: '$48,200', salesChange: '+6.1%', units: '1,930', adSpend: '$5,300', tacos: '11.0%' }, findings: FINDINGS, ...o };
}
const USAGE = { input_tokens: 1000, output_tokens: 200, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };   // $0.0002 on Haiku
const reply = (o: { points?: unknown; text?: string; stop?: string; model?: string } = {}): ClaudeAnswer => ({ json: {
  id: 'msg_1', type: 'message', role: 'assistant', model: o.model ?? 'claude-haiku-5-5', stop_reason: o.stop ?? 'end_turn', usage: USAGE,
  content: [{ type: 'text', text: o.text ?? JSON.stringify({ points: o.points }) }] } });
const GOOD = ['Restock Sage Green 60x90 first: 12 days of stock left at 9 a day.', 'Cut Red\'s ads: 22% of ad spend for 6% of sales.',
  'Blue is growing: +38% vs the same period last year.'];
/** The stand-in Claude: what it answers depends on the facts' window. */
function claude(r: ClaudeReq): ClaudeAnswer | undefined {
  const user = String(r.body.messages[0]?.content ?? '');
  const f = JSON.parse(user.slice(user.indexOf('FACTS: ') + 7)) as { window: string };
  switch (f.window) {
    case 'Nov 2026 vs Oct 2026': return reply({ points: GOOD });
    case 'Oct 2026 vs Sep 2026': return reply({ points: ['Sales rose 7% this month.'] });            // a number not in the facts
    case 'Sep 2026 vs Aug 2026': return { status: 429, json: { type: 'error', error: { type: 'rate_limit_error', message: 'slow down' } } };
    case 'Aug 2026 vs Jul 2026': return reply({ stop: 'refusal', text: '' });
    case 'Jul 2026 vs Jun 2026': return reply({ points: ['  ', ''] });
    case 'Jun 2026 vs May 2026': return reply({ text: 'Here are your points.' });
    case 'May 2026 vs Apr 2026': return reply({ points: [...Array.from({ length: 8 }, (_, i) => `Point ${'ABCDEFGH'[i]} about Sage Green 60x90.`), 'x'.repeat(400)] });
    case 'Apr 2026 vs Mar 2026': return reply({ points: ['Restock Sage Green 60x90: 12 days left.'], model: 'claude-haiku-5-5-20261101' });
    default: return undefined;
  }
}
const ask = (brand: string, f?: unknown) => ({ key: 'k', idToken: 'tok', ai: 'variation_insight', brand, ...(f === undefined ? {} : { facts: f }) });
const errOf = (a: unknown) => (a as { error?: string }).error ?? 'ok';
/** The page names the route in the address (?route=…), as the other NEW routes do: Code.gs's POST list stays as it is. */
async function send(s: Awaited<ReturnType<typeof salesServer>>, body: Record<string, unknown>) {
  const r = await s.app.inject({ method: 'POST', url: '/exec?route=ai:variation_insight', headers: { 'content-type': 'text/plain' }, payload: JSON.stringify(body) });
  assert.equal(r.statusCode, 200, r.payload);
  return r.json();
}

test('ai:variation_insight is a NEW sales route (no Apps Script original), behind the sign-in check; never in parity', async () => {
  const r = routes.find(x => x.key === 'POST ai:variation_insight');
  assert.ok(r, 'registered');
  assert.equal(r!.module, 'sales');
  assert.ok(r!.replaces.startsWith('NEW'), r!.replaces);
  const { EXAMPLES, BATCHES } = await import('../../tools/parity.ts');
  assert.equal(EXAMPLES['POST ai:variation_insight'], undefined, 'nothing to compare with');
  assert.ok(!Object.values(BATCHES).some(b => b.includes('POST ai:variation_insight')));
  // the page's date range (25 Dec 2026): any dates, the year to date, and no comparison are known words too
  for (const [period, compare] of [['custom range', 'no comparison'], ['year to date', 'same period last year']] as const) {
    same(VAI.vaiFacts_(facts('Dec 1–20, 2026', { period, compare }) as never)?.period, period);
  }
  // the prompt: the rules that keep it honest
  assert.match(VAI.VAI_SYSTEM, /use ONLY the facts given/);
  assert.match(VAI.VAI_SYSTEM, /Copy every number EXACTLY/);
  assert.match(VAI.VAI_SYSTEM, /Answer ONLY with the JSON object: \{ "points": \["…", "…"\] \}\./);
  assert.doesNotMatch(VAI.VAI_SYSTEM, /\d/, 'the prompt has no digits of its own (they could look like facts)');
  // only with ?route= in the address: a plain POST { ai: 'variation_insight' } is Code.gs's "Unknown POST action." (POST_ORDER unchanged)
  const s = await salesServer({ env: KEY, claude, writer: () => PAT });
  same(await s.post(ask('SP', facts('Nov 2026 vs Oct 2026'))), { ok: false, error: 'Unknown POST action.' });
  assert.equal(s.claude.length, 0);
  await s.app.close();
});

test('ai:variation_insight: points for both brands and both together; the same facts again → the kept answer, free; one ai_calls row per call; no Amazon', async () => {
  const s = await salesServer({ env: KEY, claude, writer: () => PAT });
  const a1 = await send(s, ask('SP', facts('Nov 2026 vs Oct 2026')));
  same(a1, { ok: true, points: GOOD, model: 'claude-haiku-5-5', cached: false, costUsd: 0.0002, monthUsd: 0.0002, limitUsd: 50 });
  const a2 = await send(s, ask('sp', facts('Nov 2026 vs Oct 2026')));
  same(a2, { ok: true, points: GOOD, model: 'claude-haiku-5-5', cached: true, costUsd: 0, monthUsd: 0.0002, limitUsd: 50 });
  const a3 = await send(s, ask('CPC', facts('Nov 2026 vs Oct 2026', { brand: 'CPC' })));
  same([errOf(a3), (a3 as { cached: boolean }).cached], ['ok', false]);
  const a4 = await send(s, ask('ALL', facts('Nov 2026 vs Oct 2026', { brand: 'Ridhi + CPC', period: 'quarter', compare: 'same period last year' })));
  same([errOf(a4), (a4 as { monthUsd: number }).monthUsd], ['ok', 0.0006]);
  assert.equal(s.claude.length, 3, 'one call each, none for the kept answer');
  // the question sent: the prompt, the fast model, the JSON schema, the cleaned facts
  const b = s.claude[0]!.body;
  assert.equal(b.system[0]!.text, VAI.VAI_SYSTEM);
  assert.equal(b.model, 'claude-haiku-5-5');
  same(b.output_config, { effort: 'low', format: { type: 'json_schema', schema: VAI.vaiTask_().schema } });
  const user = String(b.messages[0]!.content);
  assert.ok(user.startsWith('TASK: variation_insight\nFACTS: '));
  same(JSON.parse(user.slice(user.indexOf('FACTS: ') + 7)), facts('Nov 2026 vs Oct 2026'));
  // the AI log: one row per Claude call, with who asked and the brand
  const rows = (s.aiCalls as MemoryAiCallStore).rows;
  same(rows.map(r => [r.route, r.brand, r.user_email, r.usd, r.ok, r.note]), [
    ['variation_insight SP', 'SP', 'pat@ridhi.test', 0.0002, true, 'ok'],
    ['variation_insight CPC', 'CPC', 'pat@ridhi.test', 0.0002, true, 'ok'],
    ['variation_insight ALL', 'ALL', 'pat@ridhi.test', 0.0002, true, 'ok'],
  ]);
  for (const r of rows) assert.ok(!JSON.stringify(r).includes('NEVER-SHOWN'), 'the key is never in a row');
  same(await (s.aiSaved as MemoryAiSavedStore).all('sales_insight'), {});   // nothing kept beyond the 6-hour cache
  assert.equal(s.calls.length, 0, 'no Amazon request');
  await s.app.close();
});

test('ai:variation_insight: every error before Claude (brand, missing facts, facts not in form, not signed in) costs nothing', async () => {
  const s = await salesServer({ env: KEY, claude, writer: () => PAT });
  const answers = [
    await send(s, ask('XX', facts('Nov 2026 vs Oct 2026'))),
    await send(s, ask('SP')),                                                                  // missing parameter
    await send(s, ask('SP', 'not an object')),
    await send(s, ask('SP', facts('Nov 2026 vs Oct 2026', { findings: [] }))),                // empty: no finding to talk about
    await send(s, ask('SP', facts('Nov 2026 vs Oct 2026', { findings: ['   ', ''] }))),
    await send(s, ask('SP', facts('Nov 2026 vs Oct 2026', { brand: 'Somebody' }))),
    await send(s, ask('SP', facts('Nov 2026 vs Oct 2026', { period: 'year' }))),
    await send(s, ask('SP', facts('Nov 2026 vs Oct 2026', { compare: 'yesterday' }))),
    await send(s, ask('SP', facts(''))),
  ];
  same(answers.map(errOf), ['brand must be SP, CPC or ALL', ...Array(8).fill('The findings sent are not in the expected form')]);
  assert.equal(s.claude.length, 0);
  assert.equal((s.aiCalls as MemoryAiCallStore).rows.length, 0);
  await s.app.close();
  // nobody signed in: refused by the route, as ai:sales_insight
  const t = await salesServer({ env: KEY, claude });
  same(await send(t, ask('SP', facts('Nov 2026 vs Oct 2026'))), { ok: false, error: 'Sign in again — the backend could not confirm who you are (no token sent).' });
  assert.equal(t.claude.length, 0);
  await t.app.close();
});

test('ai:variation_insight: AI off (no CLAUDE_API_KEY) → "AI not set up yet", no call; the monthly limit is checked before calling; a kept answer is still free at the limit; AI_MODEL_FAST names the model', async () => {
  const off = await salesServer({ claude, writer: () => PAT });
  same(await send(off, ask('SP', facts('Nov 2026 vs Oct 2026'))), { ok: false, error: 'AI not set up yet' });
  same(await send(off, ask('CPC', facts('Nov 2026 vs Oct 2026', { brand: 'CPC' }))), { ok: false, error: 'AI not set up yet' });
  assert.equal(off.claude.length, 0);
  await off.app.close();
  const s = await salesServer({ env: { ...KEY, AI_MONTH_LIMIT_USD: '0.0003', AI_MODEL_FAST: 'claude-haiku-5-5-20261101' }, claude, writer: () => PAT });
  const a = [
    await send(s, ask('SP', facts('Nov 2026 vs Oct 2026'))),                                  // $0.0002 spent
    await send(s, ask('CPC', facts('Nov 2026 vs Oct 2026', { brand: 'CPC' }))),              // under the limit: $0.0004
    await send(s, ask('SP', facts('Apr 2026 vs Mar 2026'))),                                  // at / over: no call
    await send(s, ask('SP', facts('Nov 2026 vs Oct 2026'))),                                  // asked before: the kept answer, free
  ];
  same(a.map(x => [errOf(x), (x as { monthUsd: number }).monthUsd]), [['ok', 0.0002], ['ok', 0.0004], ['Monthly AI limit reached', 0.0004], ['ok', 0.0004]]);
  same((a[3] as { cached: boolean }).cached, true);
  assert.equal(s.claude.length, 2);
  assert.equal(s.claude[0]!.body.model, 'claude-haiku-5-5-20261101');
  await s.app.close();
});

test('ai:variation_insight: a number not in the facts is refused (and logged as a $0 row); every Claude failure is said plainly; points cut to 6', async () => {
  const s = await salesServer({ env: KEY, claude, writer: () => PAT });
  const answers = [];
  for (const w of ['Oct 2026 vs Sep 2026', 'Sep 2026 vs Aug 2026', 'Aug 2026 vs Jul 2026', 'Jul 2026 vs Jun 2026', 'Jun 2026 vs May 2026', 'May 2026 vs Apr 2026']) {
    answers.push(await send(s, ask('CPC', facts(w, { brand: 'CPC' }))));
  }
  same(answers.map(errOf), ['The AI named a number that is not on the screen — Sellora\'s own points are shown', 'The AI is busy — try again in a minute',
    'The AI declined this one', 'The AI gave no points', 'The AI did not answer in the expected form — try again', 'ok']);
  same(answers[0], { ok: false, error: 'The AI named a number that is not on the screen — Sellora\'s own points are shown', costUsd: 0.0002, monthUsd: 0.0002, limitUsd: 50 });
  const six = (answers[5] as { points: string[] }).points;
  assert.equal(six.length, VAI.VAI_POINTS_MAX);
  same(six, ['A', 'B', 'C', 'D', 'E', 'F'].map(x => `Point ${x} about Sage Green 60x90.`));
  // the refusal: the call's own row, then a $0 row saying why
  const rows = (s.aiCalls as MemoryAiCallStore).rows;
  same(rows.slice(0, 2).map(r => [r.route, r.usd, r.ok, r.note]), [['variation_insight CPC', 0.0002, true, 'ok'], ['variation_insight CPC', 0, false, 'refused: a number not in the facts']]);
  // a refused answer is not kept: asked again, Claude is asked again
  await send(s, ask('CPC', facts('Oct 2026 vs Sep 2026', { brand: 'CPC' })));
  assert.equal(s.claude.length, 7);
  await s.app.close();
});

test('vaiFacts_: only the fields the prompt names; texts cut; at most 14 findings; unknown totals dropped', () => {
  const many = Array.from({ length: 20 }, (_, i) => `Finding ${i + 1} ` + 'y'.repeat(300));
  const f = VAI.vaiFacts_({ ...facts('Nov 2026 vs Oct 2026'), findings: many, totals: { sales: '$1', secret: 'x', units: ' 12 ' }, extra: 'dropped' });
  same(Object.keys(f), ['brand', 'period', 'window', 'compare', 'totals', 'findings']);
  same(f.totals, { sales: '$1', units: '12' });
  assert.equal(f.findings.length, VAI.VAI_FINDINGS_MAX);
  assert.ok(f.findings.every((x: string) => x.length <= VAI.VAI_FINDING_LEN));
  same(VAI.vaiFacts_(null), null);
  same(VAI.vaiFacts_({ ...facts('Nov 2026 vs Oct 2026'), findings: 'one' }), null);
});
