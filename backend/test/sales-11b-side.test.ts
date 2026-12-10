/* BATCH 11b-5: the live job's side runs by hand — only in Apps Script's quiet gap (its run wrote cache recent 4 to 8 minutes
 * ago), one side run per Apps Script run; --until-done waits for each gap until today's months pass is done; --reset starts
 * a fresh months pass; and parity --side batch-11. 12-0: the gap also needs Apps Script's amzWip and monthWip (written after
 * recent) unchanged for 2 minutes — read, wait 2 minutes, read again, still 4 to 8 minutes after recent. Stand-ins only (the
 * old Apps Script answers ?cache=recent / amzWip / monthWip). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import { MemoryOrdersStore, type OrdersTable } from '../src/core/db/orders.ts';
import { SIDE_RUN_LEASE } from '../src/core/jobs/side-run.ts';
import { buildServer } from '../src/server.ts';
import { adsByHand, type HandOpts } from '../src/modules/ads/timers/by-hand.ts';
import { LIVE_COPY_KEYS } from '../src/modules/sales/timers/ads.ts';
import { LIVE_TIMER, LIVE_WRITES, liveAppsGap } from '../src/modules/sales/timers/job.ts';
import { liveMonthsTick_ } from '../src/modules/sales/timers/months.ts';
import { liveCtx } from '../src/modules/sales/timers/deps.ts';
import { stopWait_ } from '../src/modules/ads/timers/deps.ts';
import { cacheDay, SIDE_BATCHES, SIDE_IGNORE, SIDE_IGNORE_OF, sideCompare, sideDay } from '../../tools/parity.ts';
import { same } from './ads-standin.ts';
import { Clock, MIN, runsOf, T0, type J } from './ads-13-standin.ts';
import { Amazon11, orderRows, standIns, timers11, withParts, type LineIn } from './sales-11-standin.ts';

// T0 = 2026-12-08 00:00 UTC = 7 Dec 16:00 Pacific
const DAY = '2026-12-07';
const iso = (ms: number) => new Date(ms).toISOString();
const HOLD = 'live.html, channels.html and Sellora-Backend\'s backfill still read Apps Script\'s published live sheet, which only its '
  + 'liveSnapshotJob writes (LIVE_PAGE_READS_SELLORA = false; decision 8a: set to true in the commit that moves the page to Sellora, after the freeze)';
const SIDE_LINE = 'live: SIDE RUN — writes side_ copies only (side_live, side_liveSnapshot), never a real name. Not live: not in MIRROR_SKIP: '
  + LIVE_WRITES.join(', ') + '; ' + HOLD + '.';
const IN_GAP = (at: string, mins: string) => 'In Apps Script\'s quiet gap: Apps Script\'s live run wrote recent at ' + at + ' (' + mins
  + ' minutes ago), and amzWip and monthWip have not changed for 2 minutes; its next run is at least 7 minutes away';
const STILL = (at: string, mins: string, which: string) => 'Not in Apps Script\'s quiet gap: Apps Script\'s live run wrote recent at ' + at
  + ' (' + mins + ' minutes ago), but its run is still writing: ' + which + ' changed within 2 minutes (it writes amzWip and monthWip after recent)';
const STOPPED = 'Stopped. Run the same command again to carry on from where it got to.';
/** What a gap check asks Apps Script (read-only): recent; then amzWip, monthWip, 2 minutes, amzWip, monthWip, recent. */
const WATCH = ['?key=…&cache=recent', '?key=…&cache=amzWip', '?key=…&cache=monthWip', '?key=…&cache=amzWip', '?key=…&cache=monthWip', '?key=…&cache=recent'];
const NOT_GAP = (at: string, mins: string) => 'Not in Apps Script\'s quiet gap: Apps Script\'s live run wrote recent at ' + at + ' (' + mins
  + ' minutes ago); a side run goes only 4 to 8 minutes after it';
const REFUSED = ' — a side run now would share Amazon\'s limits with it. Try again once it is done, or add --force.';

const SP_LINES: LineIn[] = [{ day: '2025-03-01', id: 'O-1', sku: 'SKU-SP-1' }, { day: '2025-03-02', id: 'O-2', sku: 'SKU-SP-1' },
  { day: '2026-11-20', id: 'O-3', sku: 'SKU-SP-2', revenue: 12.5 }];
