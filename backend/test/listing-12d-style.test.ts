/* BATCH 12d (Vansh): the house-style learning — aiLearnStyle / aiLearnStyleTick (ListingAI.gs) as the timer `style`.
 * Whole learnings run step after step on both sides — the OLD .gs in a sandbox and the port — on the same Listing cache,
 * clock, month's spend and STAND-IN CLAUDE answers (no real Claude, no money), and are compared after every step: the
 * state, lmAiStyle, lmAiStyleWork, every request sent to Claude, the month's spend, the one-off timer (here: againInMs).
 * Then what is Sellora's own: --start (the estimate, --spend-ok, Apps Script's learning, --force), live or side, the chain
 * through the scheduler, the hourly check that resumes a lost chain, learn_style once live. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildServer } from '../src/server.ts';
import { Scheduler, type JobDef } from '../src/core/jobs/scheduler.ts';
import { liveCheck, mirrorSkipOf } from '../src/core/jobs/live.ts';
import { adsByHand } from '../src/modules/ads/timers/by-hand.ts';
import { ADS_TIMERS, adsJobs } from '../src/modules/ads/timers/jobs.ts';
import * as AI from '../src/modules/listing/ai.ts';
import { AI_SYSTEM } from '../src/modules/listing/ai-prompts.ts';
import { STYLE_TIMER, styleHandArgs, styleNeeds, styleStart, styleSummary, styleTick, aiStyleReal_ } from '../src/modules/listing/timers/style.ts';
import { SIDE_BATCHES, EXAMPLES, aiRefusal } from '../../tools/parity.ts';
import { Clock, MIN, runsOf, type J } from './ads-13-standin.ts';
import { Amazon12v, IST, claudeSays, gsBox, tabOf, timers12v, type ClaudePlan } from './listing-12v-standin.ts';

const same = (actual: unknown, expected: unknown, msg?: string) => assert.equal(JSON.stringify(actual), JSON.stringify(expected), msg);
const T0 = IST('10:00');
const KEY = 'sk-test-NEVER-SHOWN';
const LIVE = { MIRROR_SKIP: 'lmAiStyle,lmAiStyleWork' };
const settle = async (n = 30) => { for (let i = 0; i < n; i++) await new Promise(r => setImmediate(r)); };
const byHandArgs = (a: string[]) => { styleHandArgs.get = () => a; };
const resetHand = () => { styleHandArgs.get = () => { throw new Error('the by-hand words are not set in this test'); }; AI.AI_STYLE_CHAIN.clear(); };

/* ============================== the Listing cache and the stand-in Claude ============================== */

/** One brand's listing tab: n listings of each product type (some live and in stock, some not, an ERROR now and then), a
 *  parent and one with no title (both skipped). */
function tabFor(brand: string, spec: [string, number][], from = 0): J {
  const items: J = {};
  for (const [pt, n] of spec) {
    for (let i = from; i < from + n; i++) {
      const sku = brand + '-' + (pt || 'NOPT') + '-' + String(i).padStart(3, '0');
      items[sku] = { sku, ...(pt ? { pt } : {}), t: (brand === 'SP' ? 'Ridhi ' : 'CPC ') + (pt || 'thing').toLowerCase() + ' Cotton ' + (i % 3 ? 'Wrinkle Free' : 'Farmhouse') + ' ' + (60 + i) + 'x90',
        bl: ['Soft cotton, machine wash', 'Wrinkle free'], d: 'A hand block printed piece ' + i + '.', kw: 'cotton table', hl: ['Hand block print'],
        va: { color: 'Blue', size: '60x90', material: 'Cotton', item_shape: 'Rectangle' }, as: i % 4 ? 'BUYABLE' : 'DISCOVERABLE', fba: i % 5, qty: 3,
        iss: i % 7 === 0 ? [{ s: 'ERROR', m: 'x' }] : [{ s: 'WARNING' }] };
    }
  }
  items[brand + '-PARENT'] = { sku: brand + '-PARENT', lvl: 'parent', t: 'Parent', pt: 'TABLECLOTH' };
  items[brand + '-NOTITLE'] = { sku: brand + '-NOTITLE', t: '', pt: 'TABLECLOTH' };
  return { items };
}
/** lmMeta + its listing tabs: TABLECLOTH 130 (two SP tabs), PILLOW 12 + 20, NAPKIN 5, one with no product type (OTHER). */
function cache(o: { empty?: boolean } = {}): [string, J][] {
  if (o.empty) return [['lmMeta', { parts: { listings: { SP: [], CPC: [] } } }]];
  return [
    ['lmMeta', { parts: { listings: { SP: ['lmListings_SP_1_0', 'lmListings_SP_1_1'], CPC: ['lmListings_CPC_1_0'] }, catalog: { SP: [], CPC: [] } } }],
    ['lmListings_SP_1_0', tabFor('SP', [['TABLECLOTH', 70], ['PILLOW', 12]])],
    ['lmListings_SP_1_1', tabFor('SP', [['TABLECLOTH', 60]], 70)],
    ['lmListings_CPC_1_0', tabFor('CPC', [['PILLOW', 20], ['NAPKIN', 5], ['', 1]])],
  ];
}

