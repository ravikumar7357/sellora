/* Batch 11 stand-ins (Vishesh's own file, rule 16): the batch 13 stand-in Amazon (test/ads-13-standin.ts) plus a stand-in
 * Shopify — the two stores' Admin API `GET /orders.json`, paged through the Link header as Shopify does. No real Shopify.
 * 11b: stand-in parts for the live job, and its campaign reports' rows; Amazon's Sales API (getOrderMetrics) by Pacific
 * hour or day, for liveYoy_, liveRange_ and liveRecentTick_; the orders table's rows (liveMonthsTick_); MSI's four SP-API
 * reports (liveAmzTick_: Sales & Traffic, Inventory Planning, Search Query Performance, Market Basket). */
import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import { SP_HOSTS, type Brand } from '../src/core/amazon/types.ts';
import { formatDate } from '../src/core/gas/utilities.ts';
import { PACIFIC } from '../src/core/lib/time.ts';
import { seqBase, type MemoryOrdersStore, type OrderRow } from '../src/core/db/orders.ts';
import type { CatalogRow } from '../src/core/db/catalog.ts';
import type { Services } from '../src/core/services.ts';
import { Amazon13, asin, sku, timers13, type AdsAsk, type Clock, type J } from './ads-13-standin.ts';
import { LIVE_HOLDS, LIVE_ORDER, LIVE_PARTS, type LivePart } from '../src/modules/sales/timers/job.ts';
import type { LiveCtx, LivePartFn } from '../src/modules/sales/timers/deps.ts';

/** The two stores' settings (names only matter here; the values are stand-ins). */
export const SHOP_ENV = { SHOPIFY_STORE: 'ridhi', SHOPIFY_TOKEN: 'shp-ridhi', CPC_SHOPIFY_STORE: 'cpc', CPC_SHOPIFY_TOKEN: 'shp-cpc' };
const TOKEN: Record<string, string> = { ridhi: 'shp-ridhi', cpc: 'shp-cpc' };

export interface ShopOrder { id: number; created_at: string; financial_status?: string; line_items: { quantity: number; price: string }[] }
export interface ShopCall { store: string; method: string; path: string; q: Record<string, string> }

let nextId = 1;
/** An order on a store-local day (Pacific: -08:00), `qty` units at `price` each. */
export function shopOrder(day: string, qty: number, price: number, o: { hh?: string; status?: string; offset?: string } = {}): ShopOrder {
  return { id: nextId++, created_at: day + 'T' + (o.hh ?? '10') + ':00:00' + (o.offset ?? '-08:00'), financial_status: o.status ?? 'paid',
    line_items: [{ quantity: qty, price: price.toFixed(2) }] };
}

/** Shopify's Admin API, for the two stores (ridhi = SHOPIFY_*, cpc = CPC_SHOPIFY_*). */
export class Shop11 {
  readonly calls: ShopCall[] = [];
  orders: Record<string, ShopOrder[]> = { ridhi: [], cpc: [] };
  pageSize = 2;
  /** Answer this status instead (n = this store's call number, from 0). */
  fails: (store: string, n: number, c: ShopCall) => number | undefined = () => undefined;
  /** Called before each answer (a test moves the clock here). */
  onCall: (c: ShopCall, n: number) => void = () => undefined;
  private readonly n: Record<string, number> = {};

