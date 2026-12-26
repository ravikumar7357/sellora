/* Batch 7c — the Listing Optimiser's review: GET ?listing=review (the catalog read now) and its POST form (judged on the
 * facts the page sends, no Amazon call) — through the real door, against the stand-in Amazon (test/listing-standin.ts).
 * listing:audit and listing:keywords are not routes (retire); their functions are tested here through the review.
 * Answers compared as JSON text (names, order, types); the finding texts are ListingOptimiser.gs's own. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MemoryCacheDocStore } from '../src/core/gas/cache-doc.ts';
import { knownRead } from '../src/core/amazon/writes.ts';
import { MP, errorsBody, same, server, type Req } from './listing-standin.ts';

const ASIN = 'B0REVIEW01';
const CATALOG_PATH = (a: string) => `/catalog/2022-04-01/items/${a}?marketplaceIds=${MP}&includedData=summaries,attributes,images,salesRanks`;
const TITLE = 'Ridhi Cotton Tablecloth, Hand Block Print, Floral Tablecloth Rectangle';

const ITEM = {
  summaries: [{ itemName: TITLE, brandName: 'Ridhi', browseClassification: { displayName: 'Tablecloths' } }],
  attributes: {
    material: [{ value: 'Cotton', marketplace_id: MP }],
    bullet_point: [{ value: 'Made of soft cotton, size 60 x 90 inches.' }, { value: 'Hand block printed in India.' }],
    product_description: [{ value: 'Hand block printed cotton tablecloth.' }],
    item_type_keyword: [{ value: 'tablecloths' }],
    size: [{ value: '60x90' }],
    color: [{ value: 'Blue' }],
  },
  images: [{ images: [
    { variant: 'MAIN', link: 'https://m.media-amazon.com/1.jpg', width: 2000, height: 2000 },
    { variant: 'MAIN', link: 'https://m.media-amazon.com/1s.jpg', width: 500, height: 500 },
    { variant: 'PT01', link: 'https://m.media-amazon.com/2.jpg', width: 800, height: 600 },
  ] }],
  salesRanks: [{ classificationRanks: [{ title: 'Tablecloths', rank: 123 }], displayGroupRanks: [{ title: 'Home', rank: 9999 }] }],
};

/** The nightly ads caches: AG1 advertises only this ASIN (clean), AG2 shares it with another (held back). */
async function adsCaches() {
  const docs = new MemoryCacheDocStore();
  await docs.write('main', 'adGroup', { d: { SP: { groups: {
    AG1: { n: 'Group 1', cn: 'Camp 1', a: [ASIN] },
    AG2: { n: 'Group 2', cn: 'Camp 2', a: [ASIN, 'B0OTHER001'] },
    AG3: { n: 'Other', cn: 'Camp 3', a: ['B0OTHER001'] },
  } } } });
  await docs.write('main', 'srchTerm', { d: { SP: { rows: [
    { ag: 'AG1', t: 'Blue Linen Tablecloth', i: 100, c: 10, o: 3, s: 30, sp: 5 },
    { ag: 'AG1', t: 'b0abcdefgh', i: 5, c: 1, o: 1, s: 9, sp: 1 },           // an ASIN is not a keyword
    { ag: 'AG2', t: 'round tablecloth', i: 50, c: 5, o: 1, s: 10, sp: 2 },
    { ag: 'AG1', t: 'tablecloth 60x90', i: 20, c: 2, o: 2, s: 20, sp: 1 },
    { ag: 'AG3', t: 'someone else', i: 999, c: 99, o: 9, s: 90, sp: 9 },
  ] } } });
  return docs;
}

const catalog = (item: unknown) => (r: Req) => (r.method === 'GET' && r.path.startsWith('/catalog/2022-04-01/items/') ? { json: item } : undefined);

const NOT_BUILT = 'The ads search-term cache has not been built yet. It is collected by the nightly run — check nightlyStatus() for srchTerm and adGroup.';

