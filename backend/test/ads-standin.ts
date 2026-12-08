/* The stand-in Amazon (Ads API + SP-API + the report download links) and the test server for the ads tests (batch 6,
 * Vishesh). Not a test file itself. Its own file (CLAUDE.md rule 16): the listing / inventory stand-ins are separate.
 * Brands are told apart by their login: SP-API tokens tok-SP / tok-CPC, Ads tokens atok-SP / atok-CPC. No network:
 * anything the stand-in does not know fails the test. The orders are an in-memory OrdersStore (as the ERP copy fills it).
 * Batch 8 (POST ai:plan): a stand-in Claude (https://api.anthropic.com/…, a function of the request; every request kept in
 * `claude`), a stand-in sign-in check (`writer`: token → { email } or { why }; default: nobody), memory stores for the AI log
 * and the stored values (`aiCalls`, `props`: none unless given, as with no database), and post(body) through the real door. */
import assert from 'node:assert/strict';
import { loadConfig } from '../src/core/config/env.ts';
import { buildServer } from '../src/server.ts';
import { createServices } from '../src/core/services.ts';
import { LWA_URL, SP_HOSTS } from '../src/core/amazon/types.ts';
import { ADS_HOSTS } from '../src/core/ads/login.ts';
import { MemoryOrdersStore, type OrderLine, type OrdersTable } from '../src/core/db/orders.ts';
import type { Writer } from '../src/core/auth/writer-of.ts';
import type { MemoryAiCallStore } from '../src/core/db/ai-calls.ts';
import type { MemoryPropertyStore } from '../src/core/gas/properties.ts';

export const MP = 'ATVPDKIKX0DER';
export const ADS_MIME = 'application/vnd.createasyncreportrequest.v3+json';
const CREDS = {
  SP_CLIENT_ID: 'id-SP', SP_CLIENT_SECRET: 's', SP_REFRESH_TOKEN: 'r',
  CPC_CLIENT_ID: 'id-CPC', CPC_CLIENT_SECRET: 's', CPC_REFRESH_TOKEN: 'r',
  SP_ADS_CLIENT_ID: 'ads-SP', SP_ADS_CLIENT_SECRET: 's', SP_ADS_REFRESH_TOKEN: 'r',
  CPC_ADS_CLIENT_ID: 'ads-CPC', CPC_ADS_CLIENT_SECRET: 's', CPC_ADS_REFRESH_TOKEN: 'r',
  SP_ADS_PROFILE_ID: '111', CPC_ADS_PROFILE_ID: '222',
};

/** One request the stand-in received. api = 'sp' | 'ads'; scope = the Ads profile header; accept / type = the media types. */
export interface AdsReq { api: 'sp' | 'ads'; host: string; method: string; path: string; brand: string; scope?: string; accept?: string; type?: string; body: unknown }
export type AdsAnswer = { status?: number; json?: unknown; text?: string; bytes?: Buffer };
export type AdsHandler = (r: AdsReq) => AdsAnswer | undefined;
/** One request to the stand-in Claude: the address, the headers (x-api-key …) and the JSON body. */
export interface ClaudeReq { url: string; headers: Record<string, string>; body: { model: string; system: { type: string; text: string; cache_control?: unknown }[]; messages: { role: string; content: unknown }[]; output_config: unknown; [k: string]: unknown } }
export type ClaudeAnswer = { status?: number; json?: unknown; text?: string };

const nobody = async (): Promise<Writer> => ({ why: 'no token sent' });
const ADS_HOST_LIST = Object.values(ADS_HOSTS) as string[];

