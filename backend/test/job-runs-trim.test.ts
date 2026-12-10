/* THE job_runs TRIM (core/jobs/job-runs-trim.ts): the daily job (only with TIMERS = 1), the setting JOB_RUNS_KEEP_DAYS, the
 * by-hand command, the crashed runs in the log — with the memory stores and the stand-in Supabase. The rule itself (what
 * goes, what stays) is in test/stores.contract.test.ts, for every provider. Stand-ins only. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from '../src/core/config/env.ts';
import { createServices, type Services } from '../src/core/services.ts';
import { Scheduler } from '../src/core/jobs/scheduler.ts';
import { MemoryJobRunLog } from '../src/core/jobs/runner.ts';
import { coreJobs } from '../src/core/jobs/jobs.ts';
import { JOB_RUNS_TRIM_JOB, jobRunsByHand, jobRunsTrimJob, keepDays } from '../src/core/jobs/job-runs-trim.ts';
import { supabaseStandIn } from './supabase-standin.ts';

const DAY = 86_400_000;
const ago = (days: number) => new Date(Date.now() - days * DAY - 60_000);

function memory(env: Record<string, string> = {}) {
  const s = createServices(loadConfig({ LOG_LEVEL: 'silent', DATA_PROVIDER: 'memory', ...env }));
  const log = s.jobLog as MemoryJobRunLog;
  const done = async (job: string, days: number, mark: number) => { const id = await log.start(job, ago(days)); await log.finish(id, { status: 'ok', finishedAt: ago(days), rows: mark }); };
  const marks = () => [...log.runs.values()].map(r => (r.job === JOB_RUNS_TRIM_JOB ? 'trim ' + r.status + ' ' + r.rows : r.status === 'running' ? r.job + ' running' : r.rows));
  const warns: { o: Record<string, unknown>; msg: string }[] = [];
  const logger = { warn: (o: object, msg: string) => { warns.push({ o: o as Record<string, unknown>, msg }); } };
  const lines: string[] = [];
  const hand = (s2: Services, ...args: string[]) => { lines.length = 0; return jobRunsByHand(s2, args, { out: l => lines.push(l) }, logger); };
  return { s, log, done, marks, warns, logger, lines, hand };
}
/** Three old rows and a young one of one job, an old row of another. */
async function seed(t: ReturnType<typeof memory>) {
  await t.done('cacheMirror', 50, 1);
  await t.done('cacheMirror', 40, 2);
  await t.done('cacheMirror', 10, 3);
  await t.done('cacheMirror', 0, 4);
  await t.done('rare', 300, 5);
}

test('JOB_RUNS_KEEP_DAYS: not set = 30; a whole number from 7 to 3650; anything else is ignored and 30 is used', () => {
  assert.deepEqual(keepDays(undefined), { days: 30 });
  assert.deepEqual(keepDays(''), { days: 30 });
  assert.deepEqual(keepDays('  '), { days: 30 });
  assert.deepEqual([keepDays('7'), keepDays(' 45 '), keepDays('3650')], [{ days: 7 }, { days: 45 }, { days: 3650 }]);
  for (const bad of ['6', '0', '-30', '30.5', '3651', 'thirty', '1e2', '30 days']) assert.deepEqual(keepDays(bad), { days: 30, ignored: bad }, bad);
  assert.equal(loadConfig({ LOG_LEVEL: 'silent' }).JOB_RUNS_KEEP_DAYS, undefined, 'optional: not set is fine');
});

test('the daily job: TIMERS=0 schedules nothing; TIMERS=1 plans it for the next 03:00 in India', () => {
  const t = memory();
  assert.equal(t.s.config.TIMERS, '0', 'off unless set');
  const { jobs, left } = coreJobs(t.s, t.logger);
  const job = jobs.find(j => j.name === 'jobRunsTrim')!;
  assert.deepEqual([job.name, job.schedule, job.writes], ['jobRunsTrim', { atHours: [3] }, undefined]);
  assert.ok(!left.some(l => l.job === 'jobRunsTrim'));

  const off = new Scheduler({ runner: t.s.runner, tz: 'Asia/Kolkata', timersOn: false, setTimer: () => { throw new Error('no timer with TIMERS=0'); } });
  assert.equal(off.start(jobs), 0);
  assert.equal(off.planned.size, 0);

  const on = new Scheduler({ runner: t.s.runner, tz: 'Asia/Kolkata', timersOn: true, now: () => new Date('2026-12-07T10:20:00Z'), setTimer: () => 1, clearTimer: () => undefined });
  assert.equal(on.start([job]), 1);
  assert.equal(on.planned.get('jobRunsTrim')!.toISOString(), '2026-12-07T21:30:00.000Z');   // 03:00 on 8 Dec in India
  on.stop();
  assert.equal(t.log.runs.size, 0, 'planning runs nothing');
});

