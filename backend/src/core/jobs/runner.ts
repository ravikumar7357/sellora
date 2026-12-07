/* JOBS: the work Apps Script's timers do today (Nightly.gs and friends), run here one job at a time.
 *
 *   runJob(name, work)   runs one job, never two copies of the same job at once, and writes one row to sellora.job_runs:
 *                        started, finished, status (ok / failed / kept_old / skipped), rows, error. A job that throws is
 *                        recorded as failed and the error is returned, not thrown, so one job never stops the others.
 *   keepOldIfEmpty()     the rule every cache job follows: when Amazon (or a sheet) answers with NOTHING, keep the last good
 *                        copy rather than replace it with an empty one — an empty answer is far more often a hiccup than
 *                        the truth. The run is then recorded as kept_old so it is seen.
 * No schedule yet: Step 1 has no jobs. Each module adds its jobs when it ports them. */
import type { Logger } from 'pino';
import type { Db } from '../db/supabase.ts';

export type RunStatus = 'running' | 'ok' | 'failed' | 'kept_old' | 'skipped';

export interface JobResult { rows?: number; keptOld?: boolean; details?: Record<string, unknown> }

export interface JobRun {
  job: string;
  status: RunStatus;
  startedAt: Date;
  finishedAt?: Date;
  rows?: number;
  error?: string;
  details?: Record<string, unknown>;
}

/** Where runs are recorded. */
export interface JobRunLog {
  start(job: string, at: Date): Promise<string>;
  finish(id: string, run: Omit<JobRun, 'job' | 'startedAt'> & { finishedAt: Date }): Promise<void>;
}

export class MemoryJobRunLog implements JobRunLog {
  readonly runs = new Map<string, JobRun>();
  private n = 0;
  async start(job: string, at: Date): Promise<string> {
    const id = String(++this.n);
    this.runs.set(id, { job, status: 'running', startedAt: at });
    return id;
  }
  async finish(id: string, run: Omit<JobRun, 'job' | 'startedAt'> & { finishedAt: Date }): Promise<void> {
    const r = this.runs.get(id);
    if (r) Object.assign(r, run);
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
}

export interface RunnerDeps { log: JobRunLog; logger?: Logger; now?: () => Date }

export class JobRunner {
  private running = new Set<string>();
  private readonly deps: RunnerDeps;
  constructor(deps: RunnerDeps) { this.deps = deps; }

  isRunning(job: string): boolean { return this.running.has(job); }

  async runJob(job: string, work: () => Promise<JobResult>): Promise<JobRun> {
    const now = this.deps.now ?? (() => new Date());
    const startedAt = now();
    if (this.running.has(job)) {
      this.deps.logger?.warn({ job }, 'job already running — skipped');
      return { job, status: 'skipped', startedAt, finishedAt: startedAt };
    }
    this.running.add(job);
    let id: string | null = null;
    try {
      id = await this.deps.log.start(job, startedAt);
      const res = await work();
      const run: JobRun = { job, startedAt, finishedAt: now(), status: res.keptOld ? 'kept_old' : 'ok', rows: res.rows, details: res.details };
      await this.deps.log.finish(id, { status: run.status, finishedAt: run.finishedAt!, rows: run.rows, details: run.details });
      this.deps.logger?.info({ job, status: run.status, rows: run.rows, ms: run.finishedAt!.getTime() - startedAt.getTime() }, 'job finished');
      return run;
    } catch (e) {
      const error = String(e instanceof Error ? e.message : e).slice(0, 1000);
      const run: JobRun = { job, startedAt, finishedAt: now(), status: 'failed', error };
      if (id) await this.deps.log.finish(id, { status: 'failed', finishedAt: run.finishedAt!, error }).catch(() => undefined);
      this.deps.logger?.error({ job, error }, 'job failed');
      return run;
    } finally {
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
