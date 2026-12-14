/* THE REPLROWS BRIDGE (core/erp/repl.ts, core/db/repl-docs.ts, migration 0020): CATALOG_SOURCE=repl / STOCK_SOURCE=repl fill
 * sellora.catalog and sellora.erp_stock from the Replenish snapshot (repl + replrows in core.fs_docs). Normal, empty, incomplete,
 * error, both brands, a column the snapshot does not have, unchanged, keep old, and the hourly job with no ERP_SYNC names.
 * Stand-ins only (test/repl-standin.ts, memory stores). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig, missingFor, ERP_COPY_PART } from '../src/core/config/env.ts';
import { createServices } from '../src/core/services.ts';
import { MemoryCatalogStore } from '../src/core/db/catalog.ts';
import { MemoryErpStockStore } from '../src/core/db/erp-stock.ts';
import { MemoryOrdersStore } from '../src/core/db/orders.ts';
import { MemoryPropertyStore } from '../src/core/gas/properties.ts';
import { MemoryReplDocsStore, SupabaseReplDocsStore } from '../src/core/db/repl-docs.ts';
import { copyFromErp, type ErpCopyDeps } from '../src/core/jobs/erp-copy.ts';
import { erpCopyJob } from '../src/core/jobs/jobs.ts';
import { SOURCE_RUNNERS } from '../src/core/jobs/sources.ts';
import { REPL_COPY_STATE, STOCK_NOT_IN_REPL, catalogFromRepl, readRepl, replStockSet, stockFromRepl } from '../src/core/erp/repl.ts';
import { liveAmzInvFrom_ } from '../src/modules/sales/timers/amz.ts';
import { REC_COLS, REPL_AT, replDbStandIn, replRow, replStandIn, snapDocs } from './repl-standin.ts';

const NOW = Date.parse('2026-12-12T10:00:00Z');

/** The hourly copy with only the two repl parts, as erpCopyJob would build it. */
function setup(docs: MemoryReplDocsStore = replStandIn(), o: Partial<ErpCopyDeps> = {}) {
  const catalog = new MemoryCatalogStore(), stock = new MemoryErpStockStore(() => new Date(NOW)), props = new MemoryPropertyStore();
  const signals: string[] = [], warns: string[] = [];
  const log = { info: () => undefined, warn: (_o: object, m: string) => { warns.push(m); } };
  const d: ErpCopyDeps = {
    ordersSource: 'none', catalogSource: 'repl', stockSource: 'repl', erp: null,
    others: { catalog: catalogFromRepl({ docs, catalog, props, log }), stock: stockFromRepl({ docs, stock, props, log }) },
    orders: new MemoryOrdersStore(), catalog, stock, props,
    tableWritten: async (t, b) => { signals.push(t + ':' + b); },
    now: () => NOW,
    ...o,
  };
  return { d, docs, catalog, stock, props, signals, warns };
}

const col = (set: { idx: Record<string, unknown>; rows: unknown[][] }, name: string) => {
  const i = (set.idx.cols as string[]).indexOf(name);
  return i < 0 ? undefined : set.rows.map(r => r[i]);
};