const CPC_LINES: LineIn[] = [{ day: '2025-04-01', id: 'C-1', sku: 'SKU-CPC-1', units: 2, revenue: 20 }];
/** The pass these lines make (monthAsin.d). */
const PASS = {
  SP: { skus: [['SKU-SP-1', ''], ['SKU-SP-2', '']], m: { '2025-03': [[0, 20, 2, 2]], '2026-11': [[1, 12.5, 1, 1]] }, o: { '2025-03': 2, '2026-11': 1 }, ao: {} },
  CPC: { skus: [['SKU-CPC-1', '']], m: { '2025-04': [[0, 20, 2, 1]] }, o: { '2025-04': 1 }, ao: {} },
};

/** `slow`: every read of the orders takes a minute (so a run reads one slice); `env`: e.g. MIRROR_SKIP. */
function setup(o: { slow?: boolean; env?: Record<string, string> } = {}) {
  const amazon = new Amazon11();
  const store = new MemoryOrdersStore([...orderRows('SP', SP_LINES), ...orderRows('CPC', CPC_LINES)]);
  const clock = new Clock();
  const slow: OrdersTable = {
    monthCounts: b => store.monthCounts(b), replaceMonth: (b, ym, l) => store.replaceMonth(b, ym, l),
    monthRows: async (b, ym, from, n) => { clock.t += MIN; return store.monthRows(b, ym, from, n); },
  };
  const t = timers11(amazon, { clock, ...(o.env ? { env: o.env } : {}), ...(o.slow ? { overrides: { orders: slow } } : { orders: store }) });
  const run = async (args: string[], signal?: AbortSignal, more: HandOpts = {}) => {
    const out: string[] = [];
    const code = await adsByHand(t.services, args, { out: l => out.push(l), ...(signal ? { signal } : {}) }, { now: t.clock.now, log: t.log, ...more });
    return { code, out };
  };
  const copied = async () => { for (const k of LIVE_COPY_KEYS) await t.services.props!.setProperty('side_' + k, '{}'); };
  const appsAsked = () => amazon.calls.filter(c => c.api === 'apps').map(c => c.path);
  const outside = () => amazon.calls.filter(c => c.api !== 'apps').length + amazon.shop.calls.length;
  return { amazon, t, run, copied, appsAsked, outside, docs: t.services.cacheDocs! };
}

/** Apps Script's live run every 15 minutes: its cache recent is written at `first`, first + 15 min, … (until `stop`). */
function appsRuns(amazon: Amazon11, now: () => number, first: number, stop = Infinity) {
  Object.defineProperty(amazon.appsCaches, 'recent', {
    enumerable: true, configurable: true,
    get: () => {
      const n = Math.min(now(), stop);
      if (n < first) return undefined;
      return { at: iso(first + Math.floor((n - first) / (15 * MIN)) * 15 * MIN), to: DAY, d: {}, err: '' };
    },
  });
}

/** 12-0: Apps Script's amzWip / monthWip, written after recent: they change (every 30 seconds) until `busy(recent)` after
 *  the run that wrote recent, then stay still. Not given = never written (?cache= answers "nothing cached"). */
function appsWips(amazon: Amazon11, now: () => number, busy: Partial<Record<'amzWip' | 'monthWip', (recentMs: number) => number>>) {
  for (const n of ['amzWip', 'monthWip'] as const) {
    const b = busy[n];
    if (!b) { delete amazon.appsCaches[n]; continue; }
    Object.defineProperty(amazon.appsCaches, n, {
      enumerable: true, configurable: true,
      get: () => {
        const r = Date.parse(String(((amazon.appsCaches.recent ?? {}) as J).at || '')) || 0;
        return { part: Math.floor(Math.min(now(), r + b(r)) / 30_000) };
      },
    });
  }
}

/** Every part a stand-in but the months report (the real liveMonthsTick_). */
const MONTHS_ONLY = () => ({ ...standIns([]), months: liveMonthsTick_ });

