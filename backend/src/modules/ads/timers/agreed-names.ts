/* THE NAMES THE RULES ALLOW IN MIRROR_SKIP TODAY (CLAUDE.md rule 4): the lists the timers themselves go by, in one. `sellora health` on the
 * server (infra/server/sellora) asks the running version for it, so a timer that is added to one of these lists is known there without a new
 * copy of that file. A name outside it hands a cache to a timer nobody agreed on, or to none: the cache mirror stops copying it. */
import { LISTING_FROM_AMAZON } from '../../listing/timers/from-amazon.ts';
import { AD_IDS_CACHES, AD_PRODUCTS_CACHES, BUDGETS_CACHES, CHANGES_CACHES, NIGHT_LIST_CACHES, PERIODS_CACHES, PPC_FROM_AMAZON, WEEK_SAVE_CACHES, WINDOWS_CACHES } from './ppc-from-amazon.ts';
import { SALES_FROM_AMAZON } from './sales-from-amazon.ts';

export const AGREED_NAMES: readonly string[] = [
  ...LISTING_FROM_AMAZON, ...SALES_FROM_AMAZON, ...PPC_FROM_AMAZON, ...WINDOWS_CACHES, ...PERIODS_CACHES, ...BUDGETS_CACHES, ...CHANGES_CACHES,
  ...AD_IDS_CACHES, ...AD_PRODUCTS_CACHES, ...NIGHT_LIST_CACHES, ...WEEK_SAVE_CACHES,
];

/** The names in MIRROR_SKIP that are not among them. */
export function outsideRules(skip: readonly string[]): string[] {
  const ok = new Set(AGREED_NAMES);
  return skip.filter(n => !ok.has(n));
}
