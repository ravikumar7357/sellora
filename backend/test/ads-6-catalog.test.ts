/* Batch 6: Research.gs lhImages_ (?imgs=) and catParents_ (?parents=), owned by ads; and the three ads routes RETIRED in
 * batch 6 (agNow:ask, agNow:get, adState:build: nothing calls them). Through the real door, against the stand-in Amazon
 * (test/ads-standin.ts). Answers compared as JSON text. Both brands; normal, empty, error, bad input, 429. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { knownRead, isSpWrite } from '../src/core/amazon/writes.ts';
import { MP, adsServer, errorsBody, same, spErr } from './ads-standin.ts';

const search = (ids: string[], included: string) => `/catalog/2022-04-01/items?marketplaceIds=${MP}&identifiers=${ids.join(',')}&identifiersType=ASIN&pageSize=20&includedData=${included}`;

/* ================================ imgs ================================ */

const IMG_ITEMS = [
  { asin: 'B0IMG00001', images: [{ marketplaceId: MP, images: [
    { variant: 'MAIN', link: 'https://m/1-1600.jpg', width: 1600 },
    { variant: 'MAIN', link: 'https://m/1-75.jpg', width: 75 },
    { variant: 'MAIN', link: 'https://m/1-500.jpg', width: 500 },
    { variant: 'MAIN', link: 'https://m/1-160.jpg', width: 160 },
    { variant: 'PT01', link: 'https://m/1-pt.jpg', width: 150 },
    null] }] },
  { asin: 'B0IMG00002', images: [{ images: [
    { variant: 'MAIN', link: 'https://m/2-50.jpg', width: 50 },
    { variant: 'MAIN', link: 'https://m/2-100.jpg', width: '100' },
    { variant: 'MAIN', width: 120 }] }] },
  { asin: 'B0PARENT01', images: [], relationships: [{ marketplaceId: MP, relationships: [
    { type: 'VARIATION', childAsins: ['C1', 'C2', 'C3', 'C4', 'C5', 'C6', 'C7'] },
    { type: 'VARIATION', childAsins: ['C8'] },
    { type: 'PACKAGE_HIERARCHY' }] }] },
];

test('imgs: the smallest MAIN ≥ 150 px (else the largest MAIN); children of a parent (6 per block); no photo vs not found; bad ASINs dropped', async () => {
  const asked = ['B0IMG00001', 'B0IMG00002', 'B0PARENT01', 'B0NOTFOUND'];
  const path = search(asked, 'images,relationships');
  assert.equal(knownRead('GET', path), 'searchCatalogItems', 'a read on the read-only list since batch 3');
  assert.equal(isSpWrite('GET', path), false);
  const s = await adsServer(r => (r.api === 'sp' && r.method === 'GET' && r.path === path ? { json: { numberOfResults: 3, items: IMG_ITEMS } } : undefined),
    { env: { AMAZON_WRITES: '0' } });
  same(await s.get('imgs=b0img00001,%20B0IMG00002,N/A,B0PARENT01,B0NOTFOUND,&brand=SP'), {
    ok: true,
    images: { B0IMG00001: 'https://m/1-160.jpg', B0IMG00002: 'https://m/2-100.jpg' },
    kids: { B0PARENT01: ['C1', 'C2', 'C3', 'C4', 'C5', 'C6', 'C8'] },
    noImage: ['B0PARENT01'], notFound: ['B0NOTFOUND'], missing: ['B0PARENT01', 'B0NOTFOUND'],
  });
  assert.deepEqual(s.calls.map(c => c.brand), ['SP']);
  await s.app.close();
});

