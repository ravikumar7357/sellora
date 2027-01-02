/* Sales from Amazon, switch 1 (21 Dec 2026, Vishesh; docs/fill-listing.md "Sales from Amazon, step by step"): matchTick
 * split in two timers. matchbiz builds matchBiz (Business Reports by date: sales) and can go live on the test server once
 * matchBiz is in MIRROR_SKIP; match keeps matchAds (PPC) and stays waiting while the mirror copies it. The first-fill hold
 * (new): a scheduled matchbiz pass never starts a 2-year fill on the keys Apps Script also uses; --allow-first-fill does,
 * once. Stand-in Amazon and a fake clock (test/ads-13-standin.ts): no real Amazon, Apps Script, database or mail. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { liveCheck } from '../src/core/jobs/live.ts';
import { Scheduler } from '../src/core/jobs/scheduler.ts';
import { moduleJobs } from '../src/modules/index.ts';
import { adsByHand } from '../src/modules/ads/timers/by-hand.ts';
import { MATCH_BIZ_TIMER, MATCH_TIMER } from '../src/modules/ads/timers/jobs.ts';
import { MATCH_ADS_PART, MATCH_BIZ_PART, MATCH_WHOLE, ammState_, matchAllowFill, matchSummary, matchTick } from '../src/modules/ads/timers/match.ts';
import { SALES_FROM_AMAZON, SALES_MIRROR_SKIP_LINE } from '../src/modules/ads/timers/sales-from-amazon.ts';
import { LISTING_FROM_AMAZON, LISTING_MIRROR_SKIP_LINE } from '../src/modules/listing/timers/from-amazon.ts';
import { same } from './ads-standin.ts';
import { Amazon13, runsOf, T0, MIN, timers13, type AdsAsk, type J } from './ads-13-standin.ts';

const AT_15 = '2026-12-08T09:30:00Z';                 // 15:00 in India; yesterday (Pacific) = 7 Dec
const TODAY = '2026-12-08', YEST = '2026-12-07';
const SALES_SKIP = [...LISTING_FROM_AMAZON, 'matchBiz'].join(',');
const OLD_BIZ = () => ({ at: '2026-12-07 15:40', v: 1, upTo: { SP: '2026-12-06', CPC: '2026-12-06' }, cur: { SP: 'USD', CPC: 'USD' },
  d: { SP: { '2024-12-20': [1, 1, 1, 1, 1, 0, 0, 0], '2026-12-01': [9, 9, 9, 9, 9, 0, 0, 0] }, CPC: { '2024-12-20': [2, 2, 2, 2, 2, 0, 0, 0], '2026-12-01': [8, 8, 8, 8, 8, 0, 0, 0] } } });
const Z9 = [0, 0, 0, 0, 0, 0, 0, 0, 0];
const OLD_ADS = () => ({ at: '2026-12-07 15:40', v: 1,
  d: { SP: { '2026-10-01': { sp: [7, ...Z9], sb: [7, ...Z9.slice(1)], sd: [7, ...Z9.slice(1)] } },
    CPC: { '2026-10-01': { sp: [8, ...Z9], sb: [8, ...Z9.slice(1)], sd: [8, ...Z9.slice(1)] } } } });
const BIZ_SP = [100.5, 5, 4, 50, 70, 10, 1, 1], BIZ_CPC = [201, 10, 8, 100, 140, 20, 2, 2];
const adsRows = (a: AdsAsk): J[] => [{ date: a.end, campaignId: 'C1', impressions: 100, clicks: 10, cost: 1, spend: 1, sales7d: 2, purchases7d: 1,
  sales14d: 2, purchases14d: 1, sales30d: 2, purchases30d: 1, costType: 'CPC', sales: 2, purchases: 1, salesClicks: 2, purchasesClicks: 1 }];

async function setup(o: { env?: Record<string, string>; mirror?: boolean } = {}) {
  const amazon = new Amazon13();
  amazon.adsRows = adsRows;
  amazon.appsCaches.matchBiz = { ...OLD_BIZ(), at: '2026-12-08 14:20' };
  amazon.appsCaches.matchAds = { ...OLD_ADS(), at: '2026-12-08 14:25' };
  const t = timers13(amazon, { env: { MIRROR_SKIP: SALES_SKIP, ...(o.env ?? {}) } });
  t.clock.set(AT_15);
  if (o.mirror !== false) {
    await t.services.cacheDocs!.write('main', 'matchBiz', OLD_BIZ());
    await t.services.cacheDocs!.write('main', 'matchAds', OLD_ADS());
  }
  const run = async (args: string[], io: { stdin?: string } = {}) => {
    const out: string[] = [];
    const code = await adsByHand(t.services, args, { out: l => out.push(l), ...(io.stdin !== undefined ? { stdin: async () => io.stdin! } : {}) },
      { now: t.clock.now, log: t.log });
    return { code, out };
  };
  const d = t.deps(false);
  /** Live ticks of one part, 10 minutes apart, until its pass is done. */
  const ticks = async (part = MATCH_BIZ_PART, max = 12) => {
    let n = 0;
    for (; n < max; n++) {
      await matchTick(d, part);
      t.clock.t += 10 * MIN;
      if ((await ammState_(d, part)).phase === 'done') return n + 1;
    }
    return n;
  };
  return { amazon, t, d, run, ticks, docs: t.services.cacheDocs!, props: t.services.props! };
}

