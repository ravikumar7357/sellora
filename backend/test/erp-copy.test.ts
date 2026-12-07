/* Batch 2 — the orders + catalog copy from the ERP (core/jobs/erp-copy.ts) and the bookOpen_ reader (core/data/books.ts).
 * Stand-ins only: the ERP is test/erp-standin.ts (core.fs_docs in memory), Sellora's tables are the memory stores or the
 * Supabase stand-in. Both brands, an empty source, errors, keep-old, only-what-changed, paging, TIMERS. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from '../src/core/config/env.ts';
import { createServices } from '../src/core/services.ts';
import { MemoryOrdersStore, SupabaseOrdersStore, type OrdersTable } from '../src/core/db/orders.ts';
import { MemoryCatalogStore, SupabaseCatalogStore, type CatalogTable } from '../src/core/db/catalog.ts';
import { MemoryPropertyStore } from '../src/core/gas/properties.ts';
import { MemoryJobRunLog } from '../src/core/jobs/runner.ts';
import { Scheduler } from '../src/core/jobs/scheduler.ts';
import { coreJobs, erpCopyJob } from '../src/core/jobs/jobs.ts';
import { copyFromErp, ERP_COPY_STATE, catalogForTable, type ErpCopyDeps } from '../src/core/jobs/erp-copy.ts';
import { ErpDocs, docJson } from '../src/core/erp/fs-docs.ts';
import { orderLine } from '../src/core/erp/inventory.ts';
import { CPC_SHEET_ID, ORDERS_DATA_IDS, RIDHI_SHEET_ID, openBooks, toMs_ } from '../src/core/data/books.ts';
import { ERP_KEY, ERP_URL, erpCat, erpOrder, erpStandIn, type Shape } from './erp-standin.ts';
import { supabaseStandIn } from './supabase-standin.ts';

const same = (a: unknown, b: unknown, m?: string) => assert.equal(JSON.stringify(a), JSON.stringify(b), m);

/** The ERP as it stands on a normal day: Ridhi with two months and a catalog with hand edits; CPC with one month. */
function normalErp(shape?: Shape) {
  const e = erpStandIn(shape ? { shape } : {});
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
  return e;
}

function deps(e: ReturnType<typeof erpStandIn>, o: Partial<ErpCopyDeps> = {}) {
  const signals: string[] = [];
  const d: ErpCopyDeps = {
    ordersSource: 'erp-supabase', catalogSource: 'erp-supabase',
    erp: new ErpDocs(ERP_URL, ERP_KEY, { fetch: e.fetch }),
    orders: new MemoryOrdersStore(), catalog: new MemoryCatalogStore(), props: new MemoryPropertyStore(),
    tableWritten: async (t, b) => { signals.push(t + ':' + b); },
    ...o,
  };
  return { d, signals };
}

/* ================================ reading the ERP ================================ */

test('the ERP documents: the value as plain fields, Firestore typed fields or wrapped in fields — all read the same', async () => {
  for (const shape of ['plain', 'typed', 'fields'] as const) {
    const e = normalErp(shape);
    const got = await new ErpDocs(ERP_URL, ERP_KEY, { fetch: e.fetch }).get('idx', ['ord_SP', 'nope']);
    same([...got.keys()], ['ord_SP'], shape);
    same((got.get('ord_SP')!.json as { months: unknown }).months, { '2026-11': 1, '2026-12': 4 }, shape);
  }
  assert.equal(docJson(null, 'x'), null);
  assert.equal(docJson({ at: 1 }, 'x'), null, 'no json → null, as invGet_');
  assert.throws(() => docJson({ json: '{bad' }, 'idx/x'), /idx\/x: "json" is not JSON/);
  assert.throws(() => docJson({ json: 5 }, 'idx/x'), /neither text nor a Firestore string/);
  assert.throws(() => new ErpDocs('', 'k'), /needs ERP_SUPABASE_URL and ERP_SUPABASE_KEY/);
});

