/* THE job_runs TRIM (10 Dec 2026) — the timers write about 576 rows a day to sellora.job_runs (batch 13), so old rows are
 * deleted once a day. NEW work (no Apps Script twin: Apps Script kept its Executions list by itself).
 *
 *   WHAT GOES      a row that started more than JOB_RUNS_KEEP_DAYS days ago (not set = 30; a whole number, 7 or more),
 *                  is finished, and is not the newest row of its job (the rule is in the store: core/jobs/runner.ts
 *                  log.trim, and — for Supabase — in ONE database function, migration 0009).
 *   WHAT STAYS     every 'running' row, whatever its age; each job's newest row; every row younger than the days.
 *   CRASHED RUNS   a 'running' row older than the days is a run that never finished. It is never deleted: the job counts
 *                  them and writes each one's job name and start to the log (at most 20) for a person to look at.
 *   THE JOB        jobRunsTrim, once a day at 03:00 on the script's clock (India), only when TIMERS = 1 — through the
 *                  runner: its own lease, one job_runs row (rows = how many were deleted).
 *   BY HAND        npm run job-runs -- trim [--dry-run] [--days N]   (on the droplet: sellora job-runs trim …)
 *                  --dry-run only counts: nothing is deleted and no job_runs row is written. Without it the run goes
 *                  through the runner under the same job name, so the timer and a run by hand never overlap.
 * It reads and writes job_runs ONLY (never job_cursor): a job that holds its lease at 03:00 is trimmed like any other —
 * its running row is safe because it is 'running', not because of the lease. No Amazon call, no mail.
 * Exit (by hand) 0 = done, 1 = the run failed, 2 = refused / not set up. */
import type { Services } from '../services.ts';
import type { JobDef } from './scheduler.ts';
import { TRIM_MIN_DAYS, TRIM_STALE_LIST, type JobResult, type JobRunLog, type TrimResult } from './runner.ts';

export const JOB_RUNS_TRIM_JOB = 'jobRunsTrim';
export const KEEP_DAYS_DEFAULT = 30;
export const KEEP_DAYS_MAX = 3650;
/** 03:00 on the script's clock. */
export const TRIM_AT_HOUR = 3;

type Log = { info?(o: object, msg: string): void; warn(o: object, msg: string): void };

const wholeDays = (v: unknown): number | null => {
  const s = String(v ?? '').trim();
  if (!/^\d{1,5}$/.test(s)) return null;
  const n = Number(s);
  return n >= TRIM_MIN_DAYS && n <= KEEP_DAYS_MAX ? n : null;
};

/** JOB_RUNS_KEEP_DAYS → the days. Not set → 30. Anything but a whole number from 7 to 3650 → 30, and `ignored` says what. */
export function keepDays(raw: unknown): { days: number; ignored?: string } {
  const s = String(raw ?? '').trim();
  if (!s) return { days: KEEP_DAYS_DEFAULT };
  const n = wholeDays(s);
  return n == null ? { days: KEEP_DAYS_DEFAULT, ignored: s.slice(0, 20) } : { days: n };
}

/** One trim. The crashed runs (old 'running' rows) are written to the log, at most 20. */
export async function trimJobRuns(d: { log: JobRunLog; days: number; dryRun?: boolean; logger?: Log }): Promise<TrimResult> {
  const r = await d.log.trim({ days: d.days, dryRun: !!d.dryRun });
  for (const s of r.stale.slice(0, TRIM_STALE_LIST)) {
    d.logger?.warn({ job: s.job, startedAt: s.startedAt, olderThanDays: d.days }, 'job_runs: this run is still marked running (a crashed run?) — never deleted, look at it');
  }
  if (r.staleRunning > r.stale.length) d.logger?.warn({ more: r.staleRunning - r.stale.length }, 'job_runs: more old running rows than listed');
  return r;
}

const DB_NAMES = ['SUPABASE_URL', 'SUPABASE_SERVICE_KEY'];
/** The names missing for the trim to reach the real table (with DATA_PROVIDER=memory there is no table to miss). */
const missingDb = (s: Services): string[] => (s.config.DATA_PROVIDER === 'supabase' && !s.db ? DB_NAMES.filter(n => !s.config[n as 'SUPABASE_URL']) : []);

/** What one real run gives the runner: rows = deleted; the details carry the days and the crashed runs. */
function work(s: Services, days: number, logger: Log): () => Promise<JobResult> {
  return async () => {
    const r = await trimJobRuns({ log: s.jobLog, days, logger });
    return { rows: r.deleted, details: { days, deleted: r.deleted, staleRunning: r.staleRunning, stale: r.stale } };
  };
}