/** The stand-in Claude: notes for a notes question (14: only 12 are kept, the first one long), a guide for a guide
 *  question (an example we never wrote, words we never write, a long "never"). `fail`: the answer to call n instead. */
function claudePlan(o: { fail?: Record<number, { status?: number; json: J }>; usage?: J } = {}): ClaudePlan {
  const usage = o.usage ?? { input_tokens: 1000, output_tokens: 200, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };
  return (body, n) => {
    if (o.fail?.[n]) return o.fail[n];
    const user = String(body.messages[0].content), facts = JSON.parse(user.split('\nFACTS: ')[1]!);
    if (user.startsWith('TASK: style_notes')) {
      return claudeSays({ notes: Array.from({ length: 14 }, (_, i) => facts.productType + ' note ' + i + ' of ' + facts.listings.length + (i ? '' : ' ' + 'x'.repeat(400))) }, { model: body.model, usage });
    }
    return claudeSays({ title_pattern: 'Brand + product + material + size', title_length: '80–120 characters', size_style: '60x90 Inch', colour_shape_material: 'colour last',
      bullets: ['benefit first', 'care last'], description: 'short, plain', always: ['cotton', 'Wrinkle Free', 'a word we never write', '  '], never: ['cheap', 'y'.repeat(60)],
      examples: [facts.bestTitles[0], 'A title we never wrote', facts.bestTitles[1]] }, { model: body.model, usage });
  };
}
const BUSY = { status: 429, json: { type: 'error', error: { type: 'rate_limit_error', message: 'busy' } } };
const DOWN = { status: 500, json: { type: 'error', error: { type: 'api_error', message: 'down' } } };
const REFUSED = claudeSays({}, { stop: 'refusal', model: 'claude-sonnet-5-5' });

/* ============================== whole learnings, step by step, against the .gs ============================== */

interface Scn { plan: () => ClaudePlan; claudeMs?: number; env?: Record<string, string>; spent?: number; tab?: J; work?: J; empty?: boolean; maxSteps?: number }

/** Step 1: aiLearnStyle (the .gs) / --start then a tick (here); then aiLearnStyleTick / a tick, a minute apart, while the .gs
 *  has its one-off timer. After every step both sides must hold the same state, caches, requests, spend and timer. */
