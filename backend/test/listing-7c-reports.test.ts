/* Batch 7c — Brand Analytics periods, Search Query Performance, Market Basket and the 30-day sales scan: listing:periods,
 * listing:sqpAsk, listing:sqpGet, listing:basketAsk, listing:basketGet, listing:basketAll, sales30, sales30:chunk — through
 * the real door, against the stand-in Amazon (test/listing-standin.ts), memory stores for the catalog and the orders.
 * The clock is fixed (7 Dec 2026, a Monday) so the report windows are known. Answers compared as JSON text. */
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import { MemoryCatalogStore } from '../src/core/db/catalog.ts';
import { MemoryOrdersStore, type OrderLine } from '../src/core/db/orders.ts';
import { SP_REPORT_TYPES_READ, guardAmazonWrite, isSpWrite, knownRead } from '../src/core/amazon/writes.ts';
import { baPeriods_ } from '../src/modules/listing/reports.ts';
import { MP, errorsBody, same, server, type Answer, type Req } from './listing-standin.ts';

const NOW = Date.parse('2026-12-07T10:00:00Z');
const fixClock = () => mock.timers.enable({ apis: ['Date'], now: NOW });
const sp = (code: number, path: string, json: unknown) => `SP-API ${code} on ${path} :: ${JSON.stringify(json)}`;
const REPORTS = '/reports/2021-06-30/reports';

/* ================================ the report types are reads ================================ */

test('report types: SQP, Search Terms and Market Basket are reads — createReport for each passes with AMAZON_WRITES=0', () => {
  assert.deepEqual(SP_REPORT_TYPES_READ.map(r => r.type), ['GET_MERCHANT_LISTINGS_ALL_DATA', 'GET_BRAND_ANALYTICS_SEARCH_QUERY_PERFORMANCE_REPORT',
    'GET_BRAND_ANALYTICS_SEARCH_TERMS_REPORT', 'GET_BRAND_ANALYTICS_MARKET_BASKET_REPORT',
    'GET_FBA_INVENTORY_PLANNING_DATA',     // batch 4 (Vishesh): age:create, tested in inventory-4.test.ts
    'GET_SALES_AND_TRAFFIC_REPORT',        // batch 6 (Vishesh): traffic:create, tested in ads-6-weekly.test.ts
    'GET_FBA_REIMBURSEMENTS_DATA', 'GET_LEDGER_DETAIL_VIEW_DATA',     // batch 14 (Vishesh): the reimbursement jobs, reimb-14-jobs.test.ts
    'GET_MERCHANTS_LISTINGS_FYP_REPORT',   // batch 12a-2 (Vishesh): lmTick's Suppressed listings report, listing-12a-2.test.ts
    'GET_FLAT_FILE_ALL_ORDERS_DATA_BY_ORDER_DATE_GENERAL',     // ORDERS_SOURCE=amazon (12 Dec): orders-amazon.test.ts
    'GET_FBA_MYI_UNSUPPRESSED_INVENTORY_DATA']);               // CATALOG_SOURCE=amazon (12 Dec): catalog-amazon.test.ts
  for (const { type } of SP_REPORT_TYPES_READ) {
    assert.equal(knownRead('POST', REPORTS), 'createReport', type);
    assert.equal(isSpWrite('POST', REPORTS), false, type);
    assert.doesNotThrow(() => guardAmazonWrite('SP-API', false, 'POST', REPORTS));
  }
  assert.equal(knownRead('GET', REPORTS + '/R1'), 'getReport');
  assert.equal(knownRead('GET', '/reports/2021-06-30/documents/D1'), 'getReportDocument');
});

/* ================================ listing:periods ================================ */

