/* Batch 8 (Vishesh) — POST ai:plan, "Plan my moves" (ListingAI.gs aiPlan_), through the real door with stand-ins only (memory
 * stores, a stand-in Claude, a stand-in sign-in check). No real Claude, Amazon or database.
 *
 * The strongest check: THE OLD CODE ITSELF. ListingAI.gs (the read-only copy) is run in a sandbox with stand-ins for Apps
 * Script's services (Script Properties, CacheService, UrlFetchApp → the same stand-in Claude), on the same clock as the new
 * backend, and every answer, every request sent to Claude and the stored day count (AI_PLAN_DAY) must be the same.
 * Then what only the new backend has: the door (sign-in, WRITE_KEY, REQUIRE_SIGNIN, AUTH_PROVIDER=none), the AI log rows, no
 * database, and parity's POST examples. And the one thing that matters most: ai:plan NEVER sends a request to Amazon. */
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { computeDigest, base64EncodeWebSafe, DigestAlgorithm, formatDate } from '../src/core/gas/utilities.ts';
import { MemoryAiCallStore } from '../src/core/db/ai-calls.ts';
import { MemoryPropertyStore } from '../src/core/gas/properties.ts';
import { SAVING_OFF } from '../src/core/auth/who-is.ts';
import { AmazonWritesOffError, guardAmazonWrite } from '../src/core/amazon/writes.ts';
import type { Writer } from '../src/core/auth/writer-of.ts';
import { AI_PLAN, AI_PLAN_DAY, AI_PLAN_MAX_DAY, AI_PLAN_SYSTEM } from '../src/modules/ads/plan-prompt.ts';
import { aiPlan_, aiPlanPct_ } from '../src/modules/ads/plan.ts';
import { adsServer, same, type ClaudeAnswer, type ClaudeReq } from './ads-standin.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const GS = (f: string) => readFileSync(join(HERE, '..', 'apps-script', f), 'utf8');
const SRC = (f: string) => readFileSync(join(HERE, '..', 'src', 'modules', 'ads', f), 'utf8');
const NOW = Date.parse('2026-12-08T10:00:00Z');                 // 15:30 in Asia/Kolkata: "today" is 2026-12-08
const DAY = '2026-12-08';
const KEY = 'sk-test-NEVER-SHOWN-8';
const copy = <T>(x: T): T => JSON.parse(JSON.stringify(x));
const PAT: Writer = { email: 'pat@ridhi.test' };

/* ================================ the old code, run as it is ================================ */

let clock = NOW;
/** Moves both clocks: the sandbox's Date and the new backend's (mock.timers). */
const tick = (ms: number) => { clock += ms; mock.timers.tick(ms); };
type Sandbox = Record<string, unknown>;
const fn = (ctx: Sandbox, name: string) => ctx[name] as (...a: unknown[]) => unknown;

/** ListingAI.gs with Script Properties, CacheService (with its time limit), UrlFetchApp (→ the stand-in Claude) and Utilities. */
function oldPlan(props: Record<string, string>, claude: (r: ClaudeReq) => ClaudeAnswer | undefined) {
  const cache = new Map<string, { v: string; until: number }>();
  const sent: ClaudeReq[] = [];
  const ctx: Sandbox = {
    __now: () => clock,
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k: string) => props[k] ?? null, setProperty: (k: string, v: unknown) => { props[k] = String(v); } }) },
    prop_: (k: string) => { const v = props[k]; return v ? String(v).trim() : ''; },
    CacheService: { getScriptCache: () => ({
      get: (k: string) => { const e = cache.get(k); return e && e.until > clock ? e.v : null; },
      put: (k: string, v: string, s: number) => { cache.set(k, { v, until: clock + (s || 600) * 1000 }); },
    }) },
    UrlFetchApp: { fetch: (url: string, o: { headers: Record<string, string>; payload: string }) => {
      const r: ClaudeReq = { url, headers: { ...o.headers }, body: JSON.parse(o.payload) };
      sent.push(r);
      const a = claude(r);
      if (!a) throw new Error('Address unavailable: ' + url);         // Apps Script's own words for "no answer at all"
      const text = a.text ?? JSON.stringify(a.json ?? {});
      return { getResponseCode: () => a.status ?? 200, getContentText: () => text };
    } },
    Utilities: { computeDigest, base64EncodeWebSafe, DigestAlgorithm, Charset: { UTF_8: 'UTF-8' },
      formatDate: (d: Date, tz: string, p: string) => formatDate(new Date(d.getTime()), tz, p) },
    Session: { getScriptTimeZone: () => 'Asia/Kolkata' },
    Logger: { log: () => undefined },
  };
  vm.createContext(ctx);
  vm.runInContext(`(function () {
    var D = Date;
    function FD() {
      if (!(this instanceof FD)) return new D(__now()).toString();
      if (!arguments.length) return new D(__now());
      return new (Function.prototype.bind.apply(D, [null].concat(Array.prototype.slice.call(arguments))))();
    }
    FD.now = function () { return __now(); }; FD.UTC = D.UTC; FD.parse = D.parse; FD.prototype = D.prototype;
    Date = FD;
  })();`, ctx);
  vm.runInContext(GS('ListingAI.gs'), ctx, { filename: 'ListingAI.gs' });
  return { ask: (p: Record<string, unknown>, who: Writer | null) => copy(fn(ctx, 'aiPlan_')(copy(p), copy(who))) as Record<string, unknown>, props, sent, ctx };
}

