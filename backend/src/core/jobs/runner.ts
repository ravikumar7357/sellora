/* JOBS: the work Apps Script's timers do today (Nightly.gs and friends), run here one job at a time.
 *
 *   runJob(name, work)   runs one job and writes ONE row to sellora.job_runs: started, finished, status (ok / failed /
 *                        kept_old / skipped), rows, error. A job that throws is recorded as failed and the error is returned,
 *                        not thrown, so one job never stops the others.
 *                        NEVER TWO COPIES AT ONCE: inside this process (a set of running names) AND across processes (a
 *                        lease "job:<name>" in sellora.job_cursor, gas/lock.ts) — the server's timer and a run by hand
 *                        cannot overlap. A job that finds its lease held is recorded as skipped and does not run.
 *   keepOldIfEmpty()     the rule every cache job follows: when Amazon (or a sheet) answers with NOTHING, keep the last good
 *                        copy rather than replace it with an empty one. The run is then recorded as kept_old.
 *   log.trim({ days })   THE TRIM (10 Dec 2026; the daily job core/jobs/job-runs-trim.ts): the timers write about 576 rows a
 *                        day. A row is deleted only when ALL of: (1) it started more than `days` days ago (7 or more), (2) it
 *                        is finished (its status is not 'running'), (3) a NEWER row of the same job exists — so each job's
 *                        newest row always stays ("last run" still shows for a job that runs rarely). A 'running' row is
 *                        NEVER deleted: the runner finishes a run by updating that very row. An old 'running' row is a
 *                        crashed run: counted and listed (at most 20) for a person to look at. The trim reads and writes
 *                        job_runs only — never job_cursor (no lease is looked at). dryRun: the same count, nothing deleted.
 *   log.lastStart(job)   when the job's newest run began, whatever came of it (a skipped one did not run): null = it never ran. The
 *                        scheduler asks it whether a job with a fixed hour missed that hour (scheduler.ts, LATE).
 *   ended                WHO IS TOLD when a run ended, ok or failed (24 Dec 2026: a mail when a job fails, core/jobs/job-mails.ts; src/index.ts sets
 *                        it, so a run by hand tells nobody). The runner does not wait for it, and nothing it does can reach the job.
 * LIVE UPDATES: every finished job_runs row (ok, failed, kept_old, skipped) publishes job:<name>; its cache_doc writes
 * publish cache:<name> by themselves. A job that writes a table of its own calls services.live.tableWritten(table, brand)
 * after the write (core/live/changes.ts).
 * WHEN jobs run is scheduler.ts (behind TIMERS). */
import type { Logger } from 'pino';
import type { Db } from '../db/supabase.ts';
import type { LeaseStore } from '../gas/lock.ts';
import { askedBy } from '../amazon/calls.ts';

export type RunStatus = 'running' | 'ok' | 'failed' | 'kept_old' | 'skipped';

export interface JobResult {
  rows?: number; keptOld?: boolean; details?: Record<string, unknown>;
  /** Batch 12 (Vansh, additive): "run me again in this many ms" — a chained step (ListingAI.gs's aiLearnStyle made a
   *  one-off trigger 60 s on). Only the scheduler acts on it (scheduler.ts kick: TIMERS=1 and the job planned); a run by
   *  hand ignores it. */
  againInMs?: number;
  /** What this run gave up on although it ended well, one line each (a report Amazon never made): told in a mail. Not kept in job_runs. */
  failedParts?: string[];
}

export interface JobRun {
  job: string;
  status: RunStatus;
  startedAt: Date;
  finishedAt?: Date;
  rows?: number;
  error?: string;
  details?: Record<string, unknown>;
  /** The work's againInMs, on an ok run (JobResult). */
  againInMs?: number;
  /** The work's failedParts (JobResult). */
  failedParts?: string[];
}

/** The fewest days the trim keeps: a typo (0, 1 …) can never empty the table. The database function refuses less too. */
export const TRIM_MIN_DAYS = 7;
/** How many old 'running' rows (crashed runs) the trim lists by name. */
export const TRIM_STALE_LIST = 20;

export interface TrimOptions { days: number; dryRun?: boolean }
export interface TrimResult {
  /** Rows deleted (with dryRun: rows that would be). */
  deleted: number;
  /** 'running' rows older than `days` days: never deleted, a crashed run to look at. */
  staleRunning: number;
  /** The oldest of them, at most TRIM_STALE_LIST. */
  stale: { job: string; startedAt: string }[];
}

const checkDays = (days: number) => {
  if (!Number.isInteger(days) || days < TRIM_MIN_DAYS) throw new Error(`job_runs_trim: days must be ${TRIM_MIN_DAYS} or more`);
};