test('listing:periods: complete periods only (MONTH default, WEEK Sunday–Saturday, QUARTER), n kept to 1–24; no brand, no Amazon call', async t => {
  fixClock(); t.after(() => mock.timers.reset());
  same(baPeriods_(NOW, 'MONTH', 3), { ok: true, period: 'MONTH', periods: [
    { back: 0, label: 'November 2026', from: '2026-11-01', to: '2026-11-30' },
    { back: 1, label: 'October 2026', from: '2026-10-01', to: '2026-10-31' },
    { back: 2, label: 'September 2026', from: '2026-09-01', to: '2026-09-30' }] });
  const s = await server(() => undefined);
  same(await s.get('listing=periods&period=week&n=2'), { ok: true, period: 'WEEK', periods: [
    { back: 0, label: '29 Nov to 5 Dec 2026', from: '2026-11-29', to: '2026-12-05' },
    { back: 1, label: '22 Nov to 28 Nov 2026', from: '2026-11-22', to: '2026-11-28' }] });
  same(await s.get('listing=periods&period=QUARTER&n=1&brand=CPC'), { ok: true, period: 'QUARTER', periods: [{ back: 0, label: 'Q3 2026', from: '2026-07-01', to: '2026-09-30' }] });
  const empty = await s.get('listing=periods');                       // nothing given: MONTH, 12
  assert.equal(empty.period, 'MONTH');
  assert.equal(empty.periods.length, 12);
  assert.equal((await s.get('listing=periods&n=99')).periods.length, 24);
  assert.equal((await s.get('listing=periods&n=-3')).periods.length, 1);
  assert.equal((await s.get('listing=periods&period=DAY&n=1')).periods[0].label, '29 Nov to 5 Dec 2026', 'an unknown period counts as a week (kept)');
  assert.equal(s.calls.length, 0);
  await s.app.close();
});

/* ================================ listing:sqpAsk / basketAsk ================================ */

test('listing:sqpAsk: asks for one SQP report (MONTH unless period=, the ASIN upper-cased, back=), per brand; Amazon errors', async t => {
  fixClock(); t.after(() => mock.timers.reset());
  const s = await server(r => {
    if (r.method === 'POST' && r.path === REPORTS) return { status: 202, json: { reportId: 'SQP-' + r.brand } };
  });
  same(await s.get('listing=sqpAsk&brand=SP&asin=b0sqp00001'), { ok: true, reportId: 'SQP-SP', period: 'MONTH', label: 'November 2026', window: '2026-11-01 â†’ 2026-11-30' });
  same(s.calls[0]!.body, { reportType: 'GET_BRAND_ANALYTICS_SEARCH_QUERY_PERFORMANCE_REPORT', marketplaceIds: [MP], reportOptions: { reportPeriod: 'MONTH', asin: 'B0SQP00001' },
    dataStartTime: '2026-11-01T00:00:00.000Z', dataEndTime: '2026-11-30T00:00:00.000Z' });
  same(await s.get('listing=sqpAsk&brand=CPC&period=week&back=1'), { ok: true, reportId: 'SQP-CPC', period: 'WEEK', label: '22 Nov to 28 Nov 2026', window: '2026-11-22 â†’ 2026-11-28' });   // BrandAnalytics.gs's own "→" (batch 5)
  same(s.calls[1]!.body, { reportType: 'GET_BRAND_ANALYTICS_SEARCH_QUERY_PERFORMANCE_REPORT', marketplaceIds: [MP], reportOptions: { reportPeriod: 'WEEK' },
    dataStartTime: '2026-11-22T00:00:00.000Z', dataEndTime: '2026-11-28T00:00:00.000Z' });
  assert.deepEqual(s.calls.map(c => c.brand), ['SP', 'CPC']);
  await s.app.close();

  const bad = await server(() => ({ status: 400, json: errorsBody('InvalidInput', 'This report type requires the report option(s): asin.') }));
  same(await bad.get('listing=sqpAsk&brand=SP'), { ok: false, error: sp(400, REPORTS, errorsBody('InvalidInput', 'This report type requires the report option(s): asin.')) });
  await bad.app.close();
  const nocreds = await server(() => undefined, { env: { CPC_CLIENT_ID: '' } });
  same(await nocreds.get('listing=sqpAsk&brand=CPC&asin=B0SQP00001'), { ok: false, error: 'CPC credentials missing in Script Properties.' });
  await nocreds.app.close();
});

