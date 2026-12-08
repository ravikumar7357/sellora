/* The stand-ins for the sales tests (batches 5 and 9). Not a test file itself. Batch 5's own file: the shared stand-ins
 * (listing-standin.ts, supabase-standin.ts) are only imported, never changed.
 *
 *   salesServer({ amazon, shopify, meta, … })  the real door with the real services, whose ONE fetch goes to:
 *     https://<store>.myshopify.com/…   the stand-in Shopify (a function of the request; `link` = the Link header)
 *     https://graph.facebook.com/…      the stand-in Meta
 *     https://api.anthropic.com/…       the stand-in Claude (batch 9: a function of the request body; recorded in `claude`)
 *     anything else                     the stand-in Amazon of listing-standin.ts (LWA, SP-API, report files)
 *   post(body)   a POST through the real door (text/plain, as the page sends it); `writer` stands in for the sign-in check
 *                (token → { email } or { why }); default: nobody ({ why: 'no token sent' }).
 *   Every Shopify / Meta request is recorded in `outside` (method, address, headers) for the read-only checks.
 *   A handler answering `undefined` fails the request ("the stand-in … does not know"); one that throws = the service is
 *   down (no answer at all). */
import assert from 'node:assert/strict';
import { loadConfig } from '../src/core/config/env.ts';
import { buildServer } from '../src/server.ts';
import { createServices } from '../src/core/services.ts';
import { MemoryPropertyStore } from '../src/core/gas/properties.ts';
import { MemoryCacheDocStore } from '../src/core/gas/cache-doc.ts';
import { META_GRAPH } from '../src/core/meta/graph.ts';
import { MemoryOrdersStore, type OrderLine } from '../src/core/db/orders.ts';
import { MemoryAiCallStore } from '../src/core/db/ai-calls.ts';
import { MemoryAiSavedStore } from '../src/core/db/ai-saved.ts';
import type { CatalogTable } from '../src/core/db/catalog.ts';
import type { OrdersTable } from '../src/core/db/orders.ts';
import type { Writer } from '../src/core/auth/writer-of.ts';
import { CREDS, standIn, type Answer, type Handler } from './listing-standin.ts';

export { same, MP } from './listing-standin.ts';

export const SHOP_SP = 'ridhi-test.myshopify.com';
export const SHOP_CPC = 'cpc-test.myshopify.com';
export const SHOP_ENV = { SHOPIFY_STORE: SHOP_SP, SHOPIFY_TOKEN: 'shpat_sp', CPC_SHOPIFY_STORE: 'https://admin.shopify.com/store/cpc-test', CPC_SHOPIFY_TOKEN: ' shpat_cpc\n' };
export const META_ENV = { META_TOKEN: 'meta-tok', META_AD_ACCOUNT: 'act_111', CPC_META_AD_ACCOUNT: '222' };

export interface OutReq { method: string; url: string; headers: Record<string, string> }
export interface ShopReq extends OutReq { store: string; path: string }
export type ShopAnswer = { status?: number; json?: unknown; text?: string; link?: string };
export interface ClaudeBody { model: string; max_tokens: number; system: { type: string; text: string }[]; messages: { role: string; content: unknown }[]; output_config: unknown; [k: string]: unknown }
export interface ClaudeReq { url: string; headers: Record<string, string>; body: ClaudeBody }
export type ClaudeAnswer = { status?: number; json?: unknown; text?: string };

