/* THE ADS TIMERS (batch 13, 8 Dec 2026): what each one is, for the scheduler and for the by-hand command (npm run adsjobs).
 *
 * Each timer says: when it runs, its lease, the stored value it keeps (sellora.job_cursor), the MIRRORED caches it writes
 * (core/jobs/live.ts: it is LIVE only when every one of them is in MIRROR_SKIP), what else holds it back, how to tell that
 * Apps Script's SAME pass is done today (a side run by hand starts only then: core/jobs/side-run.ts), and its tick.
 * The scheduler runs a timer only when it is live and TIMERS = 1, always with the REAL names. A timer whose settings are
 * missing is LEFT OUT with the names (both brands' SP-API and Ads logins, and the database).
 *   13a: nightly. 13b: v2. 13c: match. 13d: ent, dec. 22 Dec 2026: windows (the 14 and 60 days; new, no Apps Script twin).
 *   23 Dec 2026: budgets (each campaign's daily budget and spend, every night; new, no Apps Script twin).
 *   24 Dec 2026: today (Today's list and the Campaign builder's ready words, every night; new, no Apps Script twin, no Amazon call).
 *   25 Dec 2026: weeksave (last night's figures into the weekly store before anybody opens a page; new, no Apps Script twin, no Amazon call).
 *   26 Dec 2026: changes (Amazon's own record of ad changes, every night, for PPC History; new, no Apps Script twin).
 *   26 Dec 2026: adids (Amazon's Ad ID of every product ad, once a day, so that one can be paused in the bulk file; new, no Apps Script twin).
 *   30 Dec 2026: adproducts (which product an ad was for, the last 7, 14 and 60 days, for Campaigns' Parents tab; new, no Apps Script twin).
 *   13c split (21 Dec 2026, Vishesh; docs/fill-listing.md "Sales from Amazon"): matchbiz builds matchBiz (sales) and match
 *        builds matchAds (PPC), each its own timer, so matchBiz can come from Amazon while matchAds is still mirrored.
 *   2 Jan 2027: nightlysales (Vishesh; docs/fill-listing.md "Sales from Amazon"): the sales halves of nightly and v2 — daily, weekly, dailyAsin,
 *        v2_weekly, v2_dailyAsin — from Sellora's own orders, twice a day, without an Amazon call (nightly-sales.ts).
 *   2 Jan 2027: figures (Vishesh): Sellora's figures held against Amazon's once a day, and the live feed looked at every 10 minutes; it tells a
 *        person when something is off (figures-check.ts; docs/fill-listing.md). New, no Apps Script twin, no Amazon call.
 *   11b: live — Apps Script's liveSnapshotJob (SalesLive.gs), the sales module's timer: modules/sales/timers/job.ts. It runs
 *        through the same runner, live-or-side rule and by-hand command (sellora adsjobs live).
 *   12a: lm — ListingMatch.gs's lmTick (the Listing cache), the listing module's timer: modules/listing/timers/lm.ts
 *        (sellora adsjobs lm). It needs no Ads login (its own `needs`) and keeps its own rate (`rate`: LM_TIMER_MIN).
 *   12b: apm — AplusModules.gs's apmTick (the A+ documents' modules), Vansh's: modules/listing/timers/apm.ts (sellora adsjobs
 *        apm). No Ads login (its own `needs`).
 *   12c: kws — KeywordScout.gs's kwsTick (the bestseller keyword scout), Vansh's: modules/listing/timers/kws.ts (sellora
 *        adsjobs kws). Ridhi's SP-API login only (its own `needs`).
 *   12d: style — ListingAI.gs's aiLearnStyle / aiLearnStyleTick (the house-style learning), Vansh's:
 *        modules/listing/timers/style.ts (sellora adsjobs style --start --spend-ok). Claude's key only (its own `needs`). */
