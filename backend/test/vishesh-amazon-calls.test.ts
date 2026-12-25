/* EVERY AMAZON CALL IS WRITTEN DOWN (core/amazon/calls.ts, core/db/amazon-calls.ts, migration 0022): what a row says, that
 * noting never changes, slows or stops a call, and what happens while the table is missing or the database is away.
 * Stand-ins only: a fake Amazon, the stand-in Supabase, the test's own clock. */
import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadConfig } from '../src/core/config/env.ts';
import { createDb } from '../src/core/db/supabase.ts';
import { AdsApi } from '../src/core/ads/login.ts';
import { AmazonWritesOffError } from '../src/core/amazon/writes.ts';
import { LWA_URL } from '../src/core/amazon/types.ts';
import { AmazonCalls, askedBy, isSlowDown, operationOf, reportTypeOf, SAVE_AFTER_MS, SAVE_AT_ONCE, TRY_AGAIN_MISSING_MS, TRY_AGAIN_MS, WAITING_MAX } from '../src/core/amazon/calls.ts';
import { AmazonCallsError, MemoryAmazonCallsStore, SupabaseAmazonCallsStore, type AmazonCallRow, type AmazonCallsStore } from '../src/core/db/amazon-calls.ts';
import { HttpResponse } from '../src/core/gas/url-fetch.ts';
import { createServices } from '../src/core/services.ts';
import { JobRunner, MemoryJobRunLog } from '../src/core/jobs/runner.ts';
import { buildServer } from '../src/server.ts';
import { supabaseStandIn } from './supabase-standin.ts';

const CREDS = { SP_ADS_CLIENT_ID: 'ads-id', SP_ADS_CLIENT_SECRET: 'ads-sec', SP_ADS_REFRESH_TOKEN: 'ads-ref', SP_ADS_PROFILE_ID: '7777',
  CPC_ADS_CLIENT_ID: 'cpc-id', CPC_ADS_CLIENT_SECRET: 'cpc-sec', CPC_ADS_REFRESH_TOKEN: 'cpc-ref', CPC_ADS_PROFILE_ID: '8888' };
const cfg = (extra: Record<string, string> = {}) => loadConfig({ LOG_LEVEL: 'silent', ...CREDS, ...extra });

type Answer = { status: number; body: string; headers?: Record<string, string> } | 'no answer';
function fakeAmazon(answers: Answer[] = []) {
  const sent: string[] = [];
  const f = async (url: string, init: RequestInit) => {
    if (url === LWA_URL) return new Response('{"access_token":"tok-1"}', { status: 200 });
    sent.push(init.method + ' ' + url);
    const a = answers.shift() ?? { status: 200, body: '{"ok":1}' };
    if (a === 'no answer') throw new TypeError('fetch failed');
    return new Response(a.body, { status: a.status, headers: a.headers ?? {} });
  };
  return { f, sent };
}
function keepLog() {
  const lines: { level: string; msg: string; o: Record<string, unknown> }[] = [];
  const at = (level: string) => (o: object, msg: string) => { lines.push({ level, msg, o: o as Record<string, unknown> }); };
  return { lines, info: at('info'), warn: at('warn') };
}
const answer = (status: number, headers: Record<string, string> = {}) => new HttpResponse(status, Buffer.from('{}'), headers);
/** The test's own clock: nothing really waits. */
const START = Date.parse('2026-12-24T10:00:00Z');
const clock = (t: TestContext) => t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: START });
const settle = async () => { for (let i = 0; i < 20; i++) await new Promise(r => setImmediate(r)); };