test('an ERP order row → an order line, as FriBooks.gs reads it: MCF only when 1; Date kept as the day; units whole', () => {
  same(orderLine(['111-1', '2026-11-30T23:10:00-08:00', '2026-11-30', 'NAP-1', 'B0NAP00001', '2', '20.5', 'Shipped', 'Amazon.com', 1]),
    { order_id: '111-1', purchased_at: '2026-12-01T07:10:00.000Z', day_pt: '2026-11-30', sku: 'NAP-1', asin: 'B0NAP00001', units: 2, revenue: 20.5, status: 'Shipped', channel: 'Amazon.com', mcf: true });
  same(orderLine([null, 'not a time', '2026-02-30', null, '', 'x', null, '', '', '1']),
    { order_id: '', purchased_at: null, day_pt: null, sku: '', asin: null, units: 0, revenue: 0, status: null, channel: null, mcf: false });
  same(orderLine(['1', '', '2026-12-01', 'S', 'A', 2.6, 1, 'S', 'C', 0]).units, 3);
});

/* ================================ the copy ================================ */

test('first copy, both brands: every month in the ERP\'s order, the catalog with the hand edits on top; signals; the change keys kept', async () => {
  const e = normalErp();
  const { d, signals } = deps(e);
  const r = await copyFromErp(d);
  same([r.rows, r.keptOld], [11, false]);   // orders: SP 5, CPC 1; catalog: SP 4, CPC 1
  const o = d.orders as MemoryOrdersStore;
  same(await o.monthCounts('SP'), { '2026-11': 1, '2026-12': 4 });
  same((await o.monthRows('SP', '2026-12', 0, 9)).map(x => [x.order_id, x.sku, x.mcf, x.status]),
    [['112-1', 'NAP-1', false, 'Shipped'], ['112-1', 'NAP-2', false, 'Shipped'], ['112-2', 'NAP-1', true, 'Shipped'], ['112-3', 'MAT-1', false, 'Cancelled']]);
  same(await o.monthCounts('CPC'), { '2026-12': 1 });
  const cat = await (d.catalog as MemoryCatalogStore).rows('SP');
  same(cat.map(c => [c.sku, c.parent_asin, c.color, c.size, c.sub_category]),
    [['NAP-1', 'B0PARENT01', 'Blue', null, null], ['NAP-2', null, 'Red', null, 'Napkins'], ['MAT-1', null, null, '2x3', null], ['OLD-1', null, null, null, null]]);
  same([cat[0]!.updated_at, cat[0]!.fnsku, cat[0]!.listing_type, cat[0]!.brand_name], ['2025-12-01T00:00:00.000Z', 'X00NAP-1', 'Old', 'Ridhi']);
  same(signals, ['orders:SP', 'catalog:SP', 'orders:CPC', 'catalog:CPC']);
  const st = JSON.parse((await d.props.getProperty(ERP_COPY_STATE))!);
  same([Object.keys(st.orders.SP), Object.keys(st.orders.CPC), typeof st.catalog.SP], [['2026-11', '2026-12'], ['2026-12'], 'string']);
  same((r.details as Record<string, { copied?: string[] }>).ordersSP!.copied, ['2026-11', '2026-12']);
  assert.equal(e.refused.length, 0);
});

test('every hour, only what changed: nothing new → no chunk read, nothing written, no signal; one month rewritten → only that month', async () => {
  const e = normalErp();
  const { d, signals } = deps(e);
  await copyFromErp(d);
  signals.length = 0; e.requests.length = 0;
  const again = await copyFromErp(d);
  same([again.rows, signals], [0, []]);
  assert.ok(!e.read().some(p => p.startsWith('ord/') || p.startsWith('cat/')), 'only index documents read: ' + e.read().join(' '));
  // the ERP rewrites December for Ridhi (a new order) — November is not read again
  e.orders('SP', { '2026-12': [erpOrder('112-1', '2026-12-01', 'NAP-1', 'B0NAP00001'), erpOrder('112-9', '2026-12-06', 'NAP-2', 'B0NAP00002')] }, { counts: { '2026-11': 1, '2026-12': 2 } });
  e.put('idx/ord_SP', { months: { '2026-11': 1, '2026-12': 2 }, at: 1 });
  e.requests.length = 0;
  const r = await copyFromErp(d);
  same([r.rows, signals], [2, ['orders:SP']]);
  same(e.read().filter(p => p.startsWith('ord/')), ['ord/SP_2026-12_0']);
  same(await d.orders.monthCounts('SP'), { '2026-11': 1, '2026-12': 2 });
  // a hand edit in the ERP app → the catalog is copied again
  e.put('catedit/SP', { 'NAP-1': { color: 'Teal' } });
  const c = await copyFromErp(d);
  same([c.rows, signals.slice(-1)], [4, ['catalog:SP']]);
  same((await d.catalog.rows('SP'))[0]!.color, 'Teal');
  // --full copies everything again
  const f = await copyFromErp({ ...d, full: true });
  same(f.rows, 3 + 1 + 4 + 1);   // orders SP 3 (Nov 1 + Dec 2), CPC 1; catalog SP 4, CPC 1
});

