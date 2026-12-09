/* Batch 7c — ✨ ai:ask (ListingAI.gs) through the real door, with a STAND-IN CLAUDE (a fake fetch: no real Claude, no
 * money). Memory stores: the Listing cache (cache_doc 'lm'), the AI log (ai_calls), the stored values (job_cursor).
 * The clock is fixed at 7 Dec 2026 10:00 UTC (15:30 in India: the month began 30 Nov 18:30 UTC).
 * First: the prompt, the tasks, the models and the prices are EXACTLY ListingAI.gs's (it is loaded from the read-only copy). */
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { loadConfig } from '../src/core/config/env.ts';
import { createServices } from '../src/core/services.ts';
import { buildServer } from '../src/server.ts';
import { MemoryCacheDocStore } from '../src/core/gas/cache-doc.ts';
import { MemoryPropertyStore } from '../src/core/gas/properties.ts';
import { MemoryAiCallStore, type AiCallRow } from '../src/core/db/ai-calls.ts';
import { AI_SYSTEM } from '../src/modules/listing/ai-prompts.ts';
import * as AI from '../src/modules/listing/ai.ts';
import { same } from './listing-standin.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const GS = readFileSync(join(HERE, '..', 'apps-script', 'ListingAI.gs'), 'utf8');
const NOW = Date.parse('2026-12-07T10:00:00Z');
const KEY = 'sk-test-NEVER-SHOWN-123';

/* ================================ the same prompt, tasks, models, prices ================================ */

test('ai:ask copies ListingAI.gs exactly: AI_SYSTEM (with the FORMAT and WORDS OF THE TYPE lines), every task, prices, limits, models, texts', () => {
  const ctx: Record<string, unknown> = {};
  vm.createContext(ctx);
  vm.runInContext(GS, ctx);
  assert.equal(AI_SYSTEM, ctx.AI_SYSTEM, 'the system prompt, character for character');
  assert.match(AI_SYSTEM, /\n {3}FORMAT \(FACTS\.format, 4 Dec 2026\): OUR listing's format for this product type/);
  assert.match(AI_SYSTEM, /\n {3}WORDS OF THE TYPE \(FACTS\.vocab, 4 Dec 2026\): write about THIS product type only/);
  assert.equal(JSON.stringify(AI.AI_TASKS), JSON.stringify(ctx.AI_TASKS), 'tasks: fast / effort / words / page / style / schema, in order');
  for (const k of ['AI_URL', 'AI_VERSION', 'AI_BETA_FALLBACK', 'AI_CACHE_S', 'AI_LIMIT_DEF', 'AI_MAX_TOKENS', 'AI_PRICE', 'AI_PRICE_UNKNOWN', 'AI_TPL_PARTS', 'AI_STYLE_TAB', 'AI_STYLE_STATE'] as const) {
    assert.equal(JSON.stringify(AI[k]), JSON.stringify(ctx[k]), k);
  }
  // the default models, as aiAsk_ names them (the settings AI_MODEL / AI_MODEL_FAST replace the Script Properties)
  assert.match(GS, /prop_\('AI_MODEL_FAST'\) \|\| 'claude-haiku-5-5'\) : \(prop_\('AI_MODEL'\) \|\| 'claude-sonnet-5-5'\)/);
  const ts = readFileSync(join(HERE, '..', 'src', 'modules', 'listing', 'ai.ts'), 'utf8');
  assert.match(ts, /d\.config\.AI_MODEL_FAST \|\| 'claude-haiku-5-5'\) : \(d\.config\.AI_MODEL \|\| 'claude-sonnet-5-5'\)/);
  // every reason text of aiAsk_ / aiClaude_ / aiShape_ / aiPageFacts_ is in the port, word for word
  const reasons = [...GS.matchAll(/reason: '([^']+)'/g)].map(m => m[1]!).filter(r => !/learning would cost/.test(r));
  assert.ok(reasons.length > 40);
  for (const r of new Set(reasons)) assert.ok(ts.includes("'" + r + "'"), 'missing reason text: ' + r);
});

test('aiCost_: priced at the model that answered; cache writes 1.25×, reads at the cache price; fallback steps each at their own price; unknown = dearest', () => {
  assert.equal(AI.aiCost_('claude-sonnet-5-5', { input_tokens: 1000, output_tokens: 200, cache_read_input_tokens: 5000, cache_creation_input_tokens: 400 }), (2000 + 1000 + 500 + 2000) / 1e6);
  assert.equal(AI.aiCost_('claude-haiku-5-5-20261101', { input_tokens: 1e6 }), 0.10, 'a dated name: the price of its model');
  assert.equal(AI.aiCost_('claude-new-thing', { output_tokens: 1e6 }), 25);
  assert.equal(AI.aiCost_('claude-sonnet-5-5', { iterations: [{ model: 'claude-sonnet-5-5', input_tokens: 1e6 }, { model: 'claude-sonnet-5', output_tokens: 1e6 }] }), 12);
  assert.equal(AI.aiRound_(0.123456), 0.1235);
  assert.equal(AI.aiMonthStart_(NOW, 'Asia/Kolkata'), '2026-11-30T18:30:00.000Z');
});

/* ================================ the stand-in Claude and the server ================================ */