test('the quiet gap: a side run goes only 4 to 8 minutes after Apps Script\'s run wrote recent (asked read-only, ?cache=recent); else refused, with why', async () => {
  const { amazon, t, run, copied, appsAsked, outside } = setup();
  await copied();
  appsRuns(amazon, t.clock.now, T0 - 3 * MIN);                           // 23:57, then 00:12 …
  let r = await withParts(standIns([]), () => run(['live']));
  same([r.code, r.out], [2, [SIDE_LINE, 'Refused: ' + NOT_GAP('2026-12-07T23:57:00.000Z', '3.0') + REFUSED]]);
  same(runsOf(t.jobLog), []);

  await t.clock.sleep(2 * MIN);                                           // 5 minutes after: the gap, once amzWip and monthWip
  r = await withParts(standIns([]), () => run(['live']));                 // are still for 2 minutes (here: never written)
  same([r.code, r.out], [0, [SIDE_LINE, '  ' + IN_GAP('2026-12-07T23:57:00.000Z', '7.0'),
    'tick 1: ok · snapshot of 2026-12-07, made 2026-12-08T00:04:00.000Z · months done for — · wrote side_liveSnapshot']]);

  await t.clock.sleep(4 * MIN);                                           // 11 minutes after: too late, the next run is near
  r = await withParts(standIns([]), () => run(['live']));
  same([r.code, r.out.at(-1)], [2, 'Refused: ' + NOT_GAP('2026-12-07T23:57:00.000Z', '11.0') + REFUSED]);
  same(runsOf(t.jobLog).map(x => [x.job, x.status]), [['side_live', 'ok']]);
  same(appsAsked(), ['?key=…&cache=recent', ...WATCH, '?key=…&cache=recent']);   // read-only, ?cache= only
  assert.equal(outside(), 0);
});

test('liveAppsGap: 4 and 8 minutes count (after the 2-minute watch too); Apps Script down, no recent, recent with no time; --force skips it; one side run at a time', async () => {
  const { amazon, t, run, copied } = setup();
  const ask = { url: t.config.APPS_SCRIPT_URL!, apiKey: 'k', fetch: t.services.fetch };
  const d = t.deps(true);
  /** recent written `agoMs` before now → [the gap?, its mark, minutes the check waited]. */
  const gap = async (agoMs: number) => {
    const at = iso(t.clock.now() - agoMs), from = t.clock.now();
    amazon.appsCaches.recent = { at };
    const g = await liveAppsGap(ask, d);
    return [g.done, g.mark === at, (t.clock.now() - from) / MIN];
  };
  same(await gap(4 * MIN), [true, true, 2]);                              // 4 minutes, watched 2 → 6: the gap
  same(await gap(6 * MIN), [true, true, 2]);                              // 6 → 8: still the gap
  same(await gap(6 * MIN + 1000), [false, true, 2]);                      // 6 min 1 s → 8 min 1 s: it closed while watched
  same(await gap(4 * MIN - 1000), [false, true, 0]);                      // not yet: nothing watched, no wait
  same(await gap(8 * MIN + 1000), [false, true, 0]);
  same(await gap(-MIN), [false, true, 0]);                                // Apps Script's clock ahead: not a gap
  amazon.appsCaches.recent = { d: {} };
  same(await liveAppsGap(ask, d), { done: false, why: 'Apps Script\'s cache recent has no time (none): cannot tell when its live run was', mark: '' });
  delete amazon.appsCaches.recent;
  same(await liveAppsGap(ask, d), { done: false, why: 'Apps Script has no cache recent (nothing cached for "recent" yet): cannot tell when its live run was', mark: '' });

  await copied();
  amazon.appsCaches.recent = { at: iso(t.clock.now() - 5 * MIN) };
  amazon.appsDown = true;
  let r = await withParts(standIns([]), () => run(['live']));
  same([r.code, r.out.at(-1)], [2, 'Refused: could not ask Apps Script: Apps Script\'s answer (503) was not JSON' + REFUSED]);
  amazon.appsDown = false;
  const other = await t.leases.tryLock(SIDE_RUN_LEASE, 15 * MIN);       // another side run (of any job) is going
  r = await withParts(standIns([]), () => run(['live']));
  assert.match(r.out.at(-1)!, /^Refused: Another side run is going \(one at a time, of any job\)/);
  await t.leases.release(other!);
  amazon.appsCaches.recent = { at: iso(t.clock.now() - MIN) };            // not the gap, but --force
  r = await withParts(standIns([]), () => run(['live', '--force']));
  same([r.code, r.out.slice(1)], [0, ['  --force: NOT checked that Apps Script\'s pass is done, nor that no other side run is going',
    'tick 1: ok · snapshot of 2026-12-07, made 2026-12-08T00:08:00.000Z · months done for — · wrote side_liveSnapshot']]);   // 4 watches of 2 minutes before (8 minutes)
});

