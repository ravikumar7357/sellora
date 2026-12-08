/* Batch 13b: v2Tick (V2Nightly.gs + V2Orders.gs + V2Ads.gs + V2Merge.gs) — the second worker: orders with an orders count,
 * ad reports with ad units. Side run by hand and tick by tick, with the stand-in Amazon and a fake clock
 * (test/ads-13-standin.ts). No real Amazon, Apps Script, database or mail. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isAdsWrite, ADS_REPORT_TYPES_READ } from '../src/core/amazon/writes.ts';
import { liveCheck } from '../src/core/jobs/live.ts';
import { Scheduler } from '../src/core/jobs/scheduler.ts';
import { moduleJobs } from '../src/modules/index.ts';
import { adsByHand } from '../src/modules/ads/timers/by-hand.ts';
import { NIGHTLY_TIMER, V2_TIMER } from '../src/modules/ads/timers/jobs.ts';
import { NIGHTLY_PHASES } from '../src/modules/ads/timers/nightly.ts';
import { ordersSeedV2_, ppcFetchV2_, v2nState_, v2nSave_, v2Reset, v2Tick, weeklySalesChunkV2_ } from '../src/modules/ads/timers/v2.ts';
import type { Sheet } from '../src/core/data/books.ts';
import { SIDE_BATCHES, SIDE_IGNORE } from '../../tools/parity.ts';
import { order, ordersOf, same } from './ads-standin.ts';
import { Amazon13, asin, defaultAdsRows, MIN, runsOf, T0, timers13, type J } from './ads-13-standin.ts';

const TODAY = '2026-12-08';
const A = asin('SP'), C = asin('CPC');
const V2 = [...V2_TIMER.writes];

/** Orders in four FINISHED weeks (compared by the check) and one newer week; order A1 has two lines (one order). */
const orders = () => ordersOf([
  order('SP', '2026-11-02', 'A1', A, 2, 40), order('SP', '2026-11-02', 'A1', A, 1, 10),
  order('SP', '2026-11-09', 'A2', A, 1, 20), order('SP', '2026-11-16', 'A3', A, 1, 20), order('SP', '2026-11-23', 'A4', A, 1, 20),
  order('SP', '2026-12-01', 'A5', A, 1, 20), order('SP', '2026-12-02', 'X1', A, 9, 99, { status: 'Cancelled' }),
  order('CPC', '2026-11-24', 'B1', C, 3, 60),
]);
/** The main nightly's `weekly` (the mirror's copy), agreeing with the orders above; `off` adds a unit to that many SP weeks. */
function mainWeekly(off = 0) {
  const wk = ['2026-11-01', '2026-11-08', '2026-11-15', '2026-11-22'];
  const sp: J = { '2026-11-01': [3, 50], '2026-11-08': [1, 20], '2026-11-15': [1, 20], '2026-11-22': [1, 20], '2026-11-29': [7, 140] };
  wk.slice(0, off).forEach(w => { sp[w] = [sp[w][0] + 1, sp[w][1]]; });
  return { at: '2026-12-08 05:12', rows: { SP: { [A]: sp }, CPC: { [C]: { '2026-11-22': [3, 60] } } }, check: { checked: 0, bad: [] } };
}

async function setup(o: { env?: Record<string, string> } = {}) {
  const amazon = new Amazon13();
  amazon.appsState = { day: TODAY, phase: 'sess' };                                 // Apps Script's main nightly: past its heavy steps
  amazon.appsCaches.v2_adsAsin = { at: '2026-12-08 07:40', d: {}, missing: [] };    // Apps Script's own v2 round: done today
  const t = timers13(amazon, { orders: await orders(), ...(o.env ? { env: o.env } : {}) });
  await t.services.cacheDocs!.write('main', 'weekly', mainWeekly());
  const run = async (args: string[]) => {
    const out: string[] = [];
    const code = await adsByHand(t.services, args, { out: l => out.push(l) }, { now: t.clock.now, log: t.log });
    return { code, out };
  };
  /** v2's deps for a tick by hand, the main nightly's state given. */
  const deps = (main: J | (() => Promise<J>), side = true) => {
    const d = t.deps(side);
    d.mainNightly = typeof main === 'function' ? main : async () => main;
    return d;
  };
  return { amazon, t, run, deps };
}

