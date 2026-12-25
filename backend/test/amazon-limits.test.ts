/* AMAZON'S SP-API LIMITS (core/amazon/limits.ts): every operation the backend calls has its own entry, with Amazon's numbers,
 * once. The operations are found by reading the code itself, so a new call without a limit fails here. Nothing is sent. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_LIMIT, SP_LIMITS, limitOf } from '../src/core/amazon/limits.ts';
import { SP_KNOWN_READS } from '../src/core/amazon/writes.ts';

const SRC = join(dirname(fileURLToPath(import.meta.url)), '..', 'src');

/** Every SP-API address as the code writes it (the text up to the first "?" or the end of the quoted part; what is added
 *  after it, an ASIN or a SKU, is not in it) → the operations that address is used for. */
const OPERATIONS: Record<string, string[]> = {
  '/catalog/2022-04-01/items': ['searchCatalogItems'],
  '/catalog/2022-04-01/items/': ['getCatalogItem'],
  '/products/pricing/v0/items/': ['getItemOffers'],
  '/batches/products/pricing/v0/itemOffers': ['getItemOffersBatch'],
  '/products/fees/v0/items/': ['getMyFeesEstimateForASIN'],
  '/listings/2021-08-01/items/': ['searchListingsItems', 'getListingsItem', 'patchListingsItem', 'putListingsItem'],
  '/definitions/2020-09-01/productTypes/': ['getDefinitionsProductType'],
  '/reports/2021-06-30/': ['createReport', 'getReport'],                       // core/erp/catalog-amazon.ts adds 'reports'
  '/reports/2021-06-30/reports': ['createReport'],
  '/reports/2021-06-30/reports/': ['getReport'],
  '/reports/2021-06-30/documents/': ['getReportDocument'],
  '/feeds/2021-06-30/documents': ['createFeedDocument'],
  '/feeds/2021-06-30/documents/': ['getFeedDocument'],
  '/feeds/2021-06-30/feeds': ['createFeed'],
  '/feeds/2021-06-30/feeds/': ['getFeed'],
  '/sales/v1/orderMetrics': ['getOrderMetrics'],
  '/fba/inventory/v1/summaries': ['getInventorySummaries'],
  '/fba/inbound/v0/shipments': ['getShipments'],
  '/fba/inbound/v0/shipments/': ['getShipmentItemsByShipmentId'],
  '/fba/inbound/v0/shipmentItems': ['getShipmentItems'],
  '/awd/2024-05-09/inventory': ['listInventory'],
  '/awd/2024-05-09/inboundShipments': ['listInboundShipments'],
  '/awd/2024-05-09/inboundShipments/': ['getInboundShipment'],
  '/aplus/2020-11-01/contentDocuments': ['searchContentDocuments'],
  '/aplus/2020-11-01/contentDocuments/': ['getContentDocument', 'listContentDocumentAsinRelations'],
  '/aplus/2020-11-01/contentPublishRecords': ['searchContentPublishRecords'],
};

/** The same shape, but not Amazon: Supabase's sign-in check (core/auth/who-is.ts). */
const NOT_AMAZON = ['/auth/v1/user'];

function files(dir: string): string[] {
  return readdirSync(dir).flatMap(n => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p) : p.endsWith('.ts') ? [p] : [];
  });
}

/** The quoted SP-API addresses in one file's code (comment lines are not code): /name/version/…, where the version is v0, v1 …
 *  or a date. No list of API names, so an API nobody uses yet is found too. (The Ads API's addresses do not look like this.) */
