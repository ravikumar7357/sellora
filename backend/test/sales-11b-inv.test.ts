/* Batch 11b-6: the live job's MSI inventory (amzPage.<b>.inv) from Sellora's own copy of the ERP's stock (sellora.erp_stock,
 * decision B done). liveAmzInvFrom_ is SalesLive.gs liveAmzInv_ without its read (invReadSet_): each case runs the .gs
 * liveAmzInv_ itself on the same { idx, rows } and must come out the same. Then the reading (liveAmzInv_ → liveStock_ →
 * services.erpStock): a copy, none yet, no store, a store error, the hourly rule, a side run. Stand-ins only. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MemoryErpStockStore, type ErpStockStore } from '../src/core/db/erp-stock.ts';
import { liveAmzInvFrom_, liveAmzTick_ } from '../src/modules/sales/timers/amz.ts';
import { liveCtx } from '../src/modules/sales/timers/deps.ts';
import { same } from './ads-standin.ts';
import { MIN, T0, type J } from './ads-13-standin.ts';
import { gsPiece } from './listing-12-standin.ts';
import { Amazon11, liveRows, MSI_CATALOG, timers11 } from './sales-11-standin.ts';

/** The .gs liveAmzInv_, run on `set` (its invReadSet_ answers it; the brand it is asked for is only passed on). */
function gsInv(set: unknown, b = 'SP'): J {
  const asked: unknown[][] = [];
  const fn = new Function('invReadSet_', gsPiece('SalesLive.gs', 'liveAmzInv_') + '\nreturn liveAmzInv_;')((...a: unknown[]) => { asked.push(a); return set; });
  const out = fn(b);
  same(asked, [['inv', b, 'inv_' + b]]);
  return out === null ? null : JSON.parse(JSON.stringify(out));
}

/** The ERP's columns, the monthly "Rec." ones in the middle (they move as the months roll). */
const COLS = ['SKU', 'ASIN', 'Color', 'Size', 'Rec. Nov', 'Rec. Dec', 'Total Stock', 'fulfillable', 'reserved', 'Unsellable',
  'inbound_working', 'inbound_shipped', 'inbound_receiving', 'AWD Available', 'AWD Transit', 'Last 30 Days', 'Last 90 Days $', 'Air DoS'];
type Row = Record<string, string | number>;
/** One SKU: `ful` fulfillable, `l30` sold in 30 days, `dos` days of stock by air. */
const sku = (b: string, i: number, ful: number, l30: number, dos: number): Row => ({
  SKU: b + '-' + String(i).padStart(3, '0'), ASIN: 'B0' + b.charAt(0) + String(i).padStart(7, '0'), Color: i % 2 ? 'Blue' : '', Size: '18 x 18',
  'Rec. Nov': 3, 'Rec. Dec': 1, 'Total Stock': ful + 5, fulfillable: ful, reserved: 2, Unsellable: i % 3,
  inbound_working: 1, inbound_shipped: '2', inbound_receiving: i % 4, 'AWD Available': 10, 'AWD Transit': '', 'Last 30 Days': l30,
  'Last 90 Days $': 123.456 * (i % 5), 'Air DoS': dos,
});
const setOf = (rows: Row[], cols = COLS, at = 1796700000000): J => ({ idx: { n: 1, count: rows.length, at, cols, brand: 'SP' }, rows: rows.map(r => cols.map(c => r[c] ?? '')) });
/** A mix (one stock figure that is not a number: counted as 0): out of stock and selling, out and not selling, low (under 21 days), fine, no sales; ties in the sorts. */
const mix = (b: string): Row[] => [
  sku(b, 1, 0, 9, 0), sku(b, 2, 0, 0, 0), sku(b, 3, 4, 6, 12.6), { ...sku(b, 4, 50, 6, 40), 'Total Stock': 'n/a' }, sku(b, 5, 3, 0, 5), sku(b, 6, -1, 9, 0),
  sku(b, 7, 8, 2, 12.4), sku(b, 8, 1, 1, 0.4), sku(b, 9, 9, 3, 21), sku(b, 10, 2, 7, 20.9), sku(b, 11, 0, 30, 0),
];

