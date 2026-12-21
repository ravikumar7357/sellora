/* Batch 5 — the other sales reads: ?daily=recent (WeeklyPpc.gs), ?sales=cat / ?sales=chunk (SalesAnalysis.gs), ?ba=create /
 * ?ba=poll (BrandAnalytics.gs), and ?ba=check retired — through the real door, with the orders and catalog in memory stores
 * (read through bookOpen_), the stand-in Amazon and a stand-in Shopify (test/sales-standin.ts). The clock is fixed:
 * 8 Dec 2026 20:00 UTC = 12:00 Pacific = 9 Dec 01:30 in Asia/Kolkata (the script's time zone). */
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import { MemoryCatalogStore } from '../src/core/db/catalog.ts';
import { MemoryOrdersStore } from '../src/core/db/orders.ts';
import { MP, SHOP_ENV, SHOP_SP, order, ordersOf, salesServer, same, type ShopReq } from './sales-standin.ts';
import type { Answer, Req } from './listing-standin.ts';

const NOW = Date.parse('2026-12-08T20:00:00Z');
const fixClock = () => mock.timers.enable({ apis: ['Date'], now: NOW });

/* ================================ ?daily=recent ================================ */

/* the last 5 days = from 3 Dec (today, 8 Dec Pacific, minus 5) */
const RECENT = [
  order('SP', '2026-11-30', 'o0', 'A', 1, 5),                                  // before the window
  order('SP', '2026-12-02', 'o1', 'A', 1, 5),                                  // before the window
  order('SP', '2026-12-03', 'o2', 'A', 2, 20.5),
  order('SP', '2026-12-03', 'o2', 'B', 1, 4.5),                                // the same order, a second line: counted once
  order('SP', '2026-12-03', 'o3', 'A', 1, 10, { mcf: true }),                  // MCF: not a sale
  order('SP', '2026-12-07', 'o4', 'A', 1, 10, { status: 'Cancelled' }),
  order('SP', '2026-12-07', 'o5', 'A', 1, 10, { channel: 'Amazon.com.mx' }),   // another marketplace
  order('SP', '2026-12-07', 'o6', 'A', 3, 33.3, { channel: null }),            // no channel: kept
  order('SP', '2026-12-08', 'o7', 'A', 1, 9.99),
  order('CPC', '2026-12-08', 'c1', 'M', 2, 30),
];
const SP_DAYS = { '2026-12-03': [25, 3, 1], '2026-12-07': [33.3, 3, 1], '2026-12-08': [9.99, 1, 1] };

const sOrder = (id: number, at: string, items: [number, string][], fin = 'paid') =>
  ({ id, created_at: at, financial_status: fin, line_items: items.map(([quantity, price]) => ({ quantity, price })) });

test('daily:recent: the last days per brand from the end of each book (MCF, cancelled, other marketplaces out; orders counted once); the script-zone stamp', async t => {
  fixClock(); t.after(() => mock.timers.reset());
  const s = await salesServer({ orders: await ordersOf(RECENT) });
  const r = await s.get('daily=recent');
  same(r, { ok: true, days: 5, at: '2026-12-09 01:30', d: { SP: SP_DAYS, CPC: { '2026-12-08': [30, 2, 1] } } });
  // days: 1 … 40; anything else → 5
  same((await s.get('daily=recent&days=1')).d, { SP: { '2026-12-07': [33.3, 3, 1], '2026-12-08': [9.99, 1, 1] }, CPC: { '2026-12-08': [30, 2, 1] } });
  same([(await s.get('daily=recent&days=99')).days, (await s.get('daily=recent&days=0')).days, (await s.get('daily=recent&days=abc')).days], [40, 5, 5]);
  same(Object.keys((await s.get('daily=recent&days=40')).d.SP), ['2026-11-30', '2026-12-02', '2026-12-03', '2026-12-07', '2026-12-08']);
  assert.equal(s.calls.length + s.outside.length, 0);                    // no Amazon, no Shopify without its settings
  await s.app.close();
});