test('listing:basketAsk: asks for one Market Basket report (MONTH unless period=), per brand; Amazon errors', async t => {
  fixClock(); t.after(() => mock.timers.reset());
  const s = await server(r => (r.method === 'POST' && r.path === REPORTS ? { status: 202, json: { reportId: 'MB-' + r.brand } } : undefined));
  same(await s.get('listing=basketAsk&brand=SP'), { ok: true, reportId: 'MB-SP', period: 'MONTH', window: '2026-11-01 → 2026-11-30' });
  same(await s.get('listing=basketAsk&brand=CPC&period=quarter&back=1'), { ok: true, reportId: 'MB-CPC', period: 'QUARTER', window: '2026-04-01 → 2026-06-30' });
  same(s.calls.map(c => c.body), [
    { reportType: 'GET_BRAND_ANALYTICS_MARKET_BASKET_REPORT', marketplaceIds: [MP], reportOptions: { reportPeriod: 'MONTH' }, dataStartTime: '2026-11-01T00:00:00.000Z', dataEndTime: '2026-11-30T00:00:00.000Z' },
    { reportType: 'GET_BRAND_ANALYTICS_MARKET_BASKET_REPORT', marketplaceIds: [MP], reportOptions: { reportPeriod: 'QUARTER' }, dataStartTime: '2026-04-01T00:00:00.000Z', dataEndTime: '2026-06-30T00:00:00.000Z' },
  ]);
  assert.deepEqual(s.calls.map(c => c.brand), ['SP', 'CPC']);
  await s.app.close();
  const bad = await server(() => ({ status: 403, json: errorsBody('Unauthorized', 'Access to requested resource is denied.') }));
  same(await bad.get('listing=basketAsk&brand=CPC'), { ok: false, error: sp(403, REPORTS, errorsBody('Unauthorized', 'Access to requested resource is denied.')) });
  await bad.app.close();
});

/* ================================ collecting a report ================================ */

const DOC_URL = 'https://reports.example/doc';
/** The stand-in Amazon for a report id: its state, its document (gzip), a failure document. */
function reports(states: Record<string, { status: string; doc?: string }>) {
  return (r: Req): Answer | undefined => {
    const id = r.path.split('/').pop()!;
    if (r.path.startsWith(REPORTS + '/')) {
      const st = states[id];
      if (!st) return { status: 404, json: errorsBody('NotFound', 'no report ' + id) };
      return { json: { processingStatus: st.status, ...(st.doc ? { reportDocumentId: st.doc } : {}) } };
    }
    if (r.path.startsWith('/reports/2021-06-30/documents/')) {
      if (id === 'DOC-403') return { status: 403, json: errorsBody('Unauthorized', 'denied') };
      return { json: { url: DOC_URL + '/' + id, ...(id.endsWith('-GZ') ? { compressionAlgorithm: 'GZIP' } : {}) } };
    }
    return undefined;
  };
}
const gz = (o: unknown): Answer => ({ bytes: gzipSync(Buffer.from(typeof o === 'string' ? o : JSON.stringify(o))) });

const sqpRow = (asin: string | undefined, q: string, o: number, c: number, vol: number) => ({
  ...(asin ? { asin } : {}), searchQueryData: { searchQuery: q, searchQueryVolume: vol, searchQueryScore: 7 },
  impressionData: { asinImpressionCount: 100, asinImpressionShare: 1.5, totalQueryImpressionCount: 96860 },
  clickData: { asinClickCount: c, asinClickShare: 0.7, totalClickCount: 1878 },
  cartAddData: { asinCartAddCount: 2 },
  purchaseData: { asinPurchaseCount: o, asinPurchaseShare: 0.4, totalPurchaseCount: 300 },
});

