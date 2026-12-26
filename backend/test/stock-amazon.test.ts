/* Sellora's own Amazon stock (core/erp/stock-amazon.ts, STOCK_SOURCE=amazon): InvSync.gs's ship + inv steps, translated.
 * Stand-ins only (test/stock-amazon-standin.ts): no real Amazon, no database. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  AMAZON_STOCK_STATE, STOCK_COLS_HEAD, STOCK_COLS_TAIL, chunkCount, compareSources, invPlan, modeFromName, sellMonth, shipDateFromName, stockSettings,
} from '../src/core/erp/stock-amazon.ts';
import { AMAZON_CATALOG_STATE, slotDue } from '../src/core/erp/catalog-amazon.ts';
import { ORDERS_AMAZON_STATE } from '../src/core/erp/orders-amazon.ts';
import { isSpWrite } from '../src/core/amazon/writes.ts';
import { loadConfig } from '../src/core/config/env.ts';
import { createServices } from '../src/core/services.ts';
import { erpCopyJob } from '../src/core/jobs/jobs.ts';
import { SOURCE_RUNNERS } from '../src/core/jobs/sources.ts';
import { LOGINS, StockAmazon, cat, line, standinFetch, stockRig, SIGNATURE } from './stock-amazon-standin.ts';

const NOW = '2026-12-12T10:00:00Z';   // 15:30 in Asia/Kolkata, 02:00 in Pacific time: today is 2026-12-12 in both

/** InvSync.gs's own column list, read from the copy of the script in the repo (backend/apps-script, read-only). */
function invSyncCols(): { head: string[]; tail: string[] } {
  const gs = readFileSync(new URL('../apps-script/shared-with-erp/InvSync.gs', import.meta.url), 'utf8');
  const m = /var cols = \[([^\]]*)\]\s*\.concat\(months\.map\([^\n]*\)\)\s*\.concat\(\[([^\]]*)\]\);/.exec(gs);
  assert.ok(m, 'InvSync.gs: the stock columns were not found');
  const words = (s: string) => [...s.matchAll(/'([^']*)'/g)].map(x => x[1]!);
  return { head: words(m[1]!), tail: words(m[2]!) };
}

/** A brand with one best seller (every column worked out by hand below), an FBA-only SKU, a catalog-only SKU, an amzn SKU. */
function spWorld(amz: StockAmazon) {
  amz.data.SP!.fba = [
    { sku: 'NAP-1', asin: 'B0NAP1', total: 50, ful: 30, unf: 2, rsv: 5, pco: 3, iw: 4, is: 6, ir: 8, rsh: 1 },
    { sku: 'MAT-1', asin: 'B0MAT1', total: 7, ful: 7 },
    { sku: 'amzn.gr.NAP-1-used', asin: 'B0NAP1', total: 1, ful: 1 },
  ];
  amz.data.SP!.awd = [{ sku: 'NAP-1', onhand: 10, inbound: 4 }];
  amz.data.SP!.ships = [
    { id: 'FBA1', name: 'FBA (11/20/2026 10:30) - Air', status: 'SHIPPED', items: [{ sku: 'NAP-1', qty: 12 }] },
    { id: 'FBA2', name: 'Sea shipment (12/01/2026)', status: 'CHECKED_IN', items: [{ sku: 'NAP-1', qty: 20 }] },
    { id: 'FBA3', name: 'Closed one (10/01/2026)', status: 'CLOSED', items: [{ sku: 'NAP-1', qty: 99 }] },
  ];
  amz.data.SP!.awdShips = [{ id: 'STAR-1', status: 'SHIPPED', createdAt: '2026-12-01T00:00:00Z', skus: [{ sku: 'NAP-1', qty: 6 }] }];
}
async function spTables(r: ReturnType<typeof stockRig>) {
  await r.catalog.replaceAll('SP', [
    cat('NAP-1', { asin: 'B0NAP1', parent_asin: 'B0PARENT', image_url: 'https://img/nap1.jpg', color: 'Red', size: 'Large', sub_category: 'Napkins' }),
    cat('OLD-1', { asin: 'B0OLD1', image_url: 'https://img/old1.jpg' }),
  ]);
  await r.orders.replaceMonth('SP', '2026-09', [line('2026-09-12', 'NAP-1', 100, 1000), line('2026-09-13', 'NAP-1', 5, 50.5)]);
  await r.orders.replaceMonth('SP', '2026-11', [line('2026-11-12', 'NAP-1', 4, 40)]);
  await r.orders.replaceMonth('SP', '2026-12', [line('2026-12-05', 'NAP-1', 3, 30), line('2026-12-10', 'NAP-1', 7, 70, { mcf: true }),
    line('2026-12-10', 'NAP-1', 9, 90, { status: 'Cancelled' }), line('2026-12-11', 'NAP-1', 1, 10), line('2026-12-12', 'NAP-1', 2, 20)]);
}