interface Sent { url: string; headers: Record<string, string>; body: Record<string, unknown> }
type Reply = { status?: number; json?: unknown; text?: string };
const claudeOk = (obj: unknown, o: { model?: string; usage?: Record<string, unknown>; stop?: string; text?: string } = {}): Reply => ({ json: {
  id: 'msg_1', type: 'message', role: 'assistant', model: o.model ?? 'claude-sonnet-5-5', stop_reason: o.stop ?? 'end_turn',
  usage: o.usage ?? { input_tokens: 1000, output_tokens: 200, cache_read_input_tokens: 5000, cache_creation_input_tokens: 0 },
  content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: o.text ?? JSON.stringify(obj) }],
} });

/** The Listing cache as ListingMatch.gs writes it: lmMeta names one listings tab and one catalog tab per brand. */
async function listingCache(docs: MemoryCacheDocStore) {
  await docs.write('lm', 'lmMeta', { parts: { listings: { SP: ['lmListings_SP_1_0'], CPC: ['lmListings_CPC_1_0'] }, catalog: { SP: ['lmCatalog_SP_1_0'], CPC: ['lmCatalog_CPC_1_0'] } } });
  await docs.write('lm', 'lmListings_SP_1_0', { items: {
    'SKU-1': { sku: 'SKU-1', asin: 'B0AISP0001', pt: 'TABLECLOTH', itk: 'tablecloths', t: 'Ridhi Tablecloth Cotton 60x90 - Blue', bl: ['Soft cotton. Machine wash.'],
      d: 'A hand block printed tablecloth.', kw: 'table cover', hl: ['Hand block print'], va: { color: 'Blue', size: '60x90', material: 'Cotton' },
      iss: [{ c: '90220', s: 'ERROR', m: 'Missing attribute', a: ['color'] }], as: 'BUYABLE', fba: 5 },
    'SKU-P': { sku: 'SKU-P', lvl: 'parent', t: 'Parent' },
  } });
  await docs.write('lm', 'lmListings_CPC_1_0', { items: {
    'CPC-1': { sku: 'CPC-1', asin: 'B0AICPC001', pt: 'PILLOW', t: 'CPC Pillow Cover 18x18', bl: [], va: { size: '18x18' }, as: 'BUYABLE', qty: 2,
      iss: [{ c: '8541', s: 'WARNING', m: 'Image too small' }] },
  } });
  await docs.write('lm', 'lmCatalog_SP_1_0', { items: { B0AISP0001: { t: 'Shown title', bc: 'Tablecloths', vals: { pattern: 'Floral' }, img: { MAIN: { u: 'https://m.media-amazon.com/main.jpg' } } } } });
}

async function aiServer(claude: (s: Sent) => Reply | undefined, o: { env?: Record<string, string>; aiCalls?: MemoryAiCallStore | null; cache?: boolean; props?: MemoryPropertyStore } = {}) {
  const sent: Sent[] = [];
  const fetch = async (url: string, init: RequestInit) => {
    if (url !== AI.AI_URL) throw new Error('no network in tests: ' + url);
    const s = { url, headers: init.headers as Record<string, string>, body: JSON.parse(String(init.body)) };
    sent.push(s);
    const r = claude(s);
    if (!r) throw new Error('the stand-in Claude has no answer');
    return new Response(r.text ?? JSON.stringify(r.json ?? {}), { status: r.status ?? 200 });
  };
  const config = loadConfig({ LOG_LEVEL: 'silent', API_KEY: 'k', CLAUDE_API_KEY: KEY, ...(o.env ?? {}) });
  const docs = new MemoryCacheDocStore();
  if (o.cache !== false) await listingCache(docs);
  const aiCalls = o.aiCalls === undefined ? new MemoryAiCallStore() : o.aiCalls;
  const props = o.props ?? new MemoryPropertyStore();
  const services = createServices(config, { fetch, overrides: { cacheDocs: docs, aiCalls, props } });
  const app = await buildServer(config, { writerOf: async () => ({ why: 'no token sent' }), services });
  const get = async (q: string) => {
    const r = await app.inject({ method: 'GET', url: '/exec?key=k&ai=ask&' + q });
    assert.equal(r.statusCode, 200, q + ' → ' + r.payload);
    assert.ok(!r.payload.includes(KEY), 'the key is never in an answer');
    return r.json();
  };
  return { app, get, sent, aiCalls, docs, props };
}
const fixClock = () => mock.timers.enable({ apis: ['Date'], now: NOW });
const TASKS = Object.keys(AI.AI_TASKS);
/* (9 Dec 2026) the status answer's prices: the default models */
const PRICE = { main: [2, 10, 0.10], fast: [0.10, 0.50, 0.01], models: { main: 'claude-sonnet-5-5', fast: 'claude-haiku-5-5' } };

/* ================================ the answers ================================ */

