/* Jobs: the schedule on the script's clock (Asia/Kolkata), TIMERS off = nothing runs on its own, leases across processes,
 * and the cache mirror (a fake Apps Script answers ?cache=; nothing real is called). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from '../src/core/config/env.ts';
import { createServices } from '../src/core/services.ts';
import { nextRun, Scheduler, type JobDef } from '../src/core/jobs/scheduler.ts';
import { JobRunner, MemoryJobRunLog } from '../src/core/jobs/runner.ts';
import { MemoryLeaseStore } from '../src/core/gas/lock.ts';
import { MemoryCacheDocStore } from '../src/core/gas/cache-doc.ts';
import { MemoryPropertyStore } from '../src/core/gas/properties.ts';
import { mirrorCaches, lmNamesFrom, MIRROR_MAIN } from '../src/core/jobs/cache-mirror.ts';
import { cacheMirrorJob, coreJobs } from '../src/core/jobs/jobs.ts';

const IST = 'Asia/Kolkata';
const at = (iso: string) => new Date(iso);

test('schedule: Apps Script\'s trigger kinds, on the Asia/Kolkata clock (not the server\'s UTC)', () => {
  // 10:07 UTC = 15:37 IST → the next quarter hour is 15:45 IST = 10:15 UTC
  assert.equal(nextRun({ everyMinutes: 15 }, at('2026-12-07T10:07:30Z'), IST).toISOString(), '2026-12-07T10:15:00.000Z');
  assert.equal(nextRun({ everyMinutes: 15 }, at('2026-12-07T10:15:00Z'), IST).toISOString(), '2026-12-07T10:30:00.000Z', 'strictly after');
  // 00:00 UTC = 05:30 IST → 02:00 IST next day = 20:30 UTC
  assert.equal(nextRun({ atHours: [2] }, at('2026-12-07T00:00:00Z'), IST).toISOString(), '2026-12-07T20:30:00.000Z');
  assert.equal(nextRun({ atHours: [2] }, at('2026-12-07T00:00:00Z'), 'UTC').toISOString(), '2026-12-07T02:00:00.000Z', 'the zone matters');
  // every 6 hours from IST midnight: 05:30 IST → 06:00 IST = 00:30 UTC
  assert.equal(nextRun({ everyHours: 6 }, at('2026-12-07T00:00:00Z'), IST).toISOString(), '2026-12-07T00:30:00.000Z');
  assert.equal(nextRun({ atHours: [9, 21] }, at('2026-12-07T04:00:00Z'), IST).toISOString(), '2026-12-07T15:30:00.000Z');
});

function fakeTimers() {
  const set: { fn: () => void; ms: number }[] = [];
  return { set, setTimer: (fn: () => void, ms: number) => { set.push({ fn, ms }); return set.length; }, clearTimer: () => undefined };
}

test('TIMERS off (the default): nothing is planned, nothing runs', () => {
  const t = fakeTimers();
  let ran = 0;
  const job: JobDef = { name: 'x', replaces: '-', schedule: { everyMinutes: 1 }, run: async () => { ran++; return {}; } };
  const s = new Scheduler({ runner: new JobRunner({ log: new MemoryJobRunLog() }), tz: IST, timersOn: false, ...t });
  assert.equal(s.start([job]), 0);
  assert.equal(t.set.length, 0);
  assert.equal(s.planned.size, 0);
  assert.equal(ran, 0);
});

test('TIMERS=1: each job is planned at its next time, runs through the runner (one row), then is planned again', async () => {
  const t = fakeTimers();
  const log = new MemoryJobRunLog();
  let ran = 0;
  const job: JobDef = { name: 'mirror', replaces: '-', schedule: { everyMinutes: 15 }, run: async () => { ran++; return { rows: 2 }; } };
  const s = new Scheduler({ runner: new JobRunner({ log }), tz: IST, timersOn: true, now: () => at('2026-12-07T10:07:30Z'), ...t });
  assert.equal(s.start([job]), 1);
  assert.equal(s.planned.get('mirror')!.toISOString(), '2026-12-07T10:15:00.000Z');
  assert.equal(t.set[0]!.ms, 450_000);
  t.set[0]!.fn();
  await new Promise(r => setImmediate(r));
  assert.equal(ran, 1);
  assert.deepEqual([...log.runs.values()].map(r => [r.job, r.status, r.rows]), [['mirror', 'ok', 2]]);
  assert.equal(t.set.length, 2, 'planned again');
  s.stop();
  assert.equal(s.planned.size, 0);
});

test('runner + lease: a job held elsewhere is skipped (row written, work not run); the lease is freed after a run', async () => {
  const leases = new MemoryLeaseStore();
  const log = new MemoryJobRunLog();
  const r = new JobRunner({ log, leases });
  const other = await leases.tryLock('job:nightly', 60_000);     // another process holds it
  let ran = 0;
  const skip = await r.runJob('nightly', async () => { ran++; return {}; });
  assert.equal(skip.status, 'skipped');
  assert.equal(ran, 0);
  await leases.release(other!);
  assert.equal((await r.runJob('nightly', async () => { ran++; return { rows: 1 }; })).status, 'ok');
  assert.equal(ran, 1);
  assert.equal(leases.held.has('job:nightly'), false, 'freed');
  assert.equal((await r.runJob('nightly', async () => { throw new Error('boom'); })).status, 'failed');
  assert.equal(leases.held.has('job:nightly'), false, 'freed after a failure too');
  assert.deepEqual([...log.runs.values()].map(x => [x.status, x.details ?? null]),
    [['skipped', { why: 'its lease is held (running elsewhere)' }], ['ok', null], ['failed', null]]);
});

/* ---------------- the cache mirror ---------------- */

