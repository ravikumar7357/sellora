/* A job with a fixed hour that the server missed (a deploy, a restart) runs later the same day, once, never twice (core/jobs/scheduler.ts, LATE).
 * A made-up clock that fires the timers itself; the real runner, its log and its leases in memory. Nothing really waits. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JobRunner, MemoryJobRunLog } from '../src/core/jobs/runner.ts';
import { LATE_AFTER_MS, Scheduler, lastHourToday, type JobDef, type SchedulerDeps } from '../src/core/jobs/scheduler.ts';
import { MemoryLeaseStore } from '../src/core/gas/lock.ts';

const IST = 'Asia/Kolkata', MIN = 60_000;
/** An India time as an instant. */
const ist = (day: string, hm: string) => new Date(`2027-01-${day}T${hm}:00+05:30`);
const settle = async () => { for (let i = 0; i < 12; i++) await new Promise(r => setImmediate(r)); };

/** One database (the log, the leases) and one clock; each server() is a backend started on them. */
function world(from: Date) {
  let now = from.getTime(), n = 0;
  const timers = new Map<number, { at: number; fn: () => void }>();
  const log = new MemoryJobRunLog(() => now), leases = new MemoryLeaseStore();
  const ran: string[] = [];
  const say = () => new Date(now + 5.5 * 60 * MIN).toISOString().slice(8, 16).replace('T', ' ');
  const job = (name: string, atHours: number[], more: Partial<JobDef> = {}): JobDef => ({ name, replaces: '-', schedule: { atHours }, run: async () => { ran.push(name + ' ' + say()); return { rows: 1 }; }, ...more });
  return {
    log, leases, ran, job,
    async go(to: Date) {
      for (;;) {
        const next = [...timers].filter(([, t]) => t.at <= to.getTime()).sort((a, b) => a[1].at - b[1].at || a[0] - b[0])[0];
        if (!next) break;
        timers.delete(next[0]); now = Math.max(now, next[1].at); next[1].fn(); await settle();
      }
      now = to.getTime();
    },
    server(jobs: JobDef[], more: Partial<SchedulerDeps> = {}) {
      const s = new Scheduler({ runner: new JobRunner({ log, leases, now: () => new Date(now) }), tz: IST, timersOn: true, now: () => new Date(now), lastRun: j => log.lastStart(j),
        setTimer: (fn, ms) => { timers.set(++n, { at: now + ms, fn }); return n; }, clearTimer: t => { timers.delete(t as number); }, ...more });
      s.start(jobs);
      return s;
    },
    rows: () => [...log.runs.values()].map(r => [r.job, r.status, r.details?.via ?? null]),
    waiting: () => timers.size,
  };
}

test('the last of a job\'s hours that has come today, on India\'s clock; yesterday\'s hour and other schedules: none', () => {
  const s = { atHours: [7, 19] };
  const iso = (day: string, hm: string) => lastHourToday(s, ist(day, hm), IST)?.toISOString() ?? null;
  assert.equal(iso('05', '06:59'), null);
  assert.equal(iso('05', '00:00'), null, 'yesterday\'s 19:00 is not today\'s');
  assert.equal(iso('05', '07:00'), ist('05', '07:00').toISOString());
  assert.equal(iso('05', '18:59'), ist('05', '07:00').toISOString());
  assert.equal(iso('05', '23:59'), ist('05', '19:00').toISOString());
  assert.equal(lastHourToday({ everyHours: 1 }, ist('05', '12:00'), IST), null);
  assert.equal(lastHourToday({ everyMinutes: 10 }, ist('05', '12:00'), IST), null);
  assert.equal(lastHourToday({ atHours: [0] }, ist('05', '00:00'), IST)!.toISOString(), ist('05', '00:00').toISOString());
});