test('listing:review GET: the catalog is read for the brand; findings, suggestion and clean keyword evidence as Apps Script', async () => {
  const s = await server(catalog(ITEM), { cacheDocs: await adsCaches() });
  const r = await s.get(`listing=review&brand=SP&asin=${ASIN.toLowerCase()}`);
  assert.equal(r.ok, true);
  assert.equal(r.asin, ASIN);
  // the catalog is read TWICE (once for the audit, once inside the keywords) — as Apps Script does
  same(s.calls.map(c => [c.method, c.path, c.brand]), [['GET', CATALOG_PATH(ASIN), 'SP'], ['GET', CATALOG_PATH(ASIN), 'SP']]);

  same(r.audit, {
    ok: true, asin: ASIN, title: TITLE, brand: 'Ridhi', category: 'Tablecloths',
    attrKeys: ['bullet_point', 'color', 'item_type_keyword', 'material', 'product_description', 'size'],
    bullets: ['Made of soft cotton, size 60 x 90 inches.', 'Hand block printed in India.'], bulletsKnown: true,
    description: 'Hand block printed cotton tablecloth.', descriptionKnown: true,
    itemType: 'tablecloths', size: '60x90', color: 'Blue', material: 'Cotton', listPrice: '',
    searchTerms: null,
    searchTermsWhy: 'Backend search terms are not on the Catalog API and are not public anywhere. They need the Listings Items API (/listings/2021-08-01, generic_keyword), which requires the Product Listing role and this brand’s merchant token.',
    images: {
      slots: { MAIN: { w: 2000, h: 2000, link: 'https://m.media-amazon.com/1.jpg' }, PT01: { w: 800, h: 600, link: 'https://m.media-amazon.com/2.jpg' } },
      n: 2, hasMain: true, noZoom: ['PT01 (800x600)'], emptySlots: ['PT02', 'PT03', 'PT04', 'PT05', 'PT06'],
    },
    rank: { title: 'Tablecloths', value: 123 },
  });

  same(r.findings.title, [
    { k: 'length', bad: false, msg: '70 characters — inside the 75-character cap, with little room left.' },
    { k: 'type', bad: false, skipped: true, msg: 'Amazon’s item type for this listing is "tablecloths", which is its shelf, not what the product is called — so the title is not judged against it. Name the product in your own words instead, in the first few words.' },
    { k: 'dupe', bad: false, msg: 'Repeats "tablecloth". Amazon indexes a word once — a repeat costs characters and returns nothing.' },
    { k: 'attr', bad: false, field: 'size', value: '60x90', msg: 'Amazon holds size = "60x90" for this listing and the title does not say it.' },
    { k: 'attr', bad: false, field: 'color', value: 'Blue', msg: 'Amazon holds color = "Blue" for this listing and the title does not say it.' },
  ]);
  same(r.findings.bullets, [
    { k: 'count', bad: true, msg: 'Only 2 bullet(s). Amazon shows 5 — the empty slots are free space.' },
    { k: 'attr', bad: false, field: 'color', value: 'Blue', msg: 'No bullet mentions the color ("Blue"), which Amazon already holds for this listing.' },
  ]);
  same(r.findings.description, []);
  same(r.findings.images, [
    { k: 'count', bad: true, msg: 'Only 2 image slot(s) filled. Amazon shows up to seven, and the ones past the first are where a shopper decides.' },
    { k: 'zoom', bad: true, msg: 'PT01 (800x600) are under 1000px on the long side, so Amazon offers no zoom on them. Zoom is one of the few image things with a measured effect on conversion.' },
  ]);

  same(r.suggestion, {
    ok: true, current: TITLE, suggested: 'Ridhi Cotton Tablecloth, Hand Block Print, Floral Rectangle, Blue, 60x90',
    curLen: 70, newLen: 72,
    why: [
      'Removed repeated word(s): Tablecloth. Amazon indexes a word once, so the repeat cost characters and returned nothing.',
      'Added the color "Blue" — Amazon already holds it for this listing and the title did not say it.',
      'Added the size "60x90" — Amazon already holds it for this listing and the title did not say it.',
      'Added search word(s) shoppers used and the listing never said: blue, linen.',
      'Trimmed towards 75 characters by dropping from the END, where a title does least work: "blue linen". Every one of those is a phrase Amazon can no longer index this listing on — keep them only if the length is worth it.',
    ],
    cap: 75, cut: ['blue linen'], highlights: 'blue linen',
  });

  same(r.keywords, {
    trust: 'clean', groups: 2, nTerms: 3, nClean: 2,
    note: '1 of the 2 ad group(s) also carry other ASINs; their terms are held back and only the 2 term(s) from single-product groups are used above.',
    checked: { title: 70, bullets: 2, description: 37 },
    words: [
      { w: 'blue', orders: 3, clicks: 10, impr: 100, terms: 1, eg: ['blue linen tablecloth'] },
      { w: 'linen', orders: 3, clicks: 10, impr: 100, terms: 1, eg: ['blue linen tablecloth'] },
    ],
    wordsShared: [
      { w: 'blue', orders: 3, clicks: 10, impr: 100, terms: 1, eg: ['blue linen tablecloth'] },
      { w: 'linen', orders: 3, clicks: 10, impr: 100, terms: 1, eg: ['blue linen tablecloth'] },
      { w: 'round', orders: 1, clicks: 5, impr: 50, terms: 1, eg: ['round tablecloth'] },
    ],
    altSizes: [{ w: '60x90', orders: 2, clicks: 2, impr: 20, terms: 1, eg: ['tablecloth 60x90'] }],
    missing: [
      { t: 'blue linen tablecloth', i: 100, c: 10, o: 3, s: 30, sp: 5, clean: true, words: 3, absent: ['blue', 'linen'], covered: false },
      { t: 'round tablecloth', i: 50, c: 5, o: 1, s: 10, sp: 2, clean: false, words: 2, absent: ['round'], covered: false },
    ],
  });

  // target: the caller's choice, between 30 and 200
  const wide = await s.get(`listing=review&brand=SP&asin=${ASIN}&target=500`);
  same([wide.suggestion.cap, wide.suggestion.cut, wide.suggestion.suggested], [200, [], 'Ridhi Cotton Tablecloth, Hand Block Print, Floral Rectangle, Blue, 60x90, blue linen']);
  assert.equal((await s.get(`listing=review&brand=SP&asin=${ASIN}&target=5`)).suggestion.cap, 30);
  await s.app.close();
});

