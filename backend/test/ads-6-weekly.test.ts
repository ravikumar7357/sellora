/* Batch 6: WeeklyPpc.gs: weekly:keys, weekly:sales, daily:sales (the orders through bookOpen_) and traffic:create /
 * status / fetch (the SP-API Sales & Traffic report), through the real door, against the stand-ins (test/ads-standin.ts).
 * Answers compared as JSON text. Both brands (book 0 = Ridhi, book 1 = CPC); normal, empty, error, missing parameter,
 * in progress, FATAL. */
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import { loadConfig } from '../src/core/config/env.ts';
import { SP_REPORT_TYPES_READ, guardAmazonWrite, isSpWrite, knownRead } from '../src/core/amazon/writes.ts';
import { weeklySalesChunk_ } from '../src/modules/ads/weekly.ts';
import type { AdsDeps } from '../src/modules/ads/plumbing.ts';
import { MP, adsServer, errorsBody, order, ordersOf, same, spErr } from './ads-standin.ts';

/* 8 Dec 2026 10:00 UTC = 8 Dec 02:00 Pacific, a Tuesday: this week started on Sunday 6 Dec. */
const NOW = Date.UTC(2026, 11, 8, 10, 0, 0);
const fixClock = (now = NOW) => mock.timers.enable({ apis: ['Date'], now });
const AT = '2026-12-08 02:00 PT';
const NOT_SET = 'Error: the orders table is not set up on this backend (not set: SUPABASE_URL, SUPABASE_SERVICE_KEY)';

/* ================================ weekly:keys ================================ */

test('weekly:keys: the Sundays, oldest first, ending with this week (by the Pacific day); 26 by default, 1–104', async t => {
  fixClock(); t.after(() => mock.timers.reset());
  const s = await adsServer(() => undefined);
  const all = (await s.get('weekly=keys')).weeks as string[];
  assert.equal(all.length, 26);
  assert.equal(all[0], '2026-06-14');
  assert.equal(all[25], '2026-12-06');
  for (let i = 1; i < all.length; i++) assert.equal(Date.parse(all[i]!) - Date.parse(all[i - 1]!), 7 * 86400000);
  same(await s.get('weekly=keys&weeks=3'), { ok: true, weeks: ['2026-11-22', '2026-11-29', '2026-12-06'] });
  same(await s.get('weekly=keys&weeks=1'), { ok: true, weeks: ['2026-12-06'] });
  assert.equal((await s.get('weekly=keys&weeks=500')).weeks.length, 104);
  assert.equal((await s.get('weekly=keys&weeks=0')).weeks.length, 26);       // 0 → the default
  same(await s.get('weekly=keys&weeks=-2'), { ok: true, weeks: ['2026-12-06'] });   // → 1
  // Saturday 12 Dec 21:00 PT is already Sunday in UTC: still the week of 6 Dec. Sunday 13 Dec 02:00 PT: the new week.
  mock.timers.setTime(Date.UTC(2026, 11, 13, 5, 0, 0));
  same(await s.get('weekly=keys&weeks=1'), { ok: true, weeks: ['2026-12-06'] });
  mock.timers.setTime(Date.UTC(2026, 11, 13, 10, 0, 0));
  same(await s.get('weekly=keys&weeks=1'), { ok: true, weeks: ['2026-12-13'] });
  assert.equal(s.calls.length, 0, 'date maths only: Amazon is not asked');
  await s.app.close();
});

/* ================================ the orders ================================ */

