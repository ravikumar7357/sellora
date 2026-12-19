/* SHOPIFY — Shopify.gs (shared with the ERP), the READ part only, translated line for line (batch 5, 8 Dec 2026).
 *
 * TO BE REMOVED (19 Dec 2026, Vansh: Shopify is out of new Sellora — we sell only on Amazon). Kept only for two readers that
 * sit in files Vansh may not change until Vishesh's open PRs are in: ?daily=recent's Ridhi-store part (modules/sales/
 * recent.ts, pinned by test/sales-5-reads.test.ts, #37) and the nightly's shop step (modules/ads/timers/nightly.ts). Both
 * ask Shopify only when <prefix>SHOPIFY_STORE and <prefix>SHOPIFY_TOKEN are set: with those settings empty on the droplet,
 * nothing here is ever called. The live page's Shopify (live.ts) and CPC's store (shopCPC) are already gone.
 *
 *   setShopBrand_ / SHOP_PREFIX   a global in Apps Script ('' = Ridhi's store, 'CPC_' = Cotton Print Club's). Here every
 *                                 call is given its prefix: shopPrefix(brand).
 *   shopifyToken_, shopifyStore_  the settings <prefix>SHOPIFY_TOKEN / <prefix>SHOPIFY_STORE (core/config/env.ts), with
 *                                 Shopify.gs's checks and error texts.
 *   shopifyGet_                   ONE Admin API GET; 429 → wait 2.5 s and ask again, 5 tries in all. Answers { json, link, date }.
 *   shopifyNextPageInfo_, shopWindow_, shopDayOf_, shopInWindow_, shopifyDaily_   as Shopify.gs.
 *
 * READ-ONLY: Shopify.gs's shopifyWrite_ (fulfilments) is NOT ported, and this file has no way to send anything but a GET
 * (test/shopify-readonly.test.ts fails if it grows one). The token goes in a header, never in an address or a log.
 *
 * Error texts keep Shopify.gs's exact characters: its "â€”" is how the live file spells "—" (as core/ads/login.ts). */
import type { Config } from '../config/env.ts';
import { urlFetch, type FetchLike } from '../gas/url-fetch.ts';

export const SHOP_API_VERSION = '2024-10';

/** Shopify.gs writes "—" as these three characters (the file was saved through the wrong code page once). */
const DASH = 'â€”';
/** …and "→" as these. */
const ARROW = 'â†’';

export type ShopPrefix = '' | 'CPC_';
/** setShopBrand_(b): 'CPC' → 'CPC_' (CPC_SHOPIFY_*), anything else → '' (SHOPIFY_*). */
export const shopPrefix = (b: unknown): ShopPrefix => (String(b || '').toUpperCase() === 'CPC' ? 'CPC_' : '');

export interface ShopifyDeps {
  config: Config;
  fetch: FetchLike;
  sleep: (ms: number) => Promise<void>;
}

export interface ShopifyAnswer { json: Record<string, unknown> & { orders?: unknown[] }; link: string; date: string }

const setting = (cfg: Config, name: string): string => {
  const v = (cfg as unknown as Record<string, unknown>)[name];
  return v == null ? '' : String(v);
};

/** prop_(SHOP_PREFIX + 'SHOPIFY_TOKEN') is set (the check SalesLive.gs / WeeklyPpc.gs make before asking Shopify). */
export const hasShopSetting = (cfg: Config, name: string): boolean => setting(cfg, name).trim() !== '';

/** The Admin API token for the store. */
export function shopifyToken_(cfg: Config, prefix: ShopPrefix): string {
  /* A token pasted with a space or a newline gets a 401 that reads like the token itself is wrong. */
  const t = setting(cfg, prefix + 'SHOPIFY_TOKEN').trim();
  if (t && t.indexOf('shpss_') === 0) throw new Error(prefix + "SHOPIFY_TOKEN holds the app's SECRET (shpss_...), not an Admin API access token (shpat_...).");
  if (!t) throw new Error(prefix + 'SHOPIFY_TOKEN missing ' + DASH + ' set the Admin API access token in Script Properties.');
  return t;
}