test('the columns: names and order exactly as InvSync.gs writes them', async () => {
  const gs = invSyncCols();
  assert.deepEqual([...STOCK_COLS_HEAD], gs.head);
  assert.deepEqual([...STOCK_COLS_TAIL], gs.tail);
  const amz = new StockAmazon(); spWorld(amz);
  const r = stockRig(amz, NOW); await spTables(r);
  await r.stock_('SP');
  const got = (await r.stock.get('SP'))!;
  assert.deepEqual(got.idx.cols, [...gs.head, "Dec '26 Rec.", "Feb '27 Rec.", ...gs.tail], 'the Rec. months between the two halves, as "Mon \'yy Rec."');
});

test('normal: one brand\'s stock set, every column worked out by hand (FBA, AWD, shipments, Checked In trim, sales, Air/Sea plan)', async () => {
  const amz = new StockAmazon(); spWorld(amz);
  const r = stockRig(amz, NOW); await spTables(r);
  const res = await r.stock_('SP');
  assert.equal(res.changed, true);
  assert.equal(res.rows, 3);
  const got = (await r.stock.get('SP'))!;
  // NAP-1: warehouse 30 + 5 + 1 − 3 = 33. Shipments: Air (ship 20 Nov 10:30 IST + 15 days = 5 Dec → Dec '26) 12 units;
  // Sea, Checked In (1 Dec + 80 days = 19 Feb → Feb '27) 20 units, 8 of them already in inbound_receiving → 12; CLOSED is
  // not kept. Sales (MCF, Cancelled and the day before the 90 days left out): today 2, yesterday 1, last 7 days (from
  // 5 Dec, inclusive) 6, 14 days 6, 30 days (from 12 Nov) 10, 90 days (from 13 Sep) 15, $150.5, this month 6.
  // Plan: ads = 15 / 90; immediate 33 + 8 + 12 + 10 = 63 → Air DoS 378; pipeline 50 + 10 + 4 = 64 → Sea DoS 384; no gaps.
  assert.deepEqual(got.rows, [
    ['NAP-1', 'https://img/nap1.jpg', 'B0NAP1', 'B0PARENT', 'Red', 'Large', 'Napkins', 50, 33, 30, 2, 5, 12, 12, 4, 6, 8, 3, 10, 4, 1, 2, 6, 6, 10, 15, 150.5, 6, 378, 0, 384, 0],
    ['MAT-1', '', 'B0MAT1', '', '', '', '', 7, 7, 7, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, '', 0, '', 0],
    ['OLD-1', 'https://img/old1.jpg', 'B0OLD1', '', '', '', '', 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, '', 0, '', 0],
  ], 'best seller first; ties in FBA, then catalog order; no amzn SKU');
  const idx = { ...got.idx };
  delete idx.cols; delete idx.at;
  assert.deepEqual(idx, { n: 1, count: 3, brand: 'SP', months: ['2026-12', '2027-02'], fbaSkus: 3, pages: 2, awdErr: '', ordersAt: 0, checkedInTrimmed: 8 });
  assert.deepEqual(Object.keys(got.idx), ['n', 'count', 'at', 'cols', 'brand', 'months', 'fbaSkus', 'pages', 'awdErr', 'ordersAt', 'checkedInTrimmed'], 'invWriteSet_\'s order');
  assert.ok(Number(got.idx.at) >= Date.parse(NOW));
  assert.ok(amz.calls.every(c => !isSpWrite(c.split(' ')[0]!, c.slice(c.indexOf(' ') + 1))), 'every call is a read');
  assert.deepEqual(res.details!.shipments, 2);
  assert.deepEqual(res.details!.awdShipments, 1);
  assert.ok(!r.logs.join('\n').includes(SIGNATURE));
});