test('daily:recent empty and with no database: a brand with nothing in the window is left out; books that cannot be opened are skipped', async t => {
  fixClock(); t.after(() => mock.timers.reset());
  const old = await salesServer({ orders: await ordersOf([order('CPC', '2026-10-01', 'x', 'M', 1, 1)]) });
  same(await old.get('daily=recent'), { ok: true, days: 5, at: '2026-12-09 01:30', d: {} });
  await old.app.close();
  for (const orders of [new MemoryOrdersStore(), null]) {
    const s = await salesServer({ orders });
    same(await s.get('daily=recent&brand=CPC'), { ok: true, days: 5, at: '2026-12-09 01:30', d: {} });
    await s.app.close();
  }
});

test('daily:recent + Ridhi\'s Shopify (only when SHOPIFY_STORE and SHOPIFY_TOKEN are both set): the store-local day, widened window, voided out; CPC\'s store never', async t => {
  fixClock(); t.after(() => mock.timers.reset());
  const shopify = (r: ShopReq) => (r.store === SHOP_SP ? { json: { orders: [
    sOrder(1, '2026-12-03T10:00:00-05:00', [[2, '10.005'], [1, '4']]),
    sOrder(2, '2026-12-02T23:00:00-05:00', [[1, '99']]),                    // the store's 2 Dec: outside
    sOrder(3, '2026-12-04T10:00:00-05:00', [[1, '50']], 'voided'),
    sOrder(4, '2026-12-08T09:00:00-05:00', [[1, '7.5']]),
  ] } } : undefined);
  const s = await salesServer({ orders: await ordersOf(RECENT), env: SHOP_ENV, shopify });
  const r = await s.get('daily=recent');
  same(r.d, { SP: SP_DAYS, CPC: { '2026-12-08': [30, 2, 1] }, SHOP: { '2026-12-03': [24.01, 3, 1], '2026-12-08': [7.5, 1, 1] } });
  same(s.outside.map(x => x.method + ' ' + decodeURIComponent(x.url)), ['GET https://' + SHOP_SP + '/admin/api/2024-10/orders.json?status=any&limit=250'
    + '&fields=id,created_at,financial_status,line_items&created_at_min=2026-12-02T00:00:00Z&created_at_max=2026-12-09T23:59:59Z']);
  await s.app.close();
  // only the token, or only the store: Shopify is not asked and nothing is said
  for (const env of [{ SHOPIFY_TOKEN: 't' }, { SHOPIFY_STORE: SHOP_SP }, { CPC_SHOPIFY_STORE: 'c', CPC_SHOPIFY_TOKEN: 't' }] as Record<string, string>[]) {
    const n = await salesServer({ orders: await ordersOf(RECENT), env, shopify });
    same(Object.keys(await n.get('daily=recent')), ['ok', 'days', 'at', 'd']);
    assert.equal(n.outside.length, 0);
    await n.app.close();
  }
});

test('daily:recent with Shopify down or refusing: shopError (160 characters), the Amazon figures still go out', async t => {
  fixClock(); t.after(() => mock.timers.reset());
  const down = await salesServer({ orders: await ordersOf(RECENT), env: SHOP_ENV, shopify: () => { throw new Error('down'); } });
  const r = await down.get('daily=recent');
  // shopError sits INSIDE d, beside SHOP (WeeklyPpc.gs writes it to the same object)
  same([r.ok, Object.keys(r), r.d.SP, r.d.shopError], [true, ['ok', 'days', 'at', 'd'], SP_DAYS,
    ('Address unavailable: https://' + SHOP_SP + '/admin/api/2024-10/orders.json?status=any&limit=250&fields=id,created_at,financial_status,line_items&created_at_min=2026-12-02T00%3A00%3A00Z&created_at_max=2026-12-09T23%3A59%3A59Z').slice(0, 160)]);
  await down.app.close();
  const no = await salesServer({ orders: await ordersOf(RECENT), env: SHOP_ENV, shopify: () => ({ status: 503, text: 'Service Unavailable' }) });
  same((await no.get('daily=recent')).d.shopError, 'Shopify 503: Service Unavailable');
  await no.app.close();
});

