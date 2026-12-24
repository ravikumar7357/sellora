/* The 14- and 60-day windows (modules/ads/timers/windows.ts, 22 Dec 2026, Vishesh): stD14 … plcD60, the caches behind the
 * "14 days" and "60 days" chips. Side runs by hand and live ticks, with the stand-in Amazon and a fake clock
 * (test/ads-13-standin.ts, unchanged). No real Amazon, Apps Script, database or mail. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ADS_REPORT_TYPES_READ, isAdsWrite } from '../src/core/amazon/writes.ts';
import { ADS_TABS, storeOf } from '../src/core/gas/cache-doc.ts';
import { liveCheck } from '../src/core/jobs/live.ts';
import { Scheduler } from '../src/core/jobs/scheduler.ts';
import { moduleJobs } from '../src/modules/index.ts';
import { adsByHand } from '../src/modules/ads/timers/by-hand.ts';
import { ADS_TIMERS, WINDOWS_TIMER } from '../src/modules/ads/timers/jobs.ts';
import { PPC_FROM_AMAZON, WINDOWS_CACHES, ppcMirrorSkipLine } from '../src/modules/ads/timers/ppc-from-amazon.ts';
import { WIN_ASKS, winReset, winState_, winTick } from '../src/modules/ads/timers/windows.ts';
import { same } from './ads-standin.ts';
import { Amazon13, MIN, T0, timers13, type AdsAsk, type J } from './ads-13-standin.ts';

const NAMES = ['stD14', 'stD60', 'tgtD14', 'tgtD60', 'plcD14', 'plcD60'];
const DEC_NAMES = ['stSettled', 'stRecent', 'tgtSettled', 'tgtRecent', 'plcSettled', 'plcRecent'];
// 18:00 in India on 8 Dec = 04:30 PT on 8 Dec: yesterday is 7 Dec
const AT = '2026-12-08T12:30:00Z';
const D14 = ['2026-11-24', '2026-12-07'], NEW30 = ['2026-11-08', '2026-12-07'], OLD30 = ['2026-10-09', '2026-11-07'];

/** Every report holds one term / target / placement of its own brand with 2 clicks and $1; the older half of the 60 days also
 *  has one the newer half does not, and calls the campaign by its old name. CPC's figures are twice Ridhi's. */
function rowsOf(a: AdsAsk): J[] {
  const n = a.brand === 'SP' ? 1 : 2, old = a.end === OLD30[1];
  const g = { campaignId: 'C1', campaignName: old ? 'Old name' : 'New name', adGroupId: 'G1', adGroupName: 'Group' };
  const f = { impressions: 10 * n, clicks: 2 * n, cost: 1.005 * n, purchases7d: 0, sales7d: 0 };
  if (a.type === 'spSearchTerm') {
    return [{ ...g, searchTerm: old ? 'Soft Pillow' : 'soft pillow', keyword: 'pillow', matchType: 'BROAD', ...f },
      ...(old ? [{ ...g, searchTerm: 'october term', keyword: 'pillow', matchType: 'BROAD', ...f, purchases7d: 1, sales7d: 20 }] : [])];
  }
  if (a.type === 'spTargeting') return [{ ...g, keyword: 'pillow', targeting: 'pillow', matchType: 'BROAD', ...f }];
  return [{ campaignId: 'C1', campaignName: g.campaignName, placementClassification: 'Top of Search on-Amazon', ...f }];
}

function setup(o: { live?: boolean; at?: string } = {}) {
  const amazon = new Amazon13();
  amazon.adsRows = rowsOf;
  for (const n of DEC_NAMES) amazon.appsCaches[n] = { v: 1, at: '2026-12-08 15:20', d: {}, err: {} };
  const t = timers13(amazon, o.live ? { env: { MIRROR_SKIP: NAMES.join(',') } } : {});
  t.clock.set(o.at ?? AT);
  const d = t.deps(!o.live);
  const ticks = async (max = 12) => {
    for (let n = 1; n <= max; n++) {
      await winTick(d);
      if ((await winState_(d)).phase === 'done') return n;
      t.clock.t += 10 * MIN;
    }
    return max;
  };
  const read = async (n: string) => (await t.services.cacheDocs!.read(storeOf(n), n)) as J;
  return { amazon, t, d, ticks, read };
}
const span = (a: AdsAsk) => [a.start, a.end];

