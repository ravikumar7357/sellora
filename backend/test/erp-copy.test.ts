/* The orders, catalog + stock copy from the ERP (core/jobs/erp-copy.ts) through ERP_SYNC, and the bookOpen_ reader
 * (core/data/books.ts). Stand-ins only: the ERP's endpoint is test/erp-sync-standin.ts (built to the ERP team's spec; the
 * real one is not built yet), Sellora's tables are the memory stores or the Supabase stand-in. Both brands, an empty
 * source, only-what-changed, keep-old, a missing chunk and the index re-read, a chunk newer than its index, the 12-hour
 * alert, ok:false / 401 / 429 / down / a broken answer, stock by column NAME, TIMERS, and that the token never shows. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from '../src/core/config/env.ts';
import { createServices } from '../src/core/services.ts';
import { buildServer } from '../src/server.ts';
import { MemoryOrdersStore, SupabaseOrdersStore, type OrdersTable } from '../src/core/db/orders.ts';
import { MemoryCatalogStore, SupabaseCatalogStore, type CatalogTable } from '../src/core/db/catalog.ts';
import { MemoryErpStockStore, SupabaseErpStockStore } from '../src/core/db/erp-stock.ts';
import { MemoryPropertyStore } from '../src/core/gas/properties.ts';
import { MemoryJobRunLog } from '../src/core/jobs/runner.ts';
import { Scheduler } from '../src/core/jobs/scheduler.ts';
import { coreJobs, erpCopyJob } from '../src/core/jobs/jobs.ts';
import { alertsGone } from '../src/core/jobs/alert.ts';
import { copyFromErp, ERP_COPY_STATE, catalogForTable, type ErpCopyDeps } from '../src/core/jobs/erp-copy.ts';
import { ErpSync, type ErpFetch } from '../src/core/erp/sync-docs.ts';
import { orderLine } from '../src/core/erp/inventory.ts';
import { CPC_SHEET_ID, ORDERS_DATA_IDS, RIDHI_SHEET_ID, openBooks, toMs_ } from '../src/core/data/books.ts';
import { SYNC_TOKEN, SYNC_URL, erpCat, erpOrder, erpSyncStandIn, stockCols, stockRow, type ErpSyncStandIn } from './erp-sync-standin.ts';
import { supabaseStandIn } from './supabase-standin.ts';

const same = (a: unknown, b: unknown, m?: string) => assert.equal(JSON.stringify(a), JSON.stringify(b), m);
type Det = Record<string, Record<string, unknown>>;
const HOUR = 3600_000;
const COLS = stockCols();

/** The ERP as it stands on a normal day: Ridhi with two months, a catalog with hand edits and two stock rows; CPC with one
 *  month, a one-row catalog and one stock row. */
function normalErp() {
  const e = erpSyncStandIn();
  e.orders('SP', {
    '2026-11': [erpOrder('111-1', '2026-11-30', 'NAP-1', 'B0NAP00001', 2, 20.5)],
    '2026-12': [
      erpOrder('112-1', '2026-12-01', 'NAP-1', 'B0NAP00001', 1, 10.25),
      erpOrder('112-1', '2026-12-01', 'NAP-2', 'B0NAP00002', 1, 9),          // the same order, a second line
      erpOrder('112-2', '2026-12-02', 'NAP-1', 'B0NAP00001', 3, 30, { mcf: 1, chan: 'Non-Amazon' }),
      erpOrder('112-3', '2026-12-03', 'MAT-1', 'B0MAT00001', 1, 15, { status: 'Cancelled' }),
    ],
  });
  e.orders('CPC', { '2026-12': [erpOrder('113-1', '2026-12-05', 'CPC-1', 'B0CPC00001', 4, 40)] });
  e.catalog('SP', [erpCat('NAP-1', 'B0NAP00001', { parent: 'B0PARENT01', color: 'Blue' }), erpCat('NAP-2', 'B0NAP00002'), erpCat('MAT-1', 'B0MAT00001', { size: '2x3' }),
    erpCat('OLD-1', 'B0OLD00001')], { 'NAP-2': { color: 'Red', subcat: 'Napkins', parent: '' }, 'GHOST': { color: 'Green' } });
  e.catalog('CPC', [erpCat('CPC-1', 'B0CPC00001', { brand: 'CPC' })]);
  e.stock('SP', COLS, [stockRow(COLS, { SKU: 'NAP-1', ASIN: 'B0NAP00001', 'Total Stock': 50, fulfillable: 40, 'Last 30 Days': 12 }), stockRow(COLS, { SKU: 'NAP-2', ASIN: 'B0NAP00002', fulfillable: 0, 'Last 30 Days': 3 })]);
  e.stock('CPC', COLS, [stockRow(COLS, { SKU: 'CPC-1', ASIN: 'B0CPC00001', fulfillable: 7 })]);
  return e;
}

/** What one run needs, on the test's own clock (the connection's sleep does not wait). `run()` is one hourly run: a new
 *  connection each time, as the job makes one. */
function deps(e: ErpSyncStandIn, o: Partial<ErpCopyDeps> = {}) {
  const signals: string[] = [], alerts: string[] = [];
  const logs: { level: string; o: Record<string, unknown>; msg: string }[] = [];
  const clock = { t: Date.parse('2026-12-10T06:00:00Z') };
  const link = (token = SYNC_TOKEN) => new ErpSync(SYNC_URL, token, { fetch: e.fetch as ErpFetch, now: () => clock.t, sleep: async ms => { clock.t += ms; } });
  const d: ErpCopyDeps = {
    ordersSource: 'erp-sync', catalogSource: 'erp-sync', stockSource: 'erp-sync',
    erp: link(),
    orders: new MemoryOrdersStore(), catalog: new MemoryCatalogStore(), stock: new MemoryErpStockStore(), props: new MemoryPropertyStore(),
    tableWritten: async (t, b) => { signals.push(t + ':' + b); },
    log: { info: (x, msg) => { logs.push({ level: 'info', o: x as Record<string, unknown>, msg }); }, warn: (x, msg) => { logs.push({ level: 'warn', o: x as Record<string, unknown>, msg }); } },
    alert: async (job, msg) => { alerts.push(job + ' | ' + msg); },
    now: () => clock.t,
    ...o,
  };
  const run = (extra: Partial<ErpCopyDeps> = {}) => copyFromErp({ ...d, erp: link(), ...extra });
  return { d, signals, alerts, logs, clock, run, link };
}
const ALL_SIGNALS = ['orders:SP', 'catalog:SP', 'erp_stock:SP', 'orders:CPC', 'catalog:CPC', 'erp_stock:CPC'];
/** What a quiet hour asks: one list per set per brand, and the hand edits with `since` (CPC has none: asked plainly). */
const QUIET = ['list ord SP', 'list cat SP', 'docs catedit/SP since', 'list inv SP', 'list ord CPC', 'list cat CPC', 'docs catedit/CPC', 'list inv CPC'];