test('the 30 / 90-day figures from a known set of orders: inclusive edges, MCF and Cancelled skipped, Pacific days', async () => {
  const amz = new StockAmazon();
  amz.data.SP!.fba = [{ sku: 'S1', total: 1 }];
  const r = stockRig(amz, NOW);
  await r.orders.replaceMonth('SP', '2026-09', [line('2026-09-12', 'S1', 1, 1), line('2026-09-13', 'S1', 2, 2.25)]);
  await r.orders.replaceMonth('SP', '2026-11', [line('2026-11-11', 'S1', 4, 4), line('2026-11-12', 'S1', 8, 8)]);
  await r.orders.replaceMonth('SP', '2026-12', [line('2026-12-12', 'S1', 16, 16.105), line('2026-12-12', 'S1', 32, 32, { mcf: true }),
    line('2026-12-12', ' S1 ', 64, 64, { status: 'CANCELLED' }), line('2026-12-12', '', 5, 5), { ...line('2026-12-12', 'S1', 0, 9) }]);
  await r.stock_('SP');
  const got = (await r.stock.get('SP'))!, c = got.idx.cols as string[], row = got.rows[0]!;
  const v = (k: string) => row[c.indexOf(k)];
  assert.equal(v('Last 30 Days'), 8 + 16, 'from today − 30 (12 Nov) inclusive');
  assert.equal(v('Last 90 Days'), 2 + 4 + 8 + 16, 'from today − 90 (13 Sep) inclusive');
  assert.equal(v('Last 90 Days $'), Math.round((2.25 + 4 + 8 + 16.105) * 100) / 100);
  assert.equal(v('Today'), 16);
  assert.equal(v('This Month'), 16);
});

test('both brands: each asks with its own login, writes only its own row; CPC has no AWD (the role is not granted) → awdErr', async () => {
  const amz = new StockAmazon(); spWorld(amz);
  amz.data.CPC!.fba = [{ sku: 'CPC-1', asin: 'B0CPC1', total: 9, ful: 9 }];
  amz.fail('/awd/2024-05-09/inventory', 403, Infinity, 'Access to requested resource is denied.');
  const r = stockRig(amz, NOW); await spTables(r);
  await r.stock_('SP');
  const before = (await r.stock.get('SP'))!.idx.at;
  const res = await r.stock_('CPC');
  const cpc = (await r.stock.get('CPC'))!;
  assert.deepEqual(cpc.rows.map(x => x[0]), ['CPC-1']);
  assert.equal(cpc.idx.brand, 'CPC');
  assert.match(String(cpc.idx.awdErr), /^SP-API 403 on \/awd\/2024-05-09\/inventory/);
  assert.match(String(res.details!.awdErr), /403/);
  assert.equal((await r.stock.get('SP'))!.idx.at, before, 'SP untouched');
  assert.ok(amz.calls.some(c => c.includes('/fba/inventory/')));
});

test('empty: FBA lists nothing for a brand that has stock → kept old; for a brand with nothing yet → the catalog / shipment SKUs are written', async () => {
  const amz = new StockAmazon(); spWorld(amz);
  const r = stockRig(amz, NOW); await spTables(r);
  await r.stock_('SP');
  const old = await r.stock.get('SP');
  amz.data.SP!.fba = [];
  const kept = await r.stock_('SP', true);
  assert.equal(kept.keptOld, true);
  assert.match(String(kept.details!.keptOld), /no FBA stock/);
  assert.deepEqual(await r.stock.get('SP'), old);
  const fresh = stockRig(new StockAmazon(), NOW);
  await fresh.catalog.replaceAll('CPC', [cat('CPC-9', { asin: 'B0CPC9' })]);
  const res = await fresh.stock_('CPC');
  assert.equal(res.keptOld, undefined);
  assert.deepEqual((await fresh.stock.get('CPC'))!.rows.map(x => x[0]), ['CPC-9'], 'as InvSync.gs: the catalog\'s SKUs with zeros');
});