test('imgs: at most 20 ASINs; per brand (CPC login + marketplace); a 429 is waited out; nothing valid → no call; Amazon errors cut to 300', async () => {
  const many = Array.from({ length: 25 }, (_, i) => 'B0MANY' + String(i).padStart(4, '0'));
  let tries = 0;
  const s = await adsServer(r => {
    if (r.api !== 'sp') return undefined;
    if (r.path === search(many.slice(0, 20), 'images,relationships')) return { json: { items: [] } };
    if (r.path === search(['B0CPC00001'], 'images,relationships')) {
      if (tries++ === 0) return { status: 429, json: errorsBody('QuotaExceeded', 'You exceeded your quota') };
      return { json: { items: [{ asin: 'B0CPC00001', images: [{ images: [{ variant: 'MAIN', link: 'https://m/c.jpg', width: 500 }] }] }] } };
    }
    if (r.path.includes('B0BAD00001')) return { status: 400, json: errorsBody('InvalidInput', 'bad ' + 'z'.repeat(400)) };
  }, { env: { CPC_MARKETPLACE_ID: MP } });
  same((await s.get('imgs=' + many.join(',') + '&brand=SP')).notFound, many.slice(0, 20));
  same(await s.get('imgs=B0CPC00001&brand=CPC'), { ok: true, images: { B0CPC00001: 'https://m/c.jpg' }, kids: {}, noImage: [], notFound: [], missing: [] });
  assert.equal(tries, 2);
  same(await s.get('imgs=N/A,short,B0TOOLONG000&brand=SP'), { ok: false, error: 'no valid ASINs in the request' });
  const bad = search(['B0BAD00001'], 'images,relationships');
  same(await s.get('imgs=B0BAD00001&brand=CPC'), { ok: false, error: spErr(400, bad, errorsBody('InvalidInput', 'bad ' + 'z'.repeat(400))).slice(0, 300) });
  assert.deepEqual(s.calls.map(c => c.brand), ['SP', 'CPC', 'CPC', 'CPC']);
  await s.app.close();
});

/* ================================ parents ================================ */

test('parents: the variation parent per ASIN (the first one found); single = known with no parent; notFound; per brand; errors', async () => {
  const asked = ['B0CHILD001', 'B0CHILD002', 'B0SINGLE01', 'B0PARENT01', 'B0MISSING1'];
  const path = search(asked, 'relationships');
  assert.equal(knownRead('GET', path), 'searchCatalogItems');
  const s = await adsServer(r => {
    if (r.api !== 'sp') return undefined;
    if (r.path === path) return { json: { items: [
      { asin: 'B0CHILD001', relationships: [{ relationships: [{ type: 'VARIATION', parentAsins: ['B0PARENT01'] }] }] },
      { asin: 'B0CHILD002', relationships: [{ relationships: [{ type: 'VARIATION', parentAsins: [] }] }, { relationships: [{ parentAsins: ['B0PARENT02', 'B0OTHER001'] }] }] },
      { asin: 'B0SINGLE01', relationships: [{ relationships: [] }] },
      { asin: 'B0PARENT01', relationships: [{ relationships: [{ type: 'VARIATION', childAsins: ['B0CHILD001'] }] }] },
    ] } };
    if (r.path === search(['B0CPC00001'], 'relationships')) return { json: {} };
    if (r.path === search(['B0ERR00001'], 'relationships')) return { status: 500, json: errorsBody('InternalFailure', 'try later') };
  });
  same(await s.get('parents=B0CHILD001,b0child002,B0SINGLE01,B0PARENT01,B0MISSING1&brand=SP'), {
    ok: true, parents: { B0CHILD001: 'B0PARENT01', B0CHILD002: 'B0PARENT02' }, single: ['B0SINGLE01', 'B0PARENT01'], notFound: ['B0MISSING1'],
  });
  same(await s.get('parents=B0CPC00001&brand=CPC'), { ok: true, parents: {}, single: [], notFound: ['B0CPC00001'] });
  same(await s.get('parents=nope&brand=SP'), { ok: false, error: 'no valid ASINs in the request' });
  same(await s.get('parents=B0ERR00001&brand=SP'), { ok: false, error: spErr(500, search(['B0ERR00001'], 'relationships'), errorsBody('InternalFailure', 'try later')) });
  assert.deepEqual(s.calls.map(c => c.brand), ['SP', 'CPC', 'SP', 'SP', 'SP', 'SP'], 'a 500 is tried 4 times');
  await s.app.close();
});