test('listing:review GET: both brands — the CPC login and the CPC marketplace; the brand is SP unless CPC', async () => {
  const s = await server(catalog(ITEM), { env: { CPC_MARKETPLACE_ID: 'A2EUQ1WTGCTBG2' } });
  assert.equal((await s.get(`listing=review&brand=CPC&asin=${ASIN}`)).ok, true);
  assert.equal((await s.get(`listing=review&brand=xyz&asin=${ASIN}`)).ok, true);
  same(s.calls.map(c => [c.brand, c.path.includes('marketplaceIds=A2EUQ1WTGCTBG2')]), [['CPC', true], ['CPC', true], ['SP', false], ['SP', false]]);
  await s.app.close();
});

test('listing:review GET: empty — Amazon sends nothing; no ads caches → keywords "none" with the cache note', async () => {
  const s = await server(catalog({}));
  same(await s.get(`listing=review&brand=SP&asin=${ASIN}`), {
    ok: true, asin: ASIN,
    audit: {
      ok: true, asin: ASIN, title: '', brand: '', category: '', attrKeys: [], bullets: [], bulletsKnown: false,
      description: '', descriptionKnown: false, itemType: '', size: '', color: '', material: '', listPrice: '',
      searchTerms: null,
      searchTermsWhy: 'Backend search terms are not on the Catalog API and are not public anywhere. They need the Listings Items API (/listings/2021-08-01, generic_keyword), which requires the Product Listing role and this brand’s merchant token.',
      images: { slots: {}, n: 0, hasMain: false, noZoom: [], emptySlots: ['MAIN', 'PT01', 'PT02', 'PT03', 'PT04', 'PT05', 'PT06'] },
      rank: null,
    },
    findings: {
      title: [{ k: 'empty', bad: true, msg: 'There is no title.' }],
      bullets: [{ k: 'none', bad: true, msg: 'This listing has no bullet points at all. They are the most read part of a page after the images.' }],
      description: [{ k: 'none', bad: true, msg: 'There is no description. It is indexed, and on a page with no A+ content it is the only place left to answer a question the bullets did not.' }],
      images: [
        { k: 'main', bad: true, msg: 'There is no MAIN image. Nothing else on the page matters until there is.' },
        { k: 'count', bad: true, msg: 'Only 0 image slot(s) filled. Amazon shows up to seven, and the ones past the first are where a shopper decides.' },
      ],
    },
    suggestion: { ok: false, error: 'No current title to work from.' },
    keywords: { trust: 'none', note: NOT_BUILT, words: [], wordsShared: [], missing: [] },
  });
  await s.app.close();
});

