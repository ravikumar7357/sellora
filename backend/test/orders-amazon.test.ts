/* Sellora's own Amazon orders pull (core/erp/orders-amazon.ts, ORDERS_SOURCE=amazon): InvSync.gs's ord + hist steps,
 * translated. Stand-ins only (test/orders-amazon-standin.ts): no real Amazon, no database. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addDays, mergeMonth, monthsBetween, ordersBody, parseOrders, ORD_EVERY_MS, ORDERS_AMAZON_STATE, ORDERS_REPORT } from '../src/core/erp/orders-amazon.ts';
import { orderLine } from '../src/core/erp/inventory.ts';
import { loadConfig } from '../src/core/config/env.ts';
import { createServices } from '../src/core/services.ts';
import { erpCopyJob } from '../src/core/jobs/jobs.ts';
import { isSpWrite } from '../src/core/amazon/writes.ts';
import { OrdersAmazon, ordersRig, order, HEADER, SIGNATURE } from './orders-amazon-standin.ts';

const MP = 'ATVPDKIKX0DER';

test('the report window (invOrdBody_): whole Pacific days, -08:00 in winter and -07:00 in summer; the end cut to now − 3 min; null when empty', () => {
  const now = Date.parse('2026-12-12T10:00:00Z');
  assert.deepEqual(ordersBody('2026-11-23', '2026-11-30', MP, now), { reportType: ORDERS_REPORT, marketplaceIds: [MP],
    dataStartTime: '2026-11-23T08:00:00.000Z', dataEndTime: '2026-12-01T07:59:59.000Z' });
  assert.equal(ordersBody('2025-07-01', '2025-07-30', MP, now)!.dataStartTime, '2025-07-01T07:00:00.000Z');
  assert.equal(ordersBody('2026-11-23', '2026-12-12', MP, now)!.dataEndTime, '2026-12-12T09:57:00.000Z', 'today: up to 3 minutes ago');
  assert.equal(ordersBody('2026-12-13', '2026-12-13', MP, now), null, 'a window that has not started');
});

test('the rows (invOrdParse_): the 10 ERP columns; Date = the Pacific day; MCF only for Non-Amazon; parseFloat else 0', () => {
  const tsv = [HEADER.join('\t'),
    ['111-1', '', '2026-12-02T07:30:00+00:00', '', 'Shipped', 'Amazon', 'Amazon.com', '', '', 'Napkin', 'NAP-1', 'B0NAP00001', '', '2', 'USD', '19.98'].join('\t'),
    ['111-2', '', '2026-12-02T08:30:00+00:00', '', 'Pending', 'Amazon', 'Non-Amazon', '', '', 'Mat', 'MAT-1', 'B0MAT00001', '', '1.0', 'USD', ''].join('\t'),
    '',
    ['111-3', '', 'not a date', '', 'Shipped', 'Amazon', 'Amazon.com', '', '', 'X', 'X-1', '', '', 'x', 'USD', '5'].join('\t')].join('\r\n');
  const rows = parseOrders(tsv);
  assert.deepEqual(rows, [
    ['111-1', '2026-12-02T07:30:00+00:00', '2026-12-01', 'NAP-1', 'B0NAP00001', 2, 19.98, 'Shipped', 'Amazon.com', 0],
    ['111-2', '2026-12-02T08:30:00+00:00', '2026-12-02', 'MAT-1', 'B0MAT00001', 1, 0, 'Pending', 'Non-Amazon', 1],
    ['111-3', 'not a date', 'not a date', 'X-1', '', 0, 5, 'Shipped', 'Amazon.com', 0],
  ]);
  assert.equal(orderLine(rows[1]).mcf, true);
  assert.deepEqual(parseOrders(''), []);
  assert.deepEqual(parseOrders(HEADER.join('\t')), [], 'a header alone');
});

test('the merge (invOrdMerge_): rows outside the window stay; Order ID + SKU once, the new row wins; no Order ID always kept; by purchase time', () => {
  const l = (id: string, at: string, sku: string, status = 'Shipped') => orderLine([id, at, at.slice(0, 10), sku, '', 1, 10, status, 'Amazon.com', 0]);
  const old = [l('A', '2026-11-02T10:00:00Z', 'S1'), l('B', '2026-11-25T10:00:00Z', 'S1', 'Pending'), l('', '2026-11-26T10:00:00Z', 'S9'), l('C', '2026-11-27T10:00:00Z', 'S2')];
  const fresh = [l('C', '2026-11-27T10:00:00Z', 'S2', 'Shipped'), l('B', '2026-11-25T10:00:00Z', 'S1', 'Shipped'), l('D', '2026-11-24T10:00:00Z', 'S3')];
  const m = mergeMonth(old, fresh, '2026-11-23', '2026-12-12');
  assert.deepEqual(m.map(x => [x.order_id, x.sku, x.status]), [['A', 'S1', 'Shipped'], ['D', 'S3', 'Shipped'], ['B', 'S1', 'Shipped'], ['C', 'S2', 'Shipped']],
    'the old window rows (including the one with no Order ID) are replaced; A is outside the window');
  assert.deepEqual(monthsBetween('2025-11-23', '2026-01-02'), ['2025-11', '2025-12', '2026-01']);
});

test('the first run: the whole history from 2025-01-01 in 30-day windows, oldest first; each window merged into its months; then done', async () => {
  const amz = new OrdersAmazon();
  amz.orders.SP = [order('100-1', '2025-01-05T18:00:00Z', 'NAP-1', 2, 20), order('100-2', '2026-06-10T18:00:00Z', 'NAP-2', 1, 12.5),
    order('100-3', '2026-12-11T18:00:00Z', 'NAP-1', 3, 30)];
  amz.orders.CPC = [order('200-1', '2026-12-10T18:00:00Z', 'CPC-1', 1, 40)];
  const r = ordersRig(amz);
  const res = await r.run('SP');
  const days = (Date.parse('2026-12-12') - Date.parse('2025-01-01')) / 86_400_000 + 1;
  assert.equal(amz.asked.length, Math.ceil(days / 30), 'one report per 30 days');
  assert.ok(amz.asked.every(a => a.brand === 'SP' && a.type === ORDERS_REPORT));
  assert.equal(amz.asked[0]!.start, '2025-01-01T08:00:00.000Z');
  assert.equal(amz.asked[1]!.start, '2025-01-31T08:00:00.000Z', 'cursor … cursor + 29, then the next day');
  assert.equal(res.rows, 3);
  assert.equal(res.changed, true);
  assert.match(String(res.details!.history), /^done: 3 order lines, 2025-01-01 → 2026-12-12$/);
  assert.deepEqual(await r.orders.monthCounts('SP'), { '2025-01': 1, '2026-06': 1, '2026-12': 1 });
  assert.deepEqual(await r.orders.monthCounts('CPC'), {}, 'one brand at a time');
  const [row] = await r.orders.monthRows('SP', '2026-12', 0, 1);
  assert.deepEqual([row!.order_id, row!.day_pt, row!.sku, row!.units, row!.revenue, row!.status, row!.channel, row!.mcf], ['100-3', '2026-12-11', 'NAP-1', 3, 30, 'Shipped', 'Amazon.com', false]);
  assert.ok(amz.calls.every(c => !isSpWrite(c.split(' ')[0]!, c.slice(c.indexOf(' ') + 1))), 'every call is a read');
  assert.ok(!r.logs.join('\n').includes(SIGNATURE), 'the download link never reaches a log');
});

test('after the history: the last 20 Pacific days every 6 hours; a status change replaces the old row; older days untouched', async () => {
  const amz = new OrdersAmazon();
  amz.orders.SP = [order('100-1', '2026-11-01T18:00:00Z', 'NAP-1'), order('100-3', '2026-12-11T18:00:00Z', 'NAP-1', 1, 10, { status: 'Pending' })];
  const r = ordersRig(amz);
  await r.run('SP');
  const n = amz.asked.length;
  r.clock.t += 60 * 60_000;
  const quiet = await r.run('SP');
  assert.equal(amz.asked.length, n, 'within 6 hours: nothing asked');
  assert.match(String(quiet.details!.same), /^next pull after /);
  assert.equal(quiet.changed, false);
  amz.orders.SP[1]!.status = 'Shipped';
  amz.orders.SP.push(order('100-4', '2026-12-12T15:00:00Z', 'NAP-2'));
  r.clock.t += ORD_EVERY_MS;
  const res = await r.run('SP');
  const ask = amz.asked.at(-1)!;
  assert.equal(ask.start, '2026-11-23T08:00:00.000Z', 'today − 19, Pacific midnight');
  assert.match(String(res.details!.rolling), /^2 order lines, 2026-11-23 → 2026-12-12$/);
  const dec = await r.orders.monthRows('SP', '2026-12', 0, 10);
  assert.deepEqual(dec.map(x => [x.order_id, x.status]), [['100-3', 'Shipped'], ['100-4', 'Shipped']]);
  assert.deepEqual(await r.orders.monthCounts('SP'), { '2026-11': 1, '2026-12': 2 }, 'November 1 is outside the window and stays');
  const full = await r.run('SP', true);
  assert.match(String(full.details!.rolling), /order lines/, '--full pulls now, whatever the 6-hour clock says');
});

test('a report still being made at the end of the run: its id is kept and asked again next run (no second createReport)', async () => {
  const amz = new OrdersAmazon();
  amz.orders.CPC = [order('200-1', '2026-12-10T18:00:00Z', 'CPC-1')];
  amz.plan = () => ({ wait: amz.asked.length === 1 ? 100 : 0 });   // the first report: 100 polls × 15 s = 25 minutes, more than one run
  const r = ordersRig(amz);
  const first = await r.run('CPC');
  assert.equal(amz.asked.length, 1);
  assert.match(String(first.details!.history), /^at 2025-01-01: Amazon is preparing the report…$/);
  assert.equal(first.changed, false);
  const kept = JSON.parse((await r.props.getProperty(ORDERS_AMAZON_STATE))!);
  assert.equal(kept.CPC.rid.win, '2025-01-01..2025-01-30');
  const second = await r.run('CPC');
  assert.equal(amz.asked.filter(a => a.start === '2025-01-01T08:00:00.000Z').length, 1, 'the same report, asked again');
  assert.match(String(second.details!.history), /^done: 1 order lines/);
});

test('a report not ready after 45 minutes fails the part; FATAL fails it; CANCELLED is an empty window', async () => {
  const slow = new OrdersAmazon();
  slow.plan = () => ({ wait: 10_000 });
  const r = ordersRig(slow);
  await r.run('SP');
  r.clock.t += 30 * 60_000;
  await assert.rejects(r.run('SP'), /not ready after 45 minutes/);
  const fatal = new OrdersAmazon();
  fatal.plan = () => ({ status: 'FATAL' });
  await assert.rejects(ordersRig(fatal).run('SP'), new RegExp(ORDERS_REPORT + ' ended FATAL'));
  const empty = new OrdersAmazon();
  empty.plan = () => ({ status: 'CANCELLED' });
  const res = await ordersRig(empty).run('SP');
  assert.match(String(res.details!.history), /^done: 0 order lines/);
  assert.equal(res.rows, 0);
});

test('keep old: a report with no rows for a window where Sellora has rows leaves them (kept_old)', async () => {
  const amz = new OrdersAmazon();
  amz.orders.SP = [order('100-3', '2026-12-11T18:00:00Z', 'NAP-1')];
  const r = ordersRig(amz);
  await r.run('SP');
  amz.plan = () => ({ status: 'CANCELLED' });
  r.clock.t += ORD_EVERY_MS;
  const res = await r.run('SP');
  assert.equal(res.keptOld, true);
  assert.deepEqual(res.details!.keptOld, ['2026-11-23..2026-12-12 (no orders in the report)']);
  assert.deepEqual(await r.orders.monthCounts('SP'), { '2026-12': 1 });
});

test('both brands: each asks with its own login and writes only its own rows; a zipped report is read the same', async () => {
  const amz = new OrdersAmazon();
  amz.gzip = true;
  amz.orders.SP = [order('100-1', '2026-12-01T18:00:00Z', 'NAP-1')];
  amz.orders.CPC = [order('200-1', '2026-12-02T18:00:00Z', 'CPC-1'), order('200-2', '2026-12-03T18:00:00Z', 'CPC-2', 1, 5, { channel: 'Non-Amazon' })];
  const r = ordersRig(amz);
  await r.run('SP');
  await r.run('CPC');
  assert.deepEqual([await r.orders.monthCounts('SP'), await r.orders.monthCounts('CPC')], [{ '2026-12': 1 }, { '2026-12': 2 }]);
  const cpc = await r.orders.monthRows('CPC', '2026-12', 0, 2);
  assert.deepEqual(cpc.map(x => [x.order_id, x.mcf]), [['200-1', false], ['200-2', true]]);
});

test('a brand with no Amazon login: that part fails with SpApi.gs\'s text', async () => {
  const r = ordersRig(new OrdersAmazon(), undefined, { CPC_REFRESH_TOKEN: '' });
  await assert.rejects(r.run('CPC'), /CPC credentials missing in Script Properties\./);
});

test('the job: ORDERS_SOURCE=amazon runs with no ERP_SYNC names; the history start and day helpers', () => {
  const job = erpCopyJob(createServices(loadConfig({ LOG_LEVEL: 'silent', DATA_PROVIDER: 'memory', ORDERS_SOURCE: 'amazon', CATALOG_SOURCE: 'none', STOCK_SOURCE: 'none' })));
  assert.ok(!('skipped' in job), JSON.stringify(job));
  assert.equal(addDays('2025-01-31', 29), '2025-03-01');
});

test('the run\'s shared deadline: the orders pull stops starting reports when the whole run\'s time is used', async () => {
  const amz = new OrdersAmazon();
  amz.orders.SP = [order('100-1', '2026-12-11T18:00:00Z', 'NAP-1')];
  const r = ordersRig(amz);
  // a deadline 2 minutes away (its own budget is 20): it starts no window in the last minute, each report takes 15 s here
  const res = await r.runWith('SP', { deadline: r.clock.t + 2 * 60_000 });
  assert.equal(amz.asked.length, 4, 'four 15-second reports fit before deadline − 1 minute; the history (24 windows) is not finished');
  assert.match(String(res.details!.history), /^through |^at /);
});
