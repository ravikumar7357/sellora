/* Last week and this month (modules/ads/timers/windows.ts, the timer `periods`, 29 Dec 2026, Vishesh): stLastWeek … plcMonth,
 * the caches behind the "Last week" and "This month" chips of Search Term Analysis, N-Gram Analysis and Placement. Side runs
 * by hand and live ticks, with the stand-in Amazon and a fake clock (test/ads-13-standin.ts, unchanged). No real Amazon,
 * Apps Script, database or mail. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ADS_REPORT_TYPES_READ, isAdsWrite } from '../src/core/amazon/writes.ts';
import { ADS_TABS, storeOf } from '../src/core/gas/cache-doc.ts';
import { liveCheck } from '../src/core/jobs/live.ts';
import { Scheduler } from '../src/core/jobs/scheduler.ts';
import { moduleJobs } from '../src/modules/index.ts';
import { adsByHand } from '../src/modules/ads/timers/by-hand.ts';
import { ADS_TIMERS, PERIODS_TIMER, WINDOWS_TIMER } from '../src/modules/ads/timers/jobs.ts';
import { PERIODS_CACHES, PPC_FROM_AMAZON, WINDOWS_CACHES } from '../src/modules/ads/timers/ppc-from-amazon.ts';
import { PER_START_HOUR, WIN_ASKS, WIN_START_HOUR, perReset, perState_, perSummary, perTick, winState_ } from '../src/modules/ads/timers/windows.ts';
import { same } from './ads-standin.ts';
import { Amazon13, MIN, T0, timers13, type AdsAsk, type J } from './ads-13-standin.ts';

const WEEK = ['stLastWeek', 'tgtLastWeek', 'plcLastWeek'], MONTH = ['stMonth', 'tgtMonth', 'plcMonth'];
const NAMES = [...WEEK, ...MONTH];
const DEC_NAMES = ['stSettled', 'stRecent', 'tgtSettled', 'tgtRecent', 'plcSettled', 'plcRecent'];
// 18:00 in India on 8 Dec = 04:30 PT on Tuesday 8 Dec: yesterday is 7 Dec, last week is Sunday 29 Nov to Saturday 5 Dec
const AT = '2026-12-08T12:30:00Z';
const LW = ['2026-11-29', '2026-12-05'], MTD = ['2026-12-01', '2026-12-07'];

/** Every report holds one term / target / placement of its own brand with 2 clicks and $1 a day asked for, so a week and a
 *  month never read alike. CPC's figures are twice Ridhi's. */
function rowsOf(a: AdsAsk): J[] {
  const n = (a.brand === 'SP' ? 1 : 2) * ((Date.parse(a.end) - Date.parse(a.start)) / 86400000 + 1);
  const g = { campaignId: 'C1', campaignName: 'Runner', adGroupId: 'G1', adGroupName: 'Group' };
  const f = { impressions: 10 * n, clicks: 2 * n, cost: n, purchases7d: 0, sales7d: 0 };
  if (a.type === 'spSearchTerm') return [{ ...g, searchTerm: 'soft pillow', keyword: 'pillow', matchType: 'BROAD', ...f }, { ...g, searchTerm: 'one click', keyword: 'pillow', matchType: 'BROAD', ...f, clicks: 1, cost: 0.5 }];
  if (a.type === 'spTargeting') return [{ ...g, keyword: 'pillow', targeting: 'pillow', matchType: 'BROAD', ...f }];
  return [{ campaignId: 'C1', campaignName: 'Runner', placementClassification: 'Top of Search on-Amazon', ...f }];
}

function setup(o: { live?: boolean; at?: string; skip?: string[] } = {}) {
  const amazon = new Amazon13();
  amazon.adsRows = rowsOf;
  for (const n of DEC_NAMES) amazon.appsCaches[n] = { v: 1, at: '2026-12-08 15:20', d: {}, err: {} };
  const t = timers13(amazon, o.live ? { env: { MIRROR_SKIP: (o.skip ?? NAMES).join(',') } } : {});
  t.clock.set(o.at ?? AT);
  const d = t.deps(!o.live);
  const ticks = async (max = 12) => {
    for (let n = 1; n <= max; n++) {
      await perTick(d);
      if ((await perState_(d)).phase === 'done') return n;
      t.clock.t += 10 * MIN;
    }
    return max;
  };
  const read = async (n: string) => (await t.services.cacheDocs!.read(storeOf(n), n)) as J;
  return { amazon, t, d, ticks, read };
}
const span = (a: AdsAsk) => [a.start, a.end];