export async function adsServer(handler: AdsHandler, opts: { files?: Record<string, AdsAnswer>; env?: Record<string, string>;
  orders?: OrdersTable | null; claude?: (r: ClaudeReq) => ClaudeAnswer | undefined; writer?: (token: unknown) => Writer;
  aiCalls?: MemoryAiCallStore | null; props?: MemoryPropertyStore | null } = {}) {
  const calls: AdsReq[] = [];
  const fetched: string[] = [];
  const claude: ClaudeReq[] = [];
  const doFetch = async (url: string, init: RequestInit) => {
    const body = typeof init.body === 'string' ? init.body : '';
    const h = (init.headers ?? {}) as Record<string, string>;
    if (url.startsWith('https://api.anthropic.com/')) {
      const r: ClaudeReq = { url, headers: { ...h }, body: JSON.parse(body) };
      claude.push(r);
      const c = opts.claude?.(r);
      if (!c) throw new Error('the stand-in Claude does not know this question');
      return new Response(c.text ?? JSON.stringify(c.json ?? {}), { status: c.status ?? 200 });
    }
    if (url === LWA_URL) {
      const id = /client_id=([^&]+)/.exec(body)?.[1] ?? '';
      const tok = id.startsWith('ads-') ? 'atok-' + id.slice(4) : 'tok-' + id.replace('id-', '');
      return new Response(JSON.stringify({ access_token: tok }), { status: 200 });
    }
    let a: AdsAnswer | undefined;
    const adsHost = ADS_HOST_LIST.find(x => url.startsWith(x));
    if (url.startsWith(SP_HOSTS.na) || adsHost) {
      const host = adsHost ?? SP_HOSTS.na;
      const r: AdsReq = adsHost
        ? { api: 'ads', host, method: String(init.method), path: url.slice(host.length), brand: String(h.Authorization ?? '').replace('Bearer atok-', ''),
          ...(h['Amazon-Advertising-API-Scope'] ? { scope: h['Amazon-Advertising-API-Scope'] } : {}),
          ...(h.Accept ? { accept: h.Accept } : {}), ...(h['content-type'] ? { type: h['content-type'] } : {}),
          body: body ? JSON.parse(body) : undefined }
        : { api: 'sp', host, method: String(init.method), path: url.slice(host.length), brand: String(h['x-amz-access-token'] ?? '').replace('tok-', ''),
          body: body ? JSON.parse(body) : undefined };
      calls.push(r);
      a = handler(r);
      if (!a) throw new Error('the stand-in Amazon does not know ' + r.api + ' ' + r.method + ' ' + r.path);
    } else {
      fetched.push(url);
      a = (opts.files ?? {})[url];
      if (!a) throw new Error('no network in tests: ' + url);
    }
    const payload = a.bytes ?? (a.text !== undefined ? a.text : JSON.stringify(a.json ?? {}));
    return new Response(payload as BodyInit, { status: a.status ?? 200 });
  };
  const config = loadConfig({ LOG_LEVEL: 'silent', API_KEY: 'k', ...CREDS, ...(opts.env ?? {}) });
  const services = createServices(config, {
    fetch: doFetch,
    overrides: { sleep: async () => undefined, ...(opts.orders !== undefined ? { orders: opts.orders } : {}),
      ...(opts.aiCalls !== undefined ? { aiCalls: opts.aiCalls } : {}), ...(opts.props !== undefined ? { props: opts.props } : {}) },
  });
  const app = await buildServer(config, { writerOf: opts.writer ? async (t: unknown) => opts.writer!(t) : nobody, services });
  const get = async (q: string) => {
    const r = await app.inject({ method: 'GET', url: '/exec?key=k&' + q });
    assert.equal(r.statusCode, 200, q + ' → ' + r.payload);
    return r.json();
  };
  /** A POST through the real door, as the page sends it (text/plain). */
  const post = async (body: Record<string, unknown>) => {
    const r = await app.inject({ method: 'POST', url: '/exec', headers: { 'content-type': 'text/plain' }, payload: JSON.stringify(body) });
    assert.equal(r.statusCode, 200, JSON.stringify(body).slice(0, 200) + ' → ' + r.payload);
    return r.json();
  };
  return { app, get, post, calls, fetched, claude, config, services };
}

/** Same JSON text: names, order, types. */
export const same = (actual: unknown, expected: unknown) => assert.equal(JSON.stringify(actual), JSON.stringify(expected));
export const errorsBody = (code: string, message: string) => ({ errors: [{ code, message }] });
/** The texts core's clients throw on an Amazon error (SpApi.gs sp_, AdsApi.gs adsCall_). */
export const spErr = (code: number, path: string, json: unknown) => `SP-API ${code} on ${path} :: ${JSON.stringify(json)}`;
export const adsErr = (code: number, path: string, json: unknown) => `Ads API ${code} on ${path} :: ${JSON.stringify(json)}`;

/* ---- the orders, as the ERP copy writes them (month by month, in the ERP's order) ---- */
export type Ord = OrderLine & { brand: 'SP' | 'CPC'; ym: string };
export const order = (brand: 'SP' | 'CPC', day: string | null, id: string, asin: string | null, units: number, revenue: number, o: Partial<Ord> = {}): Ord =>
  ({ brand, ym: (day ?? '2026-12').slice(0, 7), order_id: id, purchased_at: null, sku: 'SKU-' + id, day_pt: day, asin, units, revenue,
    status: 'Shipped', channel: 'Amazon.com', mcf: false, ...o });
export async function ordersOf(list: Ord[]): Promise<MemoryOrdersStore> {
  const st = new MemoryOrdersStore();
  const groups = new Map<string, Ord[]>();
  for (const x of list) { const k = x.brand + ' ' + x.ym; groups.set(k, [...(groups.get(k) ?? []), x]); }
  for (const [k, rows] of groups) {
    const [b, ym] = k.split(' ') as ['SP' | 'CPC', string];
    await st.replaceMonth(b, ym, rows.map(({ brand: _b, ym: _y, ...l }) => l));
  }
  return st;
}