async function both(s: Scn) {
  const env = { CLAUDE_API_KEY: KEY, ...(s.env ?? {}) };
  const gsSent: J[] = [], gPlan = s.plan(), oPlan = s.plan();
  const lm = new Map<string, string>(cache({ empty: !!s.empty }).map(([k, v]) => [k, JSON.stringify(v)]));
  if (s.tab) lm.set('lmAiStyle', JSON.stringify(s.tab));
  if (s.work) lm.set('lmAiStyleWork', JSON.stringify(s.work));
  const gClock = new Clock(T0);
  const box = gsBox({ files: ['ListingAI.gs'], clock: gClock, lm, env, claudeMs: s.claudeMs ?? 0, claude: (b, n) => { gsSent.push(b); return gPlan(b, n); } });
  if (s.spent) box.props.set('AI_USAGE_202612', JSON.stringify({ usd: s.spent, inTok: 0, outTok: 0, calls: 1 }));

  const clock = new Clock(T0), amazon = new Amazon12v();
  amazon.claude = oPlan; amazon.claudeMs = s.claudeMs ?? 0;
  const t = timers12v({ clock, amazon, env });
  const docs = t.services.cacheDocs!, props = t.services.props!;
  for (const [k, v] of cache({ empty: !!s.empty })) await docs.write('lm', k, v);
  if (s.tab) await docs.write('lm', 'lmAiStyle', s.tab);
  if (s.work) await docs.write('lm', 'lmAiStyleWork', s.work);
  if (s.spent) await t.services.aiCalls!.add({ at: new Date(T0 - 60 * MIN).toISOString(), route: 'ask title', model: 'claude-sonnet-5-5', brand: 'SP', user_email: null, who: 'x',
    in_tokens: 0, out_tokens: 0, cache_tokens: 0, cache_write_tokens: 0, usd: s.spent, ok: true, note: 'ok' });

  const steps: { again: boolean; st: J; tab: J; work: J }[] = [];
  byHandArgs(['style', '--start', '--spend-ok', '--force']);
  try {
    for (let n = 1; n <= (s.maxSteps ?? 30); n++) {
      if (n > 1) { gClock.t += 60_000; clock.t += 60_000; }
      if (n === 1) box.ctx.aiLearnStyle(); else box.ctx.aiLearnStyleTick();
      const d = t.deps(false);
      let res: J = {};
      if (n === 1) {
        const said = await styleStart(d);
        if (/not started|empty|nothing learnt/.test(said)) { res = { said }; } else res = await styleTick(d);
      } else res = await styleTick(d);
      const gAgain = box.triggers.some(x => x[0] === 'aiLearnStyleTick');
      const st = JSON.parse((await props.getProperty('AI_STYLE_STATE')) ?? 'null');
      const tab = await docs.read('lm', 'lmAiStyle'), work = await docs.read('lm', 'lmAiStyleWork');
      const at = 'step ' + n + ': ';
      same(st, JSON.parse(box.props.get('AI_STYLE_STATE') ?? 'null'), at + 'AI_STYLE_STATE');
      same(tab, tabOf(box.lm, 'lmAiStyle'), at + 'lmAiStyle');
      same(work, tabOf(box.lm, 'lmAiStyleWork'), at + 'lmAiStyleWork');
      same(amazon.claudeSent, gsSent, at + 'every request sent to Claude (model, system, schema, facts)');
      same(AI.aiRound_((await AI.aiMonth_(d)).usd), AI.aiRound_(JSON.parse(box.props.get('AI_USAGE_202612') ?? '{}').usd), at + "the month's spend");
      same((await t.services.aiCalls!.spentSince('2026-11-30T18:30:00.000Z')).calls, gsSent.length + (s.spent ? 1 : 0), at + 'one ai_calls row per Claude call');
      same(!!res.againInMs, gAgain, at + 'the next step in a minute (the .gs one-off timer ↔ againInMs)');
      if (res.againInMs) same(res.againInMs, 60_000);
      steps.push({ again: gAgain, st, tab, work });
      if (!gAgain) break;
    }
  } finally { resetHand(); }
  return { steps, t, amazon, sent: gsSent };
}

test('the constants, AI_LEARN\'s two schemas and the estimate are ListingAI.gs\'s; aiStyleReal_ and aiGuideText_ give the same', () => {
  const g = gsBox({ files: ['ListingAI.gs'], clock: new Clock(T0) }).ctx;
  same(AI.AI_LEARN, g.AI_LEARN, 'notes (fast, low) and guide (main, medium), schema for schema');
  same([AI.AI_STYLE_TAB, AI.AI_STYLE_WORK, AI.AI_STYLE_STATE, AI.AI_STYLE_BATCH, AI.AI_STYLE_STEP_MS, AI.AI_EST_NOTES, AI.AI_EST_GUIDE],
    [g.AI_STYLE_TAB, g.AI_STYLE_WORK, g.AI_STYLE_STATE, g.AI_STYLE_BATCH, g.AI_STYLE_STEP_MS, g.AI_EST_NOTES, g.AI_EST_GUIDE]);
  const list = [{ t: 'Cotton Wrinkle Free cloth', bl: ['soft cotton'], d: '' }, { t: 'cotton thing', bl: [], d: 'wrinkle free' }, { t: 'x', bl: [], d: '' }];
  for (const [w, m] of [[['cotton', 'Wrinkle Free', 'x', ' ', null, 'soft'], 2], [['soft', 'x'], 1], [null, 2]] as [unknown, number][]) {
    same(aiStyleReal_(w, list, m), g.aiStyleReal_(w, list, m));
  }
  const gd = { title_pattern: 'a', bullets: ['b', '', 'c'], always: ['d'], never: [], examples: ['e'] };
  same(AI.aiGuideText_(gd, 'PILLOW'), g.aiGuideText_(gd, 'PILLOW'));
  const groups = { A: Array(130).fill({}), B: Array(5).fill({}) };
  same(AI.aiStyleEstimate_({ groups }), g.aiStyleEstimate_({ groups }));
});