test('liveAmzInvFrom_, against the .gs liveAmzInv_: the totals, the out-of-stock rows still selling (most sold first) and the low ones (fewest days first), each row [SKU, ASIN, color, size, fulfillable, inbound, AWD, last 30 days, days of stock]; at = the ERP\'s idx.at; both brands', () => {
  for (const b of ['SP', 'CPC']) {
    const set = setOf(mix(b));
    const ours = liveAmzInvFrom_(set as never);
    same(ours, gsInv(set, b));
    same([ours!.at, ours!.t.skus, ours!.t.oos, ours!.t.oosSelling, ours!.out.map((r: J) => r[0]), ours!.low.map((r: J) => r[0])],
      [1796700000000, 11, 4, 3, [b + '-011', b + '-001', b + '-006'], [b + '-008', b + '-007', b + '-003', b + '-010']]);
    same(ours!.t.l90amt, Math.round(ours!.t.l90amt));
  }
});

test('columns are looked up BY NAME: the same stock with its columns in another order gives the same answer; a missing column counts as 0 / \'\' (here no days of stock: nothing is low)', () => {
  const rows = mix('SP');
  const shuffled = [...COLS].reverse();
  same(liveAmzInvFrom_(setOf(rows, shuffled) as never), liveAmzInvFrom_(setOf(rows) as never));
  same(liveAmzInvFrom_(setOf(rows, shuffled) as never), gsInv(setOf(rows, shuffled)));
  for (const gone of ['Air DoS', 'Color', 'fulfillable', 'Last 90 Days $']) {
    const cols = COLS.filter(c => c !== gone), set = setOf(rows, cols);
    same(liveAmzInvFrom_(set as never), gsInv(set));
  }
  same(liveAmzInvFrom_(setOf(rows, COLS.filter(c => c !== 'Air DoS')) as never)!.low, []);
});

test('top 30 each; no rows (or no set at all) → null (amzPage keeps its last copy); no cols → every figure 0', () => {
  const many = Array.from({ length: 40 }, (_, i) => sku('SP', i + 1, i % 2 ? 0 : 3, 1 + (i % 7), 1 + (i % 9)));
  const set = setOf(many), ours = liveAmzInvFrom_(set as never);
  same(ours, gsInv(set));
  same([ours!.out.length, ours!.low.length], [20, 20]);
  const more = setOf(Array.from({ length: 70 }, (_, i) => sku('SP', i + 1, i < 35 ? 0 : 2, 5 + (i % 3), 3 + (i % 5))));
  same([liveAmzInvFrom_(more as never)!.out.length, liveAmzInvFrom_(more as never)!.low.length], [30, 30]);
  same(liveAmzInvFrom_(more as never), gsInv(more));
  for (const empty of [setOf([]), { idx: { cols: COLS } }, { rows: [] }, {}]) {
    same([liveAmzInvFrom_(empty as never), gsInv(empty)], [null, null]);
  }
  same(liveAmzInvFrom_(null), null);   // (the .gs's invReadSet_ always answers an object; Sellora's store answers null when never copied)
  const noCols = { idx: { at: 5 }, rows: [['SP-001', 4]] };
  same(liveAmzInvFrom_(noCols as never), gsInv(noCols));
  same(liveAmzInvFrom_(noCols as never)!.t.oos, 1);
  assert.equal(liveAmzInvFrom_({ rows: [['x']] } as never)!.at, 0);
});

/* ================================ 11b-6: the reading ================================ */

/** The live job's MSI part on stand-ins; `stock`: the erp_stock store (default: the memory one; null = no database). */
function msi(stock?: ErpStockStore | null) {
  const amazon = new Amazon11();
  amazon.msiOn = true;
  amazon.adsRows = liveRows;
  const t = timers11(amazon, { catalog: MSI_CATALOG, ...(stock !== undefined ? { overrides: { erpStock: stock } } : {}) });
  const page = async (side = true): Promise<J> => (await t.services.cacheDocs!.read('main', (side ? 'side_' : '') + 'amzPage')) as J;
  const tick = async (side = true) => { const x = liveCtx(t.deps(side)); await liveAmzTick_(x); return x; };
  return { t, page, tick };
}
/** The memory store, counting what is asked of it. */
function counted(): { store: MemoryErpStockStore; got: string[]; wrote: string[] } {
  const store = new MemoryErpStockStore(), got: string[] = [], wrote: string[] = [];
  const get = store.get.bind(store), replace = store.replace.bind(store);
  store.get = async b => { got.push(b); return get(b); };
  store.replace = async (b, idx, rows) => { wrote.push(b); return replace(b, idx, rows); };
  return { store, got, wrote };
}

