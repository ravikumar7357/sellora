/* Amazon's resale SKUs (amzn.gr.…) stay in the Amazon catalog, as in InvSync.gs, and the SKU → ASIN list puts our own SKU
 * first, as the Catalog sheet does (character-code order: capitals before lower case). 16 Dec 2026, parity 4 + 7c. Stand-ins only. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseListings } from '../src/core/erp/catalog-amazon.ts';
import { SupabaseCatalogStore, MemoryCatalogStore } from '../src/core/db/catalog.ts';
import type { Db } from '../src/core/db/supabase.ts';

test('catalog amazon: every listing with a SKU stays, amzn.gr resale SKUs too', () => {
  const tsv = ['seller-sku\tasin1\titem-name\topen-date',
    'amzn.gr.RTC177-48102-ABC-VG\tB0AAAAAAAA\tTablecloth\t2026-01-01',
    'RTC177-48102\tB0AAAAAAAA\tTablecloth\t2025-05-05',
    'Amazon.Found.B0C3LW2YY4\tB0C3LW2YY4\tTablecloth\t',
    '\tB0BBBBBBBB\tno sku\t'].join('\n');
  assert.deepEqual(parseListings(tsv).map(l => l[0]), ['amzn.gr.RTC177-48102-ABC-VG', 'RTC177-48102', 'Amazon.Found.B0C3LW2YY4']);
});

/** A stand-in for the database: answers in a case-blind order (as Postgres's text order does), a page at a time. */
function fakeDb(rows: { sku: string; asin: string }[]) {
  const sorted = [...rows].sort((a, b) => a.sku.toLowerCase().localeCompare(b.sku.toLowerCase()));
  const q: Record<string, unknown> = {};
  Object.assign(q, { select: () => q, eq: () => q, not: () => q, order: () => q,
    range: async (i: number, j: number) => ({ data: sorted.slice(i, j + 1), error: null }) });
  return { from: () => q } as unknown as Db;
}

test('catalog store: skuAsins puts RTC177-48102 before amzn.gr.RTC177-48102-… even when the database sorts case-blind', async () => {
  const rows = [{ sku: 'amzn.gr.RTC177-48102-ABC-VG', asin: 'B0AAAAAAAA' }, { sku: 'RTC177-48102', asin: 'B0AAAAAAAA' }, { sku: 'BAA-1', asin: 'B0CCCCCCCC' }];
  const want = ['BAA-1', 'RTC177-48102', 'amzn.gr.RTC177-48102-ABC-VG'];
  assert.deepEqual((await new SupabaseCatalogStore(fakeDb(rows)).skuAsins('SP', 50)).map(r => r.sku), want);
  assert.deepEqual((await new SupabaseCatalogStore(fakeDb(rows)).skuAsins('SP', 2)).map(r => r.sku), want.slice(0, 2));
  const mem = new MemoryCatalogStore(rows.map(r => ({ ...r, brand: 'SP' as const })));
  assert.deepEqual((await mem.skuAsins('SP', 50)).map(r => r.sku), want, 'the in-memory store agrees');
});
