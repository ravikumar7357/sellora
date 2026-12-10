/* Batch 11b-4 (1 of 2): the months report — liveMonthsTick_ (cache monthAsin, the work in progress in monthWip: both brands'
 * Orders a slice at a time, read from sellora.orders through bookOpen_) — and its copy, liveMonthsPublish_'s data (Vansh's
 * liveMonths_ answer: the live_snapshot row 'months', side_liveMonths for a side run; LIVE_MONTHS_STAMP), translated from
 * SalesLive.gs. Stand-ins only (test/sales-11-standin.ts): no real Amazon, ERP, database or mail. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MemoryOrdersStore, type OrdersTable } from '../src/core/db/orders.ts';
import { liveMonths_ } from '../src/modules/sales/live.ts';
import { liveCtx } from '../src/modules/sales/timers/deps.ts';
import { liveMonthsPublish_, liveMonthsTick_ } from '../src/modules/sales/timers/months.ts';
import { same } from './ads-standin.ts';
import { asin, Clock, MIN, T0, type J } from './ads-13-standin.ts';
import { Amazon11, orderRows, timers11, type LineIn } from './sales-11-standin.ts';

// T0 = 2026-12-08 00:00 UTC = 7 Dec 16:00 Pacific: the pass of 7 Dec
const DAY = '2026-12-07', AT0 = new Date(T0).toISOString();
const A1 = asin('SP', 1), A3 = asin('SP', 3), C1 = asin('CPC', 1), C2 = asin('CPC', 2);

const SP_LINES: LineIn[] = [
  { day: '2024-12-30', id: 'O-OLD', sku: 'SKU-SP-1', asin: A1 },                                  // before January 2025
  { day: '2025-01-05', id: 'O-1', sku: 'SKU-SP-1', asin: A1, units: 2, revenue: 20.25 },
  { day: '2025-01-05', id: 'O-1', sku: 'SKU-SP-2', asin: A1, units: 1, revenue: 9.5 },            // the same order, ASIN 1 in another size
  { day: '2025-01-06', id: 'O-2', sku: 'SKU-SP-1', asin: A1, units: 1, revenue: 10.5 },
  { day: '2025-01-07', id: 'O-3', sku: ' SKU-SP-2 ', units: 1, revenue: 5 },                      // no ASIN: the SKU keeps the one it had
  { day: '2025-01-08', id: 'O-4', sku: 'SKU-SP-1', asin: A1, mcf: true },                         // MCF
  { day: '2025-01-08', id: 'O-5', sku: 'SKU-SP-1', asin: A1, status: 'Cancelled' },
  { day: '2025-01-08', id: 'O-6', sku: 'SKU-SP-1', asin: A1, channel: 'Amazon.ca' },              // another marketplace
  { day: '2025-01-08', id: 'O-7', sku: '', asin: A1 },                                            // no SKU
  { day: '2025-01-09', id: 'O-8', sku: 'SKU-SP-1', asin: A1, noDay: true },                       // no date
  { day: '2026-12-06', id: 'O-9', sku: 'SKU-SP-3', asin: A3.toLowerCase(), units: 3, revenue: 30.25 },
];
const CPC_LINES: LineIn[] = [
  { day: '2025-03-10', id: 'C-1', sku: 'SKU-CPC-1', asin: C1, revenue: 15.5 },
  { day: '2025-03-10', id: 'C-1', sku: 'SKU-CPC-1', asin: C1, revenue: 15.5 },                    // two lines of one order, one SKU
  { day: '2025-04-01', id: 'C-2', sku: 'SKU-CPC-0', asin: C2, units: 2, revenue: 8 },
];
/** What one pass over SP_LINES and CPC_LINES makes: the SKUs sorted, then per month [sku index, sales, units, orders]. */
const PASS = {
  SP: { skus: [['SKU-SP-1', A1], ['SKU-SP-2', A1], ['SKU-SP-3', A3]], m: { '2025-01': [[0, 30.75, 3, 2], [1, 14.5, 2, 2]], '2026-12': [[2, 30.25, 3, 1]] },
    o: { '2025-01': 3, '2026-12': 1 }, ao: { [A1]: { '2025-01': 2 }, [A3]: { '2026-12': 1 } } },
  CPC: { skus: [['SKU-CPC-0', C2], ['SKU-CPC-1', C1]], m: { '2025-04': [[0, 8, 2, 1]], '2025-03': [[1, 31, 2, 1]] },
    o: { '2025-03': 1, '2025-04': 1 }, ao: { [C1]: { '2025-03': 1 }, [C2]: { '2025-04': 1 } } },
};