test('listing:sqpGet: in progress, FATAL with Amazon\'s reason, CANCELLED with no document, missing id, not SQP; per ASIN, best first, capped at 40', async () => {
  const many = Array.from({ length: 45 }, (_, i) => sqpRow('B0SQPMANY1', 'q' + i, i % 3, i, 1000 - i));
  const s = await server(reports({
    Q: { status: 'IN_QUEUE' }, P: { status: 'IN_PROGRESS' },
    F: { status: 'FATAL', doc: 'ERR-GZ' }, C: { status: 'CANCELLED' },
    D: { status: 'DONE', doc: 'SQP-GZ' }, ONE: { status: 'DONE', doc: 'ONE' }, MANY: { status: 'DONE', doc: 'MANY' },
    T: { status: 'DONE', doc: 'TERMS' }, E: { status: 'DONE', doc: 'EMPTY' }, X: { status: 'DONE', doc: 'DOC-403' }, BAD: { status: 'DONE', doc: 'BAD' },
  }), { files: {
    [DOC_URL + '/ERR-GZ']: gz('{"errorDetails":"The report type requires the report option asin."}'),
    [DOC_URL + '/SQP-GZ']: gz({ dataByAsin: [sqpRow('b0sqp00001', 'Ruffle Pillow Covers ', 2, 13, 5000), sqpRow('B0SQP00001', 'pillow', 2, 20, 9000),
      sqpRow('B0SQP00002', 'cushion', 0, 1, 100), sqpRow('NOT-AN-ASIN', 'x', 1, 1, 1), sqpRow('B0SQP00002', '', 1, 1, 1)] }),
    [DOC_URL + '/ONE']: { json: { dataByAsin: [sqpRow(undefined, 'table cloth', 1, 2, 3)] } },
    [DOC_URL + '/MANY']: { json: { dataByAsin: many } },
    [DOC_URL + '/TERMS']: { json: { dataByDepartmentAndSearchTerm: [{ searchTerm: 'x' }] } },
    [DOC_URL + '/EMPTY']: { json: { dataByAsin: [] } },
    [DOC_URL + '/BAD']: { text: 'not json at all' },
  } });
  same(await s.get('listing=sqpGet&brand=SP'), { ok: false, error: 'no report id' });
  same(await s.get('listing=sqpGet&brand=SP&id=Q'), { ok: true, status: 'processing' });
  same(await s.get('listing=sqpGet&brand=CPC&id=P'), { ok: true, status: 'processing' });
  same(await s.get('listing=sqpGet&brand=SP&id=F'), { ok: false, status: 'FATAL', reason: '{"errorDetails":"The report type requires the report option asin."}',
    error: 'Report ended as FATAL — {"errorDetails":"The report type requires the report option asin."}' });
  const why = '(Amazon attached no document to the failure, which usually means the report type accepted the request but had NO DATA for that window.)';
  same(await s.get('listing=sqpGet&brand=CPC&id=C'), { ok: false, status: 'CANCELLED', reason: why, error: 'Report ended as CANCELLED — ' + why });
  same(await s.get('listing=sqpGet&brand=SP&id=GONE'), { ok: false, error: sp(404, REPORTS + '/GONE', errorsBody('NotFound', 'no report GONE')) });
  same(await s.get('listing=sqpGet&brand=SP&id=X'), { ok: false, error: 'document: ' + sp(403, '/reports/2021-06-30/documents/DOC-403', errorsBody('Unauthorized', 'denied')) });
  same(await s.get('listing=sqpGet&brand=SP&id=BAD'), { ok: false, error: 'could not parse report: not json at all' });
  same(await s.get('listing=sqpGet&brand=SP&id=T'), { ok: false, error: 'That report is not Search Query Performance (got terms).' });
  same(await s.get('listing=sqpGet&brand=SP&id=E'), { ok: true, status: 'done', asins: 0, rows: 0, kept: 0, dropped: 0, noAsin: 0, noQuery: 0, sample: null, d: {} });

  const done = await s.get('listing=sqpGet&brand=SP&id=D');
  same(Object.keys(done), ['ok', 'status', 'asins', 'rows', 'kept', 'dropped', 'noAsin', 'noQuery', 'sample', 'd']);
  same([done.asins, done.rows, done.kept, done.dropped, done.noAsin, done.noQuery], [2, 5, 3, 0, 1, 1]);
  same(done.d.B0SQP00001.map((r: { q: string }) => r.q), ['pillow', 'ruffle pillow covers']);   // same orders: more clicks first; the query lower-cased and trimmed
  same(done.d.B0SQP00001[1], { asin: 'B0SQP00001', q: 'ruffle pillow covers', vol: 5000, rank: 7, i: 100, iShare: 1.5, c: 13, cShare: 0.7, cart: 2, o: 2, oShare: 0.4,
    mktI: 96860, mktC: 1878, mktO: 300 });
  // a report asked for ONE ASIN does not repeat it on every row: the asin= asked about is every row's
  const one = await s.get('listing=sqpGet&brand=CPC&id=ONE&asin=b0asked001');
  same([one.asins, Object.keys(one.d), one.d.B0ASKED001[0].q], [1, ['B0ASKED001'], 'table cloth']);
  same((await s.get('listing=sqpGet&brand=CPC&id=ONE')).noAsin, 1);
  const capped = await s.get('listing=sqpGet&brand=SP&id=MANY');
  same([capped.kept, capped.dropped, capped.d.B0SQPMANY1.length, capped.d.B0SQPMANY1[0].q], [40, 5, 40, 'q44']);
  await s.app.close();
});

