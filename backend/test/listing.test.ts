/* Batch 7a — Listing Fix, Images and Feed: the 11 read routes, through the real door (app.inject, no port).
 * A STAND-IN AMAZON answers in the shapes the old code reads; it tells the brands apart by their login (tok-SP / tok-CPC)
 * and their seller id in the path. No network: anything the stand-in does not know fails the test.
 * Answers are compared as JSON TEXT, so field names, order and types are all checked (Apps Script's json_ is
 * JSON.stringify too). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import { loadConfig } from '../src/core/config/env.ts';
import { buildServer } from '../src/server.ts';
import { createServices } from '../src/core/services.ts';
import { MemoryPropertyStore } from '../src/core/gas/properties.ts';
import { MemoryCacheDocStore } from '../src/core/gas/cache-doc.ts';
import { MemoryListingChanges, SupabaseListingChanges } from '../src/core/db/listing-changes.ts';
import { createDb } from '../src/core/db/supabase.ts';
import { LWA_URL, SP_HOSTS } from '../src/core/amazon/types.ts';
import { cutRows } from '../src/modules/listing/logs.ts';
import { priceFromSummary_ } from '../src/modules/research/prices.ts';
import type { Writer } from '../src/core/auth/writer-of.ts';

const MP = 'ATVPDKIKX0DER';
const CREDS = {
  SP_CLIENT_ID: 'id-SP', SP_CLIENT_SECRET: 's', SP_REFRESH_TOKEN: 'r',
  CPC_CLIENT_ID: 'id-CPC', CPC_CLIENT_SECRET: 's', CPC_REFRESH_TOKEN: 'r',
};
const SELLERS = { SP_SELLER_ID: 'SELLERSP', CPC_SELLER_ID: 'SELLERCPC' };

interface Req { method: string; path: string; brand: string; body: unknown }
type Answer = { status?: number; json?: unknown; text?: string; bytes?: Buffer };
type Handler = (r: Req) => Answer | undefined;

/** The stand-in Amazon (+ the plain URLs Amazon hands out: schema files, feed reports). */
function standIn(handler: Handler, files: Record<string, Answer> = {}) {
  const calls: Req[] = [];
  const fetch = async (url: string, init: RequestInit) => {
    const body = typeof init.body === 'string' ? init.body : '';
    if (url === LWA_URL) {
      const brand = /client_id=id-CPC/.test(body) ? 'CPC' : 'SP';
      return new Response(JSON.stringify({ access_token: 'tok-' + brand }), { status: 200 });
    }
    let a: Answer | undefined;
    if (url.startsWith(SP_HOSTS.na)) {
      const tok = (init.headers as Record<string, string>)['x-amz-access-token'] ?? '';
      const r: Req = { method: String(init.method), path: url.slice(SP_HOSTS.na.length), brand: tok.replace('tok-', ''), body: body ? JSON.parse(body) : undefined };
      calls.push(r);
      a = handler(r);
      if (!a) throw new Error('the stand-in Amazon does not know ' + r.method + ' ' + r.path);
    } else {
      a = files[url];
      if (!a) throw new Error('no network in tests: ' + url);
    }
    const payload = a.bytes ?? (a.text !== undefined ? a.text : JSON.stringify(a.json ?? {}));
    return new Response(payload as BodyInit, { status: a.status ?? 200 });
  };
  return { fetch, calls };
}

const nobody = async (): Promise<Writer> => ({ why: 'no token sent' });

async function server(handler: Handler, opts: { files?: Record<string, Answer>; env?: Record<string, string>; noDb?: boolean } = {}) {
  const amazon = standIn(handler, opts.files);
  const config = loadConfig({ LOG_LEVEL: 'silent', API_KEY: 'k', ...CREDS, ...SELLERS, ...(opts.env ?? {}) });
  const props = new MemoryPropertyStore(), changes = new MemoryListingChanges();
  const services = createServices(config, {
    fetch: amazon.fetch,
    overrides: { props, cacheDocs: new MemoryCacheDocStore(), listingChanges: opts.noDb ? null : changes, sleep: async () => undefined },
  });
  const app = await buildServer(config, { writerOf: nobody, services });
  const get = async (q: string) => {
    const r = await app.inject({ method: 'GET', url: '/exec?key=k&' + q });
    assert.equal(r.statusCode, 200, q + ' → ' + r.payload);
    return r.json();
  };
  return { app, get, calls: amazon.calls, props, changes };
}

/** Same JSON text: names, order, types. */
const same = (actual: unknown, expected: unknown) => assert.equal(JSON.stringify(actual), JSON.stringify(expected));
const errorsBody = (code: string, message: string) => ({ errors: [{ code, message }] });
const ROLE = ' (403 means the SP-API app does not have the Product Listing role for this brand, or the refresh token was issued before the role was added and must be re-authorised.)';

/* ================================ limg:get ================================ */

const LISTING_R = {
  sku: 'R-CP-351',
  summaries: [{ asin: 'B0AAAAAAA1', productType: 'PILLOW', status: ['BUYABLE', 'DISCOVERABLE'], itemName: 'Cushion', mainImage: { link: 'https://m/main.jpg' } }],
  attributes: {
    main_product_image_locator: [{ media_location: 'https://m/a.jpg', marketplace_id: MP }],
    other_product_image_locator_2: [{ media_location: 'https://m/b.jpg' }],
    swatch_product_image_locator: [{}],
  },
  issues: [{ severity: 'ERROR', code: '18320', message: 'The main image is missing', attributeNames: ['main_product_image_locator'] }],
};
const CATALOG_R = {
  images: [{ images: [
    { variant: 'MAIN', link: 'S', width: 500, height: 500 }, { variant: 'MAIN', link: 'L', width: 1500, height: 1400 },
    { variant: 'PT01', link: 'p1', width: '1000' }, { variant: 'PT02' },
  ] }],
  summaries: [{ itemName: 'Catalogue title', color: 'Blue', size: '18x18' }],
  relationships: [{ relationships: [{ type: 'VARIATION', parentAsins: ['B0PARENT01'] }] }],
};

