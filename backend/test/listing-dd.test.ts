/* Create Listing · DataDive (NEW, 10 Dec 2026) — create-dd-score.ts (the keyword maths) and create-dd.ts (the four routes)
 * through the real door, with a STAND-IN DataDive and a STAND-IN Claude (a fake fetch: no real DataDive, Claude or Amazon,
 * no money). Amazon is not set up here (no SP settings), so the competitors' text falls back to DataDive's titles. */
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from '../src/core/config/env.ts';
import { createServices } from '../src/core/services.ts';
import { buildServer } from '../src/server.ts';
import { MemoryCacheDocStore } from '../src/core/gas/cache-doc.ts';
import { MemoryAiCallStore } from '../src/core/db/ai-calls.ts';
import { AI_URL } from '../src/modules/listing/ai.ts';
import { DD_PROMPT, ddKw_ } from '../src/modules/listing/create-dd.ts';
import { ddChecks_, ddFlat_, ddMatch_, ddPlan_, ddPrep_, ddScore_, ddSing_, ddTokens_, type DdOurs } from '../src/modules/listing/create-dd-score.ts';

const NOW = Date.parse('2026-12-10T05:00:00Z');
const AI_KEY = 'sk-test-NEVER-SHOWN-dd';
const DD_KEY = 'dd-test-NEVER-SHOWN-key';
const NICHE = 'Qwzs3IAmGs';

const OURS: DdOurs = { brand: 'Ridhi', productType: 'CHAIR_PAD', product: 'Chair Cushion', colour: 'Red', size: '16x15', shape: '', material: 'Cotton',
  design: 'Floral', pack: 'Set of 4', print: 'Hand Block Print', textile: true, features: ['with ties'] };
const KW = (kw: string, sv: number, rel: number, origin = 'mkl') => ({ keyword: kw, searchVolume: sv, relevancy: rel, asinRanks: { B0C3QLP3YH: 4 }, suggestedBid: null, origin });
const KEYWORDS = [
  KW('chair cushions for dining chairs', 139909, 0.67), KW('chair cushions', 72343, 0.6), KW('chair pads', 49855, 0.6), KW('kitchen chair cushions', 47752, 0.6),
  KW('seat cushions for kitchen chairs', 31705, 0.55), KW('dining room chair cushions', 24660, 0.5), KW('seat cushions', 22745, 0.5),
  KW('dining chair cushions set of 6', 17161, 0.33), KW('cojines para sillas de comedor', 15661, 0.4), KW('green chair cushions for dining chairs', 1009, 0.43),
  KW('chair cushions for dining chairs memory foam', 3014, 0.47), KW('chair cushions for dining chairs with ties', 899, 0.67), KW('buyue chair cushions', 800, 0.4),
  KW('floral chair cushions', 2000, 0.5), KW('chair cushions big outlier', 90000, 0.1, 'outlier'),
];
const COMPETITORS = [
  { asin: 'B0C3QLP3YH', brand: 'BUYUE', title: 'BUYUE Dining Chair Cushions 2.5" Thick, U-Shape Non-Slip Kitchen Seat Pad', price: 16.74, sales: 9237, kwRankedOnP1: 260, svRankedOnP1: 820197 },
  { asin: 'B0DJCT6H9D', brand: 'IASEAHK', title: 'IASEAHK Chair Cushions for Dining Chairs Set of 4, Non Slip Kitchen Chair Pads', price: 49.99, sales: 5503, kwRankedOnP1: 313, svRankedOnP1: 937882 },
];

/* ============================== the maths ============================== */

test('words: sizes joined, plurals made singular', () => {
  assert.deepEqual(ddTokens_('Ridhi 16 x 15" Chair-Cushions, Set of 4'), ['ridhi', '16x15', 'inch', 'chair', 'cushions', 'set', 'of', '4']);
  assert.deepEqual(['cushions', 'dishes', 'boxes', 'glasses', 'pillows', 'ties', 'covers', 'bus', 'pads'].map(ddSing_), ['cushion', 'dish', 'box', 'glass', 'pillow', 'tie', 'cover', 'bus', 'pad']);
});