export function addressesIn(text: string): string[] {
  return text.split('\n').filter(l => !/^\s*(\/\/|\/?\*)/.test(l))
    .flatMap(l => [...l.matchAll(/['"`](\/[A-Za-z][A-Za-z/-]*\/(?:v\d+|\d{4}-\d{2}-\d{2})\/[^'"`?$]*)/g)].map(m => m[1]!));
}

/** address → the files it is in. writes.ts only recognises calls (patterns), it makes none. */
const used = new Map<string, string[]>();
for (const f of files(SRC)) {
  const name = relative(SRC, f).replace(/\\/g, '/');
  if (name === 'core/amazon/writes.ts') continue;
  for (const a of addressesIn(readFileSync(f, 'utf8'))) if (!NOT_AMAZON.includes(a)) used.set(a, [...(used.get(a) ?? []), name]);
}
const usedOperations = [...new Set([...used.keys()].flatMap(a => OPERATIONS[a] ?? []))].sort();

test('limits: the search finds SP-API addresses in code, not in comments, and an API nobody has used yet', () => {
  assert.deepEqual(addressesIn("const p = '/catalog/2022-04-01/items/' + asin + '?x=1';\n * '/feeds/2021-06-30/feeds'\n// '/sales/v1/orderMetrics'"), ['/catalog/2022-04-01/items/']);
  assert.deepEqual(addressesIn("get('/orders/v0/orders?MarketplaceIds=' + m); get(`/finances/2024-06-19/transactions/${id}`)"), ['/orders/v0/orders', '/finances/2024-06-19/transactions/']);
  assert.deepEqual(addressesIn("ads('/sp/campaigns/list'); ads('/reporting/reports/' + id); ads('/v2/profiles')"), [], 'the Ads API has its own limits');
});

test('limits: every SP-API operation the code calls has its own entry, and no entry is left over', () => {
  const unknown = [...used].filter(([a]) => !OPERATIONS[a]).map(([a, where]) => a + ' in ' + where.join(', '));
  assert.deepEqual(unknown, [], 'a new Amazon address: add its operation to OPERATIONS above and its limit to core/amazon/limits.ts');
  assert.deepEqual(Object.keys(OPERATIONS).filter(a => !used.has(a)), [], 'addresses the code no longer uses');
  assert.deepEqual(usedOperations.filter(o => !SP_LIMITS[o]), [], 'operations without a limit');
  assert.deepEqual(Object.keys(SP_LIMITS).sort(), usedOperations, 'the table is exactly the operations in use');
  assert.equal(usedOperations.length, 29);
});

test('limits: every call on the read-only list (writes.ts) has its own entry', () => {
  const names = SP_KNOWN_READS.map(r => r.name.replace(/ \(.*$/, ''));
  assert.ok(names.includes('searchListingsItems') && names.includes('putListingsItem'));
  assert.deepEqual(names.filter(n => !SP_LIMITS[n]), []);
});

test('limits: the corrected and the added ones, and the rest: Amazon\'s numbers', () => {
  const is = (operation: string, rate: number, burst: number) => assert.deepEqual(limitOf(operation), { rate, burst }, operation);
  // corrected (burst was 10)
  is('getListingsItem', 5, 5);
  is('putListingsItem', 5, 5);
  is('getDefinitionsProductType', 5, 5);
  // added
  is('searchListingsItems', 5, 5);
  is('getItemOffersBatch', 0.1, 1);
  is('getFeedDocument', 0.0222, 10);
  is('getShipments', 2, 30);
  is('getShipmentItemsByShipmentId', 2, 30);
  is('getShipmentItems', 2, 30);
  is('listInventory', 2, 2);
  is('listInboundShipments', 1, 1);
  is('getInboundShipment', 2, 2);
  // unchanged
  is('getCatalogItem', 2, 2);
  is('searchCatalogItems', 2, 2);
  is('getItemOffers', 0.5, 1);
  is('getMyFeesEstimateForASIN', 1, 2);
  is('patchListingsItem', 5, 5);
  is('createReport', 0.0167, 15);
  is('getReport', 2, 15);
  is('getReportDocument', 0.0167, 15);
  is('createFeedDocument', 0.5, 15);
  is('createFeed', 0.0083, 15);
  is('getFeed', 2, 15);
  is('getOrderMetrics', 0.5, 15);
  is('getInventorySummaries', 2, 2);
  for (const o of ['searchContentDocuments', 'getContentDocument', 'listContentDocumentAsinRelations', 'searchContentPublishRecords']) is(o, 10, 10);
  assert.deepEqual(limitOf('somethingNew'), DEFAULT_LIMIT, 'an operation not listed is slow');
});

test('limits: no operation is listed twice, and each entry names its page in Amazon\'s docs', () => {
  const text = readFileSync(join(SRC, 'core', 'amazon', 'limits.ts'), 'utf8');
  const table = text.slice(text.indexOf('export const SP_LIMITS'), text.indexOf('\n};'));
  const entries = table.split(/\r?\n/).filter(l => /^\s*['"]?\w+['"]?\s*:\s*\{/.test(l));
  const names = entries.map(l => /^\s*['"]?(\w+)/.exec(l)![1]!);
  assert.deepEqual(names.filter((n, i) => names.indexOf(n) !== i), [], 'listed twice');
  assert.deepEqual([...names].sort(), Object.keys(SP_LIMITS).sort(), 'one entry a line');
  assert.deepEqual(entries.filter(l => !/\/\/ https:\/\/developer-docs\.amazon\/sp-api\/(reference|docs)\/[a-z0-9-]+/.test(l)), [], 'no source');
});