test('limg:get (SP, by SKU): our listing + the catalogue, largest picture per slot, issues — Apps Script\'s answer', async () => {
  const s = await server(r => {
    if (r.path === `/listings/2021-08-01/items/SELLERSP/R-CP-351?marketplaceIds=${MP}&includedData=summaries,attributes,issues`) return { json: LISTING_R };
    if (r.path === `/catalog/2022-04-01/items/B0AAAAAAA1?marketplaceIds=${MP}&includedData=images,summaries,relationships`) return { json: CATALOG_R };
  });
  same(await s.get('limg=get&brand=SP&sku=%20R-CP-351%20'), {
    ok: true, brand: 'SP', seller: 'SELLERSP', sku: 'R-CP-351', asin: 'B0AAAAAAA1', productType: 'PILLOW', status: ['BUYABLE', 'DISCOVERABLE'],
    title: 'Cushion', mainImage: 'https://m/main.jpg', listing: { MAIN: 'https://m/a.jpg', PT02: 'https://m/b.jpg' },
    catalog: { MAIN: { w: 1500, h: 1400, link: 'L' }, PT01: { w: 1000, h: 0, link: 'p1' } }, catalogError: '',
    parent: 'B0PARENT01', color: 'Blue', size: '18x18',
    issues: [{ severity: 'ERROR', code: '18320', message: 'The main image is missing', attrs: ['main_product_image_locator'] }],
    skuChoices: null,
  });
  assert.deepEqual(s.calls.map(c => [c.method, c.brand]), [['GET', 'SP'], ['GET', 'SP']]);
  await s.app.close();
});

test('limg:get (CPC, by ASIN): the SKU choices, then the listing; a catalogue error goes in catalogError', async () => {
  const s = await server(r => {
    if (r.path === `/listings/2021-08-01/items/SELLERCPC?marketplaceIds=${MP}&identifiers=B0CCCCCCC1&identifiersType=ASIN&includedData=summaries&pageSize=20`)
      return { json: { items: [{ sku: 'CPC-1', summaries: [{ status: ['BUYABLE'], fnSku: 'X00F' }] }, { sku: 'CPC-1-MFN', summaries: [{}] }] } };
    if (r.path === `/listings/2021-08-01/items/SELLERCPC/CPC-1?marketplaceIds=${MP}&includedData=summaries,attributes,issues`) return { json: { sku: 'CPC-1' } };
    if (r.path.startsWith('/catalog/2022-04-01/items/B0CCCCCCC1')) return { status: 404, json: errorsBody('NOT_FOUND', 'no item') };
  });
  same(await s.get('limg=get&brand=cpc&asin=b0ccccccc1'), {
    ok: true, brand: 'CPC', seller: 'SELLERCPC', sku: 'CPC-1', asin: 'B0CCCCCCC1', productType: '', status: [], title: '', mainImage: '',
    listing: {}, catalog: {}, catalogError: 'Catalogue — Amazon answered 404: NOT_FOUND: no item', parent: '', color: '', size: '', issues: [],
    skuChoices: [{ sku: 'CPC-1', status: 'BUYABLE', fnsku: 'X00F' }, { sku: 'CPC-1-MFN', status: '', fnsku: '' }],
  });
  assert.ok(s.calls.every(c => c.brand === 'CPC'), 'CPC\'s login for every call');
  await s.app.close();
});

test('limg:get: empty, missing parameter, Amazon error (403 names the role)', async () => {
  const s = await server(r => {
    if (r.path.includes('identifiers=B0EMPTY001')) return { json: { items: [] } };
    if (r.path.startsWith('/listings/2021-08-01/items/SELLERSP/DENIED')) return { status: 403, json: errorsBody('Unauthorized', 'Access to requested resource is denied.') };
  });
  same(await s.get('limg=get&brand=SP&asin=B0EMPTY001'), { ok: false, error: 'This brand has no listing on B0EMPTY001. Is it the other brand?' });
  same(await s.get('limg=get&brand=SP'), { ok: false, error: 'Give a SKU or an ASIN.' });
  same(await s.get('limg=get&brand=SP&asin=short'), { ok: false, error: 'Give a SKU or an ASIN.' });
  same(await s.get('limg=get&brand=SP&sku=DENIED'), {
    ok: false, status: 403, error: 'Reading listing DENIED — Amazon answered 403: Unauthorized: Access to requested resource is denied.' + ROLE, role: false, seller: 'SELLERSP',
  });
  await s.app.close();
});

test('seller id (limgSeller_): the setting; else asked of the Fees API once (a read) and kept; the same errors', async () => {
  const s = await server(r => {
    if (r.method === 'POST' && r.path === '/products/fees/v0/items/B0AAAAAAA1/feesEstimate') {
      const q = r.body as { FeesEstimateRequest: { MarketplaceId: string; PriceToEstimateFees: unknown } };
      assert.equal(q.FeesEstimateRequest.MarketplaceId, MP);
      return { json: { payload: { FeesEstimateResult: { FeesEstimateIdentifier: { SellerId: 'AFOUND' } } } } };
    }
    if (r.method === 'POST') return { status: 400, json: errorsBody('InvalidInput', 'x') };
    if (r.path.startsWith('/listings/2021-08-01/items/AFOUND?')) return { json: { items: [] } };
  }, { env: { SP_SELLER_ID: '', CPC_SELLER_ID: '' } });
  assert.equal((await s.get('limg=get&brand=SP&asin=B0AAAAAAA1')).error, 'This brand has no listing on B0AAAAAAA1. Is it the other brand?');
  assert.equal(await s.props.getProperty('SP_SELLER_ID'), 'AFOUND', 'kept (job_cursor)');
  await s.get('limg=get&brand=SP&asin=B0AAAAAAA1');
  assert.equal(s.calls.filter(c => c.method === 'POST').length, 1, 'asked once');
  same(await s.get('lfix=get&brand=CPC&sku=X'), { ok: false, error: 'No ASIN to ask Amazon for the seller id with. Set Script Property CPC_SELLER_ID.' });
  same(await s.get('limg=get&brand=CPC&asin=B0NOSELLER'), { ok: false, error: 'Amazon did not name the seller id (fees answered 400). Set Script Property CPC_SELLER_ID.' });
  await s.app.close();
});