const KEY = 'S3cret-key';
function fakeAppsScript(answers: Record<string, unknown>, opts: { down?: boolean } = {}) {
  const asked: string[] = [];
  const urls: string[] = [];
  const f = async (url: string, init: RequestInit) => {
    if (opts.down) throw new TypeError('fetch failed');
    const u = new URL(url);
    urls.push(u.origin + u.pathname);
    assert.equal(init.method, 'GET', 'the mirror only reads');
    assert.equal(u.searchParams.get('key'), KEY);
    const name = u.searchParams.get('cache')!;
    asked.push(name);
    const a = name in answers ? answers[name] : { ok: false, error: 'nothing cached for "' + name + '" yet' };
    return new Response(typeof a === 'string' ? a : JSON.stringify(a), { status: 200 });
  };
  return { f, asked, urls };
}

test('lmNamesFrom: the Listing cache\'s tabs named by lmMeta, plus the A+ tabs per brand', () => {
  assert.deepEqual(lmNamesFrom({
    parts: { listings: { SP: ['lmListings_SP_0', 'lmListings_SP_1'] }, catalog: { CPC: ['lmCatalog_CPC_0'] } },
    aplus: { SP: { tab: 'lmAplus_SP' } },
  }), ['lmListings_SP_0', 'lmListings_SP_1', 'lmCatalog_CPC_0', 'lmAplus_SP', 'lmAplus_Mods_SP', 'lmAplus_CPC', 'lmAplus_Mods_CPC']);
  assert.deepEqual(lmNamesFrom(null), ['lmAplus_SP', 'lmAplus_Mods_SP', 'lmAplus_CPC', 'lmAplus_Mods_CPC']);
});

test('cache mirror: copies each answer into its store, leaves "nothing cached" alone, skips MIRROR_SKIP, hides the key', async () => {
  const apps = fakeAppsScript({
    daily: { ok: true, name: 'daily', data: { z: 1, a: 2 } },
    adEntities: { ok: true, name: 'adEntities', data: { campaigns: [] } },
    lmMeta: { ok: true, name: 'lmMeta', data: { parts: { listings: { SP: ['lmListings_SP_0'] } } } },
    lmListings_SP_0: { ok: true, data: [['sku', 'asin']] },
    weekly: { ok: false, error: 'Unauthorized. (key ' + KEY + ')' },
    returns: '<html>Apps Script error page</html>',
  });
  const store = new MemoryCacheDocStore();
  const res = await mirrorCaches({ appsScriptUrl: 'https://script.example/macros/s/ID/exec', apiKey: KEY, store, fetch: apps.f, skip: [' recent ', ''], seen: new Map() });

  assert.deepEqual([...store.docs.entries()].map(([n, d]) => [n, d.store, d.text, d.job]), [
    ['daily', 'main', '{"z":1,"a":2}', 'cacheMirror'],
    ['adEntities', 'ads', '{"campaigns":[]}', 'cacheMirror'],
    ['lmMeta', 'lm', '{"parts":{"listings":{"SP":["lmListings_SP_0"]}}}', 'cacheMirror'],
    ['lmListings_SP_0', 'lm', '[["sku","asin"]]', 'cacheMirror'],
  ]);
  assert.equal(res.rows, 4);
  const d = res.details as { nothing: string[]; skipped: string[]; failed: Record<string, string> };
  assert.deepEqual(d.skipped, ['recent']);
  assert.ok(!apps.asked.includes('recent'));
  assert.deepEqual(d.failed, { weekly: 'Unauthorized. (key [hidden])', returns: 'answer 200 was not JSON' });
  assert.equal(d.nothing.length, MIRROR_MAIN.length + 7 + 1 + 1 + 4 - 4 - 1 - 2, 'every other name: nothing cached yet');
  assert.ok(apps.urls.every(u => u === 'https://script.example/macros/s/ID/exec'), 'only Apps Script is asked');
});

