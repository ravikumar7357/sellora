/* THE OTHER SOURCES OF THE HOURLY COPY (12 Dec, the hybrid plan). ORDERS_SOURCE / CATALOG_SOURCE / STOCK_SOURCE pick where
 * each part comes from; erp-sync and none are handled in erp-copy.ts itself. Every other "<part>:<source>" is one line here,
 * pointing at a maker in its own file. A maker gets the services and gives back the part's runner, or the setting NAMES it
 * is missing (the copy is then left out with those names, never fatal).
 *
 * WHO ADDS WHICH LINE (three people work on this at once; on a rebase clash here, keep EVERY line):
 *   orders:amazon                  Sellora's own Amazon orders pull (core/erp/orders-amazon.ts)
 *   catalog:repl, stock:repl       the replrows bridge (core/erp/repl.ts)
 *   catalog:amazon, stock:amazon   Sellora's own Amazon catalog + stock (core/erp/stock-amazon.ts, catalog-amazon.ts)
 * A source with no line yet: the copy is left out, naming "<PART>_SOURCE=<source> (not built yet)". */
import type { Services } from '../services.ts';
import type { PartName, PartRunner } from './erp-copy.ts';
import { mirrorSkipOf } from './live.ts';
import { ordersFromAmazon } from '../erp/orders-amazon.ts';
import { replCatalogSource, replStockSource } from '../erp/repl.ts';
import { catalogFromAmazon } from '../erp/catalog-amazon.ts';
import { amazonDeps, stockFromAmazon } from '../erp/stock-amazon.ts';

/** `sellora erp-copy --compare` (src/cli/erp-copy.ts): the amazon catalog + stock built now, written nowhere, next to the tables. */
export { amazonDeps, compareSources } from '../erp/stock-amazon.ts';

export type SourceMaker = (s: Services) => PartRunner | { missing: string[] };

export const SOURCE_RUNNERS: Partial<Record<`${PartName}:${string}`, SourceMaker>> = {
  'orders:amazon': s => (s.orders && s.props
    ? ordersFromAmazon({ sp: s.sp, fetch: s.fetch, sleep: s.sleep, orders: s.orders, props: s.props, log: s.log,
      // the product sales are built here (timer nightlysales, its switch): yesterday's orders are wanted as soon as the US day is over
      afterMidnight: mirrorSkipOf(s.config).includes('dailyAsin') })
    : { missing: ['SUPABASE_URL', 'SUPABASE_SERVICE_KEY'] }),
  'catalog:repl': replCatalogSource,
  'stock:repl': replStockSource,
  'catalog:amazon': s => { const d = amazonDeps(s); return d ? catalogFromAmazon(d) : { missing: ['SUPABASE_URL', 'SUPABASE_SERVICE_KEY'] }; },
  'stock:amazon': s => { const d = amazonDeps(s); return d ? stockFromAmazon(d) : { missing: ['SUPABASE_URL', 'SUPABASE_SERVICE_KEY'] }; },
};