test('FriBooks.gs rules: only months with rows; a month padded with blank rows or cut to the summary\'s count', async () => {
  const e = erpStandIn();
  e.orders('SP', { '2026-10': [], '2026-11': [erpOrder('1', '2026-11-01', 'A', 'B0A0000001')], '2026-12': [erpOrder('2', '2026-12-01', 'B', 'B0B0000001'), erpOrder('3', '2026-12-02', 'C', 'B0C0000001')] },
    { counts: { '2026-10': 0, '2026-11': 3, '2026-12': 1 } });
  const { d } = deps(e, { catalogSource: 'none' });
  await copyFromErp(d);
  same(await d.orders.monthCounts('SP'), { '2026-11': 3, '2026-12': 1 });
  same((await d.orders.monthRows('SP', '2026-11', 0, 3)).map(r => [r.order_id, r.sku, r.units, r.mcf]), [['1', 'A', 1, false], ['', '', 0, null], ['', '', 0, null]]);
  same((await d.orders.monthRows('SP', '2026-12', 0, 3)).map(r => r.order_id), ['2']);
});

test('keep old if empty: the ERP losing a brand\'s orders or catalog keeps Sellora\'s rows (kept_old); a brand never copied just says so', async () => {
  const e = normalErp();
  const { d, signals } = deps(e);
  await copyFromErp(d);
  signals.length = 0;
  e.drop('idx/ord_SP'); e.drop('idx/cat_CPC');
  const r = await copyFromErp(d);
  same([r.keptOld, r.rows, signals], [true, 0, []]);
  same(await d.orders.monthCounts('SP'), { '2026-11': 1, '2026-12': 4 });
  same((await d.catalog.rows('CPC')).length, 1);
  const det = r.details as Record<string, Record<string, unknown>>;
  same([det.ordersSP!.keptOld, det.catalogCPC!.keptOld], [['(no orders summary in the ERP: every month kept)'], 'no catalog in the ERP: kept']);
  // an empty month that Sellora has rows for is kept; an empty catalog too
  e.put('idx/ord_SP', { months: { '2026-11': 1, '2026-12': 4 }, at: 9 });
  e.writeSet('ord', 'SP_2026-12', 'ord_SP_2026-12', [], {});
  e.put('idx/ord_SP', { months: { '2026-11': 1, '2026-12': 0 }, at: 10 });
  const r2 = await copyFromErp(d);
  same([r2.keptOld, await d.orders.monthCounts('SP')], [true, { '2026-11': 1, '2026-12': 4 }]);   // kept_old: CPC's catalog is still missing
  same((r2.details as Record<string, Record<string, unknown>>).ordersSP!.notInErp, ['2026-12']);
  e.catalog('SP', []);
  const r3 = await copyFromErp(d);
  same([r3.keptOld, (await d.catalog.rows('SP')).length], [true, 4]);
  // a brand the ERP has nothing for, never copied: nothing to keep
  const fresh = deps(erpStandIn());
  const r4 = await copyFromErp(fresh.d);
  same([r4.rows, r4.keptOld, (r4.details as Record<string, Record<string, unknown>>).ordersCPC!.note], [0, false, 'the ERP has no orders for this brand yet']);
});