import type { Services } from '../../../core/services.ts';
import { NEEDS } from '../../../core/config/env.ts';
import type { JobDef, Schedule } from '../../../core/jobs/scheduler.ts';
import type { JobResult } from '../../../core/jobs/runner.ts';
import { naming, type Naming } from '../../../core/jobs/live.ts';
import { liveCheck, mirrorSkipOf } from '../../../core/jobs/live.ts';
import { askAppsScript, type AppsScriptAsk, type SideCheck } from '../../../core/jobs/side-run.ts';
import { formatDate } from '../../../core/gas/utilities.ts';
import type { J } from '../plumbing.ts';
import { cacheRead_, hourLocal, timerDeps, todayLocal, type TimerDeps, type TimerLog } from './deps.ts';
import { DEC_JOB, DEC_JOBS, DEC_KEY, DEC_START_HOUR, decReset, decSave_, decState_, decSummary, decTick } from './dec.ts';
import { ENT_HOURS, ENT_JOB, entSummary, entTick } from './ent.ts';
import {
  MATCH_ADS_PART, MATCH_BIZ_JOB, MATCH_BIZ_KEY, MATCH_BIZ_PART, MATCH_JOB, MATCH_KEY, MATCH_START_HOUR, matchAllowFill, matchReset,
  matchSummary, matchTick, matchWouldFill, type MatchPart,
} from './match.ts';
import { NIGHTLY_JOB, NIGHTLY_STATE, nState_, nSaveState_, nightlyReset, nightlyTick, nightlyWaiting } from './nightly.ts';
import { V2N_KEY, V2_JOB, v2Reset, v2Tick } from './v2.ts';
import { NS_CACHES, NS_JOB, NS_KEY, nightlySalesTick, nsReset, nsSummary } from './nightly-sales.ts';
import { FC_CACHE, FC_JOB, FC_KEY, figuresReset, figuresSummary, figuresTick } from './figures-check.ts';
import { AM_CACHE, AM_JOB, AM_KEY, adMonthsReset, adMonthsSummary, adMonthsTick } from './ad-months.ts';
import { BUD_CACHE, BUD_JOB, BUD_KEY, budReset, budSummary, budTick } from './budgets.ts';
import { CH_CACHE, CH_JOB, CH_KEY, chReset, chSummary, chTick } from './changes.ts';
import { AID_CACHE, AID_JOB, AID_KEY, aidReset, aidSummary, aidTick } from './ad-ids.ts';
import { TL_CACHES, TL_JOB, TL_KEY, tlReset, tlSummary, tlTick, tlWaiting } from './today.ts';
import { WS_CACHES, WS_JOB, WS_KEY, wsReset, wsSummary, wsTick } from './week-save.ts';
import { APR_JOB, APR_JOBS, APR_KEY, aprReset, aprSummary, aprTick } from './ad-products.ts';
import { PER_JOB, PER_JOBS, PER_KEY, WIN_JOB, WIN_JOBS, WIN_KEY, perReset, perSummary, perTick, winReset, winSummary, winTick } from './windows.ts';
import { LIVE_TIMER } from '../../sales/timers/job.ts';
import { LM_TIMER } from '../../listing/timers/lm.ts';
import { APM_TIMER } from '../../listing/timers/apm.ts';
import { KWS_TIMER } from '../../listing/timers/kws.ts';
import { STYLE_TIMER } from '../../listing/timers/style.ts';

/** A quiet-gap check (sideGap): SideCheck, plus which Apps Script run the gap follows. */
export interface GapCheck extends SideCheck { mark: string }

export interface AdsTimer {
  name: string;
  replaces: string;
  schedule: Schedule;
  leaseMs: number;
  /** Its stored value in sellora.job_cursor, or null: it keeps none (ent — each run reads everything). */
  stateKey: string | null;
  /** What summary / passDone look at. Not given = its stored value. */
  readState?: (d: TimerDeps) => Promise<J>;
  /** Where readState reads, for the screen. Not given = its stored value's name, else its first cache. */
  stateLabel?: (nm: Naming) => string;
  writes: readonly string[];
  /** What else holds it back, given MIRROR_SKIP (a timer that needs another timer live first says so). */
  waiting: (skip: readonly string[]) => string[];
  tick: (d: TimerDeps) => Promise<JobResult>;
  /** Is Apps Script's same pass done today? Asked read-only, before a side run by hand. */
  appsScriptDone: (ask: AppsScriptAsk, d: TimerDeps) => Promise<SideCheck>;
  /** For a timer whose Apps Script twin runs all day (live: every 15 minutes) there is no pass to wait for: a side run
   *  goes only in Apps Script's quiet gap, before EVERY tick. Given, it replaces appsScriptDone; `mark` names the Apps
   *  Script run the gap follows, so a side run ticks once per Apps Script run, and --until-done waits for the next gap
   *  instead of 10 minutes. */
  sideGap?: (ask: AppsScriptAsk, d: TimerDeps) => Promise<GapCheck>;
  /** Other stored values `state:copy` may save (pasted from Apps Script's Script properties; --side: as side_<NAME>). */
  copyKeys?: readonly string[];
  /** One line about such a value, for the screen. */
  copySummary?: (key: string, v: J) => string;
  /** Before a side run: the side_ stored values that must be copied from Apps Script first (the names missing). The side
   *  run is refused while any is missing, unless --force. */
  sideNeeds?: (d: TimerDeps) => Promise<string[]>;
  /** Before a side run: copy what its side state cannot know from Apps Script (a note for the screen, or null). */
  seedSide?: (ask: AppsScriptAsk | null, d: TimerDeps) => Promise<string | null>;
  /** The pass is finished (or there is none to do): --until-done stops. `today` = the script's day. */
  passDone: (st: J, today: string) => boolean;
  /** The editor's "run now": the next tick starts a fresh pass whatever the hour. Not given = every run is a whole pass. */
  reset?: (d: TimerDeps) => Promise<J>;
  /** The setting names it needs that are not set. Not given = the ads timers' own list (adsTimerMissing). */
  needs?: (s: Services) => string[];
  /** A SCHEDULED run's own rate (lm: LM_TIMER_MIN — every 10 minutes, every 5 while a full pass runs): null = run now, else
   *  why not (the run does nothing and says so). A run by hand always goes. */
  rate?: (d: TimerDeps) => Promise<string | null>;
  /** More by-hand flags (lm: --aplus-now = lmAplusNow): each runs under the timer's lease, as --reset, and gives a line. */
  actions?: Readonly<Record<string, (d: TimerDeps) => Promise<string>>>;
  /** --until-done: the wait between two ticks (lm: 5 minutes while a full pass runs). Not given = 10 minutes. */
  tickGapMs?: (st: J) => number;
  /** One line about the state, for the screen. */
  summary: (st: J) => string;
  /** It makes no Amazon call (style, 12d: Claude only): a refused side run does not say it would share Amazon's limits
   *  (core/jobs/side-run.ts). Not given = it calls Amazon. */
  noAmazon?: boolean;
}

