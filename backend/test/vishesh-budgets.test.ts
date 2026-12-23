/* The nightly save of every campaign's budget and spend (modules/ads/timers/budgets.ts, 23 Dec 2026, Vishesh): adBudgets, which the
 * Budgets page and the Overview's Out of budget card read. Side runs by hand and live ticks, with the stand-in Amazon and a fake
 * clock (test/ads-13-standin.ts, unchanged). No real Amazon, Apps Script, database or mail. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ADS_REPORT_TYPES_READ, isAdsWrite } from '../src/core/amazon/writes.ts';
import { ADS_TABS, storeOf } from '../src/core/gas/cache-doc.ts';
import { liveCheck } from '../src/core/jobs/live.ts';
import { Scheduler } from '../src/core/jobs/scheduler.ts';
import { moduleJobs } from '../src/modules/index.ts';
import { adsByHand } from '../src/modules/ads/timers/by-hand.ts';
import { BUD_KEEP, budFold_, budReset, budState_, budTick } from '../src/modules/ads/timers/budgets.ts';
import { ADS_TIMERS, BUDGETS_TIMER } from '../src/modules/ads/timers/jobs.ts';
import { BUDGETS_CACHES, PPC_FROM_AMAZON, ppcMirrorSkipLine } from '../src/modules/ads/timers/ppc-from-amazon.ts';
import { same } from './ads-standin.ts';
import { Amazon13, MIN, T0, timers13, type AdsAsk, type J } from './ads-13-standin.ts';

const DEC_NAMES = ['stSettled', 'stRecent', 'tgtSettled', 'tgtRecent', 'plcSettled', 'plcRecent'];
// 18:30 in India on 8 Dec = 05:00 PT on 8 Dec: yesterday is 7 Dec
const AT = '2026-12-08T13:00:00Z';
const add = (day: string, n: number) => new Date(Date.parse(day + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10);
const daysOf = (a: string, z: string) => { const out: string[] = []; for (let x = a; x <= z; x = add(x, 1)) out.push(x); return out; };

/** Every day of the report: C1 spends $9.50 (CPC twice that) of the budget Amazon has now; C2 only on the first day. */
const budget = { now: 10 };
function rowsOf(a: AdsAsk): J[] {
  const n = a.brand === 'SP' ? 1 : 2;
  const c1 = { campaignId: 'C1', campaignName: 'Runner', campaignStatus: 'ENABLED', campaignBudgetAmount: budget.now * n };
  return [...daysOf(a.start, a.end).map(date => ({ ...c1, date, cost: 9.5 * n })),
    { campaignId: 'C2', campaignName: 'Napkins', campaignStatus: 'PAUSED', campaignBudgetAmount: 5, date: a.start, cost: 1.25 }];
}

function setup(o: { live?: boolean; at?: string } = {}) {
  const amazon = new Amazon13();
  budget.now = 10;
  amazon.adsRows = rowsOf;
  for (const n of DEC_NAMES) amazon.appsCaches[n] = { v: 1, at: '2026-12-08 15:20', d: {}, err: {} };
  const t = timers13(amazon, o.live ? { env: { MIRROR_SKIP: 'adBudgets' } } : {});
  t.clock.set(o.at ?? AT);
  const d = t.deps(!o.live);
  const ticks = async (max = 12) => {
    for (let n = 1; n <= max; n++) {
      await budTick(d);
      if ((await budState_(d)).phase === 'done') return n;
      t.clock.t += 10 * MIN;
    }
    return max;
  };
  const read = async (n = 'adBudgets') => (await t.services.cacheDocs!.read(storeOf(n), n)) as J;
  return { amazon, t, d, ticks, read };
}

test('the first pass: one report a brand, 31 days by campaign and day, reads only; the budget is written for the newest day alone', async () => {
  const x = setup({ live: true });
  same(await x.ticks(), 2);                                                        // asked, then in
  same(x.amazon.adsAsked.map(a => [a.name, a.type, a.timeUnit, a.start, a.end]), ['SP', 'CPC'].map(b =>
    ['bud-' + b + '-2026-11-07-to-2026-12-07', 'spCampaigns', 'DAILY', '2026-11-07', '2026-12-07']));
  same(x.amazon.adsAsked[0]!.columns, ['date', 'campaignId', 'campaignName', 'campaignStatus', 'campaignBudgetAmount', 'cost']);
  assert.ok(x.amazon.calls.filter(c => c.api === 'ads').every(c => !isAdsWrite(c.method, c.path)));
  const c = await x.read();
  same([c.v, c.err, Object.keys(c.d)], [1, {}, ['SP', 'CPC']]);
  const p = c.d.SP;
  same([p.from, p.to, p.days.length, p.days[0], p.days[30]], ['2026-11-07', '2026-12-07', 31, '2026-11-07', '2026-12-07']);
  same(p.cp.C1.slice(0, 3), ['Runner', 'ENABLED', 10]);
  same([p.cp.C1[3], p.cp.C1[4]], [Array(31).fill(9.5), [...Array(30).fill(null), 10]]);
  same([p.cp.C2[1], p.cp.C2[3][0], p.cp.C2[3][1], p.cp.C2[4]], ['PAUSED', 1.25, 0, [...Array(30).fill(null), 5]]);   // no row that day: $0, and Amazon's budget of tonight
  same([c.d.CPC.cp.C1[2], c.d.CPC.cp.C1[3][0]], [20, 19]);
  same(x.t.services.mail.sentCount, { logged: 0, sent: 0 });
});