test('a live pass: six caches, both brands; 14 days = the last 14 to yesterday, 60 days = two 30-day reports added up; reads only', async () => {
  const x = setup({ live: true });
  same(await x.ticks(), 4);                                                        // 6 + 6 + 6 asks, then the last are in
  // 18 reports: 3 kinds × 2 brands × (one for 14 days + two for 60); SUMMARY; never more than 31 days; the 14 days first
  same(x.amazon.adsAsked.length, 18);
  same(x.amazon.adsAsked.slice(0, 6).map(a => a.name), ['stD14-SP', 'stD14-CPC', 'tgtD14-SP', 'tgtD14-CPC', 'plcD14-SP', 'plcD14-CPC'].map(n => 'win-' + n + '-2026-11-24-to-2026-12-07'));
  assert.ok(x.amazon.adsAsked.slice(0, 6).every(a => span(a).join() === D14.join()));
  for (const [kind, type] of [['st', 'spSearchTerm'], ['tgt', 'spTargeting'], ['plc', 'spCampaigns']] as const) {
    for (const b of ['SP', 'CPC']) {
      const asked = x.amazon.adsAsked.filter(a => a.name.startsWith('win-' + kind + 'D60-' + b + '-'));
      same(asked.map(span), [NEW30, OLD30]);
      assert.ok(asked.every(a => a.type === type && a.timeUnit === 'SUMMARY'));
    }
  }
  assert.ok(x.amazon.adsAsked.every(a => (Date.parse(a.end) - Date.parse(a.start)) / 86400000 + 1 <= 31));
  assert.ok(x.amazon.calls.filter(c => c.api === 'ads').every(c => !isAdsWrite(c.method, c.path)));
  // 14 days: one report. 2 clicks, no order: under the 3 clicks kept (as stSettled), so only counted for Ridhi
  const st14 = await x.read('stD14');
  same([st14.from, st14.to, st14.err, st14.cols], [...D14, {}, 'all']);
  same([st14.d.SP.rows, st14.d.SP.dropped, st14.d.SP.dropSpend], [[], 1, 1]);
  same(st14.d.CPC.rows.map((r: J) => [r.t, r.c, r.sp]), [['soft pillow', 4, 2.01]]);
  // 60 days: the halves added up BEFORE the cut (2 + 2 clicks: kept), a term only in the older half too, the newest campaign name
  const st60 = await x.read('stD60');
  same([st60.d.SP.from, st60.d.SP.to], ['2026-10-09', '2026-12-07']);
  same(st60.d.SP.rows.map((r: J) => [r.t, r.i, r.c, r.sp, r.o, r.s]), [['soft pillow', 20, 4, 2.01, 0, 0], ['october term', 10, 2, 1, 1, 20]]);
  same([st60.d.SP.names.C1, Array.isArray(st60.d.SP.grams)], ['New name', true]);
  same((await x.read('tgtD60')).d.CPC.rows.map((r: J) => [r.t, r.c, r.sp]), [['pillow', 8, 4.02]]);
  same((await x.read('plcD60')).d.SP.rows, [{ cid: 'C1', cn: 'New name', p: 'Top of Search on-Amazon', i: 20, c: 4, sp: 2.01, o: 0, s: 0 }]);
  same(x.t.services.jobMail.sentCount, { logged: 0, sent: 0 });
});

test('when: nothing before 17:00, a pass at the first tick after, nothing once done, again the next day; --reset asks for a fresh one; at most 6 new reports a tick', async () => {
  const x = setup({ live: true, at: '2026-12-08T11:20:00Z' });                      // 16:50 in India
  same((await winTick(x.d)).details!.note, 'windows: nothing to do (idle).');
  same(x.amazon.calls.length, 0);
  x.t.clock.set('2026-12-08T11:30:00Z');                                            // 17:00
  const perTick: number[] = [];
  for (let was = 0; (await winState_(x.d)).phase !== 'done';) {
    await winTick(x.d);
    perTick.push(x.amazon.adsAsked.length - was);
    was = x.amazon.adsAsked.length;
    x.t.clock.t += 10 * MIN;
  }
  same(Math.max(...perTick), WIN_ASKS);
  same([perTick.reduce((a, b) => a + b, 0), (await winTick(x.d)).details!.note], [18, 'windows: nothing to do (done).']);
  same([(await winReset(x.d)).reset, await x.ticks() > 1, x.amazon.adsAsked.length], [true, true, 18]);   // the same names: Amazon's 425 hands back the same reports
  x.t.clock.set('2026-12-09T11:30:00Z');
  await winTick(x.d);
  same(x.amazon.adsAsked.at(-1)!.end, '2026-12-08');                                // the next day's windows moved on a day
});