function setup(o: { sp?: LineIn[]; cpc?: LineIn[]; orders?: OrdersTable; clock?: Clock } = {}) {
  const amazon = new Amazon11();
  const store = new MemoryOrdersStore([...orderRows('SP', o.sp ?? SP_LINES), ...orderRows('CPC', o.cpc ?? CPC_LINES)]);
  const t = timers11(amazon, { ...(o.clock ? { clock: o.clock } : {}), ...(o.orders ? { overrides: { orders: o.orders } } : { orders: store }) });
  const docs = t.services.cacheDocs!;
  const rd = async (n: string): Promise<J> => (await docs.read('main', n)) as J;
  return { amazon, t, docs, rd, ctx: (side = true) => liveCtx(t.deps(side)) };
}

test('liveMonthsTick_: a whole pass over both brands\' Orders — per SKU and month [sales, units, orders] from January 2025; MCF, cancelled, other marketplaces, no SKU, no date left out; an order once per SKU, per ASIN and per brand-month', async () => {
  const { amazon, t, docs, ctx } = setup();
  const x = ctx();
  await liveMonthsTick_(x);
  same(x.wrote, ['monthAsin', 'monthWip']);
  same(await docs.read('main', 'side_monthAsin'), { v: 2, at: AT0, day: DAY, from: '2025-01', d: PASS });
  same(await docs.read('main', 'side_monthWip'), {});
  for (const n of ['monthAsin', 'monthWip']) assert.equal(await docs.read('main', n), null, n + ': a side run never writes the real name');

  // today's pass is done: nothing read, nothing written until tomorrow (Pacific)
  const y = ctx();
  await liveMonthsTick_(y);
  same(y.wrote, []);
  await t.clock.sleep(8 * 60 * MIN);                                   // 8 Dec 00:00 Pacific
  await liveMonthsTick_(ctx());
  same(await docs.read('main', 'side_monthAsin'), { v: 2, at: new Date(T0 + 8 * 60 * MIN).toISOString(), day: '2026-12-08', from: '2025-01', d: PASS });
  assert.equal(amazon.calls.length + amazon.shop.calls.length, 0, 'no Amazon, no Shopify: the orders table only');
});

test('liveMonthsTick_: a side run starts from the mirrored work in progress (Apps Script\'s pass goes on); one of another version is thrown away and the pass starts again', async () => {
  const { docs, rd, ctx } = setup();
  const theirs = { v: 2, day: DAY, book: 1, row: 2, acc: { SP: { 'SKU-AS-1': { a: 'B0APPSSCR1', m: { '2025-06': [99, 9, 9] } } }, CPC: {} },
    ord: { SP: { '2025-06': 9 }, CPC: {} }, aord: { SP: {}, CPC: {} }, lo: {}, loA: {}, lob: 'Z' };
  await docs.write('main', 'monthWip', theirs);                        // the real copy, from the mirror: SP read, CPC to go
  await liveMonthsTick_(ctx());
  same((await rd('side_monthAsin')).d, { SP: { skus: [['SKU-AS-1', 'B0APPSSCR1']], m: { '2025-06': [[0, 99, 9, 9]] }, o: { '2025-06': 9 }, ao: {} },
    CPC: PASS.CPC });
  same(await docs.read('main', 'monthWip'), theirs);                    // the real copy is not touched

  await docs.write('main', 'side_monthAsin', {});
  await docs.write('main', 'side_monthWip', { ...theirs, v: 1 });       // another version: a pass from the start
  await liveMonthsTick_(ctx());
  same((await rd('side_monthAsin')).d, PASS);
});