test('match types: exact 1 · plural 0.7 · phrase 0.5 · broad 0.3; no exact or phrase across two bullets', () => {
  const f = ddPrep_('Soft chair cushions for dining chairs, washable');
  assert.equal(ddMatch_('chair cushions for dining chairs', f), 'exact');
  assert.equal(ddMatch_('chair cushion for dining chair', f), 'plural');
  assert.equal(ddMatch_('chair cushions dining chairs', ddPrep_('chair cushions for our dining chairs')), 'phrase');
  assert.equal(ddMatch_('dining chair cushions', f), 'broad');
  assert.equal(ddMatch_('kitchen cushions', f), '');
  const two = ddPrep_(['Great chair', 'cushions for dining']);
  assert.equal(ddMatch_('chair cushions', two), 'broad', 'the bullet boundary stops the exact match');
});

test('ddScore_: SV × credit × field weight, ONCE in the most important field (title before bullets); backend = indexed only', () => {
  const kws = [{ kw: 'chair cushions', sv: 1000, rel: 1, origin: 'mkl' }, { kw: 'seat pads', sv: 500, rel: 1, origin: 'mkl' }, { kw: 'bar stool', sv: 100, rel: 1, origin: 'mkl' }];
  const s = ddScore_({ title: 'Chair Cushions', bullets: ['chair cushions and seat pads'], kw: 'bar stool' }, kws);
  assert.equal(s.title, 3000);
  assert.equal(s.bullets, 1000, 'seat pads in the bullets; chair cushions is not counted again');
  assert.equal(s.total, 4000);
  assert.equal(s.rows.find(r => r.kw === 'bar stool')!.field, 'backend');
  assert.equal(s.exacts, 2);
  assert.equal(s.svPct, 93.8);
  const empty = ddScore_({}, kws);
  assert.equal(empty.total, 0);
  assert.equal(ddScore_({ title: 'x' }, []).svPct, 0, 'no keywords: no division by zero');
});

test('ddPlan_: drops other brands, colours, sizes / packs; holds back claims we did not type; foreign words to the backend only', () => {
  const kws = KEYWORDS.filter(k => k.origin === 'mkl').map(k => ({ kw: k.keyword, sv: k.searchVolume, rel: k.relevancy, origin: k.origin }));
  const plan = ddPlan_(kws, { brands: ['BUYUE', 'IASEAHK'], ours: OURS, avoid: [], max: 120, hlMax: 125, kwMax: 249 });
  const why = Object.fromEntries(plan.dropped.map(x => [x.kw, x.why]));
  assert.equal(why['buyue chair cushions'], 'another brand (BUYUE)');
  assert.equal(why['green chair cushions for dining chairs'], 'colour "green" is not ours');
  assert.equal(why['dining chair cushions set of 6'], 'number 6 is not our size or pack');
  assert.deepEqual(plan.check.map(x => x.kw), ['chair cushions for dining chairs memory foam'], 'memory foam was not typed; "with ties" was');
  assert.equal(plan.title[0]!.kw, 'chair cushions for dining chairs', 'the biggest keyword goes to the title');
  assert.ok(plan.title.length <= 4);
  assert.ok(plan.bullets.some(x => x.kw === 'chair cushions for dining chairs with ties'));
  const titleWords = new Set(plan.title.flatMap(x => ddTokens_(x.kw).map(ddSing_)));
  assert.ok(plan.highlights.length >= 2 && plan.highlights.every(h => ddTokens_(h.kw).every(w => !titleWords.has(ddSing_(w)))), 'highlights never use a title word');
  assert.match(plan.backend, /cojines/);
  assert.ok(!/\bchair\b|\bcushion/.test(plan.backend), 'no title word in the backend');
  assert.ok(Buffer.byteLength(plan.backend) <= 249);
  const none = ddPlan_([], { brands: [], ours: OURS, avoid: [], max: 75, hlMax: 125, kwMax: 249 });
  assert.deepEqual([none.title, none.bullets, none.backend], [[], [], '']);
  const avoid = ddPlan_(kws, { brands: [], ours: OURS, avoid: ['seat'], max: 120, hlMax: 125, kwMax: 249 });
  assert.ok(avoid.dropped.some(x => x.kw === 'seat cushions' && x.why === 'never use "seat"'));
});

