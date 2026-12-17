/* 16 Dec 2026 (Vishesh): two NEW routes families for the page, read from / kept in new Sellora's Supabase. Stand-ins only.
 *   stock:get            new Sellora's own stored stock (sellora.erp_stock) in the page's stock/{brand} shape — read only
 *   daypart:get / POST daypart:hourly / POST daypart:sched   Dayparting's upload and schedule kept in sellora.cache_doc */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MemoryErpStockStore } from '../src/core/db/erp-stock.ts';
import { MemoryCacheDocStore } from '../src/core/gas/cache-doc.ts';
import { stockGet, stockDocOf, isoOf } from '../src/modules/inventory/stock.ts';
import { daypartGet, daypartPut, DP_MAX_BYTES } from '../src/modules/ads/daypart.ts';
import { allRoutes } from '../src/modules/index.ts';

const COLS = ['SKU', 'Image', 'ASIN', 'fulfillable', 'reserved', 'inbound_working', 'inbound_shipped', 'inbound_receiving', 'Last 30 Days'];
const AT = Date.UTC(2026, 11, 16, 6, 0, 0);
async function stockStore() {
  const s = new MemoryErpStockStore(() => new Date(AT + 60000));
  await s.replace('SP', { cols: COLS, at: AT, brand: 'SP' }, [
    ['RTC177-48102', '', 'B0A', 12, 1, 0, 5, 0, 30], ['RBLS-9', '', 'B0B', 0, 0, 0, 0, 0, 2], ['TOTAL', '', '', 12, 1, 0, 5, 0, 32]]);
  await s.replace('CPC', { cols: COLS, at: new Date(AT).toISOString(), brand: 'CPC' }, [['CPC002-14', '', 'B0C', 7, 0, 2, 0, 1, 4]]);
  return s;
}

test('stock:get — normal, both brands: fulfillable per SKU, inbound only where units are on the way, the stock\'s own time', async () => {
  const s = await stockStore();
  const sp = await stockGet(s, 'SP');
  assert.deepEqual(sp, { ok: true, brand: 'SP', m: { 'RTC177-48102': 12, 'RBLS-9': 0 }, in: { 'RTC177-48102': [0, 5, 0] }, a: {}, rsv: null, n: 2,
    at: new Date(AT).toISOString(), copiedAt: new Date(AT + 60000).toISOString() });
  const cpc = await stockGet(s, 'cpc');
  assert.equal(cpc.ok, true);
  assert.deepEqual(cpc.m, { 'CPC002-14': 7 });
  assert.deepEqual(cpc.in, { 'CPC002-14': [2, 0, 1] });
  assert.equal(cpc.at, new Date(AT).toISOString());
});

test('stock:get — empty: nothing stored yet answers none (the page: "none saved yet"); a set with no SKU rows is an error', async () => {
  const s = new MemoryErpStockStore();
  assert.deepEqual(await stockGet(s, 'SP'), { ok: true, brand: 'SP', none: true, note: 'No stock is stored for Ridhi yet: its copy from Amazon (sellora erp-copy) has not run.' });
  await s.replace('CPC', { cols: COLS, at: AT }, []);
  assert.deepEqual(await stockGet(s, 'CPC'), { ok: false, error: 'The stored stock for Cotton Print Club has no SKUs.' });
});

test('stock:get — errors and a missing parameter', async () => {
  const s = await stockStore();
  for (const b of [undefined, '', 'XYZ']) assert.deepEqual(await stockGet(s, b), { ok: false, error: 'Missing or unknown brand: use brand=SP or brand=CPC.' });
  assert.equal((await stockGet(null, 'SP')).ok, false);
  await s.replace('SP', { cols: ['SKU', 'reserved'], at: AT }, [['A', 1]]);
  assert.deepEqual(await stockGet(s, 'SP'), { ok: false, error: 'The stored stock for Ridhi cannot be read: the stored stock has no fulfillable column.' });
  const broken = { get: async () => { throw new Error('db down'); }, info: async () => null, replace: async () => { throw new Error('no'); } };
  await assert.rejects(stockGet(broken, 'SP'), /db down/);
});

test('stock:get — no inbound columns → in: null (unknown, never 0); columns found by name; times in any form', () => {
  const d = stockDocOf({ cols: ['fulfillable', 'Sku'] }, [[3, 'A'], [0, 'B']]);
  assert.deepEqual(d, { m: { A: 3, B: 0 }, in: null, n: 2, a: null, rsv: null });
  assert.equal(isoOf(1765864800), new Date(1765864800 * 1000).toISOString());
  assert.equal(isoOf('2026-12-16T06:00:00.000Z'), '2026-12-16T06:00:00.000Z');
  assert.equal(isoOf('not a time'), '');
});

const ME = { email: 'someone@example.com' };
const REC = (n: number) => ({ brand: 'SP', uploadedAt: 1, of: 1, trail: [{ a: 'uploaded' }], meta: { file: 'x.csv' },
  rows: Array.from({ length: n }, (_, i) => ({ d: '2026-12-15', h: i % 24, c: 'C1', spend: 1 })) });