test('the daily job, run: old rows go, one job_runs row of its own (rows = deleted); it never touches a lease', async () => {
  const t = memory();
  await seed(t);
  const job = jobRunsTrimJob(t.s, t.logger);
  assert.ok(!('skipped' in job));
  const before = JSON.stringify([...(t.s.leases as unknown as { held: Map<string, number> }).held]);
  const run = await t.s.runner.runJob(job.name, job.run, job);
  assert.deepEqual([run.status, run.rows], ['ok', 2]);
  assert.deepEqual(run.details, { days: 30, deleted: 2, staleRunning: 0, stale: [] });
  assert.deepEqual(t.marks(), [3, 4, 5, 'trim ok 2'], '1 and 2 are gone; the young rows and the rare job\'s only row stay');
  assert.equal(JSON.stringify([...(t.s.leases as unknown as { held: Map<string, number> }).held]), before, 'no lease left behind, none touched');
  assert.deepEqual(t.warns, []);
  // the next day: its own old rows are trimmed like any other job's, never its newest
  const again = await t.s.runner.runJob(job.name, job.run, job);
  assert.deepEqual([again.status, again.rows], ['ok', 0]);
});

test('the setting is used: 45 keeps a 40-day-old row; a bad value means 30 and a warning', async () => {
  const a = memory({ JOB_RUNS_KEEP_DAYS: '45' });
  await seed(a);
  const ja = jobRunsTrimJob(a.s, a.logger);
  assert.ok(!('skipped' in ja));
  assert.equal((await a.s.runner.runJob(ja.name, ja.run, ja)).rows, 1);
  assert.deepEqual(a.marks(), [2, 3, 4, 5, 'trim ok 1']);
  assert.deepEqual(a.warns, []);

  const b = memory({ JOB_RUNS_KEEP_DAYS: '3' });
  await seed(b);
  const jb = jobRunsTrimJob(b.s, b.logger);
  assert.ok(!('skipped' in jb));
  assert.deepEqual(b.warns.map(w => [w.o, w.msg]), [[{ JOB_RUNS_KEEP_DAYS: '3', using: 30 }, 'JOB_RUNS_KEEP_DAYS is not a whole number from 7 to 3650: using 30']]);
  assert.equal((await b.s.runner.runJob(jb.name, jb.run, jb)).rows, 2);
  assert.deepEqual(b.marks(), [3, 4, 5, 'trim ok 2'], 'the 10-day-old row stays: 30 days, not 3');
});

test('crashed runs (old running rows): never deleted; counted, and each one\'s job and start logged — at most 20', async () => {
  const t = memory();
  await seed(t);
  const starts: string[] = [];
  for (let i = 0; i < 25; i++) { const at = new Date(ago(100).getTime() + i * 1000); starts.push(at.toISOString()); await t.log.start('nightly', at); }
  await t.log.start('v2', ago(0));                                  // running now: not a crashed run
  const job = jobRunsTrimJob(t.s, t.logger);
  assert.ok(!('skipped' in job));
  const run = await t.s.runner.runJob(job.name, job.run, job);
  assert.deepEqual([run.status, run.rows], ['ok', 2]);
  const d = run.details as { staleRunning: number; stale: { job: string; startedAt: string }[] };
  assert.equal(d.staleRunning, 25);
  assert.deepEqual(d.stale, starts.slice(0, 20).map(startedAt => ({ job: 'nightly', startedAt })), 'the oldest 20');
  assert.equal(t.warns.length, 21);
  assert.deepEqual(t.warns[0]!.o, { job: 'nightly', startedAt: starts[0], olderThanDays: 30 });
  assert.match(t.warns[0]!.msg, /still marked running \(a crashed run\?\) — never deleted/);
  assert.deepEqual([t.warns[20]!.o, t.warns[20]!.msg], [{ more: 5 }, 'job_runs: more old running rows than listed']);
  assert.equal(t.marks().filter(m => m === 'nightly running').length, 25, 'all 25 are still there');
  assert.ok(t.marks().includes('v2 running'));
});