/* ================================ limg:page ================================ */

const PAGE_ITEMS = [
  {
    sku: 'A', summaries: [{ asin: 'B0PAGE0001', status: ['BUYABLE'], productType: 'PILLOW', itemName: 'x'.repeat(200), mainImage: { link: 'm' } }],
    attributes: { parentage_level: [{ value: 'child' }], child_parent_sku_relationship: [{ parent_sku: 'PA' }], color: [{ value: 'Red' }], other_product_image_locator_1: [{ media_location: 'u1' }] },
    issues: [
      { severity: 'ERROR', code: '1', message: 'E1', attributeNames: ['a', 'b', 'c', 'd', 'e'], enforcements: { actions: [{ action: 'SEARCH_SUPPRESSED' }] } },
      { severity: 'WARNING', code: '2', message: 'W' },
    ],
  },
  { sku: 'B', summaries: [{ asin: 'B0PAGE0002' }], attributes: { size: [{}] } },
];

test('limg:page (SP): pages walked with the token, each listing shaped, the live catalogue added — as limgPage_', async () => {
  const base = `/listings/2021-08-01/items/SELLERSP?marketplaceIds=${MP}&includedData=summaries,attributes,issues&pageSize=20&sortBy=sku&sortOrder=ASC`;
  const s = await server(r => {
    if (r.path === base) return { json: { numberOfResults: 3, items: PAGE_ITEMS, pagination: { nextToken: 'T/2' } } };
    if (r.path === base + '&pageToken=T%2F2') return { json: { numberOfResults: 3, items: [{ sku: 'C' }] } };
    if (r.path === `/catalog/2022-04-01/items?marketplaceIds=${MP}&identifiers=B0PAGE0001,B0PAGE0002&identifiersType=ASIN&pageSize=20&includedData=images,relationships`)
      return { json: { items: [{ asin: 'B0PAGE0001', images: [{ images: [{ variant: 'MAIN', link: 'x', width: 10 }, { variant: 'MAIN', link: 'y', width: 20 }] }], relationships: [{ relationships: [{ parentAsins: ['P1'] }] }] }] } };
  });
  same(await s.get('limg=page&brand=SP'), {
    ok: true,
    items: [
      { sku: 'A', asin: 'B0PAGE0001', st: 'BUYABLE', pt: 'PILLOW', t: 'x'.repeat(160), main: 'm', lvl: 'child', psku: 'PA', c: 'Red', z: '', img: { PT01: 'u1' },
        ie: 1, iw: 1, im: 'E1', iss: [{ s: 'E', c: '1', m: 'E1', a: ['a', 'b', 'c', 'd'], e: ['SEARCH_SUPPRESSED'] }, { s: 'W', c: '2', m: 'W', a: [] }], live: { MAIN: 'y' }, pa: 'P1' },
      // size: [{}] has no .value → undefined → the field is left out of the JSON, exactly as Apps Script's JSON.stringify does
      { sku: 'B', asin: 'B0PAGE0002', st: '', pt: '', t: '', main: '', lvl: '', psku: '', c: '', img: {}, ie: 0, iw: 0, im: '', iss: [], liveErr: 'not in catalogue' },
      { sku: 'C', asin: '', st: '', pt: '', t: '', main: '', lvl: '', psku: '', c: '', z: '', img: {}, ie: 0, iw: 0, im: '', iss: [] },
    ],
    next: '', total: 3, pages: 2,
  });
  await s.app.close();
});

test('limg:page: count=1 with a date window; pages=1 stops with the next token; empty; an error mid-walk keeps what was read (CPC)', async () => {
  const s = await server(r => {
    if (r.path === `/listings/2021-08-01/items/SELLERCPC?marketplaceIds=${MP}&includedData=summaries&pageSize=1&createdAfter=2026-01-01T00%3A00%3A00Z&createdBefore=2026-02-01`)
      return { json: { numberOfResults: 1234 } };
    if (r.path.startsWith('/listings/2021-08-01/items/SELLERCPC?') && r.path.includes('pageToken=T2')) return { status: 500, text: 'Internal' };
    if (r.path.startsWith('/listings/2021-08-01/items/SELLERCPC?')) return { json: { numberOfResults: 2, items: [{ sku: 'C1' }], pagination: { nextToken: 'T2' } } };
    if (r.path.startsWith('/listings/2021-08-01/items/SELLERSP?')) return { json: { numberOfResults: 0 } };
  });
  same(await s.get('limg=page&brand=CPC&count=1&after=2026-01-01T00:00:00Z&before=2026-02-01'), { ok: true, total: 1234 });
  const one = await s.get('limg=page&brand=CPC&pages=1');
  same([one.items.length, one.next, one.total, one.pages], [1, 'T2', 2, 1]);
  same(await s.get('limg=page&brand=SP'), { ok: true, items: [], next: '', total: 0, pages: 1 });
  const c1 = { sku: 'C1', asin: '', st: '', pt: '', t: '', main: '', lvl: '', psku: '', c: '', z: '', img: {}, ie: 0, iw: 0, im: '', iss: [] };
  same(await s.get('limg=page&brand=CPC'), { ok: false, status: 500, error: 'Listing page — Amazon answered 500: {"raw":"Internal"}', items: [c1], next: 'T2' });
  assert.ok(s.calls.filter(c => c.path.includes('SELLERCPC')).every(c => c.brand === 'CPC'));
  await s.app.close();
});