test('ddChecks_: title length, symbols, a word 3 times, number words, restricted words, another brand, emoji, limits', () => {
  const ok = ddChecks_({ title: 'Ridhi Red Chair Cushions for Dining Chairs Set of 4', highlights: 'Farmhouse Seat Pads', bullets: ['a', 'b', 'c', 'd', 'e'], description: 'x', kw: 'seat' },
    { max: 75, hlMax: 125, kwMax: 249 }, ['BUYUE']);
  assert.deepEqual(ok, []);
  const bad = ddChecks_({ title: 'Best Chair Chair Chair Cushion! two pack BUYUE ' + 'x'.repeat(60), highlights: 'h'.repeat(130), bullets: ['🎉 nice'],
    description: 'd'.repeat(2001), kw: 'k'.repeat(250) }, { max: 75, hlMax: 125, kwMax: 249 }, ['BUYUE']);
  const texts = bad.map(c => c.field + ':' + c.level + ':' + c.text);
  for (const want of [/title:error:Title is \d+ characters/, /title:error:Title has special symbols: !/, /"chair" is in the title 3 times/, /title:warn:Write "two" as a number/,
    /title:error:Restricted words: best/, /title:error:Names another brand: BUYUE/, /highlights:error:Item highlights are 130/, /bullets:warn:Fewer than 5/,
    /bullets:error:Has an emoji/, /description:error:Description is 2001/, /kw:error:Search terms are 250 bytes/]) {
    assert.ok(texts.some(t => want.test(t)), 'missing check ' + want + ' in ' + JSON.stringify(texts));
  }
});

test('ddFlat_ and ddKw_: flat-file columns and a tab-delimited row; search terms without title words, brands or numbers', () => {
  const f = { title: 'T\tone', highlights: 'H', bullets: ['b1', '', 'b2'], description: 'line 1\nline 2', kw: 'k' };
  const flat = ddFlat_(f, { brand: 'Ridhi', productType: 'CHAIR_PAD' });
  assert.deepEqual(flat.columns, ['feed_product_type', 'brand_name', 'item_name', 'title_differentiation', 'bullet_point1', 'bullet_point2', 'product_description', 'generic_keywords']);
  assert.equal(flat.tsv, flat.columns.join('\t') + '\nchair_pad\tRidhi\tT one\tH\tb1\tb2\tline 1 line 2\tk\n');
  assert.deepEqual(flat.attributes.bullet_point, ['b1', 'b2']);
  assert.equal(ddKw_('Chair seat pads BUYUE 4 pad', 'bar stool seat', 'Ridhi Chair Cushions', ['BUYUE'], 249), 'seat pads bar stool');
  assert.equal(ddKw_('aaaa bbbb cccc', '', '', [], 9), 'aaaa bbbb');
});

/* ============================== the routes (stand-in DataDive + Claude) ============================== */

interface Seen { url: string; body?: Record<string, unknown>; headers: Record<string, string> }
type DdAnswer = { status?: number; json?: unknown };
type DdStand = (path: string) => DdAnswer | undefined;