/* ================================ the same prompt, task, limits, texts ================================ */

test('ai:plan copies ListingAI.gs exactly: AI_PLAN_SYSTEM character for character, the task, the daily limit, every error text; aiPlanPct_ gives the same answers', async () => {
  const old = oldPlan({}, () => undefined).ctx;
  assert.equal(AI_PLAN_SYSTEM, old.AI_PLAN_SYSTEM, 'the system prompt, character for character');
  assert.equal(JSON.stringify(AI_PLAN), JSON.stringify(old.AI_PLAN), 'fast / effort / schema, in order');
  assert.equal(AI_PLAN_MAX_DAY, old.AI_PLAN_MAX_DAY);
  assert.equal(AI_PLAN_DAY, 'AI_PLAN_DAY');
  // every error text of aiPlan_, word for word (and Code.gs's sign-in line in index.ts)
  const all = GS('ListingAI.gs'), gs = all.slice(all.indexOf('function aiPlan_'), all.indexOf('/* ============================== the log')), ts = SRC('plan.ts');
  const texts = [...gs.matchAll(/error: '((?:[^'\\]|\\.)*)'/g)].map(m => m[1]!);
  assert.ok(texts.length >= 7, String(texts.length));
  for (const t of new Set(texts)) assert.ok(ts.includes("'" + t + "'"), 'missing error text: ' + t);
  assert.ok(SRC('index.ts').includes("'Sign in again — the backend could not confirm who you are (' + c.who?.why + ').'"));
  assert.match(GS('Code.gs'), /if \(p\.ai === 'plan'\) return json_\(who\.email \? aiPlan_\(p, who\) : \{ ok: false, error: 'Sign in again — the backend could not confirm who you are \(' \+ who\.why \+ '\)\.' \}\);/);
  // the model: AI_MODEL_PLAN, else AI_MODEL_FAST, else Haiku — and the cache key's name (aiplan2_)
  assert.match(gs, /var model = prop_\('AI_MODEL_PLAN'\) \|\| prop_\('AI_MODEL_FAST'\) \|\| 'claude-haiku-5-5';/);
  assert.match(ts, /const model = prop_\(d, 'AI_MODEL_PLAN'\) \|\| prop_\(d, 'AI_MODEL_FAST'\) \|\| 'claude-haiku-5-5';/);
  assert.ok(gs.includes("'aiplan2_' + aiHash_([brand, day, model, user].join('\\u0001'))") && ts.includes("'aiplan2_' + aiHash_([brand, day, model, user].join('\\u0001'))"));
  // a target / break-even / ACoS as Sellora sends them, against the old function
  for (const v of [null, undefined, '', ' ', '0', 0, -1, '12.5', 13.9, 'abc', 'Infinity', true, [], [5], {}])
    for (const z of [false, true]) same(aiPlanPct_(v, z), fn(old, 'aiPlanPct_')(v, z));
  // nobody signed in, called directly (the route answers first, with the reason): the old answer, and nothing else is touched
  same(await aiPlan_({} as never, { brand: 'SP' }, null), fn(old, 'aiPlan_')({ brand: 'SP' }, null));
  same(await aiPlan_({} as never, { brand: 'SP' }, { why: 'expired' }), { ok: false, error: 'Sign in again — the backend could not confirm who you are' });
});

