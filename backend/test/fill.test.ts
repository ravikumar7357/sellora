/* FILL FROM AMAZON (19 Dec 2026, core/jobs/fill.ts): which jobs the server plans (fill mode / the kill switch / TIMERS off),
 * the gate before every run (not started, paused, the waves), the clean start, the status, Shopify never asked, the 53-week
 * history of ads per product per week (keep-weeks.ts), the old ad history copied once (ad-history.ts, copy-once adhist),
 * old Sellora watched read-only (fill-old.ts) and the mirror refusing. Stand-ins only: no Amazon, no Supabase, no network. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loadConfig } from '../src/core/config/env.ts';
import { createServices } from '../src/core/services.ts';
import { Scheduler, type JobDef } from '../src/core/jobs/scheduler.ts';
import { JobRunner, MemoryJobRunLog } from '../src/core/jobs/runner.ts';
import { MemoryCacheDocStore } from '../src/core/gas/cache-doc.ts';
import { MemoryPropertyStore } from '../src/core/gas/properties.ts';
import {
  FILL_KEY, FILL_WAVE_HOURS, FILL_WAVES, dateSpan, fillGate, fillPause, fillStart, fillState, fillStatus, planJobs, timerConfig,
} from '../src/core/jobs/fill.ts';
import { coreJobs } from '../src/core/jobs/jobs.ts';
import { moduleJobs } from '../src/modules/index.ts';
import { ADS_TIMERS, timerLive } from '../src/modules/ads/timers/jobs.ts';
import { timerDeps } from '../src/modules/ads/timers/deps.ts';
import { naming } from '../src/core/jobs/live.ts';
import { KEEP_WEEKS, firstFullWeek, keepOlderWeeks } from '../src/modules/ads/timers/keep-weeks.ts';
import { mergeAdHistory, spanOf } from '../src/core/jobs/ad-history.ts';
import { copyOnce, COPY_ONCE_JOB } from '../src/core/jobs/copy-once.ts';
import { watchOld } from '../src/core/jobs/fill-old.ts';
import { deps as copyDeps, stores as copyStores, GAS_URL, KEY } from './copy-once-standin.ts';

const IST = 'Asia/Kolkata';
const T0 = Date.parse('2026-12-19T06:00:00Z');
const HOUR = 3_600_000;
const settle = () => new Promise(r => setImmediate(r));

const job = (name: string, more: Partial<JobDef> = {}): JobDef & { ran: () => number } => {
  let n = 0;
  return Object.assign({ name, replaces: '-', schedule: { everyMinutes: 10 } as const, run: async () => { n++; return { rows: 1 }; }, ...more }, { ran: () => n });
};
const ALL = () => [job('cacheMirror', { noAmazon: true }), job('erpCopy'), job('jobRunsTrim', { noAmazon: true }), job('nightly', { writes: ['daily'], waiting: ['the ERP hold'] }),
  job('match', { writes: ['matchBiz'] }), job('live', { writes: ['recent'], waiting: ['LIVE_PAGE_READS_SELLORA'] }), job('style', { writes: ['lmAiStyle'] }), job('reimbPaid')];

/* ------------------------------------------------------------------ which jobs */

test('fill mode: every job but the mirror and style; the holds and MIRROR_SKIP are not asked; real names', () => {
  const props = new MemoryPropertyStore();
  const p = planJobs(ALL(), { config: { TIMERS: '1', FILL_FROM_AMAZON: '1' }, props });
  assert.deepEqual(p.jobs.map(j => j.name), ['erpCopy', 'jobRunsTrim', 'nightly', 'match', 'live', 'reimbPaid']);
  assert.deepEqual(p.left.map(l => l.job), ['cacheMirror', 'style']);
  assert.match(p.left[0]!.missing[0]!, /the cache mirror is off/);
  assert.match(p.left[1]!.missing[0]!, /Claude/);
  // the scheduler in fill mode plans them all, although nightly / live are "waiting" and nothing is in MIRROR_SKIP
  const set: number[] = [];
  const s = new Scheduler({ runner: new JobRunner({ log: new MemoryJobRunLog() }), tz: IST, timersOn: true, fill: true, mirrorSkip: [],
    now: () => new Date(T0), setTimer: (_f, ms) => { set.push(ms); return set.length; }, clearTimer: () => undefined });
  assert.equal(s.start(p.jobs), 6);
  assert.deepEqual([...s.planned.keys()], ['erpCopy', 'jobRunsTrim', 'nightly', 'match', 'live', 'reimbPaid']);
  s.stop();
});

