/* Batch 3 — the research reads: the default ?asin= lookup, ?children= (the variation explorer), ?research= (product
 * research) and ?dd= (the DataDive pass-through), through the real door, against the stand-in Amazon
 * (test/listing-standin.ts) and a stand-in DataDive. Answers compared as JSON text (names, order, types).
 * The clock is fixed (7 Dec 2026 10:00 UTC = 02:00 Pacific: the 30 days start on 7 Nov). */
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from '../src/core/config/env.ts';
import { createServices } from '../src/core/services.ts';
import { MemoryOrdersStore, type OrderLine } from '../src/core/db/orders.ts';
import { isSpWrite, knownRead } from '../src/core/amazon/writes.ts';
import { researchDeps } from '../src/modules/research/plumbing.ts';
import { asinFromUrl_ } from '../src/modules/research/lookups.ts';
import { exploreChildren_ } from '../src/modules/research/children.ts';
import { ddProxy_, DD_BASE } from '../src/modules/research/datadive.ts';
import {
  editDist_, fabricSeg_, materialsOf_, matchTerm_, packOf_, researchProducts_, salesFromBsr_,
} from '../src/modules/research/research.ts';
import { CREDS, MP, same, server, standIn, type Answer, type Req } from './listing-standin.ts';

const NOW = Date.parse('2026-12-07T10:00:00Z');
const fixClock = () => mock.timers.enable({ apis: ['Date'], now: NOW });
const sp = (code: number, path: string, json: unknown) => `SP-API ${code} on ${path} :: ${JSON.stringify(json)}`;
const boom = { errors: [{ code: 'InternalFailure', message: 'try later' }] };

/** The stand-in Amazon from a table: "METHOD path" → an answer (or a function of the request). */
type Table = Record<string, Answer | ((r: Req) => Answer)>;
const amazon = (t: Table) => (r: Req) => { const a = t[r.method + ' ' + r.path]; return typeof a === 'function' ? a(r) : a; };

/* ================================ ?asin= (the default route) ================================ */

const LK = 'B0LOOKUP01';
const CAT = (a: string) => `/catalog/2022-04-01/items/${a}?marketplaceIds=${MP}&includedData=summaries,attributes,dimensions`;
const OFFERS = (a: string) => `/products/pricing/v0/items/${a}/offers?MarketplaceId=${MP}&ItemCondition=New`;
const FEES = (a: string) => `/products/fees/v0/items/${a}/feesEstimate`;
const LK_ITEM = {
  summaries: [{ itemName: 'Cotton Pillow Cover', brandName: 'Ridhi', browseClassification: { displayName: 'Throw Pillow Covers' } }],
  dimensions: [{
    item: { weight: { value: 0.5, unit: 'pounds' }, length: { value: 18, unit: 'inches' }, width: { value: 18, unit: 'inches' }, height: { value: 1, unit: 'inches' } },
    package: { weight: { value: 0.8, unit: 'pounds' }, length: { value: 12.5, unit: 'Inches' }, width: { value: 10, unit: 'inches' }, height: { value: '1.2', unit: 'inches' } },
  }],
};
const LK_OFFERS = { payload: { Summary: {
  TotalOfferCount: 3, BuyBoxPrices: [{ LandedPrice: { Amount: 24.99 } }],
  LowestPrices: [{ LandedPrice: { Amount: 23.5 } }, { ListingPrice: { Amount: 22 } }, { LandedPrice: { Amount: 0 } }],
} } };
const LK_FEES = { payload: { FeesEstimateResult: { Status: 'Success', FeesEstimate: {
  TotalFeesEstimate: { Amount: 9.12 },
  FeeDetailList: [{ FeeType: 'ReferralFee', FeeAmount: { Amount: 3.75 } }, { FeeType: 'FBAFees', FeeAmount: { Amount: 5.37 } }, { FeeType: 'VariableClosingFee', FeeAmount: { Amount: 0 } }],
} } } };
const lookupTable = (o: Partial<Record<'cat' | 'offers' | 'fees', Answer>> = {}): Table => ({
  ['GET ' + CAT(LK)]: o.cat ?? { json: LK_ITEM },
  ['GET ' + OFFERS(LK)]: o.offers ?? { json: LK_OFFERS },
  ['POST ' + FEES(LK)]: o.fees ?? { json: LK_FEES },
});
const LK_FACTS = { title: 'Cotton Pillow Cover', brand: 'Ridhi', category: 'Throw Pillow Covers', weight: 0.5, dims: { l: 12.5, w: 10, h: 1.2, unit: 'inches' } };