const MIN = 60_000;

export const NIGHTLY_TIMER: AdsTimer = {
  name: NIGHTLY_JOB,
  replaces: 'nightlyTick (Nightly.gs, every 10 min): daily, shop, weekly, adsAsk, adsGet, sess (shopSku stays with the ERP)',
  schedule: { everyMinutes: 10 },
  leaseMs: 9 * MIN,
  stateKey: NIGHTLY_STATE,
  // `daily` is written at the end of the nightly's shop step (batch 11a).
  writes: ['daily', 'weekly', 'dailyAsin', 'ads', 'adsAsin', 'adsAsinDay', 'srchTerm', 'targeting', 'adGroup', 'placement', 'sessions'],
  waiting: () => nightlyWaiting(),
  tick: nightlyTick,
  async appsScriptDone(ask, d) {
    const a = await askAppsScript(ask, { cacheState: '1' });
    const st = ((a && a.state) || {}) as J, today = todayLocal(d);
    if (a.ok && st.day === today && st.phase === 'done') {
      return { done: true, why: 'Apps Script\'s nightly pass for ' + today + ' is done (finished ' + (st.finishedAt || '?') + ')' };
    }
    return { done: false, why: 'Apps Script\'s nightly pass for ' + today + ' is not done yet (its state: day ' + (st.day || '—')
      + ', phase ' + (st.phase || 'idle') + ')' };
  },
  async seedSide(ask, d) {
    const st = await nState_(d);
    if (st.sessHave && Object.keys(st.sessHave).length) return null;
    if (!ask) return 'sessHave NOT copied (APPS_SCRIPT_URL / API_KEY not set): the sessions step will ask again for every week not marked as held';
    const a = await askAppsScript(ask, { cacheState: '1' });
    const have = ((a && a.state) || {} as J).sessHave;
    if (!have || typeof have !== 'object' || !Object.keys(have).length) return 'Apps Script\'s nightly state has no sessHave to copy';
    st.sessHave = have;
    await nSaveState_(d, st);
    return 'copied sessHave (' + Object.keys(have).length + ' brand-weeks) from Apps Script\'s ?cacheState, so the side run does not ask for those weeks again';
  },
  passDone: st => !st.day || st.phase === 'done',
  reset: nightlyReset,
  summary: st => 'day ' + (st.day || '—') + ' · phase ' + (st.phase || 'idle')
    + (st.book != null ? ' · book ' + st.book + ', row ' + (st.row || '—') : '')
    + ' · queued ' + ((st.pending || []).length) + ' ad report(s)'
    + (st.finishedAt ? ' · finished ' + st.finishedAt : '')
    + (st.lastError ? ' · last error [' + (st.lastErrorAt || '?') + '] ' + st.lastError : ''),
};

export const V2_TIMER: AdsTimer = {
  name: V2_JOB,
  replaces: 'v2Tick (V2Nightly.gs, every 10 min): orders with an orders count and ad units, after the main pass\'s heavy steps',
  schedule: { everyMinutes: 10 },
  leaseMs: 6 * MIN,                                   // V2N_RUNNING: another tick within 6 minutes is skipped
  stateKey: V2N_KEY,
  writes: ['v2_weekly', 'v2_dailyAsin', 'v2_adsAsin', 'v2_adsAsinDay'],
  // It waits for the MAIN nightly's pass (NIGHTLY_STATE) and checks against its `weekly`: both must be Sellora's.
  waiting(skip) {
    const n = liveCheck(NIGHTLY_TIMER.writes, skip, NIGHTLY_TIMER.waiting(skip));
    return n.live ? [] : ['the nightly is not live here yet: v2 follows its pass and checks against its weekly cache (switch both the same day)'];
  },
  tick: v2Tick,
  async appsScriptDone(ask, d) {
    // Apps Script's round ends by writing v2_adsAsin and v2_adsAsinDay together.
    const a = await askAppsScript(ask, { cache: 'v2_adsAsin' });
    const at = String(((a && a.data) || {} as J).at || ''), today = todayLocal(d);
    if (a.ok && at.slice(0, 10) === today) return { done: true, why: 'Apps Script\'s v2 round for ' + today + ' is done (v2_adsAsin written ' + at + ')' };
    return { done: false, why: 'Apps Script\'s v2 round for ' + today + ' is not done yet (its v2_adsAsin: ' + (a.ok ? 'written ' + (at || '?') : 'none') + ')' };
  },
  async seedSide(ask, d) {
    if (!ask) return 'the main nightly\'s step is read from side_NIGHTLY_STATE (APPS_SCRIPT_URL / API_KEY not set): v2 waits for a side nightly';
    d.mainNightly = async () => {
      const a = await askAppsScript(ask, { cacheState: '1' });
      if (!a.ok) throw new Error('Apps Script\'s ?cacheState answered ' + JSON.stringify(a).slice(0, 120));
      return (a.state || {}) as J;
    };
    return 'the main nightly\'s step is read from Apps Script\'s ?cacheState each tick (its pass runs there)';
  },
  passDone: (st, today) => st.phase === 'done' && st.day === today,
  reset: v2Reset,
  summary: st => 'round ' + (st.day || '—') + ' · phase ' + (st.phase || 'idle')
    + (st.phase === 'orders' ? ' · book ' + st.book + ', row ' + st.row : '')
    + (st.phase === 'adsGet' ? ' · waiting on ' + (st.pending || []).length + ' ad report(s)' : '')
    + (st.ordersAt ? ' · orders done ' + st.ordersAt : '')
    + (st.finishedAt ? ' · finished ' + st.finishedAt : '')
    + (st.missing && st.missing.length ? ' · ads MISSING ' + st.missing.map((m: J) => m.brand + ' ' + m.start + '..' + m.end).join(', ') : '')
    + (st.check ? ' · check ' + (st.check.bad.length ? st.check.bad.length + ' week(s) differ' : 'ok (' + st.check.checked + ' weeks)') : '')
    + (st.lastError ? ' · last error [' + (st.lastErrorAt || '?') + '] ' + st.lastError : ''),
};