test('liveMonthsTick_: 15,000 rows a slice, reading on while the run has time (60 s); its place kept in monthWip between runs; an order cut across two runs is counted once more per SKU and per ASIN, not per brand-month', async () => {
  const clock = new Clock();
  const filler: LineIn[] = Array.from({ length: 14999 }, (_, i) => ({ day: '2025-01-15', id: 'F-' + i, sku: 'SKU-SP-9', status: 'Cancelled' }));
  const store = new MemoryOrdersStore(orderRows('SP', [...filler,
    { day: '2025-02-01', id: 'O-X', sku: 'SKU-SP-1', asin: A1 },        // row 15001: the last of the first slice
    { day: '2025-02-01', id: 'O-X', sku: 'SKU-SP-1', asin: A1 },        // row 15002: the first of the next
    { day: '2025-02-02', id: 'O-Y', sku: 'SKU-SP-1', asin: A1 }]));
  const reads: string[] = [];
  const slow: OrdersTable = {
    monthCounts: b => store.monthCounts(b), replaceMonth: (b, ym, l) => store.replaceMonth(b, ym, l),
    monthRows: async (b, ym, from, n) => { reads.push(b + ' ' + ym + ' ' + from + '+' + n); clock.t += 61_000; return store.monthRows(b, ym, from, n); },
  };
  const { docs, rd, ctx, t } = setup({ clock, orders: slow });
  const wip = async () => { const w: J = await docs.read('main', 'side_monthWip'); return [w.book, w.row, w.lob, w.lo, w.loA, w.acc.SP, w.ord.SP, w.aord.SP]; };

  await liveMonthsTick_(ctx());
  same(reads, ['SP 2025-01 0+14999', 'SP 2025-02 0+1']);                 // one slice: 15,000 rows, then the minute is gone
  same(await wip(), [0, 15002, 'O-X', {}, {}, { 'SKU-SP-1': { a: A1, m: { '2025-02': [10, 1, 1] } } }, { '2025-02': 1 }, { [A1]: { '2025-02': 1 } }]);
  same((await liveMonths_(ctx().sd)).building, { book: 0, row: 15002, of: 2 });

  await t.clock.sleep(15 * MIN);
  await liveMonthsTick_(ctx());
  same(reads.slice(2), ['SP 2025-02 1+2']);
  same(await wip(), [0, 15004, 'O-Y', {}, {}, { 'SKU-SP-1': { a: A1, m: { '2025-02': [30, 3, 3] } } }, { '2025-02': 2 }, { [A1]: { '2025-02': 3 } }]);

  await t.clock.sleep(15 * MIN);
  const x = ctx();
  await liveMonthsTick_(x);                                               // SP read; CPC has no rows: done
  same([reads.length, x.wrote], [3, ['monthAsin', 'monthWip']]);
  same((await rd('side_monthAsin')).d, { SP: { skus: [['SKU-SP-1', A1]], m: { '2025-02': [[0, 30, 3, 3]] }, o: { '2025-02': 2 }, ao: { [A1]: { '2025-02': 3 } } },
    CPC: { skus: [], m: {}, o: {}, ao: {} } });
});

test('liveMonthsTick_: no orders table on this backend — its error, nothing written', async () => {
  const amazon = new Amazon11();
  const t = timers11(amazon, { orders: null });
  const x = liveCtx(t.deps(true));
  await assert.rejects(liveMonthsTick_(x), { message: 'the orders table is not set up on this backend (not set: SUPABASE_URL, SUPABASE_SERVICE_KEY)' });
  same([x.wrote, await t.services.cacheDocs!.read('main', 'side_monthWip')], [[], null]);
});

test('the months copy (liveMonthsPublish_): Vansh\'s liveMonths_ answer, written only when its stamp moves — the pass, the uploaded ad reports, the pass\'s place, MSI; side: side_liveMonths and side_LIVE_MONTHS_STAMP; LIVE: the live_snapshot row', async () => {
  const { t, docs, ctx } = setup();
  const props = t.services.props!;
  await liveMonthsTick_(ctx());
  let x = ctx();
  await liveMonthsPublish_(x);
  same(x.wrote, ['liveMonths']);
  const first: J = await docs.read('main', 'side_liveMonths');
  same(first, await liveMonths_(x.sd));
  same([first.at, first.d, first.building, first.amz, await props.getProperty('side_LIVE_MONTHS_STAMP')], [AT0, PASS, null, null, AT0 + '|||']);

  x = ctx();
  await liveMonthsPublish_(x);
  same(x.wrote, []);                                                      // nothing moved: not written again

  await docs.write('main', 'monthAds', { at: '2026-12-07T10:00:00.000Z', d: { SP: {} }, files: ['sp.csv'] });   // an upload (mirrored)
  await docs.write('main', 'side_monthWip', { v: 2, day: '2026-12-08', book: 1, row: 7 });                      // a pass going on
  await docs.write('main', 'side_amzPage', { at: '2026-12-08T00:00:00.000Z', SP: {} });                         // MSI
  x = ctx();
  await liveMonthsPublish_(x);
  same(x.wrote, ['liveMonths']);
  const second: J = await docs.read('main', 'side_liveMonths');
  same([second.adsAt, second.files, second.building, second.amz.at, await props.getProperty('side_LIVE_MONTHS_STAMP')],
    ['2026-12-07T10:00:00.000Z', ['sp.csv'], { book: 1, row: 7, of: 2 }, '2026-12-08T00:00:00.000Z', AT0 + '|2026-12-07T10:00:00.000Z|1:7|2026-12-08T00:00:00.000Z']);
  same([await props.getProperty('LIVE_MONTHS_STAMP'), await t.services.liveSnapshot!.read('months')], [null, null]);

  // LIVE: the real names, the table's row
  await liveMonthsTick_(ctx(false));
  x = ctx(false);
  await liveMonthsPublish_(x);
  same(x.wrote, ['live_snapshot.months']);
  const row = (await t.services.liveSnapshot!.read('months'))!;
  same([row.asOf, row.data, await props.getProperty('LIVE_MONTHS_STAMP')], [AT0, await liveMonths_(x.sd), AT0 + '|2026-12-07T10:00:00.000Z||']);
});