/* Ridhi's book: November = sheet rows 2–5, December = rows 6–11 (the ERP's order, months oldest first). */
const ORDERS = [
  order('SP', '2026-11-01', 'o1', 'B0W0000001', 1, 10),                          // row 2: a Sunday, 5 weeks back
  order('SP', '2026-11-28', 'o2', ' b0w0000001 ', 2, 20.5),                      // row 3: Saturday → week of 22 Nov
  order('SP', '2026-11-29', 'o3', 'B0W0000001', 1, 5),                           // row 4: Sunday → week of 29 Nov
  order('SP', '2026-11-29', 'o3', 'B0W0000002', 3, 30),                          // row 5: the same order, a second line
  order('SP', '2026-12-05', 'o4', 'B0W0000001', 1, 9.99, { mcf: true }),         // row 6: MCF → left out
  order('SP', '2026-12-06', 'o5', 'B0W0000002', 1, 7.5, { channel: 'Amazon.ca' }), // row 7: another marketplace → left out
  order('SP', '2026-12-07', 'o6', 'B0W0000002', 2, 15, { status: 'Cancelled' }), // row 8: cancelled → left out
  order('SP', '2026-12-07', 'o7', null, 1, 1),                                   // row 9: no ASIN (weekly: out; daily: counted)
  order('SP', null, 'o8', 'B0W0000002', 1, 1),                                   // row 10: no day → left out
  order('SP', '2026-12-08', 'o9', 'B0W0000002', 1, 3.333, { channel: null }),    // row 11: no channel → kept
  order('CPC', '2026-12-01', 'c1', 'B0CPC00001', 4, 40),
  order('CPC', '2026-12-01', 'c2', 'B0CPC00001', 1, 10),
];
const WEEKS4 = ['2026-11-15', '2026-11-22', '2026-11-29', '2026-12-06'];

/* ================================ weekly:sales ================================ */

test('weekly:sales: one slice of one book → per ASIN per week [units, revenue]; MCF, other channels, cancelled, no ASIN / day left out; no asinDays from the route', async t => {
  fixClock(); t.after(() => mock.timers.reset());
  const s = await adsServer(() => undefined, { orders: await ordersOf(ORDERS) });
  same(await s.get('weekly=sales&book=0&weeks=4'), {
    ok: true, book: 0, books: 2, weeks: WEEKS4, lastRow: 11, read: 10, next: 0, done: true, at: AT,
    asins: { B0W0000001: { '2026-11-22': [2, 20.5], '2026-11-29': [1, 5] }, B0W0000002: { '2026-11-29': [3, 30], '2026-12-06': [1, 3.333] } },
    dayFrom: '',
  });
  same(await s.get('weekly=sales&book=1&weeks=4'), {
    ok: true, book: 1, books: 2, weeks: WEEKS4, lastRow: 3, read: 2, next: 0, done: true, at: AT,
    asins: { B0CPC00001: { '2026-11-29': [5, 50] } }, dayFrom: '',
  });
  // chunks: rows 2–4, then follow `next`
  same(await s.get('weekly=sales&book=0&start=2&n=3&weeks=4'), {
    ok: true, book: 0, books: 2, weeks: WEEKS4, lastRow: 11, read: 3, next: 5, done: false, at: AT,
    asins: { B0W0000001: { '2026-11-22': [2, 20.5], '2026-11-29': [1, 5] } }, dayFrom: '',
  });
  // the default window (26 weeks) takes in 1 Nov too
  same((await s.get('weekly=sales&book=0')).asins.B0W0000001, { '2026-11-01': [1, 10], '2026-11-22': [2, 20.5], '2026-11-29': [1, 5] });
  same(await s.get('weekly=sales&book=0&start=12'), { ok: true, book: 0, lastRow: 11, read: 0, next: 0, done: true, asins: {} });
  same(await s.get('weekly=sales&book=2'), { ok: false, error: 'No orders workbook #2.' });
  same(await s.get('weekly=sales&book=-1'), { ok: false, error: 'No orders workbook #-1.' });
  same(await s.get('weekly=sales&book=x&weeks=4'), await s.get('weekly=sales&book=0&weeks=4'));   // not a number → book 0
  await s.app.close();

  const empty = await adsServer(() => undefined, { orders: await ordersOf([order('SP', '2026-12-01', 'x', 'B0X', 1, 1)]) });
  same(await empty.get('weekly=sales&book=1'), { ok: true, book: 1, lastRow: 1, read: 0, next: 0, done: true, asins: {} });
  await empty.app.close();
  const none = await adsServer(() => undefined, { orders: null });
  same(await none.get('weekly=sales&book=0'), { ok: false, error: 'Could not open orders workbook #0: ' + NOT_SET });
  await none.app.close();
});

