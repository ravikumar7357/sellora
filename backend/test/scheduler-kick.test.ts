/* BATCH 12 (Vansh), core: Scheduler.kick and a run's againInMs — Apps Script's one-off triggers (kwscout:run → kwsKick 1 s
 * later; aiLearnStyle's next step 60 s later). They do nothing unless TIMERS = 1 and the job is planned here; every run
 * goes through the runner and its lease; stop() cancels every waiting kick and chain (no hidden timer: rule 11).
 * Driven with an injected timer (nothing really waits). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JobRunner, MemoryJobRunLog, type JobResult } from '../src/core/jobs/runner.ts';
import { Scheduler, type JobDef } from '../src/core/jobs/scheduler.ts';
import { MemoryLeaseStore } from '../src/core/gas/lock.ts';
import { createServices } from '../src/core/services.ts';
import { loadConfig } from '../src/core/config/env.ts';

const IST = 'Asia/Kolkata';
const NOW = new Date('2026-12-11T04:07:30Z');
const settle = () => new Promise(r => setImmediate(r));

/** An injected timer: what was set (handle, ms, fired?) and what was cleared. */
function fakeTimers() {
  const set: { h: number; fn: () => void; ms: number }[] = [], cleared: number[] = [];
  return {
    set, cleared,
    setTimer: (fn: () => void, ms: number) => { const h = set.length + 1; set.push({ h, fn, ms }); return h; },
    clearTimer: (h: unknown) => { cleared.push(h as number); },
    /** Fire a handle (as the clock would), unless it was cleared. */
    fire: async (h: number) => { assert.ok(!cleared.includes(h), 'handle ' + h + ' was cleared'); set[h - 1]!.fn(); await settle(); await settle(); },
  };
}

function setup(o: { timersOn?: boolean; results?: JobResult[]; mirrorSkip?: string[] } = {}) {
  const t = fakeTimers(), log = new MemoryJobRunLog(), leases = new MemoryLeaseStore();
  const runner = new JobRunner({ log, leases });
  const results = [...(o.results ?? [])];
  let ran = 0;
  const job: JobDef = { name: 'kws', replaces: 'kwsTick', schedule: { everyHours: 1 }, leaseMs: 7 * 60_000,
    run: async () => { ran++; return results.shift() ?? { rows: 1 }; } };
  const waiting: JobDef = { name: 'style', replaces: '-', schedule: { everyHours: 1 }, writes: ['lmAiStyle'], run: async () => ({}) };
  const s = new Scheduler({ runner, tz: IST, timersOn: o.timersOn ?? true, now: () => NOW, mirrorSkip: o.mirrorSkip ?? [], ...t });
  s.start([job, waiting]);
  return { t, log, leases, s, ran: () => ran, rows: () => [...log.runs.values()].map(r => [r.job, r.status, r.details?.via ?? null]) };
}

test('kick: nothing at all unless TIMERS = 1 and the job is planned here (live); an unknown job, a WAITING job, TIMERS off → false, no timer set', () => {
  const off = setup({ timersOn: false });
  assert.equal(off.s.kick('kws', 1000), false);
  assert.equal(off.t.set.length, 0);
  const on = setup();
  const planned = on.t.set.length;
  assert.equal(planned, 1, 'only kws is planned (style is waiting: lmAiStyle not in MIRROR_SKIP)');
  assert.equal(on.s.kick('style', 1000), false, 'not live');
  assert.equal(on.s.kick('nope', 1000), false);
  assert.equal(on.t.set.length, planned);
});

test('kick: the job runs ONCE, ms later, through the runner and its lease (one job_runs row, via kick); it is not planned again by the kick; a second kick replaces the waiting one', async () => {
  const x = setup();
  assert.equal(x.s.kick('kws', 1000), true);
  const k1 = x.t.set.at(-1)!;
  assert.equal(k1.ms, 1000);
  assert.equal(x.s.kick('kws', 1000), true, 'as kwsAsk_ deleted the old kwsKick trigger and made a new one');
  const k2 = x.t.set.at(-1)!;
  assert.deepEqual(x.t.cleared, [k1.h]);
  await x.t.fire(k2.h);
  assert.equal(x.ran(), 1);
  assert.deepEqual(x.rows(), [['kws', 'ok', 'kick']]);
  assert.equal(x.t.set.length, 3, 'the hourly plan + two kicks; nothing new after the kicked run');
  assert.equal(x.leases.held.has('job:kws'), false, 'the lease is freed');
});