test('asin: catalogue + offers + the FBA fee estimate at the Buy Box price; the same answer as Code.gs, field for field', async t => {
  fixClock(); t.after(() => mock.timers.reset());
  const s = await server(amazon(lookupTable()));
  same(await s.get('asin=' + LK.toLowerCase()), { ok: true, asin: LK, ...LK_FACTS, buyBox: 24.99, lowest: 22, offers: 3,
    price: 24.99, feePrice: 24.99, referral: 3.75, fba: 5.37, feeTotal: 9.12 });
  // the fee estimate is asked at that price, with Code.gs's identifier (ASIN-<now>)
  const fee = s.calls.find(c => c.method === 'POST')!;
  same(fee.body, { FeesEstimateRequest: { MarketplaceId: MP, IsAmazonFulfilled: true, Identifier: LK + '-' + NOW,
    PriceToEstimateFees: { ListingPrice: { CurrencyCode: 'USD', Amount: 24.99 } } } });
  same(s.calls.map(c => c.method + ' ' + c.path), ['GET ' + CAT(LK), 'GET ' + OFFERS(LK), 'POST ' + FEES(LK)]);
  await s.app.close();
});

test('asin: any Amazon link works, and a price > 0 overrides the Buy Box (the fees are asked at it)', async () => {
  const s = await server(amazon(lookupTable()));
  const r = await s.get('asin=' + encodeURIComponent(`https://www.amazon.com/Cotton-Pillow/dp/${LK}/ref=sr_1_1?th=1`) + '&price=30');
  same([r.ok, r.price, r.feePrice, r.buyBox], [true, 30, 30, 24.99]);
  assert.equal((s.calls.at(-1)!.body as { FeesEstimateRequest: { PriceToEstimateFees: { ListingPrice: { Amount: number } } } }).FeesEstimateRequest.PriceToEstimateFees.ListingPrice.Amount, 30);
  // price=0 / not a number: the Buy Box is used (kept: only a price above 0 overrides)
  same((await s.get(`asin=${LK}&price=abc`)).price, 24.99);
  await s.app.close();
});

test('asin: links in every shape Lookups.gs reads', () => {
  for (const [v, want] of [
    [' b0lookup01 ', 'B0LOOKUP01'], [`https://amazon.com/dp/${LK}`, LK], [`https://www.amazon.com/gp/product/${LK}?psc=1`, LK],
    [`https://www.amazon.com/gp/aw/d/${LK}`, LK], [`https://x.com/product/${LK}/`, LK], [`https://x.com/s?k=a&asin=${LK}`, LK],
    [`https://x.com/s?k=a&asin=${LK.toLowerCase()}`, ''],              // ?asin= is case-sensitive in Lookups.gs (kept)
    [`https://x.com/a/b/${LK}`, LK], ['', ''], ['hello', ''], [null, ''],
  ] as const) assert.equal(asinFromUrl_(v), want, String(v));
});

test('asin: no live offer → the old "no live offer" answer (with the catalogue facts), no fee call', async () => {
  const s = await server(amazon(lookupTable({ offers: { json: { payload: { Summary: { TotalOfferCount: 0 } } } } })));
  same(await s.get('asin=' + LK), { ok: false, asin: LK, ...LK_FACTS, offers: 0,
    error: 'This ASIN has no live offer (out of stock / not buyable). Pass a price to override.' });
  assert.equal(s.calls.filter(c => c.method === 'POST').length, 0);
  await s.app.close();
});

test('asin: the catalogue failing is not fatal (blanks); offers / fees failing → Code.gs catch: the message cut to 300', async () => {
  let s = await server(amazon(lookupTable({ cat: { status: 404, json: boom } })));
  same(await s.get('asin=' + LK), { ok: true, asin: LK, title: '', brand: '', category: '', weight: 0, dims: null,
    buyBox: 24.99, lowest: 22, offers: 3, price: 24.99, feePrice: 24.99, referral: 3.75, fba: 5.37, feeTotal: 9.12 });
  await s.app.close();
  s = await server(amazon(lookupTable({ offers: { status: 500, json: boom } })));
  same(await s.get('asin=' + LK), { ok: false, error: sp(500, OFFERS(LK), boom).slice(0, 300) });
  await s.app.close();
  s = await server(amazon(lookupTable({ fees: { json: { payload: { FeesEstimateResult: { Status: 'ClientError', Error: { Message: 'Invalid ASIN' } } } } } })));
  same(await s.get('asin=' + LK), { ok: false, error: 'fees ClientError — Invalid ASIN' });
  await s.app.close();
  // only dims when all three sides are > 0
  s = await server(amazon(lookupTable({ cat: { json: { summaries: [{ itemName: 'T', brand: 'B' }], dimensions: [{ item: { length: { value: 5 }, width: { value: 0 }, height: { value: 2 } } }] } } })));
  const r = await s.get('asin=' + LK);
  same([r.title, r.brand, r.category, r.weight, r.dims], ['T', 'B', '', 0, null]);
  await s.app.close();
});