const ddDefault: DdStand = path => {
  if (path.startsWith('/v1/niches?')) return { json: { data: [{ nicheId: NICHE, nicheLabel: 'floral chair cushions', heroKeyword: 'floral chair cushions', marketplace: 'US', latestResearchDate: '2026-12-07T06:08:00Z' }], hasNext: false } };
  if (path === '/v1/niches/' + NICHE + '/keywords') return { json: { data: { keywords: KEYWORDS, latestResearchDate: '2026-12-07T06:08:00Z' } } };
  if (path === '/v1/niches/' + NICHE + '/roots') return { json: { data: { keywords: [], consolidatedKeywords: [], roots: [], normalizedRoots: [{ root: 'chair cushion', frequency: 162, broadSearchVolume: 567436, broadSearchVolumeRatio: 1 }, { root: 'dining chair', frequency: 78, broadSearchVolume: 349750, broadSearchVolumeRatio: 0.6 }] } } };
  if (path === '/v1/niches/' + NICHE + '/competitors') return { json: { data: { marketplace: 'US', competitors: COMPETITORS } } };
  if (path === '/v1/niches/' + NICHE + '/ranking-juices') return { json: { data: { currentListing: { rankingJuice: 0 }, optimizedListing: { rankingJuice: 1500000 }, competitors: [{ asin: 'B0DJCT6H9D', listing: { rankingJuice: 1424343 } }] } } };
  return { status: 404, json: { message: 'not found' } };
};

const CLAUDE_JSON = {
  titles: ['Ridhi Red Floral Hand Block Print Chair Cushion Set of 4 16x15 Inch', 'Ridhi Red Chair Cushions for Dining Chairs Set of 4, Chair Pads 16x15 Inch', 'Ridhi Best Red Chair Cushions for Dining Chairs Set of 4'],
  bullets: [['A cushion for any chair.', 'Seat cushions for kitchen chairs that soften every meal.'], ['Dining room chair cushions with ties that stay put.', 'Ties keep it in place.'],
    ['Soft cotton.', 'Soft cotton.'], ['Gift it.', 'Gift it.'], ['Easy to love.', 'Easy to love.']],
  highlights: ['Decorative Farmhouse Seat Pads for Kitchen and Patio Decor', 'Boho Seat Pads'], descriptions: ['From Ridhi: seat cushions for kitchen chairs, made with care.'],
  kw: 'seat pads chair stool', dropped: ['chair cushions for dining chairs memory foam'], why: 'used the biggest keywords exactly',
};
const claudeOk = (obj: unknown): DdAnswer => ({ json: { id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-sonnet-5-5', stop_reason: 'end_turn',
  usage: { input_tokens: 4000, output_tokens: 1500, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }, content: [{ type: 'text', text: JSON.stringify(obj) }] } });

async function ddServer(o: { dd?: DdStand; claude?: (s: Seen) => DdAnswer | undefined; env?: Record<string, string> } = {}) {
  const seen: Seen[] = [];
  const fetch = async (url: string, init: RequestInit) => {
    const headers = (init.headers || {}) as Record<string, string>;
    if (url === AI_URL) {
      const s = { url, headers, body: JSON.parse(String(init.body)) };
      seen.push(s);
      const r = (o.claude || (() => claudeOk(CLAUDE_JSON)))(s);
      if (!r) throw new Error('the stand-in Claude has no answer');
      return new Response(JSON.stringify(r.json ?? {}), { status: r.status ?? 200 });
    }
    if (url.startsWith('https://api.datadive.tools/')) {
      const path = url.slice('https://api.datadive.tools'.length);
      seen.push({ url: path, headers });
      assert.equal(headers['x-api-key'], DD_KEY, 'the DataDive key goes only in its header');
      const r = (o.dd || ddDefault)(path);
      if (!r) throw new Error('DataDive is down');
      return new Response(JSON.stringify(r.json ?? {}), { status: r.status ?? 200 });
    }
    throw new Error('no network in tests: ' + url);
  };
  const config = loadConfig({ LOG_LEVEL: 'silent', API_KEY: 'k', WRITE_KEY: 'w', CLAUDE_API_KEY: AI_KEY, DD_API_KEY: DD_KEY, ...(o.env ?? {}) });
  const aiCalls = new MemoryAiCallStore();
  const services = createServices(config, { fetch, overrides: { cacheDocs: new MemoryCacheDocStore(), aiCalls } });
  const app = await buildServer(config, { writerOf: async () => ({ email: 'yuvraj@example.com' }), services });
  const noKey = (payload: string) => { assert.ok(!payload.includes(AI_KEY) && !payload.includes(DD_KEY), 'no key in an answer'); };
  const get = async (q: string) => { const r = await app.inject({ method: 'GET', url: '/exec?key=k&' + q }); assert.equal(r.statusCode, 200, r.payload); noKey(r.payload); return r.json(); };
  const post = async (route: string, body: Record<string, unknown>) => {
    const r = await app.inject({ method: 'POST', url: '/exec?route=' + route, headers: { 'content-type': 'text/plain' }, payload: JSON.stringify({ key: 'w', ...body }) });
    assert.equal(r.statusCode, 200, r.payload); noKey(r.payload); return r.json();
  };
  return { app, get, post, seen, aiCalls, dd: () => seen.filter(s => !s.url.startsWith('http')), claude: () => seen.filter(s => s.url === AI_URL) };
}
const fixClock = () => mock.timers.enable({ apis: ['Date'], now: NOW });
const BODY = { niche: NICHE, nicheLabel: 'floral chair cushions', ours: OURS, max: 120 };