test('switch 1 line: the six listing names, then matchBiz; with it only matchbiz goes live (match keeps matchAds and waits); the doc names the same line', () => {
  same(SALES_FROM_AMAZON, ['matchBiz', 'daily', 'weekly', 'dailyAsin', 'v2_weekly', 'v2_dailyAsin']);   // switch 2's five: sales-nightlysales.test.ts
  same(SALES_MIRROR_SKIP_LINE, 'MIRROR_SKIP=lmMeta,lmAplus_SP,lmAplus_CPC,lmAplus_Mods_SP,lmAplus_Mods_CPC,kwScout,matchBiz');
  same(SALES_MIRROR_SKIP_LINE, LISTING_MIRROR_SKIP_LINE + ',matchBiz');
  same([MATCH_BIZ_TIMER.writes, MATCH_TIMER.writes], [['matchBiz'], ['matchAds']]);
  same(MATCH_BIZ_PART.caches.concat(MATCH_ADS_PART.caches), MATCH_WHOLE.caches);
  same([...MATCH_BIZ_PART.kinds, ...MATCH_ADS_PART.kinds], MATCH_WHOLE.kinds);
  const skip = SALES_MIRROR_SKIP_LINE.slice('MIRROR_SKIP='.length).split(',');
  same([liveCheck(MATCH_BIZ_TIMER.writes, skip, []).live, liveCheck(MATCH_TIMER.writes, skip, []).live], [true, false]);
  same(liveCheck(MATCH_TIMER.writes, skip, []).missing, ['matchAds']);
  // the listing-only line (19 Dec) keeps both waiting
  const listing = LISTING_MIRROR_SKIP_LINE.slice('MIRROR_SKIP='.length).split(',');
  same([liveCheck(MATCH_BIZ_TIMER.writes, listing, []).live, liveCheck(MATCH_TIMER.writes, listing, []).live], [false, false]);
  const doc = readFileSync(new URL('../../docs/fill-listing.md', import.meta.url), 'utf8');
  assert.ok(doc.includes(SALES_MIRROR_SKIP_LINE), 'docs/fill-listing.md names the switch 1 line');
  const runbook = readFileSync(new URL('../../docs/runbook.md', import.meta.url), 'utf8');
  assert.ok(runbook.includes('sellora adsjobs matchbiz --allow-first-fill'), 'docs/runbook.md names the first-fill command');
});