test('a whole learning (both brands, 4 product types, the biggest first; 130 tablecloths = 3 notes calls): step by step as the .gs — each step ~4.5 minutes, the next a minute later; drafts written, examples only our real titles, words only ones we write', async () => {
  const { steps, amazon } = await both({ plan: () => claudePlan(), claudeMs: 70_000 });
  assert.ok(steps.length >= 3, 'more than one step: ' + steps.length);
  const end = steps.at(-1)!;
  same([end.st.queue, end.st.finished, end.st.stopped, end.st.read, end.st.by], [['TABLECLOTH', 'PILLOW', 'NAPKIN', 'OTHER'], true, '', 168, 'editor']);
  same([end.tab.status, Object.keys(end.tab.guides)], ['draft', ['TABLECLOTH', 'PILLOW', 'NAPKIN', 'OTHER']]);
  const tc = end.tab.guides.TABLECLOTH;
  same([tc.n, tc.status, tc.guide.always, tc.guide.never[1].length], [130, 'draft', ['cotton', 'Wrinkle Free'], 40]);
  assert.ok(tc.guide.examples.length === 2 && !tc.guide.examples.includes('A title we never wrote'));
  same(end.work.notes.TABLECLOTH.length, 36, '3 calls × 12 notes kept');
  assert.equal(end.work.notes.TABLECLOTH[0].length, 300);
  // the requests: notes on the fast model, guides on the main one, AI_SYSTEM, the schemas
  same(amazon.claudeSent.map(b => b.model), ['claude-haiku-5-5', 'claude-haiku-5-5', 'claude-haiku-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5', 'claude-sonnet-5-5',
    'claude-haiku-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5', 'claude-sonnet-5-5']);
  assert.ok(amazon.claudeSent.every(b => b.system[0].text === AI_SYSTEM), 'the same system prompt as ai:ask');
  same(amazon.claudeSent[0].output_config, { effort: 'low', format: { type: 'json_schema', schema: AI.AI_LEARN.notes.schema } });
  same(amazon.claudeSent[3].output_config, { effort: 'medium', format: { type: 'json_schema', schema: AI.AI_LEARN.guide.schema } });
  assert.ok(steps.slice(0, -1).every(x => x.tab.status === 'learning'));
});

test('Claude failures, as the .gs: a busy (429) notes call adds no notes but the batch moves on; a refused guide leaves no guide; a 500 the same — every call has its ai_calls row, the paid ones their cost', async () => {
  const { steps } = await both({ plan: () => claudePlan({ fail: { 2: BUSY, 4: REFUSED, 7: DOWN } }) });
  const end = steps.at(-1)!;
  same(end.st.finished, true);
  same(Object.keys(end.tab.guides), ['PILLOW', 'NAPKIN', 'OTHER'], 'TABLECLOTH\'s guide was refused');
  same(end.work.notes.TABLECLOTH.length, 24, 'one of its 3 notes calls was busy');
});

test('the monthly limit (AI_MONTH_LIMIT_USD) is checked before EVERY call: the learning stops there ("Monthly AI limit reached — learning stopped at …"), as the .gs; no call is made past it', async () => {
  const usage = { input_tokens: 20_000, output_tokens: 6000, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };   // notes $0.005, guide $0.10
  const { steps, sent } = await both({ plan: () => claudePlan({ usage }), env: { AI_MONTH_LIMIT_USD: '0.33' }, spent: 0.02 });
  const end = steps.at(-1)!;
  same([end.st.stopped, end.tab.status, end.tab.stopped], ['Monthly AI limit reached — learning stopped at OTHER', 'stopped', 'Monthly AI limit reached — learning stopped at OTHER']);
  same(sent.length, 8);
  // not started at all when the whole estimate does not fit
  const none = await both({ plan: () => claudePlan(), env: { AI_MONTH_LIMIT_USD: '0.29' } });
  same([none.steps[0]!.st, none.sent.length], [null, 0]);
});