test('asin: no ASIN (nothing, or not an ASIN) → "No ASIN found in …"; Amazon is not asked', async () => {
  const s = await server(amazon({}));
  same(await s.get(''), { ok: false, error: 'No ASIN found in "".' });
  same(await s.get('asin=hello'), { ok: false, error: 'No ASIN found in "hello".' });
  assert.equal(s.calls.length, 0);
  await s.app.close();
});

test('asin, both brands: brand=CPC is ignored — Code.gs never calls setBrand_ here, so Ridhi\'s (SP) keys answer (kept)', async () => {
  const s = await server(amazon(lookupTable()));
  const a = await s.get('asin=' + LK + '&brand=CPC'), b = await s.get('asin=' + LK + '&brand=SP');
  same({ ...a }, { ...b });
  assert.deepEqual([...new Set(s.calls.map(c => c.brand))], ['SP']);
  await s.app.close();
});

/* ================================ ?children= (the variation explorer) ================================ */

const K1 = 'B0KID00001', K2 = 'B0KID00002', K3 = 'B0KID00003', PARENT = 'B0PARENT01';
const ONE = (a: string, inc: string) => `/catalog/2022-04-01/items/${a}?marketplaceIds=${MP}&includedData=${inc}`;
const MANY = (asins: string[], inc: string) => `/catalog/2022-04-01/items?marketplaceIds=${MP}&identifiers=${asins.join(',')}&identifiersType=ASIN&pageSize=20&includedData=${inc}`;
const rel = (r: object) => [{ marketplaceId: MP, relationships: [r] }];
const offers = (sum: object): Answer => ({ json: { payload: { Summary: sum } } });

type Ord = OrderLine & { brand: 'SP' | 'CPC'; ym: string };
const order = (brand: 'SP' | 'CPC', day: string, id: string, asin: string, units: number, revenue: number): Ord =>
  ({ brand, ym: day.slice(0, 7), order_id: id, purchased_at: null, sku: 'SKU-' + id, day_pt: day, asin, units, revenue, status: 'Shipped', channel: 'Amazon.com', mcf: false });
async function ordersOf(list: Ord[]): Promise<MemoryOrdersStore> {
  const st = new MemoryOrdersStore();
  const groups = new Map<string, Ord[]>();
  for (const x of list) { const k = x.brand + ' ' + x.ym; groups.set(k, [...(groups.get(k) ?? []), x]); }
  for (const [k, rows] of groups) { const [b, ym] = k.split(' ') as ['SP' | 'CPC', string]; await st.replaceMonth(b, ym, rows.map(({ brand: _b, ym: _y, ...l }) => l)); }
  return st;
}
/* Ridhi sold K1 twice, CPC sold K2 once (both books are read); K3's only sale is older than 30 days. */
const FAMILY_ORDERS = [
  order('SP', '2026-12-01', 'o1', K1, 1, 19.99), order('SP', '2026-12-03', 'o2', K1, 1, 19.99),
  order('CPC', '2026-12-05', 'o3', K2, 1, 17.5), order('SP', '2026-10-01', 'o4', K3, 5, 50),
];
const familyTable = (o: { attrs?: Answer; k3?: Answer } = {}): Table => ({
  ['GET ' + ONE(K1, 'relationships,summaries')]: { json: { asin: K1, relationships: rel({ type: 'VARIATION', parentAsins: [PARENT] }), summaries: [{ itemName: 'Kid 1 title' }] } },
  ['GET ' + ONE(PARENT, 'relationships')]: { json: { asin: PARENT, relationships: rel({ type: 'VARIATION', childAsins: [K1, K2, K3], variationTheme: { theme: 'COLOR/SIZE' } }) } },
  ['GET ' + MANY([K1, K2, K3], 'summaries,attributes,salesRanks')]: o.attrs ?? { json: { items: [
    { asin: K1, summaries: [{ itemName: 'Kid One', color: 'Blue', size: '18x18' }], salesRanks: [{ displayGroupRanks: [{ rank: 30000 }], classificationRanks: [{ rank: 1500 }] }] },
    { asin: K2, attributes: { color: [{ value: 'Red' }], size_name: [{ value: '20x20' }] } },
  ] } },
  ['GET ' + OFFERS(K1)]: offers({ BuyBoxPrices: [{ ListingPrice: { Amount: 19.99 } }] }),
  ['GET ' + OFFERS(K2)]: offers({ LowestPrices: [{ LandedPrice: { Amount: 17.5 } }] }),
  ['GET ' + OFFERS(K3)]: o.k3 ?? { status: 500, json: boom },
});
const FAMILY = { ok: true, parent: PARENT, theme: 'COLOR/SIZE', title: 'Kid 1 title', count: 3, truncated: false, children: [
  { asin: K1, title: 'Kid One', color: 'Blue', size: '18x18', price: 19.99, bsr: 1500, qty30: 2, amt30: 39.98 },
  { asin: K2, title: '', color: 'Red', size: '20x20', price: 17.5, bsr: 0, qty30: 1, amt30: 17.5 },
  { asin: K3, title: '', color: '', size: '', price: 0, bsr: 0, qty30: null, amt30: null },
] };