test('scheduler with TIMERS = 1: the listing-only line plans neither match part; the switch 1 line plans matchbiz (and lm, apm, kws), never match', async () => {
  const plannedWith = async (skip: string) => {
    const { t } = await setup({ env: { MIRROR_SKIP: skip } });
    const sch = new Scheduler({ runner: t.services.runner, tz: 'Asia/Kolkata', timersOn: true, mirrorSkip: skip.split(','),
      logger: { info: () => undefined }, now: () => new Date(T0), setTimer: () => 1, clearTimer: () => undefined });
    sch.start(moduleJobs(t.services).jobs);
    return [...sch.planned.keys()].filter(k => ['nightly', 'v2', 'match', 'matchbiz', 'ent', 'dec', 'live', 'lm', 'apm', 'kws'].includes(k));
  };
  same(await plannedWith(LISTING_FROM_AMAZON.join(',')), ['lm', 'apm', 'kws']);
  same(await plannedWith(SALES_SKIP), ['matchbiz', 'lm', 'apm', 'kws']);
});

test('matchbiz live (both brands): a 62-day refresh on top of the mirror\'s matchBiz, into MATCH_BIZ_STATE; matchAds, MATCH_STATE and the ad reports untouched', async () => {
  const { amazon, t, ticks, docs, props, run } = await setup();
  same(await ticks(), 2);
  const st = await ammState_(t.deps(false), MATCH_BIZ_PART);
  same([st.day, st.phase, st.doneN, st.jobs, st.plannedFill, st.held, st.filled['SP|biz'], st.filled['CPC|biz']], [TODAY, 'done', 2, [], false, undefined, 1, 1]);
  const biz = await docs.read('main', 'matchBiz') as J;
  same([biz.upTo, biz.d.SP['2024-12-20'], biz.d.SP['2026-12-01'], biz.d.CPC['2026-12-01']], [{ SP: YEST, CPC: YEST }, [1, 1, 1, 1, 1, 0, 0, 0], BIZ_SP, BIZ_CPC]);
  same(await docs.read('main', 'matchAds'), OLD_ADS());
  same([await docs.read('main', 'side_matchBiz'), await props.getProperty('MATCH_STATE')], [null, null]);
  same(amazon.bizAsked.map(a => [a.brand, a.start, a.end]), [['SP', '2026-10-06', TODAY], ['CPC', '2026-10-06', TODAY]]);
  same(amazon.adsAsked, []);
  same(t.services.jobMail.sentCount, { logged: 0, sent: 0 });
  // by hand: LIVE (matchBiz in MIRROR_SKIP), the real state; before 14:00 the next day nothing happens
  t.clock.set('2026-12-09T08:20:00Z');
  const r = await run(['matchbiz']);
  same(r.out, ['matchbiz: LIVE — every cache it writes is in MIRROR_SKIP; this writes the REAL caches.',
    'tick 1: ok · pass day 2026-12-08 · phase done · finished 2026-12-08 15:10 · to get 0 · collected 2 · first fill Ridhi biz ✓ | CPC biz ✓ · match: nothing to do (done).']);
  same(runsOf(t.jobLog).map(x => x.job), ['matchbiz']);
});

test('match (the ads part) on its own: SP, SB, SD only into MATCH_STATE; matchBiz and MATCH_BIZ_STATE untouched', async () => {
  const { amazon, t, ticks, docs, props } = await setup({ env: { MIRROR_SKIP: 'matchAds' } });
  same(await ticks(MATCH_ADS_PART), 2);
  const st = await ammState_(t.deps(false), MATCH_ADS_PART);
  same([st.phase, st.doneN], ['done', 12]);
  same(await docs.read('main', 'matchBiz'), OLD_BIZ());
  assert.equal((await docs.read('main', 'matchAds') as J).at, '2026-12-08 15:10');
  same([amazon.bizAsked.length, amazon.adsAsked.length, await props.getProperty('MATCH_BIZ_STATE')], [0, 12, null]);
});