test('the kill switch (TIMERS=1, FILL_FROM_AMAZON not 1): only the jobs that never call Amazon — never the mirror', () => {
  for (const FILL_FROM_AMAZON of ['0'] as const) {
    const p = planJobs(ALL(), { config: { TIMERS: '1', FILL_FROM_AMAZON }, props: new MemoryPropertyStore() });
    assert.deepEqual(p.jobs.map(j => j.name), ['jobRunsTrim']);
    assert.equal(p.left.length, 7);
    assert.ok(p.left.every(l => /kill switch/.test(l.missing[0]!)));
  }
});

test('TIMERS=0 (PCs, tests): the jobs as given — the scheduler plans nothing anyway', () => {
  const p = planJobs(ALL(), { config: { TIMERS: '0', FILL_FROM_AMAZON: '1' }, props: null });
  assert.equal(p.jobs.length, 8);
  const s = new Scheduler({ runner: new JobRunner({ log: new MemoryJobRunLog() }), tz: IST, timersOn: false, fill: true });
  assert.equal(s.start(p.jobs), 0);
});

test('fill mode without the database: the Amazon jobs are left out with the NAMES (never fatal)', () => {
  const p = planJobs(ALL(), { config: { TIMERS: '1', FILL_FROM_AMAZON: '1' }, props: null });
  assert.deepEqual(p.jobs.map(j => j.name), ['jobRunsTrim']);
  assert.deepEqual(p.left.find(l => l.job === 'nightly')!.missing, ['SUPABASE_URL', 'SUPABASE_SERVICE_KEY']);
});

test('the real core + module jobs: fill mode plans the Amazon timers but never cacheMirror or style; the trim is noAmazon', () => {
  const base = { DATA_PROVIDER: 'memory', TIMERS: '1', FILL_FROM_AMAZON: '1', APPS_SCRIPT_URL: GAS_URL, API_KEY: KEY, CLAUDE_API_KEY: 'stand-in' };
  // every Amazon setting NAME the timers ask for, with a stand-in value (nothing is run, nothing is called)
  const names0 = new Set(moduleJobs(createServices(loadConfig(base))).left.flatMap(l => l.missing).filter(n => /^[A-Z][A-Z0-9_]+$/.test(n) && !/^SUPABASE/.test(n)));
  const s = createServices(loadConfig({ ...base, ...Object.fromEntries([...names0].map(n => [n, n.endsWith('REGION') ? 'na' : '1'])) }));
  const core = coreJobs(s), mods = moduleJobs(s);
  const p = planJobs([...core.jobs, ...mods.jobs], { config: s.config, props: s.props });
  const names = p.jobs.map(j => j.name);
  for (const n of ['nightly', 'v2', 'match', 'ent', 'dec', 'live', 'lm', 'apm', 'kws', 'jobRunsTrim']) assert.ok(names.includes(n), n + ' planned: ' + names.join(', '));
  assert.ok(!names.includes('cacheMirror') && !names.includes('style'));
  assert.ok(p.left.some(l => l.job === 'style'));
  assert.ok(core.jobs.find(j => j.name === 'jobRunsTrim')!.noAmazon);
  for (const n of Object.keys(FILL_WAVES)) assert.ok(typeof FILL_WAVES[n] === 'number' && FILL_WAVES[n]! <= 3, n);
});