test('the next nights: the last 7 days again; a budget changed at Amazon is tonight\'s, last night\'s stays as it was', async () => {
  const x = setup({ live: true });
  await x.ticks();
  for (const [day, now] of [['09', 10], ['10', 25]] as const) {
    x.t.clock.set('2026-12-' + day + 'T13:00:00Z');
    budget.now = now;
    await x.ticks();
  }
  same(x.amazon.adsAsked.filter(a => a.brand === 'SP').slice(1).map(a => [a.start, a.end]), [['2026-12-02', '2026-12-08'], ['2026-12-03', '2026-12-09']]);
  const p = (await x.read()).d.SP;
  same([p.days.length, p.to, p.cp.C1[2], p.cp.C1[4].slice(-4)], [33, '2026-12-09', 25, [null, 10, 10, 25]]);
  same(p.cp.C1[3].slice(-9), Array(9).fill(9.5));                                   // read again, never added twice
});

test('nights that were missed: their spend is read, their budgets stay unknown', async () => {
  const x = setup({ live: true });
  await x.ticks();
  x.t.clock.set('2026-12-20T13:00:00Z');
  await x.ticks();
  same(x.amazon.adsAsked.at(-1)!.start, '2026-12-08');                              // from the day after the last one held
  const p = (await x.read()).d.SP;
  same([p.to, p.days.length], ['2026-12-19', 43]);
  same(p.cp.C1[4].slice(-13), [10, ...Array(11).fill(null), 10]);
});

test('the fold: restated spend replaces, a day not in yet is not $0, 62 days are kept, a campaign long gone is let go', () => {
  const row = (date: string, cost: number, o: J = {}) => ({ date, campaignId: 'A', campaignName: 'A', campaignStatus: 'enabled', campaignBudgetAmount: 10, cost, ...o });
  let p = budFold_(null, [row('2026-12-01', 5), row('2026-12-02', 6)], '2026-12-01', 'x')!;
  same([p.days, p.cp.A], [['2026-12-01', '2026-12-02'], ['A', 'ENABLED', 10, [5, 6], [null, 10]]]);
  // the report was asked up to 4 Dec, but Amazon has no row after the 3rd: the 4th is not written
  p = budFold_(p, [row('2026-12-02', 5.5), row('2026-12-03', 2.25), row('2026-12-03', 2)], '2026-12-02', 'y')!;
  same([p.to, p.cp.A[3], p.cp.A[4]], ['2026-12-03', [5, 5.5, 4.25], [null, 10, 10]]);
  // the same night run again with another budget: what was written first stays
  same(budFold_(p, [row('2026-12-03', 4.25, { campaignBudgetAmount: 99 })], '2026-12-02', 'z')!.cp.A[4], [null, 10, 10]);
  assert.equal(budFold_(p, [], '2026-12-02', 'z'), null);                           // an empty report is not believed
  let q: J = p;
  for (let i = 1; i <= 70; i++) q = budFold_(q, [row(add('2026-12-03', i), 1, { campaignId: 'B', campaignName: 'B' })], add('2026-12-03', i), 'w');
  same([q.days.length, Object.keys(q.cp), q.cp.B[3].length, q.cp.B[4].length], [BUD_KEEP, ['B'], BUD_KEEP, BUD_KEEP]);
});

test('when: nothing before 18:00, once a day, again the next day; --reset asks for a fresh one', async () => {
  const x = setup({ live: true, at: '2026-12-08T12:20:00Z' });                      // 17:50 in India
  same((await budTick(x.d)).details!.note, 'budgets: nothing to do (idle).');
  same(x.amazon.calls.length, 0);
  x.t.clock.set('2026-12-08T12:30:00Z');                                            // 18:00
  await x.ticks();
  same([x.amazon.adsAsked.length, (await budTick(x.d)).details!.note], [2, 'budgets: nothing to do (done).']);
  same((await budReset(x.d)).reset, true);
  await x.ticks();
  same(x.amazon.adsAsked.at(-1)!.end, '2026-12-07');
  x.t.clock.set('2026-12-09T12:30:00Z');
  await budTick(x.d);
  same(x.amazon.adsAsked.at(-1)!.end, '2026-12-08');
});