test('--until-done --reset: waits for the first gap, then a run in each gap after a NEW Apps Script run (never two in one), until today\'s months pass is done; the slot is held and given back', async () => {
  const { amazon, t, run, copied, appsAsked, outside, docs } = setup({ slow: true });
  await copied();
  appsRuns(amazon, t.clock.now, T0 - 10 * MIN);                          // recent at 23:50, 00:05, 00:20, 00:35 …
  const r = await withParts(MONTHS_ONLY(), () => run(['live', '--until-done', '--reset']));
  same([r.code, r.out], [0, [
    SIDE_LINE,
    'Waiting for Apps Script\'s quiet gap (a check a minute, at most 30 minutes): ' + NOT_GAP('2026-12-07T23:50:00.000Z', '10.0'),
    // 00:09 is 4 minutes after 00:05's run: watched until 00:11 (the gate takes that gap as it is: no second watch)
    '  ' + IN_GAP('2026-12-08T00:05:00.000Z', '6.0'),
    'Reset — the next tick starts a fresh pass.',
    // a slice a run: the orders are read a minute a time here
    'tick 1: ok · snapshot of 2026-12-07, made 2026-12-08T00:11:00.000Z · months pass of 2026-12-07 at SP row 5 · wrote side_liveSnapshot, side_monthWip',
    '  ' + IN_GAP('2026-12-08T00:20:00.000Z', '6.0'),
    'tick 2: ok · snapshot of 2026-12-07, made 2026-12-08T00:26:00.000Z · months pass of 2026-12-07 at CPC row 3 · wrote side_liveSnapshot, side_monthWip',
    '  ' + IN_GAP('2026-12-08T00:35:00.000Z', '6.0'),
    'tick 3: ok · snapshot of 2026-12-07, made 2026-12-08T00:41:00.000Z · months done for 2026-12-07 · wrote side_liveSnapshot, side_monthAsin, side_monthWip',
    'The pass is done.',
  ]]);
  same(((await docs.read('main', 'side_monthAsin')) as J).d, PASS);
  same(runsOf(t.jobLog).map(x => [x.job, x.status]), [['side_live', 'ok'], ['side_live', 'ok'], ['side_live', 'ok']]);
  for (const n of ['monthAsin', 'monthWip']) assert.equal(await docs.read('main', n), null, n + ': never a real name');
  assert.ok(await t.leases.tryLock(SIDE_RUN_LEASE, MIN), 'the side-run slot is given back');
  assert.ok(appsAsked().every(p => WATCH.includes(p)));
  assert.equal(outside(), 0);
});

test('--until-done: no new gap within 30 minutes (Apps Script\'s run stopped) → it stops and says so; Ctrl-C while waiting stops politely; --force: no gap, the usual 10 minutes', async () => {
  let s = setup({ slow: true });
  await s.copied();
  appsRuns(s.amazon, s.t.clock.now, T0 - 5 * MIN, T0 + 5 * MIN);       // 23:55, then nothing more
  let r = await withParts(MONTHS_ONLY(), () => s.run(['live', '--until-done']));
  same([r.code, r.out.slice(1)], [0, [
    '  ' + IN_GAP('2026-12-07T23:55:00.000Z', '7.0'),
    'tick 1: ok · snapshot of 2026-12-07, made 2026-12-08T00:02:00.000Z · months pass of 2026-12-07 at SP row 5 · wrote side_liveSnapshot, side_monthWip',
    'No new quiet gap of Apps Script\'s within 30 minutes (' + NOT_GAP('2026-12-07T23:55:00.000Z', '39.0') + '). Run the same command again to carry on.',
  ]]);
  assert.ok(await s.t.leases.tryLock(SIDE_RUN_LEASE, MIN), 'the slot is given back');

  s = setup({ slow: true });
  await s.copied();
  appsRuns(s.amazon, s.t.clock.now, T0 - 13 * MIN);                      // 23:47, 00:02: not a gap at 00:00
  const stop = new AbortController();
  const waiting = withParts(MONTHS_ONLY(), () => s.run(['live', '--until-done'], stop.signal));
  stop.abort();                                                           // Ctrl-C during the first check (12-0: heard right after it)
  r = await waiting;
  same([r.code, r.out.slice(1)], [2, [STOPPED]]);
  same(runsOf(s.t.jobLog), []);

  s = setup({ slow: true });
  await s.copied();
  r = await withParts(MONTHS_ONLY(), () => s.run(['live', '--until-done', '--force']));
  same(r.out.filter(l => l.startsWith('tick')).map(l => l.replace(/ · wrote .*/, '')), [
    'tick 1: ok · snapshot of 2026-12-07, made 2026-12-08T00:00:00.000Z · months pass of 2026-12-07 at SP row 5',
    'tick 2: ok · snapshot of 2026-12-07, made 2026-12-08T00:12:00.000Z · months pass of 2026-12-07 at CPC row 3',
    'tick 3: ok · snapshot of 2026-12-07, made 2026-12-08T00:23:00.000Z · months done for 2026-12-07']);
  same(s.appsAsked(), []);
});