/* ================================ lfix:get ================================ */

test('lfix:get: the listing with every issue and attribute; empty; missing SKU; Amazon error; both brands', async () => {
  const s = await server(r => {
    if (r.path === `/listings/2021-08-01/items/SELLERSP/S%201?marketplaceIds=${MP}&includedData=summaries,attributes,issues`) return { json: {
      sku: 'S 1', summaries: [{ asin: 'B0FIX00001', productType: 'PILLOW', status: ['BUYABLE'], itemName: 'T', mainImage: { link: 'm' } }],
      issues: [{ severity: 'ERROR', code: '90244', message: 'Bad', attributeNames: ['item_name'], categories: ['INVALID_ATTRIBUTE'], enforcements: { actions: [{ action: 'LISTING_SUPPRESSED' }, {}] } },
        { severity: 'WARNING', code: '1', message: 'w', enforcements: { actions: [] } }],
      attributes: { item_name: [{ value: 'T', marketplace_id: MP }] },
    } };
    if (r.path.startsWith('/listings/2021-08-01/items/SELLERCPC/S2?')) return { json: {} };
    if (r.path.startsWith('/listings/2021-08-01/items/SELLERSP/S3?')) return { status: 404, json: errorsBody('NOT_FOUND', 'SKU not found') };
  });
  same(await s.get('lfix=get&brand=SP&sku=S%201'), {
    ok: true, brand: 'SP', sku: 'S 1', asin: 'B0FIX00001', productType: 'PILLOW', status: ['BUYABLE'], title: 'T', mainImage: 'm',
    issues: [
      { severity: 'ERROR', code: '90244', message: 'Bad', attrs: ['item_name'], cats: ['INVALID_ATTRIBUTE'], enforced: true, acts: ['LISTING_SUPPRESSED'] },
      { severity: 'WARNING', code: '1', message: 'w', attrs: [], cats: [], enforced: false, acts: [] },
    ],
    attributes: { item_name: [{ value: 'T', marketplace_id: MP }] },
  });
  same(await s.get('lfix=get&brand=CPC&sku=S2'), { ok: true, brand: 'CPC', sku: 'S2', asin: '', productType: '', status: [], title: '', mainImage: '', issues: [], attributes: {} });
  same(await s.get('lfix=get&brand=SP'), { ok: false, error: 'Give a SKU.' });
  same(await s.get('lfix=get&brand=SP&sku=S3'), { ok: false, status: 404, error: 'Reading listing S3 — Amazon answered 404: NOT_FOUND: SKU not found' });
  assert.equal(s.calls.find(c => c.path.includes('SELLERCPC'))!.brand, 'CPC');
  await s.app.close();
});

/* ================================ lfix:schema ================================ */

const SCHEMA_DOC = {
  required: ['item_name', 'brand'],
  properties: {
    item_name: { title: 'Item Name', description: 'd', maxItems: 1, items: { required: ['value'], properties: {
      value: { title: 'Value', type: 'string', maxLength: 200, maxUtf8ByteLength: 800 }, marketplace_id: {}, language_tag: {} } } },
    unit_count: { title: 'Unit Count', items: { properties: {
      value: { type: 'number', minimum: 0 },
      type: { title: 'Type', properties: { value: { title: 'Unit', type: 'string', enum: ['Count', 'Ounce'], enumNames: ['Count', 'Ounce'] }, language_tag: { type: 'string' } } } } } },
    color: { title: 'Color', items: { properties: { value: { type: 'string', anyOf: [{ type: 'string' }, { enum: ['red', 'blue'], enumNames: ['Red', 'Blue'] }] } } } },
    plain: { title: 'Plain' },
  },
};
const SHAPES = {
  item_name: { name: 'item_name', title: 'Item Name', description: 'd', fields: [{ field: 'value', title: 'Value', type: 'string', maxLength: 200, maxBytes: 800 }], required: ['value'], maxItems: 1 },
  unit_count: { name: 'unit_count', title: 'Unit Count', description: '', fields: [
    { field: 'value', title: 'value', type: 'number', minimum: 0 }, { field: 'type', title: 'Type', type: '' },
    { field: 'type.value', title: 'Type · Unit', type: 'string', enum: ['Count', 'Ounce'], enumNames: ['Count', 'Ounce'] },
    { field: 'type.language_tag', title: 'Type · language_tag', type: 'string' }], required: [] },
  color: { name: 'color', title: 'Color', description: '', fields: [{ field: 'value', title: 'value', type: 'string', enum: ['red', 'blue'], enumNames: ['Red', 'Blue'] }], required: [] },
  plain: { name: 'plain', title: 'Plain', description: '', fields: [] },
  nope: { name: 'nope', missing: true },
};

test('lfix:schema: the product type\'s schema cut down per attribute; the second ask comes from the cache (no _required); per brand', async () => {
  const s = await server(r => {
    if (r.path === `/definitions/2020-09-01/productTypes/PILLOW?marketplaceIds=${MP}&requirements=LISTING&locale=en_US`)
      return { json: { schema: { link: { resource: 'https://schemas.example/PILLOW.json' } }, requirements: 'LISTING' } };
  }, { files: { 'https://schemas.example/PILLOW.json': { json: SCHEMA_DOC } } });
  same(await s.get('lfix=schema&brand=SP&pt=pillow&attrs=item_name,%20unit_count,color,plain,nope,'), {
    ok: true, productType: 'PILLOW', attrs: { ...SHAPES, _required: ['item_name', 'brand'] },
  });
  same(await s.get('lfix=schema&brand=SP&pt=PILLOW&attrs=item_name'), { ok: true, productType: 'PILLOW', attrs: { item_name: SHAPES.item_name } });
  assert.equal(s.calls.length, 1, 'from the script cache: Amazon not asked again');
  await s.get('lfix=schema&brand=CPC&pt=PILLOW&attrs=item_name');
  assert.deepEqual(s.calls.map(c => c.brand), ['SP', 'CPC'], 'the cache is per brand');
  await s.app.close();
});

