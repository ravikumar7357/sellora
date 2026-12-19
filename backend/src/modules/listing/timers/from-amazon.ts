/* LISTING FROM AMAZON (19 Dec 2026, Vansh; docs/fill-listing.md). On the test server new Sellora builds the Listing caches
 * itself, from Amazon (reads only), while the cache mirror keeps copying every other cache (PPC / ads, sales …) from old
 * Sellora. Nothing new is switched on in code: the server sets TIMERS = 1 and MIRROR_SKIP = these names, and the existing
 * rule (core/jobs/live.ts) does the rest:
 *   - the mirror leaves these names alone (and, with lmMeta skipped, the lmListings_ / lmCatalog_ tabs it names too);
 *   - lm, apm and kws are LIVE (every cache each one writes is named here) and run on their own;
 *   - every other timer that writes a mirrored cache (nightly, v2, match, ent, dec, live, style) and the three reimbursement
 *     jobs stay WAITING: they are not planned, so they make no Amazon call.
 * style (aiLearnStyle: Claude, costs money) is left out on purpose: its caches are not in this list.
 * Sales waits: nightly, v2, match and live also write PPC caches (port-map), so their sales part cannot go live alone yet. */
import { KWS_TAB } from './kws.ts';
import { APM_WRITES } from './apm.ts';
import { LM_WRITES } from './lm.ts';

/** The names to put in MIRROR_SKIP on the test server: every cache lm, apm and kws write. */
export const LISTING_FROM_AMAZON: readonly string[] = [...LM_WRITES, ...APM_WRITES, KWS_TAB];

/** The MIRROR_SKIP line for the droplet's .env. */
export const LISTING_MIRROR_SKIP_LINE = 'MIRROR_SKIP=' + LISTING_FROM_AMAZON.join(',');

/** Names in MIRROR_SKIP that are NOT listing caches: each one hands a cache to a timer outside the agreed scope. */
export function outsideListing(skip: readonly string[]): string[] {
  const ok = new Set(LISTING_FROM_AMAZON);
  return skip.filter(n => !ok.has(n));
}