test('GET lcreate:ddNiches: our niches; a search and an ASIN are passed on; bad ASIN, no key and DataDive errors are said plainly', async () => {
  const s = await ddServer();
  const r = await s.get('route=lcreate:ddNiches&search=chair');
  assert.deepEqual(r, { ok: true, niches: [{ id: NICHE, label: 'floral chair cushions', hero: 'floral chair cushions', marketplace: 'US', researched: '2026-12-07T06:08:00Z' }], page: 1, hasNext: false });
  assert.equal(s.dd()[0]!.url, '/v1/niches?pageSize=50&currentPage=1&searchText=chair');
  await s.get('route=lcreate:ddNiches&asin=b0c3qlp3yh&page=2');
  assert.equal(s.dd()[1]!.url, '/v1/niches?pageSize=50&currentPage=2&searchAsin=B0C3QLP3YH');
  assert.deepEqual(await s.get('route=lcreate:ddNiches&asin=nope'), { ok: false, error: 'That is not an ASIN: "NOPE"' });
  await s.app.close();
  const nokey = await ddServer({ env: { DD_API_KEY: '' } });
  assert.deepEqual(await nokey.get('route=lcreate:ddNiches'), { ok: false, error: 'DD_API_KEY is not set on the backend (Script Properties).' });
  await nokey.app.close();
  const down = await ddServer({ dd: () => ({ status: 401, json: { message: 'bad key' } }) });
  assert.deepEqual(await down.get('route=lcreate:ddNiches'), { ok: false, error: 'DataDive 401: {"message":"bad key"}' });
  await down.app.close();
});

test('POST lcreate:ddPlan: the niche read once (4 DataDive reads, then the 6-hour cache), the plan, both brands; no Claude call', async () => {
  const s = await ddServer({ claude: () => { throw new Error('the plan never asks Claude'); } });
  const r = await s.post('lcreate:ddPlan', { ...BODY, brand: 'SP' });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(r.niche, { id: NICHE, label: 'floral chair cushions', marketplace: 'US', researched: '2026-12-07T06:08:00Z', keywords: 14, outliers: 1, competitors: 2, roots: 2 });
  assert.equal(r.plan.title[0].kw, 'chair cushions for dining chairs');
  assert.deepEqual(r.ddJuice, { optimized: 1500000, best: 1424343 });
  assert.deepEqual(r.warnings, []);
  assert.equal(s.dd().length, 4);
  const cpc = await s.post('lcreate:ddPlan', { ...BODY, brand: 'CPC', ours: { ...OURS, brand: '' } });
  assert.equal(cpc.ok, true);
  assert.equal(s.dd().length, 4, 'the second ask is served from the cache');
  assert.equal(s.claude().length, 0);
  await s.app.close();
});