test('weekly:sales for the nightly run (withDays, batch 13): asinDays per ASIN per day over the last 45 days; "false" / "0" = none', async t => {
  fixClock(); t.after(() => mock.timers.reset());
  const d: AdsDeps = { config: loadConfig({ LOG_LEVEL: 'silent' }), ads: null as never, sp: null as never, orders: await ordersOf(ORDERS), catalog: null,
    aiCalls: null, stored: () => { throw new Error('not used'); }, cache: null as never,
    fetch: (() => { throw new Error('no network'); }) as never, log: { info: () => undefined }, now: () => NOW };
  const r = await weeklySalesChunk_(d, 0, 2, 500, 4, true);
  same(r.asinDays, {
    B0W0000001: { '2026-11-01': [1, 10], '2026-11-28': [2, 20.5], '2026-11-29': [1, 5] },
    B0W0000002: { '2026-11-29': [3, 30], '2026-12-08': [1, 3.333] },
  });
  assert.equal(r.dayFrom, '2026-10-24');
  for (const off of ['false', '0', '', undefined]) {
    const x = await weeklySalesChunk_(d, 0, 2, 500, 4, off);
    assert.equal(x.asinDays, undefined, String(off));
    assert.equal(x.dayFrom, '');
  }
});

/* ================================ daily:sales ================================ */

test('daily:sales: whole account per day [sales (rounded), units, orders]; an order counted once per change of id; first / last order; days', async t => {
  fixClock(); t.after(() => mock.timers.reset());
  const s = await adsServer(() => undefined, { orders: await ordersOf(ORDERS) });
  same(await s.get('daily=sales&book=0'), {
    ok: true, book: 0, books: 2, lastRow: 11, read: 10, next: 0, done: true, firstOrder: 'o1', lastOrder: 'o9', at: AT,
    dates: { '2026-11-01': [10, 1, 1], '2026-11-28': [20.5, 2, 1], '2026-11-29': [35, 4, 1], '2026-12-07': [1, 1, 1], '2026-12-08': [3.33, 1, 1] },
  });
  // days=2: from 6 Dec (UTC midnight of today's Pacific day, minus 2 days)
  same(await s.get('daily=sales&book=0&days=2'), {
    ok: true, book: 0, books: 2, lastRow: 11, read: 10, next: 0, done: true, firstOrder: 'o7', lastOrder: 'o9', at: AT,
    dates: { '2026-12-07': [1, 1, 1], '2026-12-08': [3.33, 1, 1] },
  });
  // a chunk edge inside order o3: its second line is counted again here (the caller compares firstOrder / lastOrder)
  same(await s.get('daily=sales&book=0&start=5&n=2'), {
    ok: true, book: 0, books: 2, lastRow: 11, read: 2, next: 7, done: false, firstOrder: 'o3', lastOrder: 'o3', at: AT,
    dates: { '2026-11-29': [30, 3, 1] },
  });
  same(await s.get('daily=sales&book=1&days=5000'), {
    ok: true, book: 1, books: 2, lastRow: 3, read: 2, next: 0, done: true, firstOrder: 'c1', lastOrder: 'c2', at: AT,
    dates: { '2026-12-01': [50, 5, 2] },
  });
  same(await s.get('daily=sales&book=0&days=0'), await s.get('daily=sales&book=0'));   // 0 → 400 days
  same(await s.get('daily=sales&book=0&start=99'), { ok: true, book: 0, lastRow: 11, read: 0, next: 0, done: true, dates: {} });
  same(await s.get('daily=sales&book=5'), { ok: false, error: 'No orders workbook #5.' });
  await s.app.close();
  const none = await adsServer(() => undefined, { orders: null });
  same(await none.get('daily=sales&book=1'), { ok: false, error: 'Could not open orders workbook #1: ' + NOT_SET });
  await none.app.close();
});

/* ================================ traffic:create / status / fetch ================================ */

const REPORTS = '/reports/2021-06-30/reports';
const DOCS = '/reports/2021-06-30/documents';