test('guides learnt before stay until their product type is learnt again; notes of an older learning are dropped (a new run); an empty Listing cache learns nothing', async () => {
  const old = { v: 1, guides: { RUG: { pt: 'RUG', at: 5, status: 'approved', guide: {}, text: 'old' }, PILLOW: { pt: 'PILLOW', at: 6, status: 'approved' } }, status: 'draft' };
  const { steps } = await both({ plan: () => claudePlan(), tab: old, work: { run: 1, notes: { TABLECLOTH: ['an old note'] } } });
  const end = steps.at(-1)!;
  same(Object.keys(end.tab.guides), ['RUG', 'PILLOW', 'TABLECLOTH', 'NAPKIN', 'OTHER']);
  same([end.tab.guides.RUG.status, end.tab.guides.PILLOW.status], ['approved', 'draft']);
  assert.ok(!end.work.notes.TABLECLOTH.includes('an old note'));
  const empty = await both({ plan: () => claudePlan(), empty: true });
  same([empty.steps[0]!.st, empty.sent.length], [null, 0]);
});

/* ============================== Sellora's own: --start, the timer, live or side ============================== */

const io = () => { const lines: string[] = []; return { lines, out: (l: string) => { lines.push(l); } }; };
async function ready(o: { env?: Record<string, string>; claudeMs?: number } = {}) {
  const amazon = new Amazon12v();
  amazon.claude = claudePlan(); amazon.claudeMs = o.claudeMs ?? 0;
  const t = timers12v({ clock: new Clock(T0), amazon, env: { CLAUDE_API_KEY: KEY, ...(o.env ?? {}) } });
  for (const [k, v] of cache()) await t.services.cacheDocs!.write('lm', k, v);
  return t;
}
const learning = (at: number, o: J = {}) => ({ ok: true, style: { guides: {} }, learning: { run: at, at, done: 1, of: 4, finished: false, stopped: '', costUsd: 0.12, ...o } });