test('v2, side run by hand: one round — orders [units, sales, orders] checked against weekly, ads with ad units — only side_ copies; reads only', async () => {
  const { amazon, t, run } = await setup();
  const r = await run(['v2', '--until-done']);
  assert.equal(r.code, 0, r.out.join('\n'));
  same(r.out, [
    'v2: SIDE RUN — writes side_ copies only (side_v2, side_V2N_STATE), never a real name. Not live: not in MIRROR_SKIP: ' + V2.join(', ')
      + '; the nightly is not live here yet: v2 follows its pass and checks against its weekly cache (switch both the same day).',
    '  Apps Script\'s v2 round for 2026-12-08 is done (v2_adsAsin written 2026-12-08 07:40)',
    '  the main nightly\'s step is read from Apps Script\'s ?cacheState each tick (its pass runs there)',
    'tick 1: ok · round 2026-12-08 · phase done · orders done 2026-12-08 05:30 · finished 2026-12-08 05:30 · check ok (5 weeks) · wrote side_v2_weekly, side_v2_dailyAsin, side_v2_adsAsin, side_v2_adsAsinDay',
    'The pass is done.',
  ]);
  const docs = t.services.cacheDocs!;
  for (const n of V2) assert.equal(await docs.read('main', n), null, 'real ' + n + ' untouched');
  same(await docs.read('main', 'weekly'), mainWeekly());
  const w = await docs.read('main', 'side_v2_weekly') as J;
  same(w, { at: '2026-12-08 05:30', rows: {
    SP: { [A]: { '2026-11-01': [3, 50, 1], '2026-11-08': [1, 20, 1], '2026-11-15': [1, 20, 1], '2026-11-22': [1, 20, 1], '2026-11-29': [1, 20, 1] } },
    CPC: { [C]: { '2026-11-22': [3, 60, 1] } } },
  check: { at: '2026-12-08 05:30', against: '2026-12-08 05:12', checked: 5, bad: [] } });
  same((await docs.read('main', 'side_v2_dailyAsin') as J).d.SP[A]['2026-11-02'], [3, 50, 1]);
  const ads = await docs.read('main', 'side_v2_adsAsin') as J;
  same(ads.missing, []);
  // [impr, clicks, spend, orders, adSales, adUnits]; week 2026-11-01 holds a day of two reports (11-05 and 11-06): added
  same(ads.d.SP[A]['2026-11-01'], [200, 20, 10.5, 2, 40, 6]);
  same(ads.d.SP[A]['2026-12-06'], [100, 10, 5.25, 1, 20, 3]);
  same(ads.d.CPC[C]['2026-12-06'], [200, 20, 10.5, 2, 40, 6]);
  const day = await docs.read('main', 'side_v2_adsAsinDay') as J;
  same([day.from, day.missing, day.d.SP[A]['2026-12-06']], ['2026-10-23', [], [100, 10, 5.25, 1, 20, 3]]);
  const st = await v2nState_(t.deps(true));
  same([st.day, st.phase, st.started, st.ordersAt, st.finishedAt], [TODAY, 'done', '2026-12-08 05:30', '2026-12-08 05:30', '2026-12-08 05:30']);
  assert.equal(await t.services.props!.getProperty('V2N_STATE'), null);
  same(runsOf(t.jobLog).map(x => [x.job, x.status, x.rows]), [['side_v2', 'ok', 4]]);
  for (const n of ['v2_weekly', 'v2_dayAsin', 'v2_adsAsin', 'v2_adsAsinDay']) same(await t.services.scratch!.readRaw('side_v2', n), []);
  // Apps Script's own report names (ad units: 'ppcwu-'); every call a read
  same(amazon.adsAsked.map(a => a.name), ['SP', 'CPC'].flatMap(b => ['2026-11-06-to-2026-12-06', '2026-10-06-to-2026-11-05', '2026-09-05-to-2026-10-05'].map(x => 'ppcwu-' + b + '-' + x)));
  assert.ok(amazon.adsAsked.every(a => a.type === 'spAdvertisedProduct' && a.timeUnit === 'DAILY' && a.columns.at(-1) === 'unitsSoldClicks30d'));
  assert.ok(amazon.calls.filter(c => c.api === 'ads').every(c => !isAdsWrite(c.method, c.path)));
  assert.match(ADS_REPORT_TYPES_READ.find(x => x.type === 'spAdvertisedProduct')!.by, /v2 adsAsk\/adsGet: PPC with ad units, ppcwu-\/ppcwur- \(batch 13b\)/);
  // Apps Script was asked read-only: its v2_adsAsin once (the gate), its ?cacheState each tick
  same(amazon.calls.filter(c => c.api === 'apps').map(c => c.path.replace(/^\?key=…&/, '')), ['cache=v2_adsAsin', 'cacheState=1']);
});

