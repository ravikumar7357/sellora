/* 17 Dec 2026 (Vishesh): TIMERS_ONLY — with TIMERS = 0, only the cache copy (cacheMirror) and the job_runs trim may still run
 * on their own. Stand-ins only (an injected clock and timers). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JobRunner, MemoryJobRunLog } from '../src/core/jobs/runner.ts';
import { Scheduler, type JobDef } from '../src/core/jobs/scheduler.ts';
import { MemoryLeaseStore } from '../src/core/gas/lock.ts';
import { loadConfig, timersOnlyOf, ConfigError } from '../src/core/config/env.ts';

const NOW = new Date('2026-12-17T04:07:30Z');
const settle = () => new Promise(r => setImmediate(r));

function setup(only: string[]) {
  const set: { fn: () => void; ms: number }[] = [];
  const runner = new JobRunner({ log: new MemoryJobRunLog(), leases: new MemoryLeaseStore() });
  const ran: string[] = [];
  const job = (name: string, schedule: JobDef['schedule']): JobDef => ({ name, replaces: '-', schedule, run: async () => { ran.push(name); return { rows: 1 }; } });
  const s = new Scheduler({ runner, tz: 'Asia/Kolkata', timersOn: false, only, now: () => NOW,
    setTimer: (fn, ms) => { set.push({ fn, ms }); return set.length; }, clearTimer: () => undefined });
  const n = s.start([job('cacheMirror', { everyMinutes: 15 }), job('erpCopy', { everyHours: 1 }), job('jobRunsTrim', { everyHours: 24 })]);
  return { s, n, set, ran };
}

test('TIMERS 0 + TIMERS_ONLY: only the named jobs are planned and run; every other job stays off; kick still refused', async () => {
  const x = setup(['cacheMirror', 'jobRunsTrim']);
  assert.equal(x.n, 2);
  assert.deepEqual([...x.s.planned.keys()].sort(), ['cacheMirror', 'jobRunsTrim']);
  x.set[0]!.fn(); await settle(); await settle();
  assert.deepEqual(x.ran, ['cacheMirror']);
  assert.ok(x.s.planned.has('cacheMirror'), 'planned again after its run');
  assert.equal(x.s.kick('cacheMirror', 0), false);
  assert.equal(x.s.kick('erpCopy', 0), false);
});

test('TIMERS 0 with no TIMERS_ONLY: nothing runs on its own (as before)', () => {
  const x = setup([]);
  assert.equal(x.n, 0);
  assert.equal(x.set.length, 0);
});

test('TIMERS_ONLY may only name cacheMirror and jobRunsTrim; empty = none', () => {
  assert.deepEqual(timersOnlyOf(loadConfig({ LOG_LEVEL: 'silent', TIMERS_ONLY: 'cacheMirror, jobRunsTrim' })), ['cacheMirror', 'jobRunsTrim']);
  assert.deepEqual(timersOnlyOf(loadConfig({ LOG_LEVEL: 'silent', TIMERS_ONLY: '' })), []);
  assert.deepEqual(timersOnlyOf(loadConfig({ LOG_LEVEL: 'silent' })), []);
  for (const bad of ['erpCopy', 'cacheMirror,erpCopy', 'nightly', '*'])
    assert.throws(() => loadConfig({ LOG_LEVEL: 'silent', TIMERS_ONLY: bad }), (e: unknown) => e instanceof ConfigError && /TIMERS_ONLY/.test(String((e as Error).message)));
});

test('cache mirror: the same answer as last time is not written again (unchanged); a changed one is', async () => {
  const { mirrorCaches } = await import('../src/core/jobs/cache-mirror.ts');
  const { MemoryCacheDocStore } = await import('../src/core/gas/cache-doc.ts');
  let daily: unknown = { a: 1 };
  const f = async (url: string) => {
    const name = new URL(url).searchParams.get('cache');
    const a = name === 'daily' ? { ok: true, data: daily } : { ok: false, error: 'nothing cached for "' + name + '" yet' };
    return new Response(JSON.stringify(a), { status: 200 });
  };
  const store = new MemoryCacheDocStore(), seen = new Map<string, string>();
  let writes = 0;
  const w = store.write.bind(store);
  store.write = async (...a: Parameters<typeof w>) => { writes++; return w(...a); };
  const run = () => mirrorCaches({ appsScriptUrl: 'https://script.example/exec', apiKey: 'k', store, fetch: f, seen });
  const r1 = await run();
  assert.deepEqual([r1.rows, writes], [1, 1]);
  const r2 = await run();
  assert.deepEqual([r2.rows, writes, (r2.details as { unchanged: number }).unchanged], [0, 1, 1]);
  daily = { a: 2 };
  const r3 = await run();
  assert.deepEqual([r3.rows, writes], [1, 2]);
});