test('lfix:schema: missing parameters, Amazon error, no schema link, the schema file unreadable', async () => {
  const s = await server(r => {
    if (r.path.includes('/productTypes/BAD?')) return { status: 400, json: errorsBody('InvalidInput', 'bad type') };
    if (r.path.includes('/productTypes/NOLINK?')) return { json: { schema: {} } };
    if (r.path.includes('/productTypes/GONE?')) return { json: { schema: { link: { resource: 'https://schemas.example/GONE.json' } } } };
  }, { files: { 'https://schemas.example/GONE.json': { status: 403, text: 'AccessDenied' } } });
  same(await s.get('lfix=schema&brand=SP&pt=PILLOW'), { ok: false, error: 'Give a product type and the attributes.' });
  same(await s.get('lfix=schema&brand=SP&attrs=a'), { ok: false, error: 'Give a product type and the attributes.' });
  same(await s.get('lfix=schema&brand=SP&pt=BAD&attrs=a'), { ok: false, error: 'Product type BAD — Amazon answered 400: InvalidInput: bad type' });
  same(await s.get('lfix=schema&brand=CPC&pt=NOLINK&attrs=a'), { ok: false, error: 'Amazon sent no schema for NOLINK' });
  same(await s.get('lfix=schema&brand=SP&pt=GONE&attrs=a'), { ok: false, error: 'The schema for GONE could not be read (403)' });
  await s.app.close();
});

/* ================================ lfix:content ================================ */

test('lfix:content: title / bullets / description / search terms per SKU, the ones Amazon lacks in missing; errors; both brands', async () => {
  const s = await server(r => {
    if (r.path === `/listings/2021-08-01/items/SELLERSP?marketplaceIds=${MP}&identifiers=S1,S%202,S3&identifiersType=SKU&pageSize=20&includedData=summaries,attributes`) return { json: { items: [
      { sku: 'S1', summaries: [{ productType: 'PILLOW', asin: 'B0CONT0001' }], attributes: { item_name: [{ value: 'T' }], bullet_point: [{ value: 'b1' }, { value: 'b2' }], color: [{ value: 'Red' }] } },
      { sku: 'S 2' },
    ] } };
    if (r.path.startsWith('/listings/2021-08-01/items/SELLERCPC?')) return { json: {} };
    if (r.path.includes('identifiers=BAD')) return { status: 400, json: errorsBody('InvalidInput', 'bad sku') };
  });
  same(await s.get('lfix=content&brand=SP&skus=S1,%20S%202,S3,'), {
    ok: true,
    items: {
      S1: { productType: 'PILLOW', asin: 'B0CONT0001', item_name: [{ value: 'T' }], bullet_point: [{ value: 'b1' }, { value: 'b2' }], product_description: [], generic_keyword: [] },
      'S 2': { productType: '', asin: '', item_name: [], bullet_point: [], product_description: [], generic_keyword: [] },
    },
    missing: ['S3'],
  });
  same(await s.get('lfix=content&brand=CPC&skus=C1'), { ok: true, items: {}, missing: ['C1'] });
  same(await s.get('lfix=content&brand=SP&skus=%20,'), { ok: false, error: 'Give the SKUs.' });
  same(await s.get('lfix=content&brand=SP&skus=BAD'), { ok: false, status: 400, error: 'Reading content — Amazon answered 400: InvalidInput: bad sku' });
  assert.equal(s.calls.find(c => c.path.includes('SELLERCPC'))!.brand, 'CPC');
  await s.app.close();
});

/* ================================ lfix:cat (Code.gs inline) ================================ */

test('lfix:cat: Amazon\'s catalog items as they are; only upper-case 10-character ASINs are asked; errors; both brands', async () => {
  const items = [{ asin: 'B0CAT00001', relationships: [{ marketplaceId: MP, relationships: [] }], attributes: { color: [{ value: 'Red' }] } }];
  const s = await server(r => {
    if (r.path === `/catalog/2022-04-01/items?marketplaceIds=${MP}&identifiers=B0CAT00001,B0CAT00003&identifiersType=ASIN&pageSize=20&includedData=relationships,attributes`)
      return r.brand === 'SP' ? { json: { items } } : { json: {} };
    if (r.path.includes('identifiers=&')) return { status: 400, json: errorsBody('InvalidInput', 'identifiers is required') };
  });
  same(await s.get('lfix=cat&brand=SP&asins=B0CAT00001,%20b0cat00002,B0CAT00003,toolong'), { ok: true, items });
  same(await s.get('lfix=cat&brand=CPC&asins=B0CAT00001,B0CAT00003'), { ok: true, items: [] });
  // no ASIN: Code.gs still asks Amazon (with an empty list) and passes on Amazon's error
  same(await s.get('lfix=cat&brand=SP'), { ok: false, status: 400, error: 'Reading catalog — Amazon answered 400: InvalidInput: identifiers is required' });
  assert.deepEqual(s.calls.map(c => c.brand), ['SP', 'CPC', 'SP']);
  await s.app.close();
});

/* ================================ lfix:comp (ListingCreate.gs) ================================ */