  answer(url: string, init: RequestInit = {}): Response {
    const u = new URL(url);
    const store = u.hostname.replace(/\.myshopify\.com$/, '');
    const method = String(init.method ?? 'GET').toUpperCase();
    const q = Object.fromEntries(u.searchParams.entries());
    const c: ShopCall = { store, method, path: u.pathname, q };
    this.calls.push(c);
    assert.equal(method, 'GET', 'Shopify is only ever read');
    assert.equal(u.pathname, '/admin/api/2024-10/orders.json');
    assert.equal(((init.headers ?? {}) as Record<string, string>)['X-Shopify-Access-Token'], TOKEN[store], 'the store\'s own token, in a header');
    const n = this.n[store] = (this.n[store] ?? -1) + 1;
    this.onCall(c, n);
    const fail = this.fails(store, n, c);
    if (fail) return new Response(JSON.stringify({ errors: 'stand-in ' + fail }), { status: fail });
    // the first page carries the window; the next pages only page_info (Shopify refuses filters beside it)
    const w: J = q.page_info ? JSON.parse(Buffer.from(q.page_info, 'base64url').toString()) : { min: q.created_at_min, max: q.created_at_max, at: 0 };
    if (q.page_info) assert.equal(q.created_at_min, undefined);
    const all = (this.orders[store] ?? []).filter(o => (!w.min || Date.parse(o.created_at) >= Date.parse(w.min))
      && (!w.max || Date.parse(o.created_at) <= Date.parse(w.max)));
    const page = all.slice(w.at, w.at + this.pageSize);
    const fields = String(q.fields || '').split(',');
    const orders = page.map(o => Object.fromEntries(Object.entries(o).filter(([k]) => !q.fields || fields.includes(k))));
    const headers: Record<string, string> = { 'Content-Type': 'application/json', Date: 'Tue, 08 Dec 2026 00:00:00 GMT' };
    if (w.at + this.pageSize < all.length) {
      const next = Buffer.from(JSON.stringify({ ...w, at: w.at + this.pageSize })).toString('base64url');
      headers.Link = '<https://' + store + '.myshopify.com/admin/api/2024-10/orders.json?limit=250&page_info=' + next + '>; rel="next"';
    }
    return new Response(JSON.stringify({ orders }), { status: 200, headers });
  }
}

/** One getOrderMetrics call: the brand, the interval asked (as sent) and the granularity. */
export interface MetricAsk { brand: string; start: string; end: string; gran: string }

/** The stand-in Sales API's figures for one bucket: a Pacific day (hh null) or one hour of it. Exact in binary, so every sum
 *  and rounding is exact: CPC twice SP; last year 1000 orders more; sales always end in .125 (rounded to cents: .13). */
export function metricOf(brand: string, day: string, hh: number | null): { orders: number; units: number; items: number; sales: number } {
  const n = brand === 'SP' ? 1 : 2, dd = Number(day.slice(8, 10));
  const orders = n * (hh === null ? 100 + dd : dd + hh) + (day < '2026' ? 1000 : 0);
  return { orders, units: 2 * orders, items: orders + 1, sales: orders * 10 + 0.125 };
}

/** A bucket's start as Amazon writes it: "2026-12-07T05:00-08:00" (Pacific, no seconds). */
const bucketAt = (ms: number) => formatDate(new Date(ms), PACIFIC, 'yyyy-MM-dd') + 'T' + formatDate(new Date(ms), PACIFIC, 'HH') + ':00'
  + formatDate(new Date(ms), PACIFIC, 'XXX');

/** An MSI report asked (liveAmzTick_): its type, the brand that asked, and the window / period as sent. */
export interface MsiAsk { id: string; brand: string; type: string; start: string; end: string; period: string }
export const MSI_TYPES = ['GET_SALES_AND_TRAFFIC_REPORT', 'GET_FBA_INVENTORY_PLANNING_DATA', 'GET_BRAND_ANALYTICS_SEARCH_QUERY_PERFORMANCE_REPORT',
  'GET_BRAND_ANALYTICS_MARKET_BASKET_REPORT'];
const MSI_FILES = 'https://files.standin/msi/';

/** Sales & Traffic: every day asked (newest first: the reader sorts them), and three child-ASIN rows — ASIN 2 sells most;
 *  ASIN 1 twice (once in lower case: one ASIN). CPC's days twice SP's. */