test('children: a child\'s link → its parent\'s family; colour / size / BSR, price, and OWN 30-day sales from both brands\' orders', async t => {
  fixClock(); t.after(() => mock.timers.reset());
  const s = await server(amazon(familyTable()), { orders: await ordersOf(FAMILY_ORDERS) });
  same(await s.get('children=' + encodeURIComponent(`https://www.amazon.com/dp/${K1}?th=1`)), FAMILY);
  same(s.calls.map(c => c.path), [ONE(K1, 'relationships,summaries'), ONE(PARENT, 'relationships'), MANY([K1, K2, K3], 'summaries,attributes,salesRanks'),
    OFFERS(K1), OFFERS(K2), ...Array(4).fill(OFFERS(K3))]);   // K3 answers 500: 4 tries
  await s.app.close();
});

test('children: offers are asked one child at a time, 0.7 s apart; the family\'s attributes 20 at a time, 0.6 s apart', async () => {
  const kids = Array.from({ length: 25 }, (_, i) => 'B0KID' + String(i + 100).padStart(5, '0'));
  const t: Table = { ['GET ' + ONE(PARENT, 'relationships,summaries')]: { json: { relationships: rel({ childAsins: kids }) } } };
  t['GET ' + MANY(kids.slice(0, 20), 'summaries,attributes,salesRanks')] = { json: { items: [] } };
  t['GET ' + MANY(kids.slice(20), 'summaries,attributes,salesRanks')] = { json: { items: [] } };
  for (const k of kids) t['GET ' + OFFERS(k)] = offers({});
  const a = standIn(amazon(t));
  const slept: number[] = [];
  const services = createServices(loadConfig({ LOG_LEVEL: 'silent', ...CREDS }), { fetch: a.fetch, overrides: { sleep: async ms => { slept.push(ms); }, orders: null } });
  const r = await exploreChildren_(researchDeps(services), PARENT);
  same([r.count, r.parent, r.title], [25, PARENT, '']);
  assert.deepEqual(slept, [600, ...Array(25).fill(700)]);
});

test('children: a stand-alone listing is its own family; more than 60 children → the first 60, truncated', async () => {
  let s = await server(amazon({ ['GET ' + ONE(K3, 'relationships,summaries')]: { json: { summaries: [{ itemName: 'Alone' }] } },
    ['GET ' + MANY([K3], 'summaries,attributes,salesRanks')]: { json: { items: [] } }, ['GET ' + OFFERS(K3)]: offers({}) }), { orders: await ordersOf([]) });
  same(await s.get('children=' + K3), { ok: true, parent: K3, theme: '', title: 'Alone', count: 1, truncated: false,
    children: [{ asin: K3, title: '', color: '', size: '', price: 0, bsr: 0, qty30: null, amt30: null }] });
  await s.app.close();
  const kids = Array.from({ length: 65 }, (_, i) => 'B0KID' + String(i + 100).padStart(5, '0'));
  const t: Table = { ['GET ' + ONE(PARENT, 'relationships,summaries')]: { json: { relationships: rel({ childAsins: kids }) } } };
  for (let i = 0; i < 60; i += 20) t['GET ' + MANY(kids.slice(i, i + 20), 'summaries,attributes,salesRanks')] = { json: { items: [] } };
  for (const k of kids) t['GET ' + OFFERS(k)] = offers({});
  s = await server(amazon(t), { orders: await ordersOf([]) });
  const r = await s.get('children=' + PARENT);
  same([r.count, r.truncated, r.children.at(-1).asin], [60, true, kids[59]]);
  assert.equal(s.calls.filter(c => c.path.includes('identifiers=')).length, 3);
  assert.ok(!s.calls.some(c => c.path === OFFERS(kids[60]!)), 'the 61st child is not asked');
  await s.app.close();
});