test('by hand: --dry-run only counts (nothing deleted, no row written); a real run deletes and writes one row', async () => {
  const t = memory();
  await seed(t);
  await t.log.start('nightly', ago(60));
  assert.equal(await t.hand(t.s, 'trim', '--dry-run'), 0);
  assert.equal(t.lines[0], 'DRY RUN: 2 row(s) older than 30 days would be deleted. Nothing was deleted.');
  assert.equal(t.lines[1], 'Never deleted: a running row; the newest row of each job.');
  assert.match(t.lines[2]!, /^1 row\(s\) older than 30 days are still marked running/);
  assert.match(t.lines[3]!, /^ {2}nightly {2}started \d{4}-\d\d-\d\dT/);
  assert.deepEqual(t.marks(), [1, 2, 3, 4, 5, 'nightly running'], 'nothing deleted, no jobRunsTrim row');

  assert.equal(await t.hand(t.s, 'trim', '--dry-run', '--days', '45'), 0);
  assert.equal(t.lines[0], 'DRY RUN: 1 row(s) older than 45 days would be deleted. Nothing was deleted.');

  assert.equal(await t.hand(t.s, 'trim'), 0);
  assert.equal(t.lines[0], 'Deleted 2 row(s) older than 30 days.');
  assert.deepEqual(t.marks(), [3, 4, 5, 'nightly running', 'trim ok 2']);
  assert.equal(await t.hand(t.s, 'trim', '--days', '7'), 0);
  assert.equal(t.lines[0], 'Deleted 1 row(s) older than 7 days.');
  assert.deepEqual(t.marks(), [4, 5, 'nightly running', 'trim ok 2', 'trim ok 1']);
});

test('by hand: fewer than 7 days, unknown words and no command are refused (nothing deleted); a bad setting says so', async () => {
  const t = memory({ JOB_RUNS_KEEP_DAYS: 'lots' });
  await seed(t);
  for (const bad of [['trim', '--days', '6'], ['trim', '--days', '0'], ['trim', '--days'], ['trim', '--days', '2.5'], ['trim', '--all'], ['delete'], []]) {
    assert.equal(await t.hand(t.s, ...bad), 2, bad.join(' '));
  }
  assert.equal(await t.hand(t.s, 'trim', '--days', '1'), 2);
  assert.match(t.lines[0]!, /^--days: a whole number from 7 to 3650 \(fewer than 7 days is refused: nothing done\)\.$/);
  assert.deepEqual(t.marks(), [1, 2, 3, 4, 5]);
  assert.equal(await t.hand(t.s, 'trim', '--dry-run'), 0);
  assert.deepEqual(t.lines.slice(0, 2), ['JOB_RUNS_KEEP_DAYS is not a whole number from 7 to 3650: using 30.', 'DRY RUN: 2 row(s) older than 30 days would be deleted. Nothing was deleted.']);
});

test('by hand while the timer\'s run holds the lease: not run, said so (the two never overlap)', async () => {
  const t = memory();
  await seed(t);
  const lease = await t.s.leases!.tryLock('job:' + JOB_RUNS_TRIM_JOB, 60_000);
  assert.equal(await t.hand(t.s, 'trim'), 2);
  assert.match(t.lines[0]!, /^Not run: the trim is already running/);
  assert.deepEqual(t.marks().slice(0, 5), [1, 2, 3, 4, 5], 'nothing deleted');
  await t.s.leases!.release(lease!);
  assert.equal(await t.hand(t.s, 'trim'), 0);
});

