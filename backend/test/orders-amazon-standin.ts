/* The stand-in Amazon for Sellora's own orders pull (core/erp/orders-amazon.ts, ORDERS_SOURCE=amazon). Not a test file
 * itself; its own file (CLAUDE.md rule 16).
 *
 *   OrdersAmazon     per brand, a list of orders (as the flat-file report lists them). createReport keeps the window it was
 *                    asked for; getReport answers IN_PROGRESS `wait` times, then the planned state (DONE / CANCELLED /
 *                    FATAL); the document link (with a fake signature that must never reach a log) gives the TSV of the
 *                    orders whose purchase time is inside the window, zipped when `gzip`.
 *   ordersRig(amz)   the real SpApi (AMAZON_WRITES = 0: every call must pass the write guard as a read), a fake fetch, a clock
 *                    that moves only when the code sleeps, memory orders + properties. Brands are told apart by their login. */
import { gzipSync } from 'node:zlib';
import { SpApi } from '../src/core/amazon/client.ts';
import { LWA_URL, SP_HOSTS, type Brand } from '../src/core/amazon/types.ts';
import { loadConfig } from '../src/core/config/env.ts';
import { MemoryOrdersStore } from '../src/core/db/orders.ts';
import { MemoryPropertyStore } from '../src/core/gas/properties.ts';
import { ordersFromAmazon } from '../src/core/erp/orders-amazon.ts';

export const SIGNATURE = 'X-Amz-Signature=orders-standin-secret';
export const HEADER = ['amazon-order-id', 'merchant-order-id', 'purchase-date', 'last-updated-date', 'order-status', 'fulfillment-channel',
  'sales-channel', 'order-channel', 'ship-service-level', 'product-name', 'sku', 'asin', 'item-status', 'quantity', 'currency', 'item-price'];

export interface AmzOrder { id: string; at: string; sku: string; asin?: string; qty?: number | string; price?: number | string; status?: string; channel?: string }
export const order = (id: string, at: string, sku: string, qty = 1, price = 10, o: Partial<AmzOrder> = {}): AmzOrder =>
  ({ id, at, sku, asin: 'B0' + sku.replace(/\W/g, '').padEnd(8, '0').slice(0, 8), qty, price, status: 'Shipped', channel: 'Amazon.com', ...o });

export interface Ask { brand: string; start: string; end: string; type: string }
interface Plan { ask: Ask; polls: number; wait: number; status: 'DONE' | 'CANCELLED' | 'FATAL' }

export class OrdersAmazon {
  orders: Record<string, AmzOrder[]> = { SP: [], CPC: [] };
  readonly asked: Ask[] = [];
  readonly calls: string[] = [];
  /** How each report goes: IN_PROGRESS `wait` times, then `status`. */
  plan: (a: Ask) => { wait?: number; status?: 'DONE' | 'CANCELLED' | 'FATAL' } = () => ({});
  gzip = false;
  private readonly reports = new Map<string, Plan>();

  tsv(a: Ask): string {
    const lo = Date.parse(a.start), hi = Date.parse(a.end);
    const rows = (this.orders[a.brand] ?? []).filter(o => { const t = Date.parse(o.at); return t >= lo && t <= hi; });
    return [HEADER.join('\t'), ...rows.map(o => HEADER.map(h => ({
      'amazon-order-id': o.id, 'purchase-date': o.at, 'order-status': o.status ?? 'Shipped', 'sales-channel': o.channel ?? 'Amazon.com',
      sku: o.sku, asin: o.asin ?? '', quantity: String(o.qty ?? 1), 'item-price': String(o.price ?? ''), currency: 'USD',
    } as Record<string, string>)[h] ?? '').join('\t'))].join('\n') + '\n';
  }

  answer(method: string, path: string, brand: string, body: Record<string, unknown> | undefined): { status?: number; json: unknown } | undefined {
    this.calls.push(method + ' ' + path.replace(/R\d+/, 'R'));
    if (method === 'POST' && path === '/reports/2021-06-30/reports') {
      const a: Ask = { brand, start: String(body?.dataStartTime), end: String(body?.dataEndTime), type: String(body?.reportType) };
      this.asked.push(a);
      const p = this.plan(a), id = 'R' + this.asked.length;
      this.reports.set(id, { ask: a, polls: 0, wait: p.wait ?? 0, status: p.status ?? 'DONE' });
      return { status: 202, json: { reportId: id } };
    }
    let m = /^\/reports\/2021-06-30\/reports\/(R\d+)$/.exec(path);
    if (method === 'GET' && m) {
      const p = this.reports.get(m[1]!)!;
      const st = p.polls++ < p.wait ? 'IN_PROGRESS' : p.status;
      return { json: { reportId: m[1], processingStatus: st, ...(st === 'DONE' ? { reportDocumentId: 'D' + m[1] } : {}) } };
    }
    m = /^\/reports\/2021-06-30\/documents\/D(R\d+)$/.exec(path);
    if (method === 'GET' && m) return { json: { url: `https://files.standin/D${m[1]}?${SIGNATURE}`, ...(this.gzip ? { compressionAlgorithm: 'GZIP' } : {}) } };
    return undefined;
  }

  file(url: string): Buffer | undefined {
    const m = /^https:\/\/files\.standin\/D(R\d+)\?/.exec(url);
    const p = m && this.reports.get(m[1]!);
    if (!p) return undefined;
    const raw = Buffer.from(this.tsv(p.ask), 'utf8');
    return this.gzip ? gzipSync(raw) : raw;
  }
}

export function ordersRig(amz: OrdersAmazon, startIso = '2026-12-12T10:00:00Z', env: Record<string, string> = {}, o2: { afterMidnight?: boolean } = {}) {
  const clock = { t: Date.parse(startIso) };
  const doFetch = async (url: string, init: RequestInit) => {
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
  const config = loadConfig({ LOG_LEVEL: 'silent', DATA_PROVIDER: 'memory', SP_CLIENT_ID: 'id-SP', SP_CLIENT_SECRET: 's', SP_REFRESH_TOKEN: 'r',
    CPC_CLIENT_ID: 'id-CPC', CPC_CLIENT_SECRET: 's', CPC_REFRESH_TOKEN: 'r', ...env });
  const sleep = async (ms: number) => { clock.t += ms; };
  const logs: string[] = [];
  const log = { info: (o: object, m: string) => { logs.push(m + ' ' + JSON.stringify(o)); }, warn: (o: object, m: string) => { logs.push(m + ' ' + JSON.stringify(o)); } };
  const sp = new SpApi({ config, fetch: doFetch as never, sleep, log: log as never });
  const orders = new MemoryOrdersStore(), props = new MemoryPropertyStore();
  const runner = ordersFromAmazon({ sp, fetch: doFetch as never, sleep, orders, props, log, ...o2 });
  const run = (b: Brand, full = false) => runner(b, { full, now: () => clock.t });
  const runWith = (b: Brand, o: { full?: boolean; deadline?: number }) => runner(b, { full: !!o.full, now: () => clock.t, ...(o.deadline ? { deadline: o.deadline } : {}) });
  return { clock, orders, props, run, runWith, logs };
}