/* ------------------------------------------------------------------ the gate */

test('the gate: not started → nothing; the waves 6 hours apart; paused → nothing; resumed → on again', async () => {
  const props = new MemoryPropertyStore(), docs = new MemoryCacheDocStore(), out: string[] = [];
  let now = T0;
  const p = planJobs(ALL(), { config: { TIMERS: '1', FILL_FROM_AMAZON: '1' }, props, now: () => now });
  const run = async (name: string) => p.jobs.find(j => j.name === name)!.run();

  assert.match(String((await run('erpCopy')).details?.note), /^fill: waiting for the clean start: sellora fill start/);
  assert.deepEqual(await run('jobRunsTrim'), { rows: 1 }, 'the trim is never gated');

  assert.equal(await fillStart({ props, docs, now: () => now, out: l => out.push(l) }), 0);
  assert.equal((await fillState(props)).startedAt, new Date(T0).toISOString());
  assert.deepEqual(await run('erpCopy'), { rows: 1 }, 'wave 0 at once');
  assert.match(String((await run('match')).details?.note), /^fill: first fills are spread: wave 1 opens 2026-12-19 12:00 UTC$/);
  assert.match(String((await run('nightly')).details?.note), /wave 3 opens 2026-12-20 00:00 UTC/);
  now = T0 + FILL_WAVE_HOURS * HOUR;
  assert.deepEqual(await run('match'), { rows: 1 });
  assert.match(String((await run('live')).details?.note), /wave 2/);
  now = T0 + 3 * FILL_WAVE_HOURS * HOUR;
  assert.deepEqual(await run('nightly'), { rows: 1 });

  await fillPause({ props, docs, now: () => now, out: l => out.push(l) }, true);
  for (const n of ['erpCopy', 'match', 'nightly', 'live', 'reimbPaid']) assert.match(String((await run(n)).details?.note), /^fill: paused since /, n);
  assert.deepEqual(await run('jobRunsTrim'), { rows: 1 }, 'a pause stops only the Amazon jobs');
  assert.match(out.at(-1)!, /^PAUSED: every job that calls Amazon does nothing from its next run/);
  await fillPause({ props, docs, now: () => now, out: l => out.push(l) }, false);
  assert.deepEqual(await run('nightly'), { rows: 1 });
  assert.equal(await fillGate(props, 'unknown-job', now), null, 'a job not in the waves is wave 0');
});

test('the gate through the runner: a gated run is ONE ok job_runs row with the note, nothing else done', async () => {
  const props = new MemoryPropertyStore(), log = new MemoryJobRunLog();
  const j = job('match');
  const p = planJobs([j], { config: { TIMERS: '1', FILL_FROM_AMAZON: '1' }, props, now: () => T0 });
  const r = await new JobRunner({ log }).runJob('match', p.jobs[0]!.run, p.jobs[0]!);
  assert.equal(r.status, 'ok');
  assert.match(String(r.details?.note), /clean start/);
  assert.equal(j.ran(), 0);
  await settle();
});

/* ------------------------------------------------------------------ the clean start, the status */