/* ================================ ?sales=cat ================================ */

const CATALOG = () => new MemoryCatalogStore([
  { brand: 'SP', sku: 'A', asin: 'B0A', color: ' Blue ', size: 'King', sub_category: 'Quilt', title: 'T' },
  { brand: 'SP', sku: 'B', asin: null, color: null, size: null, sub_category: null },
  { brand: 'CPC', sku: 'M', asin: 'B0M', color: 'Red', size: 'Twin', sub_category: 'Mat' },
]);

test('sales:cat: SKU → { asin, color, size, subcat } from the brand\'s Catalog; both brands; field order as SalesAnalysis.gs', async () => {
  const s = await salesServer({ catalog: CATALOG() });
  same(await s.get('sales=cat&brand=SP'), { ok: true, map: { A: { asin: 'B0A', color: 'Blue', size: 'King', subcat: 'Quilt' }, B: { asin: '', color: '', size: '', subcat: '' } },
    n: 2, tab: 'Catalog', book: 'FabriCrush Inventory · Ridhi' });
  same(await s.get('sales=cat&brand=cpc'), { ok: true, map: { M: { asin: 'B0M', color: 'Red', size: 'Twin', subcat: 'Mat' } }, n: 1, tab: 'CPC Catalog', book: 'FabriCrush Inventory · CPC' });
  same((await s.get('sales=cat')).tab, 'Catalog');                     // no brand = Ridhi
  await s.app.close();
});

test('sales:cat empty (no `book` in the answer, as SalesAnalysis.gs) and with no database (the old "Could not open" text)', async () => {
  const e = await salesServer({ catalog: new MemoryCatalogStore([]) });
  same(await e.get('sales=cat&brand=CPC'), { ok: true, map: {}, n: 0, tab: 'CPC Catalog' });
  await e.app.close();
  const n = await salesServer({ catalog: null });
  same(await n.get('sales=cat&brand=SP'), { ok: false, error: 'Could not open the Ridhi workbook: Error: the catalog table is not set up on this backend (not set: SUPABASE_URL, SUPABASE_SERVICE_KEY)' });
  same((await n.get('sales=cat&brand=CPC')).error.slice(0, 33), 'Could not open the CPC workbook: ');
  await n.app.close();
});

/* ================================ ?sales=chunk ================================ */

const CHUNK = [
  order('SP', '2026-11-05', 'x1', 'A', 1, 10),
  order('SP', '2026-11-06', 'x2', 'A', 2, 5.5),
  order('SP', '2026-11-06', 'x3', 'B', 1, 3, { mcf: true }),
  order('SP', '2026-12-01', 'x4', 'A', 1, 1, { status: 'cancelled' }),
  order('SP', '2026-12-01', 'x5', 'A', 4, 8.25),
  order('SP', '2026-12-02', 'x6', ' ', 1, 1),                              // no SKU: skipped
  order('CPC', '2026-12-03', 'c1', 'M', 1, 2.5, { channel: 'Amazon.ca' }), // another marketplace
  order('CPC', '2026-12-03', 'c2', 'M', 2, 6),
];