test('children: Amazon errors are soft — the item read failing makes it stand-alone, the attributes failing leaves blanks', async () => {
  const s = await server(amazon({ ['GET ' + ONE(K1, 'relationships,summaries')]: { status: 500, json: boom },
    ['GET ' + MANY([K1], 'summaries,attributes,salesRanks')]: { status: 403, json: boom }, ['GET ' + OFFERS(K1)]: { status: 500, json: boom } }), { orders: await ordersOf([]) });
  same(await s.get('children=' + K1), { ok: true, parent: K1, theme: '', title: '', count: 1, truncated: false,
    children: [{ asin: K1, title: '', color: '', size: '', price: 0, bsr: 0, qty30: null, amt30: null }] });
  await s.app.close();
});

test('children: no orders table (no database settings) → the family still answers, with no own sales (Apps Script skips a book it cannot open)', async t => {
  fixClock(); t.after(() => mock.timers.reset());
  const s = await server(amazon(familyTable({ k3: offers({}) })), { orders: null });
  const r = await s.get('children=' + K1);
  same(r.children.map((c: { qty30: unknown; amt30: unknown }) => [c.qty30, c.amt30]), [[null, null], [null, null], [null, null]]);
  await s.app.close();
});

test('children: not an ASIN → "No ASIN found in …"; Amazon is not asked', async () => {
  const s = await server(amazon({}));
  same(await s.get('children=nope'), { ok: false, error: 'No ASIN found in "nope".' });
  assert.equal(s.calls.length, 0);
  await s.app.close();
});

test('children, both brands: brand=CPC is ignored (SP keys); the sales still come from BOTH brands\' orders', async t => {
  fixClock(); t.after(() => mock.timers.reset());
  const s = await server(amazon(familyTable()), { orders: await ordersOf(FAMILY_ORDERS) });
  same(await s.get('children=' + K1 + '&brand=CPC'), FAMILY);
  assert.deepEqual([...new Set(s.calls.map(c => c.brand))], ['SP']);
  await s.app.close();
});

/* ================================ ?research= (product research) ================================ */

const A = 'B0RES00001', B = 'B0RES00002', C = 'B0RES00003', PB = 'B0PAR00009';
const SEARCH = (q: string, token = '') => `/catalog/2022-04-01/items?marketplaceIds=${MP}&keywords=${encodeURIComponent(q)}&pageSize=20` +
  '&includedData=summaries,attributes,salesRanks,dimensions,relationships' + (token ? '&pageToken=' + encodeURIComponent(token) : '');
const BATCH = '/batches/products/pricing/v0/itemOffers';
const ITEM_A = { asin: A, summaries: [{ itemName: 'Ridhi Cotton Pillow Cover Set of 2', brandName: 'Ridhi', size: '18x18' }],
  attributes: { outer_material: [{ value: 'Cotton' }], fill_material: [{ value: 'Polyester Fiber' }] },
  salesRanks: [{ displayGroupRanks: [{ rank: 150 }] }], dimensions: [{ package: { weight: { value: 1.234 } }, item: { weight: { value: 9 } } }],
  relationships: rel({ childAsins: ['B0X0000001', 'B0X0000002', 'B0X0000003', 'B0X0000004'] }) };
const ITEM_B = { asin: B, summaries: [{ itemName: 'Velvet Cushion Cover 4 Pack' }],
  attributes: { brand: [{ value: 'Other' }], size_name: [{ value: '20x20' }], fabric_type: [{ value: 'Cover: 100% Velvet, Filling: Down Alternative' }] },
  relationships: rel({ parentAsins: [PB] }) };
const ITEM_C = { asin: C, summaries: [{ itemName: 'Linen Pillow' }], attributes: { material: [{ value: 'Linen' }], number_of_items: [{ value: 3 }] },
  salesRanks: [{ classificationRanks: [{ rank: 60000 }] }] };
/** The batch offers POST answers from this map (by the ASINs asked); the per-ASIN fallback too. */
const PRICES: Record<string, object> = { [A]: { BuyBoxPrices: [{ LandedPrice: { Amount: '21.499' } }] }, [B]: { LowestPrices: [{ ListingPrice: { Amount: 15 } }] }, [C]: {} };
const batch = (r: Req): Answer => ({ json: { responses: (r.body as { requests: { uri: string }[] }).requests.map(q => {
  const asin = /items\/([A-Z0-9]{10})\//.exec(q.uri)![1]!;
  return asin === B ? { request: { uri: q.uri }, body: { payload: { Summary: PRICES[B] } } } : { body: { payload: { ASIN: asin, Summary: PRICES[asin] } } };
}) } });
const researchTable = (o: { page1?: Answer; page2?: Answer; batch?: Answer | ((r: Req) => Answer); c?: Answer } = {}): Table => ({
  ['GET ' + SEARCH('pillow cover')]: o.page1 ?? { json: { items: [ITEM_A, ITEM_B], pagination: { nextToken: 'tok/2+' } } },
  ['GET ' + SEARCH('pillow cover', 'tok/2+')]: o.page2 ?? { json: { items: [ITEM_C] } },
  ['GET ' + MANY([PB], 'relationships')]: { json: { items: [{ asin: PB, relationships: rel({ childAsins: Array(7).fill('B0X0000009') }) }] } },
  ['POST ' + BATCH]: o.batch ?? batch,
  ['GET ' + OFFERS(C)]: o.c ?? offers({ LowestPrices: [{ LandedPrice: { Amount: 9.99 } }] }),
});
const ROW_A = { asin: A, title: 'Ridhi Cotton Pillow Cover Set of 2', brand: 'Ridhi', size: '18x18', pack: 2, outer: 'Cotton', inner: 'Polyester Fiber',
  weight: 1.23, price: 21.5, bsr: 150, variations: 4, saleQtyEst: 1000 };