test('fill start: empties the add-on caches, takes Shopify out, forgets the "already read" states; once (then --again)', async () => {
  const props = new MemoryPropertyStore(), docs = new MemoryCacheDocStore(), out: string[] = [];
  for (const n of ['sessions', 'matchBiz', 'shopCPC', 'adsAsin', 'weekly']) await docs.write('main', n, { at: 'x', d: { SP: { '2025-06-01': 1 } } }, { job: 'cacheMirror' });
  await docs.write('main', 'daily', { at: 'x', d: { SP: { '2026-12-01': [1, 1, 1] }, CPC: {}, SHOP: { '2026-12-01': [9, 9, 9] } } }, { job: 'cacheMirror' });
  await docs.write('main', 'recent', { at: 'x', to: '2026-12-18', d: { SP: {}, CPC: {}, SHOP: { '2026-12-18': [1, 1, 1] } }, err: '' }, { job: 'cacheMirror' });
  await props.setProperty('MATCH_STATE', '{"filled":{"SP|biz":1}}');
  await props.setProperty('NIGHTLY_STATE', '{"sessHave":{"SP|2026-12-06":1}}');
  const d = { props, docs, now: () => T0, out: (l: string) => out.push(l) };

  assert.equal(await fillStart(d, { dryRun: true }), 0);
  assert.equal(out.at(-1), 'DRY RUN: nothing changed.');
  assert.ok(await docs.stamp('main', 'sessions'));
  assert.equal(await props.getProperty(FILL_KEY), null);

  out.length = 0;
  assert.equal(await fillStart(d), 0);
  for (const n of ['sessions', 'matchBiz', 'shopCPC', 'adsAsin']) assert.equal(await docs.read('main', n), null, n);
  assert.equal(await docs.read('main', 'v2_adsAsin'), null);
  assert.ok(await docs.read('main', 'weekly'), 'a cache replaced whole at its first pass stays until then');
  assert.deepEqual((await docs.read('main', 'daily') as { d: object }).d, { SP: { '2026-12-01': [1, 1, 1] }, CPC: {} });
  assert.deepEqual(Object.keys((await docs.read('main', 'recent') as { d: object }).d), ['SP', 'CPC']);
  assert.equal(await props.getProperty('MATCH_STATE'), null);
  assert.equal(await props.getProperty('NIGHTLY_STATE'), null);
  assert.ok(out.some(l => /^ {2}v2_adsAsin {3}not there$/.test(l)));
  assert.match(out.at(-1)!, /^Started 2026-12-19T06:00:00.000Z\. The waves open every 6 hours/);
  assert.deepEqual((await fillState(props)).cleared, ['sessions', 'matchBiz', 'shopCPC', 'adsAsin']);

  assert.equal(await fillStart(d), 2, 'started already');
  assert.match(out.at(-1)!, /^Already started/);
  assert.equal(await fillStart({ ...d, now: () => T0 + HOUR }, { again: true }), 0);
  assert.equal((await fillState(props)).startedAt, new Date(T0 + HOUR).toISOString());
});

test('fill status: the mode, the waves, and each cache with who wrote it and how far back', async () => {
  const props = new MemoryPropertyStore(), docs = new MemoryCacheDocStore(), out: string[] = [];
  await docs.write('main', 'matchAds', { at: '2026-12-19 10:00', d: { SP: { '2024-03-01': { sp: [1] }, '2026-12-18': { sp: [2] } }, CPC: {} } }, { job: 'match', at: new Date(T0) });
  await docs.write('lm', 'lmListings_SP_P_0', { rows: [] }, { job: 'lm', at: new Date(T0) });
  const d = { props, docs, now: () => T0 + 7 * HOUR, out: (l: string) => out.push(l) };
  await fillStart({ ...d, now: () => T0 });
  out.length = 0;
  assert.equal(await fillStatus({ ...d, config: { TIMERS: '1', FILL_FROM_AMAZON: '1' } }), 0);
  assert.equal(out[0], 'TIMERS=1  FILL_FROM_AMAZON=1  →  every Amazon job fills the caches by itself');
  assert.match(out[1]!, /^started {3}2026-12-19T06:00:00.000Z$/);
  assert.equal(out[2], 'wave 0    open since 2026-12-19 06:00 UTC: erpCopy, ent, dec, kws');
  assert.equal(out[3], 'wave 1    open since 2026-12-19 12:00 UTC: match, reimbPaid, reimbLedger, reimbInbound');
  assert.equal(out[4], 'wave 2    opens 2026-12-19 18:00 UTC: lm, live');
  assert.ok(out.some(l => /^matchAds +2026-12-19 06:00 {2}match .* 2024-03-01 \.\. 2026-12-18$/.test(l)), out.join('\n'));
  assert.ok(out.some(l => /^lmListings_SP_P_0 /.test(l)));
  assert.ok(out.some(l => /^sessions +—$/.test(l)));
  out.length = 0;
  await fillStatus({ ...d, config: { TIMERS: '1', FILL_FROM_AMAZON: '0' } });
  assert.match(out[0]!, /THE KILL SWITCH: no job calls Amazon$/);
  assert.deepEqual(dateSpan({ d: { SP: { '2025-01': 1, x: ['2026-02-03'] } } }), { from: '2025-01', to: '2026-02-03' });
  assert.equal(dateSpan({ a: 1 }), null);
});

