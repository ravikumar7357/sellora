/* EVERY SP-API CALL IS NOTED (core/amazon/client.ts fetchRaw → core/amazon/calls.ts, table sellora.amazon_calls: 0022, and
 * the try number: 0013). Stand-ins only: a fake Amazon, the stand-in Supabase, the test's own clock. The recorder itself is
 * tested in vishesh-amazon-calls.test.ts. */
import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadConfig } from '../src/core/config/env.ts';
import { createDb } from '../src/core/db/supabase.ts';
import { AdsApi } from '../src/core/ads/login.ts';
import { SpApi } from '../src/core/amazon/client.ts';
import { AmazonCalls, SAVE_AFTER_MS, TRY_AGAIN_MISSING_MS } from '../src/core/amazon/calls.ts';
import { SP_LIMITS } from '../src/core/amazon/limits.ts';
import { spOperationOf } from '../src/core/amazon/operations.ts';
import { LWA_URL } from '../src/core/amazon/types.ts';
import { AmazonWritesOffError } from '../src/core/amazon/writes.ts';
import { MemoryAmazonCallsStore, SupabaseAmazonCallsStore, type AmazonCallsStore } from '../src/core/db/amazon-calls.ts';
import { createServices, type Services } from '../src/core/services.ts';
import { buildServer } from '../src/server.ts';
import { supabaseStandIn } from './supabase-standin.ts';

const CREDS = { SP_CLIENT_ID: 'sp-id', SP_CLIENT_SECRET: 'sp-sec', SP_REFRESH_TOKEN: 'sp-ref', CPC_CLIENT_ID: 'cpc-id', CPC_CLIENT_SECRET: 'cpc-sec', CPC_REFRESH_TOKEN: 'cpc-ref',
  SP_ADS_CLIENT_ID: 'ads-id', SP_ADS_CLIENT_SECRET: 'ads-sec', SP_ADS_REFRESH_TOKEN: 'ads-ref' };
const cfg = (extra: Record<string, string> = {}) => loadConfig({ LOG_LEVEL: 'silent', ...CREDS, ...extra });

type Answer = { status: number; body?: string; headers?: Record<string, string> } | 'no answer';
function fakeAmazon(answers: Answer[] = []) {
  const sent: string[] = [];
  const f = async (url: string, init: RequestInit) => {
    if (url === LWA_URL) return new Response('{"access_token":"tok-secret"}', { status: 200 });
    sent.push(init.method + ' ' + url);
    const a = answers.shift() ?? { status: 200 };
    if (a === 'no answer') throw new TypeError('fetch failed');
    return new Response(a.body ?? '{"ok":1}', { status: a.status, headers: a.headers ?? {} });
  };
  return { f, sent };
}
const noWait = async () => undefined;
const clock = (t: TestContext) => t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.parse('2026-12-25T10:00:00Z') });
const settle = async () => { for (let i = 0; i < 20; i++) await new Promise(r => setImmediate(r)); };
const rowsOf = (s: Services) => ((s.amazonCalls as unknown as { d: { store: MemoryAmazonCallsStore } }).d.store).rows;
const CATALOG = '/catalog/2022-04-01/items/B0SECRET01?marketplaceIds=ATVPDKIKX0DER';
const LISTING = '/listings/2021-08-01/items/A2SELLERID/napkin?marketplaceIds=ATVPDKIKX0DER';

