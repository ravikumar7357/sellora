/* 2 Jan 2027 (Vishesh): stock:get with &more=1, what the stored stock set knows of each SKU besides its stock (modules/inventory/stock.ts),
 * for Inventory Age. Stand-ins only, made-up SKUs. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MemoryErpStockStore } from '../src/core/db/erp-stock.ts';
import { monthOfCol, stockGet, stockMoreOf } from '../src/modules/inventory/stock.ts';

const COLS = ['SKU', 'Image', 'ASIN', 'Parent ASIN', 'Color', 'Size', 'Sub-Category', 'Total Stock', 'warehouse', 'fulfillable', 'Unsellable', 'reserved', "Dec '26 Rec.", "Jan '27 Rec.",
  'inbound_working', 'inbound_shipped', 'inbound_receiving', 'reserved_orders', 'AWD Available', 'AWD Transit', 'Last 30 Days'];
const AT = Date.UTC(2027, 0, 2, 6, 0, 0);
const ROWS = [
  ['RUN-72', 'https://img.example/a.jpg', 'B0AAAAAAA1', 'b0parent01', 'Blue', '72 in', 'Table Runner', 20, 15, 12, 3, 1, 0, 40, 0, 5, 0, 0, 7, 2, 30],
  ['RUN-90', '', 'B0AAAAAAA2', 'B0PARENT01', '', '', '', 5, 5, 5, 0, 0, 10, 0, 0, 0, 0, 0, 0, 0, 2],
  ['BARE', '', '', '', '', '', '', 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  ['TOTAL', '', '', '', '', '', '', 26, 21, 18, 3, 1, 10, 40, 0, 5, 0, 0, 7, 2, 32]];
const store = async (idx: Record<string, unknown> = {}) => {
  const s = new MemoryErpStockStore(() => new Date(AT + 60000));
  await s.replace('SP', { cols: COLS, at: AT, brand: 'SP', ...idx }, ROWS);
  return s;
};

test('more=1: the parent, colour, size, sub-category, unsellable, AWD and the months on the way, only where there is something', async () => {
  const r = await stockGet(await store(), 'SP', '1');
  assert.deepEqual(r.more, { on: { unsellable: true, awd: true, months: true }, months: ['2026-12', '2027-01'], v: {
    'RUN-72': { p: 'B0PARENT01', c: 'Blue', z: '72 in', s: 'Table Runner', u: 3, w: [7, 2], r: { '2027-01': 40 } },
    'RUN-90': { p: 'B0PARENT01', r: { '2026-12': 10 } } } });
  assert.ok(!JSON.stringify(r).includes('img.example'), 'no photo is sent');
});

test('without more=1, or with anything else, the answer is what it always was', async () => {
  const s = await store(), plain = await stockGet(s, 'SP');
  assert.deepEqual(Object.keys(plain), ['ok', 'brand', 'm', 'in', 'a', 'rsv', 'n', 'at', 'copiedAt']);
  for (const m of [undefined, '', '0', 'yes']) assert.deepEqual(await stockGet(s, 'SP', m), plain);
  const { more, ...rest } = await stockGet(s, 'SP', '1');
  assert.ok(more);
  assert.deepEqual(rest, plain);
});

test('a column the set does not have is unknown, and so is AWD when Amazon refused it: never 0', async () => {
  const r = await stockGet(await store({ awdErr: 'Access denied' }), 'SP', '1');
  const more = r.more as ReturnType<typeof stockMoreOf>;
  assert.equal(more.on.awd, false);
  assert.ok(!('w' in more.v['RUN-72']!));
  assert.deepEqual(stockMoreOf({ cols: ['sku', 'fulfillable'] }, [['A', 1]]), { on: { unsellable: false, awd: false, months: false }, months: [], v: {} });
  assert.deepEqual(stockMoreOf({}, [['A', 1]]), { on: { unsellable: false, awd: false, months: false }, months: [], v: {} });
});

test('nothing stored, no brand: the same words as without more', async () => {
  const s = new MemoryErpStockStore();
  assert.deepEqual(await stockGet(s, 'SP', '1'), await stockGet(s, 'SP'));
  assert.deepEqual(await stockGet(s, '', '1'), await stockGet(s, ''));
});

test('the month of a column: by its name, in any case; any other column is none', () => {
  assert.equal(monthOfCol("Jan '27 Rec."), '2027-01');
  assert.equal(monthOfCol("SEP '26 rec"), '2026-09');
  for (const c of ['Last 30 Days', 'This Month', "Foo '27 Rec.", '', null, undefined]) assert.equal(monthOfCol(c), '');
});