/* ------------------------------------------------------------------ Shopify never, timers live */

test('fill mode: a timer sees no Shopify setting (no Shopify call), every timer but style is LIVE', () => {
  const cfg = loadConfig({ DATA_PROVIDER: 'memory', FILL_FROM_AMAZON: '1', SHOPIFY_TOKEN: 'shpat_x', SHOPIFY_STORE: 'ridhi', CPC_SHOPIFY_TOKEN: 'shpat_y', CPC_SHOPIFY_STORE: 'cpc' });
  const t = timerConfig(cfg);
  assert.deepEqual([t.SHOPIFY_TOKEN, t.SHOPIFY_STORE, t.CPC_SHOPIFY_TOKEN, t.CPC_SHOPIFY_STORE], [undefined, undefined, undefined, undefined]);
  assert.equal(cfg.SHOPIFY_TOKEN, 'shpat_x', 'the services keep their own config');
  const s = createServices(cfg);
  assert.equal(timerDeps(s, naming(false)).config.SHOPIFY_TOKEN, undefined);
  for (const tm of ADS_TIMERS) assert.equal(timerLive(tm, s).live, tm.name !== 'style', tm.name);
  assert.match(timerLive(ADS_TIMERS.find(x => x.name === 'style')!, s).waiting[0]!, /leaves it out/);
  // not in fill mode: the old rule (MIRROR_SKIP), and Shopify as set
  const off = createServices(loadConfig({ DATA_PROVIDER: 'memory', SHOPIFY_TOKEN: 'shpat_x' }));
  assert.equal(timerDeps(off, naming(true)).config.SHOPIFY_TOKEN, 'shpat_x');
  assert.equal(timerLive(ADS_TIMERS.find(x => x.name === 'match')!, off).live, false);
});

/* ------------------------------------------------------------------ 53 weeks */

test('53 weeks: ads per product per week keep the weeks Amazon no longer gives; a part-week keeps the fuller cached figure', () => {
  assert.equal(KEEP_WEEKS, 53);
  assert.equal(firstFullWeek('2026-09-13'), '2026-09-13', 'a Sunday: its own week is whole');
  assert.equal(firstFullWeek('2026-09-15'), '2026-09-20');
  const keep = ['2026-01-04', '2026-09-13', '2026-09-20', '2026-12-13'];
  const old = { SP: { A1: { '2025-06-01': [9], '2026-01-04': [1, 1], '2026-09-13': [7, 7], '2026-09-20': [5] }, A2: { '2026-01-04': [3] } }, CPC: { C1: { '2026-01-04': [4] } } };
  const fresh = { SP: { A1: { '2026-12-13': [2], '2026-09-13': [3, 3], '2026-09-20': [6] } } };
  const out = keepOlderWeeks(fresh, old, keep, '2026-09-15');
  assert.deepEqual(out, {
    SP: { A1: { '2026-01-04': [1, 1], '2026-12-13': [2], '2026-09-13': [7, 7], '2026-09-20': [6] }, A2: { '2026-01-04': [3] } },
    CPC: { C1: { '2026-01-04': [4] } },
  });
  assert.deepEqual(Object.keys(out.SP.A1), ['2026-01-04', '2026-12-13', '2026-09-13', '2026-09-20'], 'older weeks first, then tonight\'s in its order');
  assert.ok(!('2025-06-01' in out.SP.A1), 'older than 53 weeks: dropped');
  // empty: nothing cached → tonight's as it is; nothing tonight → the cached weeks stay
  assert.deepEqual(keepOlderWeeks(fresh, {}, keep, '2026-09-15'), fresh);
  assert.deepEqual(keepOlderWeeks({}, { SP: { A1: { '2026-01-04': [1] } } }, keep), { SP: { A1: { '2026-01-04': [1] } } });
  // the window not known (an old state): tonight wins every week it has
  assert.deepEqual(keepOlderWeeks(fresh, old, keep).SP.A1['2026-09-13'], [3, 3]);
});

