/* The stand-in Amazon for Sellora's own catalog + stock (core/erp/catalog-amazon.ts, core/erp/stock-amazon.ts;
 * CATALOG_SOURCE=amazon / STOCK_SOURCE=amazon). Not a test file itself; its own file (CLAUDE.md rule 16).
 *
 *   StockAmazon      per brand: the listings and FNSKU reports' lines, the catalogue items, the FBA summaries (pages of
 *                    `pageSize`), AWD stock, FBA inbound v0 shipments with their items, AWD inbound shipments. Reports:
 *                    createReport keeps the type; getReport answers IN_PROGRESS `wait` times, then the planned state;
 *                    the document link carries a fake signature that must never reach a log. `fail(…)` makes a path
 *                    answer an error status. Every call is recorded (method + path).
 *   stockRig(amz)    the real SpApi (AMAZON_WRITES = 0: every call must pass the write guard as a read), a fake fetch, a clock
 *                    that moves only when the code sleeps, memory orders / catalog / stock / properties, both runners and
 *                    the login check from the real settings. Brands are told apart by their login. */
import { gzipSync } from 'node:zlib';
import { SpApi } from '../src/core/amazon/client.ts';
import { LWA_URL, SP_HOSTS, type Brand } from '../src/core/amazon/types.ts';
import { loadConfig, missingFor } from '../src/core/config/env.ts';
import { MemoryOrdersStore, type OrderLine } from '../src/core/db/orders.ts';
import { MemoryCatalogStore, type CatalogLine } from '../src/core/db/catalog.ts';
import { MemoryErpStockStore } from '../src/core/db/erp-stock.ts';
import { MemoryPropertyStore } from '../src/core/gas/properties.ts';
import { catalogFromAmazon } from '../src/core/erp/catalog-amazon.ts';
import { stockFromAmazon, stockSettings, type StockAmazonDeps } from '../src/core/erp/stock-amazon.ts';

export const SIGNATURE = 'X-Amz-Signature=stock-standin-secret';
export const MP = 'ATVPDKIKX0DER';
export const LISTINGS = 'GET_MERCHANT_LISTINGS_ALL_DATA';
export const FNSKU = 'GET_FBA_MYI_UNSUPPRESSED_INVENTORY_DATA';

export interface Listing { sku: string; asin: string; name?: string; open?: string }
export interface Fba { sku: string; asin?: string; total?: number; ful?: number; unf?: number; rsv?: number; pco?: number; iw?: number; is?: number; ir?: number; rsh?: number }
export interface Shipment { id: string; name: string; status: string; items: { sku: string; qty: number }[] }
export interface AwdShipment { id: string; status: string; createdAt?: string; skus?: { sku: string; qty: number }[]; boxes?: { count: number; products: { sku: string; quantity: number }[] }[] }
type Plan = { wait?: number; status?: 'DONE' | 'FATAL' | 'CANCELLED'; reason?: string };

export interface BrandData {
  listings: Listing[];
  fnskus: { sku: string; fnsku: string }[];
  items: Record<string, unknown>;
  fba: Fba[];
  awd: { sku: string; onhand: number; inbound: number }[];
  ships: Shipment[];
  awdShips: AwdShipment[];
}
const empty = (): BrandData => ({ listings: [], fnskus: [], items: {}, fba: [], awd: [], ships: [], awdShips: [] });

export class StockAmazon {
  data: Record<string, BrandData> = { SP: empty(), CPC: empty() };
  readonly calls: string[] = [];
  readonly reportsAsked: { brand: string; type: string }[] = [];
  pageSize = 2;
  gzip = false;
  /** How each report goes: IN_PROGRESS `wait` polls, then `status` (DONE by default). */
  plan: (type: string, brand: string) => Plan = () => ({});
  /** Answer `status` (and that text) instead, `times` times, for calls whose path starts with `prefix`. */
  private fails: { prefix: string; status: number; times: number; text: string }[] = [];
  private readonly reports = new Map<string, { type: string; brand: string; polls: number; plan: Plan }>();

  fail(prefix: string, status: number, times = Infinity, text = 'stand-in error') { this.fails.push({ prefix, status, times, text }); }

  private reportText(type: string, brand: string): string {
    const d = this.data[brand]!;
    if (type === LISTINGS) {
      const h = ['item-name', 'item-description', 'listing-id', 'seller-sku', 'price', 'quantity', 'open-date', 'image-url', 'asin1', 'fulfillment-channel', 'status'];
      return [h.join('\t'), ...d.listings.map(l => h.map(k => ({ 'item-name': l.name ?? '', 'seller-sku': l.sku, 'open-date': l.open ?? '', asin1: l.asin, status: 'Active' } as Record<string, string>)[k] ?? '').join('\t'))].join('\n') + '\n';
    }
    if (type === FNSKU) {
      const h = ['sku', 'fnsku', 'asin', 'product-name', 'afn-fulfillable-quantity'];
      return [h.join('\t'), ...d.fnskus.map(f => [f.sku, f.fnsku, '', '', '0'].join('\t'))].join('\r\n');
    }
    throw new Error('the stand-in has no report ' + type);
  }