test('half-written in the ERP (a chunk missing, or gone): that month / catalog is kept and tried again next hour', async () => {
  const e = normalErp();
  const { d } = deps(e);
  await copyFromErp(d);
  e.orders('SP', { '2026-12': [1, 2, 3, 4, 5].map(i => erpOrder('9-' + i, '2026-12-06', 'S' + i, 'B0S000000' + i)) }, { counts: { '2026-11': 1, '2026-12': 5 } });
  e.put('idx/ord_SP', { months: { '2026-11': 1, '2026-12': 5 }, at: 2 });
  e.gone('ord/SP_2026-12_1');                       // the second chunk is marked gone in the mirror
  const r = await copyFromErp(d);
  same([r.keptOld, (r.details as Record<string, Record<string, unknown>>).ordersSP!.incomplete], [true, ['2026-12']]);
  same(await d.orders.monthCounts('SP'), { '2026-11': 1, '2026-12': 4 }, 'the old December stays');
  e.put('ord/SP_2026-12_1', [erpOrder('9-4', '2026-12-06', 'S4', 'B0S0000004'), erpOrder('9-5', '2026-12-06', 'S5', 'B0S0000005')]);
  const r2 = await copyFromErp(d);
  same([r2.keptOld, await d.orders.monthCounts('SP')], [false, { '2026-11': 1, '2026-12': 5 }]);
  // a catalog chunk missing
  e.catalog('CPC', [erpCat('C1', 'B0C0000001'), erpCat('C2', 'B0C0000002'), erpCat('C3', 'B0C0000003'), erpCat('C4', 'B0C0000004')]);
  e.drop('cat/CPC_1');
  const r3 = await copyFromErp(d);
  same([(r3.details as Record<string, Record<string, unknown>>).catalogCPC!.incomplete, (await d.catalog.rows('CPC')).length], [true, 1]);
});

test('errors: the ERP down for everything fails the run (no key in the error); one part failing does not stop the others', async () => {
  const e = normalErp();
  const { d } = deps(e);
  e.fail(500);
  await assert.rejects(copyFromErp(d), (err: Error) => /every part failed — first: the ERP database answered 500/.test(err.message) && !err.message.includes(ERP_KEY));
  e.fail(null);
  // Sellora's orders table refusing: orders fail, the catalog is still copied
  const broken: OrdersTable = { monthCounts: async () => ({}), monthRows: async () => [], replaceMonth: async () => { throw new Error('orders_replace_month SP 2026-11: permission denied'); } };
  const { d: d2, signals } = deps(e, { orders: broken });
  const r = await copyFromErp(d2);
  same([(r.details as Record<string, Record<string, unknown>>).ordersSP!.error, signals], ['orders_replace_month SP 2026-11: permission denied', ['catalog:SP', 'catalog:CPC']]);
  // a wrong key: refused, named without the key
  const bad = new ErpDocs(ERP_URL, 'wrong-key', { fetch: e.fetch });
  await assert.rejects(copyFromErp({ ...d, erp: bad }), (err: Error) => /401/.test(err.message) && !err.message.includes('wrong-key'));
});

test('ORDERS_SOURCE / CATALOG_SOURCE = none: that part is not copied (and not read)', async () => {
  const e = normalErp();
  const { d } = deps(e, { ordersSource: 'none' });
  await copyFromErp(d);
  same([await d.orders.monthCounts('SP'), (await d.catalog.rows('SP')).length], [{}, 4]);
  assert.ok(!e.read().some(p => p.startsWith('ord/') || p.startsWith('idx/ord_')));
  const { d: d2 } = deps(e, { catalogSource: 'none' });
  await copyFromErp(d2);
  same([(await d2.catalog.rows('SP')).length, (await d2.orders.monthCounts('CPC'))['2026-12']], [0, 1]);
});

test('the catalog as the table holds it: no empty SKU, a repeated SKU once (the last row, as SalesAnalysis / InventoryAge read it)', () => {
  const l = (sku: string, color: string) => ({ sku, asin: null, fnsku: null, parent_asin: null, title: null, brand_name: null, image_url: null, color, size: null, sub_category: null, updated_at: null, listing_type: null, parent_title: null });
  const r = catalogForTable([l('A', '1'), l('', 'x'), l('B', '2'), l('A', '3')]);
  same([r.rows.map(x => x.sku + x.color), r.dropped], [['B2', 'A3'], 2]);
});

/* ================================ the job, TIMERS, the npm command's job ================================ */