test('normal (SP and CPC): the catalog and the stock come from the snapshot; signals per brand; no ERP_SYNC request', async () => {
  const t = setup();
  const res = await copyFromErp(t.d);
  assert.equal(res.keptOld, false);
  assert.equal(res.rows, 2 + 2 + 1 + 1);
  assert.deepEqual(t.signals, ['catalog:SP', 'erp_stock:SP', 'catalog:CPC', 'erp_stock:CPC']);
  assert.equal(res.details?.requests, 0);
  assert.deepEqual(res.details?.catalogSP, { source: 'repl', rows: 2, replAt: REPL_AT, n: 2 });

  const cat = await t.catalog.rows('SP');
  assert.deepEqual(cat[0], {
    sku: 'SP-DUV-Q-BLU', asin: 'B0SPDUVQBL', fnsku: null, parent_asin: 'B0PARENT01', title: null, brand_name: null,
    image_url: 'https://img.example/SP-DUV-Q-BLU.jpg', color: 'Blue', size: 'Queen', sub_category: 'Duvet Cover', updated_at: null,
    listing_type: null, parent_title: null,
  });
  assert.deepEqual(cat.map(r => r.sku), ['SP-DUV-Q-BLU', 'SP-DUV-K-RED'], 'the snapshot\'s order');
  assert.deepEqual((await t.catalog.rows('CPC')).map(r => [r.sku, r.sub_category, r.size]), [['CPC-CUR-84-WHT', 'Curtain', '84']]);

  const sp = (await t.stock.get('SP'))!;
  assert.deepEqual(sp.idx.cols, ['SKU', 'Image', 'ASIN', 'Parent ASIN', 'Color', 'Size', 'Sub-Category', 'Total Stock', 'warehouse',
    'fulfillable', 'Unsellable', ...REC_COLS, 'inbound_receiving', 'reserved_orders', 'AWD Available', 'AWD Transit', 'Last 7 Days',
    'Last 14 Days', 'Last 30 Days', 'Last 90 Days', 'Last 90 Days $', 'Air DoS', 'Air Qty', 'Sea DoS', 'Sea Qty'], 'the ERP\'s names, in the ERP\'s order');
  assert.equal(sp.idx.at, Date.parse(REPL_AT), 'idx.at in ms, as the ERP\'s');
  assert.equal(sp.idx.count, 2);
  assert.equal(sp.idx.source, 'repl');
  assert.deepEqual(col(sp, 'SKU'), ['SP-DUV-Q-BLU', 'SP-DUV-K-RED']);
  assert.deepEqual(col(sp, 'fulfillable'), [28, 0]);
  assert.deepEqual(col(sp, 'reserved_orders'), [3, 3]);
  assert.deepEqual(col(sp, "Dec '26 Rec."), [6, 6]);
  assert.deepEqual(col(sp, 'Last 90 Days $'), [1830.5, 1830.5]);
  assert.equal((await t.stock.info('SP'))!.erpAt, REPL_AT);
  const det = res.details?.stockSP as Record<string, unknown>;
  assert.deepEqual(det.leftOut, [...STOCK_NOT_IN_REPL]);
  assert.equal(det.rows, 2);
  assert.deepEqual(JSON.parse((await t.props.getProperty(REPL_COPY_STATE))!), {
    v: 1, catalog: { SP: Date.parse(REPL_AT) + '|2', CPC: Date.parse(REPL_AT) + '|1' }, stock: { SP: Date.parse(REPL_AT) + '|2', CPC: Date.parse(REPL_AT) + '|1' },
  });
});

test('the MSI reader (liveAmzInvFrom_) reads the bridge\'s stock by name: a column left out counts as nothing', async () => {
  const t = setup();
  await copyFromErp(t.d);
  const inv = liveAmzInvFrom_(await t.stock.get('SP'))!;
  assert.equal(inv.at, Date.parse(REPL_AT));
  assert.equal(inv.t.skus, 2);
  assert.equal(inv.t.total, 80);
  assert.equal(inv.t.ful, 28);
  assert.equal(inv.t.res, 0, '"reserved" is not in the snapshot: left out, read as 0');
  assert.equal(inv.t.inbound, 10, 'only inbound_receiving (inbound_working / inbound_shipped are not in the snapshot)');
  assert.deepEqual(inv.out.map((r: unknown[]) => r[0]), ['SP-DUV-K-RED'], 'out of stock and still selling');
  assert.deepEqual(inv.low.map((r: unknown[]) => [r[0], r[8]]), [['SP-DUV-Q-BLU', 12]], 'Air DoS is carried');
});

test('a field the snapshot does not carry is left OUT of cols, never filled with 0', async () => {
  const rows = [replRow('SP-A'), replRow('SP-B')].map(r => { const o = { ...r }; delete o.airDos; delete o.awdTransit; o.rec = { [REC_COLS[0]!]: 1 }; return o; });
  const got = await readRepl(new MemoryReplDocsStore().set('SP', snapDocs('SP', rows)), 'SP');
  assert.equal(got.state, 'ok');
  const set = replStockSet('SP', got as Extract<typeof got, { state: 'ok' }>);
  const cols = set.idx.cols as string[];
  for (const c of ['Air DoS', 'AWD Transit', REC_COLS[1]!, ...STOCK_NOT_IN_REPL]) assert.ok(!cols.includes(c), c + ' is not in cols');
  assert.ok(cols.includes('Air Qty') && cols.includes(REC_COLS[0]!));
  assert.equal(set.rows[0]!.length, cols.length, 'every row has exactly the columns named');
  assert.deepEqual(set.leftOut, [...STOCK_NOT_IN_REPL, REC_COLS[1]!, 'AWD Transit', 'Air DoS']);
  assert.deepEqual(set.idx.months, [REC_COLS[0]]);
  // one row without a field: the column stays, that row's cell is blank
  const mixed = [replRow('SP-A'), (() => { const o = replRow('SP-B'); delete o.airDos; return o; })()];
  const g2 = await readRepl(new MemoryReplDocsStore().set('SP', snapDocs('SP', mixed)), 'SP');
  const s2 = replStockSet('SP', g2 as Extract<typeof g2, { state: 'ok' }>);
  assert.deepEqual(col(s2, 'Air DoS'), [12, '']);
});