test('sales:chunk: units + revenue per SKU per month, a slice at a time (next / done); revenue unrounded; book 1 = CPC', async () => {
  const s = await salesServer({ orders: await ordersOf(CHUNK) });
  same(await s.get('sales=chunk&book=0&start=2&rows=3'), { ok: true, book: 0, lastRow: 7, read: 3, next: 5, done: false, d: { A: { '2026-11': [3, 15.5] } } });
  same(await s.get('sales=chunk&book=0&start=5&rows=3'), { ok: true, book: 0, lastRow: 7, read: 3, next: 0, done: true, d: { A: { '2026-12': [4, 8.25] } } });
  same(await s.get('sales=chunk&book=0'), { ok: true, book: 0, lastRow: 7, read: 6, next: 0, done: true, d: { A: { '2026-11': [3, 15.5], '2026-12': [4, 8.25] } } });
  same(await s.get('sales=chunk&book=1&brand=SP'), { ok: true, book: 1, lastRow: 3, read: 2, next: 0, done: true, d: { M: { '2026-12': [2, 6] } } });
  // rows: at most 20,000; 0 / not a number = 20,000; start below 2 = 2
  same([(await s.get('sales=chunk&book=0&rows=99999')).read, (await s.get('sales=chunk&book=0&rows=x&start=-4')).read], [6, 6]);
  await s.app.close();
});

test('sales:chunk edges: no such book (the old text), past the end, an empty book, no database', async () => {
  const s = await salesServer({ orders: await ordersOf(CHUNK) });
  same(await s.get('sales=chunk&book=2'), { ok: false, error: 'No orders workbook #2.' });
  same(await s.get('sales=chunk&book=-1'), { ok: false, error: 'No orders workbook #-1.' });
  same((await s.get('sales=chunk&book=abc')).book, 0);
  same(await s.get('sales=chunk&book=0&start=8'), { ok: true, book: 0, lastRow: 7, read: 0, next: 0, done: true, d: {} });
  await s.app.close();
  const e = await salesServer({ orders: new MemoryOrdersStore() });
  same(await e.get('sales=chunk&book=1'), { ok: true, book: 1, lastRow: 1, read: 0, next: 0, done: true, d: {} });
  await e.app.close();
  const n = await salesServer({ orders: null });
  same(await n.get('sales=chunk&book=0'), { ok: false, error: 'Could not open orders workbook #0: Error: the orders table is not set up on this backend (not set: SUPABASE_URL, SUPABASE_SERVICE_KEY)' });
  await n.app.close();
});

/* ================================ ?ba=create, ?ba=poll ================================ */

const REPORTS = '/reports/2021-06-30/reports';
const DOC_URL = 'https://reports.example/ba';
const gz = (o: unknown): Answer => ({ bytes: gzipSync(Buffer.from(typeof o === 'string' ? o : JSON.stringify(o))) });
function baAmazon(states: Record<string, { status: string; doc?: string }> = {}, o: { createFails?: boolean } = {}) {
  return (r: Req): Answer | undefined => {
    if (r.method === 'POST' && r.path === REPORTS) {
      return o.createFails ? { status: 403, json: { errors: [{ code: 'Unauthorized', message: 'Access to requested resource is denied.' }] } }
        : { status: 202, json: { reportId: 'BA-' + r.brand } };
    }
    const id = r.path.split('/').pop()!;
    if (r.path.startsWith(REPORTS + '/')) {
      const st = states[id];
      if (!st) return { status: 404, json: { errors: [{ code: 'NotFound', message: 'no report ' + id }] } };
      return { json: { processingStatus: st.status, ...(st.doc ? { reportDocumentId: st.doc } : {}) } };
    }
    if (r.path.startsWith('/reports/2021-06-30/documents/')) return { json: { url: DOC_URL + '/' + id, ...(id.endsWith('-GZ') ? { compressionAlgorithm: 'GZIP' } : {}) } };
    return undefined;
  };
}
const ARROW = ' â†’ ';   // BrandAnalytics.gs's own "→"