test('the job: one job_runs row, signals table:orders / table:catalog; planned every hour only with TIMERS=1; missing names → left out', async () => {
  const e = normalErp();
  const env = { LOG_LEVEL: 'silent', DATA_PROVIDER: 'memory', ERP_SUPABASE_URL: ERP_URL, ERP_SUPABASE_KEY: ERP_KEY };
  const s2 = createServices(loadConfig(env), { fetch: e.fetch as never });
  const job = erpCopyJob(s2);
  assert.ok(!('skipped' in job), JSON.stringify(job));
  same([job.name, job.schedule], ['erpCopy', { everyHours: 1 }]);
  const run = await s2.runner.runJob(job.name, job.run, job);
  same([run.status, run.rows], ['ok', 11]);
  const runs = [...(s2.jobLog as MemoryJobRunLog).runs.values()];
  same(runs.map(r => [r.job, r.status, r.rows]), [['erpCopy', 'ok', 11]]);
  const topics = (await s2.live.since(new Date(0), 100)).map(c => c.topic + ':' + c.brand);
  for (const t of ['table:orders:SP', 'table:catalog:SP', 'table:orders:CPC', 'table:catalog:CPC', 'job:erpCopy:null']) assert.ok(topics.includes(t), t + ' in ' + topics.join(' '));
  // TIMERS = 0: nothing planned; TIMERS = 1: planned at the next hh:00
  const { jobs } = coreJobs(s2);
  assert.ok(jobs.some(j => j.name === 'erpCopy'));
  const offSched = new Scheduler({ runner: s2.runner, tz: 'Asia/Kolkata', timersOn: false, setTimer: () => { throw new Error('no timer with TIMERS=0'); } });
  assert.equal(offSched.start(jobs), 0);
  const timers: number[] = [];
  const on = new Scheduler({ runner: s2.runner, tz: 'Asia/Kolkata', timersOn: true, now: () => new Date('2026-12-07T10:20:00Z'), setTimer: (_f, ms) => { timers.push(ms); return 1; }, clearTimer: () => undefined });
  on.start(jobs.filter(j => j.name === 'erpCopy'));
  same(on.planned.get('erpCopy')!.toISOString(), '2026-12-07T10:30:00.000Z');   // 16:00 in India = 10:30 UTC
  on.stop();
  // both sources none → left out; no ERP settings → left out with the names
  same(erpCopyJob(createServices(loadConfig({ ...env, ORDERS_SOURCE: 'none', CATALOG_SOURCE: 'none' }))), { skipped: 'erpCopy', missing: ['(ORDERS_SOURCE and CATALOG_SOURCE are both none)'] });
  same(erpCopyJob(createServices(loadConfig({ LOG_LEVEL: 'silent', SUPABASE_URL: 'https://x.supabase.co', SUPABASE_SERVICE_KEY: 'k' }))), { skipped: 'erpCopy', missing: ['ERP_SUPABASE_URL', 'ERP_SUPABASE_KEY'] });
  same(erpCopyJob(createServices(loadConfig({ LOG_LEVEL: 'silent', ERP_SUPABASE_URL: ERP_URL, ERP_SUPABASE_KEY: ERP_KEY }))), { skipped: 'erpCopy', missing: ['SUPABASE_URL', 'SUPABASE_SERVICE_KEY'] });
  assert.throws(() => loadConfig({ ORDERS_SOURCE: 'amazon' }), /ORDERS_SOURCE/);
});

/* ================================ bookOpen_ ================================ */

async function copied(): Promise<{ orders: OrdersTable; catalog: CatalogTable }> {
  const { d } = deps(normalErp());
  await copyFromErp(d);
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
  const e = erpStandIn();
  const nov = Array.from({ length: 1200 }, (_, i) => erpOrder('N' + i, '2026-11-' + String(1 + (i % 28)).padStart(2, '0'), 'S' + i, 'B0NOV00001', 1, 1));
  const dec = Array.from({ length: 900 }, (_, i) => erpOrder('D' + i, '2026-12-0' + (1 + (i % 6)), 'T' + i, 'B0DEC00001', 2, 3));
  e.orders('CPC', { '2026-11': nov, '2026-12': dec }, { per: 400 });
  e.catalog('CPC', [erpCat('T1', 'B0DEC00001')]);
  const orders = new SupabaseOrdersStore(sb.db), catalog = new SupabaseCatalogStore(sb.db);
  const { d } = deps(e, { orders, catalog });
  const r = await copyFromErp(d);
  same(r.rows, 2101);
  const sh = (await openBooks({ orders, catalog }).bookOpen_(ORDERS_DATA_IDS[1])).getSheetByName('CPC Orders')!;
  same(sh.getLastRow(), 2101);
  const band = await sh.getRange(1100, 1, 1000, 10).getValues();   // rows 1100–2099: across the month edge, three pages
  same([band.length, band[0]![0], band[101]![0], band[102]![0], band[999]![0]], [1000, 'N1098', 'N1199', 'D0', 'D897']);
  same(sh.friFirstRow!('2026-12-01'), 1202);
  assert.equal(e.refused.length, 0);
});