test('empty: no header → nothing written (a note); with old rows → kept old', async () => {
  const docs = new MemoryReplDocsStore().set('SP', snapDocs('SP', [replRow('SP-A')], { noHeader: true }));
  const t = setup(docs);
  const res = await copyFromErp(t.d);
  assert.equal(res.rows, 0);
  assert.equal(res.keptOld, false);
  assert.deepEqual(t.signals, []);
  assert.equal((res.details?.catalogSP as Record<string, unknown>).note, 'no Replenish snapshot for this brand yet');
  assert.equal(await t.stock.get('SP'), null);

  // Sellora already has rows, the snapshot answers nothing at all → kept old
  const full = setup();
  await copyFromErp(full.d);
  full.docs.set('SP', []).set('CPC', []);
  const again = await copyFromErp(full.d);
  assert.equal(again.keptOld, true);
  assert.equal(again.rows, 0);
  assert.equal((again.details?.stockSP as Record<string, unknown>).keptOld, 'no Replenish snapshot for this brand: kept');
  assert.equal((await full.catalog.rows('SP')).length, 2, 'the old catalog stays');
  assert.equal((await full.stock.get('SP'))!.rows.length, 2, 'the old stock stays');

  // a header with no rows (n = 0) while Sellora has rows → kept old too
  full.docs.set('SP', snapDocs('SP', [], { at: '2026-12-12T08:00:00.000Z' }));
  const zero = await copyFromErp(full.d);
  assert.equal((zero.details?.catalogSP as Record<string, unknown>).keptOld, 'the Replenish snapshot has no rows: kept');
  assert.equal((await full.catalog.rows('SP')).length, 2);
});

test('incomplete: a chunk missing, or n differs → nothing written, old rows kept, the reason in the details and the log', async () => {
  const rows = Array.from({ length: 5 }, (_, i) => replRow('SP-' + i));
  const t = setup(new MemoryReplDocsStore().set('SP', snapDocs('SP', rows, { chunk: 2 })));
  await copyFromErp(t.d);
  assert.equal((await t.catalog.rows('SP')).length, 5);

  t.docs.set('SP', snapDocs('SP', [...rows, replRow('SP-NEW')], { chunk: 2, drop: [1], at: '2026-12-12T09:00:00.000Z' }));
  const res = await copyFromErp(t.d);
  assert.equal(res.keptOld, true);
  assert.equal(res.rows, 0);
  assert.equal((res.details?.catalogSP as Record<string, unknown>).incomplete, 'chunk replrows/SP_1 is missing (the header names 3)');
  assert.equal((await t.catalog.rows('SP')).length, 5, 'old rows stay');
  assert.ok(t.warns.some(w => /incomplete/.test(w)));

  t.docs.set('SP', snapDocs('SP', rows, { chunk: 2, n: 7, at: '2026-12-12T09:00:00.000Z' }));
  const n = await copyFromErp(t.d);
  assert.equal((n.details?.stockSP as Record<string, unknown>).incomplete, 'the header says 7 rows, the chunks hold 5');
  assert.equal(n.keptOld, true);
  assert.equal((await t.stock.get('SP'))!.rows.length, 5);

  // incomplete and Sellora has nothing yet: not kept old, nothing written
  const fresh = setup(new MemoryReplDocsStore().set('SP', snapDocs('SP', rows, { chunk: 2, chunks: 4 })));
  const f = await copyFromErp(fresh.d);
  assert.equal(f.keptOld, false);
  assert.equal((f.details?.catalogSP as Record<string, unknown>).incomplete, 'chunk replrows/SP_3 is missing (the header names 4)');
  assert.equal(await fresh.stock.get('SP'), null);
});

test('a chunk left over past the header\'s count is not read, only counted', async () => {
  const got = await readRepl(new MemoryReplDocsStore().set('SP', snapDocs('SP', [replRow('SP-A')], { extra: [1, 2] })), 'SP');
  assert.equal(got.state, 'ok');
  if (got.state !== 'ok') return;
  assert.deepEqual(got.rows.map(r => r.sku), ['SP-A']);
  assert.equal(got.extraChunks, 2);
});

