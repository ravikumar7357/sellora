/* Batch 11b-1: the live job's shell (liveSnapshotJob, SalesLive.gs) — its parts in Apps Script's order, each in its own try,
 * the lease job:live (7 minutes), the hold LIVE_PAGE_READS_SELLORA, its `writes`, live or side; the side view Vansh's sales
 * functions run through; the live_snapshot store's Supabase side. The real parts come in 11b-2 … 11b-4: here stand-in
 * parts stand for them. Stand-ins only (test/sales-11-standin.ts): no real Amazon, Shopify, database or mail. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Scheduler } from '../src/core/jobs/scheduler.ts';
import { SupabaseLiveSnapshotStore } from '../src/core/db/live-snapshot.ts';
import { moduleJobs } from '../src/modules/index.ts';
import { adsByHand } from '../src/modules/ads/timers/by-hand.ts';
import { ADS_TIMERS, adsJobs } from '../src/modules/ads/timers/jobs.ts';
import { LIVE_ORDER, LIVE_TIMER, LIVE_WRITES, liveTick, liveWaiting } from '../src/modules/sales/timers/job.ts';
import { liveSalesDeps } from '../src/modules/sales/timers/deps.ts';
import { LIVE_COPY_KEYS } from '../src/modules/sales/timers/ads.ts';
import { cacheRead_ as salesRead_, cacheWrite_ as salesWrite_, stored_ } from '../src/modules/sales/plumbing.ts';
import { liveHist_ } from '../src/modules/sales/live.ts';
import { supabaseStandIn } from './supabase-standin.ts';
import { same } from './ads-standin.ts';
import { MIN, runsOf, T0, type J } from './ads-13-standin.ts';
import { Amazon11, NO_PARTS, standIns, timers11, withParts } from './sales-11-standin.ts';

/** Every part is in Sellora from 11b-4. With a part taken out (null: NO_PARTS takes them all), the job waits for it. */
const ALL_GS = ['liveAdsTick_', 'liveAdsBackTick_', 'liveYoy_', 'liveRange_', 'liveRecentTick_', 'liveHist_', 'liveMonthsTick_',
  'liveAmzTick_', 'liveMonthsPublish_ (the months copy)'];
const WAIT_PARTS = 'parts ' + ALL_GS.join(', ') + ' are not in Sellora yet: turning off Apps Script\'s liveSnapshotJob would stop them';
const WAIT_HOLD = 'live.html, channels.html and Sellora-Backend\'s backfill still read Apps Script\'s published live sheet, which only its '
  + 'liveSnapshotJob writes (LIVE_PAGE_READS_SELLORA = false; decision 8a: set to true in the commit that moves the page to Sellora, after the freeze)';
const NOT_ANY = 'not in Sellora yet: ' + ALL_GS.join(', ');
// T0 = 2026-12-08 00:00 UTC = 7 Dec 16:00 Pacific
const DAYS = { day: '2026-12-07', ly: '2025-12-08', lw: '2026-11-30', from: '2026-11-15', to: '2026-12-01' };

function setup(o: { env?: Record<string, string> } = {}) {
  const amazon = new Amazon11();
  const t = timers11(amazon, o.env ? { env: o.env } : {});
  const run = async (args: string[]) => {
    const out: string[] = [];
    const code = await adsByHand(t.services, args, { out: l => out.push(l) }, { now: t.clock.now, log: t.log });
    return { code, out };
  };
  const outside = () => amazon.calls.filter(c => c.api !== 'apps').length + amazon.shop.calls.length;
  return { amazon, t, run, outside };
}

test('the timer: every 15 minutes, lease job:live 7 minutes, its writes; one of the timers (by hand: live); left out with the names when settings miss', () => {
  same([LIVE_TIMER.name, LIVE_TIMER.schedule, LIVE_TIMER.leaseMs, LIVE_TIMER.writes], ['live', { everyMinutes: 15 }, 7 * MIN,
    ['adsDay', 'recent', 'monthAsin', 'monthWip', 'amzPage', 'amzWip']]);
  same(LIVE_WRITES, LIVE_TIMER.writes);
  same(ADS_TIMERS.map(x => x.name), ['nightly', 'v2', 'match', 'matchbiz', 'nightlysales', 'ent', 'dec', 'windows', 'periods', 'budgets', 'changes', 'adids', 'adproducts', 'today', 'weeksave', 'figures', 'admonths', 'live', 'lm', 'apm', 'kws', 'style']);
  same(LIVE_ORDER, ['ads', 'adsBack', 'yoy', 'range', 'recent', 'hist', 'months', 'amz', 'monthsCopy']);
  const { t } = setup({ env: { CPC_ADS_REFRESH_TOKEN: '' } });
  same(adsJobs(t.services).find(j => 'skipped' in j && j.skipped === 'live'), { skipped: 'live', missing: ['CPC_ADS_REFRESH_TOKEN'] });
  same(moduleJobs(t.services).left.filter(l => l.job === 'live'), [{ job: 'live', missing: ['CPC_ADS_REFRESH_TOKEN'] }]);
});