const ROW_B = { asin: B, title: 'Velvet Cushion Cover 4 Pack', brand: 'Other', size: '20x20', pack: 4, outer: '100% Velvet', inner: 'Down Alternative',
  weight: 0, price: 15, bsr: 0, variations: 7, saleQtyEst: null };
const ROW_C = { asin: C, title: 'Linen Pillow', brand: '', size: '', pack: 3, outer: 'Linen', inner: '', weight: 0, price: 9.99, bsr: 60000, variations: 1, saleQtyEst: 5 };

test('research: keyword search over pages, each hit described, family sizes, prices (batch, then one by one), the dbg box', async () => {
  const s = await server(amazon(researchTable()));
  same(await s.get('research=' + encodeURIComponent(' pillow cover ')), { ok: true, query: 'pillow cover', count: 3, rows: [ROW_A, ROW_B, ROW_C],
    dbg: { want: 20, pages: 2, scanned: 3, raw: 3, priced: 3, filtered: false, pageErr: '', priceErr: '' } });
  same(s.calls.map(c => c.method + ' ' + c.path), ['GET ' + SEARCH('pillow cover'), 'GET ' + SEARCH('pillow cover', 'tok/2+'),
    'GET ' + MANY([PB], 'relationships'), 'POST ' + BATCH, 'GET ' + OFFERS(C)]);
  same(s.calls[3]!.body, { requests: [A, B, C].map(a => ({ uri: `/products/pricing/v0/items/${a}/offers`, method: 'GET', MarketplaceId: MP, ItemCondition: 'New' })) });
  await s.app.close();
});

test('research: count — default 20, capped 1…100; stops at `count` hits (no second page)', async () => {
  const s = await server(amazon(researchTable()));
  const two = await s.get('research=pillow%20cover&count=2');
  same([two.count, two.rows.map((r: { asin: string }) => r.asin), two.dbg.want, two.dbg.pages], [2, [A, B], 2, 1]);
  for (const [count, want] of [['0', 20], ['-5', 1], ['500', 100], ['abc', 20], ['7.9', 7]] as const) {
    assert.equal((await s.get('research=pillow%20cover&count=' + count)).dbg.want, want, count);
  }
  await s.app.close();
});

test('research: the material filters keep only matching hits, fuzzily ("polyster" finds polyester); dbg says filtered', async () => {
  const s = await server(amazon(researchTable()));
  same(await s.get('research=pillow%20cover&fo=polyster'), { ok: true, query: 'pillow cover', count: 1, rows: [ROW_A],
    dbg: { want: 20, pages: 2, scanned: 3, raw: 1, priced: 1, filtered: true, pageErr: '', priceErr: '' } });
  same((await s.get('research=pillow%20cover&fi=down%20alternative&fo=velvet')).rows, [ROW_B]);
  await s.app.close();
});

test('research: no hits → an empty list (no pricing calls)', async () => {
  const s = await server(amazon(researchTable({ page1: { json: { items: [] } } })));
  same(await s.get('research=pillow%20cover'), { ok: true, query: 'pillow cover', count: 0, rows: [],
    dbg: { want: 20, pages: 1, scanned: 0, raw: 0, priced: 0, filtered: false, pageErr: '', priceErr: '' } });
  assert.equal(s.calls.length, 1);
  await s.app.close();
});

test('research: the search failing on page 1 → "Amazon catalog search failed: …"; on page 2 → the pages so far, dbg.pageErr', async () => {
  let s = await server(amazon(researchTable({ page1: { status: 500, json: boom } })));
  same(await s.get('research=pillow%20cover'), { ok: false, error: 'Amazon catalog search failed: ' + sp(500, SEARCH('pillow cover'), boom) });
  await s.app.close();
  s = await server(amazon(researchTable({ page2: { status: 500, json: boom } })));
  const r = await s.get('research=pillow%20cover');
  same([r.ok, r.count, r.dbg.pages, r.dbg.pageErr], [true, 2, 1, sp(500, SEARCH('pillow cover', 'tok/2+'), boom).slice(0, 160)]);
  await s.app.close();
});