  answer(method: string, path: string, brand: string, body: Record<string, unknown> | undefined): { status?: number; json: unknown } | undefined {
    this.calls.push(method + ' ' + path);
    const f = this.fails.find(x => path.startsWith(x.prefix) && x.times > 0);
    if (f) { f.times--; return { status: f.status, json: { errors: [{ code: 'X', message: f.text }] } }; }
    const d = this.data[brand]!;
    const q = new URLSearchParams(path.split('?')[1] ?? '');
    if (method === 'POST' && path === '/reports/2021-06-30/reports') {
      const type = String(body?.reportType);
      this.reportsAsked.push({ brand, type });
      const id = 'R' + this.reportsAsked.length;
      this.reports.set(id, { type, brand, polls: 0, plan: this.plan(type, brand) });
      return { status: 202, json: { reportId: id } };
    }
    let m = /^\/reports\/2021-06-30\/reports\/(R\d+)$/.exec(path);
    if (method === 'GET' && m) {
      const p = this.reports.get(m[1]!)!;
      const st = p.polls++ < (p.plan.wait ?? 0) ? 'IN_PROGRESS' : p.plan.status ?? 'DONE';
      return { json: { reportId: m[1], processingStatus: st, ...(st === 'DONE' || (st !== 'IN_PROGRESS' && p.plan.reason) ? { reportDocumentId: 'D' + m[1] } : {}) } };
    }
    m = /^\/reports\/2021-06-30\/documents\/D(R\d+)$/.exec(path);
    if (method === 'GET' && m) return { json: { url: `https://files.standin/D${m[1]}?${SIGNATURE}`, ...(this.gzip ? { compressionAlgorithm: 'GZIP' } : {}) } };
    if (method === 'GET' && path.startsWith('/catalog/2022-04-01/items?')) {
      const ids = (q.get('identifiers') ?? '').split(',');
      return { json: { numberOfResults: ids.length, items: ids.filter(a => d.items[a]).map(a => d.items[a]) } };
    }
    if (method === 'GET' && path.startsWith('/fba/inventory/v1/summaries?')) {
      const start = Number(q.get('nextToken')?.replace('page-', '') ?? 0);
      const page = d.fba.slice(start, start + this.pageSize);
      const next = start + this.pageSize < d.fba.length ? 'page-' + (start + this.pageSize) : undefined;
      return { json: {
        payload: { granularity: { granularityType: 'Marketplace', granularityId: MP }, inventorySummaries: page.map(f => ({
          asin: f.asin ?? '', fnSku: 'X0' + f.sku, sellerSku: f.sku, condition: 'NewItem', totalQuantity: f.total ?? 0,
          inventoryDetails: { fulfillableQuantity: f.ful ?? 0, inboundWorkingQuantity: f.iw ?? 0, inboundShippedQuantity: f.is ?? 0,
            inboundReceivingQuantity: f.ir ?? 0, reservedQuantity: { totalReservedQuantity: f.rsv ?? 0, pendingCustomerOrderQuantity: f.pco ?? 0 },
            researchingQuantity: { totalResearchingQuantity: f.rsh ?? 0 }, unfulfillableQuantity: { totalUnfulfillableQuantity: f.unf ?? 0 } },
        })) },
        ...(next ? { pagination: { nextToken: next } } : {}),
      } };
    }
    if (method === 'GET' && path.startsWith('/awd/2024-05-09/inventory?')) {
      return { json: { inventory: d.awd.map(a => ({ sku: a.sku, totalOnhandQuantity: a.onhand, totalInboundQuantity: a.inbound })) } };
    }
    if (method === 'GET' && path.startsWith('/awd/2024-05-09/inboundShipments?')) {
      return { json: { shipments: d.awdShips.map(s => ({ shipmentId: s.id, shipmentStatus: s.status, createdAt: s.createdAt })) } };
    }
    m = /^\/awd\/2024-05-09\/inboundShipments\/([^?]+)\?skuQuantities=SHOW$/.exec(path);
    if (method === 'GET' && m) {
      const s = d.awdShips.find(x => x.id === decodeURIComponent(m![1]!));
      if (!s) return { status: 404, json: {} };
      return { json: { shipmentId: s.id, createdAt: s.createdAt,
        shipmentSkuQuantities: (s.skus ?? []).map(k => ({ sku: k.sku, expectedQuantity: { quantity: k.qty, unitOfMeasurement: 'PRODUCT_UNITS' } })),
        shipmentContainerQuantities: (s.boxes ?? []).map(b => ({ count: b.count, distributionPackage: { contents: { products: b.products } } })) } };
    }
    if (method === 'GET' && path.startsWith('/fba/inbound/v0/shipments?')) {
      return { json: { payload: { ShipmentData: d.ships.map(s => ({ ShipmentId: s.id, ShipmentName: s.name, ShipmentStatus: s.status })) } } };
    }
    m = /^\/fba\/inbound\/v0\/shipments\/([^/?]+)\/items\?/.exec(path);
    if (method === 'GET' && m) {
      const s = d.ships.find(x => x.id === decodeURIComponent(m![1]!));
      return { json: { payload: { ItemData: (s?.items ?? []).map(i => ({ SellerSKU: i.sku, QuantityShipped: i.qty, QuantityReceived: 0 })) } } };
    }
    return undefined;
  }