test('POST lcreate:ddPlan: missing / bad niche, an empty niche, a failed keyword read, a failed side read (warning only)', async () => {
  const s = await ddServer();
  assert.deepEqual(await s.post('lcreate:ddPlan', { ours: OURS }), { ok: false, error: 'Choose a DataDive niche first.' });
  assert.deepEqual(await s.post('lcreate:ddPlan', { niche: 'a/../b', ours: OURS }), { ok: false, error: 'That is not a DataDive niche id: "a/../b"' });
  assert.equal((await s.post('lcreate:ddPlan', { ...BODY, key: 'wrong' })).error, 'Unauthorized.');
  await s.app.close();
  const empty = await ddServer({ dd: p => (p.endsWith('/keywords') ? { json: { data: { keywords: [] } } } : ddDefault(p)) });
  assert.deepEqual(await empty.post('lcreate:ddPlan', BODY), { ok: false, error: 'This niche has no Master Keyword List keywords yet — dive it in DataDive first.' });
  await empty.app.close();
  const bad = await ddServer({ dd: p => (p.endsWith('/keywords') ? { status: 500, json: { message: 'boom' } } : ddDefault(p)) });
  assert.deepEqual(await bad.post('lcreate:ddPlan', BODY), { ok: false, error: 'DataDive 500: {"message":"boom"}' });
  await bad.app.close();
  const side = await ddServer({ dd: p => (p.endsWith('/roots') ? undefined : ddDefault(p)) });
  const r = await side.post('lcreate:ddPlan', BODY);
  assert.equal(r.ok, true);
  assert.match(r.warnings[0], /^Roots: DataDive fetch failed/);
  await side.app.close();
});

test('POST lcreate:ddWrite: Claude writes in the house prompt + the DataDive plan; the best option per field is kept; scored, checked, flat file, logged', async t => {
  fixClock(); t.after(() => mock.timers.reset());
  const s = await ddServer();
  const r = await s.post('lcreate:ddWrite', { ...BODY, brand: 'SP', heads: ['SIZE', 'TIES', 'COTTON', 'GIFT', 'CARE'] });
  assert.equal(r.ok, true, JSON.stringify(r));
  const sent = s.claude()[0]!.body as { system: { text: string }[]; messages: { content: string }[]; model: string };
  assert.ok(sent.system[0]!.text.endsWith(DD_PROMPT), 'our house prompt, then the DataDive rules');
  const facts = JSON.parse(sent.messages[0]!.content.replace(/^TASK: dd_listing\nFACTS: /, ''));
  assert.equal(facts.datadive.title[0].kw, 'chair cushions for dining chairs');
  assert.ok(facts.avoid.includes('BUYUE'), 'competitor brands are words to avoid');
  assert.ok(facts.competitors.every((c: { title: string }) => !/BUYUE|IASEAHK/.test(c.title)), 'their text goes without their brand');
  assert.equal(r.listing.title, 'Ridhi Red Chair Cushions for Dining Chairs Set of 4, Chair Pads 16x15 Inch', 'the title with the most Ranking Juice that passes the checks');
  assert.equal(r.listing.bullets[0], 'Seat cushions for kitchen chairs that soften every meal.');
  assert.equal(r.listing.kw.includes('chair'), false, 'no title word in the search terms');
  assert.ok(r.score.title > 0 && r.score.total >= r.score.title);
  assert.equal(r.leaderboard.of, 3);
  assert.equal(r.flat.columns[2], 'item_name');
  assert.equal(r.flat.row[2], r.listing.title);
  assert.deepEqual(r.dropped, ['chair cushions for dining chairs memory foam']);
  assert.match(r.compText, /titles only/, 'no Amazon settings here: the competitors are scored on their titles');
  assert.equal(r.costUsd, 0.023);
  assert.equal(s.aiCalls.rows.length, 1);
  assert.equal(s.aiCalls.rows[0]!.route, 'lcreate ddWrite');
  assert.equal(s.aiCalls.rows[0]!.user_email, 'yuvraj@example.com');
  const again = await s.post('lcreate:ddWrite', { ...BODY, brand: 'SP', heads: ['SIZE', 'TIES', 'COTTON', 'GIFT', 'CARE'] });
  assert.equal(again.cached, true);
  assert.equal(again.costUsd, 0);
  assert.equal(s.claude().length, 1, 'the same question within 6 hours is not asked again');
  const cpc = await s.post('lcreate:ddWrite', { ...BODY, brand: 'CPC', ours: { ...OURS, brand: 'CPC' } });
  assert.equal(cpc.ok, true);
  assert.equal(s.claude().length, 2);
  await s.app.close();
});