test('ba:create: Search Terms or SQP for the last COMPLETE period; ALWAYS Ridhi\'s keys (Code.gs never sets the brand); `back` never passed', async t => {
  fixClock(); t.after(() => mock.timers.reset());
  const s = await salesServer({ amazon: baAmazon() });
  same(await s.get('ba=create&type=terms&period=week&brand=CPC&asin=B0IGNORED'), { ok: true, reportId: 'BA-SP', period: 'WEEK', label: '29 Nov to 5 Dec 2026', window: '2026-11-29' + ARROW + '2026-12-05' });
  same(s.calls[0]!.body, { reportType: 'GET_BRAND_ANALYTICS_SEARCH_TERMS_REPORT', marketplaceIds: [MP], reportOptions: { reportPeriod: 'WEEK' },
    dataStartTime: '2026-11-29T00:00:00.000Z', dataEndTime: '2026-12-05T00:00:00.000Z' });
  same(await s.get('ba=create&type=sqp&period=MONTH&asin=b0x0000001&back=3'), { ok: true, reportId: 'BA-SP', period: 'MONTH', label: 'November 2026', window: '2026-11-01' + ARROW + '2026-11-30' });
  same((s.calls[1]!.body as { reportOptions: unknown }).reportOptions, { reportPeriod: 'MONTH', asin: 'B0X0000001' });
  same(await s.get('ba=create&brand=CPC'), { ok: true, reportId: 'BA-SP', period: 'WEEK', label: '29 Nov to 5 Dec 2026', window: '2026-11-29' + ARROW + '2026-12-05' });
  same((s.calls[2]!.body as { reportType: unknown }).reportType, 'GET_BRAND_ANALYTICS_SEARCH_QUERY_PERFORMANCE_REPORT');   // no type = SQP
  same((await s.get('ba=create&type=sqp&period=quarter')).label, 'Q3 2026');
  assert.deepEqual(s.calls.map(c => c.brand), ['SP', 'SP', 'SP', 'SP']);
  await s.app.close();
  const f = await salesServer({ amazon: baAmazon({}, { createFails: true }) });
  same(await f.get('ba=create&type=terms'), { ok: false, error: 'SP-API 403 on /reports/2021-06-30/reports :: {"errors":[{"code":"Unauthorized","message":"Access to requested resource is denied."}]}' });
  await f.app.close();
});

test('ba:poll: in progress, FATAL with and without Amazon\'s reason, CANCELLED, DONE (gzip SQP / plain Search Terms), unreadable, no id, not found; always Ridhi\'s keys', async () => {
  const sqp = { dataByAsin: [{ asin: 'B0Q', searchQuery: 'quilt', searchQueryVolume: 100, impressionData: { totalQueryImpressionCount: 50, asinImpressionShare: 0.2 },
    clickData: { totalClickCount: 5 }, purchaseData: { totalPurchaseCount: 2, asinPurchaseShare: 0.5 } }] };
  const files = {
    [DOC_URL + '/WHY-GZ']: gz('{"errorDetails":"no data for that window"}'),
    [DOC_URL + '/SQP-GZ']: gz(sqp),
    [DOC_URL + '/TERMS']: { json: { dataByDepartmentAndSearchTerm: [{ searchTerm: 'b', searchFrequencyRank: 2 }, { searchTerm: 'a', searchFrequencyRank: 1, clickedAsin: 'B0A', clickShareRank: 1, clickShare: 0.3, conversionShare: 0.1 }] } },
    [DOC_URL + '/BAD']: { text: 'not json' },
  };
  const s = await salesServer({ amazon: baAmazon({
    P: { status: 'IN_PROGRESS' }, Q: { status: 'IN_QUEUE' }, F: { status: 'FATAL', doc: 'WHY-GZ' }, N: { status: 'FATAL' }, C: { status: 'CANCELLED' },
    S: { status: 'DONE', doc: 'SQP-GZ' }, T: { status: 'DONE', doc: 'TERMS' }, B: { status: 'DONE', doc: 'BAD' },
  }), files });
  same(await s.get('ba=poll&id=P&brand=CPC'), { ok: true, status: 'processing', raw: 'IN_PROGRESS' });
  same(await s.get('ba=poll&id=Q'), { ok: true, status: 'processing', raw: 'IN_QUEUE' });
  same(await s.get('ba=poll&id=F'), { ok: false, status: 'FATAL', reason: '{"errorDetails":"no data for that window"}', error: 'Report ended as FATAL — {"errorDetails":"no data for that window"}' });
  const none = '(Amazon attached no document to the failure, which usually means the report type accepted the request but had NO DATA for that window.)';
  same(await s.get('ba=poll&id=N'), { ok: false, status: 'FATAL', reason: none, error: 'Report ended as FATAL — ' + none });
  same((await s.get('ba=poll&id=C')).error, 'Report ended as CANCELLED — ' + none);
  const done = await s.get('ba=poll&id=S');
  same(Object.keys(done), ['ok', 'status', 'kind', 'rows', 'raw', 'sample', 'total']);
  same([done.kind, done.rows, done.total, done.sample], ['sqp', [{ asin: 'B0Q', query: 'quilt', volume: 100, impressions: 50, impShare: 0.2, clicks: 5, purchases: 2, purShare: 0.5 }], 1, sqp.dataByAsin[0]]);
  const terms = await s.get('ba=poll&id=T&brand=CPC');
  same([terms.kind, terms.rows.map((r: { searchTerm: string }) => r.searchTerm), terms.rows[0]], ['terms', ['a', 'b'],
    // clickShare = the first key matching /click.?share/: Amazon's clickShareRank comes before clickShare, so the RANK (kept)
    { searchTerm: 'a', freqRank: 1, asin: 'B0A', title: '', clickRank: 1, clickShare: 1, convShare: 0.1 }]);
  same(await s.get('ba=poll&id=B'), { ok: false, error: 'could not parse report: not json' });
  same(await s.get('ba=poll'), { ok: false, error: 'no report id' });
  same(await s.get('ba=poll&id=GONE'), { ok: false, error: 'SP-API 404 on /reports/2021-06-30/reports/GONE :: {"errors":[{"code":"NotFound","message":"no report GONE"}]}' });
  assert.ok(s.calls.every(c => c.brand === 'SP'));
  await s.app.close();
});

