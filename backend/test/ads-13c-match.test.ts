/* Batch 13c: matchTick (AmazonMatch.gs) — Amazon's own day totals, matchBiz (Business Reports by date) and matchAds (SP, SB,
 * SD campaign reports per day). Side runs by hand and live ticks, with the stand-in Amazon and a fake clock
 * (test/ads-13-standin.ts). No real Amazon, Apps Script, database or mail. The 21 Dec split (matchbiz = matchBiz, match =
 * matchAds) is tested here through the by-hand command and in sales-matchbiz.test.ts; matchTick with no part is the whole pass. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isAdsWrite, isSpWrite, ADS_REPORT_TYPES_READ, SP_REPORT_TYPES_READ } from '../src/core/amazon/writes.ts';
import { liveCheck } from '../src/core/jobs/live.ts';
import { Scheduler } from '../src/core/jobs/scheduler.ts';
import { moduleJobs } from '../src/modules/index.ts';
import { adsByHand } from '../src/modules/ads/timers/by-hand.ts';
import { MATCH_BIZ_TIMER, MATCH_TIMER } from '../src/modules/ads/timers/jobs.ts';
import { MATCH_ADS_PART, MATCH_BIZ_PART, ammSlices_, ammState_, ammSave_, matchReset, matchTick } from '../src/modules/ads/timers/match.ts';
import { SIDE_BATCHES } from '../../tools/parity.ts';
import { same } from './ads-standin.ts';
import { Amazon13, runsOf, T0, MIN, timers13, type AdsAsk, type J } from './ads-13-standin.ts';

const AT_15 = '2026-12-08T09:30:00Z';                 // 15:00 in India; 01:30 PT on 8 Dec → yesterday (Pacific) = 7 Dec
const TODAY = '2026-12-08', YEST = '2026-12-07';
const KINDS = ['biz', 'sp', 'sb', 'sd'];
const ALL_FILLED = Object.fromEntries(['SP', 'CPC'].flatMap(b => KINDS.map(k => [b + '|' + k, 1])));
const REFRESH_NAMES = ['SP', 'CPC'].flatMap(b => ['sp', 'sb', 'sd'].flatMap(k =>
  ['2026-11-07-to-2026-12-07', '2026-10-07-to-2026-11-06'].map(w => 'amm-' + k + '-' + b + '-' + w)));

/** Campaign reports per day. SP: two campaigns on the window's last day, one on its first. SB / SD: a vCPM and a CPC
 *  campaign on the last day (the console rule: vCPM counts every sale, CPC only sales from clicks). CPC's impressions ×2. */
function matchAdsRows(a: AdsAsk): J[] {
  const n = a.brand === 'SP' ? 1 : 2;
  if (a.type === 'spCampaigns') {
    return [
      { date: a.end, campaignId: 'C1', impressions: 100 * n, clicks: 10, cost: 1.111, spend: 1.1, sales7d: 20, purchases7d: 1, sales14d: 22, purchases14d: 1, sales30d: 25, purchases30d: 2 },
      { date: a.end, campaignId: 'C2', impressions: 50, clicks: 5, cost: 2.222, spend: 2.2, sales7d: 0, purchases7d: 0, sales14d: 10, purchases14d: 1, sales30d: 10, purchases30d: 1 },
      { date: a.start, campaignId: 'C1', impressions: n, clicks: 0, cost: 0, spend: 0, sales7d: 0, purchases7d: 0, sales14d: 0, purchases14d: 0, sales30d: 0, purchases30d: 0 },
    ];
  }
  return [
    { date: a.end, campaignId: 'V', costType: 'vCPM', impressions: 1000 * n, clicks: 3, cost: 4, sales: 30, purchases: 2, salesClicks: 10, purchasesClicks: 1 },
    { date: a.end, campaignId: 'K', costType: 'CPC', impressions: 200, clicks: 4, cost: 3, sales: 50, purchases: 3, salesClicks: 40, purchasesClicks: 2 },
  ];
}
const SP_END = [150, 15, 3.33, 20, 1, 32, 2, 35, 3, 3.3], SB_END = [1200, 7, 7, 70, 4, 80, 5, 50, 3];
const Z9 = [0, 0, 0, 0, 0, 0, 0, 0, 0], Z10 = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
const BIZ_SP = [100.5, 5, 4, 50, 70, 10, 1, 1], BIZ_CPC = [201, 10, 8, 100, 140, 20, 2, 2];