test('error: an FBA page that fails 4 times fails the part and the old stock stays; an expired page token reads the list again, once', async () => {
  const amz = new StockAmazon(); spWorld(amz);
  const r = stockRig(amz, NOW); await spTables(r);
  await r.stock_('SP');
  const old = await r.stock.get('SP');
  amz.fail('/fba/inventory/v1/summaries', 500, 4, 'InternalFailure');
  await assert.rejects(r.stock_('SP', true), /^Error: FBA inventory page 1 failed 4 times — old inventory kept\. SP-API 500/);
  assert.deepEqual(await r.stock.get('SP'), old);
  // page 2's token expired: a 400 (asked once) → page 1 again → done
  const amz2 = new StockAmazon(); spWorld(amz2);
  const r2 = stockRig(amz2, NOW); await spTables(r2);
  amz2.fail('/fba/inventory/v1/summaries?details=true&granularityType=Marketplace&granularityId=ATVPDKIKX0DER&marketplaceIds=ATVPDKIKX0DER&nextToken=', 400, 1, 'InvalidInput');
  const res = await r2.stock_('SP');
  assert.equal(res.rows, 3);
  assert.equal(amz2.calls.filter(c => c.includes('/fba/inventory/') && !c.includes('nextToken')).length, 2, 'page 1 read twice');
  amz2.fail('/fba/inventory/v1/summaries?details=true&granularityType=Marketplace&granularityId=ATVPDKIKX0DER&marketplaceIds=ATVPDKIKX0DER&nextToken=', 400, 2, 'InvalidInput');
  await assert.rejects(r2.stock_('SP', true), /FBA inventory page 2 failed 4 times/, 'restarted only once');
});

test('error: a failed shipments list fails the part (Amazon\'s text); a failed item read counts as no items', async () => {
  const amz = new StockAmazon(); spWorld(amz);
  amz.fail('/fba/inbound/v0/shipments?', 503, Infinity, 'Service Unavailable');
  const r = stockRig(amz, NOW); await spTables(r);
  await assert.rejects(r.stock_('SP'), /SP-API 503 on \/fba\/inbound\/v0\/shipments/);
  assert.equal(await r.stock.get('SP'), null);
  const amz2 = new StockAmazon(); spWorld(amz2);
  amz2.fail('/fba/inbound/v0/shipments/FBA1/items', 500);
  const r2 = stockRig(amz2, NOW); await spTables(r2);
  await r2.stock_('SP');
  const got = (await r2.stock.get('SP'))!;
  assert.deepEqual(got.idx.months, ['2027-02'], 'the Air shipment\'s items were not read');
});