/** Where runs are recorded. */
export interface JobRunLog {
  start(job: string, at: Date): Promise<string>;
  finish(id: string, run: Omit<JobRun, 'job' | 'startedAt'> & { finishedAt: Date }): Promise<void>;
  trim(o: TrimOptions): Promise<TrimResult>;
  /** When its newest run began (running, ok, failed or kept_old; not a skipped one), or null. */
  lastStart(job: string): Promise<Date | null>;
}

export class MemoryJobRunLog implements JobRunLog {
  readonly runs = new Map<string, JobRun>();
  private n = 0;
  private readonly now: () => number;
  constructor(now: () => number = Date.now) { this.now = now; }
  async start(job: string, at: Date): Promise<string> {
    const id = String(++this.n);
    this.runs.set(id, { job, status: 'running', startedAt: at });
    return id;
  }
  async finish(id: string, run: Omit<JobRun, 'job' | 'startedAt'> & { finishedAt: Date }): Promise<void> {
    const r = this.runs.get(id);
    if (r) Object.assign(r, run);
  }
  async trim(o: TrimOptions): Promise<TrimResult> {
    checkDays(o.days);
    const cut = this.now() - o.days * 86_400_000;
    const all = [...this.runs.entries()].map(([id, r]) => ({ id: Number(id), key: id, r, t: r.startedAt.getTime() }));
    // (3) a newer row of the same job: a later start, or the same start and a later id
    const newest = new Map<string, { t: number; id: number }>();
    for (const x of all) { const n = newest.get(x.r.job); if (!n || x.t > n.t || (x.t === n.t && x.id > n.id)) newest.set(x.r.job, x); }
    const gone = all.filter(x => x.t < cut && x.r.status !== 'running' && newest.get(x.r.job)!.id !== x.id);
    const stale = all.filter(x => x.t < cut && x.r.status === 'running').sort((a, b) => a.t - b.t || a.id - b.id);
    if (!o.dryRun) for (const x of gone) this.runs.delete(x.key);
    return { deleted: gone.length, staleRunning: stale.length,
      stale: stale.slice(0, TRIM_STALE_LIST).map(x => ({ job: x.r.job, startedAt: x.r.startedAt.toISOString() })) };
  }
  async lastStart(job: string): Promise<Date | null> {
    const at = [...this.runs.values()].filter(r => r.job === job && r.status !== 'skipped').map(r => r.startedAt.getTime());
    return at.length ? new Date(Math.max(...at)) : null;
  }
}

/** sellora.job_runs (supabase/migrations/0001_foundation.sql). */
export class SupabaseJobRunLog implements JobRunLog {
  private readonly db: Db;
  constructor(db: Db) { this.db = db; }
  async start(job: string, at: Date): Promise<string> {
    const { data, error } = await this.db.from('job_runs').insert({ job, status: 'running', started_at: at.toISOString() }).select('id').single();
    if (error) throw new Error('job_runs insert: ' + error.message);
    return String((data as { id: number | string }).id);
  }
  async finish(id: string, run: Omit<JobRun, 'job' | 'startedAt'> & { finishedAt: Date }): Promise<void> {
    const { error } = await this.db.from('job_runs').update({
      status: run.status, finished_at: run.finishedAt.toISOString(), rows: run.rows ?? null,
      error: run.error ?? null, details: run.details ?? null,
    }).eq('id', id);
    if (error) throw new Error('job_runs update: ' + error.message);
  }
  /** One database function, one statement (migration 0009: sellora.job_runs_trim) — the whole rule at once. */
  async trim(o: TrimOptions): Promise<TrimResult> {
    checkDays(o.days);
    const { data, error } = await this.db.rpc('job_runs_trim', { p_days: o.days, p_dry_run: !!o.dryRun });
    if (error) throw new Error('job_runs trim: ' + error.message);
    const d = (data ?? {}) as { deleted?: number | string; stale_running?: number | string; stale?: { job: string; started_at: string }[] };
    return { deleted: Number(d.deleted) || 0, staleRunning: Number(d.stale_running) || 0,
      stale: (d.stale ?? []).map(x => ({ job: String(x.job), startedAt: new Date(x.started_at).toISOString() })) };
  }
  async lastStart(job: string): Promise<Date | null> {
    const { data, error } = await this.db.from('job_runs').select('started_at').eq('job', job).not('status', 'eq', 'skipped')
      .order('started_at', { ascending: false }).limit(1);
    if (error) throw new Error('job_runs read: ' + error.message);
    const row = (data as { started_at: string }[] | null)?.[0];
    return row ? new Date(row.started_at) : null;
  }
}

export interface RunnerDeps {
  log: JobRunLog;
  /** Without it, only the in-process guard applies (tests, a backend with no database). */
  leases?: LeaseStore;
  logger?: Pick<Logger, 'info' | 'warn' | 'error'>;
  now?: () => Date;
  /** Live updates: called with job:<name> when a run's row is finished. Never throws (ChangeHub.publishChange). */
  publish?: (topic: string) => Promise<void>;
}