test('a live pass: six caches, both brands; last week = its Sunday to its Saturday, this month = the 1st to yesterday; one report each; reads only', async () => {
  const x = setup({ live: true });
  same(await x.ticks(), 3);                                                        // 6 + 6 asks, then the last are in
  // 12 reports: 3 kinds × 2 brands × (the week + the month); SUMMARY; the week first; each name carries the day it is asked on
  same(x.amazon.adsAsked.length, 12);
  same(x.amazon.adsAsked.slice(0, 6).map(a => a.name), ['stLastWeek-SP', 'stLastWeek-CPC', 'tgtLastWeek-SP', 'tgtLastWeek-CPC', 'plcLastWeek-SP', 'plcLastWeek-CPC'].map(n => 'per-' + n + '-on-12-08-2026-11-29-to-2026-12-05'));
  same(x.amazon.adsAsked.slice(6).map(a => a.name), ['stMonth-SP', 'stMonth-CPC', 'tgtMonth-SP', 'tgtMonth-CPC', 'plcMonth-SP', 'plcMonth-CPC'].map(n => 'per-' + n + '-on-12-08-2026-12-01-to-2026-12-07'));
  assert.ok(x.amazon.adsAsked.slice(0, 6).every(a => span(a).join() === LW.join()) && x.amazon.adsAsked.slice(6).every(a => span(a).join() === MTD.join()));
  same(x.amazon.adsAsked.map(a => a.type), [...Array(2).fill('spSearchTerm'), ...Array(2).fill('spTargeting'), ...Array(2).fill('spCampaigns'), ...Array(2).fill('spSearchTerm'), ...Array(2).fill('spTargeting'), ...Array(2).fill('spCampaigns')]);
  assert.ok(x.amazon.adsAsked.every(a => a.timeUnit === 'SUMMARY'));
  assert.ok(x.amazon.calls.filter(c => c.api === 'ads').every(c => !isAdsWrite(c.method, c.path)));
  // in stSettled's shape, with its cut: a term with one click and no order is only counted
  const wk = await x.read('stLastWeek');
  same([wk.from, wk.to, wk.err, wk.cols], [...LW, {}, 'all']);
  same([wk.d.SP.from, wk.d.SP.to, wk.d.SP.rows.map((r: J) => [r.t, r.c, r.sp]), wk.d.SP.dropped, wk.d.SP.dropSpend, Array.isArray(wk.d.SP.grams)], [...LW, [['soft pillow', 14, 7]], 1, 0.5, true]);
  same(wk.d.CPC.rows.map((r: J) => [r.t, r.c, r.sp]), [['soft pillow', 28, 14]]);
  const mo = await x.read('stMonth');
  same([mo.d.SP.from, mo.d.SP.to, mo.d.CPC.from, mo.d.CPC.to], [...MTD, ...MTD]);
  same((await x.read('tgtMonth')).d.CPC.rows.map((r: J) => [r.t, r.c, r.sp]), [['pillow', 28, 14]]);
  same((await x.read('plcLastWeek')).d.SP.rows, [{ cid: 'C1', cn: 'Runner', p: 'Top of Search on-Amazon', i: 70, c: 14, sp: 7, o: 0, s: 0 }]);
  same(x.t.services.jobMail.sentCount, { logged: 0, sent: 0 });
  assert.match(perSummary(await perState_(x.d)), /^pass of 2026-12-08: done · 12 window\(s\) in of 12 · last week 2026-11-29 – 2026-12-05 · this month 2026-12-01 – 2026-12-07 · ended /);
});

test('when: nothing before 16:00 (an hour before windows), a pass at the first tick after, nothing once done; at most 6 new reports a tick; --reset the same day asks for nothing new', async () => {
  same([PER_START_HOUR, WIN_START_HOUR], [16, 17]);
  const x = setup({ live: true, at: '2026-12-08T10:20:00Z' });                      // 15:50 in India
  same((await perTick(x.d)).details!.note, 'periods: nothing to do (idle).');
  same(x.amazon.calls.length, 0);
  x.t.clock.set('2026-12-08T10:30:00Z');                                            // 16:00
  const perTickAsks: number[] = [];
  for (let was = 0; (await perState_(x.d)).phase !== 'done';) {
    await perTick(x.d);
    perTickAsks.push(x.amazon.adsAsked.length - was);
    was = x.amazon.adsAsked.length;
    x.t.clock.t += 10 * MIN;
  }
  same([Math.max(...perTickAsks), perTickAsks.reduce((a, b) => a + b, 0), (await perTick(x.d)).details!.note], [WIN_ASKS, 12, 'periods: nothing to do (done).']);
  same([(await perReset(x.d)).reset, await x.ticks() > 1, x.amazon.adsAsked.length], [true, true, 12]);   // the same names: Amazon's 425 hands back the same reports
  same(await winState_(x.d), {});                                                   // the windows timer's own state is never touched
});

