/* SALES FROM AMAZON (21 Dec 2026, Vishesh; docs/fill-listing.md "Sales from Amazon, step by step", CLAUDE.md rules 4 and
 * 12). The timers that build the sales caches also wrote PPC caches, so each one is split first: a new SALES TIMER writes
 * only sales caches and goes live once they are in MIRROR_SKIP (core/jobs/live.ts); the old timer keeps the PPC caches and
 * stays WAITING, so the cache mirror keeps copying those from old Sellora. Nothing new is switched on in code: the droplet
 * adds the names below to MIRROR_SKIP, one switch at a time, next to the six listing names.
 *   switch 1   matchbiz       matchBiz                                   (match.ts MATCH_BIZ_PART)
 *   later      nightlySales   daily, weekly, dailyAsin, sessions         (not split yet)
 *              v2sales        v2_weekly, v2_dailyAsin                    (not split yet)
 *              liveSales      recent, monthWip, monthAsin, amzPage, amzWip (not split yet)
 * A name joins SALES_FROM_AMAZON only in the PR that splits its timer, so this list is always what may go live now. */
import { LISTING_FROM_AMAZON } from '../../listing/timers/from-amazon.ts';
import { MATCH_BIZ_PART } from './match.ts';

/** The sales caches a split-out sales timer builds here, from Amazon (and Sellora's own tables), once in MIRROR_SKIP. */
export const SALES_FROM_AMAZON: readonly string[] = [...MATCH_BIZ_PART.caches];

/** The MIRROR_SKIP line for the droplet's .env once every sales timer split so far is switched on: the six listing names,
 *  then these. */
export const SALES_MIRROR_SKIP_LINE = 'MIRROR_SKIP=' + [...LISTING_FROM_AMAZON, ...SALES_FROM_AMAZON].join(',');