  file(url: string): Buffer | undefined {
    const m = /^https:\/\/files\.standin\/D(R\d+)\?/.exec(url);
    const p = m && this.reports.get(m[1]!);
    if (!p) return undefined;
    const raw = Buffer.from(p.plan.status && p.plan.status !== 'DONE' ? String(p.plan.reason ?? '') : this.reportText(p.type, p.brand), 'utf8');
    return this.gzip ? gzipSync(raw) : raw;
  }

  /** Only the calls to Amazon's API that are not reports. */
  get apiCalls() { return this.calls.filter(c => !c.includes('/reports/')); }
}

/** A stand-in Amazon fetch (LWA + SP-API + report files) over `amz`. */
export function standinFetch(amz: StockAmazon) {
  return async (url: string, init: RequestInit) => {
    const body = typeof init.body === 'string' ? init.body : '';
    if (url === LWA_URL) return new Response(JSON.stringify({ access_token: 'tok-' + (/client_id=id-CPC/.test(body) ? 'CPC' : 'SP') }), { status: 200 });
    if (url.startsWith(SP_HOSTS.na)) {
      const brand = ((init.headers as Record<string, string>)['x-amz-access-token'] ?? '').replace('tok-', '');
      const a = amz.answer(String(init.method).toUpperCase(), url.slice(SP_HOSTS.na.length), brand, body ? JSON.parse(body) : undefined);
      if (!a) throw new Error('the stand-in Amazon does not know ' + init.method + ' ' + url);
      return new Response(JSON.stringify(a.json), { status: a.status ?? 200 });
    }
    const f = amz.file(url);
    if (!f) throw new Error('no network in tests: ' + url.split('?')[0]);
    return new Response(f as unknown as BodyInit, { status: 200 });
  };
}

export const LOGINS = { SP_CLIENT_ID: 'id-SP', SP_CLIENT_SECRET: 's', SP_REFRESH_TOKEN: 'r', CPC_CLIENT_ID: 'id-CPC', CPC_CLIENT_SECRET: 's', CPC_REFRESH_TOKEN: 'r' };

/** An order line for sellora.orders (OrdersTable.replaceMonth). */
export const line = (day: string, sku: string, units: number, revenue: number, o: Partial<OrderLine> = {}): OrderLine => ({
  order_id: 'O-' + day + '-' + sku + '-' + units, purchased_at: day + 'T18:00:00.000Z', day_pt: day, sku, asin: null, units, revenue,
  status: 'Shipped', channel: 'Amazon.com', mcf: false, ...o,
});

/** A catalog line (CatalogTable.replaceAll), '' → null as the table holds it. */
export const cat = (sku: string, o: Partial<CatalogLine> = {}): CatalogLine => ({
  sku, asin: null, fnsku: null, parent_asin: null, title: null, brand_name: null, image_url: null, color: null, size: null, sub_category: null,
  updated_at: null, listing_type: null, parent_title: null, ...o,
});

export function stockRig(amz: StockAmazon, startIso = '2026-12-12T10:00:00Z', env: Record<string, string> = {}) {
  const clock = { t: Date.parse(startIso) };
  const doFetch = standinFetch(amz);
  const config = loadConfig({ LOG_LEVEL: 'silent', DATA_PROVIDER: 'memory', ...LOGINS, ...env });
  const sleep = async (ms: number) => { clock.t += ms; };
  const logs: string[] = [];
  const log = { info: (o: object, m: string) => { logs.push(m + ' ' + JSON.stringify(o)); }, warn: (o: object, m: string) => { logs.push(m + ' ' + JSON.stringify(o)); } };
  const sp = new SpApi({ config, fetch: doFetch as never, sleep, log: log as never });
  const orders = new MemoryOrdersStore(), catalog = new MemoryCatalogStore(), stock = new MemoryErpStockStore(() => new Date(clock.t)), props = new MemoryPropertyStore();
  const deps: StockAmazonDeps & { catalog: MemoryCatalogStore } = {
    sp, fetch: doFetch as never, sleep, props, log, orders, catalog, stock, settings: stockSettings(config.AMAZON_STOCK_SETTINGS),
    loginMissing: (b: Brand) => missingFor(config, b === 'CPC' ? 'Amazon SP-API, CPC' : 'Amazon SP-API, Ridhi (SP)'),
  };
  const stockRunner = stockFromAmazon(deps), catalogRunner = catalogFromAmazon(deps);
  const now = () => clock.t;
  return {
    clock, orders, catalog, stock, props, logs, deps, now,
    stock_: (b: Brand, full = false) => stockRunner(b, { full, now }),
    catalog_: (b: Brand, full = false) => catalogRunner(b, { full, now }),
  };
}