test('--reset: a side run sees Apps Script\'s finished pass of today (mirrored) and reads nothing; --reset starts a fresh pass in the side copy; LIVE it is the real monthWip', async () => {
  const { amazon, t, run, copied, docs } = setup();
  await copied();
  const theirs = { v: 2, at: '2026-12-07T21:00:00.000Z', day: DAY, from: '2025-01', d: { SP: { skus: [['SKU-AS-1', '']], m: { '2025-06': [[0, 99, 9, 9]] }, o: { '2025-06': 9 }, ao: {} } } };
  await docs.write('main', 'monthAsin', theirs);                         // the mirror's copy: Apps Script's pass of today
  await docs.write('main', 'monthWip', {});
  const x = liveCtx(t.deps(true));
  await liveMonthsTick_(x);
  same(x.wrote, []);                                                      // today's pass is done (theirs)
  same(LIVE_TIMER.summary(await LIVE_TIMER.readState!(t.deps(true))), 'snapshot never made · months done for ' + DAY);

  amazon.appsCaches.recent = { at: iso(T0 - 5 * MIN) };
  const r = await withParts(MONTHS_ONLY(), () => run(['live', '--reset']));
  same([r.code, r.out.slice(2)], [0, ['Reset — the next tick starts a fresh pass.',     // after the gap's 2-minute watch
    'tick 1: ok · snapshot of 2026-12-07, made 2026-12-08T00:02:00.000Z · months done for 2026-12-07 · wrote side_liveSnapshot, side_monthAsin, side_monthWip']]);
  const mine = (await docs.read('main', 'side_monthAsin')) as J;
  same([mine.day, mine.d], [DAY, PASS]);                                  // Sellora's own orders
  same([await docs.read('main', 'monthAsin'), await docs.read('main', 'monthWip')], [theirs, {}]);   // the real copies untouched

  // LIVE (the hold lifted, every name in MIRROR_SKIP): the real monthWip
  const live = setup({ env: { MIRROR_SKIP: LIVE_WRITES.join(',') } });
  await live.docs.write('main', 'monthAsin', theirs);
  const lr = await withParts(MONTHS_ONLY(), () => live.run(['live', '--reset']), true);
  same(lr.out, ['live: LIVE — every cache it writes is in MIRROR_SKIP; this writes the REAL caches.', 'Reset — the next tick starts a fresh pass.',
    'tick 1: ok · snapshot of 2026-12-07, made 2026-12-08T00:00:00.000Z · months done for 2026-12-07 · wrote live_snapshot.snapshot, monthAsin, monthWip']);
  same(((await live.docs.read('main', 'monthAsin')) as J).d, PASS);
  same(await live.docs.read('main', 'side_monthWip'), null);
});

