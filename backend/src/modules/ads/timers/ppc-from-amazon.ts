/* PPC FROM AMAZON (21 Dec 2026, Vishesh; docs/fill-listing.md "PPC from Amazon, one timer at a time", CLAUDE.md rules 4 and
 * 12). Three ads timers write ONLY PPC caches and share no cache with a sales timer, so each can go live on the test server
 * on its own, reads only, while Apps Script's own timers keep running:
 *   step 1   ent     adEntities (and, outside the mirror, adPortfolios)             (ent.ts, twice a day)
 *   step 2   match   matchAds (since the 13c split; matchBiz is the sales timer's)  (match.ts MATCH_ADS_PART)
 *   step 3   dec     stSettled, stRecent, tgtSettled, tgtRecent, plcSettled, plcRecent   (dec.ts DEC_JOBS)
 * Nothing new is switched on in code: the droplet adds one step's names to MIRROR_SKIP (core/jobs/live.ts does the rest),
 * one step a day, each after a side copy matched Apps Script's (sellora parity --side <group>).
 * Beside the steps, on any day of its own (22 Dec 2026): windows, the 14- and 60-day caches (windows.ts). Apps Script has none of
 * them, so there is no parity group and nothing the mirror stops copying: WINDOWS_CACHES in MIRROR_SKIP only starts the timer.
 * The same way (29 Dec 2026): periods, the same three reports for last week and this month (windows.ts), PERIODS_CACHES.
 * The same way (23 Dec 2026): budgets, each campaign's daily budget and spend every night (budgets.ts), BUDGETS_CACHES; and (24 Dec 2026)
 * today, Today's list and the Campaign builder's ready words (today.ts; no Amazon call), NIGHT_LIST_CACHES; and (25 Dec 2026) weeksave, last
 * night's figures saved into the weekly store (week-save.ts; no Amazon call), WEEK_SAVE_CACHES; and (26 Dec 2026) changes, Amazon's own record of
 * ad changes for PPC History (changes.ts), CHANGES_CACHES; and (26 Dec 2026) adids, Amazon's Ad ID of every product ad (ad-ids.ts), AD_IDS_CACHES;
 * and (30 Dec 2026) adproducts, which product an ad was for in the last 7, 14 and 60 days (ad-products.ts), AD_PRODUCTS_CACHES.
 * Every other PPC cache stays mirrored: the nightly's (ads, adsAsin, adsAsinDay, srchTerm, targeting, adGroup, placement),
 * v2's (v2_adsAsin, v2_adsAsinDay) and the live job's (adsDay …). Those timers also write sales caches, so they wait for
 * their split ("Sales from Amazon"), and their ads parts move at switch time. */
import { LISTING_FROM_AMAZON } from '../../listing/timers/from-amazon.ts';
import { AD_IDS_TIMER, AD_PRODUCTS_TIMER, BUDGETS_TIMER, CHANGES_TIMER, DEC_TIMER, ENT_TIMER, MATCH_TIMER, PERIODS_TIMER, TODAY_TIMER, WEEK_SAVE_TIMER, WINDOWS_TIMER, type AdsTimer } from './jobs.ts';
import { MATCH_BIZ_PART } from './match.ts';

export interface PpcStep {
  /** The ads timer that goes live at this step. */
  timer: AdsTimer;
  /** The caches that join MIRROR_SKIP at this step: every cache the timer writes. */
  caches: readonly string[];
  /** The side run by hand before the switch (a side copy only), then its parity group (tools/parity.ts SIDE_BATCHES). */
  sideRun: string;
  parity: string;
}

/** The order of the switches: one a day, ent first. */
export const PPC_STEPS: readonly PpcStep[] = [
  { timer: ENT_TIMER, caches: ENT_TIMER.writes, sideRun: 'sellora adsjobs ent', parity: 'batch-13d-ent' },
  { timer: MATCH_TIMER, caches: MATCH_TIMER.writes, sideRun: 'sellora adsjobs match --until-done', parity: 'batch-13c-ads' },
  { timer: DEC_TIMER, caches: DEC_TIMER.writes, sideRun: 'sellora adsjobs dec --until-done', parity: 'batch-13d-dec' },
];

/** Every PPC cache that may be built here from Amazon once its step is switched on. */
export const PPC_FROM_AMAZON: readonly string[] = PPC_STEPS.flatMap(s => [...s.caches]);

/** The 14- and 60-day caches: added to the end of whatever the MIRROR_SKIP line holds, they start the windows timer. */
export const WINDOWS_CACHES: readonly string[] = WINDOWS_TIMER.writes;
/** Last week's and this month's caches: added to the end of the line in the same way, they start the periods timer. */
export const PERIODS_CACHES: readonly string[] = PERIODS_TIMER.writes;
/** The nightly budgets: added to the end of the line in the same way, it starts the budgets timer. */
export const BUDGETS_CACHES: readonly string[] = BUDGETS_TIMER.writes;
/** Amazon's own record of ad changes: added to the end of the line in the same way, it starts the changes timer. */
export const CHANGES_CACHES: readonly string[] = CHANGES_TIMER.writes;
/** Amazon's Ad IDs: added to the end of the line in the same way, it starts the adids timer. */
export const AD_IDS_CACHES: readonly string[] = AD_IDS_TIMER.writes;
/** The advertised products of 7, 14 and 60 days: added to the end of the line in the same way, the three together, they start the adproducts timer. */
export const AD_PRODUCTS_CACHES: readonly string[] = AD_PRODUCTS_TIMER.writes;
/** The lists made every night: added to the end of the line in the same way, the two together, they start the today timer. */
export const NIGHT_LIST_CACHES: readonly string[] = TODAY_TIMER.writes;
/** The weekly store saved before anybody is there: added to the end of the line in the same way, it starts the weeksave timer. */
export const WEEK_SAVE_CACHES: readonly string[] = WEEK_SAVE_TIMER.writes;

/** The MIRROR_SKIP line after step n (1..3), on top of the six listing names and matchBiz (sales switch 1). A droplet whose
 *  line holds other sales names too keeps them: a step only adds its own names to the end. */
export function ppcMirrorSkipLine(n: number): string {
  const base = [...LISTING_FROM_AMAZON, ...MATCH_BIZ_PART.caches];
  return 'MIRROR_SKIP=' + [...base, ...PPC_STEPS.slice(0, n).flatMap(s => [...s.caches])].join(',');
}
