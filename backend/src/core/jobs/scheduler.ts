/* WHEN JOBS RUN — Apps Script's time triggers, on the script's clock (SCRIPT_TZ, Asia/Kolkata), BEHIND THE SWITCH TIMERS.
 *
 *   TIMERS ≠ 1 (local, test): nothing is scheduled. A job runs only when someone runs it (npm run mirror …).
 *   TIMERS = 1 (the live server, once a job has moved here): each job runs at its times, through the runner (one job_runs
 *               row per run, a lease so it never runs twice at once).
 *
 * The schedules are Apps Script's trigger kinds:
 *   { everyMinutes: n }     .everyMinutes(n)            — at minutes 0, n, 2n … of each hour (n = 1, 5, 10, 15, 30)
 *   { everyHours: n }       .everyHours(n)              — at hh:00, every n hours from midnight
 *   { atHours: [h, …] }     .atHour(h).everyDays(1)     — once a day at each h:00
 * Apps Script fires "some time in that minute / hour"; this fires at the start of it.
 * LIVE OR SIDE (batch 13, core/jobs/live.ts): a job that names the mirrored caches it `writes` is planned only when it is
 * LIVE (every one of them in MIRROR_SKIP, nothing `waiting`); otherwise it is not planned at all — its Apps Script twin
 * still runs. start() logs each such job, live or waiting with the names still missing, whatever TIMERS says.
 * KICK AND CHAIN (batch 12, Vansh; additive): kick(job, ms) runs a PLANNED job once, ms from now — Apps Script's one-off
 * trigger (kwscout:run → kwsKick 1 s later; aiLearnStyle's next step 60 s later). A run whose result has againInMs is kicked
 * again that much later ('chain'). Both do nothing unless TIMERS = 1 and the job is planned here (live); a kick replaces
 * the job's waiting kick (as kwsAsk_ deleted the old kwsKick trigger); every run goes through the runner and its lease
 * like any run (a held lease = skipped); stop() cancels every waiting kick and chain, so no timer is left behind.
 * LATE (2 Jan 2027): a job with fixed hours ({ atHours }) whose hour passed while the server was not there (a deploy, a restart)
 * runs later the same day, ONCE: a few minutes after the start (LATE_AFTER_MS), one such job after the other, through the
 * runner (details.via = 'late'). job_runs says whether it is late, and is asked again under the job's lease, so it never runs
 * twice for one hour. Not late: a job that began at its hour or after it, whatever came of it (a failed run, one cut off by a
 * restart: started again by itself it could stop the server again and again); a job that never ran here (one switched on today waits for its
 * hour); an hour of yesterday. Two missed hours of one day are one run. The other schedules come round again by themselves. */
import type { JobResult, JobRun, JobRunner, RunOptions } from './runner.ts';
import { liveReport } from './live.ts';

export type Schedule = { everyMinutes: number } | { everyHours: number } | { atHours: number[] };

export interface JobDef extends RunOptions {
  name: string;
  /** What it replaces in Apps Script (for the docs and the log). */
  replaces: string;
  schedule: Schedule;
  run: () => Promise<JobResult>;
  /** The caches the cache mirror copies today that this job writes (core/jobs/live.ts). Not given = it writes none. */
  writes?: readonly string[];
  /** What else holds it back from going live (e.g. "phases daily, shop not built yet (batch 11)"). */
  waiting?: readonly string[];
}

