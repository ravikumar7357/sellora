/* WHEN JOBS RUN — Apps Script's time triggers, on the script's clock (SCRIPT_TZ, Asia/Kolkata), BEHIND THE SWITCH TIMERS.
 *
 *   TIMERS ≠ 1 (local, test): nothing is scheduled. A job runs only when someone runs it (sellora adsjobs …).
 *   FILL FROM AMAZON (19 Dec 2026, core/jobs/fill.ts): on the server src/index.ts first keeps only the jobs planJobs allows
 *               (fill mode: every Amazon job behind its gate, no mirror, no style; otherwise the kill switch: no Amazon
 *               job) and, in fill mode, starts this with `fill` — every job given is planned, real names.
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
 * like any run (a held lease = skipped); stop() cancels every waiting kick and chain, so no timer is left behind. */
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
  /** It never calls Amazon (the job_runs trim): it still runs under the kill switch, and fill mode never gates it
   *  (core/jobs/fill.ts). Not given = it may call Amazon. */
  noAmazon?: boolean;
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

export interface SchedulerDeps {
  runner: JobRunner;
  tz: string;
  timersOn: boolean;
  /** MIRROR_SKIP as a list (core/jobs/live.ts mirrorSkipOf). */
  mirrorSkip?: readonly string[];
  /** FILL_FROM_AMAZON = 1 (core/jobs/fill.ts): every job given is planned, real names — the live-or-side rule is not asked
   *  (src/index.ts gives only the jobs planJobs kept, each behind its gate). */
  fill?: boolean;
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
  readonly planned = new Map<string, Date>();
  constructor(deps: SchedulerDeps) { this.deps = deps; }

  /** Plans every job. With TIMERS off it plans nothing and says so. Answers how many jobs are planned. */
  start(jobs: JobDef[]): number {
    if (this.deps.fill) {
      this.deps.logger?.info({ jobs: jobs.map(j => j.name) }, 'FILL_FROM_AMAZON=1: every job here writes the REAL names (the live-or-side rule is not asked)');
      if (!this.deps.timersOn) {
        this.deps.logger?.info({ jobs: jobs.map(j => j.name) }, 'TIMERS is not 1: no job runs on its own (run them by hand)');
        return 0;
      }
      for (const j of jobs) { this.jobs.set(j.name, j); this.plan(j); }
      return jobs.length;
    }
    const report = liveReport(jobs, this.deps.mirrorSkip ?? []);
    for (const r of report) {
      if (r.live) this.deps.logger?.info({ job: r.job }, 'job is LIVE: every cache it writes is in MIRROR_SKIP');
      else this.deps.logger?.info({ job: r.job, notInMirrorSkip: r.missing, waiting: r.waiting },
        'job is WAITING (not live): its timer does not run here; a run by hand writes side_ copies');
    }
    const waiting = new Set(report.filter(r => !r.live).map(r => r.job));
    const ready = jobs.filter(j => !waiting.has(j.name));
    if (!this.deps.timersOn) {
      this.deps.logger?.info({ jobs: ready.map(j => j.name) }, 'TIMERS is not 1: no job runs on its own (run them by hand)');
      return 0;
    }
    for (const j of ready) { this.jobs.set(j.name, j); this.plan(j); }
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
    this.timers.clear();
    this.kicks.clear();
    this.jobs.clear();
    this.planned.clear();
  }
}
