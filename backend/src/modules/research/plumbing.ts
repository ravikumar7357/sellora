/* THE RESEARCH PLUMBING (batch 3, 7 Dec 2026): what the research routes use from the services.
 *
 * THE BRAND: Code.gs never calls setBrand_ for ?asin=, ?children=, ?research= or ?dd=, so Apps Script's ACTIVE_PREFIX
 * stays at its start value 'SP' and these routes always use Ridhi's (SP) Amazon keys and marketplace, even when the page
 * sends brand=CPC. Kept as it is (README "Odd behaviour kept"): every function here is given BRAND. */
import type { Services } from '../../core/services.ts';
import type { SpApi } from '../../core/amazon/client.ts';
import type { Brand } from '../../core/amazon/types.ts';
import type { Config } from '../../core/config/env.ts';
import type { CatalogStore } from '../../core/db/catalog.ts';
import type { OrdersStore } from '../../core/db/orders.ts';
import type { FetchLike } from '../../core/gas/url-fetch.ts';

export type { J } from '../listing/plumbing.ts';

/** Code.gs `var ACTIVE_PREFIX = 'SP'` — never changed by these routes. */
export const BRAND: Brand = 'SP';

export interface ResearchDeps {
  config: Config;
  sp: SpApi;
  /** sellora.orders, read through bookOpen_ (children's 30-day sales). null with no database. */
  orders: OrdersStore | null;
  /** bookOpen_ takes it too (not read by these routes). */
  catalog: CatalogStore | null;
  fetch: FetchLike;
  sleep: (ms: number) => Promise<void>;
  log: { info(o: object, msg: string): void };
  now: () => number;
}

export function researchDeps(s: Services, log?: { info(o: object, msg: string): void }): ResearchDeps {
  return {
    config: s.config, sp: s.sp, orders: s.orders, catalog: s.catalog, fetch: s.fetch, sleep: s.sleep,
    log: log ?? { info: () => undefined },
    now: Date.now,
  };
}

/** spRetry_(path, method, body) with the brand these routes always use. */
export const spRetry_ = <T = unknown>(d: ResearchDeps, path: string, method = 'get', payload?: unknown): Promise<T> =>
  d.sp.spRetry_<T>(BRAND, path, method, payload);

/** SpApi.gs marketplaceId_() for BRAND. */
export const marketplaceId_ = (d: ResearchDeps): string => d.sp.marketplaceId_(BRAND);
