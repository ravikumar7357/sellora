/* Batch 11b-4 (2 of 2): MSI — liveAmzTick_ (cache amzPage, its reports' state in amzWip), translated from SalesLive.gs with
 * its readers; the inventory figures not in Sellora yet (decision B: amzPage.<b>.inv keeps its last copy); then the whole job
 * with every part. Stand-ins only (test/sales-11-standin.ts): no real Amazon, Shopify, ERP, database or mail. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isAdsWrite, isSpWrite, SP_REPORT_TYPES_READ } from '../src/core/amazon/writes.ts';
import { MemoryOrdersStore } from '../src/core/db/orders.ts';
import { adsByHand } from '../src/modules/ads/timers/by-hand.ts';
import { liveCtx } from '../src/modules/sales/timers/deps.ts';
import { LIVE_COPY_KEYS } from '../src/modules/sales/timers/ads.ts';
import { liveAmzTick_ } from '../src/modules/sales/timers/amz.ts';
import { liveTick, liveWaiting } from '../src/modules/sales/timers/job.ts';
import { same } from './ads-standin.ts';
import { asin, MIN, sku, T0, type J } from './ads-13-standin.ts';
import { Amazon11, liveRows, MSI_CATALOG, MSI_TYPES, orderRows, timers11 } from './sales-11-standin.ts';

// T0 = 2026-12-08 00:00 UTC = 7 Dec 16:00 Pacific; Brand Analytics' month: October 2026 (the full month before last)
const DAY = '2026-12-07', AT0 = new Date(T0).toISOString(), T15 = T0 + 15 * MIN, AT15 = new Date(T15).toISOString();
const A = (b: string, n: number) => asin(b, n);
const INV_ERR = (b: string) => 'not in Sellora yet: the inventory snapshot (inv_' + b + ') waits for ERP_SYNC_URL + ERP_SYNC_TOKEN';
const AGE_COLS = ['inv-age-0-to-90-days', 'inv-age-91-to-180-days', 'inv-age-181-to-270-days', 'inv-age-271-to-365-days', 'inv-age-365-plus-days'];

function setup() {
  const amazon = new Amazon11();
  amazon.msiOn = true;
  amazon.adsRows = liveRows;
  const t = timers11(amazon, { catalog: MSI_CATALOG, orders: new MemoryOrdersStore(orderRows('SP', [{ day: '2025-05-01', id: 'O-1', sku: 'SKU-SP-1', asin: A('SP', 1) }])) });
  const docs = t.services.cacheDocs!;
  const run = async (args: string[]) => {
    const out: string[] = [];
    const code = await adsByHand(t.services, args, { out: l => out.push(l) }, { now: t.clock.now, log: t.log });
    return { code, out };
  };
  const rd = async (n: string): Promise<J> => (await docs.read('main', n)) as J;
  return { amazon, t, docs, rd, run, ctx: (side = true) => liveCtx(t.deps(side)) };
}

/** Sales & Traffic's days as the page keeps them: [date, sessions, page views, Buy Box %, unit session %, units, sales, order items, B2B sales, B2B units]. */
const trDays = (b: string, from: string, n: number) => Array.from({ length: n }, (_, i) => {
  const date = new Date(Date.parse(from + 'T00:00:00Z') + i * 864e5).toISOString().slice(0, 10), k = b === 'SP' ? 1 : 2;
  return [date, 100 * k, 150 * k, 95.5, 10.13, 10 * k, k === 1 ? 100.13 : 200.25, 9 * k, 5.5, 1];
});
const trAsins = (b: string) => [[A(b, 2), 60, 100, 80, 15, 9, b === 'SP' ? 90.13 : 180.25, 10], [A(b, 1), 50, 100, 95, 10, 5, 50.25, 0]];
const SQP = { month: '2026-10', queries: 3, top: [['bed sheets', 1000, 80, 10000, 8, 1000, 3, 3, 100, 2], ['duvet', 800, 10, 8000, 1, 800, 0, 0, 80, 1],
  ['pillow', 500, 20, 5000, 2, 500, 0, 0, 50, 1]], missed: [['duvet', 800, 10, 8000, 1, 800, 0, 0, 80, 1], ['pillow', 500, 20, 5000, 2, 500, 0, 0, 50, 1]], from: '', to: '' };