/** What the mirror copied from Apps Script: two years of Business Reports and over 50 days of each ad type, per brand. */
const OLD_BIZ = () => ({ at: '2026-12-07 15:40', v: 1, upTo: { SP: '2026-12-06', CPC: '2026-12-06' }, cur: { SP: 'USD', CPC: 'USD' },
  d: { SP: { '2024-12-20': [1, 1, 1, 1, 1, 0, 0, 0], '2026-12-01': [9, 9, 9, 9, 9, 0, 0, 0] }, CPC: { '2024-12-20': [2, 2, 2, 2, 2, 0, 0, 0], '2026-12-01': [8, 8, 8, 8, 8, 0, 0, 0] } } });
const OLD_ADS = () => ({ at: '2026-12-07 15:40', v: 1,
  d: { SP: { '2026-10-01': { sp: [7, ...Z9], sb: [7, ...Z9.slice(1)], sd: [7, ...Z9.slice(1)] } },
    CPC: { '2026-10-01': { sp: [8, ...Z9], sb: [8, ...Z9.slice(1)], sd: [8, ...Z9.slice(1)] } } } });

async function setup(o: { env?: Record<string, string>; mirror?: boolean } = {}) {
  const amazon = new Amazon13();
  amazon.adsRows = matchAdsRows;
  amazon.appsCaches.matchBiz = { ...OLD_BIZ(), at: '2026-12-08 14:20' };        // Apps Script's pass of today: done by 14:25
  amazon.appsCaches.matchAds = { ...OLD_ADS(), at: '2026-12-08 14:25' };
  const t = timers13(amazon, o.env ? { env: o.env } : {});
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
  /** Live ticks (the real names), 10 minutes apart, until the pass is done. */
  const ticks = async (max = 12) => {
    const d = t.deps(false);
    let n = 0;
    for (; n < max; n++) {
      await matchTick(d);
      t.clock.t += 10 * MIN;
      if ((await ammState_(d)).phase === 'done') return n + 1;
    }
    return n;
  };
  return { amazon, t, run, ticks, docs: t.services.cacheDocs! };
}

