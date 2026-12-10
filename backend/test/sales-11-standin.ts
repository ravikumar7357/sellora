/* Batch 11 stand-ins (Vishesh's own file, rule 16): the batch 13 stand-in Amazon (test/ads-13-standin.ts) plus a stand-in
 * Shopify — the two stores' Admin API `GET /orders.json`, paged through the Link header as Shopify does. No real Shopify.
 * 11b: stand-in parts for the live job, and its campaign reports' rows. */
import assert from 'node:assert/strict';
import type { MemoryOrdersStore } from '../src/core/db/orders.ts';
import type { Services } from '../src/core/services.ts';
import { Amazon13, timers13, type AdsAsk, type Clock, type J } from './ads-13-standin.ts';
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

/** The batch 13 Amazon with Shopify beside it. */
export class Amazon11 extends Amazon13 {
  readonly shop = new Shop11();
  constructor() {
    super();
    const fetch13 = this.fetch;
    this.fetch = async (url: string, init: RequestInit = {}): Promise<Response> =>
      (/^https:\/\/[a-z0-9-]+\.myshopify\.com\//.test(url) ? this.shop.answer(url, init) : fetch13(url, init));
  }
}

/** timers13 with both Shopify stores set up (a test can blank one with env). */
export function timers11(amazon: Amazon11, o: { env?: Record<string, string>; clock?: Clock; orders?: MemoryOrdersStore | null;
  overrides?: Partial<Services> } = {}) {
  return timers13(amazon, { ...o, env: { ...SHOP_ENV, ...(o.env ?? {}) } });
}

/* ---- batch 11b: the live job ---- */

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