test('adsCall_: the answer and the errors are AdsApi.gs\'s, word for word; one row a call says what happened', async () => {
  const store = new MemoryAmazonCallsStore(), calls = new AmazonCalls({ store });
  const a = fakeAmazon([
    { status: 200, body: '{"reportId":"R1"}' }, { status: 429, body: '{"message":"Too Many Requests"}', headers: { 'retry-after': '30' } },
    { status: 425, body: 'The Request is a duplicate of : 11111111-2222' }, { status: 503, body: 'down' }, 'no answer', { status: 200, body: '{"campaigns":[]}' },
  ]);
  const ads = new AdsApi({ config: cfg(), fetch: a.f, calls });
  const body = { name: 'st-SP-2026-12-01', configuration: { reportTypeId: 'spSearchTerm', columns: ['searchTerm'] } };
  assert.deepEqual(await ads.adsCall_('SP', '/reporting/reports', 'post', body, '7777'), { reportId: 'R1' });
  await assert.rejects(ads.adsCall_('SP', '/reporting/reports', 'post', body, '7777'), { message: 'Ads API 429 on /reporting/reports :: {"message":"Too Many Requests"}' });
  await assert.rejects(ads.adsCall_('CPC', '/reporting/reports', 'post', body, '8888'), { message: 'Ads API 425 on /reporting/reports :: The Request is a duplicate of : 11111111-2222' });
  await assert.rejects(ads.adsCall_('SP', '/reporting/reports/0a1b2c3d-secret-id', 'get', null, '7777'), { message: 'Ads API 503 on /reporting/reports/0a1b2c3d-secret-id :: down' });
  await assert.rejects(ads.adsCall_('SP', '/v2/profiles'), { message: 'Address unavailable: https://advertising-api.amazon.com/v2/profiles' });
  assert.deepEqual(await ads.adsCall_('SP', '/sp/campaigns/list', 'post', { maxResults: 1000, nextToken: 'NEXT' }, '7777', 'application/vnd.spCampaign.v3+json'), { campaigns: [] });
  assert.equal(store.rows.length, 0, 'nothing is saved while the calls are made');
  await calls.close();

  assert.deepEqual(store.rows.map(r => [r.api, r.brand, r.operation, r.report_type, r.status]), [
    ['Ads API', 'SP', 'createAsyncReport', 'spSearchTerm', 200],
    ['Ads API', 'SP', 'createAsyncReport', 'spSearchTerm', 429],
    ['Ads API', 'CPC', 'createAsyncReport', 'spSearchTerm', 425],
    ['Ads API', 'SP', 'getAsyncReport', null, 503],
    ['Ads API', 'SP', 'listProfiles', null, null],
    ['Ads API', 'SP', 'listSponsoredProductsCampaigns', null, 200],
  ]);
  assert.deepEqual(store.rows.map(r => isSlowDown(r.status)), [false, true, false, false, false, false], '"slow down" is 429 and nothing else');
  assert.ok(store.rows.every(r => r.ms >= 0 && Number.isInteger(r.ms) && !Number.isNaN(Date.parse(r.at)) && r.asked_by === null));
  assert.equal(new Set(store.rows.map(r => r.id)).size, 6);
  // no key, token, address, account number, report number or word of what was sent or answered
  const all = JSON.stringify(store.rows);
  for (const no of ['tok-1', 'ads-id', 'ads-sec', 'ads-ref', 'cpc-', 'https', 'amazon.com', '7777', '8888', '0a1b2c3d', 'NEXT', 'searchTerm"', 'st-SP', 'Too Many', 'duplicate']) assert.ok(!all.includes(no), no);
});

test('not sent = not noted: a refused change, a missing login', async () => {
  const store = new MemoryAmazonCallsStore(), calls = new AmazonCalls({ store }), a = fakeAmazon();
  await assert.rejects(new AdsApi({ config: cfg(), fetch: a.f, calls }).adsCall_('SP', '/sp/campaigns', 'put', {}, 1), AmazonWritesOffError);
  await assert.rejects(new AdsApi({ config: loadConfig({ LOG_LEVEL: 'silent' }), fetch: a.f, calls }).adsCall_('SP', '/v2/profiles'), /Missing Script Properties/);
  await calls.close();
  assert.deepEqual([a.sent, store.rows], [[], []]);
});