/* ================================ reading the ERP ================================ */

test('an ERP order row → an order line, as FriBooks.gs reads it: MCF only when 1; Date kept as the day; units whole', () => {
  same(orderLine(['111-1', '2026-11-30T23:10:00-08:00', '2026-11-30', 'NAP-1', 'B0NAP00001', '2', '20.5', 'Shipped', 'Amazon.com', 1]),
    { order_id: '111-1', purchased_at: '2026-12-01T07:10:00.000Z', day_pt: '2026-11-30', sku: 'NAP-1', asin: 'B0NAP00001', units: 2, revenue: 20.5, status: 'Shipped', channel: 'Amazon.com', mcf: true });
  same(orderLine([null, 'not a time', '2026-02-30', null, '', 'x', null, '', '', '1']),
    { order_id: '', purchased_at: null, day_pt: null, sku: '', asin: null, units: 0, revenue: 0, status: null, channel: null, mcf: false });
  same(orderLine(['1', '', '2026-12-01', 'S', 'A', 2.6, 1, 'S', 'C', 0]).units, 3);
});

/* ================================ the copy ================================ */

test('first copy, both brands: every month in the ERP\'s order, the catalog with the hand edits on top, the stock as the ERP wrote it; signals; the change keys kept', async () => {
  const e = normalErp();
  const { d, signals, run, logs } = deps(e);
  const r = await run();
  same([r.rows, r.keptOld], [14, false]);   // orders: SP 5, CPC 1; catalog: SP 4, CPC 1; stock: SP 2, CPC 1
  const o = d.orders as MemoryOrdersStore;
  same(await o.monthCounts('SP'), { '2026-11': 1, '2026-12': 4 });
  same((await o.monthRows('SP', '2026-12', 0, 9)).map(x => [x.order_id, x.sku, x.mcf, x.status]),
    [['112-1', 'NAP-1', false, 'Shipped'], ['112-1', 'NAP-2', false, 'Shipped'], ['112-2', 'NAP-1', true, 'Shipped'], ['112-3', 'MAT-1', false, 'Cancelled']]);
  same(await o.monthCounts('CPC'), { '2026-12': 1 });
  const cat = await (d.catalog as MemoryCatalogStore).rows('SP');
  same(cat.map(c => [c.sku, c.parent_asin, c.color, c.size, c.sub_category]),
    [['NAP-1', 'B0PARENT01', 'Blue', null, null], ['NAP-2', null, 'Red', null, 'Napkins'], ['MAT-1', null, null, '2x3', null], ['OLD-1', null, null, null, null]]);
  same([cat[0]!.updated_at, cat[0]!.fnsku, cat[0]!.listing_type, cat[0]!.brand_name], ['2025-12-01T00:00:00.000Z', 'X00NAP-1', 'Old', 'Ridhi']);
  // stock: { idx, rows } exactly as invReadSet_('inv', b, 'inv_' + b) would give it
  const sp = (await d.stock.get('SP'))!;
  same([sp.idx.cols, sp.idx.n, sp.idx.count, sp.idx.brand, sp.rows], [COLS, 1, 2, 'SP', e.get('inv/SP_0')]);
  same([(await d.stock.get('CPC'))!.rows.length, (await d.stock.info('SP'))!.rows, (await d.stock.info('SP'))!.erpAt], [1, 2, new Date(Number(sp.idx.at)).toISOString()]);
  same(signals, ALL_SIGNALS);
  const st = JSON.parse((await d.props.getProperty(ERP_COPY_STATE))!);
  same([st.v, Object.keys(st.orders.SP.months), Object.keys(st.orders.CPC.months), typeof st.catalog.SP.k, st.catalog.SP.edit, st.catalog.CPC.edit, typeof st.stock.SP, st.incomplete],
    [2, ['2026-11', '2026-12'], ['2026-12'], 'string', e.docs.get('catedit/SP')!.updateTime, '', 'string', {}]);
  const det = r.details as Det;
  same([det.ordersSP!.copied, det.stockSP!.rows, det.stockSP!.bytes, det.stockSP!.big], [['2026-11', '2026-12'], 2, (await d.stock.info('SP'))!.bytes, undefined]);
  // stock: rows and bytes per brand in the log on every copy
  same(logs.filter(l => l.msg === 'erp copy: stock copied').map(l => [l.o.brand, l.o.rows, typeof l.o.bytes]), [['SP', 2, 'number'], ['CPC', 1, 'number']]);
  // the index first, then its chunks — never a chunk before its index
  const read = e.read();
  for (const p of read.filter(x => !x.startsWith('idx/') && !x.startsWith('catedit/'))) {
    const idx = 'idx/' + p.slice(0, 3) + '_' + p.slice(4).replace(/_\d+$/, '');
    assert.ok(read.indexOf(idx) >= 0 && read.indexOf(idx) < read.indexOf(p), p + ' after ' + idx);
  }
  same([e.refused, e.atOnce, det.requests], [[], 1, e.requests.length]);
});