/* ================================ the stand-in Claude ================================ */

const USAGE = { input_tokens: 1000, output_tokens: 200, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };   // $0.004 on Sonnet, $0.0002 on Haiku
const reply = (model: string, o: { moves?: unknown; text?: string; stop?: string } = {}): ClaudeAnswer => ({ json: {
  id: 'msg_1', type: 'message', role: 'assistant', model, stop_reason: o.stop ?? 'end_turn', usage: USAGE,
  content: [{ type: 'text', text: o.text ?? JSON.stringify({ moves: o.moves }) }] } });
const move = (title: unknown, keys: unknown[], why = 'Spend $40 with no sale.') => ({ title, why, keys });
const GOOD_MOVES = [
  move('Negate the burners', ['r1', 'r2', 'zz-not-sent', 'r1']),        // r1 twice and a key Sellora never sent: r1, r2 kept
  move('', ['r3']),                                                     // no title: dropped
  move('Only invented keys', ['nope', 'never']),                        // no key Sellora sent: dropped
  move('  Raise   the\n winners  ' + 'x'.repeat(130), ['r3'], '  Two rows sell  under target. ' + 'w'.repeat(320)),   // cut to 120 / 300
];
/** The stand-in Claude: what it answers depends on FACTS.want (the page's own words, here a scenario's name). */
function claude(r: ClaudeReq): ClaudeAnswer | undefined {
  const user = String(r.body.messages[0]?.content ?? '');
  const want = String(JSON.parse(user.slice(user.indexOf('FACTS: ') + 7)).want);
  const m = r.body.model;
  switch (want) {
    case 'good': case 'good2': return reply(m, { moves: GOOD_MOVES });
    case 'eight': return reply(m, { moves: Array.from({ length: 8 }, (_, i) => move('Move ' + (i + 1), ['r' + ((i % 4) + 1)])) });
    case 'messy': return reply(m, { moves: [move('Odd keys', ['7', 'constructor', 'toString', 'r1', 'r1', 'unknown', 7])] });
    case 'none': return reply(m, { moves: [] });
    case 'notarray': return reply(m, { moves: { title: 'x' } });
    case 'busy': return { status: 429, json: { type: 'error', error: { type: 'rate_limit_error', message: 'slow down' } } };
    case 'down': return { status: 500, text: 'oops' };
    case 'key': return { status: 401, json: { error: { message: 'invalid x-api-key' } } };
    case 'bad400': return { status: 400, json: { error: { message: 'messages: too long' } } };
    case 'refusal': return reply(m, { stop: 'refusal', text: '' });
    case 'cut': return reply(m, { stop: 'max_tokens', text: '{"moves":[{"title":"Neg' });
    case 'prose': return reply(m, { text: 'Here is your plan: negate the burners.' });
    default: return undefined;                                           // no answer at all (the network failed)
  }
}

/* ================================ the page's rows ================================ */

const ROW = (k: unknown, o: Record<string, unknown> = {}) => ({ k, brand: 'SP', what: 'black napkins', type: 'term', next: 'negate', kind: 'burn',
  c: 40, sp: '12.5', o: 0, s: 0, acos: null, tgt: 30, be: 45, cp: 'SP | Napkins | Auto', season: '', brandTerm: 0, extra: 'never sent on', ...o });
const ROWS = [ROW('r1'), ROW('r2', { what: 'ridhi napkins', brandTerm: 1, brandLimit: 15, acos: 0 }), ROW('r3', { next: 'raise', o: 3, s: '90', acos: '13.9', tgt: 0, be: '' }),
  ROW('r4', { tgt: null, be: -5, brandLimit: 20 })];