test('listing:review: no ad group carries the ASIN → the keywords block keeps only its lists (the old answer has no trust field then)', async () => {
  const s = await server(catalog(ITEM), { cacheDocs: await adsCaches() });
  const r = await s.get('listing=review&brand=SP&asin=B0NOADS001');
  same(r.keywords, { words: [], wordsShared: [], altSizes: [], missing: [] });
  same(r.suggestion.cut, []);
  await s.app.close();
});

test('listing:review GET: errors — Amazon 404 / 500 as spRetry_ throws them (cut to 300); a missing or bad ASIN; no login', async () => {
  const s = await server(r => (r.path.includes('B0GONE0001') ? { status: 404, json: errorsBody('NotFound', 'no such item') }
    : { status: 500, json: errorsBody('InternalFailure', 'x'.repeat(400)) }));
  same(await s.get('listing=review&brand=SP&asin=B0GONE0001'),
    { ok: false, error: `SP-API 404 on ${CATALOG_PATH('B0GONE0001')} :: ${JSON.stringify(errorsBody('NotFound', 'no such item'))}` });
  const e500 = await s.get('listing=review&brand=CPC&asin=B0BROKEN01');
  assert.equal(e500.ok, false);
  assert.equal(e500.error.length, 300);
  assert.ok(e500.error.startsWith(`SP-API 500 on ${CATALOG_PATH('B0BROKEN01')} :: `));
  same(await s.get('listing=review&brand=SP'), { ok: false, error: 'That is not an ASIN: "undefined"' });
  same(await s.get('listing=review&brand=SP&asin=12345'), { ok: false, error: 'That is not an ASIN: "12345"' });
  same(await s.get('listing=review&brand=SP&asin='), { ok: false, error: 'That is not an ASIN: ""' });
  assert.equal(s.calls.length, 5, 'the 404 once, the 500 four times; a bad ASIN never reaches Amazon');
  await s.app.close();
  const nocreds = await server(() => undefined, { env: { CPC_CLIENT_ID: '' } });
  same(await nocreds.get(`listing=review&brand=CPC&asin=${ASIN}`), { ok: false, error: 'CPC credentials missing in Script Properties.' });
  await nocreds.app.close();
});

const FACTS = {
  title: 'CPC Linen Napkins Set of 4, Blue', brand: 'CPC', category: 'Napkins', readAt: 1765000000000,
  bullets: ['Linen napkins.', '', 42], bulletsKnown: true, description: '', descriptionKnown: false,
  itemType: 'cloth_napkins', size: '20x20', color: 'Blue', material: 'Linen',
  images: { MAIN: { link: 'https://m.media-amazon.com/n.jpg', w: 1500, h: 1500 }, PT01: { link: 'http://insecure/x.jpg', w: 2000, h: 2000 }, OTHER: { link: 'https://x/y.jpg' } },
  rank: { title: 'Napkins', value: '55' },
};