const mbRow = (asin: string, withAsin: string, pct: number, title = '') => ({ asin, purchasedWithAsin: withAsin, combinationPercentage: pct, ...(title ? { productTitle: title } : {}) });
const BASKET = { dataByAsin: [
  mbRow('B0MINE0001', 'B0MINE0002', 12.5, 'Our napkins'),
  mbRow('B0MINE0002', 'B0MINE0001', 20),                 // the same pair the other way round: one pair, the higher share
  mbRow('B0MINE0001', 'B0THEIRS01', 30, 'Their runner'),
  mbRow('B0MINE0002', 'B0THEIRS01', 5),
  mbRow('B0MINE0003', 'B0THEIRS02', 40, 'Their mat'),
  mbRow('nope', 'B0THEIRS02', 1),
] };

test('listing:basketGet: "mine" from OUR catalog (both brands), null when it cannot be read; best share first, 10 per ASIN; in progress / FATAL', async () => {
  const catalog = new MemoryCatalogStore([
    { brand: 'SP', sku: 'nap-1', asin: 'b0mine0001' }, { brand: 'SP', sku: 'NAP-2', asin: 'B0MINE0002' },
    { brand: 'CPC', sku: 'MAT-3', asin: 'B0MINE0003' }, { brand: 'CPC', sku: 'NO-ASIN', asin: 'short' },
  ]);
  const states = { P: { status: 'IN_PROGRESS' }, F: { status: 'FATAL' }, D: { status: 'DONE', doc: 'MB' }, E: { status: 'DONE', doc: 'MB-EMPTY' } };
  const files = { [DOC_URL + '/MB']: { json: BASKET }, [DOC_URL + '/MB-EMPTY']: { json: {} } };
  const s = await server(reports(states), { files, catalog });
  same(await s.get('listing=basketGet&brand=SP&id=P'), { ok: true, status: 'processing' });
  assert.equal((await s.get('listing=basketGet&brand=CPC&id=F')).status, 'FATAL');
  same(await s.get('listing=basketGet&brand=SP'), { ok: false, error: 'no report id' });
  same(await s.get('listing=basketGet&brand=SP&id=E'), { ok: true, status: 'done', asins: 0, rows: 0, noAsin: 0, total: 0, sample: null, catalogueKnown: true, d: {} });
  const g = await s.get('listing=basketGet&brand=CPC&id=D');
  same(Object.keys(g), ['ok', 'status', 'asins', 'rows', 'noAsin', 'total', 'sample', 'catalogueKnown', 'd']);
  same([g.asins, g.rows, g.noAsin, g.total, g.catalogueKnown], [3, 5, 1, 6, true]);
  same(g.d.B0MINE0001, [{ withAsin: 'B0THEIRS01', title: 'Their runner', share: 30, mine: false }, { withAsin: 'B0MINE0002', title: 'Our napkins', share: 12.5, mine: true }]);
  await s.app.close();

  // no catalog on this backend: every row's mine is null ("I could not tell"), not false
  const blind = await server(reports(states), { files, catalog: null });
  const b = await blind.get('listing=basketGet&brand=SP&id=D');
  same([b.catalogueKnown, b.d.B0MINE0001.map((x: { mine: unknown }) => x.mine)], [false, [null, null]]);
  await blind.app.close();
});