/** A side match pass starts once Apps Script's pass of the day has gone quiet: MATCH_STATE is not shown by any Apps Script
 *  route, so "done" is read off its two caches — both written today after 14:00, and nothing new for this long. */
export const MATCH_SIDE_QUIET_MS = 30 * MIN;

/** Apps Script's pass of today is over when every cache it writes was written today at or after `fromHour` (script time)
 *  and nothing new came for 30 minutes — for the timers whose state no Apps Script route shows (match, dec). */
async function appsCachesQuiet(ask: AppsScriptAsk, d: TimerDeps, label: string, names: readonly string[], fromHour: number): Promise<SideCheck> {
  const today = todayLocal(d), from = today + ' ' + String(fromHour).padStart(2, '0') + ':00';
  const quiet = formatDate(new Date(d.now() - MATCH_SIDE_QUIET_MS), d.tz, 'yyyy-MM-dd HH:mm');
  const at: string[] = [];
  for (const n of names) {
    const a = await askAppsScript(ask, { cache: n });
    at.push(a.ok ? String(((a.data || {}) as J).at || '') : '');
  }
  const seen = names.map((n, i) => n + (i ? ' ' : ' written ') + (at[i] || 'never')).join(', ');
  if (at.every(x => x >= from) && at.every(x => x <= quiet)) {
    return { done: true, why: 'Apps Script\'s ' + label + ' for ' + today + ' looks done (' + seen + '; nothing new for 30 minutes)' };
  }
  return { done: false, why: 'Apps Script\'s ' + label + ' for ' + today + ' is not done yet (' + seen + '): it counts as done once '
    + (names.length > 2 ? 'all are' : names.length === 2 ? 'both are' : 'it is') + ' from today after ' + from.slice(11) + ' and nothing new came for 30 minutes' };
}

/** A side match pass of one part (13c split): never a first fill on the same keys as Apps Script (the side copy must start
 *  from Sellora's mirrored cache), and only once Apps Script's pass of the day has written the part's cache and gone quiet. */
async function matchSideDone(ask: AppsScriptAsk, d: TimerDeps, part: MatchPart): Promise<SideCheck> {
  const fill = await matchWouldFill(d, part);
  if (fill.length) {
    const c = part.caches.join(' / ');
    return { done: false, why: 'a side pass now would be a FIRST FILL for ' + fill.join(', ') + ' (up to 2 years of reports, on the same keys as '
      + 'Apps Script): Sellora\'s ' + c + (part.caches.length > 1 ? ' do' : ' does') + ' not reach back far enough. Run the mirror first' };
  }
  return appsCachesQuiet(ask, d, 'match pass', part.caches, MATCH_START_HOUR);
}

export const MATCH_TIMER: AdsTimer = {
  name: MATCH_JOB,
  replaces: 'matchTick (AmazonMatch.gs, every 10 min), its Ads console part: matchAds (SP, SB, SD per day), a pass a day after 14:00',
  schedule: { everyMinutes: 10 },
  leaseMs: 7 * MIN,                                   // MATCH_LEASE: another tick within 7 minutes is skipped
  stateKey: MATCH_KEY,
  writes: MATCH_ADS_PART.caches,
  waiting: () => [],                                  // it needs no other timer: it can move on its own
  tick: d => matchTick(d, MATCH_ADS_PART),
  appsScriptDone: (ask, d) => matchSideDone(ask, d, MATCH_ADS_PART),
  passDone: (st, today) => st.day === today && st.phase === 'done',
  reset: d => matchReset(d, MATCH_ADS_PART),
  summary: st => matchSummary(st, MATCH_ADS_PART.kinds),
};