test('match split, side runs by hand: match (matchAds) then matchbiz (matchBiz), each a nightly refresh (62 days) on top of the mirror\'s copy — side_ copies only; reads only', async () => {
  const { amazon, t, run, docs } = await setup();
  let r = await run(['match', '--until-done']);
  assert.equal(r.code, 0, r.out.join('\n'));
  same(r.out.slice(0, 2), [
    'match: SIDE RUN — writes side_ copies only (side_match, side_MATCH_STATE), never a real name. Not live: not in MIRROR_SKIP: matchAds.',
    '  Apps Script\'s match pass for 2026-12-08 looks done (matchAds written 2026-12-08 14:25; nothing new for 30 minutes)',
  ]);
  assert.match(r.out[2]!, /^tick 1: ok · pass day 2026-12-08 · phase run · to get 12 · collected 0 · first fill Ridhi sp ✓ sb ✓ sd ✓ \| CPC sp ✓ sb ✓ sd ✓$/);
  assert.match(r.out[3]!, /^tick 2: ok · pass day 2026-12-08 · phase done · finished 2026-12-08 15:10 · to get 0 · collected 12 · first fill .* · wrote side_matchAds$/);
  same(r.out.slice(4), ['The pass is done.']);
  r = await run(['matchbiz', '--until-done']);
  assert.equal(r.code, 0, r.out.join('\n'));
  same(r.out.slice(0, 2), [
    'matchbiz: SIDE RUN — writes side_ copies only (side_matchbiz, side_MATCH_BIZ_STATE), never a real name. Not live: not in MIRROR_SKIP: matchBiz.',
    '  Apps Script\'s match pass for 2026-12-08 looks done (matchBiz written 2026-12-08 14:20; nothing new for 30 minutes)',
  ]);
  assert.match(r.out[2]!, /^tick 1: ok · pass day 2026-12-08 · phase run · to get 2 · collected 0 · first fill Ridhi biz ✓ \| CPC biz ✓$/);
  assert.match(r.out[3]!, /^tick 2: ok · pass day 2026-12-08 · phase done · finished 2026-12-08 15:20 · to get 0 · collected 2 · first fill Ridhi biz ✓ \| CPC biz ✓ · wrote side_matchBiz$/);
  same(r.out.slice(4), ['The pass is done.']);

  // the real names are the mirror's, untouched
  same(await docs.read('main', 'matchBiz'), OLD_BIZ());
  same(await docs.read('main', 'matchAds'), OLD_ADS());
  // Business Reports: the last 62 days REPLACED (the padding day each side dropped); older history kept
  const biz = await docs.read('main', 'side_matchBiz') as J;
  same([biz.at, biz.v, biz.upTo, biz.cur], ['2026-12-08 15:20', 1, { SP: YEST, CPC: YEST }, { SP: 'USD', CPC: 'USD' }]);
  const spDays = Object.keys(biz.d.SP).sort();
  same([spDays.length, spDays[0], spDays[1], spDays.at(-1)], [63, '2024-12-20', '2026-10-07', YEST]);
  same([biz.d.SP['2024-12-20'], biz.d.SP['2026-12-01'], biz.d.CPC['2026-12-01'], biz.d.CPC['2026-10-06']], [[1, 1, 1, 1, 1, 0, 0, 0], BIZ_SP, BIZ_CPC, undefined]);
  // Ads console: every day of each report REPLACED, a day with no rows a real zero; 2026-10-01 (outside the window) kept
  const ads = await docs.read('main', 'side_matchAds') as J;
  same([ads.at, ads.v, Object.keys(ads.d.SP).length], ['2026-12-08 15:10', 1, 63]);
  same(ads.d.SP['2026-12-07'], { sp: SP_END, sb: SB_END, sd: SB_END });
  same(ads.d.SP['2026-11-07'], { sp: [1, ...Z9], sb: Z9, sd: Z9 });
  same(ads.d.SP['2026-11-20'], { sp: Z10, sb: Z9, sd: Z9 });
  same(ads.d.CPC['2026-12-07'].sp[0], 250);
  same(ads.d.SP['2026-10-01'], OLD_ADS().d.SP['2026-10-01']);
  // each state is its own side copy; the real MATCH_STATE / MATCH_BIZ_STATE are not touched
  let st = await ammState_(t.deps(true), MATCH_ADS_PART);
  same([st.day, st.phase, st.doneN, st.jobs, st.filled, st.plannedFill, st.errors, st.reset], [TODAY, 'done', 12, [], ALL_FILLED, false, [], false]);
  st = await ammState_(t.deps(true), MATCH_BIZ_PART);
  same([st.day, st.phase, st.doneN, st.jobs, st.filled, st.plannedFill, st.errors, st.held], [TODAY, 'done', 2, [], ALL_FILLED, false, [], undefined]);
  assert.equal(await t.services.props!.getProperty('MATCH_STATE'), null);
  assert.equal(await t.services.props!.getProperty('MATCH_BIZ_STATE'), null);
  same(runsOf(t.jobLog).map(x => [x.job, x.status]), [['side_match', 'ok'], ['side_match', 'ok'], ['side_matchbiz', 'ok'], ['side_matchbiz', 'ok']]);
  // what Amazon was asked: 2 Business Reports (62 days, padded a day each side, never past today), 12 campaign reports
  same(amazon.bizAsked.map(a => [a.brand, a.start, a.end]), [['SP', '2026-10-06', TODAY], ['CPC', '2026-10-06', TODAY]]);
  same(amazon.adsAsked.map(a => a.name).sort(), [...REFRESH_NAMES].sort());
  same([...new Set(amazon.adsAsked.map(a => a.type + '/' + a.timeUnit))], ['spCampaigns/DAILY', 'sbCampaigns/DAILY', 'sdCampaigns/DAILY']);
  const createBody = amazon.calls.find(c => c.api === 'sp' && c.method === 'POST')!.body;
  same([createBody.reportType, createBody.reportOptions, createBody.dataStartTime, createBody.dataEndTime],
    ['GET_SALES_AND_TRAFFIC_REPORT', { dateGranularity: 'DAY', asinGranularity: 'PARENT' }, '2026-10-06T00:00:00Z', '2026-12-08T23:59:59Z']);
  assert.ok(amazon.calls.filter(c => c.api === 'ads').every(c => !isAdsWrite(c.method, c.path)));
  assert.ok(amazon.calls.filter(c => c.api === 'sp').every(c => !isSpWrite(c.method, c.path)));
  same(amazon.calls.filter(c => c.api === 'apps').map(c => c.path.replace(/^\?key=…&/, '')), ['cache=matchAds', 'cache=matchBiz']);
  same(t.services.jobMail.sentCount, { logged: 0, sent: 0 });
});