/* ------------------------------------------------------------------ the old ad history */

const OLD_MATCH = { at: '2026-12-18 15:00', v: 1, d: { SP: { '2024-11-01': { sp: [1], sb: [2], sd: [3] }, '2026-12-17': { sp: [5] } }, CPC: { '2025-02-01': { sp: [7] } } } };
const OLD_DAY = { SP: { '2025-01-05': { sp: [1, 2, 3, 4, 5] }, '2025-03-01': { sb: [1], u: { sb: 1 } } }, CPC: { '2025-01-06': { sd: [9] } } };
const OLD_MONTH = { at: '2026-11-02', d: { SP: { '2025-01': { sp: [['B0A', 'S1', 10, 20, 1, 1, 5, 100]] } }, CPC: { '2025-02': { sb: [['B0C', 'S2', 1, 2, 0, 0, 1, 10]] } } },
  files: [{ at: '2026-11-02T10:00:00Z', brand: 'SP', kind: 'sp', name: 'jan.csv', months: ['2025-01'] }] };

test('ad history merge: Sellora\'s own days win, old Sellora fills the rest; a mirrored copy is replaced whole; uploads keep their u', () => {
  const here = { at: '2026-12-19 15:00', v: 1, d: { SP: { '2026-12-17': { sp: [6] }, '2026-12-18': { sp: [8] } } } };
  const m = mergeAdHistory('matchAds', OLD_MATCH, here, 'match', ['cacheMirror', COPY_ONCE_JOB]);
  assert.deepEqual([m.found, m.added, m.there, m.kept, m.changed], [5, 4, 0, 1, true]);
  const v = m.value as typeof here;
  assert.equal(v.at, '2026-12-19 15:00', 'Sellora\'s own stamp stays');
  assert.deepEqual(v.d.SP['2026-12-17'], { sp: [6] }, 'Sellora\'s own day wins');
  assert.deepEqual((v.d as Record<string, Record<string, unknown>>).CPC!['2025-02-01'], { sp: [7] });
  assert.deepEqual(m.span, ['matchAds CPC sp 2025-02-01 .. 2025-02-01', 'matchAds SP sb 2024-11-01 .. 2024-11-01', 'matchAds SP sd 2024-11-01 .. 2024-11-01', 'matchAds SP sp 2024-11-01 .. 2026-12-18']);
  // twice: nothing new
  const again = mergeAdHistory('matchAds', OLD_MATCH, m.value, 'copyOnce', ['cacheMirror']);
  assert.equal(again.changed, false);
  // last written by the mirror: old Sellora's current copy replaces it whole
  const mir = mergeAdHistory('matchAds', OLD_MATCH, { d: { SP: { '2020-01-01': { sp: [0] } } } }, 'cacheMirror', ['cacheMirror']);
  assert.deepEqual(mir.value, OLD_MATCH);
  // adsDay: the uploaded flag travels with its type
  const day = mergeAdHistory('adsDay', OLD_DAY, { SP: { '2025-03-01': { sp: [4] } } }, 'live', ['cacheMirror']);
  assert.deepEqual((day.value as typeof OLD_DAY).SP['2025-03-01'], { sb: [1], sp: [4], u: { sb: 1 } });
  // monthAds: months and the files list merged
  const mo = mergeAdHistory('monthAds', OLD_MONTH, { at: '2026-12-19', d: { SP: { '2026-11': { sp: [] } } }, files: [{ at: '2026-12-19T09:00:00Z', brand: 'SP', kind: 'sp', name: 'nov.csv' }] }, 'sales', ['cacheMirror']);
  const mv = mo.value as { d: Record<string, Record<string, unknown>>; files: { name: string }[] };
  assert.deepEqual(Object.keys(mv.d.SP!), ['2025-01', '2026-11']);
  assert.deepEqual(mv.files.map(f => f.name), ['nov.csv', 'jan.csv']);
  // nothing here: old Sellora's copy as it is
  assert.deepEqual(mergeAdHistory('adsDay', OLD_DAY, null, null, ['cacheMirror']).value, OLD_DAY);
  assert.deepEqual(spanOf('adsDay', {}), []);
});