test('a call is noted: time, brand, operation, answer code, ms, Amazon\'s limit, first try; the answer is the same as without the record', async () => {
  const store = new MemoryAmazonCallsStore(), calls = new AmazonCalls({ store });
  const answers = (): Answer[] => [{ status: 200, body: '{"asin":"B0"}', headers: { 'x-amzn-RateLimit-Limit': '2.0' } }, { status: 404, body: 'nope' }, 'no answer', { status: 200, body: '{"reportId":"77"}' }];
  const run = async (sp: SpApi) => [
    await sp.sp_('SP', CATALOG),
    await sp.sp_('CPC', '/sales/v1/orderMetrics?interval=x').catch(e => String(e)),
    await sp.sp_('SP', CATALOG).catch(e => String(e)),
    await sp.limgSp_('CPC', '/reports/2021-06-30/reports', 'post', { reportType: 'GET_LEDGER_DETAIL_VIEW_DATA', marketplaceIds: ['M'] }),
  ];
  const before = Date.now(), a = fakeAmazon(answers()), b = fakeAmazon(answers());
  const got = await run(new SpApi({ config: cfg(), fetch: a.f, calls }));
  assert.deepEqual(got, await run(new SpApi({ config: cfg(), fetch: b.f })), 'with and without the record: the same answers and errors');
  assert.deepEqual(a.sent, b.sent);
  assert.match(String(got[1]), /SP-API 404 on \/sales\/v1\/orderMetrics\?interval=x :: nope/);
  assert.equal(store.rows.length, 0, 'nothing is saved while the calls are made');
  await calls.close();
  assert.deepEqual(store.rows.map(r => [r.api, r.brand, r.operation, r.report_type, r.status, r.rate_limit, r.try_no]), [
    ['SP-API', 'SP', 'getCatalogItem', null, 200, 2, 1],
    ['SP-API', 'CPC', 'getOrderMetrics', null, 404, null, 1],
    ['SP-API', 'SP', 'getCatalogItem', null, null, null, 1],
    ['SP-API', 'CPC', 'createReport', 'GET_LEDGER_DETAIL_VIEW_DATA', 200, null, 1],
  ]);
  assert.ok(store.rows.every(r => Number.isInteger(r.ms) && r.ms >= 0 && Date.parse(r.at) >= before));
});

test('who asked: the job\'s name, the page\'s route', async () => {
  const s = createServices(cfg({ DATA_PROVIDER: 'memory', API_KEY: 'k' }), { fetch: fakeAmazon().f, overrides: { sleep: noWait } });
  assert.equal((await s.runner.runJob('lm', async () => { await s.sp.limgSp_('CPC', '/listings/2021-08-01/items/A2SELLERID?identifiers=napkin'); return {}; })).status, 'ok');
  const app = await buildServer(s.config, { services: s });
  await app.inject({ method: 'GET', url: '/exec?key=k&lfix=schema&brand=SP&pt=TABLECLOTH&attrs=color' });
  await app.close();
  await s.sp.sp_('SP', CATALOG);
  await s.amazonCalls.close();
  assert.deepEqual(rowsOf(s).map(r => [r.brand, r.operation, r.asked_by]), [
    ['CPC', 'searchListingsItems', 'job:lm'], ['SP', 'getDefinitionsProductType', 'route:lfix:schema'], ['SP', 'getCatalogItem', null]]);
});

test('a 429 is noted, and every try after it with its number', async () => {
  const store = new MemoryAmazonCallsStore(), calls = new AmazonCalls({ store });
  const slow = (n: number): Answer[] => Array.from({ length: n }, () => ({ status: 429, body: '{}', headers: { 'x-amzn-ratelimit-limit': '0.5' } }));
  const a = fakeAmazon([...slow(2), { status: 200 }, ...slow(4), ...slow(4)]);
  const waits: number[] = [], sp = new SpApi({ config: cfg(), fetch: a.f, calls, sleep: async ms => { waits.push(ms); }, random: () => 0.5 });
  assert.equal((await sp.limgSp_('SP', CATALOG)).code, 200);
  assert.equal((await sp.limgSp_('SP', CATALOG)).code, 429);
  await assert.rejects(sp.spRetry_('CPC', '/sales/v1/orderMetrics'), /SP-API 429/);
  await calls.close();
  assert.deepEqual(store.rows.map(r => [r.brand, r.status, r.try_no]), [
    ['SP', 429, 1], ['SP', 429, 2], ['SP', 200, 3], ['SP', 429, 1], ['SP', 429, 2], ['SP', 429, 3], ['SP', 429, 4],
    ['CPC', 429, 1], ['CPC', 429, 2], ['CPC', 429, 3], ['CPC', 429, 4]]);
  assert.ok(store.rows.filter(r => r.status === 429).every(r => r.rate_limit === 0.5));
  assert.deepEqual(waits, [2200, 4000, 2200, 4000, 8000, 2200, 4000, 8000], 'one place every 2 s (0.5 a second) is longer than our first wait only');
});