test('match, live first fill: two years of Business Reports (182-day slices, 3 asks a tick) and as much ad history as Amazon keeps (its refusal moves the start)', async () => {
  const { amazon, t, ticks, docs } = await setup({ mirror: false });
  // Brands and Display: Amazon keeps from 9 Oct; it says so when asked for older
  amazon.adsCreate = a => (a.type !== 'spCampaigns' && a.start < '2026-10-09'
    ? { status: 400, json: { code: '400', details: 'startDate (' + a.start + ') must be equal to or after report type data retention start date (2026-10-09)' } } : undefined);
  const d = t.deps(false);
  await matchTick(d);
  let st = await ammState_(d);
  same([st.plannedFill, st.jobs.length, amazon.bizAsked.length], [true, 32, 3]);
  same(st.jobs.filter((j: J) => j.b === 'SP' && j.k === 'biz').map((j: J) => [j.s, j.e, j.st, j.fill]), [
    ['2026-06-09', YEST, 'asked', 1], ['2025-12-09', '2026-06-08', 'asked', 1], ['2025-06-10', '2025-12-08', 'asked', 1], ['2024-12-10', '2025-06-09', 'new', 1]]);
  same(st.jobs.filter((j: J) => j.b === 'SP' && j.k === 'sb').map((j: J) => [j.s, j.e, j.st, j.m ?? '']), [
    ['2026-11-07', YEST, 'asked', ''], ['2026-10-09', '2026-11-06', 'asked', ''],
    ['2026-09-06', '2026-10-06', 'skip', 'older than Amazon keeps (2026-10-09)'], ['2026-09-04', '2026-09-05', 'skip', 'older than Amazon keeps (2026-10-09)']]);
  t.clock.t += 10 * MIN;
  same(await ticks(), 3);                                              // ticks 2–4: 3 more asks, then 2, then the last collected
  same(amazon.bizAsked.length, 8);
  st = await ammState_(d);
  same([st.phase, st.filled, st.doneN, st.jobs.map((j: J) => j.st)], ['done', ALL_FILLED, 24, ['skip', 'skip', 'skip', 'skip', 'skip', 'skip', 'skip', 'skip']]);
  const biz = await docs.read('main', 'matchBiz') as J, days = Object.keys(biz.d.SP).sort();
  same([days.length, days[0], days.at(-1), biz.d.CPC['2025-01-01']], [728, '2024-12-10', YEST, BIZ_CPC]);
  const ads = await docs.read('main', 'matchAds') as J;
  const kindDays = (k: string) => Object.keys(ads.d.SP).filter(x => ads.d.SP[x][k]).sort();
  same([kindDays('sp').length, kindDays('sp')[0], kindDays('sb').length, kindDays('sb')[0], kindDays('sd')[0]], [95, '2026-09-04', 60, '2026-10-09', '2026-10-09']);
  // the next pass (tomorrow after 14:00) re-reads only the last 62 days; before 14:00 nothing happens
  t.clock.set('2026-12-09T08:20:00Z');                                // 13:50 India
  same((await matchTick(d)).details!.note, 'match: nothing to do (done).');
  t.clock.set('2026-12-09T08:30:00Z');
  await matchTick(d);
  st = await ammState_(d);
  same([st.day, st.plannedFill, st.jobs.length], ['2026-12-09', false, 14]);
});

