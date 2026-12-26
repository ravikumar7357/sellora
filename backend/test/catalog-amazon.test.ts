/* Sellora's own Amazon catalog (core/erp/catalog-amazon.ts, CATALOG_SOURCE=amazon): InvSync.gs's cat step, translated.
 * Stand-ins only (test/stock-amazon-standin.ts): no real Amazon, no database. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  AMAZON_CATALOG_STATE, FNSKU_REPORT, LISTINGS_REPORT, itemInfo, lookupsNeeded, parseListings, slotDue,
} from '../src/core/erp/catalog-amazon.ts';
import { CATALOG_COLS } from '../src/core/db/catalog.ts';
import { isSpWrite, knownRead, SP_REPORT_TYPES_READ } from '../src/core/amazon/writes.ts';
import { StockAmazon, cat, stockRig, SIGNATURE } from './stock-amazon-standin.ts';

const NOW = '2026-12-12T10:00:00Z';   // 15:30 Asia/Kolkata: today's 06:00 build is due

const item = (asin: string, o: { name?: string; brand?: string; color?: string; size?: string; parent?: string; main?: string; other?: string; browse?: string; type?: string } = {}) => ({
  asin,
  summaries: [{ marketplaceId: 'ATVPDKIKX0DER', itemName: o.name, brand: o.brand, color: o.color, size: o.size, ...(o.browse ? { browseClassification: { displayName: o.browse } } : {}) }],
  images: [{ marketplaceId: 'ATVPDKIKX0DER', images: [...(o.other ? [{ variant: 'PT01', link: o.other }] : []), ...(o.main ? [{ variant: 'MAIN', link: o.main }] : [])] }],
  relationships: [{ marketplaceId: 'ATVPDKIKX0DER', relationships: o.parent ? [{ type: 'VARIATION', parentAsins: [o.parent] }] : [] }],
  productTypes: o.type ? [{ marketplaceId: 'ATVPDKIKX0DER', productType: o.type }] : [],
});

/** Ridhi: one SKU fully known (no look-up), one known without an image (looked up; its hand values win), one new SKU. */
function spWorld(amz: StockAmazon) {
  amz.data.SP!.listings = [
    { sku: 'NEW-1', asin: 'B0NEW1', name: 'Report name', open: '2026-11-01 10:00:00 PST' },
    { sku: 'NAP-1', asin: 'B0NAP1', name: 'Napkin from report', open: '2026-09-14 10:00:00 PDT' },
    { sku: 'MAT-1', asin: 'B0MAT1', name: 'Mat', open: '2025-01-01 10:00:00 PST' },
    { sku: '', asin: 'B0NOSKU' },
  ];
  amz.data.SP!.fnskus = [{ sku: 'NAP-1', fnsku: 'X0NAP1' }, { sku: 'NEW-1', fnsku: 'X0NEW1' }];
  amz.data.SP!.items = {
    B0NEW1: item('B0NEW1', { name: 'Amazon name', brand: 'Ridhi', color: 'Blue', size: 'Small', parent: 'B0PNEW', other: 'https://img/pt01.jpg', main: 'https://img/new1-main.jpg', type: 'TABLECLOTH' }),
    B0MAT1: item('B0MAT1', { name: 'Amazon mat', brand: 'Ridhi', color: 'Green', parent: 'B0PMAT', other: 'https://img/mat1.jpg', browse: 'Placemats' }),
  };
}
async function spTable(r: ReturnType<typeof stockRig>) {
  await r.catalog.replaceAll('SP', [
    cat('MAT-1', { asin: 'B0MAT1', fnsku: 'X0OLDMAT', parent_asin: '', title: 'Hand title', color: 'Hand green', parent_title: 'Mats family' }),
    cat('NAP-1', { asin: 'B0NAP1', fnsku: 'X0OLDNAP', parent_asin: 'B0PNAP', title: 'Napkin', brand_name: 'Ridhi', image_url: 'https://img/nap1.jpg',
      color: 'Red', size: 'Large', sub_category: 'Napkins', listing_type: 'Old', parent_title: 'Napkins family' }),
    cat('GONE-1', { asin: 'B0GONE' }),
  ]);
}