test('v2 waits: while the main nightly is in a heavy step; until it has started today; never before 05:00 — a reset starts a round anyway', async () => {
  const { amazon, t, deps } = await setup();
  const idle = async (d: ReturnType<typeof deps>) => (await v2Tick(d)).details!.note;
  for (const phase of ['daily', 'shop', 'shopSku', 'weekly', 'adsAsk', 'adsGet']) {
    assert.equal(await idle(deps({ day: TODAY, phase })), 'v2: main nightly is in phase ' + phase + ' — waiting for it.');
  }
  assert.equal(await idle(deps({ day: '2026-12-07', phase: 'sess' })), 'v2: waiting for the main nightly to start today\'s run.');
  assert.equal(await idle(deps(async () => { throw new Error('Apps Script down'); })), 'v2: could not read the main nightly\'s state (Apps Script down) — waiting.');
  t.clock.set('2026-12-07T22:30:00Z');                                                // 04:00 in India
  assert.equal(await idle(deps({ day: '2026-12-07', phase: 'done' })), 'v2: nothing to do (idle).');
  assert.equal(amazon.calls.length, 0);
  assert.equal(await t.services.props!.getProperty('side_V2N_STATE'), null);
  // v2RunNow: a round now, whatever the hour and whatever day the main pass is on (but never while it is heavy)
  const d = deps({ day: '2026-12-07', phase: 'done' });
  same(await v2Reset(d), { reset: true, day: '' });
  assert.equal(await idle(deps({ day: TODAY, phase: 'weekly' })), 'v2: main nightly is in phase weekly — waiting for it.');
  const r = await v2Tick(d);
  same([r.details!.day, r.details!.phase], ['2026-12-08', 'done']);
  assert.ok(t.logs.some(l => l.msg === 'v2: starting a fresh round (asked for by v2RunNow)'));
  // live: the main nightly's state is Sellora's NIGHTLY_STATE (side: its side copy) when nothing else is set
  await t.services.props!.setProperty('NIGHTLY_STATE', JSON.stringify({ day: TODAY, phase: 'adsGet' }));
  assert.equal((await v2Tick(t.deps(false))).details!.note, 'v2: main nightly is in phase adsGet — waiting for it.');
  await t.services.props!.setProperty('side_NIGHTLY_STATE', JSON.stringify({ day: TODAY, phase: 'shop' }));
  assert.equal((await v2Tick(t.deps(true))).details!.note, 'v2: main nightly is in phase shop — waiting for it.');
});