test('match: a failed report is asked again (3 tries), then GIVEN UP — the old days kept, one alert mail (logged: MAIL_OUT=0); errors keep the last 8', async () => {
  const { amazon, t, ticks, docs } = await setup();
  amazon.biz = a => (a.brand === 'CPC' ? { status: 'FATAL' } : { rows: [] });
  amazon.adsStatus = a => (a.brand === 'SP' && a.type === 'sdCampaigns' && a.start === '2026-11-07' ? 'FAILED' : 'COMPLETED');
  await ticks();
  const st = await ammState_(t.deps(false));
  same(st.jobs.map((j: J) => [j.b, j.k, j.s, j.st, j.t, j.m]), [
    ['SP', 'biz', '2026-10-07', 'gave', 3, 'report came back without the days asked for'],
    ['SP', 'sd', '2026-11-07', 'gave', 3, 'Amazon could not build it: stand-in failure'],
    ['CPC', 'biz', '2026-10-07', 'gave', 3, 'Amazon could not build it (FATAL)']]);
  same([st.phase, st.errors.length], ['done', 8]);
  assert.match(st.errors.at(-1), /^\[2026-12-08 15:\d0\] (Ridhi|CPC) .*\(try 3\): /);
  same(st.filled, { ...ALL_FILLED });                                 // filled already: a refresh that gave up does not unfill
  // nothing zeroed: no Business Report arrived, so matchBiz is still the mirror's; a given-up ad window stays as it was
  same(await docs.read('main', 'matchBiz'), OLD_BIZ());
  const ads = await docs.read('main', 'matchAds') as J;
  same([ads.d.SP['2026-12-07'].sd, ads.d.SP['2026-12-07'].sb, ads.d.SP['2026-11-06'].sd], [undefined, SB_END, SB_END]);
  same(t.services.jobMail.sentCount, { logged: 1, sent: 0 });
  // an ad report asked again keeps its name: Amazon answers the same body with 425 "duplicate of" the one it has
  same(amazon.adsAsked.filter(a => a.name === 'amm-sd-SP-2026-11-07-to-2026-12-07').length, 1);
});

test('match: Amazon slowing us down (429) is no try — biz asks stop for the tick; a recent day Amazon has not published is skipped; a failed cache write downloads again', async () => {
  let x = await setup();
  let first = true;
  x.amazon.biz = a => { if (a.brand === 'SP' && first) { first = false; return { createStatus: 429 }; } return { rows: [] }; };
  const d = x.t.deps(false);
  await matchTick(d);
  let st = await ammState_(d);
  same(st.jobs.filter((j: J) => j.k === 'biz').map((j: J) => [j.b, j.st, j.t ?? 0]), [['SP', 'new', 0], ['CPC', 'new', 0]]);
  assert.match(st.errors[0], /^\[2026-12-08 15:00\] Ridhi Seller Central 2026-10-07…2026-12-07: Amazon asked us to slow down — next tick$/);
  same(x.amazon.bizAsked.length, 0);

  // a Business Report for the last days that Amazon cannot build yet: skipped, no try, no alert
  x = await setup();
  x.amazon.biz = () => ({ status: 'FATAL' });
  const d2 = x.t.deps(false);
  await ammSave_(d2, { day: TODAY, phase: 'run', jobs: [{ k: 'biz', b: 'SP', s: '2026-12-06', e: YEST, st: 'new' }], doneN: 0, filled: ALL_FILLED, errors: [] });
  await matchTick(d2); x.t.clock.t += 10 * MIN; await matchTick(d2);
  st = await ammState_(d2);
  same([st.phase, st.jobs], ['done', [{ k: 'biz', b: 'SP', s: '2026-12-06', e: YEST, st: 'skip', id: 'T1', t: 1, m: 'not published by Amazon yet' }]]);
  same(x.t.services.jobMail.sentCount, { logged: 0, sent: 0 });

  // the cache write fails once: the reports count as not collected and are downloaded again next tick
  x = await setup();
  const docs = x.t.services.cacheDocs!, write = docs.write.bind(docs);
  let fail = 1;
  docs.write = async (...a: Parameters<typeof write>) => { if (a[1] === 'matchBiz' && fail-- > 0) throw new Error('boom'); return write(...a); };
  const d3 = x.t.deps(false);
  await matchTick(d3); x.t.clock.t += 10 * MIN; await matchTick(d3);
  st = await ammState_(d3);
  same([st.phase, st.doneN, st.jobs.length, st.jobs.every((j: J) => j.st === 'asked'), st.errors.at(-1)],
    ['run', 0, 14, true, '[2026-12-08 15:10] could not write the cache sheet: boom']);
  same(await docs.read('main', 'matchAds'), OLD_ADS());
  const files = x.amazon.calls.filter(c => c.api === 'file').length;
  x.t.clock.t += 10 * MIN; await matchTick(d3);
  st = await ammState_(d3);
  same([st.phase, st.doneN, x.amazon.calls.filter(c => c.api === 'file').length - files], ['done', 14, 14]);
});