test('the hold: WAITING whatever MIRROR_SKIP says — on LIVE_PAGE_READS_SELLORA (every part is in from 11b-4), and on any part taken out; never planned until both are lifted', async () => {
  same(liveWaiting(), [WAIT_HOLD]);
  const plan = async (skip: string[]) => {
    const { t } = setup({ env: { MIRROR_SKIP: skip.join(',') } });
    const logs: { o: J; m: string }[] = [];
    const sch = new Scheduler({ runner: t.services.runner, tz: 'Asia/Kolkata', timersOn: true, mirrorSkip: skip,
      logger: { info: (o, m) => { logs.push({ o, m }); } }, now: () => new Date(T0), setTimer: () => 1, clearTimer: () => undefined });
    sch.start(moduleJobs(t.services).jobs);
    return { planned: sch.planned, log: logs.find(l => l.o.job === 'live') };
  };
  let x = await plan([...LIVE_WRITES]);
  assert.equal(x.planned.has('live'), false, 'every name in MIRROR_SKIP is not enough');
  same(x.log, { o: { job: 'live', notInMirrorSkip: [], waiting: [WAIT_HOLD] }, m: 'job is WAITING (not live): its timer does not run here; a run by hand writes side_ copies' });
  await withParts(NO_PARTS, async () => {
    same(liveWaiting(), [WAIT_PARTS]);
    x = await plan([...LIVE_WRITES]);
    assert.equal(x.planned.has('live'), false, 'a part missing: never live, even with the hold lifted');
  }, true);
  await withParts(standIns([]), async () => {
    same(liveWaiting(), []);
    x = await plan(['adsDay', 'recent']);
    same(x.log!.o.notInMirrorSkip, ['monthAsin', 'monthWip', 'amzPage', 'amzWip']);
    assert.equal(x.planned.has('live'), false);
    x = await plan([...LIVE_WRITES]);
    same(x.log, { o: { job: 'live' }, m: 'job is LIVE: every cache it writes is in MIRROR_SKIP' });
    assert.equal(x.planned.get('live')!.toISOString(), '2026-12-08T00:15:00.000Z', 'every 15 minutes: 05:45 India time');
  }, true);
});

test('by hand: the quiet-gap gate refuses without --force (here Apps Script has no recent: it cannot tell when its run was); with no part, --force writes nothing, asks nothing, says what is missing', async () => {
  const { t, run, outside } = setup();
  for (const k of LIVE_COPY_KEYS) await t.services.props!.setProperty('side_' + k, '{}');   // 11b-2: a side run starts from them
  let r = await run(['live']);
  same([r.code, r.out], [2, [
    'live: SIDE RUN — writes side_ copies only (side_live, side_liveSnapshot), never a real name. Not live: not in MIRROR_SKIP: ' + LIVE_WRITES.join(', ') + '; ' + WAIT_HOLD + '.',
    'Refused: Apps Script has no cache recent (nothing cached for "recent" yet): cannot tell when its live run was — a side run now would share '
      + 'Amazon\'s limits with it. Try again once it is done, or add --force.',
  ]]);
  r = await withParts(NO_PARTS, () => run(['live', '--force']));
  same([r.code, r.out.slice(1)], [0, [
    '  --force: NOT checked that Apps Script\'s pass is done, nor that no other side run is going',
    'tick 1: ok · snapshot never made · months done for — · ' + NOT_ANY,
  ]]);
  same(runsOf(t.jobLog).map(x => [x.job, x.status, x.rows]), [['side_live', 'ok', 0]]);
  same((await t.services.cacheDocs!.list()).map(x => x.name), []);
  assert.equal(await t.services.liveSnapshot!.read('snapshot'), null);
  assert.equal(outside(), 0, 'no Amazon or Shopify call');
  r = await withParts(NO_PARTS, () => run(['live', '--reset', '--force']));
  assert.equal(r.out.at(-2), 'Reset — the next tick starts a fresh pass.');   // 11b-5: a fresh months pass (test/sales-11b-side.test.ts)
});