export async function salesServer(o: {
  amazon?: Handler; files?: Record<string, Answer>;
  shopify?: (r: ShopReq) => ShopAnswer | undefined;
  meta?: (r: OutReq) => Answer | undefined;
  env?: Record<string, string>;
  orders?: OrdersTable | null; catalog?: CatalogTable | null;
  docs?: MemoryCacheDocStore | null; props?: MemoryPropertyStore | null;
  claude?: (r: ClaudeReq) => ClaudeAnswer | undefined;
  writer?: (token: unknown) => Writer;
  aiCalls?: MemoryAiCallStore | null; aiSaved?: MemoryAiSavedStore | null;
} = {}) {
  const amazon = standIn(o.amazon ?? (() => undefined), o.files);
  const outside: OutReq[] = [];
  const sleeps: number[] = [];
  const claude: ClaudeReq[] = [];
  const fetch = async (url: string, init: RequestInit): Promise<Response> => {
    const headers = { ...(init.headers as Record<string, string> ?? {}) };
    const shop = url.match(/^https:\/\/([^/]+\.myshopify\.com)(\/.*)$/);
    if (shop) {
      const r: ShopReq = { method: String(init.method), url, headers, store: shop[1]!, path: shop[2]! };
      outside.push(r);
      const a = o.shopify?.(r);
      if (!a) throw new Error('the stand-in Shopify does not know ' + r.method + ' ' + url);
      return new Response(a.text ?? JSON.stringify(a.json ?? {}), { status: a.status ?? 200, headers: a.link ? { Link: a.link } : {} });
    }
    if (url.startsWith(META_GRAPH)) {
      const r: OutReq = { method: String(init.method), url, headers };
      outside.push(r);
      const a = o.meta?.(r);
      if (!a) throw new Error('the stand-in Meta does not know ' + r.method + ' ' + url);
      return new Response(a.text ?? JSON.stringify(a.json ?? {}), { status: a.status ?? 200 });
    }
    if (url.startsWith('https://api.anthropic.com/')) {
      const r: ClaudeReq = { url, headers, body: JSON.parse(String(init.body)) };
      claude.push(r);
      const a = o.claude?.(r);
      if (!a) throw new Error('the stand-in Claude does not know this question');
      return new Response(a.text ?? JSON.stringify(a.json ?? {}), { status: a.status ?? 200 });
    }
    return amazon.fetch(url, init);
  };
  const config = loadConfig({ LOG_LEVEL: 'silent', API_KEY: 'k', ...CREDS, ...(o.env ?? {}) });
  const props = o.props === undefined ? new MemoryPropertyStore() : o.props;
  const docs = o.docs === undefined ? new MemoryCacheDocStore() : o.docs;
  const aiCalls = o.aiCalls === undefined ? new MemoryAiCallStore() : o.aiCalls;
  const aiSaved = o.aiSaved === undefined ? new MemoryAiSavedStore() : o.aiSaved;
  const services = createServices(config, {
    fetch: fetch as never,
    overrides: {
      props, cacheDocs: docs, aiCalls, aiSaved, sleep: async (ms: number) => { sleeps.push(ms); },
      ...(o.orders !== undefined ? { orders: o.orders } : {}), ...(o.catalog !== undefined ? { catalog: o.catalog } : {}),
    },
  });
  const nobody = async (): Promise<Writer> => ({ why: 'no token sent' });
  const app = await buildServer(config, { writerOf: o.writer ? async (t: unknown) => o.writer!(t) : nobody, services });
  const get = async (q: string) => {
    const r = await app.inject({ method: 'GET', url: '/exec?key=k&' + q });
    assert.equal(r.statusCode, 200, q + ' → ' + r.payload);
    return r.json();
  };
  const post = async (body: Record<string, unknown>) => {
    const r = await app.inject({ method: 'POST', url: '/exec', headers: { 'content-type': 'text/plain' }, payload: JSON.stringify(body) });
    assert.equal(r.statusCode, 200, JSON.stringify(body).slice(0, 200) + ' → ' + r.payload);
    return r.json();
  };
  return { app, get, post, calls: amazon.calls, outside, claude, sleeps, props, docs, aiCalls, aiSaved, services };
}

/* ---- the orders books (sellora.orders, as the copy job writes them: month by month, in the ERP's order) ---- */
export type Ord = OrderLine & { brand: 'SP' | 'CPC' };
export const order = (brand: 'SP' | 'CPC', day: string, id: string, sku: string, units: number, revenue: number, o: Partial<Ord> = {}): Ord =>
  ({ brand, order_id: id, purchased_at: null, day_pt: day, sku, asin: 'B0' + sku.toUpperCase().replace(/[^A-Z0-9]/g, '').padEnd(8, '0').slice(0, 8),
    units, revenue, status: 'Shipped', channel: 'Amazon.com', mcf: false, ...o });
export async function ordersOf(list: Ord[]): Promise<MemoryOrdersStore> {
  const st = new MemoryOrdersStore();
  const groups = new Map<string, Ord[]>();
  for (const x of list) { const k = x.brand + ' ' + (x.day_pt ?? '2026-12').slice(0, 7); groups.set(k, [...(groups.get(k) ?? []), x]); }
  for (const [k, rows] of groups) {
    const [b, ym] = k.split(' ') as ['SP' | 'CPC', string];
    await st.replaceMonth(b, ym, rows.map(({ brand: _b, ...l }) => l));
  }
  return st;
}