test('match --reset (matchRunNow): a fresh pass the same day; the ad reports come back as Amazon\'s 425 "duplicate of" (no new reports)', async () => {
  const { amazon, t, ticks } = await setup();
  same(await ticks(), 2);
  const d = t.deps(false), asked = amazon.adsAsked.length;
  same((await matchTick(d)).details!.note, 'match: nothing to do (done).');
  const r = await matchReset(d);
  same([r.reset, r.phase, r.day], [true, 'done', TODAY]);
  same(await ticks(), 2);
  same([amazon.adsAsked.length, amazon.bizAsked.length], [asked, 4]);
  same((await ammState_(d)).reset, false);
});

test('match and matchbiz go live on their own (no other timer first); switch day: MATCH_STATE pasted in, then no second pass that day', async () => {
  same([MATCH_TIMER.waiting([]), MATCH_BIZ_TIMER.waiting([])], [[], []]);
  same([MATCH_TIMER.leaseMs, MATCH_TIMER.writes, MATCH_TIMER.stateKey], [7 * MIN, ['matchAds'], 'MATCH_STATE']);
  same([MATCH_BIZ_TIMER.leaseMs, MATCH_BIZ_TIMER.writes, MATCH_BIZ_TIMER.stateKey], [7 * MIN, ['matchBiz'], 'MATCH_BIZ_STATE']);
  assert.equal(liveCheck(MATCH_TIMER.writes, ['matchAds'], MATCH_TIMER.waiting([])).live, true);
  assert.equal(liveCheck(MATCH_BIZ_TIMER.writes, ['matchBiz'], MATCH_BIZ_TIMER.waiting([])).live, true);
  assert.equal(liveCheck(MATCH_TIMER.writes, ['matchBiz'], []).live, false);
  const { amazon, t, run } = await setup({ env: { MIRROR_SKIP: 'matchBiz,matchAds' } });
  const sch = new Scheduler({ runner: t.services.runner, tz: 'Asia/Kolkata', timersOn: true, mirrorSkip: ['matchBiz', 'matchAds'],
    logger: { info: () => undefined }, now: () => new Date(T0), setTimer: () => 1, clearTimer: () => undefined });
  sch.start(moduleJobs(t.services).jobs);
  same([...sch.planned.keys()].filter(k => ['nightly', 'v2', 'match', 'matchbiz'].includes(k)), ['match', 'matchbiz']);
  // copied BEFORE the names went into MIRROR_SKIP — here they already are, so only with --force
  const pasted = JSON.stringify({ day: TODAY, phase: 'done', doneAt: '2026-12-08 14:25', jobs: [], doneN: 14, filled: ALL_FILLED, errors: [] });
  let r = await run(['state:copy', 'MATCH_STATE'], { stdin: pasted });
  same(r.out, ['match is already LIVE here, so its own ticks write MATCH_STATE: copy it BEFORE its names go into MIRROR_SKIP (or add --force).']);
  r = await run(['state:copy', 'MATCH_STATE', '--force'], { stdin: pasted });
  same(r.out, ['Saved MATCH_STATE (' + pasted.length + ' characters): pass day 2026-12-08 · phase done · finished 2026-12-08 14:25 · to get 0 · collected 14 · first fill Ridhi sp ✓ sb ✓ sd ✓ | CPC sp ✓ sb ✓ sd ✓']);
  r = await run(['match']);
  same(r.out, ['match: LIVE — every cache it writes is in MIRROR_SKIP; this writes the REAL caches.',
    'tick 1: ok · pass day 2026-12-08 · phase done · finished 2026-12-08 14:25 · to get 0 · collected 14 · first fill Ridhi sp ✓ sb ✓ sd ✓ | CPC sp ✓ sb ✓ sd ✓ · match: nothing to do (done).']);
  same([amazon.calls.length, runsOf(t.jobLog).map(x => x.job)], [0, ['match']]);
  same([MATCH_TIMER.passDone({ day: '2026-12-07', phase: 'done' }, TODAY), MATCH_TIMER.passDone({ day: TODAY, phase: 'run' }, TODAY),
    MATCH_TIMER.passDone({ day: TODAY, phase: 'done' }, TODAY)], [false, false, true]);
});