const bask = (b: string) => ({ month: '2026-10', pairs: [[A(b, 1), sku(b, 1), A(b, 2), sku(b, 2), 12.5, 'Our pillowcase']],
  gaps: [['B0OTHER001', ('Their duvet ' + 'x'.repeat(90)).slice(0, 80), 2, 4.5]], from: '', to: '' });
const age = (b: string) => ({ cols: AGE_COLS, tot: [15, 5, 3, 9, 1], storage: 3.88, available: 25, skus: 3,
  oldest: [[sku(b, 3), A(b, 3), 0, [0, 0, 0, 7, 0], 2.25], [sku(b, 1), A(b, 1), 20, [10, 5, 3, 2, 1], 1.13]], from: '', to: '' });

test('liveAmzTick_: per brand five reports asked — Sales & Traffic for the last 30 finished days and the same 30 a year back (364 days), Inventory Planning, Brand Analytics SQP and Market Basket for the month before last; amzWip keeps them; nothing new to show, so amzPage is not written', async () => {
  const { amazon, docs, ctx } = setup();
  const x = ctx();
  await liveAmzTick_(x);
  const S = (d: string) => d + 'T00:00:00Z', E = (d: string) => d + 'T23:59:59Z', ba = ['2026-10-01T00:00:00.000Z', '2026-10-31T00:00:00.000Z', 'MONTH'];
  const five = (b: string) => [[b, MSI_TYPES[0], S('2026-11-07'), E('2026-12-06'), ''], [b, MSI_TYPES[0], S('2025-11-08'), E('2025-12-07'), ''],
    [b, MSI_TYPES[1], '', '', ''], [b, MSI_TYPES[2], ...ba], [b, MSI_TYPES[3], ...ba]];
  same(amazon.msiAsked.map(a => [a.brand, a.type, a.start, a.end, a.period]), [...five('SP'), ...five('CPC')]);
  const w = (id: string, key: string, from = '', to = '') => ({ id, key, askedMs: T0, from, to });
  const wips = (n: number) => ({ tr: w('M' + n, DAY, '2026-11-07', '2026-12-06'), trLy: w('M' + (n + 1), DAY, '2025-11-08', '2025-12-07'),
    age: w('M' + (n + 2), DAY), sqp: w('M' + (n + 3), '2026-10'), bask: w('M' + (n + 4), '2026-10') });
  same(await docs.read('main', 'side_amzWip'), { SP: wips(1), CPC: wips(6) });
  same(x.wrote, ['amzWip']);
  assert.equal(await docs.read('main', 'side_amzPage'), null, 'nothing changed (the inventory read\'s error alone is not a change)');
  for (const type of MSI_TYPES) assert.match(SP_REPORT_TYPES_READ.find(r => r.type === type)!.by, /liveSnapshotJob: liveAmzTick_ (tr \/ trLy|age|sqp|bask) \(batch 11b-4\)/);
  assert.ok(amazon.calls.filter(c => c.api === 'sp').every(c => !isSpWrite(c.method, c.path)), 'report requests only: on the read-only list');
});