test('copy-once --only adhist: both brands, written once, safe to run twice, only GET to Apps Script, never Amazon', async () => {
  const st = copyStores();
  await st.docs.write('main', 'matchAds', { at: 'now', v: 1, d: { SP: { '2026-12-18': { sp: [8] } } } }, { job: 'match' });
  const routes = { 'cache=matchAds': { ok: true, data: OLD_MATCH }, 'cache=adsDay': { ok: true, data: OLD_DAY }, 'cache=monthAds': { ok: true, data: OLD_MONTH } };
  const { d, asked } = copyDeps({ routes, firestore: {}, files: {} }, st, { only: ['adhist'] });
  const r = await copyOnce(d);
  assert.deepEqual(r.failed, []);
  const p = r.parts[0]!;
  assert.deepEqual([r.parts.length, p.part, p.status], [1, 'adhist', 'done']);
  assert.deepEqual(asked, ['cache=matchAds', 'cache=adsDay', 'cache=monthAds']);
  assert.ok(p.notes.includes('matchAds: written (old 5 cells: added 5, same 0, Sellora\'s kept 0)'), p.notes.join('\n'));
  assert.ok(p.notes.includes('  matchAds SP sp 2024-11-01 .. 2026-12-18'));
  assert.deepEqual(await st.docs.read('main', 'adsDay'), OLD_DAY);
  assert.deepEqual(await st.docs.read('main', 'monthAds'), OLD_MONTH);
  assert.equal((await st.docs.list()).find(x => x.name === 'adsDay')!.job, COPY_ONCE_JOB);
  const r2 = await copyOnce(copyDeps({ routes, firestore: {}, files: {} }, st, { only: ['adhist'] }).d);
  assert.equal(r2.parts[0]!.added, 0);
  assert.ok(r2.parts[0]!.notes.every(n => !/: written/.test(n)));
});