test('the parts in Apps Script\'s order, each in its own try: SP then CPC (ads, archive, yoy, range), CPC Shopify, recent, hist; then months, MSI, the months copy', async () => {
  const { t, outside } = setup();
  const calls: string[] = [];
  const parts = standIns(calls, {
    ads: (_x, b) => { if (b === 'SP') throw new Error('Ads away'); },
    yoy: (x, b) => (b === 'CPC' ? (() => { throw new Error('getOrderMetrics 503 ' + 'x'.repeat(300)); })() : { ok: true, brand: b, day: x.day }),
    range: (x, b) => ({ ok: true, brand: b, from: x.from, to: x.to }),
    recent: () => { throw new Error('Sales API 429'); },
    hist: () => ({ ok: true, through: '2026-12-06' }),
    months: () => { throw new Error('the orders are not readable'); },
  });
  const res = await withParts(parts, () => liveTick(t.deps(true)));
  same(calls, ['ads SP', 'adsBack SP', 'yoy SP', 'range SP', 'ads CPC', 'adsBack CPC', 'yoy CPC', 'range CPC', 'recent', 'hist', 'months', 'amz', 'monthsCopy']);
  const snap = await t.services.cacheDocs!.read('main', 'side_liveSnapshot');
  same(snap, { asOf: '2026-12-08T00:00:00.000Z', ...DAYS, brands: {
    SP: { yoy: { ok: true, brand: 'SP', day: DAYS.day }, range: { ok: true, brand: 'SP', from: DAYS.from, to: DAYS.to } },
    CPC: { yoyErr: ('getOrderMetrics 503 ' + 'x'.repeat(300)).slice(0, 200), range: { ok: true, brand: 'CPC', from: DAYS.from, to: DAYS.to } } },
  recentErr: 'Sales API 429', hist: { ok: true, through: '2026-12-06' }, monthsGid: '' });
  same(res, { rows: 1, details: { day: DAYS.day, wrote: ['liveSnapshot'], snapshot: '2026-12-08T00:00:00.000Z',
    errors: ['live ads SP: Ads away', 'live months: the orders are not readable'] } });
  assert.ok(t.logs.some(l => l.msg === 'live months: the orders are not readable'), 'logged (Apps Script: console.error), no mail');
  assert.equal(await t.services.liveSnapshot!.read('snapshot'), null, 'a side run never writes the table');
  assert.equal(await t.services.cacheDocs!.read('main', 'liveSnapshot'), null);
  assert.equal(outside(), 0);
});

test('the snapshot is written only once every part in it is here; one that throws outside the parts is logged as "live snapshot" and the rest still run', async () => {
  const { t } = setup();
  const calls: string[] = [];
  const res = await withParts({ ...standIns(calls), hist: null as never }, () => liveTick(t.deps(true)));
  same(res.details, { day: DAYS.day, wrote: [], note: 'not in Sellora yet: liveHist_' });
  assert.equal(await t.services.cacheDocs!.read('main', 'side_liveSnapshot'), null, 'no half-made snapshot');
  same(calls.slice(-3), ['months', 'amz', 'monthsCopy']);
  // the table cannot be written (no database): logged as Apps Script did, and months / MSI / the copy still run
  const { t: t2 } = setup();
  const d = { ...t2.deps(false), liveSnapshot: null };
  const calls2: string[] = [];
  const r2 = await withParts(standIns(calls2), () => liveTick(d));
  same((r2.details as J).errors, ['live snapshot: The live page table (sellora.live_snapshot) is not set up on this backend (not set: SUPABASE_URL, SUPABASE_SERVICE_KEY).']);
  same(calls2.slice(-3), ['months', 'amz', 'monthsCopy']);
});