test('names: Amazon\'s own where writes.ts lists the call, for both APIs; else the path with no id and no query', () => {
  const op = operationOf;
  assert.equal(op('SP-API', 'get', '/fba/inventory/v1/summaries?granularityType=Marketplace&nextToken=abc'), 'getInventorySummaries');
  assert.equal(op('SP-API', 'post', '/reports/2021-06-30/reports'), 'createReport');
  assert.equal(op('SP-API', 'GET', '/fba/inbound/v0/shipments/FBA15ABC/items'), 'getShipmentItemsByShipmentId');
  assert.equal(op('SP-API', 'patch', '/listings/2021-08-01/items/A2SELLER/NAP-RED%2F12?marketplaceIds=ATVPDKIKX0DER'), 'PATCH /listings/2021-08-01/items/{id}/{id}');
  assert.equal(op('Ads API', 'put', '/sp/campaigns'), 'PUT /sp/campaigns');
  assert.equal(op('Ads API', 'get', '/v2/sp/campaigns/123456789?x=1#y'), 'GET /v2/sp/campaigns/{id}');
  assert.deepEqual([reportTypeOf({ reportType: 'GET_LEDGER_DETAIL_VIEW_DATA' }), reportTypeOf({ configuration: { reportTypeId: 'sbCampaigns' } }),
    reportTypeOf({ reportType: 'a b' }), reportTypeOf({ reportType: 5 }), reportTypeOf(null), reportTypeOf('x')],
  ['GET_LEDGER_DETAIL_VIEW_DATA', 'sbCampaigns', null, null, null, null]);
  assert.deepEqual([429, 425, 400, 500, 503, 200, null, undefined].map(isSlowDown), [true, false, false, false, false, false, false, false]);
});

test('an SP-API call goes into the same rows, with the limit Amazon names in its answer', async () => {
  const store = new MemoryAmazonCallsStore(), calls = new AmazonCalls({ store });
  const r = answer(200, { 'X-Amzn-Ratelimit-Limit': '0.0167' });
  assert.equal(await calls.watch({ api: 'SP-API', brand: 'CPC', method: 'post', path: '/reports/2021-06-30/reports', payload: { reportType: 'GET_SALES_AND_TRAFFIC_REPORT' } }, async () => r), r, 'the very same answer');
  await calls.watch({ api: 'SP-API', brand: 'SP', method: 'get', path: '/sales/v1/orderMetrics' }, async () => answer(429, { 'x-amzn-RateLimit-Limit': 'soon' }));
  await calls.close();
  assert.deepEqual(store.rows.map(x => [x.api, x.brand, x.operation, x.report_type, x.status, x.rate_limit]),
    [['SP-API', 'CPC', 'createReport', 'GET_SALES_AND_TRAFFIC_REPORT', 200, 0.0167], ['SP-API', 'SP', 'getOrderMetrics', null, 429, null]]);
});

test('who asked: the job\'s name, the page\'s route; two at once are not mixed up', async () => {
  const s = createServices(cfg({ DATA_PROVIDER: 'memory', API_KEY: 'k' }), { fetch: fakeAmazon().f });
  const list = (brand: 'SP' | 'CPC') => async () => { await s.ads.adsCall_(brand, '/portfolios/list', 'post', {}, 1); await new Promise(r => setImmediate(r)); await s.ads.adsCall_(brand, '/portfolios/list', 'post', {}, 1); return {}; };
  const runner = new JobRunner({ log: new MemoryJobRunLog() });
  const runs = await Promise.all([runner.runJob('ent', list('SP')), runner.runJob('side_dec', list('CPC'))]);
  assert.deepEqual(runs.map(r => r.status), ['ok', 'ok']);
  const app = await buildServer(s.config, { services: s });
  assert.equal((await app.inject({ method: 'GET', url: '/exec?key=k&ads=profiles' })).json().ok, true);
  await app.close();
  await s.ads.adsCall_('SP', '/v2/profiles');
  await s.amazonCalls.close();
  const got = new Map<string, number>();
  for (const r of rowsOf(s)) { const k = r.brand + ' ' + r.operation + ' ' + r.asked_by; got.set(k, (got.get(k) ?? 0) + 1); }
  assert.deepEqual([...got].sort(), [['CPC listPortfolios job:side_dec', 2], ['CPC listProfiles route:ads:profiles', 1], ['SP listPortfolios job:ent', 2],
    ['SP listProfiles null', 1], ['SP listProfiles route:ads:profiles', 1]]);
});
/** The rows a memory backend kept (createServices with DATA_PROVIDER=memory). */
const rowsOf = (s: { amazonCalls: AmazonCalls }) => ((s.amazonCalls as unknown as { d: { store: MemoryAmazonCallsStore } }).d.store).rows;

