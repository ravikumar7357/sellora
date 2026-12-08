/* THE ADS PLUMBING (batch 6, 8 Dec 2026): what the ads routes use, from the services, and the few Code.gs / SpApi.gs /
 * Nightly.gs constants and helpers they read.
 *
 *   Code.gs setBrand_(p.brand) set a global ACTIVE_PREFIX; here every function is given its brand (brandOf: 'CPC' in any
 *   case is CPC, anything else is Ridhi = SP).
 *   prop_(name)      SpApi.gs: a Script Property, trimmed, '' when not set. Here: the setting of that name.
 *   chanOk_, SALES30_CHUNK: Code.gs / Research.gs. The listing module has its own copies (sales30, Vansh); the ads module
 *                    keeps these so neither person's change moves the other's route. One shared place after go-live.
 * The Amazon Ads login and call are core's (core/ads/login.ts: adsCall_, adsProfileId_, adsHost_); the orders come through
 * bookOpen_ (core/data/books.ts). Modules never talk to the database directly.
 * Batch 8 (POST ai:plan): the Claude engine is ListingAI.gs's, shared (modules/listing/ai.ts: AiDeps = config, fetch, aiCalls,
 * now, log); the 6-hour answer cache is core's ScriptCache (CacheService); AI_PLAN_DAY is a stored value in
 * sellora.job_cursor (core/gas/properties.ts), through stored(). */
import type { Services } from '../../core/services.ts';
import type { Config } from '../../core/config/env.ts';
import type { AdsApi } from '../../core/ads/login.ts';
import type { SpApi } from '../../core/amazon/client.ts';
import type { OrdersStore } from '../../core/db/orders.ts';
import type { CatalogStore } from '../../core/db/catalog.ts';
import type { FetchLike } from '../../core/gas/url-fetch.ts';
import type { PropertyStore } from '../../core/gas/properties.ts';
import type { ScriptCache } from '../../core/gas/script-cache.ts';
import type { AiCallStore } from '../../core/db/ai-calls.ts';
import { need } from '../../core/services.ts';
import { brandOf, type Brand } from '../../core/amazon/types.ts';
import { PACIFIC } from '../../core/lib/time.ts';

/* Amazon's JSON and the old code's loose objects, read as the old JavaScript reads them. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type J = any;

/** Everything an ads route uses, from the services. */
export interface AdsDeps {
  config: Config;
  ads: AdsApi;
  sp: SpApi;
  /** sellora.orders, read through bookOpen_; null when the data provider has none (no database settings). */
  orders: OrdersStore | null;
  /** sellora.catalog: bookOpen_ takes it with the orders. */
  catalog: CatalogStore | null;
  /** sellora.ai_calls (the AI log, the month's spend: batch 8); null without a database. */
  aiCalls: AiCallStore | null;
  /** Script Properties used as stored values (sellora.job_cursor: AI_PLAN_DAY, batch 8): the store, or a clear error naming
   *  the missing settings. */
  stored: () => PropertyStore;
  /** CacheService's script cache (the kept plans, 6 hours). */
  cache: ScriptCache;
  fetch: FetchLike;
  log: { info(o: object, msg: string): void };
  now: () => number;
}

export function adsDeps(s: Services, log?: { info(o: object, msg: string): void }): AdsDeps {
  return { config: s.config, ads: s.ads, sp: s.sp, orders: s.orders, catalog: s.catalog, aiCalls: s.aiCalls,
    stored: () => need(s, s.props, 'The stored-values table (sellora.job_cursor)'), cache: s.scriptCache, fetch: s.fetch,
    log: log ?? { info: () => undefined }, now: Date.now };
}

/** Code.gs setBrand_. */
export const setBrand_ = (b: unknown): Brand => brandOf(b);

/** SpApi.gs prop_: the setting, trimmed; '' when not set. */
export const prop_ = (d: AdsDeps, k: string): string => {
  const v = (d.config as Record<string, unknown>)[k];
  return v ? String(v).trim() : '';
};

/** Code.gs ORDERS_PT: Amazon's days are Pacific. */
export const ORDERS_PT = PACIFIC;
/** Research.gs SALES30_CHUNK: rows per request of a chunked Orders scan. */
export const SALES30_CHUNK = 20000;
/** Nightly.gs ASIN_DAY_WINDOW: how many days per-ASIN daily figures are kept for. */
export const ASIN_DAY_WINDOW = 45;
/** AdsApi.gs ADS_REPORT_MIME: v3 reporting speaks its own media type on both the request and the response. */
export const ADS_REPORT_MIME = 'application/vnd.createasyncreportrequest.v3+json';

/** Code.gs ORDERS_CHANNELS / chanOk_: only amazon.com counts (other marketplaces are in other currencies); a row with NO
 *  channel is kept (the column was added part way through the workbook's life). */
const ORDERS_CHANNELS = ['amazon.com'];
export function chanOk_(v: unknown): boolean {
  const s = String(v == null ? '' : v).trim().toLowerCase();
  if (!s) return true;
  return ORDERS_CHANNELS.indexOf(s) >= 0;
}

export const msgOf = (e: unknown) => String((e as Error)?.message || e);