test('lfix:comp: competitors\' catalog facts + buy-box price, not-found ASINs listed; errors; a price failure = 0', async () => {
  const comp = {
    asin: 'B0COMP0001',
    summaries: [{ itemName: 'Rival', brandName: 'Acme', browseClassification: { displayName: 'Throw Pillows' } }],
    productTypes: [{ productType: 'PILLOW' }],
    salesRanks: [{ classificationRanks: [{ rank: '42', title: 'Throw Pillows' }], displayGroupRanks: [{ rank: 1000, title: 'Home' }] }],
    classifications: [{ classifications: [{ displayName: 'Throw Pillows', parent: { displayName: 'Pillows', parent: { displayName: 'Home', parent: { displayName: '' } } } }] }],
    attributes: { item_name: [{ value: 'Rival' }], main_product_image_locator: [{}], other_product_image_locator_1: [{}], bullet_point: Array.from({ length: 12 }, (_, i) => ({ value: 'b' + i })) },
  };
  const s = await server(r => {
    if (r.path === `/catalog/2022-04-01/items?marketplaceIds=${MP}&identifiers=B0COMP0001,B0COMP0002&identifiersType=ASIN&pageSize=20&includedData=attributes,summaries,salesRanks,productTypes,classifications`)
      return { json: { items: r.brand === 'SP' ? [comp] : [{ asin: 'B0COMP0001' }] } };
    if (r.path === '/batches/products/pricing/v0/itemOffers') {
      assert.deepEqual((r.body as { requests: { uri: string }[] }).requests.map(q => q.uri), ['/products/pricing/v0/items/B0COMP0001/offers', '/products/pricing/v0/items/B0COMP0002/offers']);
      if (r.brand === 'CPC') return { status: 500, text: 'down' };
      return { json: { responses: [{ request: { uri: '/products/pricing/v0/items/B0COMP0001/offers' }, body: { payload: { ASIN: 'B0COMP0001', Summary: { BuyBoxPrices: [{ LandedPrice: { Amount: '24.99' } }] } } } }] } };
    }
    if (r.path.startsWith('/products/pricing/v0/items/')) return r.brand === 'SP' ? { json: { payload: { Summary: { LowestPrices: [{ ListingPrice: { Amount: 9.5 } }] } } } } : { status: 404, json: errorsBody('NOT_FOUND', 'x') };
    if (r.path.includes('identifiers=B0COMPERR1')) return { status: 400, json: errorsBody('InvalidInput', 'bad') };
    if (r.path.includes('identifiers=B0COMPNONE')) return { json: { items: [] } };
  });
  same(await s.get('lfix=comp&brand=SP&asins=b0comp0001,B0COMP0001,B0COMP0002,X'), {
    ok: true,
    items: [{ asin: 'B0COMP0001', title: 'Rival', brand: 'Acme', pt: 'PILLOW', browse: 'Throw Pillows', path: 'Home › Pillows › Throw Pillows',
      rank: { r: 42, c: 'Throw Pillows' }, price: 24.99,
      attributes: { item_name: [{ value: 'Rival' }], bullet_point: Array.from({ length: 10 }, (_, i) => ({ value: 'b' + i })) } }],
    notFound: ['B0COMP0002'],
  });
  assert.deepEqual(s.calls.filter(c => c.path.startsWith('/products/pricing')).map(c => c.path), [`/products/pricing/v0/items/B0COMP0002/offers?MarketplaceId=${MP}&ItemCondition=New`],
    'only the unpriced one is asked again');
  same(await s.get('lfix=comp&brand=CPC&asins=B0COMP0001,B0COMP0002'), {
    ok: true, items: [{ asin: 'B0COMP0001', title: '', brand: '', pt: '', browse: '', path: '', rank: null, price: 0, attributes: {} }], notFound: ['B0COMP0002'],
  });
  same(await s.get('lfix=comp&brand=SP&asins=B0COMPNONE'), { ok: true, items: [], notFound: ['B0COMPNONE'] });
  same(await s.get('lfix=comp&brand=SP&asins=nope'), { ok: false, error: 'Give 1 to 5 ASINs.' });
  same(await s.get('lfix=comp&brand=SP&asins=B0COMPERR1'), { ok: false, status: 400, error: 'Reading the competitors — Amazon answered 400: InvalidInput: bad' });
  await s.app.close();
});

test('priceFromSummary_: buy box landed, else listing, else the lowest price; 0 when none', () => {
  assert.equal(priceFromSummary_({ BuyBoxPrices: [{ LandedPrice: { Amount: '12.5' } }] }), 12.5);
  assert.equal(priceFromSummary_({ BuyBoxPrices: [{ ListingPrice: { Amount: 11 } }] }), 11);
  assert.equal(priceFromSummary_({ BuyBoxPrices: [{}], LowestPrices: [{ LandedPrice: { Amount: '7' } }] }), 7);
  assert.equal(priceFromSummary_({}), 0);
});

/* ================================ lfeed:status + lfeed:log ================================ */

const REPORT = { header: {}, summary: { errors: 1, warnings: 0, messagesProcessed: 2 }, issues: [{ messageId: 1, severity: 'ERROR', code: '8541', message: 'conflict', attributeNames: ['item_name'] }] };