// everything the cleaning has to cope with: not rows, empty / long / repeated keys, a key every object has, odd numbers, long text, > 50 rows
const MESSY = [null, 'x', 7, { k: '' }, { k: 'a'.repeat(201) }, ROW('r1'), ROW('r1', { what: 'the same key again' }), ROW(7), ROW('constructor'),
  ROW('  spaced key  ', { what: '  lots   of\n space ' + 'w'.repeat(200), brand: 'CPC-long', type: 't'.repeat(50), next: 'n'.repeat(90), kind: 'k'.repeat(50),
    cp: 'c'.repeat(130), season: 'Diwali', c: 'n/a', sp: 'Infinity', o: '', s: '1e3', acos: '0', brandTerm: 'yes', brandLimit: '0' }),
  ...Array.from({ length: 50 }, (_, i) => ROW('m' + i))];
const RULES = Array.from({ length: 21 }, (_, i) => ({ id: 'rule-' + i + ' '.repeat(3) + 'x'.repeat(40), title: 'Rule ' + i, keys: ['r1', 7, 'm1', 'm45', 'constructor', 'unknown'] }));
const NO_TARGET = ['sp', 'CPC', 'sp', 'X', 5, null];

/** One question as the page sends it (search-terms.js staPlanAi): brand, day, rows, rules, noTarget, want. */
const q = (brand: unknown, want: string, o: Record<string, unknown> = {}) => ({ brand, day: DAY, rows: ROWS, rules: [{ id: 'burn', title: 'Burning money', keys: ['r1', 'r2'] }],
  noTarget: [], want, ...o });

/** Runs the same questions on the old code and the new backend; every answer, every Claude request and the day count must be the same. */
async function sideBySide(t: { after(fn: () => void): void }, setting: Record<string, string>, questions: (Record<string, unknown> | (() => void))[]) {
  clock = NOW;
  mock.timers.reset();                                                 // a test may run several side-by-sides
  mock.timers.enable({ apis: ['Date'], now: NOW }); t.after(() => mock.timers.reset());
  const old = oldPlan({ ...setting }, claude);
  const aiCalls = new MemoryAiCallStore(), props = new MemoryPropertyStore();
  const s = await adsServer(() => undefined, { env: setting, claude, writer: () => PAT, aiCalls, props });
  const answers: Record<string, unknown>[] = [];
  for (const x of questions) {
    if (typeof x === 'function') { x(); continue; }
    tick(1000);
    const want = old.ask(x, PAT);
    const got = await s.post({ key: 'k', idToken: 'tok', ai: 'plan', ...x });
    same(got, want);
    answers.push(got);
  }
  same(s.claude.map(r => r.body), old.sent.map(r => r.body));             // the very same questions to Claude: prompt, model, schema, facts
  same(s.claude.map(r => [r.url, r.headers['x-api-key'], r.headers['anthropic-version']]), old.sent.map(r => [r.url, r.headers['x-api-key'], r.headers['anthropic-version']]));
  assert.equal(await props.getProperty(AI_PLAN_DAY), old.props.AI_PLAN_DAY ?? null, 'the same day count, stored the same way');
  same([s.calls.length, s.fetched.length], [0, 0]);                         // no Amazon request, nothing else fetched
  return { old, s, answers, aiCalls, props };
}
const errOf = (a: Record<string, unknown>) => (a.ok ? (a.cached ? 'ok (kept)' : 'ok') : String(a.error));

/* ================================ the answers, side by side ================================ */