test('kick: a held lease (a run by hand, the hourly tick) → the kicked run is skipped, the work not done', async () => {
  const x = setup();
  const other = await x.leases.tryLock('job:kws', 60_000);
  x.s.kick('kws', 1000);
  await x.t.fire(x.t.set.at(-1)!.h);
  assert.equal(x.ran(), 0);
  assert.deepEqual(x.rows(), [['kws', 'skipped', null]]);
  await x.leases.release(other!);
});

test('chain: a run that answers againInMs runs again that much later (via chain), until a run does not ask; the scheduled run chains too', async () => {
  const x = setup({ results: [{ rows: 1, againInMs: 60_000 }, { rows: 1, againInMs: 60_000 }, { rows: 1 }, { againInMs: 5000 }] });
  x.s.kick('kws', 0);
  await x.t.fire(x.t.set.at(-1)!.h);
  let c = x.t.set.at(-1)!;
  assert.equal(c.ms, 60_000);
  await x.t.fire(c.h);
  c = x.t.set.at(-1)!;
  assert.equal(c.ms, 60_000);
  await x.t.fire(c.h);
  const n = x.t.set.length;
  assert.deepEqual(x.rows(), [['kws', 'ok', 'kick'], ['kws', 'ok', 'chain'], ['kws', 'ok', 'chain']]);
  // the hourly (scheduled) run answers againInMs: planned again AND chained
  await x.t.fire(x.t.set[0]!.h);
  assert.equal(x.t.set.length, n + 2);
  assert.deepEqual(x.t.set.slice(n).map(s => s.ms).sort((a, b) => a - b), [5000, 1_350_000], 'the chain (5 s) and the next hourly plan (10:00 India time, 22.5 min on)');
});

test('stop(): every waiting kick and chain is cancelled; a run that finishes after stop does not chain; kick after stop → false', async () => {
  const x = setup({ results: [{ againInMs: 60_000 }] });
  x.s.kick('kws', 1000);
  const k = x.t.set.at(-1)!;
  x.s.stop();
  assert.ok(x.t.cleared.includes(1) && x.t.cleared.includes(k.h), 'the hourly plan and the kick');
  assert.equal(x.s.kick('kws', 1000), false);
  // a run already under way when the scheduler stopped
  let finish!: (r: JobResult) => void;
  const y = fakeTimers(), log = new MemoryJobRunLog();
  const job: JobDef = { name: 'kws', replaces: '-', schedule: { everyHours: 1 }, run: () => new Promise<JobResult>(r => { finish = r; }) };
  const s = new Scheduler({ runner: new JobRunner({ log }), tz: IST, timersOn: true, now: () => NOW, ...y });
  s.start([job]);
  s.kick('kws', 0);
  y.set.at(-1)!.fn();
  await settle();
  s.stop();
  const before = y.set.length;
  finish({ againInMs: 60_000 });
  await settle(); await settle();
  assert.equal(y.set.length, before, 'no timer left behind');
});

test('services.kick: false until the server connects it to the scheduler (a by-hand command, tests); a run by hand ignores againInMs', async () => {
  const s = createServices(loadConfig({ LOG_LEVEL: 'silent', DATA_PROVIDER: 'memory' }));
  assert.equal(s.kick('kws', 1000), false);
  const r = await s.runner.runJob('style', async () => ({ rows: 1, againInMs: 60_000 }));
  assert.equal(r.againInMs, 60_000, 'kept on the run for the scheduler');
  assert.equal(r.details, undefined, 'not written to job_runs');
});