test('a failing half: only it is asked again (-r2, -r3), then given up: that brand keeps its last copy (stale, with the reason), the other is new', async () => {
  const x = setup({ live: true });
  const old = { v: 1, at: '2026-12-07 17:40', from: 'x', to: 'y', err: {}, d: { SP: { rows: [{ old: 1 }] }, CPC: { rows: [{ old: 2 }] } } };
  await x.t.services.cacheDocs!.write('main', 'stD60', old);
  x.amazon.adsStatus = a => (a.name.startsWith('win-stD60-CPC-' + OLD30[0]) ? 'FAILED' : 'COMPLETED');
  let r = await winTick(x.d);
  for (let n = 0; n < 12 && (await winState_(x.d)).phase !== 'done'; n++) { assert.equal(r.failedParts, undefined); x.t.clock.t += 10 * MIN; r = await winTick(x.d); }
  same(r.failedParts, ['CPC stD60 2026-10-09…2026-12-07 (try 3): Amazon could not build it: stand-in failure']);      // told in a mail, once (core/jobs/job-mails.ts)
  assert.equal((await winTick(x.d)).failedParts, undefined);
  same(x.amazon.adsAsked.filter(a => a.name.startsWith('win-stD60-CPC')).map(a => a.name.replace('win-stD60-CPC-', '')),
    ['2026-11-08-to-2026-12-07', '2026-10-09-to-2026-11-07', '2026-10-09-to-2026-11-07-r2', '2026-10-09-to-2026-11-07-r3']);
  const c = await x.read('stD60');
  same([c.d.CPC, c.err], [{ rows: [{ old: 2 }], stale: true }, { CPC: 'Amazon could not build it: stand-in failure' }]);
  same([c.d.SP.from, c.d.SP.rows.length], ['2026-10-09', 2]);
  const st = await winState_(x.d);
  same([st.phase, st.doneN, st.jobs.filter((j: J) => j.st === 'gave').map((j: J) => j.b + ' ' + j.k)], ['done', 11, ['CPC stD60']]);
});

test('Amazon says "slow down": the tick ends there, no try is used up, the next tick goes on; not ready after 6 hours: given up', async () => {
  const x = setup({ live: true });
  let slow = true;
  x.amazon.adsCreate = a => (slow && a.name.startsWith('win-tgtD14-SP') ? { status: 429, json: { code: '429', details: 'Too Many Requests' } } : undefined);
  x.amazon.adsStatus = a => (a.name.startsWith('win-plcD60-SP') ? 'PENDING' : 'COMPLETED');
  await winTick(x.d);
  let st = await winState_(x.d);
  same([x.amazon.adsAsked.length, st.jobs.find((j: J) => j.k === 'tgtD14' && j.b === 'SP').st, st.errors.length], [2, 'new', 1]);
  assert.match(st.errors[0], /SP tgtD14 .*: Amazon asked us to slow down — next tick$/);
  slow = false;
  for (let i = 0; i < 6; i++) { x.t.clock.t += 10 * MIN; await winTick(x.d); }
  st = await winState_(x.d);
  same(st.jobs.filter((j: J) => j.st !== 'done').map((j: J) => [j.b, j.k, j.st, j.t]), [['SP', 'plcD60', 'asked', 1]]);
  x.t.clock.t += 6 * 60 * MIN;
  await winTick(x.d);
  st = await winState_(x.d);
  same([st.phase, st.jobs.find((j: J) => j.k === 'plcD60' && j.b === 'SP').m], ['done', 'not ready after 6 h — this brand keeps its last good copy']);
  same(Object.keys((await x.read('plcD60')).d), ['CPC']);                           // no copy before: nothing made up for Ridhi
});