test('switch day: Apps Script\'s MATCH_STATE pasted with jobs of every kind — each part drops the other\'s jobs, so match never writes matchBiz', async () => {
  const { amazon, t, d, docs, run } = await setup({ env: { MIRROR_SKIP: 'matchBiz,matchAds' } });
  const job = (k: string, b: string) => ({ k, b, s: '2026-10-07', e: YEST, st: 'new', fill: 0 });
  const pasted = JSON.stringify({ day: TODAY, phase: 'run', startedAt: '2026-12-08 14:05', doneN: 0, errors: [],
    filled: { 'SP|biz': 1, 'CPC|biz': 1, 'SP|sp': 1, 'CPC|sp': 1, 'SP|sb': 1, 'CPC|sb': 1, 'SP|sd': 1, 'CPC|sd': 1 },
    jobs: [job('biz', 'SP'), job('sp', 'SP'), job('biz', 'CPC'), job('sd', 'CPC')] });
  let r = await run(['state:copy', 'MATCH_STATE', '--force'], { stdin: pasted });
  assert.match(r.out[0]!, /^Saved MATCH_STATE /);
  await matchTick(d, MATCH_ADS_PART);
  let st = await ammState_(d, MATCH_ADS_PART);
  same(st.jobs.map((j: J) => j.b + '|' + j.k), ['SP|sp', 'CPC|sd']);
  assert.ok(t.logs.some(l => l.msg === 'match: dropped 2 report(s) of another timer from its state (biz).'));
  same(amazon.bizAsked, []);
  t.clock.t += 10 * MIN;
  await matchTick(d, MATCH_ADS_PART);
  same(await docs.read('main', 'matchBiz'), OLD_BIZ());
  // the same paste under matchbiz's name keeps only its biz jobs
  r = await run(['state:copy', 'MATCH_BIZ_STATE', '--force'], { stdin: pasted });
  assert.match(r.out[0]!, /^Saved MATCH_BIZ_STATE .* first fill Ridhi biz ✓ \| CPC biz ✓$/);
  const asked = amazon.adsAsked.length;
  await matchTick(d, MATCH_BIZ_PART);
  st = await ammState_(d, MATCH_BIZ_PART);
  same(st.jobs.map((j: J) => j.b + '|' + j.k), ['SP|biz', 'CPC|biz']);
  same([amazon.adsAsked.length - asked, amazon.bizAsked.length], [0, 2]);
});

test('first-fill hold: no matchBiz to start from — a scheduled pass reads only the 62-day refresh and keeps the fill open; --allow-first-fill does it once', async () => {
  const { amazon, t, d, ticks, docs, run } = await setup({ mirror: false });
  same(await ticks(), 2);
  let st = await ammState_(d, MATCH_BIZ_PART);
  same([st.phase, st.plannedFill, st.held, st.filled['SP|biz'], st.filled['CPC|biz']], ['done', false, ['SP|biz', 'CPC|biz'], undefined, undefined]);
  same(amazon.bizAsked.map(a => [a.brand, a.start]), [['SP', '2026-10-06'], ['CPC', '2026-10-06']]);
  assert.ok(t.logs.some(l => l.msg === 'matchbizTick: fresh pass, 2 report(s) to get. First fill HELD for SP|biz, CPC|biz (--allow-first-fill).'));
  same(matchSummary(st, ['biz']), 'pass day 2026-12-08 · phase done · finished 2026-12-08 15:10 · to get 0 · collected 2 · first fill Ridhi biz … | CPC biz …'
    + ' · first fill HELD for SP|biz, CPC|biz (only the 62-day refresh was read; --allow-first-fill to fill)');
  same(Object.keys((await docs.read('main', 'matchBiz') as J).d.SP).length, 62);
  // the next day's pass holds again (the cache still does not reach back)
  t.clock.set('2026-12-09T08:30:00Z');
  await matchTick(d, MATCH_BIZ_PART);
  st = await ammState_(d, MATCH_BIZ_PART);
  same([st.day, st.jobs.length, st.held], ['2026-12-09', 2, ['SP|biz', 'CPC|biz']]);
  t.clock.t += 10 * MIN;
  await matchTick(d, MATCH_BIZ_PART);
  t.clock.t += 10 * MIN;
  // by hand, live: the fill is allowed once; the tick right after plans it (4 slices of 182 days a brand, 3 asks a tick)
  const before = amazon.bizAsked.length;
  const r = await run(['matchbiz', '--allow-first-fill']);
  same(r.out.slice(0, 2), ['matchbiz: LIVE — every cache it writes is in MIRROR_SKIP; this writes the REAL caches.',
    'First fill allowed once for SP|biz, CPC|biz: the next tick starts a fresh pass that asks Amazon for it (up to 2 years of reports, in slices).']);
  assert.match(r.out[2]!, /^tick 1: ok · pass day 2026-12-09 · phase run · to get 8 · collected 0 · first fill Ridhi biz … \| CPC biz …$/);
  st = await ammState_(d, MATCH_BIZ_PART);
  same([st.plannedFill, st.held, st.allowFill, st.reset, amazon.bizAsked.length - before], [true, undefined, undefined, undefined, 3]);
  t.clock.t += 10 * MIN;
  same(await ticks(), 3);
  st = await ammState_(d, MATCH_BIZ_PART);
  same([st.phase, st.filled['SP|biz'], st.filled['CPC|biz']], ['done', 1, 1]);
  const days = Object.keys((await docs.read('main', 'matchBiz') as J).d.SP).sort();
  same([days.length, days[0], days.at(-1)], [728, '2024-12-11', '2026-12-08']);
  // filled now: asking again says so, and nothing is reset
  same(await matchAllowFill(d), 'Nothing to fill: matchBiz already reaches back far enough for Ridhi and CPC.');
  same((await ammState_(d, MATCH_BIZ_PART)).allowFill, undefined);
  same(amazon.adsAsked, []);
});