test('a database that never answers holds nothing up: the calls answer at once, one save at a time, and closing gives up after 3 seconds', async t => {
  clock(t);
  let saves = 0;
  const hangs: AmazonCallsStore = { add: () => { saves++; return new Promise(() => undefined); }, trim: async () => undefined };
  const calls = new AmazonCalls({ store: hangs }), ads = new AdsApi({ config: cfg(), fetch: fakeAmazon().f, calls });
  for (let i = 0; i < 5; i++) { assert.deepEqual(await ads.adsCall_('SP', '/v2/profiles'), { ok: 1 }); t.mock.timers.tick(SAVE_AFTER_MS); await settle(); }
  assert.equal(saves, 1);
  let closed = false;
  const c = calls.close().then(() => { closed = true; });
  t.mock.timers.tick(2999); await settle();
  assert.equal(closed, false);
  t.mock.timers.tick(1); await c;
  assert.equal(closed, true);
});

test('rows are saved a few seconds after the calls, many at once; the database is asked with no row twice', async t => {
  clock(t);
  const sb = supabaseStandIn(), calls = new AmazonCalls({ store: new SupabaseAmazonCallsStore(sb.db) });
  const ads = new AdsApi({ config: cfg(), fetch: fakeAmazon().f, calls });
  for (let i = 0; i < 7; i++) await ads.adsCall_('SP', '/sp/keywords/list', 'post', {}, 1);
  t.mock.timers.tick(SAVE_AFTER_MS - 1); await settle();
  assert.equal(sb.requests.length, 0);
  t.mock.timers.tick(1); await settle();
  assert.deepEqual(sb.requests.map(r => r.method), ['POST', 'DELETE'], 'one save for the seven, then the day\'s clearing of old rows');
  assert.equal(sb.tables.amazon_calls!.length, 7);
  assert.deepEqual(Object.keys(sb.tables.amazon_calls![0]!), ['id', 'at', 'api', 'brand', 'operation', 'report_type', 'status', 'ms', 'rate_limit', 'asked_by']);
  // the columns of the migration are the columns written
  const sql = readFileSync(new URL('../../supabase/migrations/0022_amazon_calls.sql', import.meta.url), 'utf8');
  const table = /create table if not exists sellora\.amazon_calls \(([\s\S]*?)\n\);/.exec(sql)![1]!;
  assert.deepEqual([...table.matchAll(/^ {2}(\w+) +(?:uuid|timestamptz|text|integer|numeric)/gm)].map(m => m[1]), Object.keys(sb.tables.amazon_calls![0]!));
});