test('every hour, only what changed: nothing new → 8 small requests, no chunk read, nothing written, no signal; one month rewritten → only that month', async () => {
  const e = normalErp();
  const { d, signals, run } = deps(e);
  await run();
  signals.length = 0; e.requests.length = 0;
  const again = await run();
  same([again.rows, again.keptOld, signals], [0, false, []]);
  same(e.calls(), QUIET);
  same(e.read(), ['catedit/SP', 'catedit/CPC'], 'no index and no chunk read');
  const det0 = again.details as Det;
  same([det0.ordersSP!.same, det0.catalogSP!.same, det0.stockSP!.same, det0.stockSP!.has, det0.requests], [2, true, true, 2, 8]);
  // the ERP rewrites December for Ridhi (a new order) — November is not read again
  e.orders('SP', { '2026-12': [erpOrder('112-1', '2026-12-01', 'NAP-1', 'B0NAP00001'), erpOrder('112-9', '2026-12-06', 'NAP-2', 'B0NAP00002')] });
  e.requests.length = 0;
  const r = await run();
  same([r.rows, signals], [2, ['orders:SP']]);
  same(e.read().filter(p => p.startsWith('ord/') || p.startsWith('idx/')), ['idx/ord_SP', 'idx/ord_SP_2026-12', 'ord/SP_2026-12_0']);
  same(await d.orders.monthCounts('SP'), { '2026-11': 1, '2026-12': 2 });
  // a hand edit in the ERP app → the catalog is copied again (the edits are in no list: `since` shows it)
  e.put('catedit/SP', { 'NAP-1': { color: 'Teal' } });
  const c = await run();
  same([c.rows, signals.slice(-1)], [4, ['catalog:SP']]);
  same((await d.catalog.rows('SP'))[0]!.color, 'Teal');
  // the catalog rebuilt, the edits untouched: their body is asked for (not sent with `since`) and still laid on top
  e.catalog('SP', [erpCat('NAP-1', 'B0NAP00001', { color: 'Blue' }), erpCat('NEW-1', 'B0NEW00001')]);
  e.requests.length = 0;
  const c2 = await run();
  same([c2.rows, (await d.catalog.rows('SP')).map(x => [x.sku, x.color])], [2, [['NAP-1', 'Teal'], ['NEW-1', null]]]);
  same(e.calls().filter(x => x.includes('catedit/SP')), ['docs catedit/SP since', 'docs catedit/SP']);
  // the stock rebuilt for CPC → only CPC's stock
  e.stock('CPC', COLS, [stockRow(COLS, { SKU: 'CPC-1', fulfillable: 9 }), stockRow(COLS, { SKU: 'CPC-2', fulfillable: 1 })]);
  signals.length = 0;
  const s = await run();
  same([s.rows, signals, (await d.stock.get('CPC'))!.rows.length], [2, ['erp_stock:CPC'], 2]);
  // quiet again
  e.requests.length = 0;
  same([(await run()).rows, e.calls()], [0, QUIET]);
  // --full copies everything again
  const f = await run({ full: true });
  same(f.rows, 3 + 1 + 2 + 1 + 2 + 2);   // orders SP 3 (Nov 1 + Dec 2), CPC 1; catalog SP 2, CPC 1; stock SP 2, CPC 2
  // a state from before ERP_SYNC (other keys, no v: 2) → everything is read once
  await d.props.setProperty(ERP_COPY_STATE, JSON.stringify({ orders: { SP: { '2026-11': 'old-key' } }, catalog: { SP: 'old-key' } }));
  same((await run()).rows, 11);
});

test('FriBooks.gs rules: only months with rows; a month padded with blank rows or cut to the summary\'s count', async () => {
  const e = erpSyncStandIn();
  e.orders('SP', { '2026-10': [], '2026-11': [erpOrder('1', '2026-11-01', 'A', 'B0A0000001')], '2026-12': [erpOrder('2', '2026-12-01', 'B', 'B0B0000001'), erpOrder('3', '2026-12-02', 'C', 'B0C0000001')] },
    { counts: { '2026-10': 0, '2026-11': 3, '2026-12': 1 } });
  const { d, run } = deps(e, { catalogSource: 'none', stockSource: 'none' });
  await run();
  same(await d.orders.monthCounts('SP'), { '2026-11': 3, '2026-12': 1 });
  same((await d.orders.monthRows('SP', '2026-11', 0, 3)).map(r => [r.order_id, r.sku, r.units, r.mcf]), [['1', 'A', 1, false], ['', '', 0, null], ['', '', 0, null]]);
  same((await d.orders.monthRows('SP', '2026-12', 0, 3)).map(r => r.order_id), ['2']);
  // the month with no rows is remembered too: the next hour is quiet
  e.requests.length = 0;
  await run();
  same(e.calls(), ['list ord SP', 'list ord CPC']);
});

test('keep old if empty: the ERP losing a brand\'s orders, catalog or stock keeps Sellora\'s rows (kept_old); a brand never copied just says so', async () => {
  const e = normalErp();
  const { d, signals, run } = deps(e);
  await run();
  signals.length = 0;
  e.drop('idx/ord_SP'); e.drop('idx/cat_CPC'); e.drop('idx/inv_SP');
  const r = await run();
  same([r.keptOld, r.rows, signals], [true, 0, []]);
  same(await d.orders.monthCounts('SP'), { '2026-11': 1, '2026-12': 4 });
  same([(await d.catalog.rows('CPC')).length, (await d.stock.get('SP'))!.rows.length], [1, 2]);
  const det = r.details as Det;
  same([det.ordersSP!.keptOld, det.catalogCPC!.keptOld, det.stockSP!.keptOld], [['(no orders summary in the ERP: every month kept)'], 'no catalog in the ERP: kept', 'no stock in the ERP: kept']);
  // a month the summary no longer counts keeps its rows (notInErp); an empty catalog and an empty stock set are kept too
  e.orders('SP', { '2026-12': [] }, { counts: { '2026-11': 1 } });
  const r2 = await run();
  same([r2.keptOld, await d.orders.monthCounts('SP')], [true, { '2026-11': 1, '2026-12': 4 }]);   // kept_old: CPC's catalog and Ridhi's stock are still missing
  same((r2.details as Det).ordersSP!.notInErp, ['2026-12']);
  e.catalog('SP', []);
  e.stock('SP', COLS, []);
  const r3 = await run();
  same([r3.keptOld, (await d.catalog.rows('SP')).length, (await d.stock.get('SP'))!.rows.length], [true, 4, 2]);
  same([(r3.details as Det).catalogSP!.keptOld, (r3.details as Det).stockSP!.keptOld], ['the ERP catalog is empty: kept', 'the ERP stock is empty: kept']);
  // a brand the ERP has nothing for, never copied: nothing to keep
  const fresh = deps(erpSyncStandIn());
  const r4 = await fresh.run();
  const d4 = r4.details as Det;
  same([r4.rows, r4.keptOld, d4.ordersCPC!.note, d4.catalogSP!.note, d4.stockSP!.note],
    [0, false, 'the ERP has no orders for this brand yet', 'the ERP has no catalog for this brand yet', 'the ERP has no stock for this brand yet']);
});