export interface RunOptions {
  /** How long the lease is held at most (a crashed run frees it after this). Default 30 minutes. */
  leaseMs?: number;
  /** Batch 12 (additive): why this run started off its schedule — 'kick' (services.kick: a person's "Run now") or 'chain'
   *  (the job's own againInMs); 'late' (2 Jan 2027) — its fixed hour passed while the server was not there. Kept in the run's
   *  details as `via`. */
  via?: 'kick' | 'chain' | 'late';
  /** Asked once the lease is held, before anything is written: false = the run is not needed any more, and it leaves no row. Under the
   *  lease, so two servers that ask at the same moment can never both run it. */
  still?: () => Promise<boolean>;
}

export const DEFAULT_LEASE_MS = 30 * 60_000;

export class JobRunner {
  private running = new Set<string>();
  private readonly deps: RunnerDeps;
  /** Told each run that ended (not a skipped one). Set by src/index.ts. */
  ended: ((run: JobRun) => unknown) | null = null;
  constructor(deps: RunnerDeps) { this.deps = deps; }

  private tell(run: JobRun): void {
    try { void Promise.resolve(this.ended?.(run)).catch(() => undefined); } catch { /* never the job's trouble */ }
  }

  isRunning(job: string): boolean { return this.running.has(job); }

  private async skipped(job: string, startedAt: Date, why: string): Promise<JobRun> {
    this.deps.logger?.warn({ job, why }, 'job skipped');
    const run: JobRun = { job, status: 'skipped', startedAt, finishedAt: startedAt, details: { why } };
    try {
      const id = await this.deps.log.start(job, startedAt);
      await this.deps.log.finish(id, { status: 'skipped', finishedAt: startedAt, details: { why } });
      await this.deps.publish?.('job:' + job);
    } catch { /* the log is best effort for a skip */ }
    return run;
  }

  async runJob(job: string, work: () => Promise<JobResult>, opts: RunOptions = {}): Promise<JobRun> {
    const now = this.deps.now ?? (() => new Date());
    const startedAt = now();
    if (this.running.has(job)) return this.skipped(job, startedAt, 'already running in this process');
    this.running.add(job);
    let lease = null;
    let id: string | null = null;
    try {
      if (this.deps.leases) {
        lease = await this.deps.leases.tryLock('job:' + job, opts.leaseMs ?? DEFAULT_LEASE_MS);
        if (!lease) return await this.skipped(job, startedAt, 'its lease is held (running elsewhere)');
      }
      if (opts.still && !(await opts.still())) return { job, status: 'skipped', startedAt, finishedAt: startedAt, details: { why: 'not needed any more' } };
      id = await this.deps.log.start(job, startedAt);
      const res = await askedBy('job:' + job, work);   // its Amazon calls are noted under its name
      const details = opts.via ? { ...(res.details ?? {}), via: opts.via } : res.details;
      const run: JobRun = { job, startedAt, finishedAt: now(), status: res.keptOld ? 'kept_old' : 'ok', rows: res.rows, details,
        ...(res.againInMs && res.againInMs > 0 ? { againInMs: res.againInMs } : {}),
        ...(res.failedParts?.length ? { failedParts: res.failedParts } : {}) };
      await this.deps.log.finish(id, { status: run.status, finishedAt: run.finishedAt!, rows: run.rows, details: run.details });
      await this.deps.publish?.('job:' + job);
      this.deps.logger?.info({ job, status: run.status, rows: run.rows, ms: run.finishedAt!.getTime() - startedAt.getTime() }, 'job finished');
      this.tell(run);
      return run;
    } catch (e) {
      const error = String(e instanceof Error ? e.message : e).slice(0, 1000);
      const run: JobRun = { job, startedAt, finishedAt: now(), status: 'failed', error };
      if (id) {
        const finished = await this.deps.log.finish(id, { status: 'failed', finishedAt: run.finishedAt!, error }).then(() => true, () => false);
        if (finished) await this.deps.publish?.('job:' + job);
      }
      this.deps.logger?.error({ job, error }, 'job failed');
      this.tell(run);
      return run;
    } finally {
      if (lease && this.deps.leases) await this.deps.leases.release(lease).catch(() => undefined);
      this.running.delete(job);
    }
  }
}

/** Fresh rows, unless they are empty and an old copy is not: then the old copy, marked keptOld. */
export function keepOldIfEmpty<T>(fresh: readonly T[] | null | undefined, old: readonly T[] | null | undefined): { rows: T[]; keptOld: boolean } {
  if (fresh && fresh.length) return { rows: [...fresh], keptOld: false };
  if (old && old.length) return { rows: [...old], keptOld: true };
  return { rows: [], keptOld: false };
}
