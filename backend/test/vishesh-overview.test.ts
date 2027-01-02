/* 2 Jan 2027 (Vishesh): hov:months — Dashboard › Overview's one prepared answer (modules/sales/overview.ts), through the real
 * door. Stand-ins only, made-up figures. The sums have their own file: vishesh-overview-calc.test.ts. */
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { MemoryCacheDocStore } from '../src/core/gas/cache-doc.ts';
import { MemoryCatalogStore } from '../src/core/db/catalog.ts';
import { allRoutes } from '../src/modules/index.ts';
import { hovForget, HOV_KEEP_MS } from '../src/modules/sales/overview.ts';
import { salesServer } from './sales-standin.ts';

const NOW = Date.parse('2026-12-08T20:00:00Z');       // 8 December, noon Pacific
const fixClock = (t: { after(f: () => void): void }) => { mock.timers.enable({ apis: ['Date'], now: NOW }); hovForget(); t.after(() => { mock.timers.reset(); hovForget(); }); };

async function stores() {
  const docs = new MemoryCacheDocStore();
  await docs.write('main', 'monthAsin', { v: 2, at: '2026-12-08T03:00:00Z', day: '2026-12-08', from: '2025-01', d: {
    SP: { skus: [['a1', 'A1'], ['a2', 'A2']], m: { '2026-11': [[0, 100, 4, 4]], '2026-12': [[0, 60, 2, 2], [1, 40, 1, 1]] }, o: { '2026-12': 3 }, ao: {} },
    CPC: { skus: [['c1', 'C1']], m: { '2026-12': [[0, 9, 1, 1]] }, o: { '2026-12': 1 }, ao: {} } } });
  await docs.write('main', 'monthAds', { at: '2026-12-07T00:00:00Z', d: { SP: { '2026-11': { sp: [['A1', 'a1', 12, 30, 1, 1, 5, 50]] } } }, files: [] });
  await docs.write('main', 'matchBiz', { at: '2026-12-08 14:00', d: { SP: { '2026-12-01': [70, 2, 2], '2026-12-02': [31, 1, 1] }, CPC: {} } });
  await docs.write('main', 'matchAds', { at: '2026-12-08 14:00', d: { SP: { '2026-12-01': { sp: [0, 0, 8], sb: [0, 0, 1], sd: [0, 0, 0.5] } } } });
  const catalog = new MemoryCatalogStore([
    { brand: 'SP', sku: 'a1', asin: 'A1', parent_asin: 'P1', title: 'Mat small', parent_title: 'Mats' },
    { brand: 'SP', sku: 'a2', asin: 'A2', parent_asin: 'P1', title: 'Mat large', parent_title: 'Mats' },
    { brand: 'CPC', sku: 'c1', asin: 'C1', parent_asin: null, title: 'The Whimsical Corner quilt' },
  ]);
  return { docs, catalog };
}

test('hov:months — normal, both brands: the months by parent, the children of the month and the one before, Amazon\'s own totals', async t => {
  fixClock(t);
  const s = await salesServer(await stores());
  const r = await s.get('route=hov:months&brand=SP&month=2026-12');
  assert.deepEqual([r.ok, r.brand, r.month, r.prev, r.cur, r.day, r.from, r.catalog], [true, 'SP', '2026-12', '2026-11', '2026-12', '2026-12-08', '2025-01', 2]);
  assert.deepEqual(r.parents, [{ k: 'P1', t: 'Mats', f: '2026-11', n: 2 }]);
  assert.deepEqual(r.m, { '2026-11': [[0, 100, 4, 4, 1, 12, 30]], '2026-12': [[0, 100, 3, 3, 2, null, null]] });
  assert.deepEqual(r.kids['2026-12'].map((k: unknown[]) => k[1]), ['A1', 'A2']);
  assert.deepEqual(r.ads, { '2026-11': ['sp'] });
  assert.deepEqual(r.orders, { '2026-12': 3 });
  assert.deepEqual(r.amz, { '2026-12': [101, 3, 2, '2026-12-02'] });
  assert.deepEqual(r.amzAds, { '2026-12': [8, 1, 0.5, 1] });
  const c = await s.get('route=hov:months&brand=CPC');                       // no month = this month, Pacific
  assert.deepEqual([c.brand, c.month], ['CPC', '2026-12']);
  assert.deepEqual(c.parents, [{ k: 'C1', t: 'The Whimsical Corner quilt', f: '2026-12', n: 1, g: 'mwc', solo: 1 }]);
  await s.app.close();
});