test('ai:ask status (no Claude call): ready = the key is set; this month\'s spend from ai_calls; the limit from AI_MONTH_LIMIT_USD (default 50); the prices', async t => {
  fixClock(); t.after(() => mock.timers.reset());
  const s = await aiServer(() => undefined);
  same(await s.get('task=status'), { ok: true, ready: true, monthUsd: 0, limitUsd: 50, tasks: TASKS, price: PRICE });
  assert.ok(TASKS.indexOf('mix_rewrite') === TASKS.indexOf('new_listing') + 1, 'mix_rewrite comes right after new_listing');
  await s.aiCalls!.add(row('2026-11-30T18:29:59.000Z', 9));     // November in India: not this month
  await s.aiCalls!.add(row('2026-12-01T08:00:00.000Z', 1.23456));
  same(await s.get('task=status'), { ok: true, ready: true, monthUsd: 1.2346, limitUsd: 50, tasks: TASKS, price: PRICE });
  assert.equal(s.sent.length, 0);
  await s.app.close();
  const off = await aiServer(() => undefined, { env: { CLAUDE_API_KEY: '', AI_MONTH_LIMIT_USD: '5' } });
  same(await off.get('task=status'), { ok: true, ready: false, monthUsd: 0, limitUsd: 5, tasks: TASKS, price: PRICE });
  await off.app.close();
});

test('ai:ask status prices (9 Dec 2026): a dated model name is priced as its model; a model not in the table at the dearest price', async t => {
  fixClock(); t.after(() => mock.timers.reset());
  const s = await aiServer(() => undefined, { env: { AI_MODEL: 'claude-sonnet-5-5-20261101', AI_MODEL_FAST: 'claude-new-thing' } });
  same((await s.get('task=status')).price, { main: [2, 10, 0.10], fast: AI.AI_PRICE_UNKNOWN, models: { main: 'claude-sonnet-5-5-20261101', fast: 'claude-new-thing' } });
  assert.equal(s.sent.length, 0);
  await s.app.close();
});

function row(at: string, usd: number): AiCallRow {
  return { at, route: 'ask title', model: 'claude-sonnet-5-5', brand: 'SP', user_email: null, who: 'page (SP SKU-1)', in_tokens: 1, out_tokens: 1, cache_tokens: 0, cache_write_tokens: 0, usd, ok: true, note: 'ok' };
}

test('ai:ask refuses before any call: unknown task, the learning\'s own steps, bad / missing SKU or ASIN, no key ("AI not set up yet"), not in the cache', async t => {
  fixClock(); t.after(() => mock.timers.reset());
  const s = await aiServer(() => { throw new Error('Claude must not be asked'); });
  same(await s.get('task=poem'), { ok: false, reason: 'Unknown AI task "poem"' });
  same(await s.get(''), { ok: false, reason: 'Unknown AI task ""' });
  same(await s.get('task=style_notes&sku=SKU-1'), { ok: false, reason: 'Unknown AI task "style_notes"' });
  same(await s.get('task=toString'), { ok: false, reason: 'Unknown AI task "toString"' });
  same(await s.get('task=title'), { ok: false, reason: 'No SKU or ASIN given' });
  same(await s.get('task=title&sku=' + encodeURIComponent('bad;sku')), { ok: false, reason: 'That SKU is not one Sellora sends' });
  same(await s.get('task=title&asin=B0SHORT'), { ok: false, reason: 'That ASIN is not one Sellora sends' });
  same(await s.get('task=title&brand=SP&sku=NOPE'), { ok: false, reason: 'This listing is not in the listing cache yet (it is read at 13:00 and 18:00)', monthUsd: 0, limitUsd: 50 });
  same(await s.get('task=season&brand=SP&sku=SKU-1'), { ok: false, reason: 'No season given', monthUsd: 0, limitUsd: 50 });
  same(await s.get('task=ip_rewrite&brand=SP&sku=SKU-1&word=velvet&field=bullets'), { ok: false, reason: '“velvet” is not in the cached bullets of this listing', monthUsd: 0, limitUsd: 50 });
  same(await s.get('task=error_explain&brand=CPC&sku=CPC-1&code=999'), { ok: false, reason: 'Amazon\'s issue 999 is not in the listing cache for this SKU', monthUsd: 0, limitUsd: 50 });
  same(await s.get('task=image_check&brand=CPC&sku=CPC-1'), { ok: false, reason: 'No MAIN picture in the listing cache for this SKU', monthUsd: 0, limitUsd: 50 });
  same(await s.get('task=fix_first&brand=SP&d=' + encodeURIComponent('{not json')), { ok: false, reason: 'The page sent facts that could not be read', monthUsd: 0, limitUsd: 50 });
  assert.equal(s.sent.length, 0);
  assert.equal(s.aiCalls!.rows.length, 0);
  await s.app.close();

  const nokey = await aiServer(() => { throw new Error('no call without a key'); }, { env: { CLAUDE_API_KEY: '' } });
  same(await nokey.get('task=title&brand=SP&sku=SKU-1'), { ok: false, reason: 'AI not set up yet' });
  same(await nokey.get('task=fix_first&brand=CPC'), { ok: false, reason: 'AI not set up yet' });
  assert.equal(nokey.sent.length, 0);
  await nokey.app.close();
});