test('liveAmzTick_: collected the next run — traffic by day and by child ASIN, the age buckets, SQP per query, our pairs and the gaps; each with its time and an empty error; the inventory figures keep their last (mirrored) copy with "not in Sellora yet"; asked again the next day, Brand Analytics the next month', async () => {
  const { amazon, t, docs, rd, ctx } = setup();
  const theirs = { inv: { at: 1796600000000, t: { skus: 2, total: 40 }, out: [], low: [] }, invReadAt: T0 - 2 * 60 * MIN, invErr: '' };
  await docs.write('main', 'amzPage', { SP: theirs, at: '2026-12-07T20:00:00.000Z' });   // Apps Script's, from the mirror
  await liveAmzTick_(ctx());
  await t.clock.sleep(15 * MIN);
  const x = ctx();
  await liveAmzTick_(x);
  same(x.wrote, ['amzPage', 'amzWip']);
  const page: J = await docs.read('main', 'side_amzPage');
  same(Object.keys(page), ['SP', 'at', 'CPC']);
  same([page.at, page.SP.inv, page.SP.invReadAt, page.SP.invErr], [AT15, theirs.inv, T15, INV_ERR('SP')]);
  same(Object.keys(page.CPC), ['invErr', 'invReadAt', 'tr', 'trAt', 'trErr', 'trLy', 'trLyAt', 'trLyErr', 'age', 'ageAt', 'ageErr', 'sqp', 'sqpAt', 'sqpErr', 'bask', 'baskAt', 'baskErr']);
  for (const b of ['SP', 'CPC']) {
    const P = page[b];
    same(P.tr, { days: trDays(b, '2026-11-07', 30), asins: trAsins(b), nAsins: 2, from: '2026-11-07', to: '2026-12-06' });
    same(P.trLy, { days: trDays(b, '2025-11-08', 30), asins: trAsins(b), nAsins: 2, from: '2025-11-08', to: '2025-12-07' });
    same([P.age, P.sqp, P.bask], [age(b), SQP, bask(b)]);
    same(['tr', 'trLy', 'age', 'sqp', 'bask'].map(k => [P[k + 'At'], P[k + 'Err']]), Array(5).fill([AT15, '']));
  }
  same((await rd('side_amzWip')).SP.tr, { id: '', key: DAY, askedMs: T0, from: '2026-11-07', to: '2026-12-06', done: DAY });
  same(await docs.read('main', 'amzPage'), { SP: theirs, at: '2026-12-07T20:00:00.000Z' });   // the real copy is not touched

  // the same day: nothing to ask or collect (and the inventory was tried 15 minutes ago): amzWip only
  await t.clock.sleep(15 * MIN);
  const y = ctx();
  await liveAmzTick_(y);
  same([y.wrote, amazon.msiAsked.length], [['amzWip'], 10]);
  // the next day: traffic and age again; Brand Analytics waits for the next month
  await t.clock.sleep(8 * 60 * MIN);
  await liveAmzTick_(ctx());
  same(amazon.msiAsked.slice(10).map(a => [a.brand, a.type, a.start.slice(0, 10)]), [['SP', MSI_TYPES[0], '2026-11-08'], ['SP', MSI_TYPES[0], '2025-11-09'], ['SP', MSI_TYPES[1], ''],
    ['CPC', MSI_TYPES[0], '2026-11-08'], ['CPC', MSI_TYPES[0], '2025-11-09'], ['CPC', MSI_TYPES[1], '']]);
});

test('liveAmzTick_: still building — left for 6 hours, then "report took too long"; FATAL — its status; a status Amazon will not give — its error; those wait for the next day, and show only when something else in the run changed amzPage; a refused ask is that task\'s error at once', async () => {
  const { amazon, t, docs, rd, ctx } = setup();
  amazon.msiCreate = a => (a.brand === 'CPC' && a.type !== MSI_TYPES[3] ? { status: 400, json: { errors: [{ code: 'InvalidInput', message: 'not for this seller' }] } } : undefined);
  const x = ctx();
  await liveAmzTick_(x);
  same(x.wrote, ['amzPage', 'amzWip']);                                   // CPC's refused asks are a change
  let page: J = await docs.read('main', 'side_amzPage');
  const refused = 'SP-API 400 on /reports/2021-06-30/reports :: {"errors":[{"code":"InvalidInput","message":"not for this seller"}]}';
  same([page.CPC.trErr, page.CPC.trLyErr, page.CPC.ageErr, page.CPC.sqpErr], [refused, refused, refused, refused]);
  same(Object.keys((await rd('side_amzWip')).CPC.tr), ['id', 'done']);   // done for today: not asked again until tomorrow

  amazon.msiStatus = a => (a.type === MSI_TYPES[0] && a.start.startsWith('2026') ? 'IN_PROGRESS' : a.type === MSI_TYPES[0] ? 'FATAL'
    : a.type === MSI_TYPES[2] ? 500 : 'DONE');
  await t.clock.sleep(15 * MIN);
  await liveAmzTick_(ctx());
  page = await docs.read('main', 'side_amzPage');
  same([page.SP.tr, page.SP.trErr, page.SP.trLyErr, page.SP.age, page.SP.ageErr], [undefined, undefined, 'FATAL', age('SP'), '']);
  assert.match(page.SP.sqpErr, /^SP-API 500 on \/reports\/2021-06-30\/reports\/M4 :: /);
  same((await rd('side_amzWip')).SP.tr.id, 'M1');           // still building: left

  await t.clock.sleep(6 * 60 * MIN - 14 * MIN);                           // 6 hours and a minute after asking: same day (22:01 Pacific)
  const y = ctx();
  await liveAmzTick_(y);
  same(y.wrote, ['amzWip']);                                              // given up, but nothing else changed: the error is not shown
  same([(await rd('side_amzWip')).SP.tr, (await rd('side_amzPage')).SP.trErr],
    [{ id: '', key: DAY, askedMs: T0, from: '2026-11-07', to: '2026-12-06', done: DAY }, undefined]);
});