test('matchbiz errors: a failed Business Report is asked again (3 tries), then GIVEN UP; the mirror\'s days kept; one alert mail (logged: MAIL_OUT=0)', async () => {
  const { amazon, t, ticks, docs } = await setup();
  amazon.biz = a => (a.brand === 'CPC' ? { status: 'FATAL' } : { rows: [] });
  await ticks();
  const st = await ammState_(t.deps(false), MATCH_BIZ_PART);
  same(st.jobs.map((j: J) => [j.b, j.k, j.st, j.t, j.m]), [
    ['SP', 'biz', 'gave', 3, 'report came back without the days asked for'],
    ['CPC', 'biz', 'gave', 3, 'Amazon could not build it (FATAL)']]);
  same([st.phase, st.filled['SP|biz'], st.filled['CPC|biz']], ['done', 1, 1]);
  same(await docs.read('main', 'matchBiz'), OLD_BIZ());
  same(t.services.jobMail.sentCount, { logged: 1, sent: 0 });
});

test('status: matchbiz has its own line, its real and side state; the side run is refused before Apps Script\'s pass of the day is over', async () => {
  const { amazon, run } = await setup({ env: { MIRROR_SKIP: LISTING_FROM_AMAZON.join(',') } });
  let r = await run(['status']);
  const i = r.out.findIndex(l => l.startsWith('matchbiz: '));
  assert.ok(i > 0, r.out.join('\n'));
  assert.match(r.out[i]!, /^matchbiz: WAITING \(side runs by hand only\) · not in MIRROR_SKIP: matchBiz/);
  assert.match(r.out[i + 1]!, /^ {2}real MATCH_BIZ_STATE: /);
  assert.match(r.out[i + 2]!, /^ {2}side side_MATCH_BIZ_STATE: /);
  assert.match(r.out.find(l => l.startsWith('match: '))!, /^match: WAITING \(side runs by hand only\) · not in MIRROR_SKIP: matchAds/);
  amazon.appsCaches.matchBiz.at = '2026-12-08 14:50';
  r = await run(['matchbiz']);
  same([r.code, r.out.at(-1)], [2, 'Refused: Apps Script\'s match pass for 2026-12-08 is not done yet (matchBiz written 2026-12-08 14:50): it counts as done once it is from today after 14:00 and nothing new came for 30 minutes — a side run now would share Amazon\'s limits with it. Try again once it is done, or add --force.']);
  same(amazon.calls.filter(c => c.api !== 'apps').length, 0);
});