test('a chunk the index named is missing: the index is read ONCE more and the set started again; still missing → incomplete, the old copy kept, tried again next hour', async () => {
  const e = normalErp();
  const { d, run, logs } = deps(e);
  await run();
  e.orders('SP', { '2026-12': [1, 2, 3, 4, 5].map(i => erpOrder('9-' + i, '2026-12-06', 'S' + i, 'B0S000000' + i)) });
  e.drop('ord/SP_2026-12_1');                       // the second chunk is not there
  e.requests.length = 0;
  const r = await run();
  same([r.keptOld, (r.details as Det).ordersSP!.incomplete], [true, ['2026-12']]);
  same(await d.orders.monthCounts('SP'), { '2026-11': 1, '2026-12': 4 }, 'the old December stays');
  same(e.read().filter(p => p.includes('2026-12')), ['idx/ord_SP_2026-12', 'ord/SP_2026-12_0', 'ord/SP_2026-12_1', 'idx/ord_SP_2026-12', 'ord/SP_2026-12_0', 'ord/SP_2026-12_1'],
    'the index read once more, the set started again — and no third time');
  const w = logs.find(l => l.level === 'warn' && l.o.set === 'ord SP 2026-12')!;
  same([w.o.why, w.o.index, w.o.indexTime, w.o.chunk, w.o.chunkTime], ['a chunk the index named is missing', 'idx/ord_SP_2026-12', e.docs.get('idx/ord_SP_2026-12')!.updateTime, 'ord/SP_2026-12_1', null]);
  // next hour the ERP has finished: the chunk is there, the index written after it
  e.put('ord/SP_2026-12_1', [erpOrder('9-4', '2026-12-06', 'S4', 'B0S0000004'), erpOrder('9-5', '2026-12-06', 'S5', 'B0S0000005')]);
  e.touch('idx/ord_SP_2026-12');
  const r2 = await run();
  same([r2.keptOld, await d.orders.monthCounts('SP')], [false, { '2026-11': 1, '2026-12': 5 }]);
  same(JSON.parse((await d.props.getProperty(ERP_COPY_STATE))!).incomplete, {});
  // a catalog chunk missing
  e.catalog('CPC', [erpCat('C1', 'B0C0000001'), erpCat('C2', 'B0C0000002'), erpCat('C3', 'B0C0000003'), erpCat('C4', 'B0C0000004')]);
  e.drop('cat/CPC_1');
  const r3 = await run();
  same([(r3.details as Det).catalogCPC!.incomplete, (await d.catalog.rows('CPC')).length], [true, 1]);
});

test('a rebuild cut the set shorter between the index and its chunks: the missing chunk → the index re-read gives the new, shorter set → copied (not an error)', async () => {
  const e = normalErp();
  const { d, run } = deps(e);
  await run();
  // the index in the ERP still names 2 chunks; the second is already deleted. While Sellora reads, the ERP writes the new index.
  e.stock('SP', COLS, [1, 2, 3, 4].map(i => stockRow(COLS, { SKU: 'OLD-' + i })));
  e.drop('inv/SP_1');
  e.tamper(body => {
    if (Array.isArray(body.missing) && body.missing.includes('inv/SP_1')) { e.put('inv/SP_0', [stockRow(COLS, { SKU: 'NEW-1', fulfillable: 5 })]); e.put('idx/inv_SP', { n: 1, count: 1, at: 99, cols: COLS, brand: 'SP' }); }
  }, false);
  e.requests.length = 0;
  const r = await run();
  e.tamper(null);
  same([(r.details as Det).stockSP!.rows, (r.details as Det).stockSP!.incomplete, r.keptOld], [1, undefined, false]);
  same((await d.stock.get('SP'))!.rows.map(x => x[0]), ['NEW-1']);
  same(e.read().filter(p => p.includes('inv')), ['idx/inv_SP', 'inv/SP_0', 'inv/SP_1', 'idx/inv_SP', 'inv/SP_0']);
});

test('a chunk STRICTLY newer than its index = a rebuild half way: incomplete, logged with the set and both times, the old copy kept; equal times are fine', async () => {
  const e = normalErp();
  const { d, run, logs } = deps(e);
  await run();
  // stock: the ERP has written the new chunk (with a NEW column list in mind) but not yet the index
  const cols2 = stockCols(["Dec '26 Rec.", "Jan '27 Rec."]);
  e.put('inv/SP_0', [stockRow(cols2, { SKU: 'NAP-1', fulfillable: 99 })]);
  const r = await run();
  same([(r.details as Det).stockSP!.incomplete, r.keptOld, r.rows], ['a chunk is newer than its index (a rebuild is half way)', true, 0]);
  same([(await d.stock.get('SP'))!.idx.cols, (await d.stock.get('SP'))!.rows.length], [COLS, 2], 'the old columns with the old rows — never the old columns over new rows');
  const w = logs.filter(l => l.level === 'warn' && l.o.set === 'inv SP').pop()!;
  same([w.msg, w.o.index, w.o.indexTime, w.o.chunk, w.o.chunkTime],
    ['erp copy: this set is incomplete in the ERP — the old copy is kept, tried again next hour', 'idx/inv_SP', e.docs.get('idx/inv_SP')!.updateTime, 'inv/SP_0', e.docs.get('inv/SP_0')!.updateTime]);
  assert.ok(Date.parse(String(w.o.chunkTime)) > Date.parse(String(w.o.indexTime)));
  // the ERP finishes: the index is written
  e.put('idx/inv_SP', { n: 1, count: 1, at: 5, cols: cols2, brand: 'SP' });
  const r2 = await run();
  same([(r2.details as Det).stockSP!.rows, (await d.stock.get('SP'))!.idx.cols, r2.keptOld], [1, cols2, false]);
  // the same rule for an orders month and for the catalog
  e.touch('ord/SP_2026-12_0'); e.touch('cat/CPC_0');
  const r3 = await run();
  same([(r3.details as Det).ordersSP!.incomplete, (r3.details as Det).catalogCPC!.incomplete, r3.keptOld], [['2026-12'], true, true]);
  e.touch('idx/ord_SP_2026-12'); e.touch('idx/cat_CPC');
  const r4 = await run();
  same([(r4.details as Det).ordersSP!.copied, (r4.details as Det).catalogCPC!.rows, r4.keptOld], [['2026-12'], 1, false]);
  // a chunk written in the very same instant as its index is NOT newer
  e.stock('CPC', COLS, [stockRow(COLS, { SKU: 'CPC-9', fulfillable: 3 })]);
  e.docs.get('inv/CPC_0')!.updateTime = e.docs.get('idx/inv_CPC')!.updateTime;
  const r5 = await run();
  same([(r5.details as Det).stockCPC!.rows, (r5.details as Det).stockCPC!.incomplete], [1, undefined]);
});

