/* Batch 11b-6: the live job's MSI inventory (amzPage.<b>.inv) from Sellora's own copy of the ERP's stock (sellora.erp_stock,
 * decision B done). liveAmzInvFrom_ is SalesLive.gs liveAmzInv_ without its read (invReadSet_): each case runs the .gs
 * liveAmzInv_ itself on the same { idx, rows } and must come out the same. Stand-ins only. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { liveAmzInvFrom_ } from '../src/modules/sales/timers/amz.ts';
import { same } from './ads-standin.ts';
import type { J } from './ads-13-standin.ts';
import { gsPiece } from './listing-12-standin.ts';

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