const wallFmt = new Map<string, Intl.DateTimeFormat>();
function wall(tz: string, at: Date): { h: number; m: number } {
  let f = wallFmt.get(tz);
  if (!f) { f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', hour: 'numeric', minute: 'numeric' }); wallFmt.set(tz, f); }
  const p: Record<string, number> = {};
  for (const x of f.formatToParts(at)) if (x.type === 'hour' || x.type === 'minute') p[x.type] = Number(x.value);
  return { h: p.hour! % 24, m: p.minute! };
}

function due(s: Schedule, h: number, m: number): boolean {
  if ('everyMinutes' in s) return m % Math.max(1, s.everyMinutes) === 0;
  if ('everyHours' in s) return m === 0 && h % Math.max(1, s.everyHours) === 0;
  return m === 0 && s.atHours.includes(h);
}

/** The next instant after `after` (to the minute) when the schedule fires, on the clock of `tz`. */
export function nextRun(s: Schedule, after: Date, tz: string): Date {
  let t = Math.floor(after.getTime() / 60_000) * 60_000 + 60_000;
  for (let i = 0; i < 2 * 24 * 60 + 5; i++, t += 60_000) {
    const w = wall(tz, new Date(t));
    if (due(s, w.h, w.m)) return new Date(t);
  }
  throw new Error('this schedule never fires: ' + JSON.stringify(s));
}

/** A late run waits this long after the start: longer than deploy-sellora.sh waits for a new version to be healthy, and after
 *  several deploys in a row it comes once, after the last one. */
export const LATE_AFTER_MS = 5 * 60_000;
/** A run that began this little before its hour is that hour's run (a timer that fires a moment early, a run by hand just before). */
export const LATE_EARLY_MS = 5 * 60_000;

/** The last of a job's fixed hours that has come today, on the clock of `tz`; null = none yet, or no fixed hours. */
export function lastHourToday(s: Schedule, at: Date, tz: string): Date | null {
  if (!('atHours' in s)) return null;
  for (let t = Math.floor(at.getTime() / 60_000) * 60_000; ; t -= 60_000) {
    const w = wall(tz, new Date(t));
    if (due(s, w.h, w.m)) return new Date(t);
    if (w.h === 0 && w.m === 0) return null;
  }
}

export interface SchedulerDeps {
  runner: JobRunner;
  tz: string;
  timersOn: boolean;
  /** With timersOn false: the only jobs that still run on their own (TIMERS_ONLY: cacheMirror, jobRunsTrim). */
  only?: readonly string[];
  /** MIRROR_SKIP as a list (core/jobs/live.ts mirrorSkipOf). */
  mirrorSkip?: readonly string[];
  /** When a job's newest run began (the runner's log: lastStart). Without it no job is ever late. */
  lastRun?: (job: string) => Promise<Date | null>;
  logger?: { info(o: object, msg: string): void };
  now?: () => Date;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (t: unknown) => void;
}

export class Scheduler {
  private readonly deps: SchedulerDeps;
  private timers = new Map<string, unknown>();
  /** The planned jobs by name (kick looks them up) and each one's waiting kick or chained run (one at most). */
  private jobs = new Map<string, JobDef>();
  private kicks = new Map<string, unknown>();
  /** The one timer that looks for late jobs after the start. */
  private late: unknown;
  readonly planned = new Map<string, Date>();
  constructor(deps: SchedulerDeps) { this.deps = deps; }

  /** Plans every job. With TIMERS off it plans nothing and says so. Answers how many jobs are planned. */
  start(jobs: JobDef[]): number {
    const report = liveReport(jobs, this.deps.mirrorSkip ?? []);
    for (const r of report) {
      if (r.live) this.deps.logger?.info({ job: r.job }, 'job is LIVE: every cache it writes is in MIRROR_SKIP');
      else this.deps.logger?.info({ job: r.job, notInMirrorSkip: r.missing, waiting: r.waiting },
        'job is WAITING (not live): its timer does not run here; a run by hand writes side_ copies');
    }
    const waiting = new Set(report.filter(r => !r.live).map(r => r.job));
    const ready = jobs.filter(j => !waiting.has(j.name));
    if (!this.deps.timersOn) {
      const only = ready.filter(j => (this.deps.only ?? []).includes(j.name));
      this.deps.logger?.info({ jobs: ready.filter(j => !only.includes(j)).map(j => j.name), only: only.map(j => j.name) },
        only.length ? 'TIMERS is not 1: only the TIMERS_ONLY jobs run on their own' : 'TIMERS is not 1: no job runs on its own (run them by hand)');
      for (const j of only) this.plan(j);   // planned, but not kickable: kick() still needs TIMERS = 1
      this.lookForLate(only);
      return only.length;
    }
    for (const j of ready) { this.jobs.set(j.name, j); this.plan(j); }
    this.lookForLate(ready);
    return ready.length;
  }

  private plan(j: JobDef): void {
    const now = (this.deps.now ?? (() => new Date()))();
    const at = nextRun(j.schedule, now, this.deps.tz);
    this.planned.set(j.name, at);
    const set = this.deps.setTimer ?? ((fn: () => void, ms: number) => { const t = setTimeout(fn, ms); return t; });
    this.timers.set(j.name, set(() => {
      void this.deps.runner.runJob(j.name, j.run, j).then((r: JobRun) => { if (this.timers.has(j.name)) { this.plan(j); this.chain(j, r); } });
    }, Math.max(0, at.getTime() - now.getTime())));
    this.deps.logger?.info({ job: j.name, next: at.toISOString() }, 'job planned');
  }

  /** After every job is planned (so an hour that comes between the two is in one of them): one timer, when an hour of today has passed. */
  private lookForLate(jobs: JobDef[]): void {
    const now = (this.deps.now ?? (() => new Date()))();
    const maybe = this.deps.lastRun ? jobs.filter(j => lastHourToday(j.schedule, now, this.deps.tz)) : [];
    if (!maybe.length) return;
    const set = this.deps.setTimer ?? ((fn: () => void, ms: number) => setTimeout(fn, ms));
    this.late = set(() => void this.runLate(maybe), LATE_AFTER_MS);
  }

  /** One after the other: their hours are apart so that they do not all work at once. */
  private async runLate(jobs: JobDef[]): Promise<void> {
    for (const j of jobs) {
      if (!this.timers.has(j.name)) return;   // stopped
      if (this.deps.runner.isRunning(j.name) || !(await this.isLate(j)) || !this.timers.has(j.name)) continue;
      this.deps.logger?.info({ job: j.name }, 'job runs late: its hour passed while the server was not there');
      this.chain(j, await this.deps.runner.runJob(j.name, j.run, { ...j, via: 'late', still: () => this.isLate(j) }));
    }
  }

  private async isLate(j: JobDef): Promise<boolean> {
    const hour = lastHourToday(j.schedule, (this.deps.now ?? (() => new Date()))(), this.deps.tz);
    if (!hour) return false;
    try {
      const last = await this.deps.lastRun!(j.name);
      return last !== null && last.getTime() < hour.getTime() - LATE_EARLY_MS;
    } catch (e) {
      // not known = not run: it waits for its next hour, as before
      this.deps.logger?.info({ job: j.name, error: String(e instanceof Error ? e.message : e).slice(0, 300) }, 'could not see whether the job is late');
      return false;
    }
  }

  /** Run a planned job once, delayMs from now (its waiting kick, if any, is replaced). false = nothing will happen: TIMERS is
   *  not 1, or the job is not planned here (not live, left out, or the scheduler stopped). */
  kick(job: string, delayMs: number, via: 'kick' | 'chain' = 'kick'): boolean {
    const j = this.jobs.get(job);
    if (!j || !this.deps.timersOn) {
      this.deps.logger?.info({ job, via }, 'kick ignored: TIMERS is not 1 or the job is not planned here (its own timer starts it)');
      return false;
    }
    const old = this.kicks.get(job);
    if (old !== undefined) this.clear(old);
    const set = this.deps.setTimer ?? ((fn: () => void, ms: number) => setTimeout(fn, ms));
    const ms = Math.max(0, Math.round(delayMs) || 0);
    const t = set(() => {
      if (this.kicks.get(job) === t) this.kicks.delete(job);
      void this.deps.runner.runJob(j.name, j.run, { ...j, via }).then((r: JobRun) => this.chain(j, r));
    }, ms);
    this.kicks.set(job, t);
    this.deps.logger?.info({ job, via, inMs: ms }, via === 'chain' ? 'job runs again (chained)' : 'job kicked');
    return true;
  }

  /** A run that asked to go on (againInMs) is kicked again — only while the scheduler runs. */
  private chain(j: JobDef, r: JobRun): void {
    if (r.againInMs && r.againInMs > 0 && this.jobs.has(j.name)) this.kick(j.name, r.againInMs, 'chain');
  }

  private clear(t: unknown): void {
    (this.deps.clearTimer ?? ((x: unknown) => clearTimeout(x as ReturnType<typeof setTimeout>)))(t);
  }

  stop(): void {
    for (const t of this.timers.values()) this.clear(t);
    for (const t of this.kicks.values()) this.clear(t);
    if (this.late !== undefined) this.clear(this.late);
    this.late = undefined;
    this.timers.clear();
    this.kicks.clear();
    this.jobs.clear();
    this.planned.clear();
  }
}