test('Amazon refuses an optional column: asked once more without them, and from then on', async () => {
  const x = setup({ live: true });
  x.amazon.adsCreate = a => (a.columns.includes('keywordId') ? { status: 400, json: { code: '400', details: 'Invalid column: keywordId' } } : undefined);
  await x.ticks();
  same([x.amazon.adsAsked.length, x.amazon.adsAsked.slice(1).every(a => /-b$/.test(a.name) && !a.columns.includes('keywordId'))], [18, true]);
  assert.match((await x.read('stD14')).cols, /^without targeting, keywordId/);
});

test('by hand before it is switched on: a side run after Apps Script\'s dec pass writes side_ copies only', async () => {
  const x = setup();
  const out: string[] = [];
  const run = (args: string[]) => adsByHand(x.t.services, args, { out: l => out.push(l) }, { now: x.t.clock.now, log: x.t.log });
  same(await run(['windows', '--until-done']), 0);
  assert.match(out[0]!, /^windows: SIDE RUN — writes side_ copies only .* Not live: not in MIRROR_SKIP: stD14, stD60, tgtD14, tgtD60, plcD14, plcD60\.$/);
  assert.match(out.at(-2)!, /pass of 2026-12-08: done · 12 window\(s\) in of 12 · 14 days 2026-11-24 – 2026-12-07 · 60 days 2026-10-09 – 2026-12-07/);
  for (const n of NAMES) same([await x.read(n), Object.keys((await x.read('side_' + n)).d)], [null, ['SP', 'CPC']]);
  // Apps Script's dec pass not done: refused, nothing asked at Amazon
  const y = setup();
  y.amazon.appsCaches.plcRecent.at = '2026-12-07 15:40';
  const said: string[] = [];
  same(await adsByHand(y.t.services, ['windows'], { out: l => said.push(l) }, { now: y.t.clock.now, log: y.t.log }), 2);
  assert.match(said.at(-1)!, /^Refused: Apps Script's dec pass for 2026-12-08 is not done yet/);
  same(y.amazon.adsAsked.length, 0);
});

test('off until its six names are in MIRROR_SKIP; no other timer, and no cache the mirror copies, shares them; the docs give the names', () => {
  same([...WINDOWS_CACHES], NAMES);
  same(ADS_TIMERS.filter(t => t !== WINDOWS_TIMER && t.writes.some(n => NAMES.includes(n))).map(t => t.name), []);
  same(NAMES.filter(n => (ADS_TABS as readonly string[]).includes(n) || PPC_FROM_AMAZON.includes(n)), []);
  same(liveCheck(WINDOWS_TIMER.writes, NAMES.slice(1), WINDOWS_TIMER.waiting([])).missing, ['stD14']);
  const planned = (skip: string[]) => {
    const t = timers13(new Amazon13(), { env: { MIRROR_SKIP: skip.join(',') } });
    const sch = new Scheduler({ runner: t.services.runner, tz: 'Asia/Kolkata', timersOn: true, mirrorSkip: skip,
      logger: { info: () => undefined }, now: () => new Date(T0), setTimer: () => 1, clearTimer: () => undefined });
    sch.start(moduleJobs(t.services).jobs);
    return [...sch.planned.keys()].filter(k => ['nightly', 'v2', 'match', 'ent', 'dec', 'windows'].includes(k));
  };
  const all = ppcMirrorSkipLine(3).slice('MIRROR_SKIP='.length).split(',');
  same([planned([]), planned(all).includes('windows'), planned(NAMES)], [[], false, ['windows']]);
  same(ADS_REPORT_TYPES_READ.filter(r => /windows: /.test(r.by)).map(r => r.type), ['spSearchTerm', 'spTargeting', 'spCampaigns']);
  const text = (p: string) => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
  assert.ok(text('docs/fill-listing.md').includes(NAMES.join(',')));
  for (const n of NAMES) assert.ok(text('CLAUDE.md').includes('`' + n + '`'), 'CLAUDE.md names ' + n);
});
