/* THE ADS TIMERS (batch 13, 8 Dec 2026): what each one is, for the scheduler and for the by-hand command (npm run adsjobs).
 *
 * Each timer says: when it runs, its lease, the stored value it keeps (sellora.job_cursor), the MIRRORED caches it writes
 * (core/jobs/live.ts: it is LIVE only when every one of them is in MIRROR_SKIP), what else holds it back, how to tell that
 * Apps Script's SAME pass is done today (a side run by hand starts only then: core/jobs/side-run.ts), and its tick.
 * The scheduler runs a timer only when it is live and TIMERS = 1, always with the REAL names. A timer whose settings are
 * missing is LEFT OUT with the names (both brands' SP-API and Ads logins, and the database).
 *   13a: nightly. 13b–13d add v2, match, ent, dec here. */
import type { Services } from '../../../core/services.ts';
import { NEEDS } from '../../../core/config/env.ts';
import type { JobDef, Schedule } from '../../../core/jobs/scheduler.ts';
import type { JobResult } from '../../../core/jobs/runner.ts';
import { naming } from '../../../core/jobs/live.ts';
import { askAppsScript, type AppsScriptAsk, type SideCheck } from '../../../core/jobs/side-run.ts';
import type { J } from '../plumbing.ts';
import { timerDeps, todayLocal, type TimerDeps, type TimerLog } from './deps.ts';
import { NIGHTLY_JOB, NIGHTLY_STATE, nState_, nSaveState_, nightlyReset, nightlyTick, nightlyWaiting } from './nightly.ts';

export interface AdsTimer {
  name: string;
  replaces: string;
  schedule: Schedule;
  leaseMs: number;
  stateKey: string;
  writes: readonly string[];
  waiting: () => string[];
  tick: (d: TimerDeps) => Promise<JobResult>;
  /** Is Apps Script's same pass done today? Asked read-only, before a side run by hand. */
  appsScriptDone: (ask: AppsScriptAsk, d: TimerDeps) => Promise<SideCheck>;
  /** Before a side run: copy what its side state cannot know from Apps Script (a note for the screen, or null). */
  seedSide?: (ask: AppsScriptAsk | null, d: TimerDeps) => Promise<string | null>;
  /** The pass is finished (or there is none): --until-done stops. */
  passDone: (st: J) => boolean;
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
  waiting: nightlyWaiting,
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

export const ADS_TIMERS: AdsTimer[] = [NIGHTLY_TIMER];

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
  const missing = adsTimerMissing(s);
  return ADS_TIMERS.map(t => (missing.length ? { skipped: t.name, missing } : {
    name: t.name, replaces: t.replaces, schedule: t.schedule, leaseMs: t.leaseMs, writes: t.writes, waiting: t.waiting(),
    run: () => t.tick(timerDeps(s, naming(false), log ? { log } : {})),
  }));
}