test('listing:basketAll: bundle pairs (both ours, once), range gaps (ranked by how many of ours they pair with), SKUs beside ASINs', async () => {
  const catalog = new MemoryCatalogStore([
    { brand: 'SP', sku: 'NAP-1', asin: 'B0MINE0001' }, { brand: 'SP', sku: 'NAP-1B', asin: 'B0MINE0001' }, { brand: 'SP', sku: 'NAP-2', asin: 'B0MINE0002' },
    { brand: 'CPC', sku: 'MAT-3', asin: 'B0MINE0003' },
  ]);
  const s = await server(reports({ D: { status: 'DONE', doc: 'MB' }, P: { status: 'IN_QUEUE' } }), { files: { [DOC_URL + '/MB']: { json: BASKET } }, catalog });
  same(await s.get('listing=basketAll&brand=SP&id=P'), { ok: true, status: 'processing' });
  const a = await s.get('listing=basketAll&brand=SP&id=D');
  same(Object.keys(a), ['ok', 'status', 'asins', 'rows', 'total', 'catalogueKnown', 'mineCount', 'pairs', 'gaps', 'skuOf', 'd']);
  same(a.pairs, [{ a: 'B0MINE0001', b: 'B0MINE0002', aSku: 'NAP-1', bSku: 'NAP-2', title: 'Our napkins', share: 20 }]);
  same(a.gaps, [
    { asin: 'B0THEIRS01', title: 'Their runner', n: 2, best: 30, with: [{ asin: 'B0MINE0001', sku: 'NAP-1' }, { asin: 'B0MINE0002', sku: 'NAP-2' }] },
    { asin: 'B0THEIRS02', title: 'Their mat', n: 1, best: 40, with: [{ asin: 'B0MINE0003', sku: 'MAT-3' }] },
  ]);
  same([a.mineCount, a.skuOf], [3, { B0MINE0001: 'NAP-1', B0MINE0002: 'NAP-2', B0MINE0003: 'MAT-3' }]);
  await s.app.close();
});

/* ================================ sales30 ================================ */

type Ord = OrderLine & { brand: 'SP' | 'CPC'; ym: string };
const order = (brand: 'SP' | 'CPC', day: string | null, id: string, asin: string | null, units: number, revenue: number, o: Partial<Ord> = {}): Ord =>
  ({ brand, ym: (day ?? '2026-12').slice(0, 7), order_id: id, purchased_at: null, sku: 'SKU-' + id, day_pt: day, asin, units, revenue, status: 'Shipped', channel: 'Amazon.com', mcf: false, ...o });
/** The ERP's books as the copy job writes them: month by month, in the order given (the ERP's order). */
async function ordersOf(list: Ord[]): Promise<MemoryOrdersStore> {
  const st = new MemoryOrdersStore();
  const groups = new Map<string, Ord[]>();
  for (const x of list) { const k = x.brand + ' ' + x.ym; groups.set(k, [...(groups.get(k) ?? []), x]); }
  for (const [k, rows] of groups) { const [b, ym] = k.split(' ') as ['SP' | 'CPC', string]; await st.replaceMonth(b, ym, rows.map(({ brand: _b, ym: _y, ...l }) => l)); }
  return st;
}
/* 7 Dec 2026 10:00 UTC = 7 Dec 02:00 Pacific: the 30 days start on 7 Nov. */
const ORDERS = [
  order('SP', '2026-11-06', 'old', 'B0ASIN0001', 9, 99),                      // the day before the 30 days: left out
  order('SP', '2026-11-07', 'a1', ' b0asin0001 ', 1, 10.25),
  order('SP', '2026-12-01', 'a2', 'B0ASIN0001', 2, 20.5),
  order('SP', '2026-12-02', 'mcf', 'B0ASIN0001', 5, 50, { mcf: true }),
  order('SP', '2026-12-02', 'mx', 'B0ASIN0001', 5, 900, { channel: 'Amazon.com.mx' }),
  order('SP', '2026-12-02', 'nochan', 'B0ASIN0002', 1, 5, { channel: null }),   // no channel at all: kept
  order('SP', '2026-12-03', 'cx', 'B0ASIN0002', 3, 30, { status: 'Cancelled' }),
  order('SP', '2026-12-03', 'noasin', null, 3, 30),
  order('SP', null, 'noday', 'B0ASIN0002', 3, 30),
  order('CPC', '2026-12-05', 'c1', 'B0ASIN0001', 4, 40),
  order('CPC', '2026-12-06', 'c2', 'B0CPC00001', 1, 7.777),
];