test('ba:check is RETIRED (nothing calls it): it answers 501 "not ported yet", and nothing is asked of Amazon', async () => {
  const s = await salesServer({ amazon: baAmazon() });
  const r = await s.app.inject({ method: 'GET', url: '/exec?key=k&ba=check' });
  same([r.statusCode, r.json()], [501, { ok: false, error: 'not ported yet' }]);
  assert.equal(s.calls.length, 0);
  await s.app.close();
});

/* ================================ parity ================================ */

test('parity, batch 5: every sales route has 2 examples and is in the batch-5 group; ba:check (retired) is not; live:yoy skips `ads` until batch 11', async () => {
  const { EXAMPLES, BATCHES, IGNORE, PAID, HELD, runnable } = await import('../../tools/parity.ts');
  const { routes: all } = await import('../src/modules/sales/index.ts');
  const routes = all.filter(r => !r.key.startsWith('POST ') && !r.replaces.startsWith('NEW'));   // the ported GETs (batch 9's POSTs: sales-9.test.ts; NEW routes have no Apps Script to compare)
  for (const r of routes) assert.equal(EXAMPLES[r.key]?.length, 2, r.key);
  assert.deepEqual([...BATCHES['batch-5']!].sort(), routes.map(r => r.key).sort());
  assert.equal(routes.length, 9);
  assert.ok(!('ba:check' in EXAMPLES) && !routes.some(r => r.key === 'ba:check'));
  assert.deepEqual(IGNORE['live:yoy'], ['asOf', 'ads', 'at']);
  // nothing here costs money or waits
  for (const r of routes) { assert.ok(!PAID[r.key] && !HELD[r.key], r.key); assert.equal(runnable(r.key, {}).length, 2, r.key); }
  // the Live vs Last Year examples are finished past days (their figures no longer move)
  for (const ex of [...EXAMPLES['live:yoy']!, ...EXAMPLES['live:range']!]) {
    for (const w of ex.filter(x => /^(day|ly|from|to)=/.test(x))) assert.ok(w.split('=')[1]! < '2026-12-08', w);
  }
});