test('hov:months — a month with no uploaded report that lies wholly inside the nightly ad read (adsAsinDay) takes its ad figures from it', async t => {
  fixClock(t);
  const st = await stores();
  await st.docs.write('main', 'adsAsinDay', { at: '2026-12-08 10:00', from: '2026-10-25', d: { SP: { A1: { '2026-12-01': [10, 1, 2.5, 1, 9], '2026-12-07': [10, 1, 1.5, 0, 0], '2026-11-30': [1, 1, 99, 1, 99] } }, CPC: {} } });
  const s = await salesServer(st);
  const r = await s.get('route=hov:months&brand=SP&month=2026-12');
  assert.deepEqual(r.ads, { '2026-11': ['sp'], '2026-12': ['auto'] }, 'November keeps its uploaded report; December (still running) comes from the nightly read');
  assert.deepEqual(r.m['2026-12'], [[0, 100, 3, 3, 2, 4, 9]]);
  assert.deepEqual(r.m['2026-11'], [[0, 100, 4, 4, 1, 12, 30]]);
  assert.equal(r.adTo, '2026-12-07');
  await s.app.close();
});

test('hov:months — an answer is kept 5 minutes: many pages at once cost one read of the stores', async t => {
  fixClock(t);
  const st = await stores(), s = await salesServer(st);
  await s.get('route=hov:months&brand=SP&month=2026-12');
  await st.docs.write('main', 'monthAsin', { v: 2, at: 'later', day: '2026-12-08', from: '2025-01', d: { SP: { skus: [], m: {}, o: {}, ao: {} } } });
  assert.equal((await s.get('route=hov:months&brand=SP&month=2026-12')).at, '2026-12-08T03:00:00Z', 'the kept answer');
  assert.equal((await s.get('route=hov:months&brand=SP&month=2026-11')).at, 'later', 'another month is another answer');
  mock.timers.tick(HOV_KEEP_MS + 1);
  assert.equal((await s.get('route=hov:months&brand=SP&month=2026-12')).at, 'later');
  await s.app.close();
});

test('hov:months — empty, no database, and a missing or bad month', async t => {
  fixClock(t);
  for (const d of [new MemoryCacheDocStore(), null]) {
    const e = await salesServer({ docs: d, catalog: d ? new MemoryCatalogStore([]) : null });
    const r = await e.get('route=hov:months&brand=SP');
    assert.deepEqual([r.ok, r.at, r.months, r.parents, r.m, r.kids], [true, '', [], [], {}, {}]);
    await e.app.close();
  }
  const s = await salesServer(await stores());
  for (const bad of ['2026-13', 'December', '2026-1']) assert.deepEqual(await s.get('route=hov:months&month=' + bad), { ok: false, error: 'month must be YYYY-MM.' });
  assert.deepEqual(await s.get('route=hov:months&month=2024-12'), { ok: false, error: 'The months start in 2025-01.' });
  assert.deepEqual(await s.get('route=hov:months&month=2027-01'), { ok: false, error: '2027-01 has not started yet.' });
  await s.app.close();
});

test('hov:months is a registered NEW route of the sales module, and only reads', () => {
  const r = allRoutes().find(x => x.key === 'hov:months');
  assert.ok(r); assert.equal(r!.module, 'sales'); assert.match(r!.replaces, /^NEW/);
});