test('missing login: that brand\'s part fails naming the setting (never a value); the other brand works', async () => {
  const amz = new StockAmazon(); spWorld(amz);
  const r = stockRig(amz, NOW, { CPC_REFRESH_TOKEN: '' }); await spTables(r);
  await assert.rejects(r.stock_('CPC'), /^Error: the Amazon login for CPC is not set: CPC_REFRESH_TOKEN \(the droplet's environment\)$/);
  assert.equal(amz.calls.length, 0, 'nothing asked of Amazon for CPC');
  assert.equal((await r.stock_('SP')).rows, 3);
});

test('when: every 3 hours at 0, 3 … 21 o\'clock Asia/Kolkata; the same build is not written again; --full builds now', async () => {
  const amz = new StockAmazon(); spWorld(amz);
  const r = stockRig(amz, NOW); await spTables(r);
  await r.stock_('SP');
  const n = amz.calls.length;
  r.clock.t = Date.parse('2026-12-12T11:00:00Z');   // 16:30 IST: the 15:00 slot is built
  const quiet = await r.stock_('SP');
  assert.equal(amz.calls.length, n, 'nothing asked');
  assert.match(String(quiet.details!.same), /^built 2026-12-12T10:0/);
  r.clock.t = Date.parse('2026-12-12T12:31:00Z');   // 18:01 IST: the 18:00 slot is due
  const again = await r.stock_('SP');
  assert.ok(amz.calls.length > n);
  // Yesterday / Today, the plan … do not move within the day here, so the build is the same
  assert.equal(again.changed, false);
  assert.equal(again.details!.same, 'the build is the same as the stock held');
  amz.data.SP!.fba[1]!.total = 8;
  const full = await r.stock_('SP', true);
  assert.equal(full.changed, true);
  assert.equal((await r.stock.get('SP'))!.rows[1]![7], 8);
  assert.equal(slotDue(Date.parse('2026-12-12T18:29:00Z'), Date.parse('2026-12-12T15:31:00Z'), [0, 3, 6, 9, 12, 15, 18, 21]), false, '23:59 IST, built at 21:01');
  assert.equal(slotDue(Date.parse('2026-12-12T18:31:00Z'), Date.parse('2026-12-12T15:31:00Z'), [0, 3, 6, 9, 12, 15, 18, 21]), true, '00:01 IST the next day');
});

test('first-seen ship dates are kept (meta/shipseen_<B>); AWD units from the boxes when Amazon gives no SKU list; settings', async () => {
  const amz = new StockAmazon();
  amz.data.SP!.fba = [{ sku: 'A', total: 1, ir: 0 }];
  amz.data.SP!.ships = [{ id: 'FBA9', name: 'no date in this name', status: 'WORKING', items: [{ sku: 'A', qty: 3 }] }];
  amz.data.SP!.awdShips = [{ id: 'AWD1', status: 'CREATED', boxes: [{ count: 2, products: [{ sku: 'A', quantity: 5 }] }] }];
  const r = stockRig(amz, NOW, { AMAZON_STOCK_SETTINGS: 'air=10, sea=60,awd=x,cutoff=' });
  assert.deepEqual(r.deps.settings, { air: 10, sea: 60, awd: 7, cutoff: 20, safety: 30, growth: 0 });
  await r.stock_('SP');
  const seen = JSON.parse((await r.props.getProperty(AMAZON_STOCK_STATE))!).SP.seen;
  assert.deepEqual(Object.keys(seen).sort(), ['AWD1', 'FBA9']);
  const first = seen.FBA9;
  r.clock.t += 5 * 86_400_000;
  await r.stock_('SP', true);
  assert.equal(JSON.parse((await r.props.getProperty(AMAZON_STOCK_STATE))!).SP.seen.FBA9, first, 'the first-seen date does not move');
  // AWD1 (not STAR-): 2 boxes × 5 = 10 units, ETA = first seen + 60 days → a Rec. month; FBA9: AWD mode by name (7 days)
  const got = (await r.stock.get('SP'))!;
  assert.deepEqual(got.idx.months, ['2026-12', '2027-02']);
  assert.deepEqual(stockSettings(''), { air: 15, sea: 80, awd: 7, cutoff: 20, safety: 30, growth: 0 });
});

test('the helpers: ship date from the name (Asia/Kolkata), mode, selling month with the cutoff, the plan, idx.n', () => {
  assert.equal(new Date(shipDateFromName('X (11/20/2026 10:30)')).toISOString(), '2026-11-20T05:00:00.000Z');
  assert.equal(new Date(shipDateFromName('X (1/2/2026)')).toISOString(), '2026-01-01T18:30:00.000Z');
  assert.equal(shipDateFromName('no date'), 0);
  assert.deepEqual(['Ocean freight', 'by SEA', 'Air 1', 'Chair', 'STAR-1'].map(modeFromName), ['Sea', 'Sea', 'Air', 'AWD', 'AWD']);
  assert.equal(sellMonth(Date.parse('2026-12-20T18:00:00Z'), 20), '2026-12', 'the 20th at 23:30 IST: still this month');
  assert.equal(sellMonth(Date.parse('2026-12-20T18:31:00Z'), 20), '2027-01', '00:01 IST on the 21st: next month, over the year');
  assert.deepEqual(invPlan(0, 10, 10, [], stockSettings()), ['', 0, '', 0]);
  assert.deepEqual(invPlan(1, 30, 50, [{ day: 40, qty: 20 }, { day: 95, qty: 99 }], stockSettings()), [30, 40, 50, 90], 'runs out at day 30 → air 40; sea 90 × 1');
  assert.deepEqual(invPlan(1, 30, 200, [], stockSettings()), [30, 60, 200, 0], 'sea: (90 + 80 + 10 − 200) × 1 < 0 → 0');
  assert.equal(chunkCount([]), 1);
  assert.equal(chunkCount([['x'.repeat(400_000)], ['y'.repeat(400_000)], ['z']]), 2);
});

test('the job: STOCK_SOURCE=amazon + CATALOG_SOURCE=amazon run with NO ERP_SYNC names, end to end through the hourly copy', async () => {
  assert.ok(SOURCE_RUNNERS['stock:amazon'] && SOURCE_RUNNERS['catalog:amazon']);
  const amz = new StockAmazon(); spWorld(amz);
  amz.data.SP!.listings = [{ sku: 'NAP-1', asin: 'B0NAP1', name: 'Napkin', open: '2024-01-01 10:00:00 PST' }];
  const config = loadConfig({ LOG_LEVEL: 'silent', DATA_PROVIDER: 'memory', ...LOGINS, ORDERS_SOURCE: 'none', CATALOG_SOURCE: 'amazon', STOCK_SOURCE: 'amazon' });
  assert.equal(config.ERP_SYNC_URL, undefined);
  const s = createServices(config, { fetch: standinFetch(amz) as never, overrides: { sleep: async () => undefined } });
  await s.catalog!.replaceAll('SP', [cat('NAP-1', { asin: 'B0NAP1', parent_asin: 'B0PARENT', image_url: 'https://img/nap1.jpg', title: 'Old title' })]);
  await s.catalog!.replaceAll('CPC', [cat('CPC-1', { asin: 'B0CPC1', parent_asin: 'B0P', image_url: 'https://img/c.jpg' })]);
  amz.data.CPC!.listings = [{ sku: 'CPC-1', asin: 'B0CPC1' }];
  amz.data.CPC!.fba = [{ sku: 'CPC-1', total: 2, ful: 2 }];
  const job = erpCopyJob(s, { full: true });
  assert.ok(!('skipped' in job), JSON.stringify(job));
  const res = await job.run();
  const det = res.details as Record<string, Record<string, unknown>>;
  assert.equal(det.catalogSP!.source, 'amazon');
  assert.equal(det.stockSP!.source, 'amazon');
  assert.equal(det.stockSP!.rows, 2);
  assert.equal(det.stockCPC!.rows, 1);
  assert.equal(det.requests, 0, 'no ERP_SYNC request');
  assert.deepEqual((await s.erpStock!.get('SP'))!.rows.map(x => x[0]), ['NAP-1', 'MAT-1']);
  assert.equal((await s.catalog!.rows('SP'))[0]!.title, 'Old title', 'the old value wins');
  // with ERP_SYNC for another part, those names are still asked for
  const withErp = erpCopyJob(createServices(loadConfig({ LOG_LEVEL: 'silent', DATA_PROVIDER: 'memory', ORDERS_SOURCE: 'erp-sync', CATALOG_SOURCE: 'amazon', STOCK_SOURCE: 'amazon' })));
  assert.deepEqual('missing' in withErp ? withErp.missing : null, ['ERP_SYNC_URL', 'ERP_SYNC_TOKEN']);
});

test('ordersAt: Sellora\'s own orders pull time when there is one', async () => {
  const amz = new StockAmazon(); amz.data.CPC!.fba = [{ sku: 'C', total: 1 }];
  const r = stockRig(amz, NOW);
  await r.props.setProperty(ORDERS_AMAZON_STATE, JSON.stringify({ CPC: { lastOrd: 1765500000000 } }));
  await r.stock_('CPC');
  assert.equal((await r.stock.get('CPC'))!.idx.ordersAt, 1765500000000);
});

test('the compare (sellora erp-copy --compare): amazon built now next to what the table holds; nothing written', async () => {
  const amz = new StockAmazon(); spWorld(amz);
  amz.data.SP!.listings = [{ sku: 'NAP-1', asin: 'B0NAP1' }, { sku: 'MAT-1', asin: 'B0MAT1' }];
  const r = stockRig(amz, NOW); await spTables(r);
  await r.stock_('SP');
  const held = await r.stock.get('SP');
  amz.data.SP!.fba[0]!.total = 51;
  const props = await r.props.getProperty(AMAZON_STOCK_STATE);
  const lines = await compareSources(r.deps, 'SP', r.now, 5, 60 * 60_000);
  assert.match(lines[0]!, /^== SP stock: amazon 3 SKUs \(built now\) · held 3 SKUs/);
  assert.match(lines[1]!, /columns the same, same order/);
  assert.ok(lines.some(l => /^ {3}NAP-1: ASIN=B0NAP1 · Parent ASIN=B0PARENT · Total Stock: amazon 51 ≠ held 50 · fulfillable=30/.test(l)), lines.join('\n'));
  assert.ok(lines.some(l => /^== SP catalog: amazon 2 SKUs \(built now\) · held 2/.test(l)), lines.join('\n'));
  assert.deepEqual(await r.stock.get('SP'), held, 'nothing written');
  assert.equal(await r.props.getProperty(AMAZON_STOCK_STATE), props, 'no stock state kept');
  assert.equal(await r.props.getProperty(AMAZON_CATALOG_STATE), null, 'no catalog state kept');
});