test('header problems: no chunk count, no row count, a chunk without rows, a row that is not an object → incomplete', async () => {
  const st = (docs: ReturnType<typeof snapDocs>) => readRepl(new MemoryReplDocsStore().set('CPC', docs), 'CPC');
  const base = snapDocs('CPC', [replRow('CPC-A')]);
  const withHead = (v: Record<string, unknown>) => base.map(d => (d.coll === 'repl' ? { ...d, value: { ...(d.value as object), ...v } } : d));
  assert.deepEqual(await st(withHead({ chunks: 'x' })), { state: 'incomplete', why: 'the header has no chunk count (chunks)', at: REPL_AT });
  assert.deepEqual(await st(withHead({ n: null })), { state: 'incomplete', why: 'the header has no row count (n)', at: REPL_AT });
  const noRows = base.map(d => (d.coll === 'replrows' ? { ...d, value: {} } : d));
  assert.equal(((await st(noRows)) as { why: string }).why, 'chunk replrows/CPC_0 holds no rows');
  const notObj = base.map(d => (d.coll === 'replrows' ? { ...d, value: { r: [['CPC-A']] } } : d));
  assert.equal(((await st(notObj)) as { why: string }).why, 'chunk replrows/CPC_0 has a row that is not an object');
});

test('the header time: an ISO text (as core.fs_docs holds it), a number of ms, or none', async () => {
  const at = async (v: unknown) => {
    const g = await readRepl(new MemoryReplDocsStore().set('SP', snapDocs('SP', [replRow('SP-A')], { at: v })), 'SP');
    return g.state === 'ok' ? [g.at, g.atMs, g.key] : null;
  };
  assert.deepEqual(await at(REPL_AT), [REPL_AT, Date.parse(REPL_AT), Date.parse(REPL_AT) + '|1']);
  assert.deepEqual(await at(Date.parse(REPL_AT)), [REPL_AT, Date.parse(REPL_AT), Date.parse(REPL_AT) + '|1']);
  assert.deepEqual(await at(null), [null, null, '|1']);
});

test('error: the function fails → that part fails (the others go on); every part failing fails the run', async () => {
  const docs = replStandIn();
  docs.fail = 'function sellora.repl_docs(text) does not exist';
  const ok = setup(docs, { catalogSource: 'repl', stockSource: 'none', ordersSource: 'none' });
  await assert.rejects(copyFromErp(ok.d), /every part failed — first: function sellora\.repl_docs\(text\) does not exist/);
  // with the stock part from a working store, only the catalog fails
  const good = replStandIn();
  const t = setup(docs);
  t.d.others!.stock = stockFromRepl({ docs: good, stock: t.stock, props: t.props });
  const res = await copyFromErp(t.d);
  assert.match(String((res.details?.catalogSP as Record<string, unknown>).error), /does not exist/);
  assert.equal((res.details?.stockSP as Record<string, unknown>).rows, 2);
  assert.deepEqual(t.signals, ['erp_stock:SP', 'erp_stock:CPC']);
});

test('unchanged (same header.at + n) → nothing written, changed: false; a new snapshot is written; --full writes anyway', async () => {
  const t = setup();
  await copyFromErp(t.d);
  const before = (await t.stock.info('SP'))!;
  let replaced = 0, catalogWrites = 0;
  const replace = t.stock.replace.bind(t.stock), replaceAll = t.catalog.replaceAll.bind(t.catalog);
  t.stock.replace = async (...a) => { replaced++; return replace(...a); };
  t.catalog.replaceAll = async (...a) => { catalogWrites++; return replaceAll(...a); };
  t.signals.length = 0;

  const same = await copyFromErp(t.d);
  assert.equal(same.rows, 0);
  assert.deepEqual(t.signals, [], 'no signal: nothing changed');
  assert.equal(replaced + catalogWrites, 0, 'nothing written');
  assert.equal((same.details?.catalogSP as Record<string, unknown>).same, true);
  assert.equal((same.details?.stockCPC as Record<string, unknown>).same, true);
  assert.deepEqual(await t.stock.info('SP'), before);

  // the snapshot was rebuilt (a new at): written again, only that brand
  t.docs.set('SP', snapDocs('SP', [replRow('SP-DUV-Q-BLU', { fulfillable: 99 })], { at: '2026-12-12T09:30:00.000Z' }));
  const moved = await copyFromErp(t.d);
  assert.equal(moved.rows, 2);
  assert.deepEqual(t.signals, ['catalog:SP', 'erp_stock:SP']);
  assert.deepEqual(col((await t.stock.get('SP'))!, 'fulfillable'), [99]);

  // --full: everything again
  t.signals.length = 0;
  const full = await copyFromErp({ ...t.d, full: true });
  assert.equal(full.rows, 1 + 1 + 1 + 1);
  assert.deepEqual(t.signals, ['catalog:SP', 'erp_stock:SP', 'catalog:CPC', 'erp_stock:CPC']);

  // the same key, but Sellora's rows are gone → written again
  t.signals.length = 0;
  await t.catalog.replaceAll('CPC', []);
  await copyFromErp(t.d);
  assert.deepEqual(t.signals, ['catalog:CPC']);
});