test('listing:review POST: judged on the facts the page sends — no Amazon call; both brands; a missing ASIN', async () => {
  const s = await server(() => undefined);
  const post = async (body: Record<string, unknown>) => {
    const r = await s.app.inject({ method: 'POST', url: '/exec', payload: JSON.stringify({ key: 'k', listing: 'review', ...body }), headers: { 'content-type': 'text/plain' } });
    assert.equal(r.statusCode, 200, r.payload);
    return r.json();
  };
  const r = await post({ brand: 'CPC', asin: 'B0NAPKIN01', target: 40, facts: FACTS });
  assert.equal(s.calls.length, 0, 'no Amazon call');
  same(r.audit, {
    ok: true, asin: 'B0NAPKIN01', src: 'cache', readAt: 1765000000000,
    title: 'CPC Linen Napkins Set of 4, Blue', brand: 'CPC', category: 'Napkins', attrKeys: [],
    bullets: ['Linen napkins.', '42'], bulletsKnown: true, description: '', descriptionKnown: false,
    itemType: 'cloth_napkins', size: '20x20', color: 'Blue', material: 'Linen', listPrice: '',
    searchTerms: null,
    searchTermsWhy: 'Backend search terms are not on the Catalog API and are not public anywhere. They need the Listings Items API (/listings/2021-08-01, generic_keyword), which requires the Product Listing role and this brand’s merchant token.',
    images: { slots: { MAIN: { w: 1500, h: 1500, link: 'https://m.media-amazon.com/n.jpg' } }, n: 1, hasMain: true, noZoom: [], emptySlots: ['PT01', 'PT02', 'PT03', 'PT04', 'PT05', 'PT06'] },
    rank: { title: 'Napkins', value: 55 },
  });
  same(r.findings.title, [
    { k: 'type', bad: true, msg: 'Amazon files this as "cloth napkins" and the title never says it.' },
    { k: 'attr', bad: false, field: 'size', value: '20x20', msg: 'Amazon holds size = "20x20" for this listing and the title does not say it.' },
  ]);
  same(r.suggestion, {
    ok: true, current: 'CPC Linen Napkins Set of 4, Blue', suggested: 'CPC Linen Napkins Set of 4, Blue, 20x20',
    curLen: 32, newLen: 39, why: ['Added the size "20x20" — Amazon already holds it for this listing and the title did not say it.'],
    cap: 40, cut: [], highlights: '',
  });
  // the cache audit is handed to the keywords: no catalog read, and no ads caches here
  same(r.keywords, { trust: 'none', note: NOT_BUILT, words: [], wordsShared: [], missing: [] });

  const sp = await post({ brand: 'SP', asin: 'b0napkin01', facts: { title: 'Ridhi Napkins' } });
  same([sp.ok, sp.asin, sp.audit.brand, sp.suggestion.cap], [true, 'B0NAPKIN01', '', 75]);
  same(await post({ brand: 'SP', facts: FACTS }), { ok: false, error: 'That is not an ASIN: "undefined"' });
  assert.equal(s.calls.length, 0);
  await s.app.close();
});

test('listing:review POST without facts reads the catalog, as the GET form does', async () => {
  const s = await server(catalog(ITEM));
  const r = await s.app.inject({ method: 'POST', url: '/exec', payload: JSON.stringify({ key: 'k', listing: 'review', brand: 'CPC', asin: ASIN }), headers: { 'content-type': 'text/plain' } });
  same([r.json().ok, r.json().audit.title], [true, TITLE]);
  same(s.calls.map(c => c.brand), ['CPC', 'CPC']);
  await s.app.close();
});

test('getCatalogItem is a known read (sent with AMAZON_WRITES=0)', () => {
  assert.equal(knownRead('GET', CATALOG_PATH(ASIN)), 'getCatalogItem');
});