test('ai:plan answers exactly as ListingAI.gs: errors, a plan, the kept plan, the 6-a-day limit, every Claude failure, the cleaning, a new day', async t => {
  const SET = { CLAUDE_API_KEY: KEY, AI_MODEL_PLAN: 'claude-sonnet-5-5' };
  const { s, answers, aiCalls } = await sideBySide(t, SET, [
    q('XX', 'good'),                                                  // brand
    q('SP', 'good', { rows: [] }),                                    // no rows
    q('SP', 'good', { rows: undefined }),                             // rows missing (missing parameter)
    q('SP', 'good', { rows: [null, 'x', { k: '' }, { k: 'a'.repeat(201) }] }),   // nothing usable
    q('sp', 'good'),                                                  // a plan: SP call 1
    q('SP', 'good'),                                                  // the same rows the same day: the kept plan, free
    q('SP', 'good', { day: 'not a day' }),                            // a day that is not one → today: kept as well
    q('SP', 'busy'), q('SP', 'down'), q('SP', 'key'), q('SP', 'refusal'), q('SP', 'cut'),   // SP calls 2–6, all failing (still counted)
    q('SP', 'prose'),                                                 // a 7th SP call today: refused before Claude
    q('sp', 'good'),                                                  // …while the kept plan is still given (the cache comes first)
    q('CPC', 'eight'),                                                // at most 7 moves
    q('CPC', 'messy', { rows: MESSY, rules: RULES, noTarget: NO_TARGET }),   // the cleaning, and keys every object has
    q('CPC', 'bad400'),
    q('CPC', 'notarray'),                                             // moves not a list: the error's own text
    q('ALL', 'none'),                                                 // no usable move
    q('ALL', 'prose'),                                                // not JSON
    q('ALL', 'lost'),                                                 // no answer at all: still counted, no AI log row
    () => tick(24 * 3600 * 1000),                                     // a new day: the count starts again
    q('SP', 'good2'),
  ]);
  assert.deepEqual(answers.map(errOf), ['brand must be SP, CPC or ALL', 'No rows to plan', 'No rows to plan', 'No rows to plan', 'ok', 'ok (kept)', 'ok (kept)',
    'The AI is busy — try again in a minute', 'The AI service is down for a moment — try again', 'The AI key was not accepted — check CLAUDE_API_KEY',
    'The AI declined this one', 'The AI answer was cut off — try again',
    'Plan my moves was already planned 6 times today for this brand — Sellora\'s own plan is shown instead', 'ok (kept)', 'ok', 'ok',
    'The AI request failed (400): messages: too long', 'The AI plan failed: ((reply.json && reply.json.moves) || []).map is not a function',
    'The AI gave no usable moves — Sellora\'s own plan is shown instead', 'The AI did not answer in the expected form — try again',
    'The AI plan failed: Address unavailable: https://api.anthropic.com/v1/messages', 'ok']);
  same(answers[4], { ok: true, model: 'claude-sonnet-5-5', moves: [
    { title: 'Negate the burners', why: 'Spend $40 with no sale.', keys: ['r1', 'r2'] },
    { title: 'Raise the winners ' + 'x'.repeat(102), why: 'Two rows sell under target. ' + 'w'.repeat(272), keys: ['r3'] },
  ], cached: false, costUsd: 0.004, monthUsd: 0.004, limitUsd: 50 });
  same(answers[5], { ok: true, model: 'claude-sonnet-5-5', moves: (answers[4] as { moves: unknown }).moves, cached: true, costUsd: 0, monthUsd: 0.004, limitUsd: 50 });
  same((answers[14] as { moves: unknown[] }).moves.length, 7);
  same((answers[15] as { moves: unknown }).moves, [{ title: 'Odd keys', why: 'Spend $40 with no sale.', keys: ['7', 'r1'] }]);
  same(answers[12], { ok: false, error: 'Plan my moves was already planned 6 times today for this brand — Sellora\'s own plan is shown instead', monthUsd: 0.012, limitUsd: 50 });

  // what Claude was asked: Plan my moves' own prompt (cached by Anthropic), the plan's model and schema, only the fields the prompt names
  assert.equal(s.claude.length, 14, 'SP 6 + CPC 4 + ALL 3 + the new day 1 — none for the refusals, the kept plans or the 7th SP call');
  const first = s.claude[0]!;
  same(first.body.system, [{ type: 'text', text: AI_PLAN_SYSTEM, cache_control: { type: 'ephemeral' } }]);
  same([first.body.model, first.body.output_config], ['claude-sonnet-5-5', { effort: 'low', format: { type: 'json_schema', schema: AI_PLAN.schema } }]);
  assert.equal(first.headers['x-api-key'], KEY);
  const facts = JSON.parse(String(first.body.messages[0]!.content).replace(/^TASK: plan\nFACTS: /, ''));
  same(Object.keys(facts), ['brand', 'day', 'rows', 'rules', 'noTarget', 'want']);
  same(facts.rows[0], { k: 'r1', brand: 'SP', what: 'black napkins', type: 'term', next: 'negate', kind: 'burn', c: 40, sp: 12.5, o: 0, s: 0, acos: null,
    tgt: 30, be: 45, brandLimit: null, cp: 'SP | Napkins | Auto', season: '', brandTerm: false });
  same([facts.rows[2].tgt, facts.rows[2].be, facts.rows[1].acos, facts.rows[1].brandLimit, facts.rows[3].be, facts.rows[3].brandLimit], [null, null, 0, 15, null, null]);
  const messy = JSON.parse(String(s.claude[7]!.body.messages[0]!.content).replace(/^TASK: plan\nFACTS: /, ''));
  same(messy.rows.length, 43);                                               // the first 50 sent, minus 7 not usable / repeated / "constructor"
  same(messy.rows.slice(0, 3).map((r: { k: string }) => r.k), ['r1', '7', '  spaced key  ']);
  same(messy.noTarget, ['SP', 'CPC']);
  // a rule's keys: only keys of the rows — and "constructor", which every object already has (kept, as the old code does)
  same([messy.rules.length, messy.rules[0].id, messy.rules[0].keys], [20, 'rule-0 ' + 'x'.repeat(33), ['r1', '7', 'm1', 'constructor']]);

  // the AI log: one row per Claude call that answered (the lost one has none), with who asked; the key never in a row
  const rows = aiCalls.rows;
  assert.equal(rows.length, 13);
  same(rows.slice(0, 3).map(r => [r.route, r.model, r.brand, r.user_email, r.who, r.usd, r.ok, r.note]), [
    ['plan SP', 'claude-sonnet-5-5', 'SP', 'pat@ridhi.test', 'pat@ridhi.test', 0.004, true, 'ok'],
    ['plan SP', 'claude-sonnet-5-5', 'SP', 'pat@ridhi.test', 'pat@ridhi.test', 0, false, 'The AI is busy — try again in a minute'],
    ['plan SP', 'claude-sonnet-5-5', 'SP', 'pat@ridhi.test', 'pat@ridhi.test', 0, false, 'The AI service is down for a moment — try again'],
  ]);
  same(rows.map(r => r.route), [...Array(6).fill('plan SP'), ...Array(4).fill('plan CPC'), 'plan ALL', 'plan ALL', 'plan SP']);
  same(rows.map(r => r.brand).slice(6), ['CPC', 'CPC', 'CPC', 'CPC', 'ALL', 'ALL', 'SP']);
  for (const r of rows) assert.ok(!JSON.stringify(r).includes('NEVER-SHOWN'), 'the key is never in a row');
  for (const a of answers) assert.ok(!JSON.stringify(a).includes('NEVER-SHOWN'), 'the key is never in an answer');
  await s.app.close();
});