test('POST lcreate:ddWrite refuses before any call: facts missing, no Claude key, the month\'s limit; Claude errors are said plainly', async t => {
  fixClock(); t.after(() => mock.timers.reset());
  const s = await ddServer({ claude: () => { throw new Error('no call'); } });
  assert.deepEqual(await s.post('lcreate:ddWrite', { ...BODY, ours: { ...OURS, colour: '' } }), { ok: false, error: 'Type the product type, colour and size first' });
  assert.deepEqual(await s.post('lcreate:ddWrite', { ...BODY, ours: { ...OURS, textile: false, product: '' } }), { ok: false, error: 'Type the product type and the product name first' });
  assert.deepEqual(await s.post('lcreate:ddWrite', { ours: OURS }), { ok: false, error: 'Choose a DataDive niche first.' });
  assert.equal(s.claude().length, 0);
  await s.app.close();
  const nokey = await ddServer({ env: { CLAUDE_API_KEY: '' } });
  assert.deepEqual(await nokey.post('lcreate:ddWrite', BODY), { ok: false, error: 'AI not set up yet' });
  await nokey.app.close();
  const limit = await ddServer({ env: { AI_MONTH_LIMIT_USD: '0.01' } });
  await limit.aiCalls.add({ at: new Date(NOW - 3600e3).toISOString(), route: 'ask title', model: 'claude-sonnet-5-5', brand: 'SP', user_email: null, who: 'x', in_tokens: 1, out_tokens: 1, cache_tokens: 0, cache_write_tokens: 0, usd: 0.02, ok: true, note: 'ok' });
  assert.deepEqual(await limit.post('lcreate:ddWrite', BODY), { ok: false, error: 'Monthly AI limit reached', monthUsd: 0.02, limitUsd: 0.01 });
  await limit.app.close();
  const busy = await ddServer({ claude: () => ({ status: 429, json: { error: { message: 'busy' } } }) });
  const b = await busy.post('lcreate:ddWrite', BODY);
  assert.equal(b.ok, false);
  assert.equal(b.error, 'The AI is busy — try again in a minute');
  await busy.app.close();
  const empty = await ddServer({ claude: () => claudeOk({ titles: [], bullets: [], highlights: [], descriptions: [], kw: '', dropped: [], why: '' }) });
  assert.equal((await empty.post('lcreate:ddWrite', BODY)).error, 'The AI gave no titles or no bullets');
  await empty.app.close();
});

test('POST lcreate:ddScore: the edited text scored and checked again, no AI; nothing to score is said', async () => {
  const s = await ddServer({ claude: () => { throw new Error('no AI when scoring'); } });
  const r = await s.post('lcreate:ddScore', { ...BODY, title: 'Ridhi Red Chair Cushions for Dining Chairs', bullets: ['Seat cushions for kitchen chairs'], kw: 'stool' });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.ok(r.score.title > 0);
  assert.equal(r.flat.attributes.item_name, 'Ridhi Red Chair Cushions for Dining Chairs');
  assert.ok(r.checks.some((c: { text: string }) => c.text === 'Fewer than 5 bullets.'));
  assert.deepEqual(await s.post('lcreate:ddScore', BODY), { ok: false, error: 'Nothing to score: give at least a title or a bullet.' });
  await s.app.close();
});