test('traffic:create: asks for GET_SALES_AND_TRAFFIC_REPORT (on the read-only list; sent with AMAZON_WRITES=0); per brand; missing dates; errors', async () => {
  const entry = SP_REPORT_TYPES_READ.find(r => r.type === 'GET_SALES_AND_TRAFFIC_REPORT');
  same(entry, { type: 'GET_SALES_AND_TRAFFIC_REPORT', by: 'traffic:create (batch 6); the nightly sessions step (batch 13a); matchTick: Business Reports by date, matchBiz (batch 13c); liveSnapshotJob: liveAmzTick_ tr / trLy (batch 11b-4)' });
  assert.equal(knownRead('POST', REPORTS), 'createReport');
  assert.equal(isSpWrite('POST', REPORTS), false);
  assert.doesNotThrow(() => guardAmazonWrite('SP-API', false, 'POST', REPORTS));

  const bodies: unknown[] = [];
  const s = await adsServer(r => {
    if (r.api === 'sp' && r.method === 'POST' && r.path === REPORTS) {
      bodies.push(r.body);
      return r.brand === 'SP' ? { status: 202, json: { reportId: 'T-SP' } } : { json: {} };
    }
  }, { env: { AMAZON_WRITES: '0' } });
  same(await s.get('traffic=create&brand=SP&start=2026-11-29&end=2026-12-05'), { ok: true, brand: 'SP', reportId: 'T-SP', start: '2026-11-29', end: '2026-12-05' });
  same(bodies[0], { reportType: 'GET_SALES_AND_TRAFFIC_REPORT', marketplaceIds: [MP], dataStartTime: '2026-11-29T00:00:00Z',
    dataEndTime: '2026-12-05T23:59:59Z', reportOptions: { asinGranularity: 'CHILD', dateGranularity: 'DAY' } });
  same(await s.get('traffic=create&brand=CPC&start=2026-11-22&end=2026-11-28'), { ok: true, brand: 'CPC', reportId: '', start: '2026-11-22', end: '2026-11-28' });
  // no dates: Apps Script sends "undefinedT00:00:00Z" and the answer has no start / end (kept)
  same(await s.get('traffic=create&brand=SP'), { ok: true, brand: 'SP', reportId: 'T-SP' });
  same((bodies[2] as { dataStartTime: string; dataEndTime: string }).dataStartTime, 'undefinedT00:00:00Z');
  assert.deepEqual(s.calls.map(c => c.brand), ['SP', 'CPC', 'SP']);
  await s.app.close();

  const bad = await adsServer(() => ({ status: 400, json: errorsBody('InvalidInput', 'dataStartTime is invalid') }));
  same(await bad.get('traffic=create&brand=SP&start=x&end=y'), { ok: false, error: spErr(400, REPORTS, errorsBody('InvalidInput', 'dataStartTime is invalid')) });
  await bad.app.close();
});

test('traffic:status: missing id; in progress; DONE with its document; FATAL / CANCELLED are "dead"; the id is encoded; errors', async () => {
  const s = await adsServer(r => {
    if (r.api !== 'sp' || r.method !== 'GET') return undefined;
    const id = r.path.slice(REPORTS.length + 1);
    if (id === 'Q') return { json: { processingStatus: 'IN_QUEUE' } };
    if (id === 'D') return { json: { processingStatus: 'DONE', reportDocumentId: 'DOC-1' } };
    if (id === 'F') return { json: { processingStatus: 'FATAL', reportDocumentId: 'ERR-DOC' } };
    if (id === 'C') return { json: { processingStatus: 'CANCELLED' } };
    if (id === 'a%2Fb') return { json: {} };
    if (id === 'GONE') return { status: 404, json: errorsBody('NotFound', 'no report') };
  });
  same(await s.get('traffic=status&brand=SP'), { ok: false, error: 'No reportId given.' });
  same(await s.get('traffic=status&brand=SP&id=Q'), { ok: true, status: 'IN_QUEUE', ready: false, doc: '', dead: false });
  same(await s.get('traffic=status&brand=CPC&id=D'), { ok: true, status: 'DONE', ready: true, doc: 'DOC-1', dead: false });
  same(await s.get('traffic=status&brand=SP&id=F'), { ok: true, status: 'FATAL', ready: false, doc: 'ERR-DOC', dead: true });
  same(await s.get('traffic=status&brand=CPC&id=C'), { ok: true, status: 'CANCELLED', ready: false, doc: '', dead: true });
  same(await s.get('traffic=status&brand=SP&id=a%2Fb'), { ok: true, status: '', ready: false, doc: '', dead: false });
  same(await s.get('traffic=status&brand=SP&id=GONE'), { ok: false, error: spErr(404, REPORTS + '/GONE', errorsBody('NotFound', 'no report')) });
  assert.deepEqual(s.calls.filter(c => /\/(D|C)$/.test(c.path)).map(c => c.brand), ['CPC', 'CPC']);
  await s.app.close();
});