test('v2 orders: more than three finished weeks off the main weekly → NOT published (yesterday\'s stay); three → published with them; an orders error skips to ads', async () => {
  const main = { day: TODAY, phase: 'sess' };
  let x = await setup();
  await x.t.services.cacheDocs!.write('main', 'weekly', mainWeekly(4));
  await x.t.services.cacheDocs!.write('main', 'side_v2_weekly', { at: 'yesterday', rows: {} });
  await v2Tick(x.deps(main));
  let st = await v2nState_(x.t.deps(true));
  assert.equal(st.lastError, 'orders NOT published: 4 finished week(s) differ from the main weekly cache — see v2 check');
  same(st.check.bad[0], { brand: 'SP', wk: '2026-11-01', units: '3 vs 4', sales: '50 vs 50' });
  same(await x.t.services.cacheDocs!.read('main', 'side_v2_weekly'), { at: 'yesterday', rows: {} });
  assert.equal(await x.t.services.cacheDocs!.read('main', 'side_v2_dailyAsin'), null);
  assert.equal(st.ordersAt, undefined);
  assert.equal(st.phase, 'done', 'the ads still ran');
  assert.ok(await x.t.services.cacheDocs!.read('main', 'side_v2_adsAsin'));

  x = await setup();
  await x.t.services.cacheDocs!.write('main', 'weekly', mainWeekly(3));
  await v2Tick(x.deps(main));
  const w = await x.t.services.cacheDocs!.read('main', 'side_v2_weekly') as J;
  same([w.check.checked, w.check.bad.length], [5, 3]);

  // a main weekly with no date → nothing to check against: published, checked 0
  x = await setup();
  await x.t.services.cacheDocs!.write('main', 'weekly', { rows: {} });
  await v2Tick(x.deps(main));
  same((await x.t.services.cacheDocs!.read('main', 'side_v2_weekly') as J).check, { at: '2026-12-08 05:30', against: '', checked: 0, bad: [] });

  // the orders cannot be read → lastError, on to the ads, no orders caches
  const amazon = new Amazon13();
  const t3 = timers13(amazon, { orders: null });
  const d3 = t3.deps(true); d3.mainNightly = async () => main;
  await v2Tick(d3);
  st = await v2nState_(d3);
  assert.match(st.lastError, /^orders: Could not open orders workbook #0: /);
  assert.equal(await t3.services.cacheDocs!.read('main', 'side_v2_weekly'), null);
  assert.equal(st.phase, 'done');
  same(t3.services.mail.sentCount, { logged: 0, sent: 0 });                         // v2 never mails
});

test('v2 ads: a refused ask is asked again (3 tries, then MISSING); a FAILED report once more as ppcwur- (then MISSING); published with `missing`', async () => {
  const { amazon, t, deps } = await setup();
  const d = deps({ day: TODAY, phase: 'sess' });
  await v2nSave_(d, { day: TODAY, phase: 'adsAsk', book: 0, row: 2, pending: [] });
  const asks: Record<string, number> = {};
  amazon.adsCreate = a => {
    asks[a.name] = (asks[a.name] ?? 0) + 1;
    const refuse = (a.name === 'ppcwu-SP-2026-11-06-to-2026-12-06' && asks[a.name] === 1) || a.name === 'ppcwu-CPC-2026-10-06-to-2026-11-05';
    return refuse ? { status: 429, json: { code: '429', details: 'Too Many Requests' } } : undefined;
  };
  amazon.adsStatus = a => (a.name === 'ppcwu-SP-2026-09-05-to-2026-10-05' || a.name.startsWith('ppcwur-SP-') || a.name === 'ppcwu-CPC-2026-09-05-to-2026-10-05'
    ? 'FAILED' : 'COMPLETED');
  const tick = async () => { await v2Tick(d); t.clock.t += 10 * MIN; return v2nState_(d); };
  let st = await tick();
  same(st.pending.map((j: J) => [j.brand, j.start, !!j.id, j.tries ?? null, j.retried ?? false]), [
    ['SP', '2026-11-06', true, 2, false], ['SP', '2026-09-05', true, null, true], ['CPC', '2026-10-06', false, 2, false], ['CPC', '2026-09-05', true, null, true]]);
  st = await tick();
  same(st.pending.map((j: J) => [j.brand, j.start, j.tries]), [['CPC', '2026-10-06', 3]]);
  same(st.missing, [{ brand: 'SP', start: '2026-09-05', end: '2026-10-05' }]);
  st = await tick();
  same([st.phase, st.lastError], ['done', 'ads CPC 2026-10-06..2026-11-05: Amazon refused the ask 3 times']);
  const missing = [{ brand: 'SP', start: '2026-09-05', end: '2026-10-05' }, { brand: 'CPC', start: '2026-10-06', end: '2026-11-05' }];
  same((await t.services.cacheDocs!.read('main', 'side_v2_adsAsin') as J).missing, missing);
  same((await t.services.cacheDocs!.read('main', 'side_v2_adsAsinDay') as J).missing, missing);
  same(asks, { 'ppcwu-SP-2026-11-06-to-2026-12-06': 2, 'ppcwu-SP-2026-10-06-to-2026-11-05': 1, 'ppcwu-SP-2026-09-05-to-2026-10-05': 1,
    'ppcwu-CPC-2026-11-06-to-2026-12-06': 1, 'ppcwu-CPC-2026-10-06-to-2026-11-05': 3, 'ppcwu-CPC-2026-09-05-to-2026-10-05': 1,
    'ppcwur-SP-2026-09-05-to-2026-10-05': 1, 'ppcwur-CPC-2026-09-05-to-2026-10-05': 1 });
  assert.ok(amazon.adsAsked.filter(a => a.name.startsWith('ppcwur-')).every(a => a.columns.at(-1) === 'unitsSoldClicks30d'));
});

test('v2 ads: after 6 hours it gives up on what Amazon has not finished (MISSING) and publishes the rest', async () => {
  const { amazon, t, deps } = await setup();
  const d = deps({ day: TODAY, phase: 'sess' });
  amazon.adsStatus = a => (a.brand === 'CPC' && a.start === '2026-11-06' ? 'PENDING' : 'COMPLETED');
  await v2nSave_(d, { day: TODAY, phase: 'adsAsk', book: 0, row: 2, pending: [] });
  await v2Tick(d);
  assert.equal((await v2nState_(d)).phase, 'adsGet');
  t.clock.t += 6 * 3600_000 + MIN;
  await v2Tick(d);
  const st = await v2nState_(d);
  same([st.phase, st.lastError, st.missing], ['done', 'ads: gave up on 1 report(s) after 6 hours', [{ brand: 'CPC', start: '2026-11-06', end: '2026-12-06' }]]);
  same((await t.services.cacheDocs!.read('main', 'side_v2_adsAsin') as J).missing, st.missing);
});

test('V2Orders.gs: an order counts once per ASIN; cancelled lines skipped; a slice edge never counts an order twice (the 50-row look-back)', async () => {
  const lines = ordersOf([
    order('SP', '2026-12-01', 'O1', 'B0XXXXXXX1', 1, 10), order('SP', '2026-12-01', 'O1', 'B0XXXXXXX1', 1, 10),
    order('SP', '2026-12-01', 'O2', 'B0XXXXXXX1', 1, 10), order('SP', '2026-12-01', 'O2', 'B0XXXXXXX2', 1, 10),
    order('SP', '2026-12-01', 'O3', 'B0XXXXXXX1', 5, 50, { status: 'Cancelled' }), order('SP', '2026-12-01', '', 'B0XXXXXXX1', 1, 5),
  ]);
  const t = timers13(new Amazon13(), { orders: await lines });
  const d = t.deps(true);
  const whole = await weeklySalesChunkV2_(d, 0, 2, 100, 26, true);
  same(whole.asins, { B0XXXXXXX1: { '2026-11-29': [4, 35, 2] }, B0XXXXXXX2: { '2026-11-29': [1, 10, 1] } });
  same(whole.asinDays.B0XXXXXXX1, { '2026-12-01': [4, 35, 2] });
  // one row at a time: the same orders
  const per: number[] = [];
  for (let row = 2; row <= 7; row++) {
    const r = await weeklySalesChunkV2_(d, 0, row, 1, 26, true);
    per.push(r.asins.B0XXXXXXX1?.['2026-11-29']?.[2] ?? 0);
  }
  same(per, [1, 0, 1, 0, 0, 0]);
  // ordersSeedV2_ on its own: the order the slice before ended on, per ASIN; a blank id is stepped over
  const rows: J[][] = [['O1', '', '2026-12-01', 'S', 'B0A', 1, 1, 'Shipped', 'Amazon.com', ''], ['O2', '', '2026-12-01', 'S', 'B0B', 1, 1, 'Shipped', 'Amazon.com', ''],
    ['O2', '', '2026-12-01', 'S', 'B0C', 1, 1, 'Cancelled', 'Amazon.com', ''], ['', '', '2026-12-01', 'S', 'B0D', 1, 1, 'Shipped', 'Amazon.com', '']];
  const sh = { getName: () => 'Orders', getLastRow: () => rows.length + 1, getLastColumn: () => 10,
    getRange: (row: number, _c: number, n = 1) => ({ getValues: async () => rows.slice(row - 2, row - 2 + n) }) } as unknown as Sheet;
  same(await ordersSeedV2_(d, sh, 6), { B0B: 'O2' });
  same(await ordersSeedV2_(d, sh, 2), {});
});

test('V2Ads.gs ppcFetchV2_: ad units at [5]; a report without the column keeps five numbers', async () => {
  const { amazon, t, deps } = await setup();
  amazon.adsRows = a => defaultAdsRows({ ...a, columns: [] });
  const d = deps({ day: TODAY, phase: 'sess' });
  await v2nSave_(d, { day: TODAY, phase: 'adsAsk', book: 0, row: 2, pending: [] });
  await v2Tick(d);
  same((await t.services.cacheDocs!.read('main', 'side_v2_adsAsin') as J).d.SP[A]['2026-11-01'], [200, 20, 10.5, 2, 40]);
  const id = amazon.adsAsked[0]!.id;
  same((await ppcFetchV2_(d, 'SP', id, 'day')).dates['2026-11-06'], [100, 10, 5.25, 1, 20]);
});

test('v2 goes live only with the nightly (it follows its pass and checks against its weekly); --until-done waits for TODAY\'s round', async () => {
  const all = [...NIGHTLY_TIMER.writes, ...V2];
  same(V2_TIMER.waiting(all), ['the nightly is not live here yet: v2 follows its pass and checks against its weekly cache (switch both the same day)']);
  NIGHTLY_PHASES.daily = async st => { st.phase = 'shop'; return true; };
  NIGHTLY_PHASES.shop = async st => { st.phase = 'shopSku'; return true; };
  try {
    same(V2_TIMER.waiting(all), []);
    same(V2_TIMER.waiting(V2), ['the nightly is not live here yet: v2 follows its pass and checks against its weekly cache (switch both the same day)']);
    assert.equal(liveCheck(V2, all, V2_TIMER.waiting(all)).live, true);
    const { t } = await setup({ env: { MIRROR_SKIP: all.join(',') } });
    const logs: { o: J; m: string }[] = [];
    const sch = new Scheduler({ runner: t.services.runner, tz: 'Asia/Kolkata', timersOn: true, mirrorSkip: all,
      logger: { info: (o, m) => { logs.push({ o, m }); } }, now: () => new Date(T0), setTimer: () => 1, clearTimer: () => undefined });
    sch.start(moduleJobs(t.services).jobs);
    assert.deepEqual([...sch.planned.keys()].filter(k => k === 'nightly' || k === 'v2'), ['nightly', 'v2']);
    assert.equal(sch.planned.get('v2')!.toISOString(), '2026-12-08T00:10:00.000Z');
  } finally { delete NIGHTLY_PHASES.daily; delete NIGHTLY_PHASES.shop; }
  assert.equal(V2_TIMER.passDone({ day: '2026-12-07', phase: 'done' }, TODAY), false, 'yesterday\'s round: keep waiting for today\'s');
  assert.equal(V2_TIMER.passDone({ day: TODAY, phase: 'adsGet' }, TODAY), false);
  assert.equal(V2_TIMER.passDone({ day: TODAY, phase: 'done' }, TODAY), true);
  assert.equal(V2_TIMER.summary({ day: TODAY, phase: 'adsGet', pending: [1, 2], missing: [{ brand: 'SP', start: 'a', end: 'b' }],
    check: { checked: 4, bad: [] } }), 'round 2026-12-08 · phase adsGet · waiting on 2 ad report(s) · ads MISSING SP a..b · check ok (4 weeks)');
});

test('v2 side gate: refused until Apps Script\'s own round wrote v2_adsAsin today; parity --side batch-13b is what v2 writes', async () => {
  const { amazon, run } = await setup();
  amazon.appsCaches.v2_adsAsin = { at: '2026-12-07 08:10', d: {} };
  let r = await run(['v2']);
  same([r.code, r.out.at(-1)], [2, 'Refused: Apps Script\'s v2 round for 2026-12-08 is not done yet (its v2_adsAsin: written 2026-12-07 08:10) — a side run now would share Amazon\'s limits with it. Try again once it is done, or add --force.']);
  delete amazon.appsCaches.v2_adsAsin;
  r = await run(['v2']);
  assert.match(r.out.at(-1)!, /its v2_adsAsin: none\)/);
  assert.equal(amazon.calls.filter(c => c.api !== 'apps').length, 0);
  same(SIDE_BATCHES['batch-13b'], V2);
  assert.ok(SIDE_IGNORE.includes('against'));
});
