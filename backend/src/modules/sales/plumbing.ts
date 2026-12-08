/* THE SALES PLUMBING (batch 5, 8 Dec 2026): what the sales routes use from the services.
 *
 *   Code.gs setBrand_(b) set a global ACTIVE_PREFIX; here every function is given its brand (setBrand_(p.brand)).
 *   prop_(name)      a SETTING (META_TOKEN, SHOPIFY_TOKEN, …) comes from the droplet's environment (core/config/env.ts);
 *                    a STORED VALUE (LIVE_ADS_<b>) from sellora.job_cursor (core/gas/properties.ts).
 *   cacheRead_(name) the main cache tabs (sellora.cache_doc): daily, ads, recent, shopCPC, adsDay, monthAsin, … — copied
 *                    from Apps Script by the cache mirror until their writers move here (batch 11).
 *   bookOpen_        the orders and the catalog (core/data/books.ts, batch 2), through the stores. */
import type { Services } from '../../core/services.ts';
import type { SpApi } from '../../core/amazon/client.ts';
import type { Config } from '../../core/config/env.ts';
import type { PropertyStore } from '../../core/gas/properties.ts';
import type { ScriptCache } from '../../core/gas/script-cache.ts';
import type { CacheDocStore } from '../../core/gas/cache-doc.ts';
import type { CatalogStore } from '../../core/db/catalog.ts';
import type { OrdersStore } from '../../core/db/orders.ts';
import type { FetchLike } from '../../core/gas/url-fetch.ts';
import { formatDate } from '../../core/gas/utilities.ts';
import { brandOf, type Brand } from '../../core/amazon/types.ts';

export type { J } from '../listing/plumbing.ts';
import type { J } from '../listing/plumbing.ts';

export interface SalesDeps {
  config: Config;
  sp: SpApi;
  /** Stored values (LIVE_ADS_<b>); null without a database: nothing is stored, as a Script Property never set. */
  props: PropertyStore | null;
  /** CacheService.getScriptCache(): last year's figures and finished days, 6 hours; Meta's answer, 5 minutes. */
  cache: ScriptCache;
  /** The cache tabs; null without a database: every tab reads as not written yet. */
  docs: CacheDocStore | null;
  orders: OrdersStore | null;
  catalog: CatalogStore | null;
  /** Amazon, Shopify, Meta and the report files all go out through this one fetch (tests: the stand-ins). */
  fetch: FetchLike;
  sleep: (ms: number) => Promise<void>;
  log: { info(o: object, msg: string): void };
  now: () => number;
}

export function salesDeps(s: Services, log?: { info(o: object, msg: string): void }): SalesDeps {
  return {
    config: s.config, sp: s.sp, props: s.props, cache: s.scriptCache, docs: s.cacheDocs, orders: s.orders, catalog: s.catalog,
    fetch: s.fetch, sleep: s.sleep,
    log: log ?? { info: () => undefined },
    now: Date.now,
  };
}

/** Code.gs setBrand_: 'CPC' → CPC, anything else → SP. */
export const setBrand_ = (b: unknown): Brand => brandOf(b);

/** Code.gs cacheRead_(name): the main cache tab, or null (not written yet, or no database). */
export const cacheRead_ = async (d: SalesDeps, name: string): Promise<J> => (d.docs ? d.docs.read('main', name) : null);

/** SpApi.gs prop_ for a SETTING: its value, '' when not set. */
export const setting_ = (d: SalesDeps, name: string): string => {
  const v = (d.config as unknown as Record<string, unknown>)[name];
  return v == null ? '' : String(v).trim();
};

/** SpApi.gs prop_ for a STORED VALUE: '' when not set (or no database). */
export async function stored_(d: SalesDeps, name: string): Promise<string> {
  if (!d.props) return '';
  const v = await d.props.getProperty(name);
  return v ? String(v).trim() : '';
}

/** Nightly.gs nowStamp_: now, in the script's time zone, 'yyyy-MM-dd HH:mm'. */
export const nowStamp_ = (d: SalesDeps): string => formatDate(new Date(d.now()), d.config.SCRIPT_TZ, 'yyyy-MM-dd HH:mm');

export const msgOf = (e: unknown): string => String((e as Error)?.message || e);