test('no database settings: the job is left out with the NAMES; by hand it refuses with them', async () => {
  const bare = createServices(loadConfig({ LOG_LEVEL: 'silent' }));
  assert.deepEqual(jobRunsTrimJob(bare), { skipped: 'jobRunsTrim', missing: ['SUPABASE_URL', 'SUPABASE_SERVICE_KEY'] });
  assert.ok(coreJobs(bare).left.some(l => l.job === 'jobRunsTrim'));
  const lines: string[] = [];
  assert.equal(await jobRunsByHand(bare, ['trim', '--dry-run'], { out: l => lines.push(l) }), 2);
  assert.deepEqual(lines, ['The trim cannot run: not set: SUPABASE_URL, SUPABASE_SERVICE_KEY (they live in the droplet\'s environment).']);
});

test('on Supabase (the real client, stand-in database): ONE call to the function job_runs_trim; job_cursor is never read or written by the trim', async () => {
  const sb = supabaseStandIn();
  const s = createServices(loadConfig({ LOG_LEVEL: 'silent', SUPABASE_URL: 'https://standin.supabase.co', SUPABASE_SERVICE_KEY: 'standin-key' }), { overrides: { db: sb.db } });
  const done = async (job: string, days: number) => { const id = await s.jobLog.start(job, ago(days)); await s.jobLog.finish(id, { status: 'ok', finishedAt: ago(days), rows: 1 }); };
  await done('cacheMirror', 50); await done('cacheMirror', 40); await done('cacheMirror', 0);
  const held = await s.leases!.tryLock('job:cacheMirror', 600_000);       // cacheMirror is "running" at 03:00, as every day
  assert.ok(held);
  await s.jobLog.start('cacheMirror', ago(0));
  const cursor = JSON.stringify(sb.tables.job_cursor);

  sb.requests.length = 0;
  const dry = await s.jobLog.trim({ days: 30, dryRun: true });
  assert.deepEqual(dry, { deleted: 2, staleRunning: 0, stale: [] });
  assert.equal((sb.tables.job_runs ?? []).length, 4);
  const real = await s.jobLog.trim({ days: 30 });
  assert.equal(real.deleted, 2, 'the job whose lease is held still loses its old finished rows');
  assert.deepEqual(sb.requests, [{ method: 'POST', path: '/rest/v1/rpc/job_runs_trim' }, { method: 'POST', path: '/rest/v1/rpc/job_runs_trim' }]);
  assert.equal(JSON.stringify(sb.tables.job_cursor), cursor, 'job_cursor is exactly as it was');
  assert.deepEqual((sb.tables.job_runs ?? []).map(r => [r.job, r.status]), [['cacheMirror', 'ok'], ['cacheMirror', 'running']]);

  // by hand, through the runner: its own row is written; the database's refusal of fewer than 7 days comes back as an error
  const lines: string[] = [];
  assert.equal(await jobRunsByHand(s, ['trim'], { out: l => lines.push(l) }), 0);
  assert.equal(lines[0], 'Deleted 0 row(s) older than 30 days.');
  assert.deepEqual((sb.tables.job_runs ?? []).map(r => [r.job, r.status, r.rows ?? null]), [['cacheMirror', 'ok', 1], ['cacheMirror', 'running', null], ['jobRunsTrim', 'ok', 0]]);
  const direct = await sb.db.rpc('job_runs_trim', { p_days: 3, p_dry_run: false });
  assert.match(String(direct.error?.message), /days must be 7 or more/);
});

test('on the server (coreJobs(services), no logger handed over): the crashed runs go to the services\' own logger', async () => {
  const warns: [object, string][] = [];
  const logger = { info: () => undefined, error: () => undefined, warn: (o: object, msg: string) => { warns.push([o, msg]); } };
  const s = createServices(loadConfig({ LOG_LEVEL: 'silent', DATA_PROVIDER: 'memory' }), { logger: logger as never });
  const at = ago(90);
  await s.jobLog.start('nightly', at);
  const job = coreJobs(s).jobs.find(j => j.name === 'jobRunsTrim')!;
  const run = await s.runner.runJob(job.name, job.run, job);
  assert.deepEqual([run.status, run.rows], ['ok', 0]);
  assert.deepEqual(warns.filter(w => /crashed run/.test(w[1])).map(w => w[0]), [{ job: 'nightly', startedAt: at.toISOString(), olderThanDays: 30 }]);
});