test('the catalog\'s 13 columns are InvSync.gs\'s INV_CAT_COLS; the two report types are on the read-only list', () => {
  const gs = readFileSync(new URL('../apps-script/shared-with-erp/InvSync.gs', import.meta.url), 'utf8');
  const m = /var INV_CAT_COLS = \[([^\]]*)\];/.exec(gs)!;
  assert.deepEqual([...CATALOG_COLS], [...m[1]!.matchAll(/'([^']*)'/g)].map(x => x[1]));
  const types = SP_REPORT_TYPES_READ.map(r => r.type);
  assert.ok(types.includes(LISTINGS_REPORT) && types.includes(FNSKU_REPORT));
  assert.equal(knownRead('POST', '/reports/2021-06-30/reports'), 'createReport');
  assert.equal(knownRead('GET', '/catalog/2022-04-01/items?marketplaceIds=ATVPDKIKX0DER&identifiersType=ASIN&identifiers=B0A,B0B'), 'searchCatalogItems');
});

test('normal: the listings → one row per SKU by SKU; an old value always wins; FNSKU from the report; New / Old; only the unknown looked up', async () => {
  const amz = new StockAmazon(); spWorld(amz);
  const r = stockRig(amz, NOW); await spTable(r);
  const res = await r.catalog_('SP');
  assert.equal(res.changed, true);
  assert.equal(res.rows, 3);
  const at = (await r.catalog.rows('SP'))[0]!.updated_at!;
  assert.ok(Date.parse(at) >= Date.parse(NOW));
  assert.deepEqual(await r.catalog.rows('SP'), [
    // MAT-1: no image, no parent held → looked up; held Title / Color win, Amazon fills Brand / image / parent / Sub Category;
    // no FNSKU in the report → the old one; opened 2025 → Old; Parent Title only ever the old one
    cat('MAT-1', { asin: 'B0MAT1', fnsku: 'X0OLDMAT', parent_asin: 'B0PMAT', title: 'Hand title', brand_name: 'Ridhi', image_url: 'https://img/mat1.jpg',
      color: 'Hand green', size: null, sub_category: 'Placemats', updated_at: at, listing_type: 'Old', parent_title: 'Mats family' }),
    // NAP-1: fully known, not looked up; the report's FNSKU; opened 14 Sep: 89.4 days before now (from that date's UTC midnight) → New
    cat('NAP-1', { asin: 'B0NAP1', fnsku: 'X0NAP1', parent_asin: 'B0PNAP', title: 'Napkin', brand_name: 'Ridhi', image_url: 'https://img/nap1.jpg',
      color: 'Red', size: 'Large', sub_category: 'Napkins', updated_at: at, listing_type: 'New', parent_title: 'Napkins family' }),
    // NEW-1: all from Amazon; the MAIN image, not the first; Sub Category = the product type (no browse classification)
    cat('NEW-1', { asin: 'B0NEW1', fnsku: 'X0NEW1', parent_asin: 'B0PNEW', title: 'Amazon name', brand_name: 'Ridhi', image_url: 'https://img/new1-main.jpg',
      color: 'Blue', size: 'Small', sub_category: 'TABLECLOTH', updated_at: at, listing_type: 'New', parent_title: null }),
  ], 'GONE-1 is no longer listed: gone, as InvSync.gs; the row with no SKU is dropped');
  const lookups = amz.calls.filter(c => c.includes('/catalog/2022-04-01/items'));
  assert.equal(lookups.length, 1);
  assert.match(lookups[0]!, /identifiersType=ASIN&includedData=summaries,images,relationships,productTypes,attributes&identifiers=B0NEW1,B0MAT1$/);
  assert.deepEqual(amz.reportsAsked.map(x => x.type), [LISTINGS_REPORT, FNSKU_REPORT]);
  assert.ok(amz.calls.every(c => !isSpWrite(c.split(' ')[0]!, c.slice(c.indexOf(' ') + 1))), 'every call is a read');
  assert.ok(!r.logs.join('\n').includes(SIGNATURE));
  assert.equal(await r.props.getProperty(AMAZON_CATALOG_STATE) !== null, true);
});