function msiTraffic(a: MsiAsk): J {
  const n = a.brand === 'SP' ? 1 : 2, days: J[] = [];
  for (let t = Date.parse(a.start.slice(0, 10) + 'T00:00:00Z'); t <= Date.parse(a.end.slice(0, 10) + 'T00:00:00Z'); t += 864e5) {
    days.unshift({ date: new Date(t).toISOString().slice(0, 10),
      salesByDate: { orderedProductSales: { amount: 100.125 * n, currencyCode: 'USD' }, unitsOrdered: 10 * n, totalOrderItems: 9 * n,
        orderedProductSalesB2B: { amount: 5.5, currencyCode: 'USD' }, unitsOrderedB2B: 1 },
      trafficByDate: { sessions: 100 * n, pageViews: 150 * n, buyBoxPercentage: 95.5, unitSessionPercentage: 10.125 } });
  }
  const row = (child: string, s: number, pv: number, bb: number, u: number, sales: number, b2b: number) => ({ parentAsin: 'B0PARENT01', childAsin: child,
    salesByAsin: { unitsOrdered: u, orderedProductSales: { amount: sales, currencyCode: 'USD' }, orderedProductSalesB2B: { amount: b2b, currencyCode: 'USD' } },
    trafficByAsin: { sessions: s, pageViews: pv, buyBoxPercentage: bb } });
  return { reportSpecification: { reportType: a.type }, salesAndTrafficByDate: days, salesAndTrafficByAsin: [
    row(asin(a.brand, 1), 40, 50, 90, 4, 40.25, 0), row(asin(a.brand, 2), 60, 100, 80, 9, 90.125 * n, 10), row(asin(a.brand, 1).toLowerCase(), 10, 50, 100, 1, 10, 0),
  ] };
}
/** FBA Inventory Planning (tab-separated): five age buckets; SKU 1 the most units, SKU 3 the most in the two oldest. */
function msiAge(a: MsiAsk): string {
  const head = ['sku', 'asin', 'fnsku', 'product-name', 'afn-fulfillable-quantity', 'inv-age-0-to-90-days', 'inv-age-91-to-180-days',
    'inv-age-181-to-270-days', 'inv-age-271-to-365-days', 'inv-age-365-plus-days', 'estimated-storage-cost-next-month'];
  return [head, [sku(a.brand, 1), asin(a.brand, 1), 'X001', 'Sheet set', 20, 10, 5, 3, 2, 1, 1.125], [sku(a.brand, 2), asin(a.brand, 2), 'X002', 'Pillowcase', 5, 5, 0, 0, 0, 0, 0.5],
    [sku(a.brand, 3), asin(a.brand, 3), 'X003', 'Duvet', 0, 0, 0, 0, 7, 0, 2.25]].map(r => r.join('\t')).join('\n');
}
/** Search Query Performance: "bed sheets" for two ASINs (one in capitals), two queries with no order. */
function msiSqp(a: MsiAsk): J {
  const r = (as: string, q: string, vol: number, i: number, c: number, cart: number, o: number) => ({ startDate: a.start.slice(0, 10), endDate: a.end.slice(0, 10), asin: as,
    searchQueryData: { searchQuery: q, searchQueryScore: 1, searchQueryVolume: vol },
    impressionData: { totalQueryImpressionCount: vol * 10, asinImpressionCount: i, asinImpressionShare: 0.1 },
    clickData: { totalClickCount: vol, asinClickCount: c, asinClickShare: 0.1 },
    cartAddData: { totalCartAddCount: 50, asinCartAddCount: cart },
    purchaseData: { totalPurchaseCount: vol / 10, asinPurchaseCount: o, asinPurchaseShare: 0.1 } });
  return { reportSpecification: { reportType: a.type }, dataByAsin: [r(asin(a.brand, 1), 'Bed Sheets', 1000, 50, 5, 2, 1), r(asin(a.brand, 2), 'bed sheets', 1000, 30, 3, 1, 2),
    r(asin(a.brand, 1), 'pillow', 500, 20, 2, 0, 0), r(asin(a.brand, 2), 'duvet', 800, 10, 1, 0, 0)] };
}
/** Market Basket: ASIN 1 and 2 bought together (each way), and another seller's product with both. */
function msiBasket(a: MsiAsk): J {
  const r = (as: string, w: string, title: string, pct: number) => ({ startDate: a.start.slice(0, 10), endDate: a.end.slice(0, 10), asin: as,
    purchasedWithAsin: w, purchasedWithRank: 1, purchasedWithProductTitle: title, combinationPercentage: pct });
  return { reportSpecification: { reportType: a.type }, dataByAsin: [r(asin(a.brand, 1), asin(a.brand, 2), 'Our pillowcase', 12.5),
    r(asin(a.brand, 2), asin(a.brand, 1), 'Our sheet set', 10), r(asin(a.brand, 1), 'B0OTHER001', 'Their duvet ' + 'x'.repeat(90), 3.25), r(asin(a.brand, 2), 'B0OTHER001', '', 4.5)] };
}
/** A report's file (before gzip), by its type. */
export function msiFile(a: MsiAsk): string {
  if (a.type === MSI_TYPES[0]) return JSON.stringify(msiTraffic(a));
  if (a.type === MSI_TYPES[1]) return msiAge(a);
  if (a.type === MSI_TYPES[2]) return JSON.stringify(msiSqp(a));
  return JSON.stringify(msiBasket(a));
}
/** The catalog rows MSI's readers look up: SKU n ↔ ASIN n (1–3) for both brands, one parent. */
export const MSI_CATALOG: CatalogRow[] = (['SP', 'CPC'] as const).flatMap(b => [1, 2, 3].map(n => ({ brand: b, sku: sku(b, n), asin: asin(b, n), parent_asin: 'B0PARENT01' })));