test('12-0: the gap also watches amzWip and monthWip (Apps Script writes them after recent) for 2 minutes: still → open; still changing → refused, naming which; the gap closing, or a new recent, meanwhile → refused', async () => {
  const { amazon, t, appsAsked } = setup();
  const ask = { url: t.config.APPS_SCRIPT_URL!, apiKey: 'k', fetch: t.services.fetch };
  const d = t.deps(true);
  /** recent written `agoMs` before now; amzWip / monthWip busy for these many minutes after it. */
  const look = async (agoMs: number, busy: { amzWip?: number; monthWip?: number }) => {
    const r = t.clock.now() - agoMs;
    amazon.appsCaches.recent = { at: iso(r) };
    appsWips(amazon, t.clock.now, Object.fromEntries(Object.entries(busy).map(([k, m]) => [k, () => m * MIN])));
    const from = t.clock.now(), g = await liveAppsGap(ask, d);
    return { g, at: iso(r), waited: (t.clock.now() - from) / MIN };
  };
  let x = await look(4 * MIN, { amzWip: 3, monthWip: 3.5 });              // the run wrote both before now: unchanged
  same([x.g, x.waited], [{ done: true, why: IN_GAP(x.at, '6.0'), mark: x.at }, 2]);
  same(appsAsked(), WATCH);                                               // read, 2 minutes, read again — all read-only
  x = await look(4 * MIN, { amzWip: 5, monthWip: 3 });                    // amzWip still changing a minute from now
  same([x.g, x.waited], [{ done: false, why: STILL(x.at, '6.0', 'amzWip'), mark: x.at }, 2]);
  x = await look(4 * MIN, { monthWip: 7 });                                // monthWip only (amzWip not written: "nothing cached")
  same(x.g.why, STILL(x.at, '6.0', 'monthWip'));
  x = await look(5 * MIN, { amzWip: 7, monthWip: 7 });
  same([x.g.done, x.g.why], [false, STILL(x.at, '7.0', 'amzWip and monthWip')]);
  x = await look(4 * MIN, {});                                             // neither written yet: unchanged too
  same(x.g.done, true);
  x = await look(6 * MIN + 1000, {});                                      // still, but past 8 minutes once watched
  same([x.g, x.waited], [{ done: false, why: NOT_GAP(x.at, '8.0'), mark: x.at }, 2]);
  x = await look(3 * MIN, { amzWip: 1 });                                  // not yet in the gap: nothing watched
  same([x.g, x.waited], [{ done: false, why: NOT_GAP(x.at, '3.0'), mark: x.at }, 0]);

  // a new recent while watching (Apps Script's clock or run out of step): refused
  const from = t.clock.now(), first = from - 5 * MIN, next = from - 3 * MIN;   // next: 5 minutes old once watched, in the gap
  Object.defineProperty(amazon.appsCaches, 'recent', { enumerable: true, configurable: true, get: () => ({ at: iso(t.clock.now() < from + MIN ? first : next) }) });
  appsWips(amazon, t.clock.now, {});
  const g = await liveAppsGap(ask, d);
  same(g, { done: false, why: 'Not in Apps Script\'s quiet gap: its live run wrote recent again (at ' + iso(next) + ', before at ' + iso(first)
    + ') while amzWip and monthWip were watched', mark: iso(next) });
});

test('12-0 by hand: still changing → refused with why; Ctrl-C during the 2-minute watch stops at once (no tick, the slot free); --until-done keeps checking until a run\'s amzWip and monthWip are still', async () => {
  let s = setup();
  await s.copied();
  appsRuns(s.amazon, s.t.clock.now, T0 - 4 * MIN);                       // 23:56, 00:11, 00:26 …
  appsWips(s.amazon, s.t.clock.now, { amzWip: () => 6 * MIN, monthWip: () => 6 * MIN });   // a slow run: writing until 6 minutes after
  let r = await withParts(standIns([]), () => s.run(['live']));
  same([r.code, r.out], [2, [SIDE_LINE, 'Refused: ' + STILL('2026-12-07T23:56:00.000Z', '6.0', 'amzWip and monthWip') + REFUSED]]);
  same(runsOf(s.t.jobLog), []);
  assert.ok(await s.t.leases.tryLock(SIDE_RUN_LEASE, MIN), 'a refused gate never took the slot');

  // Ctrl-C while it watches: stops at once, says so, no tick
  for (const args of [['live'], ['live', '--until-done']]) {
    s = setup();
    await s.copied();
    appsRuns(s.amazon, s.t.clock.now, T0 - 4 * MIN);
    const stop = new AbortController();
    Object.defineProperty(s.amazon.appsCaches, 'amzWip', { enumerable: true, configurable: true, get: () => { stop.abort(); return { part: 1 }; } });
    const from = s.t.clock.now();
    r = await withParts(standIns([]), () => s.run(args, stop.signal));
    same([r.code, r.out], [2, [SIDE_LINE, STOPPED]]);
    same([runsOf(s.t.jobLog), s.t.clock.now() - from], [[], 0]);       // the 2-minute wait cut short
    assert.ok(await s.t.leases.tryLock(SIDE_RUN_LEASE, MIN), 'the slot is free');
  }

  // Ctrl-C just after the watch (on its second read of amzWip): the gap still opens and the gate takes the slot, but no
  // tick runs; --until-done stops at its own check of the gap
  const AFTER: [string[], string[]][] = [[['live'], [SIDE_LINE, '  ' + IN_GAP('2026-12-07T23:56:00.000Z', '6.0'), STOPPED]],
    [['live', '--until-done'], [SIDE_LINE, STOPPED]]];
  for (const [args, out] of AFTER) {
    s = setup();
    await s.copied();
    appsRuns(s.amazon, s.t.clock.now, T0 - 4 * MIN);
    const stop = new AbortController(), clock = s.t.clock, from = clock.now();
    Object.defineProperty(s.amazon.appsCaches, 'amzWip', { enumerable: true, configurable: true,
      get: () => { if (clock.now() > from) stop.abort(); return { part: 1 }; } });
    r = await withParts(standIns([]), () => s.run(args, stop.signal));
    same([r.code, r.out], [2, out]);
    same([runsOf(s.t.jobLog), clock.now() - from], [[], 2 * MIN]);
    assert.ok(await s.t.leases.tryLock(SIDE_RUN_LEASE, MIN), 'the slot is given back');
  }

  // --until-done: the first run's gap is refused (still writing at 6 minutes); 7 → 9 minutes closes it; the next run (00:11)
  // is done writing 3 minutes after: its gap opens at 00:17
  s = setup();
  await s.copied();
  appsRuns(s.amazon, s.t.clock.now, T0 - 4 * MIN);
  const slow = (rec: number) => (rec < T0 ? 6 : 3) * MIN;
  appsWips(s.amazon, s.t.clock.now, { amzWip: slow, monthWip: slow });
  r = await withParts(standIns([]), () => s.run(['live', '--until-done'], undefined, { maxTicks: 1 }));
  same([r.code, r.out], [0, [
    SIDE_LINE,
    'Waiting for Apps Script\'s quiet gap (a check a minute, at most 30 minutes): ' + STILL('2026-12-07T23:56:00.000Z', '6.0', 'amzWip and monthWip'),
    '  ' + IN_GAP('2026-12-08T00:11:00.000Z', '6.0'),
    'tick 1: ok · snapshot of 2026-12-07, made 2026-12-08T00:17:00.000Z · months done for — · wrote side_liveSnapshot',
    'Stopped after 1 ticks; run the same command again to carry on.',
  ]]);
  same(runsOf(s.t.jobLog).map(x => [x.job, x.status]), [['side_live', 'ok']]);
  assert.ok(await s.t.leases.tryLock(SIDE_RUN_LEASE, MIN), 'the slot is given back');
  assert.ok(s.appsAsked().every(p => WATCH.includes(p)));
  assert.equal(s.outside(), 0);
});