test('ai:ask checks the month BEFORE calling: at or over AI_MONTH_LIMIT_USD → "Monthly AI limit reached", no call, no row', async t => {
  fixClock(); t.after(() => mock.timers.reset());
  const s = await aiServer(() => { throw new Error('over the limit: Claude must not be asked'); }, { env: { AI_MONTH_LIMIT_USD: '2' } });
  await s.aiCalls!.add(row('2026-12-02T00:00:00.000Z', 1.5));
  await s.aiCalls!.add(row('2026-12-03T00:00:00.000Z', 0.5));
  same(await s.get('task=title&brand=SP&sku=SKU-1'), { ok: false, reason: 'Monthly AI limit reached', monthUsd: 2, limitUsd: 2 });
  same(await s.get('task=fix_first&brand=CPC'), { ok: false, reason: 'Monthly AI limit reached', monthUsd: 2, limitUsd: 2 });
  assert.equal(s.sent.length, 0);
  assert.equal(s.aiCalls!.rows.length, 2);
  await s.app.close();
  // no AI log on this backend (no database): the spend cannot be checked, so nothing is spent
  const nolog = await aiServer(() => { throw new Error('no AI log: no call'); }, { aiCalls: null });
  same(await nolog.get('task=title&brand=SP&sku=SKU-1'), { ok: false, reason: 'The AI request failed: the AI log (sellora.ai_calls) is not set up on this backend (not set: SUPABASE_URL, SUPABASE_SERVICE_KEY)' });
  assert.equal(nolog.sent.length, 0);
  await nolog.app.close();
});