/** 13c split (21 Dec 2026): matchTick's Business Reports part, matchBiz — the sales half, the first timer of "Sales from
 *  Amazon". Its own state (MATCH_BIZ_STATE) and lease (job:matchbiz); a scheduled pass never starts a first fill
 *  (MATCH_BIZ_PART.holdFirstFill): --allow-first-fill does, once. */
export const MATCH_BIZ_TIMER: AdsTimer = {
  name: MATCH_BIZ_JOB,
  replaces: 'matchTick (AmazonMatch.gs, every 10 min), its Business Reports part: matchBiz (Seller Central by date), a pass a day after 14:00',
  schedule: { everyMinutes: 10 },
  leaseMs: 7 * MIN,                                   // MATCH_LEASE, its own: job:matchbiz
  stateKey: MATCH_BIZ_KEY,
  writes: MATCH_BIZ_PART.caches,
  waiting: () => [],                                  // it needs no other timer: it can move on its own
  tick: d => matchTick(d, MATCH_BIZ_PART),
  appsScriptDone: (ask, d) => matchSideDone(ask, d, MATCH_BIZ_PART),
  passDone: (st, today) => st.day === today && st.phase === 'done',
  reset: d => matchReset(d, MATCH_BIZ_PART),
  actions: { '--allow-first-fill': d => matchAllowFill(d, MATCH_BIZ_PART) },
  summary: st => matchSummary(st, MATCH_BIZ_PART.kinds),
};

/** The sales halves of nightlyTick and v2Tick, from sellora.orders (nightly-sales.ts). No Amazon call, so a side run may go at any time; it is held against
 *  the sheets' own figures, so it waits until Apps Script's pass of the day has written them. */
export const NIGHTLY_SALES_TIMER: AdsTimer = {
  name: NS_JOB,
  replaces: 'nightlyTick (Nightly.gs) daily + weekly and v2Tick (V2Nightly.gs) orders: daily, weekly, dailyAsin, v2_weekly, v2_dailyAsin, from Sellora\'s own orders, in the morning and after the US day',
  schedule: { everyMinutes: 10 },
  leaseMs: 9 * MIN,
  stateKey: NS_KEY,
  writes: NS_CACHES,
  // Two timers never write one cache (rule 12): on the day the whole nightly goes live here it builds these itself, and this one stops.
  waiting: skip => (liveCheck(NIGHTLY_TIMER.writes, skip, NIGHTLY_TIMER.waiting(skip)).live ? ['the nightly is live here and builds these caches itself'] : []),
  tick: nightlySalesTick,
  appsScriptDone: (ask, d) => appsCachesQuiet(ask, d, 'sales part of the nightly', NS_CACHES, 5),
  passDone: st => !st.phase || st.phase === 'done',
  reset: nsReset,
  needs: s => {
    const miss = NEEDS['the database (cache, state, job log)']!(s.config).filter(n => !s.config[n]).map(String);
    return miss.length || (s.cacheDocs && s.props && s.scratch && s.orders) ? miss : ['SUPABASE_URL', 'SUPABASE_SERVICE_KEY'];
  },
  noAmazon: true,
  summary: nsSummary,
};

/** The 07:00 / 19:00 read that is due by now: today 19:00, today 07:00, or (before 07:00) yesterday 19:00. */
export function entSlot(d: TimerDeps): string {
  const h = hourLocal(d), today = todayLocal(d);
  const last = [...ENT_HOURS].reverse().find(x => h >= x);
  if (last != null) return today + ' ' + String(last).padStart(2, '0') + ':00';
  return formatDate(new Date(d.now() - 86400000), d.tz, 'yyyy-MM-dd') + ' ' + String(ENT_HOURS.at(-1)).padStart(2, '0') + ':00';
}

export const ENT_TIMER: AdsTimer = {
  name: ENT_JOB,
  replaces: 'entTick (AdsEntities.gs, daily at 07:00 and 19:00): the Sponsored Products set-up (ids, bids, negatives) into adEntities',
  schedule: { atHours: ENT_HOURS },
  leaseMs: 6 * MIN,                                   // ENT_LEASE: another read within 6 minutes is skipped
  stateKey: null,
  writes: ['adEntities'],
  waiting: () => [],
  tick: entTick,
  readState: async d => (await cacheRead_(d, 'adEntities')) || {},
  async appsScriptDone(ask, d) {
    // Its read ends by writing adEntities, stamped with the time the read began: done once that is at or after the slot.
    const slot = entSlot(d);
    const a = await askAppsScript(ask, { cache: 'adEntities' });
    const at = a.ok ? String(((a.data || {}) as J).at || '') : '';
    if (at && at >= slot) return { done: true, why: 'Apps Script\'s ' + slot.slice(11) + ' read of adEntities is done (written ' + at + ')' };
    return { done: false, why: 'Apps Script\'s read of adEntities due at ' + slot + ' is not done yet (its adEntities: ' + (at ? 'written ' + at : 'none') + ')' };
  },
  passDone: () => true,                               // one tick reads everything
  summary: entSummary,
};