test('12-0 stopWait_: Ctrl-C during the 2-minute wait ends it at once; no Ctrl-C → the whole wait; no signal → a plain wait', { timeout: 5000 }, async () => {
  const ac = new AbortController();
  let asked = 0;
  // a wait that never ends by itself: only Ctrl-C (here 5 ms after it starts) can end it — without that, this test fails (5 s limit)
  const never = (ms: number) => { asked = ms; setTimeout(() => ac.abort(), 5); return new Promise<void>(() => undefined); };
  same([await stopWait_({ sleep: never, stop: ac.signal }, 2 * MIN), asked], [true, 2 * MIN]);
  let n = 0;
  const sleep = async () => { n++; };
  same(await stopWait_({ sleep, stop: AbortSignal.abort() }, MIN), true);           // already stopped: no wait at all
  same(n, 0);
  same(await stopWait_({ sleep, stop: new AbortController().signal }, MIN), false); // the wait ran to its end
  same(await stopWait_({ sleep }, MIN), false);                                     // the timer itself: no Ctrl-C
  same(n, 2);
});

test('passDone (--until-done): today\'s months pass (Pacific) is done and none is under way; the summary says where the pass is', () => {
  const st = (months: J) => ({ snapshot: null, months });
  same([
    LIVE_TIMER.passDone(st({ today: DAY, day: DAY }), '2026-12-08'),
    LIVE_TIMER.passDone(st({ today: DAY, day: DAY, building: { day: DAY, book: 0, row: 2 } }), '2026-12-08'),   // a fresh pass (--reset)
    LIVE_TIMER.passDone(st({ today: DAY, day: '2026-12-06' }), '2026-12-08'),
    LIVE_TIMER.passDone(st({ today: DAY, day: '' }), '2026-12-08'),
    LIVE_TIMER.passDone({ snapshot: null }, '2026-12-08'),
  ], [true, false, false, false, false]);
  same(LIVE_TIMER.summary(st({ today: DAY, day: '2026-12-06', building: { day: DAY, book: 1, row: 15002 } })),
    'snapshot never made · months pass of 2026-12-07 at CPC row 15002');
});

/* ---------------- tools/parity.ts --side batch-11 ---------------- */

const listen = (s: Server) => new Promise<number>(res => s.listen(0, '127.0.0.1', () => res((s.address() as { port: number }).port)));