test('liveAmzInv_ reads Sellora\'s copy of the ERP\'s stock (sellora.erp_stock, services.erpStock): a brand copied → amzPage.<b>.inv as the .gs works it out, invErr empty; a brand never copied (null) → no rows: inv keeps its last copy, no error', async () => {
  const c = counted(), { t, page, tick } = msi(c.store);
  const sp = setOf(mix('SP'));
  await c.store.replace('SP', sp.idx, sp.rows);
  c.wrote.length = 0;
  const theirs = { inv: { at: 1796600000000, t: { skus: 2, total: 40 }, out: [], low: [] }, invReadAt: T0 - 2 * 60 * MIN, invErr: '' };
  await t.services.cacheDocs!.write('main', 'amzPage', { CPC: theirs, at: '2026-12-07T20:00:00.000Z' });   // Apps Script's, from the mirror
  await tick();
  const P = await page();
  same([P.SP.inv, P.SP.invErr, P.SP.invReadAt], [gsInv(sp, 'SP'), '', T0]);
  same([P.CPC.inv, P.CPC.invErr, P.CPC.invReadAt], [theirs.inv, '', T0]);
  same([c.got, c.wrote], [['SP', 'CPC'], []]);
});

test('no stock store (no database on this server): invErr says so in plain words; a store that fails: invErr, its first 200 characters; the last copy is kept either way — saved with the page once another part changes it (here the reports collected 15 minutes later)', async () => {
  const none = msi(null);
  await none.tick();
  same(await none.page(), null);   // a failed read alone is not a change: amzPage is not written (as the .gs)
  await none.t.clock.sleep(15 * MIN);
  await none.tick();
  const P = await none.page();
  same([P.SP.invErr, P.CPC.invErr, P.SP.inv], ['no stock copy on this server: Sellora\'s database is not set up here (sellora.erp_stock)',
    'no stock copy on this server: Sellora\'s database is not set up here (sellora.erp_stock)', undefined]);
  const bad = new MemoryErpStockStore();
  bad.get = async () => { throw new Error('erp_stock read: connection refused ' + 'x'.repeat(300)); };
  const f = msi(bad);
  await f.t.services.cacheDocs!.write('main', 'amzPage', { SP: { inv: { at: 1, t: { skus: 1 } } } });
  await f.tick();
  await f.t.clock.sleep(15 * MIN);
  await f.tick();
  const Q = await f.page();
  same([Q.SP.invErr, Q.SP.invErr.length, Q.SP.inv, Q.SP.invReadAt], [('erp_stock read: connection refused ' + 'x'.repeat(300)).slice(0, 200), 200, { at: 1, t: { skus: 1 } }, T0 + 15 * MIN]);
});

test('at most once an hour (invReadAt), as Apps Script: a newer copy within the hour is not read; after it, it is. A read that fails when nothing else changes is not saved (invErr, invReadAt): the next run tries again', async () => {
  const c = counted(), { t, page, tick } = msi(c.store);
  const one = setOf(mix('SP').slice(0, 3), COLS, 1), two = setOf(mix('SP'), COLS, 2);
  await c.store.replace('SP', one.idx, one.rows);
  await tick();
  same((await page()).SP.inv.at, 1);
  await c.store.replace('SP', two.idx, two.rows);
  await t.clock.sleep(30 * MIN);
  await tick();
  same([(await page()).SP.inv.at, c.got.length], [1, 2]);
  await t.clock.sleep(31 * MIN);
  await tick();
  same([(await page()).SP.inv, (await page()).SP.invReadAt, c.got.length], [gsInv(two), T0 + 61 * MIN, 4]);
  let tries = 0;
  c.store.get = async () => { tries++; throw new Error('erp_stock read: down'); };
  await t.clock.sleep(61 * MIN);
  await tick();
  same([(await page()).SP.invErr, (await page()).SP.inv.at, (await page()).SP.invReadAt, tries], ['', 2, T0 + 61 * MIN, 2]);
  await t.clock.sleep(15 * MIN);
  await tick();
  same(tries, 4);   // tried again: the failed read was not saved
});

test('a side run reads the same real erp_stock as a live run (a copy of the ERP\'s data, not one of the job\'s caches); it writes side_amzPage only and never the stock', async () => {
  const c = counted(), { page, tick } = msi(c.store);
  for (const b of ['SP', 'CPC'] as const) { const s = setOf(mix(b)); await c.store.replace(b, s.idx, s.rows); }
  c.wrote.length = 0;
  await tick(true);
  await tick(false);
  const side = await page(true), real = await page(false);
  same([side.SP.inv, side.CPC.inv], [real.SP.inv, real.CPC.inv]);
  same([side.CPC.inv, c.got, c.wrote], [gsInv(setOf(mix('CPC')), 'CPC'), ['SP', 'CPC', 'SP', 'CPC'], []]);
});