export const DEC_TIMER: AdsTimer = {
  name: DEC_JOB,
  replaces: 'decStart (AdsDecide.gs, daily at 15:00) + decTick (every 10 min while a pass runs): search terms, targets, placements — settled and recent',
  schedule: { everyMinutes: 10 },
  leaseMs: 7 * MIN,                                   // DEC_LEASE: another tick within 7 minutes is skipped
  stateKey: DEC_KEY,
  writes: Object.keys(DEC_JOBS),
  waiting: () => [],                                  // it needs no other timer: it can move on its own
  tick: decTick,
  appsScriptDone: (ask, d) => appsCachesQuiet(ask, d, 'dec pass', Object.keys(DEC_JOBS), DEC_START_HOUR),
  async seedSide(ask, d) {
    // Once Amazon refused the optional columns, Apps Script asks without them for good (DEC_STATE.noOpt, its report names
    // end -b). Its caches say so (cols: 'without …'): the side run asks the same way, so Amazon hands back the same reports.
    const st = await decState_(d);
    if (st.noOpt || !ask) return null;
    const a = await askAppsScript(ask, { cache: 'stSettled' });
    const cols = a.ok ? String(((a.data || {}) as J).cols || '') : '';
    if (!cols.startsWith('without ')) return null;
    st.noOpt = cols.slice('without '.length);
    await decSave_(d, st);
    return 'Apps Script asks without the optional columns (' + st.noOpt + '): so does this side run (the same report names, -b)';
  },
  passDone: (st, today) => st.day === today && st.phase === 'done',
  reset: decReset,
  summary: decSummary,
};

/** The 14- and 60-day search terms, targets and placements (windows.ts, 22 Dec 2026). Apps Script never built these caches, so
 *  naming them in MIRROR_SKIP takes nothing away from the mirror: it is only the switch that starts the timer. */
export const WINDOWS_TIMER: AdsTimer = {
  name: WIN_JOB,
  replaces: 'nothing in Apps Script (new, 22 Dec 2026): search terms, targets and placements of the last 14 and 60 days, a pass a day after 17:00',
  schedule: { everyMinutes: 10 },
  leaseMs: 7 * MIN,
  stateKey: WIN_KEY,
  writes: Object.keys(WIN_JOBS),
  waiting: () => [],                                  // it needs no other timer: it can move on its own
  tick: d => winTick(d),
  // No pass of its own to wait for: a side run waits for Apps Script's dec pass, which asks Amazon for the same kinds of report.
  appsScriptDone: (ask, d) => appsCachesQuiet(ask, d, 'dec pass', Object.keys(DEC_JOBS), DEC_START_HOUR),
  passDone: (st, today) => st.day === today && st.phase === 'done',
  reset: d => winReset(d),
  summary: st => winSummary(st),
};

/** Last week and this month, the same three reports (windows.ts, 29 Dec 2026). A timer of its own: with its six names in the
 *  windows timer's list, that one would stop until MIRROR_SKIP named them too. As windows: Apps Script never built these caches,
 *  so their names in MIRROR_SKIP are only the switch that starts the timer. */
export const PERIODS_TIMER: AdsTimer = {
  name: PER_JOB,
  replaces: 'nothing in Apps Script (new, 29 Dec 2026): search terms, targets and placements of last week and of this month so far, a pass a day after 16:00',
  schedule: { everyMinutes: 10 },
  leaseMs: 7 * MIN,
  stateKey: PER_KEY,
  writes: Object.keys(PER_JOBS),
  waiting: () => [],                                  // it needs no other timer: it can move on its own
  tick: perTick,
  // As windows: a side run waits for Apps Script's dec pass, which asks Amazon for the same kinds of report.
  appsScriptDone: (ask, d) => appsCachesQuiet(ask, d, 'dec pass', Object.keys(DEC_JOBS), DEC_START_HOUR),
  passDone: (st, today) => st.day === today && st.phase === 'done',
  reset: perReset,
  summary: perSummary,
};

/** Each campaign's daily budget and spend, saved every night (budgets.ts, 23 Dec 2026). As windows: Apps Script never built this
 *  cache, so its name in MIRROR_SKIP is only the switch that starts the timer. */
export const BUDGETS_TIMER: AdsTimer = {
  name: BUD_JOB,
  replaces: 'nothing in Apps Script (new, 23 Dec 2026): the daily budget and spend of every Sponsored Products campaign, a pass a day after 18:00',
  schedule: { everyMinutes: 10 },
  leaseMs: 7 * MIN,
  stateKey: BUD_KEY,
  writes: [BUD_CACHE],
  waiting: () => [],                                  // it needs no other timer: it can move on its own
  tick: budTick,
  // No pass of its own to wait for: a side run waits for Apps Script's dec pass, which asks Amazon for the same kind of report.
  appsScriptDone: (ask, d) => appsCachesQuiet(ask, d, 'dec pass', Object.keys(DEC_JOBS), DEC_START_HOUR),
  passDone: (st, today) => st.day === today && st.phase === 'done',
  reset: budReset,
  summary: budSummary,
};