test('parity --side batch-11: the nightly\'s daily and the live job\'s caches; the day of adsDay is its newest day, of monthAsin its pass\'s day; amzPage\'s report times and inventory ignored', async () => {
  same(SIDE_BATCHES['batch-11'], ['daily', 'recent', 'shopCPC', 'adsDay', 'monthAsin', 'amzPage']);
  same(SIDE_BATCHES['batch-11a'], ['daily']);
  same(SIDE_IGNORE_OF.amzPage, ['trAt', 'trLyAt', 'ageAt', 'sqpAt', 'baskAt', 'inv', 'invErr', 'invReadAt']);
  assert.ok(!SIDE_IGNORE.includes('inv'), 'only amzPage\'s inventory is ignored');
  const body = (data: J) => ({ ok: true, name: 'x', data });
  same([sideDay('adsDay', body({ SP: { '2026-12-05': {}, '2026-12-07': {} }, CPC: { '2026-12-06': {} } })), sideDay('adsDay', body({})),
    sideDay('monthAsin', body({ at: '2026-12-09T00:10:00.000Z', day: '2026-12-08' })), sideDay('monthAsin', body({ at: '2026-12-09T00:10:00.000Z' })),
    sideDay('recent', body({ at: '2026-12-08T00:05:00.000Z' })), cacheDay(body({ at: '2026-12-08T00:05:00.000Z' }))],
  ['2026-12-07', null, '2026-12-08', null, '2026-12-08', '2026-12-08']);

  const page = (side: boolean) => ({ at: side ? '2026-12-08T00:09:00.000Z' : '2026-12-08T00:06:00.000Z',
    SP: { tr: { days: [['2026-12-06', 100]], from: '2026-11-07', to: '2026-12-06' }, trAt: side ? 'b' : 'a', ageAt: side ? 'b' : 'a',
      inv: side ? { t: { skus: 1 } } : { t: { skus: 2 } }, invErr: side ? 'not in Sellora yet: …' : '', invReadAt: side ? 2 : 1 } });
  const old: Record<string, J> = {
    adsDay: { SP: { '2026-12-06': { sp: [1, 2, 3, 4, 5] }, '2026-12-07': { sp: [1, 2, 3, 4, 5] } } },
    monthAsin: { v: 2, at: '2026-12-08T23:59:00.000Z', day: '2026-12-08', from: '2025-01', d: PASS },
    amzPage: page(false),
  };
  const fakeAppsScript = createServer((req, res) => {
    const c = new URL(req.url ?? '/', 'http://x').searchParams.get('cache') ?? '';
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify(old[c] ? { ok: true, name: c, data: old[c] } : { ok: false, error: 'nothing cached for "' + c + '" yet' }));
  });
  const { t, docs } = setup();
  const app = await buildServer(t.config, { services: t.services, writerOf: async () => ({ why: 'x' }) });
  await app.listen({ port: 0, host: '127.0.0.1' });
  const env = { APPS_SCRIPT_URL: `http://127.0.0.1:${await listen(fakeAppsScript)}/exec`, PARITY_NEW_URL: `http://127.0.0.1:${(app.server.address() as { port: number }).port}/exec`, API_KEY: 'k' };
  const said: string[] = [], log = console.log;
  console.log = (...a: unknown[]) => { said.push(a.join(' ')); };
  try {
    await docs.write('main', 'side_adsDay', { SP: { '2026-12-06': { sp: [1, 2, 3, 4, 5] }, '2026-12-07': { sp: [1, 2, 3, 4, 5] } } });
    assert.equal(await sideCompare('adsDay', env), 0);
    await docs.write('main', 'side_adsDay', { SP: { '2026-12-07': { sp: [1, 2, 3, 4, 5] }, '2026-12-08': { sp: [1, 2, 3, 4, 5] } } });
    assert.equal(await sideCompare('adsDay', env), 2);
    assert.equal(said.at(-1), 'Not the same day: Apps Script\'s adsDay is from 2026-12-07, the side copy from 2026-12-08. Run the side copy again after Apps Script\'s pass of the same day, then compare.');
    await docs.write('main', 'side_monthAsin', { ...old.monthAsin, at: '2026-12-09T00:20:00.000Z' });   // the same pass day, ended after midnight UTC
    assert.equal(await sideCompare('monthAsin', env), 0);
    await docs.write('main', 'side_amzPage', page(true));
    assert.equal(await sideCompare('amzPage', env), 0);
    assert.equal(said.at(-1), 'Same answer.');
    await docs.write('main', 'side_amzPage', { ...page(true), SP: { ...page(true).SP, tr: { days: [['2026-12-06', 101]], from: '2026-11-07', to: '2026-12-06' } } });
    assert.equal(await sideCompare('amzPage', env), 1);
  } finally {
    console.log = log;
    await app.close();
    fakeAppsScript.close();
  }
});
