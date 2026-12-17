/* 17 Dec 2026 (Vishesh): daypart:orders — when customers buy, by Pacific weekday × hour, from sellora.orders. Stand-ins only. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MemoryOrdersStore, type OrderLine } from '../src/core/db/orders.ts';
import { daypartOrders, ptOf } from '../src/modules/ads/daypart-orders.ts';
import { allRoutes } from '../src/modules/index.ts';

type R = { ok: boolean; brand: string; days: number; from: string; to: string; tz: string; o: number[][]; u: number[][]; s: number[][]; orders: number; units: number; sales: number };
// "now" = 17 Dec 2026 10:00 Pacific (18:00 UTC): the window is 1 … 16 Dec for days=16.
const NOW = () => Date.UTC(2026, 11, 17, 18, 0, 0);
const line = (id: string, at: string | null, over: Partial<OrderLine> = {}): OrderLine => ({ order_id: id, purchased_at: at, day_pt: at ? at.slice(0, 10) : null,
  sku: 'S1', asin: 'B0A', units: 1, revenue: 10, status: 'Shipped', channel: 'Amazon.com', mcf: false, ...over });

async function store() {
  const s = new MemoryOrdersStore();
  await s.replaceMonth('SP', '2026-12', [
    line('A', '2026-12-15T17:30:00Z'),                             // Tue 15 Dec 09:30 PT
    line('A', '2026-12-15T17:30:00Z', { sku: 'S2', units: 2, revenue: 25.5 }),   // same order, second line
    line('B', '2026-12-16T07:10:00Z', { units: 3, revenue: 30 }),  // Tue 15 Dec 23:10 PT (still the 15th in Pacific)
    line('C', '2026-12-15T17:59:00Z', { status: 'Cancelled' }),   // left out
    line('D', '2026-12-15T17:59:00Z', { mcf: true }),             // left out
    line('E', '2026-12-15T17:59:00Z', { channel: 'Amazon.ca' }),  // left out
    line('F', '2026-12-17T16:00:00Z'),                             // today: left out
    line('G', null),                                               // no time: skipped
    line('', null, { units: 0, revenue: 0, mcf: null }),           // padding row
  ]);
  await s.replaceMonth('SP', '2026-11', [line('H', '2026-11-30T20:00:00Z')]);   // Mon 30 Nov 12:00 PT
  await s.replaceMonth('CPC', '2026-12', [line('P', '2026-12-05T03:00:00Z', { units: 4, revenue: 40 })]);  // Fri 4 Dec 19:00 PT
  return s;
}

test('ptOf — Pacific day, weekday (0 = Sunday) and hour; null for no time', () => {
  assert.deepEqual(ptOf('2026-12-16T07:10:00Z'), { day: '2026-12-15', dow: 2, hour: 23 });
  assert.deepEqual(ptOf('2026-12-13T08:00:00Z'), { day: '2026-12-13', dow: 0, hour: 0 });
  assert.equal(ptOf(null), null);
  assert.equal(ptOf('nope'), null);
});

test('daypart:orders — normal, Ridhi: orders once per order, units and sales per line, the same exclusions as sales', async () => {
  const r = await daypartOrders(await store(), 'sp', 16, NOW) as R;
  assert.equal(r.ok, true);
  assert.deepEqual([r.brand, r.days, r.from, r.to, r.tz], ['SP', 16, '2026-12-01', '2026-12-16', 'America/Los_Angeles']);
  assert.equal(r.o[2][9], 1); assert.equal(r.u[2][9], 3); assert.equal(r.s[2][9], 35.5);
  assert.equal(r.o[2][23], 1); assert.equal(r.u[2][23], 3); assert.equal(r.s[2][23], 30);
  assert.deepEqual([r.orders, r.units, r.sales], [2, 6, 65.5]);
  assert.equal(r.o.length, 7); assert.equal(r.o[0].length, 24);
});

test('daypart:orders — the window reaches back into last month; default 30 days; at most 90', async () => {
  const s = await store();
  const r = await daypartOrders(s, 'SP', undefined, NOW) as R;
  assert.deepEqual([r.days, r.from, r.to], [30, '2026-11-17', '2026-12-16']);
  assert.equal(r.o[1][12], 1);                        // H: Mon 30 Nov noon
  assert.equal(r.orders, 3);
  assert.equal((await daypartOrders(s, 'SP', 500, NOW) as R).days, 90);
});

test('daypart:orders — CPC on its own (no Ridhi orders mixed in)', async () => {
  const r = await daypartOrders(await store(), 'CPC', 30, NOW) as R;
  assert.deepEqual([r.brand, r.orders, r.units, r.sales, r.o[5][19]], ['CPC', 1, 4, 40, 1]);
});

test('daypart:orders — empty: no orders is ok with zeros', async () => {
  const r = await daypartOrders(new MemoryOrdersStore(), 'SP', 30, NOW) as R;
  assert.deepEqual([r.ok, r.orders, r.units, r.sales], [true, 0, 0, 0]);
  assert.equal(r.o.flat().reduce((a, b) => a + b, 0), 0);
});

test('daypart:orders — errors and a missing parameter', async () => {
  for (const b of [undefined, '', 'XYZ']) assert.deepEqual(await daypartOrders(await store(), b, 30, NOW), { ok: false, error: 'Missing or unknown brand: use brand=SP or brand=CPC.' });
  assert.equal((await daypartOrders(null, 'SP', 30, NOW)).ok, false);
  const broken = { monthCounts: async () => { throw new Error('db down'); }, monthRows: async () => [] };
  await assert.rejects(daypartOrders(broken, 'SP', 30, NOW), /db down/);
});

test('daypart:orders is a registered NEW route of the ads module', () => {
  const r = allRoutes().find(x => x.key === 'daypart:orders');
  assert.ok(r); assert.equal(r!.module, 'ads'); assert.match(r!.replaces, /^NEW/);
});

test('daypart:orders — kept in memory for an hour: a second ask does not read the orders again; nothing is stored', async () => {
  const { ScriptCache } = await import('../src/core/gas/script-cache.ts');
  const s = await store();
  let reads = 0;
  const counting = { monthCounts: (b: 'SP' | 'CPC') => { reads++; return s.monthCounts(b); }, monthRows: s.monthRows.bind(s) };
  const cache = new ScriptCache(NOW);
  const a = await daypartOrders(counting, 'SP', 30, NOW, cache);
  const b = await daypartOrders(counting, 'SP', 30, NOW, cache);
  assert.deepEqual(a, b);
  assert.equal(reads, 1);
  await daypartOrders(counting, 'CPC', 30, NOW, cache);
  assert.equal(reads, 2);
});