test('names: Amazon\'s own for every operation the backend calls; never an id, also for a call nobody named', () => {
  const calls: [string, string, string][] = [
    ['patch', LISTING, 'patchListingsItem'], ['put', LISTING, 'putListingsItem'], ['get', LISTING, 'getListingsItem'],
    ['patch', LISTING + '&mode=VALIDATION_PREVIEW', 'patchListingsItem (mode=VALIDATION_PREVIEW)'],
    ['get', '/listings/2021-08-01/items/A2SELLERID?identifiers=napkin', 'searchListingsItems'],
    ['get', '/definitions/2020-09-01/productTypes/tablecloth?x=1', 'getDefinitionsProductType'],
    ['post', '/feeds/2021-06-30/documents', 'createFeedDocument'], ['get', '/feeds/2021-06-30/documents/amzn1.tortuga.x', 'getFeedDocument'],
    ['post', '/feeds/2021-06-30/feeds', 'createFeed'], ['get', '/feeds/2021-06-30/feeds/50001', 'getFeed'],
    ['delete', LISTING, 'DELETE /listings/2021-08-01/items/{id}/{id}'],
    ['get', '/orders/v0/orders/napkin/orderItems?x=napkin', 'GET /orders/v0/orders/{id}/{id}'], ['get', '/napkin', 'GET /{id}'],
  ];
  for (const [m, p, name] of calls) assert.equal(spOperationOf(m, p), name, m + ' ' + p);
  const known = readFileSync(new URL('../src/core/amazon/writes.ts', import.meta.url), 'utf8') + readFileSync(new URL('../src/core/amazon/operations.ts', import.meta.url), 'utf8');
  assert.deepEqual(Object.keys(SP_LIMITS).filter(o => !new RegExp(`name: '${o}[' ]`).test(known)), [], 'every operation in the limits table has a name for the record');
});

test('nothing secret is saved: no token, key, address, seller, SKU, ASIN, body or answer', async () => {
  const store = new MemoryAmazonCallsStore(), calls = new AmazonCalls({ store });
  const sp = new SpApi({ config: cfg({ AMAZON_WRITES: '1' }), fetch: fakeAmazon(Array.from({ length: 5 }, () => ({ status: 200, body: '{"title":"the-answer"}' }))).f, calls, sleep: noWait });
  await sp.sp_('SP', LISTING, 'patch', { patches: [{ value: 'the-body' }] });
  await sp.sp_('SP', LISTING, 'delete');
  await sp.limgSp_('CPC', CATALOG);
  await sp.sp_('CPC', '/reports/2021-06-30/reports', 'post', { reportType: 'the body, not a type', dataStartTime: 'the-body' });
  await sp.sp_('SP', '/feeds/2021-06-30/feeds/50001');
  await calls.close();
  assert.equal(store.rows.length, 5);
  const all = JSON.stringify(store.rows);
  for (const no of ['tok-secret', 'sp-id', 'sp-sec', 'sp-ref', 'cpc-', 'https', 'amazon.com', 'A2SELLERID', 'napkin', 'B0SECRET01', 'ATVPDKIKX0DER', '50001', 'body', 'the-answer', '?']) assert.ok(!all.includes(no), no);
});

test('not sent = not noted: a refused change, a missing login', async () => {
  const store = new MemoryAmazonCallsStore(), calls = new AmazonCalls({ store }), a = fakeAmazon();
  await assert.rejects(new SpApi({ config: cfg(), fetch: a.f, calls }).sp_('SP', LISTING, 'patch', {}), AmazonWritesOffError);
  await assert.rejects(new SpApi({ config: loadConfig({ LOG_LEVEL: 'silent' }), fetch: a.f, calls }).sp_('SP', CATALOG), /credentials missing/);
  await calls.close();
  assert.deepEqual([a.sent, store.rows], [[], []]);
});

/** The stand-in Supabase, answering `refuse(columns asked for)` first when that gives an error. */
function database(refuse: (columns: string) => { code: string; message: string } | null) {
  const sb = supabaseStandIn(), saves: string[] = [];
  const db = createDb({ SUPABASE_URL: 'https://standin.supabase.co', SUPABASE_SERVICE_KEY: 'standin-key' }, { fetch: (async (u: string | URL, i?: RequestInit) => {
    const columns = new URL(String(u)).searchParams.get('columns') ?? '';
    if (i?.method === 'POST') { saves.push(columns); const e = refuse(columns); if (e) return new Response(JSON.stringify(e), { status: 404, headers: { 'content-type': 'application/json' } }); }
    return sb.fetch(u as string, i);
  }) as typeof fetch })!;
  return { sb, db, saves };
}