test('match side gate: refused while Apps Script\'s pass is not over (today after 14:00, quiet 30 minutes) and when it would be a first fill — each part on its own cache; read-only list; parity --side batch-13c', async () => {
  let x = await setup();
  x.amazon.appsCaches.matchAds.at = '2026-12-08 14:50';
  let r = await x.run(['match']);
  same([r.code, r.out.at(-1)], [2, 'Refused: Apps Script\'s match pass for 2026-12-08 is not done yet (matchAds written 2026-12-08 14:50): it counts as done once it is from today after 14:00 and nothing new came for 30 minutes — a side run now would share Amazon\'s limits with it. Try again once it is done, or add --force.']);
  x.amazon.appsCaches.matchBiz.at = '2026-12-07 15:40';
  r = await x.run(['matchbiz']);
  same([r.code, r.out.at(-1)], [2, 'Refused: Apps Script\'s match pass for 2026-12-08 is not done yet (matchBiz written 2026-12-07 15:40): it counts as done once it is from today after 14:00 and nothing new came for 30 minutes — a side run now would share Amazon\'s limits with it. Try again once it is done, or add --force.']);
  delete x.amazon.appsCaches.matchAds;
  r = await x.run(['match']);
  assert.match(r.out.at(-1)!, /\(matchAds written never\)/);
  assert.equal(x.amazon.calls.filter(c => c.api !== 'apps').length, 0);

  x = await setup({ mirror: false });
  r = await x.run(['match']);
  same([r.code, r.out.at(-1)], [2, 'Refused: a side pass now would be a FIRST FILL for SP|sp, SP|sb, SP|sd, CPC|sp, CPC|sb, CPC|sd (up to 2 years of reports, on the same keys as Apps Script): Sellora\'s matchAds does not reach back far enough. Run the mirror first — a side run now would share Amazon\'s limits with it. Try again once it is done, or add --force.']);
  r = await x.run(['matchbiz']);
  same([r.code, r.out.at(-1)], [2, 'Refused: a side pass now would be a FIRST FILL for SP|biz, CPC|biz (up to 2 years of reports, on the same keys as Apps Script): Sellora\'s matchBiz does not reach back far enough. Run the mirror first — a side run now would share Amazon\'s limits with it. Try again once it is done, or add --force.']);
  same(x.amazon.calls.length, 0);

  same(ADS_REPORT_TYPES_READ.filter(r2 => /matchTick/.test(r2.by)).map(r2 => r2.type), ['spCampaigns', 'sbCampaigns', 'sdCampaigns']);
  assert.match(SP_REPORT_TYPES_READ.find(r2 => r2.type === 'GET_SALES_AND_TRAFFIC_REPORT')!.by, /matchTick: Business Reports by date, matchBiz \(batch 13c\)/);
  for (const k of ['sb', 'sd']) assert.equal(isAdsWrite('POST', '/reporting/reports'), false, k);
  same([SIDE_BATCHES['batch-13c'], SIDE_BATCHES['batch-13c-biz']], [['matchBiz', 'matchAds'], ['matchBiz']]);
  same(ammSlices_('2026-09-04', YEST, 31), [[ '2026-11-07', YEST], ['2026-10-07', '2026-11-06'], ['2026-09-06', '2026-10-06'], ['2026-09-04', '2026-09-05']]);
});