test('lfeed:status: in progress; done → the (gzipped) report, and one "feed report" log row; both brands', async () => {
  const s = await server(r => {
    if (r.path === '/feeds/2021-06-30/feeds/50001') return { json: { processingStatus: 'IN_PROGRESS' } };
    if (r.path === '/feeds/2021-06-30/feeds/50002') return { json: { processingStatus: 'DONE', resultFeedDocumentId: 'amzn1.tortuga/doc' } };
    if (r.path === '/feeds/2021-06-30/documents/amzn1.tortuga%2Fdoc') return { json: { url: 'https://tortuga.example/report', compressionAlgorithm: 'GZIP' } };
    if (r.path === '/feeds/2021-06-30/feeds/50003') return { json: { processingStatus: 'FATAL' } };
  }, { files: { 'https://tortuga.example/report': { bytes: gzipSync(JSON.stringify(REPORT)) } } });
  same(await s.get('lfeed=status&brand=SP&feedId=50001'), { ok: true, feedId: '50001', status: 'IN_PROGRESS', done: false });
  same(await s.get('lfeed=status&brand=CPC&feedId=%2050002%20'), {
    ok: true, feedId: '50002', status: 'DONE', done: true, summary: REPORT.summary,
    issues: [{ messageId: 1, severity: 'ERROR', code: '8541', message: 'conflict', attrs: ['item_name'] }],
  });
  same(await s.get('lfeed=status&brand=SP&feedId=50003'), { ok: true, feedId: '50003', status: 'FATAL', done: true });
  assert.deepEqual(s.calls.map(c => c.brand), ['SP', 'CPC', 'CPC', 'SP']);
  assert.equal(s.changes.entries.length, 1, 'one log row: the report that was read');
  const cells = s.changes.entries[0]!.row as string[];
  assert.equal(cells.length, 12);
  same(cells.slice(1), ['', 'CPC', '', 'feed report', '', '', '', 'DONE — ' + JSON.stringify(REPORT.summary), '50002', '',
    JSON.stringify([{ messageId: 1, severity: 'ERROR', code: '8541', message: 'conflict', attrs: ['item_name'] }])]);
  assert.match(cells[0]!, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);

  // …and lfeed:log reads it back
  const log = await s.get('lfeed=log&brand=CPC');
  same(log.rows.map((r: Record<string, unknown>) => [r.by, r.brand, r.pt, r.way, r.n, r.partial, r.full, r.feedId, r.skus, r.each]),
    [['', 'CPC', '', 'feed report', 0, 0, 0, '50002', '', [{ messageId: 1, severity: 'ERROR', code: '8541', message: 'conflict', attrs: ['item_name'] }]]]);
  await s.app.close();
});

test('lfeed:status: a bad feed id, Amazon errors, a report that is not JSON', async () => {
  const s = await server(r => {
    if (r.path === '/feeds/2021-06-30/feeds/404') return { status: 404, json: errorsBody('NotFound', 'no feed') };
    if (r.path === '/feeds/2021-06-30/feeds/7') return { json: { processingStatus: 'DONE', resultFeedDocumentId: 'd7' } };
    if (r.path === '/feeds/2021-06-30/documents/d7') return { status: 403, json: errorsBody('Unauthorized', 'denied') };
    if (r.path === '/feeds/2021-06-30/feeds/8') return { json: { processingStatus: 'CANCELLED', resultFeedDocumentId: 'd8' } };
    if (r.path === '/feeds/2021-06-30/documents/d8') return { json: { url: 'https://tortuga.example/d8' } };
  }, { files: { 'https://tortuga.example/d8': { text: '<html>no</html>' } } });
  same(await s.get('lfeed=status&brand=SP'), { ok: false, error: 'Give the feed id.' });
  same(await s.get('lfeed=status&brand=SP&feedId=12a'), { ok: false, error: 'Give the feed id.' });
  same(await s.get('lfeed=status&brand=SP&feedId=404'), { ok: false, status: 404, error: 'Reading the feed — Amazon answered 404: NotFound: no feed' });
  same(await s.get('lfeed=status&brand=SP&feedId=7'), { ok: true, feedId: '7', status: 'DONE', done: true, report: false,
    error: 'Reading the feed report — Amazon answered 403: Unauthorized: denied' + ROLE });
  same(await s.get('lfeed=status&brand=CPC&feedId=8'), { ok: true, feedId: '8', status: 'CANCELLED', done: true, report: false, error: 'Amazon\'s report is not JSON: <html>no</html>' });
  assert.equal(s.changes.entries.length, 0, 'no report read, no log row');
  await s.app.close();
});

test('lfeed:log: the last 100 rows, newest first, one brand or all; each row\'s list parsed (bad → []); empty', async () => {
  const s = await server(() => undefined);
  same(await s.get('lfeed=log&brand=SP'), { ok: true, rows: [] });
  const row = (at: string, brand: string, result: string, each: string) =>
    [at, 'a@b.c', brand, 'PILLOW', 'items', 2, 1, 1, result, '', 'S1, S2', each];
  await s.changes.append({ log: 'LFEED_SENT', kind: 'feed', row: row('t1', 'SP', 'first', '[{"sku":"S1","ok":true}]') });
  await s.changes.append({ log: 'LFEED_SENT', kind: 'feed', row: row('t2', 'CPC', 'second', '[]') });
  await s.changes.append({ log: 'LIMG_LOG', kind: 'image', row: { sku: 'other log' } });
  await s.changes.append({ log: 'LFEED_SENT', kind: 'feed', row: row('t3', 'SP', 'third', '[{"cut') });
  same(await s.get('lfeed=log&brand=sp'), { ok: true, rows: [
    { at: 't3', by: 'a@b.c', brand: 'SP', pt: 'PILLOW', way: 'items', n: 2, partial: 1, full: 1, result: 'third', feedId: '', skus: 'S1, S2', each: [] },
    { at: 't1', by: 'a@b.c', brand: 'SP', pt: 'PILLOW', way: 'items', n: 2, partial: 1, full: 1, result: 'first', feedId: '', skus: 'S1, S2', each: [{ sku: 'S1', ok: true }] },
  ] });
  assert.deepEqual((await s.get('lfeed=log')).rows.map((r: { result: string }) => r.result), ['third', 'second', 'first']);
  assert.deepEqual((await s.get('lfeed=log&brand=CPC')).rows.map((r: { result: string }) => r.result), ['second']);
  for (let i = 0; i < 120; i++) await s.changes.append({ log: 'LFEED_SENT', kind: 'feed', row: row('n' + i, 'SP', 'r' + i, '[]') });
  const all = (await s.get('lfeed=log')).rows;
  assert.equal(all.length, 100);
  assert.equal(all[0].result, 'r119');
  await s.app.close();
});