test('the next day: the week\'s days are the same, yet its reports are asked for anew (the day is in the name), so the figures are that day\'s', async () => {
  const x = setup({ live: true });
  await x.ticks();
  x.t.clock.set('2026-12-09T12:30:00Z');
  same(await x.ticks(), 3);
  const again = x.amazon.adsAsked.slice(12);
  same([again.length, again.slice(0, 6).map(span), again.slice(6).map(span)], [12, Array(6).fill(LW), Array(6).fill(['2026-12-01', '2026-12-08'])]);
  same(again[0]!.name, 'per-stLastWeek-SP-on-12-09-2026-11-29-to-2026-12-05');
  same(new Set(x.amazon.adsAsked.map(a => a.id)).size, 24);                         // no report handed back a second time
  same((await x.read('stMonth')).d.SP.to, '2026-12-08');
});

test('the days: a Sunday reads the week that ended yesterday; on the 1st only the week is asked for and the month keeps its last copy; the year turns', async () => {
  // Sunday 13 Dec, 04:30 PT: last week is 6 to 12 Dec
  const sun = setup({ live: true, at: '2026-12-13T12:30:00Z' });
  await sun.ticks();
  same([span(sun.amazon.adsAsked[0]!), span(sun.amazon.adsAsked[6]!)], [['2026-12-06', '2026-12-12'], ['2026-12-01', '2026-12-12']]);
  // Saturday 12 Dec: still the week of 29 Nov
  const sat = setup({ live: true, at: '2026-12-12T12:30:00Z' });
  await sat.ticks();
  same(span(sat.amazon.adsAsked[0]!), LW);
  // Friday 1 Jan 2027: no day of January is over. Six reports, the week of 20 to 26 Dec; December's month caches stay as they were
  const first = setup({ live: true, at: '2027-01-01T12:30:00Z' });
  const dec = { v: 1, at: '2026-12-31 16:40', from: '2026-12-01', to: '2026-12-30', err: {}, d: { SP: { from: '2026-12-01', to: '2026-12-30', rows: [{ old: 1 }] } } };
  for (const n of MONTH) await first.t.services.cacheDocs!.write('main', n, dec);
  same(await first.ticks(), 2);
  same([first.amazon.adsAsked.length, first.amazon.adsAsked.map(span)], [6, Array(6).fill(['2026-12-20', '2026-12-26'])]);
  for (const n of MONTH) same(await first.read(n), dec);
  assert.match(perSummary(await perState_(first.d)), /done · 6 window\(s\) in of 6 · last week 2026-12-20 – 2026-12-26 · this month: no finished day yet · ended /);
  // Saturday 2 Jan 2027: January has one day
  const second = setup({ live: true, at: '2027-01-02T12:30:00Z' });
  await second.ticks();
  same([second.amazon.adsAsked.length, span(second.amazon.adsAsked[0]!), span(second.amazon.adsAsked[6]!)], [12, ['2026-12-20', '2026-12-26'], ['2027-01-01', '2027-01-01']]);
  // 31 Jan 2027: 30 days, still one report (Amazon allows 31)
  const last = setup({ live: true, at: '2027-01-31T12:30:00Z' });
  await last.ticks();
  same([last.amazon.adsAsked.length, span(last.amazon.adsAsked[6]!)], [12, ['2027-01-01', '2027-01-30']]);
});

test('a report Amazon cannot build: asked again (-r2, -r3), then given up: that brand keeps its last copy (stale, with the reason), the other is new', async () => {
  const x = setup({ live: true });
  const old = { v: 1, at: '2026-12-07 16:40', from: 'x', to: 'y', err: {}, d: { SP: { rows: [{ old: 1 }] }, CPC: { rows: [{ old: 2 }] } } };
  await x.t.services.cacheDocs!.write('main', 'stLastWeek', old);
  x.amazon.adsStatus = a => (a.name.startsWith('per-stLastWeek-CPC-') ? 'FAILED' : 'COMPLETED');
  let r = await perTick(x.d);
  for (let n = 0; n < 12 && (await perState_(x.d)).phase !== 'done'; n++) { assert.equal(r.failedParts, undefined); x.t.clock.t += 10 * MIN; r = await perTick(x.d); }
  same(r.failedParts, ['CPC stLastWeek 2026-11-29…2026-12-05 (try 3): Amazon could not build it: stand-in failure']);
  same(x.amazon.adsAsked.filter(a => a.name.startsWith('per-stLastWeek-CPC')).map(a => a.name.replace('per-stLastWeek-CPC-on-12-08-', '')),
    ['2026-11-29-to-2026-12-05', '2026-11-29-to-2026-12-05-r2', '2026-11-29-to-2026-12-05-r3']);
  const c = await x.read('stLastWeek');
  same([c.d.CPC, c.err, c.d.SP.from], [{ rows: [{ old: 2 }], stale: true }, { CPC: 'Amazon could not build it: stand-in failure' }, LW[0]]);
});