test('a brand that fails three times keeps its last copy (stale, with the reason); the other is new; "slow down" uses no try', async () => {
  const x = setup({ live: true });
  await x.ticks();
  x.t.clock.set('2026-12-09T13:00:00Z');
  x.amazon.adsStatus = a => (a.brand === 'CPC' ? 'FAILED' : 'COMPLETED');
  let slow = true;
  x.amazon.adsCreate = () => (slow ? { status: 429, json: { code: '429', details: 'Too Many Requests' } } : undefined);
  await budTick(x.d);
  let st = await budState_(x.d);
  same([x.amazon.adsAsked.length, st.jobs.map((j: J) => [j.st, j.t || 0])], [2, [['new', 0], ['new', 0]]]);
  assert.match(st.errors.at(-1), /Amazon asked us to slow down — next tick$/);
  slow = false;
  await x.ticks();
  st = await budState_(x.d);
  same([st.phase, st.jobs.map((j: J) => j.b + ' ' + j.st)], ['done', ['SP done', 'CPC gave']]);
  same(x.amazon.adsAsked.filter(a => a.brand === 'CPC').slice(1).map(a => a.name.replace(/^.*-to-/, '')), ['2026-12-08', '2026-12-08-r2', '2026-12-08-r3']);
  const c = await x.read();
  same([c.err, c.d.CPC.stale, c.d.CPC.to, c.d.SP.stale, c.d.SP.to], [{ CPC: 'Amazon could not build it: stand-in failure' }, true, '2026-12-07', undefined, '2026-12-08']);
  // the next good night clears it
  x.amazon.adsStatus = () => 'COMPLETED';
  x.t.clock.set('2026-12-10T13:00:00Z');
  await x.ticks();
  const n = await x.read();
  same([n.err, n.d.CPC.stale, n.d.CPC.to], [{}, undefined, '2026-12-09']);
});

test('an empty report, or one not ready after 6 hours: the last copy stays', async () => {
  const x = setup({ live: true });
  await x.ticks();
  x.t.clock.set('2026-12-09T13:00:00Z');
  x.amazon.adsRows = a => (a.brand === 'SP' ? [] : rowsOf(a));
  x.amazon.adsStatus = a => (a.brand === 'CPC' ? 'PENDING' : 'COMPLETED');
  await x.ticks(8);
  same((await budState_(x.d)).jobs.map((j: J) => [j.b, j.st]), [['SP', 'gave'], ['CPC', 'asked']]);
  x.t.clock.t += 6 * 60 * MIN;
  await budTick(x.d);
  const c = await x.read();
  same([c.err, c.d.SP.to, c.d.CPC.to], [{ SP: 'Amazon\'s report held no campaign', CPC: 'not ready after 6 h — this brand keeps its last good copy' }, '2026-12-07', '2026-12-07']);
});

test('by hand before it is switched on: a side run after Apps Script\'s dec pass writes the side_ copy only', async () => {
  const x = setup();
  const out: string[] = [];
  same(await adsByHand(x.t.services, ['budgets', '--until-done'], { out: l => out.push(l) }, { now: x.t.clock.now, log: x.t.log }), 0);
  assert.match(out[0]!, /^budgets: SIDE RUN — writes side_ copies only .* Not live: not in MIRROR_SKIP: adBudgets\.$/);
  assert.match(out.at(-2)!, /pass of 2026-12-08: done · 2 brand\(s\) in of 2 · SP 2026-11-07 – 2026-12-07/);
  same([await x.read(), Object.keys((await x.read('side_adBudgets')).d)], [null, ['SP', 'CPC']]);
});

test('off until adBudgets is in MIRROR_SKIP; no other timer, and no cache the mirror copies, has that name; the docs give it', () => {
  same([...BUDGETS_CACHES], ['adBudgets']);
  same(ADS_TIMERS.filter(t => t !== BUDGETS_TIMER && t.writes.includes('adBudgets')).map(t => t.name), []);
  same([(ADS_TABS as readonly string[]).includes('adBudgets'), PPC_FROM_AMAZON.includes('adBudgets')], [false, false]);
  same(liveCheck(BUDGETS_TIMER.writes, [], BUDGETS_TIMER.waiting([])).missing, ['adBudgets']);
  const planned = (skip: string[]) => {
    const t = timers13(new Amazon13(), { env: { MIRROR_SKIP: skip.join(',') } });
    const sch = new Scheduler({ runner: t.services.runner, tz: 'Asia/Kolkata', timersOn: true, mirrorSkip: skip,
      logger: { info: () => undefined }, now: () => new Date(T0), setTimer: () => 1, clearTimer: () => undefined });
    sch.start(moduleJobs(t.services).jobs);
    return [...sch.planned.keys()].filter(k => ['nightly', 'v2', 'match', 'ent', 'dec', 'windows', 'budgets'].includes(k));
  };
  const all = ppcMirrorSkipLine(3).slice('MIRROR_SKIP='.length).split(',');
  same([planned([]), planned(all).includes('budgets'), planned(['adBudgets'])], [[], false, ['budgets']]);
  assert.match(ADS_REPORT_TYPES_READ.find(r => r.type === 'spCampaigns')!.by, /budgets: adBudgets/);
  const text = (p: string) => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
  assert.match(text('docs/fill-listing.md'), /MIRROR_SKIP=\.\*\/&,adBudgets\//);
  assert.ok(text('CLAUDE.md').includes('`adBudgets`'));
});
