/* The Amazon catalog leaves out Amazon's own resale SKUs (16 Dec 2026, Vishesh; parity 7c basketAll): "AMZN.GR.…" SKUs
 * share an ASIN with our real SKU and, sorting first, became that ASIN's SKU. Stand-ins only. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isAmazonSku, parseListings } from '../src/core/erp/catalog-amazon.ts';

test('catalog amazon: AMZN.GR resale SKUs are left out, every other listing stays (Amazon.Found too)', () => {
  const tsv = ['seller-sku\tasin1\titem-name\topen-date',
    'AMZN.GR.RTC177-48102-ABC-VG\tB0AAAAAAAA\tTablecloth\t2026-01-01',
    'amzn.gr.x-like\tB0AAAAAAAA\tTablecloth\t',
    'RTC177-48102\tB0AAAAAAAA\tTablecloth\t2025-05-05',
    'Amazon.Found.B0C3LW2YY4\tB0C3LW2YY4\tTablecloth\t',
    '\tB0BBBBBBBB\tno sku\t'].join('\n');
  assert.deepEqual(parseListings(tsv).map(l => l[0]), ['RTC177-48102', 'Amazon.Found.B0C3LW2YY4']);
  assert.equal(isAmazonSku(' AMZN.GR.X '), true);
  assert.equal(isAmazonSku('RAMZN-1'), false);
});