test('by hand before it is switched on: a side run after Apps Script\'s dec pass writes side_ copies only', async () => {
  const x = setup();
  const out: string[] = [];
  const run = (args: string[]) => adsByHand(x.t.services, args, { out: l => out.push(l) }, { now: x.t.clock.now, log: x.t.log });
  same(await run(['periods', '--until-done']), 0);
  assert.match(out[0]!, /^periods: SIDE RUN — writes side_ copies only .* Not live: not in MIRROR_SKIP: stLastWeek, tgtLastWeek, plcLastWeek, stMonth, tgtMonth, plcMonth\.$/);
  assert.match(out.at(-2)!, /pass of 2026-12-08: done · 12 window\(s\) in of 12 · last week 2026-11-29 – 2026-12-05 · this month 2026-12-01 – 2026-12-07/);
  for (const n of NAMES) same([await x.read(n), Object.keys((await x.read('side_' + n)).d)], [null, ['SP', 'CPC']]);
  // Apps Script's dec pass not done: refused, nothing asked at Amazon
  const y = setup();
  y.amazon.appsCaches.plcRecent.at = '2026-12-07 15:40';
  const said: string[] = [];
  same(await adsByHand(y.t.services, ['periods'], { out: l => said.push(l) }, { now: y.t.clock.now, log: y.t.log }), 2);
  assert.match(said.at(-1)!, /^Refused: Apps Script's dec pass for 2026-12-08 is not done yet/);
  same(y.amazon.adsAsked.length, 0);
});

test('a timer of its own: off until its six names are in MIRROR_SKIP, and neither it nor windows waits for the other\'s names; the docs give the names', () => {
  same([...PERIODS_CACHES], NAMES);
  same([PERIODS_TIMER.name, PERIODS_TIMER.stateKey, PERIODS_TIMER.schedule, PERIODS_TIMER.writes], ['periods', 'PERIODS_STATE', { everyMinutes: 10 }, NAMES]);
  same(ADS_TIMERS.filter(t => t !== PERIODS_TIMER && t.writes.some(n => NAMES.includes(n))).map(t => t.name), []);
  same(NAMES.filter(n => (ADS_TABS as readonly string[]).includes(n) || PPC_FROM_AMAZON.includes(n) || WINDOWS_CACHES.includes(n)), []);
  same(liveCheck(PERIODS_TIMER.writes, NAMES.slice(1), PERIODS_TIMER.waiting([])).missing, ['stLastWeek']);
  same([liveCheck(WINDOWS_TIMER.writes, [...WINDOWS_CACHES], []).live, liveCheck(PERIODS_TIMER.writes, [...WINDOWS_CACHES], []).live], [true, false]);
  const planned = (skip: string[]) => {
    const t = timers13(new Amazon13(), { env: { MIRROR_SKIP: skip.join(',') } });
    const sch = new Scheduler({ runner: t.services.runner, tz: 'Asia/Kolkata', timersOn: true, mirrorSkip: skip,
      logger: { info: () => undefined }, now: () => new Date(T0), setTimer: () => 1, clearTimer: () => undefined });
    sch.start(moduleJobs(t.services).jobs);
    return [...sch.planned.keys()].filter(k => ['dec', 'windows', 'periods', 'budgets'].includes(k));
  };
  same([planned([]), planned([...WINDOWS_CACHES]), planned(NAMES), planned([...WINDOWS_CACHES, ...NAMES])], [[], ['windows'], ['periods'], ['windows', 'periods']]);
  same(ADS_REPORT_TYPES_READ.filter(r => /periods: /.test(r.by)).map(r => r.type), ['spSearchTerm', 'spTargeting', 'spCampaigns']);
  const text = (p: string) => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
  assert.ok(text('docs/fill-listing.md').includes(NAMES.join(',')));
  for (const n of NAMES) assert.ok(text('CLAUDE.md').includes('`' + n + '`'), 'CLAUDE.md names ' + n);
});
