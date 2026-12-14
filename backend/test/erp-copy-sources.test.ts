/* The hourly copy's other sources (core/jobs/sources.ts, erp-copy.ts PartRunner): a part whose source is not erp-sync / none
 * is handed to its runner; ERP_SYNC is needed only when a part reads it; a source not built yet leaves the copy out with
 * its name. Stand-ins only (memory stores, fake runners). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig, missingFor, ERP_COPY_PART } from '../src/core/config/env.ts';
import { createServices } from '../src/core/services.ts';
import { MemoryOrdersStore } from '../src/core/db/orders.ts';
import { MemoryCatalogStore } from '../src/core/db/catalog.ts';
import { MemoryErpStockStore } from '../src/core/db/erp-stock.ts';
import { MemoryPropertyStore } from '../src/core/gas/properties.ts';
import { copyFromErp, type ErpCopyDeps, type PartRunner } from '../src/core/jobs/erp-copy.ts';
import { erpCopyJob } from '../src/core/jobs/jobs.ts';
import { SOURCE_RUNNERS } from '../src/core/jobs/sources.ts';

function deps(o: Partial<ErpCopyDeps> = {}) {
  const signals: string[] = [];
  const d: ErpCopyDeps = {
    ordersSource: 'none', catalogSource: 'none', stockSource: 'none', erp: null,
    orders: new MemoryOrdersStore(), catalog: new MemoryCatalogStore(), stock: new MemoryErpStockStore(), props: new MemoryPropertyStore(),
    tableWritten: async (t, b) => { signals.push(t + ':' + b); },
    now: () => Date.parse('2026-12-12T10:00:00Z'),
    ...o,
  };
  return { d, signals };
}

test('settings: the new source values are accepted, the default stays erp-sync, repl is not an orders source', () => {
  assert.deepEqual([loadConfig({}).ORDERS_SOURCE, loadConfig({}).CATALOG_SOURCE, loadConfig({}).STOCK_SOURCE], ['erp-sync', 'erp-sync', 'erp-sync']);
  const c = loadConfig({ ORDERS_SOURCE: 'amazon', CATALOG_SOURCE: 'repl', STOCK_SOURCE: 'amazon' });
  assert.deepEqual([c.ORDERS_SOURCE, c.CATALOG_SOURCE, c.STOCK_SOURCE], ['amazon', 'repl', 'amazon']);
  assert.throws(() => loadConfig({ ORDERS_SOURCE: 'repl' }), /ORDERS_SOURCE/);
});

test('ERP_SYNC names are needed only when a part reads ERP_SYNC', () => {
  const m = { DATA_PROVIDER: 'memory' };
  assert.deepEqual(missingFor(loadConfig({ ...m, ORDERS_SOURCE: 'amazon', CATALOG_SOURCE: 'repl', STOCK_SOURCE: 'repl' }), ERP_COPY_PART), []);
  assert.deepEqual(missingFor(loadConfig({ ...m, ORDERS_SOURCE: 'amazon' }), ERP_COPY_PART), ['ERP_SYNC_URL', 'ERP_SYNC_TOKEN'], 'catalog + stock still erp-sync');
  assert.deepEqual(missingFor(loadConfig({ ORDERS_SOURCE: 'amazon', CATALOG_SOURCE: 'none', STOCK_SOURCE: 'none' }), ERP_COPY_PART), ['SUPABASE_URL', 'SUPABASE_SERVICE_KEY'], 'the database is still needed');
});

test('another source: its runner is asked per brand (SP then CPC); rows counted, signal sent only when it changed', async () => {
  const asked: string[] = [];
  const orders: PartRunner = async (b, r) => { asked.push(b + (r.full ? ' full' : '')); return b === 'SP' ? { rows: 3, changed: true, details: { months: ['2026-12'] } } : { rows: 0 }; };
  const { d, signals } = deps({ ordersSource: 'amazon', others: { orders } });
  const res = await copyFromErp(d);
  assert.deepEqual(asked, ['SP', 'CPC']);
  assert.equal(res.rows, 3);
  assert.equal(res.keptOld, false);
  assert.deepEqual(signals, ['orders:SP']);
  assert.deepEqual(res.details?.ordersSP, { source: 'amazon', rows: 3, months: ['2026-12'] });
  assert.equal(res.details?.requests, 0, 'no ERP_SYNC request');
  await copyFromErp({ ...d, full: true });
  assert.deepEqual(asked.slice(2), ['SP full', 'CPC full']);
});

test('another source: kept old is passed on; the stock part signals erp_stock', async () => {
  const stock: PartRunner = async () => ({ rows: 1, changed: true, keptOld: true });
  const { d, signals } = deps({ stockSource: 'repl', others: { stock } });
  const res = await copyFromErp(d);
  assert.equal(res.keptOld, true);
  assert.deepEqual(signals, ['erp_stock:SP', 'erp_stock:CPC']);
});

test('another source: one part failing leaves the others; every part failing fails the run; no runner = a failed part', async () => {
  const boom: PartRunner = async () => { throw new Error('Amazon said no'); };
  const ok: PartRunner = async () => ({ rows: 2, changed: true });
  const one = deps({ ordersSource: 'amazon', catalogSource: 'repl', others: { orders: boom, catalog: ok } });
  const res = await copyFromErp(one.d);
  assert.equal(res.rows, 4);
  assert.match(String((res.details?.ordersCPC as { error: string }).error), /Amazon said no/);
  await assert.rejects(copyFromErp(deps({ ordersSource: 'amazon', others: { orders: boom } }).d), /every part failed — first: Amazon said no/);
  await assert.rejects(copyFromErp(deps({ stockSource: 'amazon' }).d), /stock source "amazon" is not built yet/);
});

test('an erp-sync part with no ERP_SYNC connection fails that part only, naming the settings', async () => {
  const ok: PartRunner = async () => ({ rows: 1, changed: true });
  const { d } = deps({ ordersSource: 'amazon', stockSource: 'erp-sync', others: { orders: ok } });
  await assert.rejects(copyFromErp(d), /ERP_SYNC_URL \/ ERP_SYNC_TOKEN are not set/, 'a settings problem stops the run, as before');
});

test('the job: a source not built yet is left out with its name; a built one needs no ERP_SYNC', () => {
  const base = { DATA_PROVIDER: 'memory' };
  const notYet = erpCopyJob(createServices(loadConfig({ ...base, ORDERS_SOURCE: 'none', CATALOG_SOURCE: 'none', STOCK_SOURCE: 'amazon' })));
  if (!SOURCE_RUNNERS['stock:amazon']) assert.deepEqual('missing' in notYet ? notYet.missing : null, ['STOCK_SOURCE=amazon (not built yet)']);
  const key = 'orders:amazon' as const;
  const had = SOURCE_RUNNERS[key];
  SOURCE_RUNNERS[key] = () => async () => ({ rows: 0 });
  try {
    const job = erpCopyJob(createServices(loadConfig({ ...base, ORDERS_SOURCE: 'amazon', CATALOG_SOURCE: 'none', STOCK_SOURCE: 'none' })));
    assert.ok(!('skipped' in job), 'runs with no ERP_SYNC_URL / ERP_SYNC_TOKEN');
    SOURCE_RUNNERS[key] = () => ({ missing: ['SP_REFRESH_TOKEN'] });
    const left = erpCopyJob(createServices(loadConfig({ ...base, ORDERS_SOURCE: 'amazon', CATALOG_SOURCE: 'none', STOCK_SOURCE: 'none' })));
    assert.deepEqual('missing' in left ? left.missing : null, ['SP_REFRESH_TOKEN']);
  } finally { if (had) SOURCE_RUNNERS[key] = had; else delete SOURCE_RUNNERS[key]; }
});

test('one deadline for the whole run: every part and brand gets the same one, 45 minutes from the start (12 hours with --full)', async () => {
  const { RUN_WORK_MS, FULL_WORK_MS } = await import('../src/core/jobs/erp-copy.ts');
  const seen: number[] = [];
  const r: PartRunner = async (_b, run) => { seen.push(run.deadline!); return { rows: 0 }; };
  const { d } = deps({ ordersSource: 'amazon', stockSource: 'repl', others: { orders: r, stock: r } });
  await copyFromErp(d);
  const t = Date.parse('2026-12-12T10:00:00Z');
  assert.deepEqual(seen, [t + RUN_WORK_MS, t + RUN_WORK_MS, t + RUN_WORK_MS, t + RUN_WORK_MS], 'SP orders, SP stock, CPC orders, CPC stock');
  assert.ok(RUN_WORK_MS < 50 * 60_000, 'inside the job\'s 50-minute lease');
  seen.length = 0;
  await copyFromErp({ ...d, full: true });
  assert.equal(seen[0], t + FULL_WORK_MS);
});