/** The daily job, or left out with the names it misses. Its warnings go to `logger`, else to the services' own logger. */
export function jobRunsTrimJob(s: Services, givenLog?: Log): JobDef | { skipped: string; missing: string[] } {
  const logger: Log = givenLog ?? s.log;
  const missing = missingDb(s);
  if (s.config.DATA_PROVIDER === 'supabase' && !s.db) return { skipped: JOB_RUNS_TRIM_JOB, missing: missing.length ? missing : DB_NAMES };
  const k = keepDays(s.config.JOB_RUNS_KEEP_DAYS);
  if (k.ignored !== undefined) logger.warn({ JOB_RUNS_KEEP_DAYS: k.ignored, using: k.days }, `JOB_RUNS_KEEP_DAYS is not a whole number from ${TRIM_MIN_DAYS} to ${KEEP_DAYS_MAX}: using ${k.days}`);
  return {
    name: JOB_RUNS_TRIM_JOB,
    replaces: '(new) deletes job_runs rows older than JOB_RUNS_KEEP_DAYS days (never a running row, never a job\'s newest row)',
    schedule: { atHours: [TRIM_AT_HOUR] },
    leaseMs: 10 * 60_000,
    run: work(s, k.days, logger),
  };
}

export interface TrimIo { out(line: string): void }

/** npm run job-runs -- trim [--dry-run] [--days N]. */
export async function jobRunsByHand(s: Services, args: string[], io: TrimIo, givenLog?: Log): Promise<number> {
  const logger: Log = givenLog ?? s.log;
  const USAGE = 'job-runs trim [--dry-run] [--days N]   (N: a whole number, ' + TRIM_MIN_DAYS + ' or more; not given = JOB_RUNS_KEEP_DAYS, else ' + KEEP_DAYS_DEFAULT + ')'
    + '  ·  job-runs mail-test   (does a mail about a failed job arrive?)';
  if (args[0] !== 'trim') { io.out(USAGE); return 2; }
  let dryRun = false, given: number | null = null;
  for (let i = 1; i < args.length; i++) {
    const a = args[i]!;
    if (a === '--dry-run') dryRun = true;
    else if (a === '--days') {
      given = wholeDays(args[++i]);
      if (given == null) { io.out(`--days: a whole number from ${TRIM_MIN_DAYS} to ${KEEP_DAYS_MAX} (fewer than ${TRIM_MIN_DAYS} days is refused: nothing done).`); return 2; }
    } else { io.out('Not understood: ' + a); io.out(USAGE); return 2; }
  }
  if (s.config.DATA_PROVIDER === 'supabase' && !s.db) {
    io.out('The trim cannot run: not set: ' + (missingDb(s).join(', ') || DB_NAMES.join(', ')) + ' (they live in the droplet\'s environment).');
    return 2;
  }
  const k = keepDays(s.config.JOB_RUNS_KEEP_DAYS);
  if (given == null && k.ignored !== undefined) io.out(`JOB_RUNS_KEEP_DAYS is not a whole number from ${TRIM_MIN_DAYS} to ${KEEP_DAYS_MAX}: using ${k.days}.`);
  const days = given ?? k.days;

  const say = (r: { deleted: number; staleRunning: number; stale: { job: string; startedAt: string }[] }) => {
    io.out(dryRun
      ? `DRY RUN: ${r.deleted} row(s) older than ${days} days would be deleted. Nothing was deleted.`
      : `Deleted ${r.deleted} row(s) older than ${days} days.`);
    io.out('Never deleted: a running row; the newest row of each job.');
    if (r.staleRunning) {
      io.out(`${r.staleRunning} row(s) older than ${days} days are still marked running (crashed runs?) — kept; look at them:`);
      for (const x of r.stale) io.out(`  ${x.job}  started ${x.startedAt}`);
      if (r.staleRunning > r.stale.length) io.out(`  … and ${r.staleRunning - r.stale.length} more`);
    }
  };

  if (dryRun) { say(await trimJobRuns({ log: s.jobLog, days, dryRun: true })); return 0; }
  const run = await s.runner.runJob(JOB_RUNS_TRIM_JOB, work(s, days, logger), { leaseMs: 10 * 60_000 });
  if (run.status === 'skipped') { io.out('Not run: the trim is already running (its lease is held). Try again in a few minutes.'); return 2; }
  if (run.status === 'failed') { io.out('The trim failed: ' + (run.error ?? 'unknown')); return 1; }
  const d = (run.details ?? {}) as { staleRunning?: number; stale?: { job: string; startedAt: string }[] };
  say({ deleted: run.rows ?? 0, staleRunning: d.staleRunning ?? 0, stale: d.stale ?? [] });
  return 0;
}