export function shopifyStore_(cfg: Config, prefix: ShopPrefix): string {
  let s = setting(cfg, prefix + 'SHOPIFY_STORE').trim();
  if (!s) throw new Error(prefix + 'SHOPIFY_STORE missing ' + DASH + ' set it (e.g. mystore.myshopify.com) in Script Properties.');
  s = s.trim().replace(/^https?:\/\//, '');
  // The new admin URL form: admin.shopify.com/store/<handle> → <handle>.myshopify.com
  const m = s.match(/admin\.shopify\.com\/store\/([^/?#]+)/i);
  if (m) return m[1] + '.myshopify.com';
  s = s.replace(/\/.*$/, '');
  if (/^admin\.shopify\.com$/i.test(s)) {
    throw new Error('SHOPIFY_STORE is the admin URL. Use the myshopify domain instead, '
      + 'e.g. "yourstore.myshopify.com" (Shopify Admin ' + ARROW + ' Settings ' + ARROW + ' Domains).');
  }
  if (s.indexOf('.myshopify.com') < 0) s += '.myshopify.com';
  return s;
}

/** THE ONE WAY TO SHOPIFY: a GET of an Admin API path. Returns { json, link, date } — the Link header carries the next page. */
export async function shopifyGet_(d: ShopifyDeps, prefix: ShopPrefix, pathQuery: string): Promise<ShopifyAnswer> {
  const token = shopifyToken_(d.config, prefix);
  const url = 'https://' + shopifyStore_(d.config, prefix) + '/admin/api/' + SHOP_API_VERSION + pathQuery;
  for (let att = 0; att < 5; att++) {
    const resp = await urlFetch(url, {
      method: 'get', muteHttpExceptions: true,
      headers: { 'X-Shopify-Access-Token': token, 'Content-Type': 'application/json' },
    }, d.fetch);
    const code = resp.getResponseCode();
    if (code === 429) { await d.sleep(2500); continue; }
    if (code >= 300) throw new Error('Shopify ' + code + ': ' + resp.getContentText().slice(0, 300));
    const h = resp.getHeaders();
    // `date` is Shopify's own clock — the "changed since" cursor is taken from it, never from ours.
    return { json: JSON.parse(resp.getContentText() || '{}'), link: h['Link'] || h['link'] || '',
      date: h['Date'] || h['date'] || '' };
  }
  throw new Error('Shopify: too many 429s (rate limit) ' + DASH + ' try again.');
}

export function shopifyNextPageInfo_(link: unknown): string | null {
  const m = String(link || '').match(/<[^>]*[?&]page_info=([^>&]+)[^>]*>;\s*rel="next"/);
  return m ? decodeURIComponent(m[1]!) : null;
}

/* THE QUERY WINDOW IS WIDENED BY A DAY AT EACH END: Shopify answers created_at in the STORE's offset, the window is asked
 * in UTC; the exact filtering is done on the store-local date afterwards (shopInWindow_). */
export function shopWindow_(fromIso: string, toIso: string): string {
  const shift = (iso: string, days: number) => new Date(Date.parse(iso + 'T00:00:00Z') + days * 86400000).toISOString().slice(0, 10);
  return '&created_at_min=' + encodeURIComponent(shift(fromIso, -1) + 'T00:00:00Z')
       + '&created_at_max=' + encodeURIComponent(shift(toIso, 1) + 'T23:59:59Z');
}
/** The store-local trading date of an order, and whether it lands inside the asked-for window. */
export const shopDayOf_ = (o: { created_at?: unknown } | null | undefined): string => String((o && o.created_at) || '').slice(0, 10);
export function shopInWindow_(o: { created_at?: unknown }, fromIso: string, toIso: string): boolean {
  const d = shopDayOf_(o);
  return !!d && d >= fromIso && d <= toIso;
}

interface ShopOrder { created_at?: unknown; financial_status?: unknown; line_items?: { quantity?: unknown; price?: unknown }[] }

/** Daily totals between two dates: { 'YYYY-MM-DD': [sales, units, orders] }. Sales = line-item price × quantity (not
 *  total_price: no shipping, no tax); voided orders left out; the day is the store-local date. */
export async function shopifyDaily_(d: ShopifyDeps & { now: () => number }, prefix: ShopPrefix, fromIso: string, toIso: string, deadlineMs?: number) {
  const fields = 'id,created_at,financial_status,line_items';
  const path = '/orders.json?status=any&limit=250&fields=' + fields + shopWindow_(fromIso, toIso);
  const out: Record<string, [number, number, number]> = {};
  let pageInfo: string | null = null, guard = 0, orders = 0;
  do {
    const r: ShopifyAnswer = await shopifyGet_(d, prefix, pageInfo
      ? '/orders.json?limit=250&fields=' + fields + '&page_info=' + encodeURIComponent(pageInfo)
      : path);
    ((r.json.orders || []) as ShopOrder[]).forEach(o => {
      // Cancelled and refunded-to-zero orders should not count as sales.
      if (String(o.financial_status || '').toLowerCase() === 'voided') return;
      // The window was widened by a day at each end; this is where it is trimmed back, on the store's own date.
      if (!shopInWindow_(o, fromIso, toIso)) return;
      const day = shopDayOf_(o);
      const b = out[day] || (out[day] = [0, 0, 0]);
      (o.line_items || []).forEach(li => {
        const qty = Number(li.quantity) || 0;
        b[0] += (Number(li.price) || 0) * qty;
        b[1] += qty;
      });
      b[2] += 1;
      orders++;
    });
    pageInfo = shopifyNextPageInfo_(r.link);
    guard++;
  } while (pageInfo && guard < 300 && (!deadlineMs || d.now() < deadlineMs));
  Object.keys(out).forEach(k => { out[k]![0] = Math.round(out[k]![0] * 100) / 100; });
  return { ok: true, from: fromIso, to: toIso, orders: orders, more: !!pageInfo, dates: out };
}