test('liveAmzTick_: a traffic report whose status has no name is read as an empty report (Apps Script\'s { wait: \'\' } is false), and is done for the day', async () => {
  const { amazon, t, rd, ctx } = setup();
  await liveAmzTick_(ctx());                                              // all ten asked
  amazon.msiStatus = a => (a.type === MSI_TYPES[0] ? '' : 'IN_PROGRESS');
  await t.clock.sleep(15 * MIN);
  await liveAmzTick_(ctx());
  const P = (await rd('side_amzPage')).SP;
  same([P.tr, P.trLy, P.trErr, P.trLyErr], [{ days: [], asins: [], nAsins: 0, from: '2026-11-07', to: '2026-12-06' },
    { days: [], asins: [], nAsins: 0, from: '2025-11-08', to: '2025-12-07' }, '', '']);
  same((await rd('side_amzWip')).SP.tr, { id: '', key: DAY, askedMs: T0, from: '2026-11-07', to: '2026-12-06', done: DAY });
});

test('liveAmzTick_: 100 seconds a run — the tasks after it wait for the next run (the brand\'s inventory read too)', async () => {
  const { amazon, t, docs, ctx } = setup();
  amazon.msiOnCall = () => { t.clock.t += 30_000; };                       // each MSI call takes 30 s
  await liveAmzTick_(ctx());
  same(amazon.msiAsked.map(a => a.brand + ' ' + a.type), ['SP ' + MSI_TYPES[0], 'SP ' + MSI_TYPES[0], 'SP ' + MSI_TYPES[1], 'SP ' + MSI_TYPES[2]]);
  const wip: J = await docs.read('main', 'side_amzWip');
  same([Object.keys(wip.SP), wip.CPC], [['tr', 'trLy', 'age', 'sqp'], {}]);
});

test('the whole job, every part in Sellora: WAITING only on LIVE_PAGE_READS_SELLORA; a side run writes side_ copies (side_liveSnapshot, side_liveMonths) and never a real name; a LIVE run the two live_snapshot rows; reads only', async () => {
  const { amazon, t, docs, rd, run } = setup();
  same(liveWaiting(), ['live.html, channels.html and Sellora-Backend\'s backfill still read Apps Script\'s published live sheet, which only its liveSnapshotJob writes '
    + '(LIVE_PAGE_READS_SELLORA = false; decision 8a: set to true in the commit that moves the page to Sellora, after the freeze)']);
  for (const k of LIVE_COPY_KEYS) await t.services.props!.setProperty('side_' + k, '{}');
  const r = await run(['live', '--force']);
  same([r.code, r.out.at(-1)], [0, 'tick 1: ok · snapshot of ' + DAY + ', made ' + AT0 + ' · months done for ' + DAY
    + ' · wrote side_shopCPC, side_recent, side_liveSnapshot, side_monthAsin, side_monthWip, side_amzWip, side_liveMonths']);
  same(Object.keys(await rd('side_liveMonths')), ['ok', 'at', 'from', 'd', 'ads', 'adsAt', 'files', 'building', 'amz']);
  for (const n of ['shopCPC', 'recent', 'monthAsin', 'monthWip', 'amzWip', 'amzPage', 'liveSnapshot', 'liveMonths']) assert.equal(await docs.read('main', n), null, n);
  same([await t.services.liveSnapshot!.read('snapshot'), await t.services.liveSnapshot!.read('months')], [null, null]);

  await t.clock.sleep(15 * MIN);
  const res = await liveTick(t.deps(false));
  same(res, { rows: 7, details: { day: DAY, wrote: ['shopCPC', 'recent', 'live_snapshot.snapshot', 'monthAsin', 'monthWip', 'amzWip', 'live_snapshot.months'], snapshot: AT15 } });
  same([(await t.services.liveSnapshot!.read('snapshot'))!.asOf, (await t.services.liveSnapshot!.read('months'))!.asOf], [AT15, AT15]);
  assert.ok(amazon.calls.filter(c => c.api === 'sp').every(c => !isSpWrite(c.method, c.path)), 'Amazon: reads only');
  assert.ok(amazon.calls.filter(c => c.api === 'ads').every(c => !isAdsWrite(c.method, c.path)), 'report requests and reads only');
});