test('look-ups go 8 ASINs a call; a failed call gives those ASINs nothing (the listing\'s own name is the Title)', async () => {
  const amz = new StockAmazon();
  amz.data.CPC!.listings = Array.from({ length: 10 }, (_, i) => ({ sku: 'C-' + String(i).padStart(2, '0'), asin: 'B0C' + i, name: 'Listing ' + i }));
  amz.fail('/catalog/2022-04-01/items', 500, 4);
  const r = stockRig(amz, NOW);
  await r.catalog.replaceAll('CPC', [cat('C-00', { asin: 'B0C0' })]);
  await r.catalog_('CPC');
  const calls = amz.calls.filter(c => c.includes('/catalog/2022-04-01/items'));
  assert.deepEqual(calls.map(c => /identifiers=([^&]*)$/.exec(c)![1]!.split(',').length), [8, 8, 8, 8, 2], 'the first look-up: 4 tries, then left');
  const rows = await r.catalog.rows('CPC');
  assert.equal(rows.length, 10);
  assert.equal(rows[0]!.title, 'Listing 0');
});

test('reports in progress: the ids are kept and asked again next hour (no second createReport); then built', async () => {
  const amz = new StockAmazon(); spWorld(amz);
  amz.plan = type => (type === LISTINGS_REPORT ? { wait: 100 } : {});   // 100 polls × 15 s: longer than one run
  const r = stockRig(amz, NOW); await spTable(r);
  const first = await r.catalog_('SP');
  assert.match(String(first.details!.inProgress), /^Amazon is preparing the listings report… \(goes on next hour\)$/);
  assert.equal(first.changed, false);
  assert.deepEqual(amz.reportsAsked.map(x => x.type), [LISTINGS_REPORT, FNSKU_REPORT], 'both asked at once');
  const kept = JSON.parse((await r.props.getProperty(AMAZON_CATALOG_STATE))!);
  assert.deepEqual(Object.keys(kept.SP.r), ['listings', 'fnsku']);
  r.clock.t += 60 * 60_000;
  const second = await r.catalog_('SP');
  assert.equal(amz.reportsAsked.length, 2, 'the same reports');
  assert.equal(second.changed, true);
  assert.equal(JSON.parse((await r.props.getProperty(AMAZON_CATALOG_STATE))!).SP.r, undefined);
});

test('a listings report FATAL fails the part with Amazon\'s reason and starts again next hour; an FNSKU report FATAL keeps the old FNSKUs', async () => {
  const amz = new StockAmazon(); spWorld(amz);
  amz.plan = type => (type === LISTINGS_REPORT ? { status: 'FATAL', reason: '{"errorDetails":"The seller account is not eligible"}' } : {});
  const r = stockRig(amz, NOW); await spTable(r);
  const before = await r.catalog.rows('SP');
  await assert.rejects(r.catalog_('SP'), /^Error: GET_MERCHANT_LISTINGS_ALL_DATA ended FATAL: \{"errorDetails":"The seller account is not eligible"\}$/);
  assert.deepEqual(await r.catalog.rows('SP'), before);
  assert.deepEqual(JSON.parse((await r.props.getProperty(AMAZON_CATALOG_STATE))!).SP, {}, 'nothing kept: asked again next hour');
  const amz2 = new StockAmazon(); spWorld(amz2);
  amz2.plan = type => (type === FNSKU_REPORT ? { status: 'CANCELLED' } : {});
  const r2 = stockRig(amz2, NOW); await spTable(r2);
  const res = await r2.catalog_('SP');
  assert.match(String(res.details!.fnErr), /^FNSKU report unavailable — old FNSKUs kept: GET_FBA_MYI_UNSUPPRESSED_INVENTORY_DATA ended CANCELLED$/);
  const rows = await r2.catalog.rows('SP');
  assert.deepEqual(rows.map(x => x.fnsku), ['X0OLDMAT', 'X0OLDNAP', null]);
});

test('a report not ready after 45 minutes fails the part', async () => {
  const amz = new StockAmazon(); spWorld(amz);
  amz.plan = type => (type === LISTINGS_REPORT ? { wait: 10_000 } : {});
  const r = stockRig(amz, NOW); await spTable(r);
  await r.catalog_('SP');
  r.clock.t += 40 * 60_000;
  await assert.rejects(r.catalog_('SP'), /GET_MERCHANT_LISTINGS_ALL_DATA not ready after 45 minutes/);
});