/** Amazon's own record of ad changes, for PPC History (changes.ts, 26 Dec 2026). As budgets: its name in MIRROR_SKIP is only the switch. */
export const CHANGES_TIMER: AdsTimer = {
  name: CH_JOB,
  replaces: 'nothing in Apps Script (new, 26 Dec 2026): what was changed in Amazon\'s own ad screens (its change history), a pass a day after 20:00',
  schedule: { everyMinutes: 10 },
  leaseMs: 7 * MIN,
  stateKey: CH_KEY,
  writes: [CH_CACHE],
  waiting: () => [],                                  // it needs no other timer: it can move on its own
  tick: chTick,
  appsScriptDone: async () => ({ done: true, why: 'Apps Script never asks Amazon for the change history, so there is no pass to wait for' }),
  passDone: st => st.phase === 'done' && !st.reset,
  reset: chReset,
  summary: chSummary,
};

/** Amazon's Ad ID of every product ad, for pausing one in the bulk file (ad-ids.ts, 26 Dec 2026). As budgets: its name in MIRROR_SKIP is only the switch. */
export const AD_IDS_TIMER: AdsTimer = {
  name: AID_JOB,
  replaces: 'nothing in Apps Script (new, 26 Dec 2026): the Ad ID and state of every Sponsored Products product ad, a pass a day after 08:00',
  schedule: { everyMinutes: 10 },
  leaseMs: 7 * MIN,
  stateKey: AID_KEY,
  writes: [AID_CACHE],
  waiting: () => [],                                  // it needs no other timer: it can move on its own
  tick: aidTick,
  appsScriptDone: async () => ({ done: true, why: 'Apps Script never keeps the Ad IDs, so there is no pass to wait for' }),
  passDone: st => st.phase === 'done' && !st.reset,
  reset: aidReset,
  summary: aidSummary,
};

/** Which product an ad was for, the last 7, 14 and 60 days (ad-products.ts, 30 Dec 2026). As windows: its names in MIRROR_SKIP are only the switch. */
export const AD_PRODUCTS_TIMER: AdsTimer = {
  name: APR_JOB,
  replaces: 'nothing in Apps Script (new, 30 Dec 2026): the spend and sales of every advertised product in each campaign, the last 7, 14 and 60 days, a pass a day after 19:00',
  schedule: { everyMinutes: 10 },
  leaseMs: 7 * MIN,
  stateKey: APR_KEY,
  writes: Object.keys(APR_JOBS),
  waiting: () => [],                                  // it needs no other timer: it can move on its own
  tick: aprTick,
  // As windows: a side run waits for Apps Script's dec pass, which asks Amazon for the same kind of report.
  appsScriptDone: (ask, d) => appsCachesQuiet(ask, d, 'dec pass', Object.keys(DEC_JOBS), DEC_START_HOUR),
  passDone: (st, today) => st.day === today && st.phase === 'done',
  reset: aprReset,
  summary: aprSummary,
};

/** Today's list and the Campaign builder's ready words, made every night with the page's own code (today.ts, 24 Dec 2026). As budgets: its names in
 *  MIRROR_SKIP are only the switch that starts it. It makes no Amazon call, and needs no Amazon login: the database alone. */
export const TODAY_TIMER: AdsTimer = {
  name: TL_JOB,
  replaces: 'nothing in Apps Script (new, 24 Dec 2026): Today\'s list and the Campaign builder\'s ready words, made when the night\'s ad reports are in',
  schedule: { everyMinutes: 10 },
  leaseMs: 7 * MIN,
  stateKey: TL_KEY,
  writes: TL_CACHES,
  waiting: () => tlWaiting(),
  tick: d => tlTick(d),
  appsScriptDone: async () => ({ done: true, why: 'it reads only what Sellora keeps, so there is no Apps Script pass to wait for' }),
  passDone: st => st.phase === 'done' && !st.reset,
  reset: tlReset,
  needs: s => { const c = s.config, l = NEEDS['the database (cache, state, job log)']!(c).filter(n => !c[n]).map(String); return l.length || (s.cacheDocs && s.props && s.scratch) ? l : ['SUPABASE_URL', 'SUPABASE_SERVICE_KEY']; },
  summary: tlSummary,
  noAmazon: true,
};

/** Last night's figures, saved into the weekly store before anybody opens a page (week-save.ts, 25 Dec 2026). As today: its name in MIRROR_SKIP is only the
 *  switch, there is no Amazon call and no Amazon login. The database and the page's files are all it needs. */
export const WEEK_SAVE_TIMER: AdsTimer = {
  name: WS_JOB,
  replaces: 'nothing in Apps Script (new, 25 Dec 2026): the first page of the day, which saved last night\'s figures into the weekly store',
  schedule: { everyMinutes: 10 },
  leaseMs: 15 * MIN,                                  // the page's code 4 minutes at most, the save 5, reading back 1
  stateKey: WS_KEY,
  writes: WS_CACHES,
  waiting: () => tlWaiting(),
  tick: d => wsTick(d),
  appsScriptDone: async () => ({ done: true, why: 'it reads only what Sellora keeps, so there is no Apps Script pass to wait for' }),
  passDone: st => st.phase === 'done' && !st.reset,
  reset: wsReset,
  needs: TODAY_TIMER.needs!,
  summary: wsSummary,
  noAmazon: true,
};