test('LIVE (the hold lifted, every name in MIRROR_SKIP): the snapshot goes into sellora.live_snapshot (signalled), never a side copy; job:live held → skipped', async () => {
  const { t, run } = setup({ env: { MIRROR_SKIP: LIVE_WRITES.join(',') } });
  const r = await withParts(standIns([], { hist: () => ({ ok: true }) }), () => run(['live']), true);
  same([r.code, r.out], [0, [
    'live: LIVE — every cache it writes is in MIRROR_SKIP; this writes the REAL caches.',
    'tick 1: ok · snapshot of 2026-12-07, made 2026-12-08T00:00:00.000Z · months done for — · wrote live_snapshot.snapshot',
  ]]);
  const row = await t.services.liveSnapshot!.read('snapshot');
  same(row, { data: { asOf: '2026-12-08T00:00:00.000Z', ...DAYS, brands: { SP: {}, CPC: {} }, hist: { ok: true }, monthsGid: '' }, asOf: '2026-12-08T00:00:00.000Z' });
  assert.equal(await t.services.cacheDocs!.read('main', 'side_liveSnapshot'), null);
  assert.ok((await t.services.live.since(new Date(0), 50)).some(c => c.topic === 'table:live_snapshot'));
  same(runsOf(t.jobLog).map(x => [x.job, x.status]), [['live', 'ok']]);

  const held = await t.leases.tryLock('job:live', 60 * MIN);            // a run that is still going (or one that crashed)
  const again = await withParts(standIns([]), () => t.services.runner.runJob('live', () => liveTick(t.deps(false)), { leaseMs: LIVE_TIMER.leaseMs }), true);
  same([again.status, again.details], ['skipped', { why: 'its lease is held (running elsewhere)' }]);
  await t.leases.release(held!);
  const status = await withParts(standIns([]), () => run(['status']), true);
  const at = status.out.indexOf('live: LIVE');
  same(status.out.slice(at, at + 3), ['live: LIVE', '  real live_snapshot: snapshot of 2026-12-07, made 2026-12-08T00:00:00.000Z · months done for —',
    '  side side_liveSnapshot: snapshot never made · months done for —']);
});

test('the side view: Vansh\'s functions read the side copy, else the real (mirrored) one; they write side copies and side_ stored values; live = the real names', async () => {
  const { t } = setup();
  const docs = t.services.cacheDocs!, props = t.services.props!;
  await docs.write('main', 'recent', { at: 'apps', d: { SP: { '2026-12-06': [10, 1, 1] } } });
  await docs.write('main', 'daily', { at: '2026-12-08 05:30', d: { SP: { '2026-12-05': [5, 1, 1] } } });
  await props.setProperty('LIVE_ADS_SP', '{"t":{}}');
  const side = liveSalesDeps(t.deps(true)), live = liveSalesDeps(t.deps(false));
  same(await salesRead_(side, 'recent'), { at: 'apps', d: { SP: { '2026-12-06': [10, 1, 1] } } });
  await salesWrite_(side, 'recent', { at: 'side', d: { SP: { '2026-12-06': [12, 2, 2] } } });
  same(await docs.read('main', 'recent'), { at: 'apps', d: { SP: { '2026-12-06': [10, 1, 1] } } });                  // the real copy is not touched
  same(await docs.read('main', 'side_recent'), { at: 'side', d: { SP: { '2026-12-06': [12, 2, 2] } } });
  same(await salesRead_(side, 'recent'), { at: 'side', d: { SP: { '2026-12-06': [12, 2, 2] } } });
  same(await salesRead_(live, 'recent'), { at: 'apps', d: { SP: { '2026-12-06': [10, 1, 1] } } });
  assert.equal(await stored_(side, 'LIVE_ADS_SP'), '', 'side_LIVE_ADS_SP: not copied yet');
  assert.equal(await stored_(live, 'LIVE_ADS_SP'), '{"t":{}}');
  await side.props!.setProperty('LIVE_ADS_SP', '{"t":{"sp":{}}}');
  same([await props.getProperty('side_LIVE_ADS_SP'), await props.getProperty('LIVE_ADS_SP')], ['{"t":{"sp":{}}}', '{"t":{}}']);
  // Vansh's liveHist_, unchanged, through the side view: the nightly's daily (real) with the side recent laid over it
  const h = await liveHist_(side, '2026-12-07');
  same([h.d.SP, h.recentAt], [{ '2026-12-05': [5, 1, 1], '2026-12-06': [12, 2, 2] }, 'side']);
  same((await liveHist_(live, '2026-12-07')).d.SP, { '2026-12-05': [5, 1, 1], '2026-12-06': [10, 1, 1] });
});

test('live_snapshot on Supabase: the JSON goes in as one jsonb string (text kept exactly); a row put in by hand as an object still reads', async () => {
  const sb = supabaseStandIn();
  const st = new SupabaseLiveSnapshotStore(sb.db);
  await st.write('snapshot', { z: 1, a: 2 }, new Date('2026-12-10T10:00:00Z'));
  same(sb.tables.live_snapshot, [{ id: 'snapshot', data: '{"z":1,"a":2}', as_of: '2026-12-10T10:00:00.000Z' }]);
  sb.tables.live_snapshot!.push({ id: 'months', data: { ok: true, d: null }, as_of: null });
  same(await st.read('months'), { data: { ok: true, d: null }, asOf: null });
  same(await st.read('snapshot'), { data: { z: 1, a: 2 }, asOf: '2026-12-10T10:00:00.000Z' });
});