test('a restart over the hour: the job runs that day, 5 minutes after the server is back, and once; the next day at its hour again', async () => {
  const w = world(ist('04', '05:00')), jobs = [w.job('paid', [6])];
  const a = w.server(jobs);
  await w.go(ist('05', '05:59'));
  a.stop();                                            // down from 05:59 to 06:01
  await w.go(ist('05', '06:01'));
  const b = w.server(jobs);
  await w.go(ist('05', '12:00'));
  assert.deepEqual(w.ran, ['paid 04 06:00', 'paid 05 06:06']);
  assert.deepEqual(w.rows(), [['paid', 'ok', null], ['paid', 'ok', 'late']]);
  b.stop();
  const c = w.server(jobs);                            // two more restarts the same day: nothing more
  await w.go(ist('05', '15:00'));
  c.stop();
  w.server(jobs);
  await w.go(ist('06', '07:00'));
  assert.deepEqual(w.ran.slice(2), ['paid 06 06:00']);
  assert.equal(w.rows().length, 3, 'looking writes no row');
});

test('several deploys in a row: the late run comes once, after the last one', async () => {
  const w = world(ist('04', '05:00')), jobs = [w.job('paid', [6])];
  const a = w.server(jobs);
  await w.go(ist('05', '05:59'));
  a.stop();
  for (const t of ['06:01', '06:04', '06:08']) { await w.go(ist('05', t)); const s = w.server(jobs); await w.go(new Date(ist('05', t).getTime() + 2 * MIN)); s.stop(); }
  await w.go(ist('05', '06:12'));
  w.server(jobs);
  await w.go(ist('05', '23:00'));
  assert.deepEqual(w.ran, ['paid 04 06:00', 'paid 05 06:17']);
});

test('not late: a job that began at its hour and failed, one cut off by the restart, one run by hand since, one that never ran here', async () => {
  const w = world(ist('04', '05:00'));
  const jobs = [w.job('failed', [6], { run: async () => { w.ran.push('failed'); throw new Error('Amazon away'); } }), w.job('cut', [7], { run: () => { w.ran.push('cut'); return new Promise(() => undefined); } }), w.job('byHand', [8]), w.job('fine', [3])];
  for (const n of ['failed', 'cut', 'byHand', 'fine']) await w.log.finish(await w.log.start(n, ist('03', '09:00')), { status: 'ok', finishedAt: ist('03', '09:01') });
  await w.go(ist('05', '02:00'));
  const a = w.server(jobs);
  await w.go(ist('05', '07:30'));
  a.stop();
  await w.log.finish(await w.log.start('byHand', ist('05', '08:20')), { status: 'ok', finishedAt: ist('05', '08:30') });
  await w.go(ist('05', '09:00'));
  const before = [...w.ran];
  w.server([...jobs, w.job('new', [4])]);
  await w.go(ist('05', '23:30'));
  assert.deepEqual(before, ['fine 05 03:00', 'failed', 'cut']);
  assert.deepEqual(w.ran, before, 'nothing more that day');
  assert.equal(w.log.runs.size, 4 + 4, 'and no row for having looked');
});

test('two hours a day (07:00 and 19:00): both missed is one run; the morning missed and the evening near: the evening\'s run is enough', async () => {
  const seed = async (w: ReturnType<typeof world>) => w.log.finish(await w.log.start('ent', ist('04', '19:00')), { status: 'ok', finishedAt: ist('04', '19:02') });
  const both = world(ist('05', '20:00'));
  await seed(both);
  both.server([both.job('ent', [7, 19])]);
  await both.go(ist('06', '06:00'));
  assert.deepEqual(both.ran, ['ent 05 20:05']);
  const near = world(ist('05', '18:57'));
  await seed(near);
  near.server([near.job('ent', [7, 19])]);
  await near.go(ist('06', '06:00'));
  assert.deepEqual(near.ran, ['ent 05 19:00']);
  // the clock of the machine a moment behind: the run that began just before 19:00 is the 19:00 run
  const early = world(ist('05', '20:00'));
  await early.log.finish(await early.log.start('ent', new Date(ist('05', '19:00').getTime() - 800)), { status: 'ok', finishedAt: ist('05', '19:02') });
  early.server([early.job('ent', [7, 19])]);
  await early.go(ist('06', '06:00'));
  assert.deepEqual(early.ran, []);
});