test('the catalog: empty SKUs dropped, a repeated SKU kept once (the last), as the ERP copy does', async () => {
  const rows = [replRow('SP-A', { color: 'first' }), replRow(''), replRow('SP-A', { color: 'last' }), replRow('SP-B')];
  const t = setup(new MemoryReplDocsStore().set('SP', snapDocs('SP', rows)), { stockSource: 'none' });
  const res = await copyFromErp(t.d);
  assert.deepEqual((await t.catalog.rows('SP')).map(r => [r.sku, r.color]), [['SP-A', 'last'], ['SP-B', 'Blue']]);
  assert.equal((res.details?.catalogSP as Record<string, unknown>).dropped, 2);
});

test('the store on Supabase: calls sellora.repl_docs with the brand; a JSON text value is read; an error throws with the brand', async () => {
  const docs = snapDocs('SP', [replRow('SP-A')]);
  const sb = replDbStandIn({ SP: docs });
  const got = await new SupabaseReplDocsStore(sb.db).docs('SP');
  assert.deepEqual(sb.calls, [{ fn: 'repl_docs', args: { p_brand: 'SP' } }]);
  assert.deepEqual(got, docs);
  assert.deepEqual(await new SupabaseReplDocsStore(sb.db).docs('CPC'), [], 'no documents for CPC');
  const text = replDbStandIn({ SP: docs }, { asText: true });
  assert.deepEqual(await new SupabaseReplDocsStore(text.db).docs('SP'), docs);
  await assert.rejects(new SupabaseReplDocsStore(replDbStandIn({}, { fail: 'permission denied for function repl_docs' }).db).docs('CPC'),
    /repl_docs CPC: permission denied for function repl_docs/);
  await assert.rejects(new SupabaseReplDocsStore(sb.db).docs('' as 'SP'), /not a brand/, 'a missing brand is refused before any call');
  await assert.rejects(new MemoryReplDocsStore().docs(undefined as unknown as 'SP'), /not a brand/);
  assert.equal(sb.calls.length, 2);
});

test('the job: CATALOG_SOURCE=repl + STOCK_SOURCE=repl run with NO ERP_SYNC names; without the database it is left out naming SUPABASE_*', async () => {
  assert.equal(typeof SOURCE_RUNNERS['catalog:repl'], 'function');
  assert.equal(typeof SOURCE_RUNNERS['stock:repl'], 'function');
  const env = { DATA_PROVIDER: 'memory', ORDERS_SOURCE: 'none', CATALOG_SOURCE: 'repl', STOCK_SOURCE: 'repl' };
  assert.deepEqual(missingFor(loadConfig(env), ERP_COPY_PART), []);
  const replDocs = replStandIn();
  const s = createServices(loadConfig(env), { overrides: { replDocs } });
  const job = erpCopyJob(s);
  assert.ok(!('skipped' in job), 'not left out: ' + JSON.stringify(job));
  if ('skipped' in job) return;
  const res = await job.run();
  assert.equal(res.rows, 6);
  assert.deepEqual((await s.catalog!.rows('CPC')).map(r => r.sku), ['CPC-CUR-84-WHT']);
  assert.equal((await s.erpStock!.get('SP'))!.rows.length, 2);
  assert.ok(await s.props!.getProperty(REPL_COPY_STATE));
  assert.equal(replDocs.reads, 4, 'one read per part and brand');

  const noDb = erpCopyJob(createServices(loadConfig({ ...env, DATA_PROVIDER: 'supabase' })));
  assert.deepEqual('skipped' in noDb ? noDb.missing : null, ['SUPABASE_URL', 'SUPABASE_SERVICE_KEY']);
  const onlyStock = erpCopyJob(createServices(loadConfig({ ...env, DATA_PROVIDER: 'supabase', CATALOG_SOURCE: 'none' })));
  assert.deepEqual('skipped' in onlyStock ? onlyStock.missing : null, ['SUPABASE_URL', 'SUPABASE_SERVICE_KEY']);
});
