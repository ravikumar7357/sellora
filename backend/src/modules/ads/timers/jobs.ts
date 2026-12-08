/* THE ADS TIMERS (batch 13, 8 Dec 2026): what each one is, for the scheduler and for the by-hand command (npm run adsjobs).
 *
 * Each timer says: when it runs, its lease, the stored value it keeps (sellora.job_cursor), the MIRRORED caches it writes
 * (core/jobs/live.ts: it is LIVE only when every one of them is in MIRROR_SKIP), what else holds it back, how to tell that
 * Apps Script's SAME pass is done today (a side run by hand starts only then: core/jobs/side-run.ts), and its tick.
 * The scheduler runs a timer only when it is live and TIMERS = 1, always with the REAL names. A timer whose settings are
 * missing is LEFT OUT with the names (both brands' SP-API and Ads logins, and the database).
 *   13a: nightly. 13b: v2. 13c–13d add match, ent, dec here. */
import type { Services } from '../../../core/services.ts';
import { NEEDS } from '../../../core/config/env.ts';
import type { JobDef, Schedule } from '../../../core/jobs/scheduler.ts';
import type { JobResult } from '../../../core/jobs/runner.ts';
import { naming } from '../../../core/jobs/live.ts';
import { liveCheck, mirrorSkipOf } from '../../../core/jobs/live.ts';
import { askAppsScript, type AppsScriptAsk, type SideCheck } from '../../../core/jobs/side-run.ts';
import type { J } from '../plumbing.ts';
import { timerDeps, todayLocal, type TimerDeps, type TimerLog } from './deps.ts';
import { NIGHTLY_JOB, NIGHTLY_STATE, nState_, nSaveState_, nightlyReset, nightlyTick, nightlyWaiting } from './nightly.ts';
import { V2N_KEY, V2_JOB, v2Reset, v2Tick } from './v2.ts';

export interface AdsTimer {
  name: string;
  replaces: string;
  schedule: Schedule;
  leaseMs: number;
  stateKey: string;
  writes: readonly string[];
  /** What else holds it back, given MIRROR_SKIP (a timer that needs another timer live first says so). */
  waiting: (skip: readonly string[]) => string[];
  tick: (d: TimerDeps) => Promise<JobResult>;
  /** Is Apps Script's same pass done today? Asked read-only, before a side run by hand. */
  appsScriptDone: (ask: AppsScriptAsk, d: TimerDeps) => Promise<SideCheck>;
  /** Before a side run: copy what its side state cannot know from Apps Script (a note for the screen, or null). */
  seedSide?: (ask: AppsScriptAsk | null, d: TimerDeps) => Promise<string | null>;
  /** The pass is finished (or there is none to do): --until-done stops. `today` = the script's day. */
  passDone: (st: J, today: string) => boolean;
  /** The editor's "run now": the next tick starts a fresh pass whatever the hour. */
  reset: (d: TimerDeps) => Promise<J>;
  /** One line about the state, for the screen. */
  summary: (st: J) => string;
}

const MIN = 60_000;

export const NIGHTLY_TIMER: AdsTimer = {
  name: NIGHTLY_JOB,
  replaces: 'nightlyTick (Nightly.gs, every 10 min): weekly, adsAsk, adsGet, sess (+ daily, shop from batch 11)',
  schedule: { everyMinutes: 10 },
  leaseMs: 9 * MIN,
  stateKey: NIGHTLY_STATE,
  // `daily` is written by the nightly's shop step (batch 11): it is in the list so the nightly can only go live with it.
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

export const ADS_TIMERS: AdsTimer[] = [NIGHTLY_TIMER, V2_TIMER];

/** The setting names an ads timer needs that are not set: both brands' SP-API and Ads logins, and the database. */
export function adsTimerMissing(s: Services): string[] {
  const c = s.config;
  const need = [...NEEDS['Amazon SP-API, Ridhi (SP)']!(c), ...NEEDS['Amazon SP-API, CPC']!(c), ...NEEDS['Amazon Ads, Ridhi (SP)']!(c),
    ...NEEDS['Amazon Ads, CPC']!(c), ...NEEDS['the database (cache, state, job log)']!(c)];
  const missing = need.filter(n => !c[n]).map(String);
  if (!missing.length && (!s.cacheDocs || !s.props || !s.scratch)) missing.push('SUPABASE_URL', 'SUPABASE_SERVICE_KEY');
  return missing;
}

/** The ads module's jobs (modules/index.ts moduleJobs): each timer ready, or left out with the names it misses. A timer the
 *  scheduler starts always writes the REAL names (it only starts live ones: core/jobs/scheduler.ts). */
export function adsJobs(s: Services, log?: TimerLog): (JobDef | { skipped: string; missing: string[] })[] {
  const missing = adsTimerMissing(s), skip = mirrorSkipOf(s.config);
  return ADS_TIMERS.map(t => (missing.length ? { skipped: t.name, missing } : {
    name: t.name, replaces: t.replaces, schedule: t.schedule, leaseMs: t.leaseMs, writes: t.writes, waiting: t.waiting(skip),
    run: () => t.tick(timerDeps(s, naming(false), log ? { log } : {})),
  }));
}
