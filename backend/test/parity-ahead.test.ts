/* Parity where new Sellora is AHEAD of the live Apps Script on purpose (15 Dec 2026, Vishesh: "correct, not just the
 * same"): age:poll's inb / inbCols and traffic:fetch's 5th number come from ridhi-apps devA, which the live Apps Script
 * (main) has not got yet. Stand-ins only: no network. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diffJson } from '../src/core/lib/diff.ts';

test('parity AHEAD: traffic:fetch compares the 4 numbers the live Apps Script has, never hides a real difference', async () => {
  const { AHEAD } = await import('../../tools/parity.ts');
  const trim = AHEAD['traffic:fetch']!;
  const old = { ok: true, n: 2, asins: { B0AAAAAAAA: [10, 20, 3, 45.5], B0BBBBBBBB: [1, 2, 0, 0] } };
  const same = { ok: true, n: 2, asins: { B0AAAAAAAA: [10, 20, 3, 45.5, 18], B0BBBBBBBB: [1, 2, 0, 0, 2] } };
  assert.deepEqual(diffJson(old, trim(old, same)), []);
  // a real difference in one of the 4 shared numbers is still found
  const wrong = { ok: true, n: 2, asins: { B0AAAAAAAA: [10, 20, 4, 45.5, 18], B0BBBBBBBB: [1, 2, 0, 0, 2] } };
  assert.equal(diffJson(old, trim(old, wrong)).length, 1);
  // an ASIN only new has keeps 4 numbers (so it shows as one extra ASIN, not as a 5th-number noise)
  const extra = { ok: true, n: 3, asins: { ...same.asins, B0CCCCCCCC: [5, 6, 1, 9.99, 4] } };
  const t = trim(old, extra) as { asins: Record<string, number[]> };
  assert.deepEqual(t.asins.B0CCCCCCCC, [5, 6, 1, 9.99]);
  // an error answer passes through unchanged
  const err = { ok: false, error: 'No document id given.' };
  assert.deepEqual(trim(err, err), err);
  // the new answer itself is not changed (the page still gets the 5th number)
  assert.equal(same.asins.B0AAAAAAAA.length, 5);
});

test('parity AHEAD: age:poll ignores inb / inbCols only', async () => {
  const { IGNORE } = await import('../../tools/parity.ts');
  assert.deepEqual(IGNORE['age:poll'], ['inb', 'inbCols']);
  const old = { ok: true, rows: [{ sku: 'RTC1', available: 5 }], inbCols: [] };
  const mine = { ok: true, rows: [{ sku: 'RTC1', available: 5, inb: [0, 2, 1] }], inbCols: ['inbound-working', '', ''] };
  assert.deepEqual(diffJson(old, mine, { ignore: IGNORE['age:poll'] }), []);
  assert.equal(diffJson(old, { ...mine, rows: [{ sku: 'RTC1', available: 6, inb: [0, 2, 1] }] }, { ignore: IGNORE['age:poll'] }).length, 1);
});