test('the same set incomplete for more than 12 hours in a row: jobAlert_ is called ONCE; the streak ends when the set is whole again', async () => {
  const e = normalErp();
  const { run, alerts, clock, d } = deps(e);
  await run();
  e.touch('inv/SP_0');                                             // stays half-written, hour after hour
  const t0 = clock.t = Date.parse('2026-12-10T08:00:00Z');
  for (let h = 0; h <= 12; h++) { clock.t = t0 + h * HOUR; await run(); }
  same(alerts, [], 'at 12 hours and a few seconds of requests: only if MORE than 12 hours — see below');
  same(JSON.parse((await d.props.getProperty(ERP_COPY_STATE))!).incomplete['inv SP'].alerted, undefined);
  clock.t = t0 + 13 * HOUR;
  await run();
  assert.equal(alerts.length, 1);
  assert.match(alerts[0]!, /^erpCopy \| The ERP's set "inv SP" has been incomplete for more than 12 hours \(since 2026-12-10T08:00:\d\d\.\d{3}Z\): a chunk is newer than its index \(a rebuild is half way\)\. Index idx\/inv_SP at 20\S+, chunk inv\/SP_0 at 20\S+\. Sellora keeps its old copy\. Ask the ERP team\.$/);
  for (let h = 14; h <= 40; h++) { clock.t = t0 + h * HOUR; await run(); }
  assert.equal(alerts.length, 1, 'once, not every hour');
  // whole again → the streak is over; half-written again later → a new 12 hours
  e.touch('idx/inv_SP');
  clock.t = t0 + 41 * HOUR;
  await run();
  same(JSON.parse((await d.props.getProperty(ERP_COPY_STATE))!).incomplete, {});
  e.touch('inv/SP_0');
  clock.t = t0 + 42 * HOUR; await run();
  clock.t = t0 + 50 * HOUR; await run();
  assert.equal(alerts.length, 1);
  clock.t = t0 + 55 * HOUR; await run();
  assert.equal(alerts.length, 2);
  assert.ok(!alerts.join(' ').includes(SYNC_TOKEN));
});

test('stock: a row is read BY COLUMN NAME — when the months roll the columns move, and the copy carries the new names with the new rows', async () => {
  const e = normalErp();
  const { d, run } = deps(e, { ordersSource: 'none', catalogSource: 'none' });
  await run();
  const byName = async (col: string) => { const s = (await d.stock.get('SP'))!, i = (s.idx.cols as string[]).indexOf(col); return [i, s.rows[0]![i]]; };
  same([await byName('fulfillable'), await byName('Last 30 Days')], [[9, 40], [23, 12]]);
  // January arrives: one more "Rec." column, so everything after it shifts by one
  const cols2 = stockCols(["Dec '26 Rec.", "Jan '27 Rec."]);
  e.stock('SP', cols2, [stockRow(cols2, { SKU: 'NAP-1', fulfillable: 41, "Jan '27 Rec.": 500, 'Last 30 Days': 13 })]);
  await run();
  same([await byName('fulfillable'), await byName('Last 30 Days'), await byName("Jan '27 Rec.")], [[9, 41], [24, 13], [13, 500]]);
  assert.equal((await d.stock.get('SP'))!.rows[0]![23], 0, 'position 23 is another column now: a reader by position would be wrong');
  // an index with no column names, a row that is not a list, or fewer rows than it counts → incomplete, the old copy stays
  for (const [name, breakIt, why] of [
    ['no cols', () => e.put('idx/inv_SP', { n: 1, count: 1, at: 1, brand: 'SP' }), 'the index has no column names (cols)'],
    ['cols not names', () => e.put('idx/inv_SP', { n: 1, count: 1, at: 1, cols: [1, 2] }), 'the index has no column names (cols)'],
    ['count', () => e.put('idx/inv_SP', { n: 1, count: 7, at: 1, cols: cols2 }), 'the index counts 7 rows, the chunks hold 1'],
    ['a row not a list', () => { e.put('inv/SP_0', [{ SKU: 'x' }]); e.put('idx/inv_SP', { n: 1, count: 1, at: 1, cols: cols2 }); }, 'a stock row is not a list'],
  ] as const) {
    breakIt();
    const r = await run();
    same([(r.details as Det).stockSP!.incomplete, r.keptOld, (await d.stock.get('SP'))!.rows[0]![9]], [why, true, 41], name);
  }
});

test('stock: a brand\'s row over 5 MB says so (the log and the run\'s details); under it, nothing is said', async () => {
  const e = erpSyncStandIn();
  const cols = ['SKU', 'Note'];
  e.stock('SP', cols, Array.from({ length: 6 }, (_, i) => ['S' + i, 'x'.repeat(1_000_000)]), 1);   // 6 chunks of ~1 MB
  e.stock('CPC', cols, [['C1', 'small']]);
  const { d, run, logs } = deps(e, { ordersSource: 'none', catalogSource: 'none' });
  const r = await run();
  const det = r.details as Det, bytes = (await d.stock.info('SP'))!.bytes;
  assert.ok(bytes > 6_000_000 && bytes < 6_001_000, String(bytes));
  same([det.stockSP!.rows, det.stockSP!.bytes, det.stockSP!.big, det.stockCPC!.big], [6, bytes, `over 5 MB (${bytes} bytes): tell the team`, undefined]);
  same(logs.filter(l => /over 5 MB/.test(l.msg)).map(l => [l.level, l.o.brand, l.o.rows, l.o.bytes]), [['warn', 'SP', 6, bytes]]);
  same((await d.stock.get('SP'))!.rows.length, 6);
});

test('errors: the endpoint down / 500 / ok:false / 429 that does not clear fails every part → the run fails, the old copy stays, no token in the error', async () => {
  const e = normalErp();
  const { d, run } = deps(e);
  await run();
  const snap = async () => JSON.stringify([await d.orders.monthCounts('SP'), await d.catalog.rows('SP'), await d.stock.get('SP'), await d.props.getProperty(ERP_COPY_STATE)]);
  const before = await snap();
  const noToken = (re: RegExp) => (err: Error) => { assert.match(err.message, re); assert.ok(!err.message.includes(SYNC_TOKEN), err.message); return true; };
  e.fail(500);
  await assert.rejects(run(), noToken(/every part failed — first: the ERP endpoint answered 500 \(list ord SP\)/));
  e.fail(null); e.down();
  await assert.rejects(run(), noToken(/every part failed — first: the ERP endpoint did not answer \(list ord SP\): fetch failed .*\[hidden\]/));
  e.down(false); e.refuse('we could not read the store');
  await assert.rejects(run(), noToken(/every part failed — first: the ERP endpoint said no \(list ord SP\): we could not read the store/));
  e.refuse(null); e.busy(9999, '30');
  e.requests.length = 0;
  await assert.rejects(run(), noToken(/every part failed — first: the ERP endpoint says slow down \(429\)/));
  assert.ok(e.requests.length <= 6 + 6, 'the waits are bounded: ' + e.requests.length + ' requests');
  e.busy(0);
  same(await snap(), before, 'nothing changed');
  // a 429 that clears is just waited: the run is fine
  e.busy(2, '5');
  same((await run()).rows, 0);
});

test('errors: one part failing does not stop the others (a broken answer, a table refusing); a refused token stops the run at once, naming ERP_SYNC_TOKEN', async () => {
  const e = normalErp();
  // a broken answer for Ridhi's orders only: that part fails and keeps nothing new; everything else is copied
  const first = deps(e);
  e.tamper((body, path) => { if (path === 'list' && body.set === 'ord' && body.brand === 'SP') body.brand = 'CPC'; }, false);
  const r0 = await first.run();
  e.tamper(null);
  assert.match(String((r0.details as Det).ordersSP!.error), /the ERP endpoint's answer is broken \(list ord SP\): it answers for another set or brand — tell the ERP team/);
  same([first.signals, await first.d.orders.monthCounts('SP')], [ALL_SIGNALS.filter(s => s !== 'orders:SP'), {}]);
  // Sellora's orders table refusing: orders fail, the catalog and the stock are still copied
  const broken: OrdersTable = { monthCounts: async () => ({}), monthRows: async () => [], replaceMonth: async () => { throw new Error('orders_replace_month SP 2026-11: permission denied'); } };
  const { run, signals } = deps(e, { orders: broken });
  const r = await run();
  same([(r.details as Det).ordersSP!.error, signals], ['orders_replace_month SP 2026-11: permission denied', ['catalog:SP', 'erp_stock:SP', 'catalog:CPC', 'erp_stock:CPC']]);
  // a wrong token: ONE request, then the run stops — every other call would be refused too
  const bad = deps(e);
  e.requests.length = 0;
  await assert.rejects(bad.run({ erp: bad.link('a-wrong-token-value') }), (err: Error) => /refused the token \(401\): check ERP_SYNC_TOKEN/.test(err.message) && !err.message.includes('a-wrong-token-value'));
  assert.equal(e.requests.length, 1);
  same(await bad.d.orders.monthCounts('SP'), {});
});

test('ORDERS_SOURCE / CATALOG_SOURCE / STOCK_SOURCE = none: that part is not copied (and not asked for)', async () => {
  const e = normalErp();
  const a = deps(e, { ordersSource: 'none' });
  await a.run();
  same([await a.d.orders.monthCounts('SP'), (await a.d.catalog.rows('SP')).length, (await a.d.stock.get('SP'))!.rows.length], [{}, 4, 2]);
  assert.ok(!e.calls().some(c => c.includes('ord')), e.calls().join(' | '));
  e.requests.length = 0;
  const b = deps(e, { catalogSource: 'none', stockSource: 'none' });
  await b.run();
  same([(await b.d.catalog.rows('SP')).length, await b.d.stock.get('SP'), (await b.d.orders.monthCounts('CPC'))['2026-12']], [0, null, 1]);
  assert.ok(!e.calls().some(c => c.includes('cat') || c.includes('inv')), e.calls().join(' | '));
});

test('the catalog as the table holds it: no empty SKU, a repeated SKU once (the last row, as SalesAnalysis / InventoryAge read it)', () => {
  const l = (sku: string, color: string) => ({ sku, asin: null, fnsku: null, parent_asin: null, title: null, brand_name: null, image_url: null, color, size: null, sub_category: null, updated_at: null, listing_type: null, parent_title: null });
  const r = catalogForTable([l('A', '1'), l('', 'x'), l('B', '2'), l('A', '3')]);
  same([r.rows.map(x => x.sku + x.color), r.dropped], [['B2', 'A3'], 2]);
});

/* ================================ the job, TIMERS, the settings ================================ */

const ENV = { LOG_LEVEL: 'silent', DATA_PROVIDER: 'memory', ERP_SYNC_URL: SYNC_URL, ERP_SYNC_TOKEN: SYNC_TOKEN };
const noWait = { sleep: async () => undefined };

test('the job: one job_runs row, signals table:orders / catalog / erp_stock; planned every hour only with TIMERS=1; missing names → left out', async () => {
  const e = normalErp();
  const s2 = createServices(loadConfig(ENV), { fetch: e.fetch as never, overrides: noWait });
  const job = erpCopyJob(s2);
  assert.ok(!('skipped' in job), JSON.stringify(job));
  same([job.name, job.schedule], ['erpCopy', { everyHours: 1 }]);
  const run = await s2.runner.runJob(job.name, job.run, job);
  same([run.status, run.rows], ['ok', 14]);
  const runs = [...(s2.jobLog as MemoryJobRunLog).runs.values()];
  same(runs.map(r => [r.job, r.status, r.rows]), [['erpCopy', 'ok', 14]]);
  assert.ok(!JSON.stringify(runs).includes(SYNC_TOKEN), 'the job_runs row says nothing of the token');
  const topics = (await s2.live.since(new Date(0), 100)).map(c => c.topic + ':' + c.brand);
  for (const t of ['table:orders:SP', 'table:catalog:SP', 'table:erp_stock:SP', 'table:orders:CPC', 'table:catalog:CPC', 'table:erp_stock:CPC', 'job:erpCopy:null']) assert.ok(topics.includes(t), t + ' in ' + topics.join(' '));
  same((await s2.erpStock!.get('SP'))!.rows.length, 2);
  // the next run is quiet (a new connection each run), through the same job
  e.requests.length = 0;
  same([(await s2.runner.runJob(job.name, job.run, job)).rows, e.requests.length], [0, 8]);
  // TIMERS = 0: nothing planned; TIMERS = 1: planned at the next hh:00
  const { jobs } = coreJobs(s2);
  assert.ok(jobs.some(j => j.name === 'erpCopy'));
  const offSched = new Scheduler({ runner: s2.runner, tz: 'Asia/Kolkata', timersOn: false, setTimer: () => { throw new Error('no timer with TIMERS=0'); } });
  assert.equal(offSched.start(jobs), 0);
  const on = new Scheduler({ runner: s2.runner, tz: 'Asia/Kolkata', timersOn: true, now: () => new Date('2026-12-07T10:20:00Z'), setTimer: () => 1, clearTimer: () => undefined });
  on.start(jobs.filter(j => j.name === 'erpCopy'));
  same(on.planned.get('erpCopy')!.toISOString(), '2026-12-07T10:30:00.000Z');   // 16:00 in India = 10:30 UTC
  on.stop();
  // every source none → left out; no ERP settings → left out with the names
  same(erpCopyJob(createServices(loadConfig({ ...ENV, ORDERS_SOURCE: 'none', CATALOG_SOURCE: 'none', STOCK_SOURCE: 'none' }))), { skipped: 'erpCopy', missing: ['(ORDERS_SOURCE, CATALOG_SOURCE and STOCK_SOURCE are all none)'] });
  same(erpCopyJob(createServices(loadConfig({ LOG_LEVEL: 'silent', SUPABASE_URL: 'https://x.supabase.co', SUPABASE_SERVICE_KEY: 'k' }))), { skipped: 'erpCopy', missing: ['ERP_SYNC_URL', 'ERP_SYNC_TOKEN'] });
  same(erpCopyJob(createServices(loadConfig({ LOG_LEVEL: 'silent', ERP_SYNC_URL: SYNC_URL, ERP_SYNC_TOKEN: SYNC_TOKEN }))), { skipped: 'erpCopy', missing: ['SUPABASE_URL', 'SUPABASE_SERVICE_KEY'] });
  assert.throws(() => loadConfig({ ORDERS_SOURCE: 'shopify' }), /ORDERS_SOURCE/, 'an unknown source');
  assert.throws(() => loadConfig({ STOCK_SOURCE: 'erp-' + 'supabase' }), /STOCK_SOURCE/, 'the old source is gone');
  same([loadConfig({}).ORDERS_SOURCE, loadConfig({}).CATALOG_SOURCE, loadConfig({}).STOCK_SOURCE], ['erp-sync', 'erp-sync', 'erp-sync']);
});

test('the job does not wait for its alert: a mail service that does not answer holds up nothing, and the mail goes when it does', async () => {
  const e = normalErp();
  let answer: () => void = () => undefined;
  const slow = () => new Promise<void>(go => { answer = go; });
  const s = createServices(loadConfig({ ...ENV, JOB_MAILS: '1', SMTP_HOST: 'mail.standin', SMTP_USER: 'u', SMTP_PASS: 'a-long-mail-password', MAIL_FROM: 'sellora@standin.test' }),
    { fetch: e.fetch as never, mailTransport: slow, overrides: noWait });
  const job = erpCopyJob(s);
  assert.ok(!('skipped' in job));
  await s.runner.runJob(job.name, job.run, job);
  e.touch('inv/SP_0');                                             // half-written, and for 13 hours already
  await s.runner.runJob(job.name, job.run, job);
  const st = JSON.parse((await s.props!.getProperty(ERP_COPY_STATE))!);
  st.incomplete['inv SP'].since -= 13 * HOUR;
  await s.props!.setProperty(ERP_COPY_STATE, JSON.stringify(st));
  const run = await s.runner.runJob(job.name, job.run, job);
  same([run.status !== 'failed', s.jobMail.sentCount.sent], [true, 0]);
  assert.equal(JSON.parse((await s.props!.getProperty(ERP_COPY_STATE))!).incomplete['inv SP'].alerted, true);
  answer();
  await alertsGone();
  same(s.jobMail.sentCount, { logged: 0, sent: 1 });
});

test('a bad or missing ERP_SYNC_URL / ERP_SYNC_TOKEN fails ONLY the ERP copy: named (never the value) in the job list and /health; the backend starts and other routes answer', async () => {
  for (const [env, names] of [
    [{}, ['ERP_SYNC_URL', 'ERP_SYNC_TOKEN']],
    [{ ERP_SYNC_URL: 'http://erp.example/erp-sync', ERP_SYNC_TOKEN: SYNC_TOKEN }, ['ERP_SYNC_URL (set, but not usable: it must be https and end in /erp-sync)']],
    [{ ERP_SYNC_URL: 'not an address', ERP_SYNC_TOKEN: 'bad token' }, ['ERP_SYNC_URL (set, but not usable: it must be https and end in /erp-sync)', 'ERP_SYNC_TOKEN (set, but not usable: a space or a character a header cannot carry)']],
    [{ ERP_SYNC_URL: SYNC_URL }, ['ERP_SYNC_TOKEN']],
  ] as const) {
    const config = loadConfig({ LOG_LEVEL: 'silent', DATA_PROVIDER: 'memory', API_KEY: 'read-key', ...env });   // never throws for these
    const services = createServices(config, { fetch: (async () => { throw new Error('nothing may be sent'); }) as never });
    same(erpCopyJob(services), { skipped: 'erpCopy', missing: names });
    const { jobs, left } = coreJobs(services);
    same([jobs.some(j => j.name === 'erpCopy'), left.find(l => l.job === 'erpCopy')!.missing, jobs.some(j => j.name === 'jobRunsTrim')], [false, names, true]);
    const app = await buildServer(config, { services });
    const health = (await app.inject({ method: 'GET', url: '/health' })).json();
    same([health.ok, health.missing['the orders, catalog + stock copy (reads the ERP)']], [true, names]);
    assert.ok(!JSON.stringify(health).includes('erp.example') && !JSON.stringify(health).includes('bad token') && !JSON.stringify(health).includes(SYNC_TOKEN));
    const ping = await app.inject({ method: 'GET', url: '/exec?ping=1&key=read-key' });
    assert.equal(ping.statusCode, 200, 'another route still answers: ' + ping.body.slice(0, 120));
    await app.close();
  }
});

/* ================================ bookOpen_ ================================ */

async function copied(): Promise<{ orders: OrdersTable; catalog: CatalogTable }> {
  const { d, run } = deps(normalErp());
  await run();
  return { orders: d.orders, catalog: d.catalog };
}

test('bookOpen_ orders books: row 1 the header, the ERP\'s rows and row numbers, months oldest first, blank past the end, friFirstRow', async () => {
  const b = openBooks(await copied());
  const sp = await b.bookOpen_(ORDERS_DATA_IDS[0]);
  same([sp.getName(), sp.getSpreadsheetTimeZone(), sp.getSheetByName('CPC Orders'), sp.getSheets().length], ['FabriCrush Inventory · Ridhi orders', 'America/Los_Angeles', null, 1]);
  const sh = sp.getSheetByName('Orders')!;
  same([sh.getName(), sh.getLastRow(), sh.getLastColumn()], ['Orders', 6, 10]);
  const rows = await sh.getRange(1, 1, 7, 10).getValues();
  same(rows[0], ['Order ID', 'Purchase Date/Time', 'Date', 'SKU', 'ASIN', 'Units', 'Revenue', 'Order Status', 'Sales Channel', 'MCF']);
  assert.ok(rows[1]![1] instanceof Date && (rows[1]![1] as Date).toISOString() === '2026-11-30T12:00:00.000Z');
  same(rows.slice(1).map(r => [r[0], r[2], r[3], r[5], r[6], r[9]]), [
    ['111-1', '2026-11-30', 'NAP-1', 2, 20.5, 'Amazon'], ['112-1', '2026-12-01', 'NAP-1', 1, 10.25, 'Amazon'], ['112-1', '2026-12-01', 'NAP-2', 1, 9, 'Amazon'],
    ['112-2', '2026-12-02', 'NAP-1', 3, 30, 'MCF'], ['112-3', '2026-12-03', 'MAT-1', 1, 15, 'Amazon'], ['', '', '', '', '', 0, 0, '', '', ''].filter((_, i) => [0, 2, 3, 5, 6, 9].includes(i))]);
  same(await sh.getRange(3, 4, 2, 2).getValues(), [['NAP-1', 'B0NAP00001'], ['NAP-2', 'B0NAP00002']]);
  same([sh.friFirstRow!('2026-11-07'), sh.friFirstRow!('2026-12-15'), sh.friFirstRow!('2027-01-01'), sh.friFirstRow!('2020-01-01')], [2, 3, 7, 2]);
  const cpc = (await b.bookOpen_(ORDERS_DATA_IDS[1])).getSheetByName('CPC Orders')!;
  same([cpc.getLastRow(), (await cpc.getRange(2, 1, 1, 10).getValues())[0]![3]], [2, 'CPC-1']);
  assert.strictEqual(await b.bookOpen_(ORDERS_DATA_IDS[0]), sp, 'opened once (FRI_BOOK_CACHE)');
});

test('bookOpen_ main books: the Catalog tab, 13 columns, \'\' for empty, UpdatedAt as ms; unknown ids and missing stores throw', async () => {
  const b = openBooks(await copied());
  const ss = await b.bookOpen_(RIDHI_SHEET_ID);
  same([ss.getName(), ss.getSheetByName('CPC Catalog'), ss.getSheetByName('Catalog')!.getLastRow(), ss.getSheetByName('Catalog')!.getLastColumn()], ['FabriCrush Inventory · Ridhi', null, 5, 13]);
  const v = await ss.getSheetByName('Catalog')!.getRange(1, 1, 3, 13).getValues();
  same(v[0], ['SKU', 'ASIN', 'FNSKU', 'ParentASIN', 'Title', 'Brand', 'ImageURL', 'Color', 'Size', 'Sub Category', 'UpdatedAt', 'Listing Type', 'Parent Title']);
  same(v[1], ['NAP-1', 'B0NAP00001', 'X00NAP-1', 'B0PARENT01', 'Title NAP-1', 'Ridhi', '', 'Blue', '', '', 1764547200000, 'Old', '']);
  same(v[2]![7], 'Red');
  same((await (await b.bookOpen_(CPC_SHEET_ID)).getSheetByName('CPC Catalog')!.getRange(2, 1, 1, 2).getValues()), [['CPC-1', 'B0CPC00001']]);
  await assert.rejects(b.bookOpen_('1QPTz69Q128OWAm2ewe13jkciXOC9CUfkmVEJMA-iKKo'), /no spreadsheet/);
  const none = openBooks({ orders: null, catalog: null });
  await assert.rejects(none.bookOpen_(ORDERS_DATA_IDS[0]), /the orders table is not set up on this backend \(not set: SUPABASE_URL, SUPABASE_SERVICE_KEY\)/);
  await assert.rejects(none.bookOpen_(CPC_SHEET_ID), /the catalog table is not set up/);
  // empty tables (the copy has not run yet): the header only
  const empty = openBooks({ orders: new MemoryOrdersStore(), catalog: new MemoryCatalogStore() });
  same([(await empty.bookOpen_(ORDERS_DATA_IDS[0])).getSheetByName('Orders')!.getLastRow(), (await empty.bookOpen_(RIDHI_SHEET_ID)).getSheetByName('Catalog')!.getLastRow()], [1, 1]);
});

test('Research.gs toMs_: text with a day → that day (UTC midnight); a Date → its day in the script\'s time zone; nothing → 0', () => {
  same([toMs_('2026-12-01'), toMs_(''), toMs_(null), toMs_(new Date('2026-11-30T20:00:00Z'))],
    [Date.UTC(2026, 11, 1), 0, 0, Date.UTC(2026, 11, 1)]);   // 20:00 UTC = 1 Dec 01:30 in India
});

test('the Supabase path: copy into the Supabase stand-in, read back through bookOpen_ across months and past 1,000 rows (as sales30 reads)', async () => {
  const sb = supabaseStandIn();
  const e = erpSyncStandIn();
  const nov = Array.from({ length: 1200 }, (_, i) => erpOrder('N' + i, '2026-11-' + String(1 + (i % 28)).padStart(2, '0'), 'S' + i, 'B0NOV00001', 1, 1));
  const dec = Array.from({ length: 900 }, (_, i) => erpOrder('D' + i, '2026-12-0' + (1 + (i % 6)), 'T' + i, 'B0DEC00001', 2, 3));
  e.orders('CPC', { '2026-11': nov, '2026-12': dec }, { per: 400 });
  e.catalog('CPC', [erpCat('T1', 'B0DEC00001')]);
  e.stock('CPC', COLS, Array.from({ length: 7 }, (_, i) => stockRow(COLS, { SKU: 'T' + i, fulfillable: i })), 3);
  const orders = new SupabaseOrdersStore(sb.db), catalog = new SupabaseCatalogStore(sb.db), stock = new SupabaseErpStockStore(sb.db);
  const { run } = deps(e, { orders, catalog, stock });
  const r = await run();
  same(r.rows, 2101 + 7);
  same([(await stock.get('CPC'))!.idx.cols, (await stock.get('CPC'))!.rows.map(x => x[0]), (await stock.info('CPC'))!.rows, await stock.get('SP')],
    [COLS, ['T0', 'T1', 'T2', 'T3', 'T4', 'T5', 'T6'], 7, null]);
  const sh = (await openBooks({ orders, catalog }).bookOpen_(ORDERS_DATA_IDS[1])).getSheetByName('CPC Orders')!;
  same(sh.getLastRow(), 2101);
  const band = await sh.getRange(1100, 1, 1000, 10).getValues();   // rows 1100–2099: across the month edge, three pages
  same([band.length, band[0]![0], band[101]![0], band[102]![0], band[999]![0]], [1000, 'N1098', 'N1199', 'D0', 'D897']);
  same(sh.friFirstRow!('2026-12-01'), 1202);
  assert.equal(e.refused.length, 0);
});