test('the table is not made yet: calls go on, the log says it once, and the rows go in by themselves once it is there', async t => {
  clock(t);
  const sb = supabaseStandIn();
  let made = false, asked = 0;
  const db = createDb({ SUPABASE_URL: 'https://standin.supabase.co', SUPABASE_SERVICE_KEY: 'standin-key' }, { fetch: (async (u: string, i?: RequestInit) => {
    asked++;
    return made ? sb.fetch(u, i) : new Response(JSON.stringify({ code: 'PGRST205', message: "Could not find the table 'sellora.amazon_calls' in the schema cache" }), { status: 404, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch })!;
  const log = keepLog(), calls = new AmazonCalls({ store: new SupabaseAmazonCallsStore(db), log });
  const ads = new AdsApi({ config: cfg(), fetch: fakeAmazon().f, calls });
  for (let i = 0; i < 10; i++) { assert.deepEqual(await ads.adsCall_('SP', '/v2/profiles'), { ok: 1 }); t.mock.timers.tick(SAVE_AFTER_MS); await settle(); }
  assert.equal(asked, 1, 'asked once; not again for every call');
  assert.deepEqual(log.lines.map(l => [l.level, l.msg]), [['warn', 'amazon_calls: the table is not made yet (supabase/migrations/0022_amazon_calls.sql): Amazon calls go on, unrecorded']]);
  t.mock.timers.tick(TRY_AGAIN_MISSING_MS); await settle();
  assert.deepEqual([asked, log.lines.length], [2, 1], 'ten minutes later: asked again, nothing more in the log');
  made = true;
  t.mock.timers.tick(TRY_AGAIN_MISSING_MS); await settle();
  assert.equal(sb.tables.amazon_calls!.length, 10, 'the calls made meanwhile are there');
  assert.deepEqual([log.lines.length, log.lines[1]!.msg, log.lines[1]!.o], [2, 'amazon_calls: calls are recorded again', { lost: 0 }]);
});

test('the database is away: tried again every minute, the newest rows are kept, and a row saved twice is one row', async t => {
  clock(t);
  const kept = new MemoryAmazonCallsStore(), log = keepLog();
  let away = true;
  // the first save goes in, but its answer is lost on the way back
  const store: AmazonCallsStore = { async add(rows) { if (!kept.rows.length) await kept.add(rows); if (away) throw new AmazonCallsError('write', { code: '', message: 'TypeError: fetch failed' }); await kept.add(rows); }, trim: d => kept.trim(d) };
  const calls = new AmazonCalls({ store, log });
  const one = (i: number) => calls.watch({ api: 'Ads API', brand: 'SP', method: 'get', path: '/v2/profiles' }, async () => answer(200 + i % 7));
  await one(0); t.mock.timers.tick(SAVE_AFTER_MS); await settle();
  t.mock.timers.tick(TRY_AGAIN_MS); await settle();
  assert.equal(log.lines.length, 1);
  for (let i = 1; i < WAITING_MAX + 5; i++) await one(i);
  away = false;
  t.mock.timers.tick(TRY_AGAIN_MS); await settle();
  assert.equal(kept.rows.length, WAITING_MAX + 1, 'the very first one was in already; of the others the newest are kept');
  assert.equal(new Set(kept.rows.map(r => r.id)).size, WAITING_MAX + 1);
  assert.equal(log.lines.length, 2);
  assert.deepEqual(log.lines[1]!.o, { lost: 5 });
  assert.ok(WAITING_MAX > SAVE_AT_ONCE);
});

test('rows the database will never take are left out, and the next ones still go in', async t => {
  clock(t);
  const kept: AmazonCallRow[] = [], log = keepLog();
  let first = true;
  const calls = new AmazonCalls({ log, store: { async add(rows) { if (first) { first = false; throw new AmazonCallsError('write', { code: '23514', message: 'violates check constraint' }); } kept.push(...rows); }, trim: async () => undefined } });
  const one = () => calls.watch({ api: 'Ads API', brand: 'SP', method: 'get', path: '/v2/profiles' }, async () => answer(200));
  await one(); t.mock.timers.tick(SAVE_AFTER_MS); await settle();
  await one(); t.mock.timers.tick(SAVE_AFTER_MS); await settle();
  assert.deepEqual([kept.length, log.lines.length, log.lines[0]!.o.rows], [1, 1, 1]);
});

test('kept 30 days: older rows are deleted after a save, once a day; a failed clearing is only a line in the log', async t => {
  clock(t);
  const store = new MemoryAmazonCallsStore(), log = keepLog(), trims: string[] = [];
  let fail = false;
  const calls = new AmazonCalls({ log, store: { add: r => store.add(r), trim: async d => { trims.push(d.toISOString()); if (fail) throw new Error('timeout'); await store.trim(d); } } });
  const row = (days: number): AmazonCallRow => ({ id: 'old-' + days, at: new Date(Date.now() - days * 86_400_000).toISOString(), api: 'Ads API', brand: 'SP', operation: 'listProfiles', report_type: null, status: 200, ms: 1, rate_limit: null, asked_by: null });
  await store.add([row(31), row(30.1), row(29.9), row(1)]);
  const one = async () => { await calls.watch({ api: 'Ads API', brand: 'SP', method: 'get', path: '/v2/profiles' }, async () => answer(200)); t.mock.timers.tick(SAVE_AFTER_MS); await settle(); };
  await one(); await one();
  assert.deepEqual(store.rows.slice(0, 2).map(r => r.id), ['old-29.9', 'old-1']);
  assert.equal(trims.length, 1);
  assert.equal(trims[0], new Date(START + SAVE_AFTER_MS - 30 * 86_400_000).toISOString());
  t.mock.timers.tick(86_400_000); fail = true;
  await one(); await one();
  assert.deepEqual([trims.length, store.rows.length, log.lines.length], [2, 6, 1]);
});

test('without a database nothing is kept and the calls work', async () => {
  const s = createServices(cfg(), { fetch: fakeAmazon().f });
  assert.deepEqual(await askedBy('job:x', () => s.ads.adsCall_('SP', '/v2/profiles')), { ok: 1 });
  await s.amazonCalls.close();
});