/** The batch 13 Amazon with Shopify and the Sales API beside it, and (when a test turns them on) MSI's reports. */
export class Amazon11 extends Amazon13 {
  readonly shop = new Shop11();
  readonly metricsAsked: MetricAsk[] = [];
  /** A getOrderMetrics call answered with this instead (n = the call's number, from 0): a status and its JSON. */
  metricsAnswer: (m: MetricAsk, n: number) => { status: number; json: J } | undefined = () => undefined;
  /** MSI's report requests are answered here once this is on (before, the batch 13 Amazon answers Sales & Traffic). */
  msiOn = false;
  readonly msiAsked: MsiAsk[] = [];
  /** A report's status at its n-th check: DONE unless this says otherwise (a number: that HTTP error instead). */
  msiStatus: (a: MsiAsk, n: number) => string | number = () => 'DONE';
  /** A report request answered with this instead (status + JSON). */
  msiCreate: (a: Omit<MsiAsk, 'id'>) => { status: number; json: J } | undefined = () => undefined;
  /** A report's file, before gzip. */
  msiFile: (a: MsiAsk) => string = msiFile;
  /** Called before each MSI call is answered (a test moves the clock here). */
  msiOnCall: (path: string) => void = () => undefined;
  private readonly msiChecks = new Map<string, number>();
  constructor() {
    super();
    const fetch13 = this.fetch;
    this.fetch = async (url: string, init: RequestInit = {}): Promise<Response> => {
      if (/^https:\/\/[a-z0-9-]+\.myshopify\.com\//.test(url)) return this.shop.answer(url, init);
      if (url.startsWith(SP_HOSTS.na + '/sales/v1/orderMetrics?')) return this.metrics(url, init);
      if (url.startsWith(SP_HOSTS.na + '/reports/2021-06-30/')) { const a = this.msi(url, init); if (a) return a; }
      if (url.startsWith(MSI_FILES)) return this.msiDownload(url);
      return fetch13(url, init);
    };
  }

  /** createReport for MSI's four types; getReport / getReportDocument for the reports asked here (ids M1, M2 …). */
  private msi(url: string, init: RequestInit): Response | undefined {
    const path = url.slice(SP_HOSTS.na.length), method = String(init.method ?? 'GET').toUpperCase();
    const brand = String(((init.headers ?? {}) as Record<string, string>)['x-amz-access-token'] ?? '').replace('tok-', '');
    const json = (j: J, status = 200) => new Response(JSON.stringify(j), { status });
    if (method === 'POST' && path === '/reports/2021-06-30/reports') {
      const body: J = JSON.parse(typeof init.body === 'string' ? init.body : '{}');
      if (!this.msiOn || !MSI_TYPES.includes(body.reportType)) return undefined;
      this.calls.push({ api: 'sp', method, path, brand, body });
      this.msiOnCall(path);
      const a = { brand, type: String(body.reportType), start: String(body.dataStartTime ?? ''), end: String(body.dataEndTime ?? ''),
        period: String(body.reportOptions?.reportPeriod ?? '') };
      const refused = this.msiCreate(a);
      if (refused) return json(refused.json, refused.status);
      const id = 'M' + (this.msiAsked.length + 1);
      this.msiAsked.push({ id, ...a });
      return json({ reportId: id }, 202);
    }
    let m = /^\/reports\/2021-06-30\/reports\/(M\d+)$/.exec(path);
    if (method === 'GET' && m) {
      this.calls.push({ api: 'sp', method, path, brand });
      this.msiOnCall(path);
      const a = this.msiAsked.find(x => x.id === m![1])!;
      assert.equal(brand, a.brand, 'a report is read with the brand that asked for it');
      const n = this.msiChecks.get(a.id) ?? 0;
      this.msiChecks.set(a.id, n + 1);
      const st = this.msiStatus(a, n);
      if (typeof st === 'number') return json({ errors: [{ code: 'InternalFailure', message: 'stand-in ' + st }] }, st);
      return json({ reportId: a.id, reportType: a.type, processingStatus: st, ...(st === 'DONE' ? { reportDocumentId: 'D' + a.id } : {}) });
    }
    m = /^\/reports\/2021-06-30\/documents\/D(M\d+)$/.exec(path);
    if (method === 'GET' && m) {
      this.calls.push({ api: 'sp', method, path, brand });
      this.msiOnCall(path);
      return json({ reportDocumentId: 'D' + m[1], url: MSI_FILES + m[1], compressionAlgorithm: 'GZIP' });
    }
    return undefined;
  }

  private msiDownload(url: string): Response {
    const id = url.slice(MSI_FILES.length), a = this.msiAsked.find(x => x.id === id)!;
    this.calls.push({ api: 'file', method: 'GET', path: 'msi/' + id, brand: '' });
    return new Response(gzipSync(this.msiFile(a)) as BodyInit, { status: 200 });
  }

  /** GET /sales/v1/orderMetrics: one row per Pacific hour or day from the start up to (not including) the end; a bucket the
   *  end cuts through is still a row (today so far). The dates the tests use are all in Pacific standard time (-08:00). */
  private metrics(url: string, init: RequestInit): Response {
    const h = (init.headers ?? {}) as Record<string, string>, method = String(init.method ?? 'GET').toUpperCase();
    const path = url.slice(SP_HOSTS.na.length), brand = String(h['x-amz-access-token'] ?? '').replace('tok-', '');
    this.calls.push({ api: 'sp', method, path, brand });
    assert.equal(method, 'GET', 'the Sales API is only read');
    const q = new URL(url).searchParams;
    assert.equal(q.get('granularityTimeZone'), 'US/Pacific');
    assert.ok(q.get('marketplaceIds'), 'the brand\'s marketplace');
    const [start, end] = String(q.get('interval')).split('--') as [string, string];
    const m: MetricAsk = { brand, start, end, gran: String(q.get('granularity')) };
    const n = this.metricsAsked.push(m) - 1;
    const a = this.metricsAnswer(m, n);
    if (a) return new Response(JSON.stringify(a.json), { status: a.status });
    assert.ok(m.gran === 'Hour' || m.gran === 'Day', 'granularity Hour or Day');
    const step = m.gran === 'Day' ? 864e5 : 36e5, payload: J[] = [];
    for (let t = Date.parse(start); t < Date.parse(end); t += step) {
      const f = metricOf(brand, formatDate(new Date(t), PACIFIC, 'yyyy-MM-dd'), m.gran === 'Day' ? null : Number(formatDate(new Date(t), PACIFIC, 'H')));
      payload.push({ interval: bucketAt(t) + '--' + bucketAt(t + step), unitCount: f.units, orderItemCount: f.items, orderCount: f.orders,
        averageUnitPrice: { amount: 10, currencyCode: 'USD' }, totalSales: { amount: f.sales, currencyCode: 'USD' } });
    }
    return new Response(JSON.stringify({ payload }), { status: 200 });
  }
}

/** timers13 with both Shopify stores set up (a test can blank one with env). */
export function timers11(amazon: Amazon11, o: { env?: Record<string, string>; clock?: Clock; orders?: MemoryOrdersStore | null;
  catalog?: CatalogRow[]; overrides?: Partial<Services> } = {}) {
  return timers13(amazon, { ...o, env: { ...SHOP_ENV, ...(o.env ?? {}) } });
}

/* ---- batch 11b: the live job ---- */

/** One order line for the orders table (sellora.orders, as the ERP copy writes it). Defaults: 1 unit, $10, shipped on
 *  amazon.com, not MCF. `noDay`: the row has no Date (Apps Script skips it). */
export interface LineIn { day: string; id: string; sku: string; asin?: string; units?: number; revenue?: number; status?: string; channel?: string;
  mcf?: boolean | null; noDay?: boolean }
/** A brand's order lines, in the order given within each month (seq numbered per month, as the copy numbers them). */
export function orderRows(brand: Brand, lines: LineIn[]): OrderRow[] {
  const pos: Record<string, number> = {};
  return lines.map(l => {
    const ym = l.day.slice(0, 7), p = pos[ym] = (pos[ym] ?? -1) + 1;
    return { brand, seq: seqBase(ym) + p, order_id: l.id, purchased_at: l.day + 'T18:00:00.000Z', day_pt: l.noDay ? null : l.day, sku: l.sku,
      asin: l.asin ?? null, units: l.units ?? 1, revenue: l.revenue ?? 10, status: l.status ?? 'Shipped', channel: l.channel ?? 'Amazon.com',
      mcf: l.mcf === undefined ? false : l.mcf };
  });
}

/** Stand-in parts for a test (or null: "not built"), and the hold LIVE_PAGE_READS_SELLORA; both put back as they were after. */
export async function withParts<T>(parts: Partial<Record<LivePart, LivePartFn | null>>, fn: () => Promise<T>, pageReadsSellora = false): Promise<T> {
  const before = { ...LIVE_PARTS }, hold = LIVE_HOLDS.LIVE_PAGE_READS_SELLORA;
  Object.assign(LIVE_PARTS, parts);
  LIVE_HOLDS.LIVE_PAGE_READS_SELLORA = pageReadsSellora;
  try { return await fn(); } finally { Object.assign(LIVE_PARTS, before); LIVE_HOLDS.LIVE_PAGE_READS_SELLORA = hold; }
}

/** Every part a stand-in that says when it ran; `o` overrides some (a throw, an answer). */
export function standIns(calls: string[], o: Partial<Record<LivePart, (x: LiveCtx, b?: string) => unknown>> = {}): Record<LivePart, LivePartFn> {
  return Object.fromEntries(LIVE_ORDER.map(p => [p, async (x: LiveCtx, b?: string) => {
    calls.push(p + (b ? ' ' + b : ''));
    return o[p] ? o[p]!(x, b) : undefined;
  }])) as Record<LivePart, LivePartFn>;
}

/** No part at all (as before 11b-2). */
export const NO_PARTS = Object.fromEntries(LIVE_ORDER.map(p => [p, null])) as Record<LivePart, null>;

/** The live job's campaign reports (spCampaigns / sbCampaigns / sdCampaigns, DAILY): two campaigns on the last day, one row on
 *  the first, one with no date (left out). Products, Brands and Display apart (×1, ×2, ×3); CPC's impressions twice SP's.
 *  Every figure exact in binary, so the sums and roundings are exact: Products' last day 150 · 15 · 3.625 · 3 · 30.125. */
export function liveRows(a: AdsAsk): J[] {
  const sp = a.type === 'spCampaigns', o = sp ? 'purchases7d' : 'purchases', s = sp ? 'sales7d' : 'sales';
  const f = sp ? 1 : a.type === 'sbCampaigns' ? 2 : 3, n = a.brand === 'SP' ? 1 : 2;
  return [
    { date: a.end, campaignId: 'C1', impressions: 100 * f * n, clicks: 10 * f, cost: 1.125 * f, [o]: 1, [s]: 20.125 * f, purchases30d: 99, sales30d: 999 },
    { date: a.end, campaignId: 'C2', impressions: 50, clicks: 5, cost: 2.5, [o]: 2, [s]: 10 },
    { date: a.start + 'T00:00:00', campaignId: 'C1', impressions: 1, clicks: 0, cost: 0, [o]: 0, [s]: 0 },
    { date: '', campaignId: 'C9', impressions: 999, clicks: 9, cost: 9, [o]: 9, [s]: 9 },
  ];
}