test('ai:plan: no CLAUDE_API_KEY → "AI not set up yet" (no call); the monthly limit is checked before calling AND before the kept plan; AI_MODEL_PLAN, AI_MODEL_FAST, Haiku', async t => {
  const noKey = await sideBySide(t, {}, [q('SP', 'good'), q('CPC', 'good'), q('ALL', 'good')]);
  same(noKey.answers, [{ ok: false, error: 'AI not set up yet' }, { ok: false, error: 'AI not set up yet' }, { ok: false, error: 'AI not set up yet' }]);
  same([noKey.s.claude.length, noKey.aiCalls.rows.length, await noKey.props.getProperty(AI_PLAN_DAY)], [0, 0, null]);
  await noKey.s.app.close();

  const lim = await sideBySide(t, { CLAUDE_API_KEY: KEY, AI_MONTH_LIMIT_USD: '0.0003' }, [
    q('SP', 'good'),                                                  // Haiku: $0.0002
    q('SP', 'good2'),                                                 // $0.0004 now — over the limit after it
    q('CPC', 'good'),                                                 // refused before calling
    q('SP', 'good'),                                                  // refused even though a kept plan is there (as the old code)
  ]);
  same(lim.answers.map(errOf), ['ok', 'ok', 'Monthly AI limit reached', 'Monthly AI limit reached']);
  same(lim.answers[3], { ok: false, error: 'Monthly AI limit reached', monthUsd: 0.0004, limitUsd: 0.0003 });
  same(lim.s.claude.map(r => r.body.model), ['claude-haiku-5-5', 'claude-haiku-5-5']);
  await lim.s.app.close();

  const fast = await sideBySide(t, { CLAUDE_API_KEY: KEY, AI_MODEL_FAST: 'claude-haiku-5-5-20261101' }, [q('SP', 'good')]);
  same(fast.s.claude.map(r => r.body.model), ['claude-haiku-5-5-20261101']);
  await fast.s.app.close();
  const own = await sideBySide(t, { CLAUDE_API_KEY: KEY, AI_MODEL_PLAN: ' claude-sonnet-5-5 ', AI_MODEL_FAST: 'claude-haiku-5-5' }, [q('CPC', 'good')]);
  same(own.s.claude.map(r => r.body.model), ['claude-sonnet-5-5']);   // trimmed, as prop_ does
  await own.s.app.close();
});