test('--start prints the estimate in US dollars and REFUSES without --spend-ok (no Claude call, nothing saved); refuses while Apps Script\'s own learning is running unless --force; a learning under way just carries on', async () => {
  const t = await ready({ env: LIVE });
  const run = async (args: string[]) => { const o = io(); byHandArgs(['style', ...args]); try { await adsByHand(t.services, ['style', ...args], o, { now: t.clock.now }); } finally { resetHand(); } return o.lines; };
  let lines = await run(['--start']);
  same(lines[0], 'style: LIVE — every cache it writes is in MIRROR_SKIP; this writes the REAL caches.');
  same(lines[1], 'Estimate: 168 listings, 4 product types — about $0.30 (this month: $0.00 of $50 spent).\nRefused: learning the house style spends real AI money from this month\'s limit. Add --spend-ok to start it.');
  assert.match(lines[2]!, /^tick 1: ok · no learning yet · no house-style learning under way$/);
  same([t.amazon.claudeSent.length, await t.services.props!.getProperty('AI_STYLE_STATE')], [0, null]);

  t.amazon.styleGet = learning(T0 - 5 * MIN);
  lines = await run(['--start', '--spend-ok']);
  assert.match(lines[1]!, /\nRefused: Apps Script's own house-style learning is running \(1 of 4 product types, \$0\.12\)\. Wait for it to finish, or add --force\.$/);
  same(t.amazon.claudeSent.length, 0);
  t.amazon.styleGet = { ok: false, reason: 'Unauthorized.' };
  assert.match((await run(['--start', '--spend-ok']))[1]!, /Refused: Apps Script's \?ai=ask&task=style_get did not answer \(Unauthorized\.\)\. Or add --force\.$/);
  t.amazon.styleGet = learning(T0 - 31 * MIN);                           // 31 minutes without a step: not running (aiLearnStart_'s rule)
  lines = await run(['--start', '--spend-ok']);
  assert.match(lines[1]!, /\naiLearnStyle: 168 listings, 4 product types, about \$0\.3\. Started: the first step follows now\.$/);
  assert.match(lines[2]!, /^tick 1: ok · (learning|finished)/);
  assert.ok(t.amazon.claudeSent.length > 0);
  same(t.amazon.calls.filter(c => c.api === 'apps').map(c => c.path), Array(3).fill('?key=…&ai=ask&task=style_get'), 'Apps Script: only style_get, never learn_style');
  // a learning under way (here): --start starts nothing new, the tick carries it on
  await t.services.props!.setProperty('AI_STYLE_STATE', JSON.stringify({ run: 1, at: T0, by: 'editor', queue: ['TABLECLOTH', 'PILLOW'], i: 1, batch: 0, read: 168, cost: 0.01, finished: false, stopped: '' }));
  const sent = t.amazon.claudeSent.length;
  lines = await run(['--start', '--spend-ok']);
  same(lines[1], 'A learning is under way (1 of 2 product types, $0.01 so far): it carries on — nothing new started.');
  assert.ok(t.amazon.claudeSent.length > sent, 'the tick carried it on');
});

test('the timer: style is in the timers\' list — hourly (Sellora\'s lost-chain check), lease 10 minutes, AI_STYLE_STATE; live only when lmAiStyle AND lmAiStyleWork are in MIRROR_SKIP; it needs the Claude key and the database (no Amazon login)', async () => {
  assert.ok(ADS_TIMERS.includes(STYLE_TIMER));
  same([STYLE_TIMER.name, STYLE_TIMER.schedule, STYLE_TIMER.leaseMs, STYLE_TIMER.stateKey, STYLE_TIMER.writes], ['style', { everyHours: 1 }, 10 * MIN, 'AI_STYLE_STATE', ['lmAiStyle', 'lmAiStyleWork']]);
  same(liveCheck(STYLE_TIMER.writes, ['lmAiStyle'], []).live, false);
  same(liveCheck(STYLE_TIMER.writes, ['lmAiStyle', 'lmAiStyleWork'], []).live, true);
  const t = await ready({ env: { SP_REFRESH_TOKEN: '', CPC_CLIENT_ID: '', SP_ADS_CLIENT_ID: '' } });
  same(styleNeeds(t.services), []);
  const nokey = await ready({ env: { CLAUDE_API_KEY: '' } });
  same(adsJobs(nokey.services).find(j => 'skipped' in j && j.skipped === 'style'), { skipped: 'style', missing: ['CLAUDE_API_KEY'] });
  same(styleSummary({}), 'no learning yet');
  same(styleSummary({ queue: ['A', 'B'], i: 1, read: 9, cost: 0.123456, by: 'Vansh' }), 'learning: 1 of 2 product types, 9 listings, $0.1235, by Vansh');
  same(styleSummary({ queue: ['A'], i: 0, read: 9, cost: 0, stopped: 'Monthly AI limit reached — learning stopped at A' }), 'stopped: Monthly AI limit reached — learning stopped at A (0 of 1 product types, 9 listings, $0)');
});

test('a SIDE run (not live): only while Apps Script\'s learning is not running (style_get); side_lmAiStyle / side_lmAiStyleWork / side_AI_STYLE_STATE only — starting from the real guides, never writing them; refused while Apps Script learns', async () => {
  const t = await ready();
  const docs = t.services.cacheDocs!, props = t.services.props!;
  const real = { v: 1, guides: { RUG: { pt: 'RUG', at: 5, status: 'approved' } }, status: 'draft' };
  await docs.write('lm', 'lmAiStyle', real);
  const o = io();
  byHandArgs(['style', '--start', '--spend-ok', '--until-done']);
  try { same(await adsByHand(t.services, ['style', '--start', '--spend-ok', '--until-done'], o, { now: t.clock.now, tickGapMs: 0 }), 0); } finally { resetHand(); }
  assert.match(o.lines[0]!, /^style: SIDE RUN — writes side_ copies only \(side_style, side_AI_STYLE_STATE\), never a real name\. Not live: not in MIRROR_SKIP: lmAiStyle, lmAiStyleWork\.$/);
  assert.ok(o.lines.includes('  Apps Script\'s house-style learning is not running (never learnt there)'), o.lines.join('\n'));
  assert.ok(o.lines.includes('The pass is done.'));
  const side = await docs.read('main', 'side_lmAiStyle') as J;
  same([Object.keys(side.guides), side.status], [['RUG', 'TABLECLOTH', 'PILLOW', 'NAPKIN', 'OTHER'], 'draft']);
  same(await docs.read('lm', 'lmAiStyle'), real, 'the real guides untouched');
  same([await docs.read('lm', 'lmAiStyleWork'), await props.getProperty('AI_STYLE_STATE')], [null, null]);
  same(JSON.parse((await props.getProperty('side_AI_STYLE_STATE'))!).finished, true);
  assert.ok(await docs.read('main', 'side_lmAiStyleWork'));
  same([...new Set(runsOf(t.jobLog).map(r => r.job))], ['side_style']);
  // refused while Apps Script learns
  const u = await ready();
  u.amazon.styleGet = learning(T0 - 2 * MIN);
  const r = io();
  same(await adsByHand(u.services, ['style'], r, { now: u.clock.now }), 2);
  same(r.lines.at(-1), 'Refused: Apps Script\'s own house-style learning is running (1 of 4 product types, $0.12). Try again once it is done, or add --force.',
    'style makes no Amazon call (noAmazon): no "would share Amazon\'s limits"');
  same(u.amazon.claudeSent.length, 0);
});

/* ============================== the chain, the hourly check, learn_style ============================== */

function scheduled(t: Awaited<ReturnType<typeof ready>>) {
  const set: { fn: () => void; ms: number; h: number }[] = [], cleared: number[] = [];
  const jobs = adsJobs(t.services, t.log, t.clock.now).filter((j): j is JobDef => 'run' in j);
  const s = new Scheduler({ runner: t.services.runner, tz: 'Asia/Kolkata', timersOn: t.config.TIMERS === '1', mirrorSkip: mirrorSkipOf(t.config), now: () => new Date(t.clock.now()),
    setTimer: (fn, ms) => { set.push({ fn, ms, h: set.length + 1 }); return set.length; }, clearTimer: h => { cleared.push(h as number); } });
  s.start(jobs);
  t.services.kick = (job, ms) => s.kick(job, ms);
  return { s, set, cleared };
}

test('learn_style once style is LIVE: started here (the .gs aiLearnStart_\'s answer, word for word), its first step 60 s later through the scheduler; then a step every 60 s (via chain) until done — every run through the runner and its lease; stop() leaves no timer', async () => {
  resetHand();
  const t = await ready({ env: { ...LIVE, TIMERS: '1' }, claudeMs: 70_000 });
  const { s, set, cleared } = scheduled(t);
  same(set.map(x => x.ms > 0), [true], 'only style is planned (the hourly check)');
  const app = await buildServer(t.config, { services: t.services, writerOf: async () => ({ why: 'x' }) });
  const a = (await app.inject({ method: 'GET', url: '/exec?key=k&ai=ask&task=learn_style&by=Vansh' })).json();
  const box = gsBox({ files: ['ListingAI.gs'], clock: new Clock(T0), env: { CLAUDE_API_KEY: KEY }, lm: new Map(cache().map(([k, v]) => [k, JSON.stringify(v)])) });
  same(a, box.ctx.aiLearnStart_('Vansh'), 'the answer, word for word');
  same(a.started, true);
  same(box.triggers, [['aiLearnStyleTick', 'after 60000']]);
  same(set.at(-1)!.ms, 60_000, 'the first step 60 s later (the .gs one-off timer)');
  same(JSON.parse((await t.services.props!.getProperty('AI_STYLE_STATE'))!).by, 'Vansh');
  for (let i = 0; i < 20; i++) {
    const k = set.at(-1)!;
    if (k.ms !== 60_000 || cleared.includes(k.h)) break;
    const before = set.length;
    k.fn();
    await settle(200);
    if (set.length === before) break;                  // finished: no next step
  }
  const runs = runsOf(t.jobLog);
  same(runs.map(r => [r.job, r.status, (r.details as J)?.via]).slice(0, 2), [['style', 'ok', 'kick'], ['style', 'ok', 'chain']]);
  assert.ok(runs.length >= 3 && runs.slice(1).every(r => (r.details as J)?.via === 'chain'));
  const st = JSON.parse((await t.services.props!.getProperty('AI_STYLE_STATE'))!);
  same([st.finished, ((await t.services.cacheDocs!.read('lm', 'lmAiStyle')) as J).status], [true, 'draft']);
  s.stop();
  assert.ok(cleared.includes(1), 'the hourly plan cancelled');
  await app.close();
  resetHand();
});

test('learn_style while style is NOT live: the old checks, then LEARN_LATER (Apps Script\'s learning is the one in use); nothing saved, nothing kicked', async () => {
  const t = await ready({ env: { TIMERS: '1' } });
  let kicked = 0;
  t.services.kick = () => { kicked++; return true; };
  const app = await buildServer(t.config, { services: t.services, writerOf: async () => ({ why: 'x' }) });
  same((await app.inject({ method: 'GET', url: '/exec?key=k&ai=ask&task=learn_style' })).json(), { ok: false, reason: AI.LEARN_LATER, monthUsd: 0, limitUsd: 50 });
  same([kicked, await t.services.props!.getProperty('AI_STYLE_STATE')], [0, null]);
  await app.close();
});

test('SELLORA ONLY — the hourly check resumes a LOST chain: a learning running whose last step is more than 10 minutes old gets a step (the AI limit still checked); a recent one is left to its chain; none under way → nothing; TIMERS = 0 → nothing is planned', async () => {
  const base = { run: 1, by: 'Vansh', queue: ['TABLECLOTH', 'PILLOW', 'NAPKIN', 'OTHER'], i: 1, batch: 0, read: 168, cost: 0.05, finished: false, stopped: '' };
  const hourly = async (o: { st?: J; env?: Record<string, string> }) => {
    resetHand();
    const t = await ready({ env: { ...LIVE, TIMERS: '1', ...(o.env ?? {}) } });
    if (o.st) await t.services.props!.setProperty('AI_STYLE_STATE', JSON.stringify(o.st));
    const { s, set } = scheduled(t);
    set[0]!.fn();
    await settle(200);
    s.stop();
    return { t, run: runsOf(t.jobLog)[0]!, st: JSON.parse((await t.services.props!.getProperty('AI_STYLE_STATE')) ?? 'null') };
  };
  const lost = await hourly({ st: { ...base, at: T0 - 11 * MIN } });
  same(lost.run.status, 'ok');
  assert.ok(lost.t.amazon.claudeSent.length > 0, 'a step ran');
  assert.ok(lost.t.logs.some(l => /resuming a lost chain/.test(l.msg)));
  same(lost.st.finished, true);
  const recent = await hourly({ st: { ...base, at: T0 - 5 * MIN } });
  same([recent.t.amazon.claudeSent.length, (recent.run.details as J).note], [0, 'the learning\'s last step was 5 min ago: its own chain carries it on (the hourly check resumes it only after 10 minutes)']);
  const none = await hourly({});
  same([none.t.amazon.claudeSent.length, (none.run.details as J).note], [0, 'no house-style learning under way']);
  const broke = await hourly({ st: { ...base, at: T0 - 11 * MIN }, env: { AI_MONTH_LIMIT_USD: '0.005' } });
  same([broke.t.amazon.claudeSent.length, broke.st.stopped], [0, 'Monthly AI limit reached — learning stopped at PILLOW']);
  const off = await ready({ env: { ...LIVE, TIMERS: '0' } });
  same(scheduled(off).set.length, 0);
  resetHand();
});

test('nothing at Amazon: the learning makes no Amazon call; Apps Script is asked only style_get; parity: learn_style is never an example and never sent (it starts a paid learning); no side parity group (Claude\'s words differ each time)', async () => {
  const t = await ready();
  byHandArgs(['style', '--start', '--spend-ok', '--force']);
  try { await adsByHand(t.services, ['style', '--start', '--spend-ok', '--force'], io(), { now: t.clock.now }); } finally { resetHand(); }
  same(t.amazon.calls.filter(c => c.api !== 'apps'), []);
  assert.ok(t.amazon.claudeSent.length > 0);
  for (const ex of Object.values(EXAMPLES).flat()) assert.ok(!ex.includes('task=learn_style'));
  assert.match(aiRefusal('ai:ask', ['task=learn_style'], { PARITY_AI: '1' })!, /never compared/);
  same(Object.keys(SIDE_BATCHES).filter(k => k.startsWith('batch-12d')), []);
});