test('daypart — normal, both brands: an upload and a schedule are kept per brand and read back as sent', async () => {
  const store = new MemoryCacheDocStore();
  assert.deepEqual(await daypartPut(store, 'hourly', { brand: 'SP', rec: REC(48) }, ME), { ok: true, brand: 'SP', rows: 48 });
  assert.deepEqual(await daypartPut(store, 'hourly', { brand: 'CPC', rec: { ...REC(3), brand: 'CPC' } }, ME), { ok: true, brand: 'CPC', rows: 3 });
  assert.deepEqual(await daypartPut(store, 'sched', { brand: 'cpc', rec: { cells: { '1-9': 1.2 }, mode: 'review', trail: [] } }, ME), { ok: true, brand: 'CPC' });
  const g = await daypartGet(store) as { ok: boolean; hourly: Record<string, { rows: unknown[] } | null>; sched: Record<string, unknown> };
  assert.equal(g.ok, true);
  assert.equal(g.hourly.SP!.rows.length, 48);
  assert.equal(g.hourly.CPC!.rows.length, 3);
  assert.equal(g.sched.SP, null);
  assert.deepEqual(g.sched.CPC, { cells: { '1-9': 1.2 }, mode: 'review', trail: [] });
  // stored in the ads cache store, under the page's own names; uploading again replaces
  assert.ok(await store.stamp('ads', 'dpHourly_SP'));
  await daypartPut(store, 'hourly', { brand: 'SP', rec: REC(5) }, ME);
  assert.equal(((await daypartGet(store)) as { hourly: Record<string, { rows: unknown[] }> }).hourly.SP.rows.length, 5);
});

test('daypart — empty: nothing kept yet reads as null for both brands', async () => {
  assert.deepEqual(await daypartGet(new MemoryCacheDocStore()), { ok: true, hourly: { SP: null, CPC: null }, sched: { SP: null, CPC: null } });
});

test('daypart — errors and missing parameters: nothing is written', async () => {
  const store = new MemoryCacheDocStore();
  assert.match(String((await daypartPut(store, 'hourly', { brand: 'SP', rec: REC(1) }, null)).error), /^Sign in again/);
  assert.match(String((await daypartPut(store, 'hourly', { brand: 'SP', rec: REC(1) }, { why: 'token expired' })).error), /token expired/);
  assert.deepEqual(await daypartPut(store, 'hourly', { rec: REC(1) }, ME), { ok: false, error: 'Missing or unknown brand: send brand SP or CPC.' });
  assert.deepEqual(await daypartPut(store, 'hourly', { brand: 'SP' }, ME), { ok: false, error: 'Missing rec: the hourly upload to save.' });
  assert.deepEqual(await daypartPut(store, 'sched', { brand: 'SP', rec: [] }, ME), { ok: false, error: 'Missing rec: the schedule to save.' });
  assert.deepEqual(await daypartPut(store, 'hourly', { brand: 'SP', rec: { rows: [] } }, ME), { ok: false, error: 'The hourly upload has no rows: nothing was saved.' });
  assert.deepEqual(await daypartPut(store, 'hourly', { brand: 'SP', rec: { ...REC(1), brand: 'CPC' } }, ME), { ok: false, error: 'The record is for another brand than the one sent.' });
  const big = { brand: 'SP', rows: [{ x: 'y'.repeat(DP_MAX_BYTES) }] };
  assert.deepEqual(await daypartPut(store, 'hourly', { brand: 'SP', rec: big }, ME), { ok: false, error: 'The hourly upload is too big to keep in one go: upload fewer days.' });
  assert.equal((await daypartPut(null, 'hourly', { brand: 'SP', rec: REC(1) }, ME)).ok, false);
  assert.equal((await daypartGet(null)).ok, false);
  assert.deepEqual(await store.list(), [], 'nothing was written');
});

test('the four routes are registered under the names the page asks (?route=…)', () => {
  const keys = new Set(allRoutes().map(r => r.key));
  for (const k of ['stock:get', 'daypart:get', 'POST daypart:hourly', 'POST daypart:sched']) assert.ok(keys.has(k), k);
});

test('stock:get — a: Amazon\'s own ASIN per SKU from the set (only real ASINs); rsv: FC transfer = reserved − reserved_orders, only where > 0', () => {
  const cols = ['SKU', 'ASIN', 'fulfillable', 'reserved', 'reserved_orders'];
  const d = stockDocOf({ cols }, [['RBLS-9', 'b0d9253yzj', 0, 7, 2], ['RBLS-11', '', 4, 1, 1], ['X-1', 'not-an-asin', 2, 0, 0], ['X-2', 'B0HRVH9T4H', 1, 3, 5]]);
  assert.ok(!('error' in d));
  if ('error' in d) return;
  assert.deepEqual(d.a, { 'RBLS-9': 'B0D9253YZJ', 'X-2': 'B0HRVH9T4H' });
  assert.deepEqual(d.rsv, { 'RBLS-9': [5, 0] });                 // X-2: 3 − 5 is never below 0
  const noRes = stockDocOf({ cols: ['SKU', 'ASIN', 'fulfillable', 'reserved_orders'] }, [['A', 'B0D9253YZJ', 1, 0]]);
  assert.ok(!('error' in noRes) && noRes.rsv === null);         // the Replenish snapshot: FC transfer unknown, never 0
});