const TRAFFIC = { reportSpecification: {}, salesAndTrafficByDate: [], salesAndTrafficByAsin: [
  { parentAsin: 'B0PARENT01', childAsin: ' b0t0000001 ', salesByAsin: { unitsOrdered: 3, orderedProductSales: { amount: 29.997, currencyCode: 'USD' } },
    trafficByAsin: { sessions: 40, pageViews: 55, buyBoxPercentage: 90.5 } },
  { childAsin: 'B0T0000001', salesByAsin: { unitsOrdered: 1, orderedProductSales: { amount: 10 } }, trafficByAsin: { sessions: 5, pageViews: 5, buyBoxPercentage: 100 } },
  { parentAsin: 'B0T0000002', trafficByAsin: { sessions: '7', pageViews: null } },
  { salesByAsin: { unitsOrdered: 9 } },
] };
const FOLDED = { ok: true, n: 2, asins: { B0T0000001: [45, 60, 4, 40, 55], B0T0000002: [7, 0, 0, 0, 0] } };

test('traffic:fetch: per ASIN [sessions, page views, units, sales, Buy Box page views]; gzip or plain; missing doc / url; download and gzip errors', async () => {
  const docs: Record<string, unknown> = {
    GZ: { url: 'https://tortuga.example/gz', compressionAlgorithm: 'gzip' },
    PLAIN: { url: 'https://tortuga.example/plain' },
    EMPTY: { url: 'https://tortuga.example/empty' },
    NOURL: { reportDocumentId: 'NOURL' },
    DL500: { url: 'https://tortuga.example/500' },
    FAKEGZ: { url: 'https://tortuga.example/plain', compressionAlgorithm: 'GZIP' },
  };
  const s = await adsServer(r => {
    if (r.api !== 'sp' || !r.path.startsWith(DOCS + '/')) return undefined;
    const id = decodeURIComponent(r.path.slice(DOCS.length + 1));
    return docs[id] ? { json: docs[id] } : { status: 404, json: errorsBody('NotFound', 'no document') };
  }, { files: {
    'https://tortuga.example/gz': { bytes: gzipSync(JSON.stringify(TRAFFIC)) },
    'https://tortuga.example/plain': { text: JSON.stringify(TRAFFIC) },
    'https://tortuga.example/empty': { text: '' },
    'https://tortuga.example/500': { status: 500, text: 'oops' },
  } });
  same(await s.get('traffic=fetch&brand=SP&doc=GZ'), FOLDED);
  same(await s.get('traffic=fetch&brand=CPC&doc=PLAIN'), FOLDED);
  same(await s.get('traffic=fetch&brand=SP&doc=EMPTY'), { ok: true, n: 0, asins: {} });
  same(await s.get('traffic=fetch&brand=SP'), { ok: false, error: 'No document id given.' });
  same(await s.get('traffic=fetch&brand=SP&doc=NOURL'), { ok: false, error: 'Report document carries no download url.' });
  same(await s.get('traffic=fetch&brand=SP&doc=DL500'), { ok: false, error: 'Report download failed (500).' });
  same(await s.get('traffic=fetch&brand=SP&doc=FAKEGZ'), { ok: false, error: 'Could not decompress gzip.' });   // no plain-text fallback here (kept)
  same(await s.get('traffic=fetch&brand=CPC&doc=GONE'), { ok: false, error: spErr(404, DOCS + '/GONE', errorsBody('NotFound', 'no document')) });
  assert.deepEqual(s.calls.filter(c => c.path.endsWith('/PLAIN') || c.path.endsWith('/GONE')).map(c => c.brand), ['CPC', 'CPC']);
  await s.app.close();
});