test('sales30: every ASIN sold in the last 30 days, both books, [units, revenue rounded]; MCF, other channels, cancelled left out', async t => {
  fixClock(); t.after(() => mock.timers.reset());
  const s = await server(() => undefined, { orders: await ordersOf(ORDERS) });
  same(await s.get('sales30=1'), { ok: true, days: 30, n: 3, at: '2026-12-07 02:00 PT',
    asins: { B0ASIN0001: [7, 70.75], B0ASIN0002: [1, 5], B0CPC00001: [1, 7.78] } });
  await s.app.close();
  const empty = await server(() => undefined, { orders: await ordersOf([]) });
  same(await empty.get('sales30=1'), { ok: true, days: 30, n: 0, at: '2026-12-07 02:00 PT', asins: {} });
  await empty.app.close();
  // no orders store (no database settings): both books skipped, as Apps Script skips a workbook it cannot open
  const none = await server(() => undefined, { orders: null });
  same(await none.get('sales30=1'), { ok: true, days: 30, n: 0, at: '2026-12-07 02:00 PT', asins: {} });
  await none.app.close();
});

test('sales30:chunk: one slice of one book (rows numbered from 2), revenue NOT rounded; next / done; bad book; no store; empty book', async t => {
  fixClock(); t.after(() => mock.timers.reset());
  const s = await server(() => undefined, { orders: await ordersOf(ORDERS) });
  // SP's 9 rows are sheet rows 2–10 in the ERP's order, months oldest first: old, a1 | a2, mcf, mx, nochan, cx, noasin, noday
  same(await s.get('sales30=chunk&book=0&start=2&n=4'), { ok: true, book: 0, books: 2, tab: 'Orders', lastRow: 10, read: 4, next: 6, done: false,
    at: '2026-12-07 02:00 PT', asins: { B0ASIN0001: [3, 30.75] } });
  same(await s.get('sales30=chunk&book=0&start=6&n=500'), { ok: true, book: 0, books: 2, tab: 'Orders', lastRow: 10, read: 5, next: 0, done: true,
    at: '2026-12-07 02:00 PT', asins: { B0ASIN0002: [1, 5] } });
  same(await s.get('sales30=chunk&book=1'), { ok: true, book: 1, books: 2, tab: 'CPC Orders', lastRow: 3, read: 2, next: 0, done: true,
    at: '2026-12-07 02:00 PT', asins: { B0ASIN0001: [4, 40], B0CPC00001: [1, 7.777] } });
  same(await s.get('sales30=chunk&book=0&start=11'), { ok: true, book: 0, lastRow: 10, read: 0, next: 0, done: true, asins: {} });
  same(await s.get('sales30=chunk&book=0&start=0&n=-5'), { ok: true, book: 0, books: 2, tab: 'Orders', lastRow: 10, read: 1, next: 3, done: false,
    at: '2026-12-07 02:00 PT', asins: {} });   // start < 2 → 2, n < 1 → 1 (the "old" row, before the 30 days)
  same(await s.get('sales30=chunk&book=2'), { ok: false, error: 'No orders workbook #2 (there are 2).' });
  same(await s.get('sales30=chunk&book=x&n=3'), await s.get('sales30=chunk&book=0&n=3'));   // not a number → book 0
  await s.app.close();
  const empty = await server(() => undefined, { orders: await ordersOf([order('SP', '2026-12-01', 'only', 'B0ASIN0001', 1, 1)]) });
  same(await empty.get('sales30=chunk&book=1&start=2'), { ok: true, book: 1, lastRow: 1, read: 0, next: 0, done: true, asins: {} });
  await empty.app.close();
  const none = await server(() => undefined, { orders: null });
  same(await none.get('sales30=chunk&book=0'), { ok: false, error: 'Could not open orders workbook #0: Error: the orders table is not set up on this backend (not set: SUPABASE_URL, SUPABASE_SERVICE_KEY)' });
  await none.app.close();
});