test('late at night: an hour of yesterday is not made up after midnight', async () => {
  const w = world(ist('05', '23:57'));
  await w.log.finish(await w.log.start('ent', ist('04', '19:00')), { status: 'ok', finishedAt: ist('04', '19:02') });
  w.server([w.job('ent', [19])]);
  await w.go(ist('06', '12:00'));
  assert.deepEqual(w.ran, []);
});

test('several late jobs run one after the other; stop() ends the row and leaves no timer', async () => {
  const w = world(ist('05', '09:00'));
  let free: () => void = () => undefined, both = 0;
  const slow = () => w.job('ledger', [7], { run: () => { w.ran.push('ledger'); both++; return new Promise(r => { free = () => { both--; r({ rows: 1 }); }; }); } });
  const jobs = [w.job('paid', [6]), slow(), w.job('inbound', [8], { run: async () => { assert.equal(both, 0, 'not while another is at work'); w.ran.push('inbound'); return {}; } })];
  for (const j of jobs) await w.log.finish(await w.log.start(j.name, ist('04', '09:00')), { status: 'ok', finishedAt: ist('04', '09:01') });
  const s = w.server(jobs);
  await w.go(ist('05', '09:10'));
  assert.deepEqual(w.ran, ['paid 05 09:05', 'ledger']);
  free(); await settle();
  assert.deepEqual(w.ran, ['paid 05 09:05', 'ledger', 'inbound']);
  s.stop();
  assert.equal(w.waiting(), 0);
  const x = world(ist('05', '09:00'));
  await x.log.finish(await x.log.start('paid', ist('04', '09:00')), { status: 'ok', finishedAt: ist('04', '09:01') });
  const y = x.server([x.job('paid', [6])]);
  assert.equal(x.waiting(), 2, 'its next hour, and the look for late jobs');
  y.stop();
  assert.equal(x.waiting(), 0);
});

test('two servers that look at the same moment: one runs it, the other finds it done; a log that cannot be read: nobody runs it', async () => {
  const w = world(ist('05', '09:00')), jobs = [w.job('paid', [6])];
  await w.log.finish(await w.log.start('paid', ist('04', '09:00')), { status: 'ok', finishedAt: ist('04', '09:01') });
  // the second has asked "is it late?" and heard yes; by the time it takes the lease, the first has run the job and given the lease back
  let first = true, done: () => void = () => undefined;
  const ranOnce = new Promise<void>(r => { done = r; });
  const slowAnswer = async (j: string) => { const at = await w.log.lastStart(j); if (first) { first = false; await ranOnce; } return at; };
  w.server(jobs, { lastRun: slowAnswer });
  w.server([{ ...jobs[0]!, run: async () => { const r = await jobs[0]!.run(); setTimeout(done, 20); return r; } }]);
  await w.go(ist('05', '09:05'));
  await ranOnce; await settle();
  await w.go(ist('05', '12:00'));
  assert.deepEqual(w.rows().slice(1), [['paid', 'ok', 'late']]);
  assert.equal(w.ran.length, 1);
  const z = world(ist('05', '09:00'));
  z.server([z.job('paid', [6])], { lastRun: async () => { throw new Error('database away'); } });
  await z.go(ist('05', '12:00'));
  assert.deepEqual([z.ran, z.rows()], [[], []]);
});

test('TIMERS off: nobody looks; only the jobs it may run on its own are looked at; without the log there is no look', () => {
  const at = ist('05', '09:00');
  const w = world(at), jobs = [w.job('paid', [6]), w.job('jobRunsTrim', [3])];
  w.server(jobs, { timersOn: false });
  assert.equal(w.waiting(), 0);
  w.server(jobs, { timersOn: false, only: ['jobRunsTrim'] });
  assert.equal(w.waiting(), 2);
  const v = world(at);
  v.server([v.job('paid', [6])], { lastRun: undefined });
  assert.equal(v.waiting(), 1, 'its next hour only');
  assert.ok(LATE_AFTER_MS > 180_000, 'longer than the deploy script waits for a new version (WAIT_SECONDS)');
});