/* ================================ only the new backend: the door, no database, no Amazon ================================ */

const BODY = { ai: 'plan', ...q('SP', 'good') };

test('the door: nobody signed in → Code.gs\'s refusal with the reason, even while REQUIRE_SIGNIN is not 1; a wrong WRITE_KEY; REQUIRE_SIGNIN=1; AUTH_PROVIDER=none — nothing asked, nothing counted', async () => {
  const cases: [Record<string, string>, Writer | null, string, string][] = [
    [{}, null, 'k', 'Sign in again — the backend could not confirm who you are (no token sent).'],
    [{}, { why: 'token expired' }, 'k', 'Sign in again — the backend could not confirm who you are (token expired).'],
    [{ WRITE_KEY: 'wk' }, PAT, 'k', 'Unauthorized.'],
    [{ REQUIRE_SIGNIN: '1' }, null, 'k', 'Sign in again before saving — the backend could not confirm who you are (no token sent).'],
    [{ AUTH_PROVIDER: 'none' }, PAT, 'k', SAVING_OFF],
  ];
  for (const [env, who, key, error] of cases) {
    const aiCalls = new MemoryAiCallStore(), props = new MemoryPropertyStore();
    const s = await adsServer(() => undefined, { env: { CLAUDE_API_KEY: KEY, ...env }, claude, aiCalls, props, ...(who ? { writer: () => who } : {}) });
    same(await s.post({ key, idToken: who ? 'tok' : '', ...BODY }), { ok: false, error });
    same([s.claude.length, s.calls.length, aiCalls.rows.length, await props.getProperty(AI_PLAN_DAY)], [0, 0, 0, null]);
    await s.app.close();
  }
  // the right WRITE_KEY (trimmed, as Code.gs) and a signed-in person: planned
  const s = await adsServer(() => undefined, { env: { CLAUDE_API_KEY: KEY, WRITE_KEY: 'wk', REQUIRE_SIGNIN: '1' }, claude, writer: () => PAT,
    aiCalls: new MemoryAiCallStore(), props: new MemoryPropertyStore() });
  same((await s.post({ key: ' wk ', idToken: 'tok', ...BODY })).ok, true);
  await s.app.close();
});

test('no database: the AI log missing → the plan fails before any call (the limit cannot be checked); the stored values missing → fails before Claude too', async () => {
  const none = await adsServer(() => undefined, { env: { CLAUDE_API_KEY: KEY }, claude, writer: () => PAT });   // no AI log, no stored values
  same(await none.post({ key: 'k', idToken: 'tok', ...BODY }),
    { ok: false, error: 'The AI plan failed: the AI log (sellora.ai_calls) is not set up on this backend (not set: SUPABASE_URL, SUPABASE_SERVICE_KEY)' });
  same(none.claude.length, 0);
  await none.app.close();
  const aiCalls = new MemoryAiCallStore();
  const noProps = await adsServer(() => undefined, { env: { CLAUDE_API_KEY: KEY }, claude, writer: () => PAT, aiCalls });
  same(await noProps.post({ key: 'k', idToken: 'tok', ...BODY }),
    { ok: false, error: 'The AI plan failed: The stored-values table (sellora.job_cursor) is not set up on this backend (not set: SUPABASE_URL, SUPABASE_SERVICE_KEY).' });
  same([noProps.claude.length, aiCalls.rows.length], [0, 0]);
  await noProps.app.close();
});