test('research: pricing errors are swallowed and the FIRST one is noted in dbg.priceErr as one human line', async () => {
  for (const [status, note] of [
    [429, 'Amazon rate-limited the pricing calls — a few prices were skipped (try a smaller count for full pricing).'],
    [400, 'Amazon rejected a pricing request for some items — those prices were skipped.'],
    [503, 'Some prices could not be fetched — those rows show no price.'],
  ] as const) {
    const s = await server(amazon(researchTable({ batch: { status, json: boom } })));
    const r = await s.get('research=pillow%20cover');
    // A and B are then asked one by one (no answer for them in the stand-in: errors too), C answers
    same([r.ok, r.dbg.priceErr, r.dbg.priced, r.rows.map((x: { price: number }) => x.price)], [true, note, 1, [0, 0, 9.99]]);
    await s.app.close();
  }
});

test('research: no keywords → "Enter a product name / keywords to search."; Amazon is not asked', async () => {
  const s = await server(amazon({}));
  same(await s.get('research=%20%20'), { ok: false, error: 'Enter a product name / keywords to search.' });
  assert.equal(s.calls.length, 0);
  await s.app.close();
});

test('research, both brands: brand=CPC is ignored — Ridhi\'s (SP) keys answer (kept)', async () => {
  const s = await server(amazon(researchTable()));
  same(await s.get('research=pillow%20cover&brand=CPC'), await s.get('research=pillow%20cover&brand=SP'));
  assert.deepEqual([...new Set(s.calls.map(c => c.brand))], ['SP']);
  await s.app.close();
});

test('research helpers: materials, fabric split, fuzzy match, pack, BSR tiers — as Research.gs', () => {
  same(materialsOf_({ material: [{ value: 'Memory Foam' }] }), { outer: '', inner: 'Memory Foam' });           // a fill word → inner
  same(materialsOf_({ fill_material: [{ value: 'Cotton' }], material: [{ value: 'cotton!' }] }), { outer: '', inner: 'Cotton' }); // the fill repeated
  same(materialsOf_({ cover_material: [{ value: 'Linen' }], material: [{ value: 'Polyester' }] }), { outer: 'Linen', inner: '' });
  same(materialsOf_({ material: [{ value: 'Jute' }] }), { outer: 'Jute', inner: '' });
  assert.equal(fabricSeg_('Cover : 100% Cotton; Fill: Feathers', 'outer'), '100% Cotton');
  assert.equal(fabricSeg_('Cover : 100% Cotton; Fill: Feathers', 'inner'), 'Feathers');
  assert.equal(fabricSeg_('100% Cotton', 'outer'), '');
  assert.equal(matchTerm_('', 'x'), true);
  assert.equal(matchTerm_('cotn', 'cotton'), false);                                                    // 4 letters: exact only
  assert.equal(matchTerm_('coton', 'cotton cover'), true);
  assert.equal(matchTerm_('velvet silk', 'velvet cover'), false);                                       // every word must match
  assert.equal(editDist_('kitten', 'sitting'), 3);
  assert.equal(editDist_('a', 'abcde'), 99);
  assert.equal(packOf_({ unit_count: [{ value: '6' }] }, 'Set of 2'), 6);
  assert.equal(packOf_({}, 'Pillow 12-pcs'), 12);
  assert.equal(packOf_({}, 'Pillow'), 1);
  same([50, 51, 1000, 100000, 100001].map(salesFromBsr_), [2000, 1000, 350, 5, 2]);
});

test('research: a direct call with a fixed clock gives the same answer (the route only passes the query along)', async () => {
  const a = standIn(amazon(researchTable()));
  const services = createServices(loadConfig({ LOG_LEVEL: 'silent', ...CREDS }), { fetch: a.fetch, overrides: { sleep: async () => undefined } });
  const r = await researchProducts_(researchDeps(services), 'pillow cover', '3', '', '');
  same(r.rows, [ROW_A, ROW_B, ROW_C]);
});

/* ================================ ?dd= (the DataDive pass-through) ================================ */

const DD_KEY = 'dd-key-SHOULD-NEVER-SHOW';
const NICHES = DD_BASE + '/v1/niches?pageSize=50';
const NICHES_BODY = { data: [{ id: 'n1', name: 'Pillow covers' }], total: 1 };