/* ================================ retired ================================ */

test('retired in batch 6 (nothing calls them): agNow:ask, agNow:get, adState:build answer 501 "not ported yet"; Amazon is not asked', async () => {
  const s = await adsServer(() => undefined);
  for (const q of ['agNow=ask&brand=SP', 'agNow=get&brand=CPC&id=R1', 'adState=build']) {
    const r = await s.app.inject({ method: 'GET', url: '/exec?key=k&' + q });
    assert.equal(r.statusCode, 501, q);
    same(r.json(), { ok: false, error: 'not ported yet' });
  }
  assert.equal(s.calls.length, 0);
  await s.app.close();
});

/* ================================ parity (tools/parity.ts) ================================ */

test('parity, batch 6: every ads route has 2 examples (both brands where it has one); ppcCreate held; the changing fields ignored; names in .env.example', async () => {
  const { EXAMPLES, BATCHES, PAID, HELD, fillExample, runnable } = await import('../../tools/parity.ts');
  const { routes: all } = await import('../src/modules/ads/index.ts');
  const routes = all.filter(r => !r.replaces.startsWith('NEW'));                    // new-only (daypart:*, 16 Dec): no Apps Script answer to compare
  const keys = routes.map(r => r.key).filter(k => !k.startsWith('POST '));          // batch 8's POST ai:plan: ads-8-plan.test.ts
  assert.equal(keys.length, 13);
  assert.deepEqual(routes.map(r => r.key).filter(k => k.startsWith('POST ')), ['POST ai:plan']);
  for (const k of keys) assert.equal(EXAMPLES[k]?.length, 2, k);
  assert.deepEqual([...BATCHES['batch-6']!].sort(), [...keys].sort());
  for (const k of ['agNow:ask', 'agNow:get', 'adState:build']) assert.equal(EXAMPLES[k], undefined, k + ' is retired');
  for (const k of ['ads:ppcCreate', 'ads:ppcRange', 'ads:ppcStatus', 'ads:ppcFetch', 'imgs', 'parents', 'traffic:create', 'traffic:status', 'traffic:fetch'])
    assert.deepEqual(EXAMPLES[k]!.map(ex => ex.find(w => w.startsWith('brand='))), ['brand=SP', 'brand=CPC'], k);
  for (const k of keys) assert.equal(PAID[k], undefined, k + ' costs nothing');
  assert.match(HELD['ads:ppcCreate']!, /425/);
  assert.deepEqual(runnable('ads:ppcCreate', {}), []);
  assert.equal(runnable('ads:ppcRange', {}).length, 2);
  assert.deepEqual(fillExample(EXAMPLES['ads:ppcFetch']![0]!, {}).missing, ['PARITY_SP_PPC_REPORT_ID']);
  assert.deepEqual(fillExample(EXAMPLES['traffic:create']![1]!, { PARITY_WEEK_START: '2026-11-29', PARITY_WEEK_END: '2026-12-05' }).words,
    ['brand=CPC', 'start=2026-11-29', 'end=2026-12-05']);
  const { readFileSync } = await import('node:fs');
  const parity = readFileSync(new URL('../../tools/parity.ts', import.meta.url), 'utf8');
  for (const line of ["'ads:ppcRange': ['reportId', 'status', 'dup']", "'ads:ppcStatus': ['url']", "'traffic:create': ['reportId']", "'daily:sales': ['at']", "'weekly:sales': ['at']"])
    assert.ok(parity.includes(line), line);
  const names = readFileSync(new URL('../../.env.example', import.meta.url), 'utf8');
  const used = new Set(keys.flatMap(k => EXAMPLES[k]!.flat().flatMap(w => [...w.matchAll(/\{([A-Z_]+)\}/g)].map(m => 'PARITY_' + m[1]))));
  for (const n of used) assert.match(names, new RegExp('^' + n + '=$', 'm'), n);
});
