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
 * still runs. start() logs each such job, live or waiting with the names still missing, whatever TIMERS says. */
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

export interface SchedulerDeps {
  runner: JobRunner;
  tz: string;
  timersOn: boolean;
  /** MIRROR_SKIP as a list (core/jobs/live.ts mirrorSkipOf). */
  mirrorSkip?: readonly string[];
  logger?: { info(o: object, msg: string): void };
  now?: () => Date;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (t: unknown) => void;
}

export class Scheduler {
  private readonly deps: SchedulerDeps;
  private timers = new Map<string, unknown>();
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
      this.deps.logger?.info({ jobs: ready.map(j => j.name) }, 'TIMERS is not 1: no job runs on its own (run them by hand)');
      return 0;
    }
    for (const j of ready) this.plan(j);
    return ready.length;
  }

  private plan(j: JobDef): void {
    const now = (this.deps.now ?? (() => new Date()))();
    const at = nextRun(j.schedule, now, this.deps.tz);
    this.planned.set(j.name, at);
    const set = this.deps.setTimer ?? ((fn: () => void, ms: number) => { const t = setTimeout(fn, ms); return t; });
    this.timers.set(j.name, set(() => {
      void this.deps.runner.runJob(j.name, j.run, j).then((_r: JobRun) => this.timers.has(j.name) && this.plan(j));
    }, Math.max(0, at.getTime() - now.getTime())));
    this.deps.logger?.info({ job: j.name, next: at.toISOString() }, 'job planned');
  }

  stop(): void {
    const clear = this.deps.clearTimer ?? ((t: unknown) => clearTimeout(t as ReturnType<typeof setTimeout>));
    for (const t of this.timers.values()) clear(t);
    this.timers.clear();
    this.planned.clear();
  }
}