test('ai:ask title (Ridhi): the same request to Claude, the answer shaped, the cost counted and logged in ai_calls; the same question again comes from the 6-hour cache', async t => {
  fixClock(); t.after(() => mock.timers.reset());
  const s = await aiServer(() => claudeOk({ title: '  Ridhi Tablecloth   Cotton 60x90 -  Blue ', why: 'kept the order' }));
  const a = await s.get('task=title&brand=SP&sku=SKU-1&words=Ridhi|Cotton&max=90');
  same(a, { ok: true, task: 'title', result: { title: 'Ridhi Tablecloth Cotton 60x90 - Blue' }, why: 'kept the order', model: 'claude-sonnet-5-5',
    costUsd: 0.0045, cached: false, sku: 'SKU-1', style: null, monthUsd: 0.0045, limitUsd: 50 });
  assert.equal(s.sent.length, 1);
  const req = s.sent[0]!;
  same(req.headers, { 'x-api-key': KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' });
  same(Object.keys(req.body), ['model', 'max_tokens', 'system', 'messages', 'output_config']);
  same([req.body.model, req.body.max_tokens], ['claude-sonnet-5-5', 8000]);
  same(req.body.system, [{ type: 'text', text: AI_SYSTEM, cache_control: { type: 'ephemeral' } }]);
  same(req.body.output_config, { effort: 'medium', format: { type: 'json_schema', schema: AI.AI_TASKS.title!.schema } });
  const user = (req.body.messages as { role: string; content: string }[])[0]!;
  assert.equal(user.role, 'user');
  assert.ok(user.content.startsWith('TASK: title\nFACTS: '));
  const facts = JSON.parse(user.content.slice('TASK: title\nFACTS: '.length));
  same(Object.keys(facts), ['brand', 'sku', 'asin', 'productType', 'itemType', 'title', 'shownTitle', 'colour', 'size', 'shape', 'material', 'pattern', 'style', 'category',
    'bullets', 'description', 'searchTermsNow', 'itemHighlights', 'words', 'avoid', 'searchWords', 'max', 'template']);
  same([facts.brand, facts.colour, facts.pattern, facts.shownTitle, facts.words, facts.max, facts.searchWords], ['Ridhi', 'Blue', 'Floral', 'Shown title', ['Ridhi', 'Cotton'], 90, []]);
  same(s.aiCalls!.rows, [{ at: '2026-12-07T10:00:00.000Z', route: 'ask title', model: 'claude-sonnet-5-5', brand: 'SP', user_email: null, who: 'page (SP SKU-1)',
    in_tokens: 1000, out_tokens: 200, cache_tokens: 5000, cache_write_tokens: 0, usd: 0.0045, ok: true, note: 'ok' }]);
  // the same question within 6 hours: the kept answer, free — no call, no row
  same(await s.get('task=title&brand=SP&sku=SKU-1&words=Ridhi|Cotton&max=90'), { ok: true, task: 'title', result: { title: 'Ridhi Tablecloth Cotton 60x90 - Blue' },
    why: 'kept the order', model: 'claude-sonnet-5-5', costUsd: 0, cached: true, sku: 'SKU-1', style: null, monthUsd: 0.0045, limitUsd: 50 });
  assert.equal(s.sent.length, 1);
  assert.equal(s.aiCalls!.rows.length, 1);
  // a different question (other words) is asked again
  await s.get('task=title&brand=SP&sku=SKU-1&words=Ridhi');
  assert.equal(s.sent.length, 2);
  assert.ok(!JSON.stringify(s.aiCalls!.rows).includes(KEY), 'the key is never in the AI log');
  await s.app.close();
});

test('ai:ask CPC: a quick task on the fast model (AI_MODEL_FAST), an answer found by ASIN, and an image task with the MAIN picture', async t => {
  fixClock(); t.after(() => mock.timers.reset());
  const s = await aiServer(r => (r.body.model === 'claude-haiku-5-5'
    ? claudeOk({ plain: 'The picture is small. ', fix: 'Upload a bigger one.', screen: 'Images' }, { model: 'claude-haiku-5-5', usage: { input_tokens: 2000, output_tokens: 100 } })
    : claudeOk({ white_background: true, text_or_watermark: false, fill_pct: 130, fills_frame: true, pass: false, notes: 'ok' })));
  same(await s.get('task=error_explain&brand=CPC&asin=B0AICPC001'), { ok: true, task: 'error_explain', result: { plain: 'The picture is small.', fix: 'Upload a bigger one.', screen: 'Images', code: '8541' },
    why: '', model: 'claude-haiku-5-5', costUsd: 0.0003, cached: false, sku: 'CPC-1', style: null, monthUsd: 0.0003, limitUsd: 50 });
  same(s.sent[0]!.body.output_config, { effort: 'low', format: { type: 'json_schema', schema: AI.AI_TASKS.error_explain!.schema } });
  assert.match((s.sent[0]!.body.messages as { content: string }[])[0]!.content, /"brand":"CPC"/);
  same(s.aiCalls!.rows[0]!.who, 'page (CPC CPC-1)');
  const img = await s.get('task=image_check&brand=SP&sku=SKU-1');
  same(img.result, { white_background: true, text_or_watermark: false, fill_pct: 100, fills_frame: true, pass: true, notes: 'ok', image: 'https://m.media-amazon.com/main.jpg' });
  same((s.sent[1]!.body.messages as { content: unknown[] }[])[0]!.content[0], { type: 'image', source: { type: 'url', url: 'https://m.media-amazon.com/main.jpg' } });
  await s.app.close();
  const own = await aiServer(r => claudeOk({ plain: 'x', fix: 'y', screen: 'z' }, { model: String(r.body.model) }), { env: { AI_MODEL_FAST: 'claude-haiku-5-5-custom' } });
  same((await own.get('task=error_explain&brand=SP&sku=SKU-1')).model, 'claude-haiku-5-5-custom');
  await own.app.close();
});

test('ai:ask when Claude fails: key refused, busy, down, refused (still paid), cut off, not JSON — each logged; JSON inside prose is found', async t => {
  fixClock(); t.after(() => mock.timers.reset());
  let next: Reply = { status: 401, json: { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } } };
  const s = await aiServer(() => next);
  let n = 60;   // max is kept between 60 and 200
  const ask = () => s.get('task=title&brand=SP&sku=SKU-1&max=' + (n++));   // a new question each time (never the kept answer)
  same(await ask(), { ok: false, reason: 'The AI key was not accepted — check CLAUDE_API_KEY', model: '', costUsd: 0, monthUsd: 0, limitUsd: 50 });
  next = { status: 429, json: {} };
  same((await ask()).reason, 'The AI is busy — try again in a minute');
  next = { status: 529, text: 'overloaded' };
  same((await ask()).reason, 'The AI service is down for a moment — try again');
  next = { status: 400, json: { error: { message: 'max_tokens: too many' } } };
  same((await ask()).reason, 'The AI request failed (400): max_tokens: too many');
  next = claudeOk({}, { stop: 'refusal', usage: { input_tokens: 1e6 } });
  same(await ask(), { ok: false, reason: 'The AI declined this one', model: 'claude-sonnet-5-5', costUsd: 2, monthUsd: 2, limitUsd: 50 });
  next = claudeOk({}, { stop: 'max_tokens', usage: { output_tokens: 1000 } });
  same((await ask()).reason, 'The AI answer was cut off — try again');
  next = claudeOk({}, { text: 'Sorry, no JSON here' });
  same((await ask()).reason, 'The AI did not answer in the expected form — try again');
  next = claudeOk({}, { text: 'Here you go: {"title": "Found In Prose", "why": "w"} thanks' });
  same((await ask()).result, { title: 'Found In Prose' });
  next = claudeOk({ why: 'no title' });
  same((await ask()).reason, 'The AI gave no title');
  same(s.aiCalls!.rows.map(r => [r.ok, r.note]), [[false, 'The AI key was not accepted — check CLAUDE_API_KEY'], [false, 'The AI is busy — try again in a minute'],
    [false, 'The AI service is down for a moment — try again'], [false, 'The AI request failed (400): max_tokens: too many'], [false, 'The AI declined this one'],
    [false, 'The AI answer was cut off — try again'], [false, 'The AI did not answer in the expected form — try again'], [true, 'ok'], [true, 'ok']]);
  same(s.aiCalls!.rows[4]!.usd, 2);
  await s.app.close();
  const down = await aiServer(() => { throw new Error('connection reset'); });
  same(await down.get('task=title&brand=SP&sku=SKU-1'), { ok: false, reason: 'The AI request failed: Address unavailable: https://api.anthropic.com/v1/messages' });
  await down.app.close();
});

test('ai:ask AI_FALLBACK=1: the fallback beta on Sonnet only; a 400 about it → asked once more without; off by default', async t => {
  fixClock(); t.after(() => mock.timers.reset());
  let first = true;
  const s = await aiServer(r => {
    if (r.headers['anthropic-beta'] && first) { first = false; return { status: 400, json: { error: { message: 'beta not available: fallback' } } }; }
    return claudeOk({ title: 'T', why: '' });
  }, { env: { AI_FALLBACK: '1' } });
  same((await s.get('task=title&brand=SP&sku=SKU-1')).result, { title: 'T' });
  same([s.sent[0]!.headers['anthropic-beta'], s.sent[0]!.body.fallbacks], ['server-side-fallback-2026-07-01', 'default']);
  same([s.sent[1]!.headers['anthropic-beta'], s.sent[1]!.body.fallbacks], [undefined, undefined]);
  await s.get('task=error_explain&brand=SP&sku=SKU-1');                // a fast task: never the fallback
  same(s.sent[2]!.headers['anthropic-beta'], undefined);
  await s.app.close();
  const off = await aiServer(() => claudeOk({ title: 'T', why: '' }));
  await off.get('task=title&brand=SP&sku=SKU-1');
  same(off.sent[0]!.headers['anthropic-beta'], undefined);
  await off.app.close();
});

test('ai:ask page tasks: facts from &d= only; change_result with too little data answers itself (no call); fix_first keeps only SKUs it was given', async t => {
  fixClock(); t.after(() => mock.timers.reset());
  const s = await aiServer(() => claudeOk({ items: [{ sku: 'A-1', line: ' fix   the title ' }, { sku: 'INVENTED', line: 'x' }], why: '' }, { model: 'claude-haiku-5-5' }));
  same(await s.get('task=change_result&brand=SP&d=' + encodeURIComponent(JSON.stringify({ before: { days: 14, sessions: 10 }, after: { days: 3, sessions: 50 } }))),
    { ok: true, task: 'change_result', result: { verdict: 'not enough data yet', line: 'Not enough data yet — it needs 14 days before and after the change.' }, why: '', model: '', costUsd: 0, cached: false, monthUsd: 0, limitUsd: 50 });
  assert.equal(s.sent.length, 0);
  same(await s.get('task=fix_first&brand=CPC&d=' + encodeURIComponent(JSON.stringify({ items: [] }))), { ok: false, reason: 'Nothing Critical or Important to choose from', monthUsd: 0, limitUsd: 50 });
  const ff = await s.get('task=fix_first&brand=CPC&d=' + encodeURIComponent(JSON.stringify({ items: [{ sku: 'A-1', level: 'crit', problems: ['no bullets'], stock: '3' }] })));
  same([ff.ok, ff.result, ff.model, ff.sku], [true, { items: [{ sku: 'A-1', line: 'fix the title' }] }, 'claude-haiku-5-5', undefined]);
  same(JSON.parse((s.sent[0]!.body.messages as { content: string }[])[0]!.content.split('\nFACTS: ')[1]!), { brand: 'CPC', items: [{ sku: 'A-1', level: 'Critical', problems: ['no bullets'], stock: 3, sales: null, sessions: null, live: false }], salesOld: false });
  same(s.aiCalls!.rows[0]!.who, 'page (CPC )');
  same((await s.get('task=title_template&brand=SP&pt=nothing')).reason, 'No listing of this product type in the listing cache yet');
  await s.app.close();
});

test('ai:ask style_get (no call) and learn_style — TEMPORARY until batch 12: the old checks, then "still runs on the old backend"', async t => {
  fixClock(); t.after(() => mock.timers.reset());
  const s = await aiServer(() => { throw new Error('no Claude call for the style'); }, { env: { AI_MONTH_LIMIT_USD: '1' } });
  same(await s.get('task=style_get'), { ok: true, style: { guides: {} }, learning: null });
  // 2 product types (TABLECLOTH, PILLOW), 1 listing each: 2 × $0.01 + 2 × $0.06 = $0.14
  same(await s.get('task=learn_style'), { ok: false, reason: AI.LEARN_LATER, monthUsd: 0, limitUsd: 1 });
  assert.equal(AI.LEARN_LATER, 'Learning the house style still runs on the old backend (batch 12)');
  await s.aiCalls!.add(row('2026-12-05T00:00:00.000Z', 0.9));
  same(await s.get('task=learn_style'), { ok: false, reason: 'Monthly AI limit reached — learning would cost about $0.14, $0.10 is left', monthUsd: 0.9, limitUsd: 1 });
  await s.props.setProperty('AI_STYLE_STATE', JSON.stringify({ run: 1, at: NOW - 60000, i: 3, queue: ['A', 'B', 'C', 'D'], cost: 0.02 }));
  same(await s.get('task=learn_style'), { ok: true, running: true, learning: { done: 3, of: 4 } });
  same(await s.get('task=style_get'), { ok: true, style: { guides: {} }, learning: { run: 1, at: NOW - 60000, done: 3, of: 4, finished: false, stopped: '', costUsd: 0.02 } });
  await s.docs.write('lm', 'lmAiStyle', { guides: { TABLECLOTH: { at: 1733000000000, text: 'Our style.' } } });
  assert.equal(s.sent.length, 0);
  await s.app.close();
  const empty = await aiServer(() => undefined, { cache: false });
  same(await empty.get('task=learn_style'), { ok: false, reason: 'The listing cache is empty — nothing to learn from yet' });
  await empty.app.close();
  const nokey = await aiServer(() => undefined, { env: { CLAUDE_API_KEY: '' } });
  same(await nokey.get('task=learn_style'), { ok: false, reason: 'AI not set up yet' });
  await nokey.app.close();
});

test('ai:ask with an approved house style: used only when the page names that guide with its own date', async t => {
  fixClock(); t.after(() => mock.timers.reset());
  const s = await aiServer(r => claudeOk({ title: 'T', plain: 'P', why: '' }, { model: String(r.body.model) }));
  await s.docs.write('lm', 'lmAiStyle', { guides: { TABLECLOTH: { at: 1733000000000, guide: { title_pattern: '{brand} {product}', always: ['Cotton'] } } } });
  const used = await s.get('task=title&brand=SP&sku=SKU-1&style=TABLECLOTH@1733000000000');
  same(used.style, { pt: 'TABLECLOTH', at: 1733000000000 });
  assert.match((s.sent[0]!.body.messages as { content: string }[])[0]!.content, /"houseStyle":"House style for TABLECLOTH:\\nTitle: \{brand\} \{product\} \(\)\./);
  same((await s.get('task=title&brand=SP&sku=SKU-1&style=TABLECLOTH@1700000000000')).style, null);   // a guide learnt again must be approved again
  same((await s.get('task=error_explain&brand=SP&sku=SKU-1&style=TABLECLOTH@1733000000000')).style, null);   // not a style task
  await s.app.close();
});

/* ================================ Create Listing — THE MIX (ridhi-apps 4328fc1d + adbedce8, 9 Dec 2026) ================================ */

const facts = (s: Sent) => JSON.parse((s.body.messages as { content: string }[])[0]!.content.split('\nFACTS: ')[1]!);
const dq = (o: unknown) => 'd=' + encodeURIComponent(JSON.stringify(o));
/** What the OLD aiPageFacts_ (the read-only ListingAI.gs, run in a sandbox) sends for the same page facts. */
function gsFacts(task: string, brand: string, d: unknown): unknown {
  const ctx: Record<string, unknown> = {};
  vm.createContext(ctx);
  vm.runInContext(GS, ctx);
  return JSON.parse(JSON.stringify((vm.runInContext('aiPageFacts_', ctx) as (t: string, b: string, p: object) => { facts: unknown })(task, brand, { d: JSON.stringify(d) }).facts));
}

test('ai:ask new_listing (Ridhi): competitors\' highlights + description start, THE MIX (points, never, notOurs) and the ticked features, each cut as before', async t => {
  fixClock(); t.after(() => mock.timers.reset());
  const s = await aiServer(r => claudeOk({ titles: ['Ridhi Running Shoes'], bullets: [['NON-SLIP SOLE: grips', 'NON-SLIP SOLE: holds']], highlights: ['Light'], descriptions: ['Shoes.'], kw: 'shoes, running;  sneakers', why: 'w' }, { model: String(r.body.model) }));
  const feats = ['non-slip sole', '', 'x'.repeat(70)].concat(Array.from({ length: 20 }, (_, i) => 'point ' + i));
  const d = {
    ours: { productType: 'SHOES', product: 'Running Shoes', textile: false, features: feats },
    competitors: [{ t: 'Their title', h: 'h'.repeat(200), b: ['their bullet'], d: 'd'.repeat(400), a: 'size: 8' }],
    mix: { of: '3', points: [{ p: '', n: 3 }].concat(Array.from({ length: 13 }, (_, i) => ({ p: 'mix ' + i, n: 3 - (i % 3) }))), never: ['Bedsure', ''], notOurs: ['padded collar', '', 'lace-up closure'] },
  };
  const a = await s.get('task=new_listing&brand=SP&' + dq(d));
  same([a.ok, a.task, a.model, a.result], [true, 'new_listing', 'claude-sonnet-5-5', { titles: ['Ridhi Running Shoes'], bullets: [['NON-SLIP SOLE: grips', 'NON-SLIP SOLE: holds']],
    highlights: ['Light'], descriptions: ['Shoes.'], kw: 'shoes running sneakers' }]);
  const f = facts(s.sent[0]!);
  // the first 20 are cut to 60 and the blanks dropped (cut first, then dropped: 19 left), after textile
  same(Object.keys(f.ours), ['brand', 'productType', 'product', 'colour', 'size', 'shape', 'material', 'design', 'pack', 'print', 'textile', 'features']);
  same(f.ours.brand, 'Ridhi');
  same(f.ours.features, ['non-slip sole', 'x'.repeat(60)].concat(Array.from({ length: 17 }, (_, i) => 'point ' + i)));
  same(f.competitors, [{ title: 'Their title', highlights: 'h'.repeat(150), bullets: ['their bullet'], description: 'd'.repeat(300), attributes: 'size: 8' }]);
  // points: the first 12 (the blank one among them), then the blank dropped → 11; never / notOurs: blanks dropped
  same(f.mix, { of: 3, points: Array.from({ length: 11 }, (_, i) => ({ p: 'mix ' + i, n: 3 - (i % 3) })), never: ['Bedsure'], notOurs: ['padded collar', 'lace-up closure'] });
  same(Object.keys(f).slice(-2), ['heads', 'mix']);
  assert.equal(JSON.stringify(f), JSON.stringify(gsFacts('new_listing', 'SP', d)), 'the same facts as ListingAI.gs sends (key order too)');
  await s.app.close();
});

test('ai:ask new_listing (CPC): a page with no mix and no features still sends "mix": null and "features": []; the old checks before any call', async t => {
  fixClock(); t.after(() => mock.timers.reset());
  const s = await aiServer(r => claudeOk({ titles: ['CPC Tablecloth'], bullets: [['A']], highlights: [], descriptions: [], kw: '', why: '' }, { model: String(r.body.model) }));
  const a = await s.get('task=new_listing&brand=CPC&' + dq({ ours: { productType: 'TABLECLOTH', colour: 'Blue', size: '60x90' }, competitors: [{ t: 'T', b: [] }] }));
  same([a.ok, a.result.titles], [true, ['CPC Tablecloth']]);
  const f = facts(s.sent[0]!);
  same([f.ours.brand, f.ours.textile, f.ours.features, f.mix], ['CPC', true, [], null]);
  same(f.competitors, [{ title: 'T', highlights: '', bullets: [], description: '', attributes: '' }]);
  same(await s.get('task=new_listing&brand=CPC&' + dq({ ours: { productType: 'TABLECLOTH', features: ['x'] } })), { ok: false, reason: 'Type the product type, colour and size first', monthUsd: a.monthUsd, limitUsd: 50 });
  assert.equal(s.sent.length, 1);
  await s.app.close();
});

test('ai:ask mix_rewrite (Ridhi): the fast model; items cut as before (drop: 6, each 40); only ids it was sent come back, each text cut to 450', async t => {
  fixClock(); t.after(() => mock.timers.reset());
  const s = await aiServer(r => claudeOk({ items: [{ id: '0', text: '  Fresh   words here. ' }, { id: '9', text: 'Invented id' }, { id: 2, text: 'y'.repeat(500) }, { id: '3', text: '' }], why: 'ok' }, { model: String(r.body.model) }));
  const d = {
    items: [
      { id: 0, text: 'Our sentence close to theirs.', theirs: 'Their sentence.', field: 'bullet', drop: ['x'.repeat(50), 'a', 'b', '', 'c', 'd', 'e'] },
      { id: '1', text: '' },                                   // no text: not sent
      { id: '2', text: 'Second sentence.', field: 'desc' },
      { id: '3', text: 'Third sentence.', field: 'hl' },
    ],
    ours: { product: 'Running Shoes', colour: 'Black', size: '8', material: 'Mesh', features: ['non-slip sole', ''], extra: 'never sent' },
    avoid: ['Bedsure', ''],
  };
  const a = await s.get('task=mix_rewrite&brand=SP&' + dq(d));
  same([a.ok, a.task, a.model, a.why, a.result], [true, 'mix_rewrite', 'claude-haiku-5-5', 'ok', { items: [{ id: '0', text: 'Fresh words here.' }, { id: '2', text: 'y'.repeat(450) }] }]);
  same(facts(s.sent[0]!), { brand: 'Ridhi', items: [
    { id: '0', text: 'Our sentence close to theirs.', theirs: 'Their sentence.', field: 'bullet', drop: ['x'.repeat(40), 'a', 'b', 'c', 'd'] },
    { id: '2', text: 'Second sentence.', theirs: '', field: 'desc', drop: [] },
    { id: '3', text: 'Third sentence.', theirs: '', field: 'hl', drop: [] },
  ], ours: { product: 'Running Shoes', colour: 'Black', size: '8', material: 'Mesh', features: ['non-slip sole'] }, avoid: ['Bedsure'] });
  assert.equal(JSON.stringify(facts(s.sent[0]!)), JSON.stringify(gsFacts('mix_rewrite', 'SP', d)), 'the same facts as ListingAI.gs sends (key order too)');
  same(s.aiCalls!.rows.map(r => [r.route, r.model, r.who]), [['ask mix_rewrite', 'claude-haiku-5-5', 'page (SP )']]);
  await s.app.close();
});

test('ai:ask mix_rewrite (CPC): empty or missing facts → "No sentence to rewrite" (no call); unreadable → refused; only invented ids → "The AI rewrote no sentence" (still paid)', async t => {
  fixClock(); t.after(() => mock.timers.reset());
  const s = await aiServer(() => claudeOk({ items: [{ id: 'nope', text: 'x' }], why: '' }, { model: 'claude-haiku-5-5' }));
  same(await s.get('task=mix_rewrite&brand=CPC&' + dq({ items: [] })), { ok: false, reason: 'No sentence to rewrite', monthUsd: 0, limitUsd: 50 });
  same(await s.get('task=mix_rewrite&brand=CPC'), { ok: false, reason: 'No sentence to rewrite', monthUsd: 0, limitUsd: 50 });
  same(await s.get('task=mix_rewrite&brand=CPC&d=not-json'), { ok: false, reason: 'The page sent facts that could not be read', monthUsd: 0, limitUsd: 50 });
  assert.equal(s.sent.length, 0);
  const bad = await s.get('task=mix_rewrite&brand=CPC&' + dq({ items: [{ id: '0', text: 'Our sentence.' }] }));
  same([bad.ok, bad.reason, bad.model], [false, 'The AI rewrote no sentence', 'claude-haiku-5-5']);
  assert.ok(bad.costUsd > 0, 'what Claude used is paid');
  same(facts(s.sent[0]!).brand, 'CPC');
  same(s.aiCalls!.rows.map(r => [r.route, r.brand, r.ok]), [['ask mix_rewrite', 'CPC', true]]);
  await s.app.close();
});