/* ================================ limg:history + lfix:history ================================ */

test('limg:history / lfix:history: the Property log\'s list, newest first, by SKU or all; empty; the 8,500-character cut', async () => {
  const s = await server(() => undefined);
  same(await s.get('limg=history'), { ok: true, rows: [] });
  same(await s.get('lfix=history&sku=X'), { ok: true, rows: [] });
  const img = (sku: string, at: string) => ({ at, by: 'a@b.c', brand: 'SP', sku, set: { MAIN: 'https://m/x.jpg' }, status: 'ACCEPTED', submissionId: 'sub-' + at });
  const fix = (sku: string, at: string, brand: string) => ({ at, by: '', brand, sku, paths: ['replace /attributes/item_name'], status: 'ACCEPTED', submissionId: '' });
  await s.changes.append({ log: 'LIMG_LOG', kind: 'image', row: img('S1', 't1') });
  await s.changes.append({ log: 'LFIX_LOG', kind: 'attr', row: fix('S1', 't2', 'CPC') });
  await s.changes.append({ log: 'LIMG_LOG', kind: 'image', row: img('S2', 't3') });
  await s.changes.append({ log: 'LFIX_LOG', kind: 'create', row: fix('S9', 't4', 'SP') });
  same(await s.get('limg=history'), { ok: true, rows: [img('S2', 't3'), img('S1', 't1')] });
  same(await s.get('limg=history&sku=S1'), { ok: true, rows: [img('S1', 't1')] });
  same(await s.get('lfix=history'), { ok: true, rows: [fix('S9', 't4', 'SP'), fix('S1', 't2', 'CPC')] });
  same(await s.get('lfix=history&brand=CPC&sku=S1'), { ok: true, rows: [fix('S1', 't2', 'CPC')] }, );

  const big = Array.from({ length: 300 }, (_, i) => ({ at: 'row' + i, pad: 'x'.repeat(150) }));
  const cut = cutRows(big);
  assert.ok(JSON.stringify(cut).length <= 8500 && JSON.stringify(cutRows(big.slice(0, cut.length + 1))).length <= 8500);
  assert.ok(JSON.stringify(big.slice(0, cut.length + 1)).length > 8500, 'the longest newest-first run that fits');
  assert.deepEqual(cutRows([{ huge: 'x'.repeat(9000) }, { a: 1 }]), [{ huge: 'x'.repeat(9000) }], 'one row is always kept');
  await s.app.close();
});

test('history and the feed log without a database: a clear error naming the settings (never a value)', async () => {
  const s = await server(() => undefined, { noDb: true });
  const want = { ok: false, error: 'The listing change log is not set up on this backend (not set: SUPABASE_URL, SUPABASE_SERVICE_KEY).' };
  same(await s.get('limg=history'), want);
  same(await s.get('lfix=history'), want);
  same(await s.get('lfeed=log'), want);
  await s.app.close();
});

test('listing_changes (Supabase): the old row kept whole in request, read back by log, newest first', async () => {
  const reqs: { method: string; url: string; body: unknown }[] = [];
  const f = (async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = decodeURIComponent(String(input instanceof Request ? input.url : input));
    reqs.push({ method: init.method ?? 'GET', url, body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined });
    return new Response(init.method === 'POST' ? null : JSON.stringify([{ request: { log: 'LIMG_LOG', row: { sku: 'S2' } } }, { request: { log: 'LIMG_LOG', row: { sku: 'S1' } } }]),
      { status: init.method === 'POST' ? 201 : 200, headers: { 'content-type': 'application/json' } });
  }) as unknown as typeof fetch;
  const store = new SupabaseListingChanges(createDb({ SUPABASE_URL: 'https://proj.supabase.co', SUPABASE_SERVICE_KEY: 'k' }, { fetch: f })!);
  await store.append({ log: 'LFEED_SENT', kind: 'feed', row: ['t', '', 'SP'], brand: 'SP', status: 'DONE', feedId: '5' });
  assert.match(reqs[0]!.url, /\/rest\/v1\/listing_changes/);
  assert.deepEqual(reqs[0]!.body, { kind: 'feed', brand: 'SP', sku: null, who_email: null, request: { log: 'LFEED_SENT', row: ['t', '', 'SP'] },
    preview_only: false, amazon_status: 'DONE', submission_id: null, feed_id: '5' });
  assert.deepEqual(await store.recent('LIMG_LOG', 200), [{ sku: 'S2' }, { sku: 'S1' }]);
  assert.match(reqs[1]!.url, /select=request&request->>log=eq\.LIMG_LOG&order=id\.desc&limit=200/);
});

/* ================================ reads only ================================ */

test('batch 7a reads only: every request it sent to Amazon was a GET or a read-only POST', async () => {
  // all the routes above ran against stand-ins that record every call; this checks the guard itself lets the reads through
  const s = await server(r => (r.method === 'POST' ? { json: { payload: { FeesEstimateResult: { FeesEstimateIdentifier: { SellerId: 'AX' } } } } } : { json: { items: [] } }),
    { env: { SP_SELLER_ID: '', AMAZON_WRITES: '0' } });
  await s.get('limg=get&brand=SP&asin=B0READ0001');
  assert.deepEqual(s.calls.map(c => [c.method, c.path.split('?')[0]]), [
    ['POST', '/products/fees/v0/items/B0READ0001/feesEstimate'],
    ['GET', '/listings/2021-08-01/items/AX'],
  ]);
  await s.app.close();
});