test('copy-once adhist: nothing in old Sellora, an error, the settings missing, a dry run', async () => {
  const empty = { 'cache=matchAds': { ok: false, error: 'nothing cached for matchAds yet' }, 'cache=adsDay': { ok: false, error: 'nothing cached for adsDay yet' }, 'cache=monthAds': { ok: false, error: 'nothing cached for monthAds yet' } };
  const e = await copyOnce(copyDeps({ routes: empty, firestore: {}, files: {} }, copyStores(), { only: ['adhist'] }).d);
  assert.deepEqual([e.parts[0]!.status, e.parts[0]!.added], ['done', 0]);
  assert.ok(e.parts[0]!.notes.includes('adsDay: nothing in old Sellora'));
  const bad = await copyOnce(copyDeps({ routes: { 'cache=matchAds': { ok: false, error: 'bad key ' + KEY } }, firestore: {}, files: {} }, copyStores(), { only: ['adhist'] }).d);
  assert.equal(bad.parts[0]!.status, 'failed');
  const miss = await copyOnce(copyDeps({ routes: {}, firestore: {}, files: {} }, copyStores(), { only: ['adhist'], ask: null }).d);
  assert.deepEqual(miss.parts[0]!.missing, ['APPS_SCRIPT_URL', 'API_KEY']);
  const st = copyStores();
  const dry = await copyOnce(copyDeps({ routes: { 'cache=matchAds': { ok: true, data: OLD_MATCH }, ...{ 'cache=adsDay': empty['cache=adsDay'], 'cache=monthAds': empty['cache=monthAds'] } }, firestore: {}, files: {} }, st, { only: ['adhist'], dryRun: true }).d);
  assert.equal(dry.parts[0]!.added, 5);
  assert.deepEqual(await st.docs.list(), [], 'a dry run writes nothing');
  // a plain copy-once (no --only) leaves adhist out
  const plain = await copyOnce(copyDeps({ routes: {}, firestore: {}, files: {} }, copyStores(), { ask: null, firestore: null }).d);
  assert.ok(!plain.parts.some(x => x.part === 'adhist'));
});

/* ------------------------------------------------------------------ watching old Sellora, the mirror off */

test('fill old: old Sellora\'s lastError and cache times, read only; Amazon limits flagged', async () => {
  const asked: string[] = [];
  const fetch = async (url: string, init: RequestInit = {}) => {
    assert.equal(init.method ?? 'GET', 'GET');
    const q = new URL(url).searchParams;
    asked.push([...q].filter(([k]) => k !== 'key').map(([k, v]) => k + '=' + v).join('&'));
    if (q.get('cacheState')) return new Response(JSON.stringify({ ok: true, state: { day: '2026-12-19', phase: 'sess', lastError: 'sess SP: 429 QuotaExceeded', lastErrorAt: '2026-12-19 06:10' } }));
    if (q.get('cache') === 'recent') return new Response(JSON.stringify({ ok: true, data: { at: '2026-12-19T06:00:00Z', err: '' } }));
    if (q.get('cache') === 'v2_adsAsin') return new Response(JSON.stringify({ ok: true, data: { at: '2026-12-19 07:00', missing: [{ brand: 'SP' }] } }));
    return new Response(JSON.stringify({ ok: false, error: 'nothing cached for ' + q.get('cache') + ' yet' }));
  };
  const out: string[] = [];
  assert.equal(await watchOld({ url: GAS_URL, apiKey: KEY, fetch: fetch as never }, l => out.push(l)), 0);
  assert.equal(out[0], 'nightly   day 2026-12-19 · phase sess · lastError [2026-12-19 06:10] sess SP: 429 QuotaExceeded   <<< AMAZON LIMIT');
  assert.ok(out.includes('v2        v2_adsAsin       written 2026-12-19 07:00 · 1 window(s) Amazon did not deliver'));
  assert.ok(out.includes('live      recent           written 2026-12-19T06:00:00Z'));
  assert.equal(asked[0], 'cacheState=1');
  assert.ok(!out.join('\n').includes(KEY));
  const down = await watchOld({ url: GAS_URL, apiKey: KEY, fetch: (async () => { throw new Error('down ' + KEY); }) as never }, () => undefined);
  assert.equal(down, 1);
});

test('sellora mirror refuses while FILL_FROM_AMAZON=1 (it would put old copies over Sellora\'s own)', () => {
  const cli = fileURLToPath(new URL('../src/cli/mirror.ts', import.meta.url));
  const r = spawnSync(process.execPath, [cli], { env: { PATH: process.env.PATH, DATA_PROVIDER: 'memory', FILL_FROM_AMAZON: '1', APPS_SCRIPT_URL: GAS_URL, API_KEY: KEY }, encoding: 'utf8' });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /The cache mirror is off: FILL_FROM_AMAZON=1/);
});