test('cache mirror: Apps Script down = the run fails, and the error never carries the key', async () => {
  const store = new MemoryCacheDocStore();
  await assert.rejects(
    mirrorCaches({ appsScriptUrl: 'https://script.example/exec', apiKey: KEY, store, fetch: fakeAppsScript({}, { down: true }).f }),
    (e: Error) => /^every cache failed — first: daily: Address unavailable: https:\/\/script\.example\/exec\?key=\[hidden\]&cache=daily$/.test(e.message) && !e.message.includes(KEY),
  );
  assert.equal(store.docs.size, 0);
});

test('cache mirror job: left out with the missing NAMES; with them, one job_runs row per run', async () => {
  const bare = createServices(loadConfig({ LOG_LEVEL: 'silent' }));
  assert.deepEqual(cacheMirrorJob(bare), { skipped: 'cacheMirror', missing: ['APPS_SCRIPT_URL', 'API_KEY', 'SUPABASE_URL', 'SUPABASE_SERVICE_KEY'] });
  assert.deepEqual(coreJobs(bare).left, [{ job: 'cacheMirror', missing: ['APPS_SCRIPT_URL', 'API_KEY', 'SUPABASE_URL', 'SUPABASE_SERVICE_KEY'] },
    { job: 'erpCopy', missing: ['ERP_SYNC_URL', 'ERP_SYNC_TOKEN', 'SUPABASE_URL', 'SUPABASE_SERVICE_KEY'] },         // the ERP copy (through ERP_SYNC)
    { job: 'jobRunsTrim', missing: ['SUPABASE_URL', 'SUPABASE_SERVICE_KEY'] }]);                                      // the job_runs trim (10 Dec)

  const config = loadConfig({
    LOG_LEVEL: 'silent', APPS_SCRIPT_URL: 'https://script.example/exec', API_KEY: KEY,
    SUPABASE_URL: 'https://proj.supabase.co', SUPABASE_SERVICE_KEY: 'service-key', MIRROR_SKIP: 'daily',
  });
  const apps = fakeAppsScript({ daily: { ok: true, data: [1] }, weekly: { ok: true, data: [2] } });
  const jobLog = new MemoryJobRunLog();
  const cacheDocs = new MemoryCacheDocStore();
  const s = createServices(config, { fetch: apps.f, overrides: { cacheDocs, jobLog, leases: new MemoryLeaseStore(), props: new MemoryPropertyStore() } });
  const { jobs, left } = coreJobs(s);
  assert.deepEqual(left, [{ job: 'erpCopy', missing: ['ERP_SYNC_URL', 'ERP_SYNC_TOKEN'] }]);   // the ERP copy needs its own names
  assert.deepEqual(jobs.map(j => [j.name, j.schedule]), [['cacheMirror', { everyMinutes: 15 }], ['jobRunsTrim', { atHours: [3] }]]);
  const run = await s.runner.runJob(jobs[0]!.name, jobs[0]!.run, jobs[0]!);
  assert.equal(run.status, 'ok');
  assert.equal(run.rows, 1);
  assert.deepEqual([...cacheDocs.docs.keys()], ['weekly'], 'daily is in MIRROR_SKIP');
  assert.deepEqual([...jobLog.runs.values()].map(r => [r.job, r.status, r.rows]), [['cacheMirror', 'ok', 1]]);
});