test('the table is not made yet (0022), or the database hangs or fails: the calls answer at once and as before', async t => {
  clock(t);
  const missing = database(() => ({ code: 'PGRST205', message: "Could not find the table 'sellora.amazon_calls' in the schema cache" }));
  let hung = 0;
  const stores: [string, AmazonCallsStore | null][] = [
    ['missing', new SupabaseAmazonCallsStore(missing.db)],
    ['hangs', { add: () => { hung++; return new Promise(() => undefined); }, trim: async () => undefined }],
    ['fails', { add: async () => { throw new Error('connection refused'); }, trim: async () => undefined }],
    ['throws at once', { add: () => { throw new Error('broken'); }, trim: async () => undefined }],
    ['no database', null],
  ];
  for (const [name, store] of stores) {
    const a = fakeAmazon(), sp = new SpApi({ config: cfg(), fetch: a.f, calls: new AmazonCalls({ store }) }), t0 = Date.now();
    for (let i = 0; i < 4; i++) {
      assert.deepEqual(await sp.sp_('SP', CATALOG), { ok: 1 }, name);
      assert.equal(Date.now(), t0 + i * SAVE_AFTER_MS, name + ': the call waited for nothing');
      t.mock.timers.tick(SAVE_AFTER_MS); await settle();
    }
    assert.equal(a.sent.length, 4, name);
  }
  assert.deepEqual([missing.saves.length, hung], [1, 1], 'asked once, not again for every call');
  t.mock.timers.tick(TRY_AGAIN_MISSING_MS); await settle();
  assert.equal(missing.saves.length, 2);
});

test('0022 is run and 0013 is not: the rows go in without the try number, the Ads rows with them; once 0013 is run, with it', async () => {
  let run0013 = false;
  const d = database(columns => (!run0013 && columns.includes('try_no') ? { code: 'PGRST204', message: "Could not find the 'try_no' column of 'amazon_calls' in the schema cache" } : null));
  const calls = new AmazonCalls({ store: new SupabaseAmazonCallsStore(d.db) }), f = fakeAmazon().f;
  const sp = new SpApi({ config: cfg(), fetch: f, calls }), ads = new AdsApi({ config: cfg(), fetch: f, calls });
  const both = async () => { await ads.adsCall_('SP', '/v2/profiles'); await sp.sp_('SP', CATALOG); await calls.close(); };
  await both();
  assert.deepEqual(d.sb.tables.amazon_calls!.map(r => [r.operation, 'try_no' in r]), [['listProfiles', false], ['getCatalogItem', false]]);
  assert.equal(d.saves.length, 2, 'refused once, then the same rows without it');
  run0013 = true;
  await both();
  const rows = d.sb.tables.amazon_calls!;
  assert.deepEqual(rows.slice(2).map(r => [r.operation, r.try_no]), [['listProfiles', undefined], ['getCatalogItem', 1]], 'an Ads row is as before: no try number');
  assert.equal(new Set(rows.map(r => r.id)).size, 4);

  // the columns written are the columns of the three migrations
  const sql = (n: string) => readFileSync(new URL('../../supabase/migrations/' + n, import.meta.url), 'utf8');
  const table = /create table if not exists sellora\.amazon_calls \(([\s\S]*?)\n\);/.exec(sql('0022_amazon_calls.sql'))![1]!;
  const made = [...table.matchAll(/^ {2}(\w+) +(?:uuid|timestamptz|text|integer|numeric)/gm)].map(m => m[1]);
  const added = ['0013_amazon_calls_try.sql', '0014_amazon_calls_wait.sql'].flatMap(f => [...sql(f).matchAll(/^alter table sellora\.amazon_calls add column if not exists (\w+) integer;/gm)].map(m => m[1]));
  assert.deepEqual(added, ['try_no', 'wait_ms']);
  assert.deepEqual(Object.keys(rows[3]!), [...made, ...added]);
});

test('the services give the SP-API client the same record as the Ads client; with no database the calls just work', async () => {
  const s = createServices(cfg(), { fetch: fakeAmazon().f });
  assert.deepEqual(await s.sp.sp_('SP', CATALOG), { ok: 1 });
  await s.amazonCalls.close();
  const kept = createServices(cfg({ DATA_PROVIDER: 'memory' }), { fetch: fakeAmazon().f });
  await kept.sp.sp_('SP', CATALOG);
  await kept.ads.adsCall_('SP', '/v2/profiles');
  await kept.amazonCalls.close();
  assert.deepEqual(rowsOf(kept).map(r => [r.api, r.operation]), [['SP-API', 'getCatalogItem'], ['Ads API', 'listProfiles']]);
});