test('empty: Amazon lists no listings for a brand that has rows → kept old; a brand with NO rows is not built (the hand values are only in the copy)', async () => {
  const amz = new StockAmazon();
  const r = stockRig(amz, NOW); await spTable(r);
  const before = await r.catalog.rows('SP');
  const res = await r.catalog_('SP');
  assert.equal(res.keptOld, true);
  assert.match(String(res.details!.keptOld), /no listings/);
  assert.deepEqual(await r.catalog.rows('SP'), before);
  await assert.rejects(r.catalog_('CPC'), /^Error: Sellora has no catalog rows for CPC yet: copy it once with CATALOG_SOURCE=erp-sync \(or repl\) first/);
  assert.equal(amz.calls.filter(c => c.includes('CPC')).length, 0);
});

test('both brands: each with its own login and rows; a zipped report reads the same; a missing login names the setting', async () => {
  const amz = new StockAmazon(); spWorld(amz);
  amz.gzip = true;
  amz.data.CPC!.listings = [{ sku: 'CPC-1', asin: 'B0CPC1', name: 'Cushion' }];
  const r = stockRig(amz, NOW); await spTable(r);
  await r.catalog.replaceAll('CPC', [cat('CPC-1', { asin: 'B0CPC1', image_url: 'https://img/c.jpg', parent_asin: 'B0P' })]);
  await r.catalog_('SP'); await r.catalog_('CPC');
  assert.deepEqual((await r.catalog.rows('CPC')).map(x => [x.sku, x.title]), [['CPC-1', 'Cushion']]);
  assert.equal((await r.catalog.rows('SP')).length, 3);
  const r2 = stockRig(new StockAmazon(), NOW, { SP_CLIENT_SECRET: '' }); await spTable(r2);
  await assert.rejects(r2.catalog_('SP'), /^Error: the Amazon login for SP is not set: SP_CLIENT_SECRET \(the droplet's environment\)$/);
});

test('when: once a day from 06:00 Asia/Kolkata; a build equal to the catalog held is not written again (UpdatedAt stays); --full writes', async () => {
  const amz = new StockAmazon(); spWorld(amz);
  amz.data.SP!.listings[1]!.open = '2026-10-01 10:00:00 PDT';   // stays New tomorrow (14 Sep would turn Old: a real change)
  const r = stockRig(amz, NOW); await spTable(r);
  await r.catalog_('SP');
  const first = await r.catalog.rows('SP');
  const n = amz.calls.length;
  r.clock.t = Date.parse('2026-12-12T23:00:00Z');   // 04:30 IST on the 13th: before the slot
  const quiet = await r.catalog_('SP');
  assert.equal(amz.calls.length, n);
  assert.match(String(quiet.details!.same), /next build after 6:00 Asia\/Kolkata/);
  r.clock.t = Date.parse('2026-12-13T00:31:00Z');   // 06:01 IST
  const again = await r.catalog_('SP');
  assert.ok(amz.calls.length > n);
  assert.equal(again.changed, false);
  assert.equal(again.details!.same, 'the build is the same as the catalog held');
  assert.deepEqual(await r.catalog.rows('SP'), first, 'UpdatedAt kept');
  const full = await r.catalog_('SP', true);
  assert.equal(full.changed, true);
  assert.notEqual((await r.catalog.rows('SP'))[0]!.updated_at, first[0]!.updated_at);
  assert.equal(slotDue(Date.parse('2026-12-13T00:29:00Z'), Date.parse('2026-12-12T10:00:00Z'), [6]), false, '05:59 IST');
});

test('the helpers: listings columns (seller-sku | sku, asin1 | asin), the look-up rule, the catalogue item', () => {
  const tsv = ['sku\tasin\titem-name\topen-date', 'A\tB0A\tName A\t2026-01-02 03:04:05 PST', '\tB0X\tno sku\t', 'B\t\tName B\t'].join('\n');
  assert.deepEqual(parseListings(tsv), [['A', 'B0A', 'Name A', '2026-01-02 03:04:05 PST'], ['B', '', 'Name B', '']]);
  assert.deepEqual(lookupsNeeded(parseListings(tsv), { A: ['A', 'B0A', '', 'P', '', '', 'img'] }), [], 'A is known, B has no ASIN');
  assert.deepEqual(itemInfo(item('B0Z', { name: 'N', other: 'first.jpg', parent: 'P1' })), ['N', '', 'first.jpg', 'P1', '', '', '']);
  assert.deepEqual(itemInfo({}), ['', '', '', '', '', '', '']);
});