test('dd: one DataDive GET with the server\'s key → { ok:true, data }; the key never reaches the answer or the log', async () => {
  const s = await server(() => undefined, { env: { DD_API_KEY: DD_KEY }, files: { [NICHES]: { json: NICHES_BODY }, [DD_BASE + '/v1/niches/n1/keywords']: { json: [] } } });
  same(await s.get('dd=' + encodeURIComponent('/v1/niches?pageSize=50')), { ok: true, data: NICHES_BODY });
  same(await s.get('dd=' + encodeURIComponent('/v1/niches/n1/keywords')), { ok: true, data: [] });
  assert.ok(!JSON.stringify(s.logs).includes(DD_KEY));
  await s.app.close();
});

test('dd: the request — GET, accept JSON, the key in x-api-key, nothing else', async () => {
  const seen: { url: string; init: RequestInit }[] = [];
  const services = createServices(loadConfig({ LOG_LEVEL: 'silent', DD_API_KEY: DD_KEY }), { fetch: async (url, init) => { seen.push({ url, init }); return new Response('{"a":1}', { status: 200 }); } });
  same(await ddProxy_(researchDeps(services), '/v1/niches?pageSize=50'), { ok: true, data: { a: 1 } });
  assert.equal(seen.length, 1);
  assert.equal(seen[0]!.url, NICHES);
  assert.equal(seen[0]!.init.method, 'GET');
  assert.equal(seen[0]!.init.body, undefined);
  same(seen[0]!.init.headers, { accept: 'application/json', 'x-api-key': DD_KEY });
});

test('dd: DataDive errors — its status and text (300), not JSON, cannot be reached — the old texts', async () => {
  const long = 'x'.repeat(400);
  const s = await server(() => undefined, { env: { DD_API_KEY: DD_KEY }, files: {
    [DD_BASE + '/v1/a']: { status: 401, text: long }, [DD_BASE + '/v1/b']: { text: '<html>' }, [DD_BASE + '/v1/c']: { status: 200, text: '' },
  } });
  same(await s.get('dd=/v1/a'), { ok: false, error: 'DataDive 401: ' + long.slice(0, 300) });
  same(await s.get('dd=/v1/b'), { ok: false, error: 'DataDive returned non-JSON.' });
  same(await s.get('dd=/v1/c'), { ok: false, error: 'DataDive returned non-JSON.' });            // empty: JSON.parse('') throws (kept)
  same(await s.get('dd=/v1/nowhere'), { ok: false, error: 'DataDive fetch failed: Address unavailable: ' + DD_BASE + '/v1/nowhere' });
  await s.app.close();
});

test('dd: not a /v1/ path → refused, nothing sent; no DD_API_KEY → the old "not set" text', async () => {
  let s = await server(() => undefined, { env: { DD_API_KEY: DD_KEY } });
  same(await s.get('dd=' + encodeURIComponent('/v2/niches/' + 'y'.repeat(50))), { ok: false, error: 'Only /v1/ paths are allowed (got "/v2/niches/' + 'y'.repeat(29) + '").' });
  same(await s.get('dd=' + encodeURIComponent('https://evil.example/v1/x')), { ok: false, error: 'Only /v1/ paths are allowed (got "https://evil.example/v1/x").' });
  await s.app.close();
  s = await server(() => undefined);
  same(await s.get('dd=/v1/niches'), { ok: false, error: 'DD_API_KEY is not set on the backend (Script Properties).' });
  await s.app.close();
});

test('dd, both brands: DataDive has no brand — brand=CPC gives the same answer', async () => {
  const s = await server(() => undefined, { env: { DD_API_KEY: DD_KEY }, files: { [NICHES]: { json: NICHES_BODY } } });
  same(await s.get('dd=' + encodeURIComponent('/v1/niches?pageSize=50') + '&brand=CPC'), { ok: true, data: NICHES_BODY });
  await s.app.close();
});

/* ================================ the Amazon calls are reads ================================ */

test('every Amazon call of batch 3 is a named read: sent with AMAZON_WRITES=0', () => {
  for (const [m, p, name] of [
    ['GET', CAT(LK), 'getCatalogItem'], ['GET', OFFERS(LK), 'getItemOffers'], ['POST', FEES(LK), 'getMyFeesEstimateForASIN'],
    ['GET', SEARCH('pillow cover', 'tok/2+'), 'searchCatalogItems'], ['GET', MANY([K1, K2], 'summaries,attributes,salesRanks'), 'searchCatalogItems'],
    ['POST', BATCH, 'getItemOffersBatch'],
  ] as const) {
    assert.equal(knownRead(m, p), name, p);
    assert.equal(isSpWrite(m, p), false, p);
  }
});