/** Sellora's figures against Amazon's once a day, and the live feed every ten minutes (figures-check.ts, 2 Jan 2027). As today: its name in MIRROR_SKIP is
 *  only the switch, there is no Amazon call and no Amazon login. */
export const FIGURES_TIMER: AdsTimer = {
  name: FC_JOB,
  replaces: 'nothing in Apps Script (new, 2 Jan 2027): a daily comparison with Amazon\'s own totals, and a look at the live feed every 10 minutes',
  schedule: { everyMinutes: 10 },
  leaseMs: 7 * MIN,
  stateKey: FC_KEY,
  writes: [FC_CACHE],
  waiting: () => [],                                  // it needs no other timer: it can move on its own
  tick: figuresTick,
  appsScriptDone: async () => ({ done: true, why: 'it reads only what Sellora keeps, so there is no Apps Script pass to wait for' }),
  passDone: st => !!st.look && !st.reset,
  reset: figuresReset,
  needs: TODAY_TIMER.needs!,
  summary: figuresSummary,
  noAmazon: true,
};

/** Every finished month's ad figures per product, kept for good for Dashboard › Overview (ad-months.ts, 2 Jan 2027). As figures: its name in MIRROR_SKIP
 *  is only the switch, there is no Amazon call and no Amazon login. */
export const AD_MONTHS_TIMER: AdsTimer = {
  name: AM_JOB,
  replaces: 'nothing in Apps Script (new, 2 Jan 2027): the finished months of the nightly run\'s ad figures per product, added up once a day and kept',
  schedule: { everyMinutes: 30 },
  leaseMs: 7 * MIN,
  stateKey: AM_KEY,
  writes: [AM_CACHE],
  waiting: () => [],                                  // it needs no other timer: it reads adsAsinDay, whoever wrote it
  tick: adMonthsTick,
  appsScriptDone: async () => ({ done: true, why: 'it reads only what Sellora keeps, so there is no Apps Script pass to wait for' }),
  passDone: (st, today) => st.day === today && !st.reset,
  reset: adMonthsReset,
  needs: TODAY_TIMER.needs!,
  summary: adMonthsSummary,
  noAmazon: true,
};

export const ADS_TIMERS: AdsTimer[] = [NIGHTLY_TIMER, V2_TIMER, MATCH_TIMER, MATCH_BIZ_TIMER, NIGHTLY_SALES_TIMER, ENT_TIMER, DEC_TIMER, WINDOWS_TIMER, PERIODS_TIMER, BUDGETS_TIMER, CHANGES_TIMER, AD_IDS_TIMER, AD_PRODUCTS_TIMER, TODAY_TIMER, WEEK_SAVE_TIMER, FIGURES_TIMER, AD_MONTHS_TIMER, LIVE_TIMER, LM_TIMER, APM_TIMER, KWS_TIMER, STYLE_TIMER];

/** The setting names an ads timer needs that are not set: both brands' SP-API and Ads logins, and the database. The live
 *  job needs the same (the Sales API, the Ads reports). */
export function adsTimerMissing(s: Services): string[] {
  const c = s.config;
  const need = [...NEEDS['Amazon SP-API, Ridhi (SP)']!(c), ...NEEDS['Amazon SP-API, CPC']!(c), ...NEEDS['Amazon Ads, Ridhi (SP)']!(c),
    ...NEEDS['Amazon Ads, CPC']!(c), ...NEEDS['the database (cache, state, job log)']!(c)];
  const missing = need.filter(n => !c[n]).map(String);
  if (!missing.length && (!s.cacheDocs || !s.props || !s.scratch)) missing.push('SUPABASE_URL', 'SUPABASE_SERVICE_KEY');
  return missing;
}

/** The setting names one timer misses: its own `needs`, else the ads timers' list. */
export const timerMissing = (t: AdsTimer, s: Services): string[] => (t.needs ? t.needs(s) : adsTimerMissing(s));

/** The ads module's jobs (modules/index.ts moduleJobs): each timer ready, or left out with the names it misses. A timer the
 *  scheduler starts always writes the REAL names (it only starts live ones: core/jobs/scheduler.ts). A timer with its own
 *  `rate` does nothing on a run that is not its time (lm: every 10 minutes, every 5 while a full pass runs). */
export function adsJobs(s: Services, log?: TimerLog, now?: () => number): (JobDef | { skipped: string; missing: string[] })[] {
  const skip = mirrorSkipOf(s.config);
  return ADS_TIMERS.map(t => {
    const missing = timerMissing(t, s);
    return missing.length ? { skipped: t.name, missing } : {
      name: t.name, replaces: t.replaces, schedule: t.schedule, leaseMs: t.leaseMs, writes: t.writes, waiting: t.waiting(skip),
      run: async () => {
        const d = timerDeps(s, naming(false), { ...(log ? { log } : {}), ...(now ? { now } : {}) });   // `now`: a test's clock
        const not = t.rate ? await t.rate(d) : null;
        return not ? { details: { note: not } } : t.tick(d);
      },
    };
  });
}