test('ai:plan ONLY WRITES A PLAN: with AMAZON_WRITES=0 it plans, and the only request it ever sends goes to Claude — never to the SP-API or the Ads API', async t => {
  clock = NOW;
  mock.timers.enable({ apis: ['Date'], now: NOW }); t.after(() => mock.timers.reset());
  const aiCalls = new MemoryAiCallStore(), props = new MemoryPropertyStore();
  const amazonAsked: string[] = [];
  const s = await adsServer(r => { amazonAsked.push(r.api + ' ' + r.method + ' ' + r.path); return undefined; },
    { env: { CLAUDE_API_KEY: KEY, AMAZON_WRITES: '0' }, claude, writer: () => PAT, aiCalls, props });
  assert.equal(s.config.AMAZON_WRITES, '0');
  for (const b of ['SP', 'CPC', 'ALL']) same((await s.post({ key: 'k', idToken: 'tok', ...BODY, brand: b })).ok, true);
  same([amazonAsked, s.calls.length, s.fetched], [[], 0, []]);
  same(s.claude.map(r => r.url), Array(3).fill('https://api.anthropic.com/v1/messages'));
  same(JSON.parse((await props.getProperty(AI_PLAN_DAY))!), { day: DAY, n: { SP: 1, CPC: 1, ALL: 1 } });
  // the guard is not what stops it: there is simply no Amazon call to stop (a real write would be refused like this)
  assert.throws(() => guardAmazonWrite('Ads API', false, 'PUT', '/sp/keywords'), AmazonWritesOffError);
  assert.ok(!/sp_\(|spRetry_\(|adsCall_\(|\.ads\.|\.sp\./.test(SRC('plan.ts')), 'plan.ts never reaches core\'s Amazon clients');
  await s.app.close();
});

/* ================================ parity: the POST examples ================================ */

test('parity batch 8: 2 POST examples, sent only with PARITY_POST=1, each refused BEFORE any Claude call (nothing counted, nothing spent); no paid example', async t => {
  const { EXAMPLES, PAID, PAID_SWITCH, BATCHES, IGNORE, runnable, bodyFor } = await import('../../tools/parity.ts');
  same(BATCHES['batch-8'], ['POST ai:plan']);
  same(EXAMPLES['POST ai:plan']!.length, 2);
  same([PAID['POST ai:plan'], PAID_SWITCH['POST ai:plan'], IGNORE['POST ai:plan']], [undefined, undefined, undefined]);
  same(runnable('POST ai:plan', {}), []);
  assert.deepEqual(runnable('POST ai:plan', { PARITY_AI: '1' }), [], 'PARITY_AI alone sends no POST');
  same(runnable('POST ai:plan', { PARITY_POST: '1' }).map(x => x.index), [0, 1]);
  clock = NOW;
  mock.timers.enable({ apis: ['Date'], now: NOW }); t.after(() => mock.timers.reset());
  const old = oldPlan({ CLAUDE_API_KEY: KEY }, claude);
  const aiCalls = new MemoryAiCallStore(), props = new MemoryPropertyStore();
  const s = await adsServer(() => undefined, { env: { CLAUDE_API_KEY: KEY }, claude, writer: () => PAT, aiCalls, props });
  const got: unknown[] = [];
  for (const { words } of runnable('POST ai:plan', { PARITY_POST: '1' })) {
    const body = bodyFor('POST ai:plan', words);
    assert.equal(body.ai, 'plan');
    const a = await s.post({ key: 'k', idToken: 'tok', ...body });
    same(a, old.ask(body, PAT));
    got.push(a);
  }
  same(got, [{ ok: false, error: 'brand must be SP, CPC or ALL' }, { ok: false, error: 'No rows to plan' }]);
  same([s.claude.length, old.sent.length, aiCalls.rows.length, await props.getProperty(AI_PLAN_DAY), old.props.AI_PLAN_DAY], [0, 0, 0, null, undefined]);
  await s.app.close();
});
