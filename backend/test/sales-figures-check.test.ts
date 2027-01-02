/* Sellora against Amazon every day, and the live feed every ten minutes (2 Jan 2027, Vishesh): the timer `figures` (src/modules/ads/timers/figures-check.ts).
 * Made-up figures, a fake clock, the live feed's answer given by hand: no real Amazon, Supabase, Apps Script or mail. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MemoryLiveFiguresStore } from '../src/core/db/live-figures.ts';
import { liveCheck } from '../src/core/jobs/live.ts';
import { adsByHand } from '../src/modules/ads/timers/by-hand.ts';
import { FIGURES_TIMER } from '../src/modules/ads/timers/jobs.ts';
import { FC_CACHE, FC_KEY, amazonDays_, figuresSummary, figuresTick, lastWhole_ } from '../src/modules/ads/timers/figures-check.ts';
import { ordersOf, same } from './ads-standin.ts';
import { Amazon13, MIN, asin, timers13, type J } from './ads-13-standin.ts';

const B = ['SP', 'CPC'] as const;
const shift = (d: string, n: number) => new Date(Date.parse(d + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10);
const days = (to: string, n: number) => Array.from({ length: n }, (_, i) => shift(to, i - n + 1));
const both = <T>(f: (b: string) => T) => Object.fromEntries(B.map(b => [b, f(b)])) as Record<string, T>;
const perDay = (ds: string[], v: number[]) => Object.fromEntries(ds.map(d => [d, v]));
/** Every read fine, two minutes ago. */
const runs = (now: number, over: J = {}) => ({ ...Object.fromEntries(B.flatMap(b => ['amazon_sales:' + b, 'amazon_ads:' + b]).map(k => [k, { at: new Date(now - 2 * MIN).toISOString(), ok: true, error: null }])), ...over });

/** 8 Dec 2026, 16:10 in India (02:40 in California): yesterday there, 7 Dec, is over. Everything agrees: $100 and 10 units a day, $20 of ads. */
async function setup(at = '2026-12-08T10:40:00Z') {
  const t = timers13(new Amazon13(), { orders: await ordersOf([]), env: { MIRROR_SKIP: FC_CACHE } });
  t.clock.set(at);
  const d = t.deps(false), docs = t.services.cacheDocs!, feed = t.services.liveFigures as MemoryLiveFiguresStore, told: string[] = [];
  d.alert = (job, msg) => { told.push(job + ' :: ' + msg); };
  const ds = days('2026-12-07', 40), write = (n: string, o: J) => docs.write('main', n, o);
  const c: Record<string, J> = {
    daily: { at: '2026-12-08 15:10', d: both(() => perDay(ds, [100, 10, 8])) },
    dailyAsin: { at: '2026-12-08 15:10', d: both(b => ({ [asin(b)]: perDay(ds, [6, 70]), [asin(b, 2)]: perDay(ds, [4, 30]) })) },
    adsAsinDay: { at: '2026-12-08 07:30', d: both(b => ({ [asin(b)]: perDay(ds, [500, 9, 20, 1, 40]) })) },
    matchAds: { at: '2026-12-08 14:20', d: both(() => Object.fromEntries(ds.map(x => [x, { sp: [500, 9, 20, 0, 0, 0, 0, 0, 0, 0] }]))) },
    matchBiz: { at: '2026-12-08 14:20', d: both(() => perDay(ds.slice(0, -2), [100, 10, 8, 50])) },                                    // two days late, as ever
  };
  for (const [n, o] of Object.entries(c)) await write(n, o);
  const live = { ok: true, daily: both(() => ({ amazon: perDay(ds.slice(-9), [100, 10, 8]) })) };
  const say = (over: J = {}, more: J = {}) => { feed.answer = { ...live, runs: runs(t.clock.t, over), ...more }; };
  say();
  const state = async (): Promise<J> => JSON.parse((await t.services.props!.getProperty(FC_KEY)) || '{}');
  return { t, d, docs, feed, told, c, write, say, state, clock: t.clock, read: async (): Promise<J> => docs.read('main', FC_CACHE) };
}

test('everything agrees: 32 comparisons, two brands, four kinds, over the last day, 7, 14 and 30 days; nothing is told', async () => {
  const s = await setup();
  const r = await figuresTick(s.d);
  same([r.rows, r.details!.flags, s.told], [32, 0, []]);
  const c = await s.read();
  same(c.rows.filter((x: J) => x[1] === 'SP' && x[2] === 7), [
    ['sales', 'SP', 7, '2026-12-07', 700, 700, 0, ''], ['units', 'SP', 7, '2026-12-07', 70, 70, 0, ''],
    ['product sales', 'SP', 7, '2026-12-07', 700, 700, 0, ''],
    ['product ad spend', 'SP', 7, '2026-12-06', 140, 140, 0, '']]);           // the products' ads were read at 07:30: the US 7 Dec was not over
  assert.match(figuresSummary(await s.state()), /live feed: in order · compared with Amazon 2026-12-08 16:10: all 32 within the limits/);
  same((await s.feed.asked)[0], [null, 35]);
});

test('over 1% in 7, 14 or 30 days is told, one day only over 3%; a missing day is named; once a day', async () => {
  const s = await setup();
  s.c.daily!.d.CPC['2026-12-07'] = [102, 10, 8];                                // one day 2% high: an ordinary day, and 0.3% of the week
  delete s.c.daily!.d.SP['2026-12-05'];
  s.c.adsAsinDay!.d.CPC[asin('CPC')]['2026-12-06'] = [500, 9, 22, 1, 40];        // one day 10% high, 1.43% of the week, 0.7% of two
  for (const n of ['daily', 'adsAsinDay']) await s.write(n, s.c[n]);
  await figuresTick(s.d);
  same(s.told.length, 1);
  same(s.told[0]!.split('\n'), ['Figures against Amazon :: 8 of 32 comparisons with Amazon are off.',
    ...['sales', 'units'].flatMap(w => [7, 14, 30].map(n => `Ridhi ${w}, ${n} days to 2026-12-07: nothing for 2026-12-05 (${n === 7 ? -14.29 : n === 14 ? -7.14 : -3.33}%)`)),
    'CPC product ad spend, 2026-12-06: +10%', 'CPC product ad spend, 7 days to 2026-12-06: +1.43%']);
  s.clock.t += 10 * MIN; s.say();
  await figuresTick(s.d);
  same([s.told.length, s.feed.asked.at(-1)], [1, [null, 1]]);                   // the next looks are at the feed alone, one day of it
  s.clock.t += 24 * 60 * MIN; s.say();
  await figuresTick(s.d);
  same(s.told.length, 2);
});

test('which day is the last whole one, and whose figure is Amazon\'s', async () => {
  const s = await setup(), w = (at: string) => lastWhole_(s.d, at);
  same([w('2026-12-08 07:28'), w('2026-12-08 13:29'), w('2026-12-08 13:30'), w('2027-01-01 00:00'), w('')], ['2026-12-06', '2026-12-06', '2026-12-07', '2026-12-07', '']);
  const biz = { d: { SP: { '2026-12-01': [90, 9], '2026-12-06': [0, 0], '2026-11-01': [0, 0] } } }, live = { daily: { SP: { amazon: { '2026-12-01': [80, 8, 7], '2026-12-06': [70, 7, 6], '2026-12-08': [5, 1, 1] } } } };
  same(amazonDays_(biz, live, 'SP', '2026-12-08'), { '2026-12-01': [90, 9], '2026-12-06': [70, 7], '2026-11-01': [0, 0] });
  // Amazon itself has no figure for a day: said as such, no percentage. A cache that is not there: said once a brand.
  for (const b of B) delete s.c.matchAds!.d[b]['2026-12-03'];
  await s.write('matchAds', s.c.matchAds); await s.write('dailyAsin', {});
  await figuresTick(s.d);
  const st = await s.state();
  same(st.off.slice(0, 3), ['Ridhi: no product sales', 'CPC: no product sales', 'Ridhi product ad spend, 7 days to 2026-12-06: Amazon\'s own figure is missing for 2026-12-03']);
});

test('the live feed: a failing read is told within the hour, once, again after six hours, and at once when it fails anew', async () => {
  const s = await setup('2026-12-07T21:00:00Z');                                // 02:30 in India: no comparison is due
  const t0 = s.clock.t, bad = { at: '', ok: false, error: 'client authentication failed' };
  const look = async (min: number, over: () => J) => { s.clock.t = t0 + min * MIN; s.say(over()); await figuresTick(s.d); return s.told.length; };
  const now = () => new Date(s.clock.t).toISOString();
  same(await look(0, () => ({})), 0);
  same(await look(20, () => ({ 'amazon_sales:SP': { ...bad, at: now() } })), 0);   // one failed read is no trouble yet
  same(await look(30, () => ({ 'amazon_sales:SP': { ...bad, at: now() } })), 1);
  same(s.told[0], 'Live figures :: Ridhi: Amazon\'s sales have not been read since 8 Dec 02:28. Amazon\'s answer: client authentication failed');
  same(await look(40, () => ({ 'amazon_sales:SP': { ...bad, at: now() } })), 1);
  same(await look(391, () => ({ 'amazon_sales:SP': { ...bad, at: now() } })), 2);
  same(await look(400, () => ({})), 2);
  same((await s.state()).bad, []);
  same(await look(440, () => ({ 'amazon_sales:SP': { ...bad, at: now() } })), 3);  // it read again at 398: a new failure, told anew
  // the ads are collected every 30 minutes: failed → 50 minutes, no read at all → 90
  same(await look(480, () => ({ 'amazon_ads:CPC': { ...bad, at: now() } })), 3);
  same(await look(490, () => ({ 'amazon_ads:CPC': { ...bad, at: now() } })), 4);
  assert.match(s.told[3]!, /CPC: Amazon's ad figures have not been read since 8 Dec 09:48/);
  const old = new Date(t0 + 488 * MIN).toISOString(), quiet = () => ({ 'amazon_ads:SP': { at: old, ok: true } });
  same([await look(570, quiet), await look(580, quiet)], [4, 5]);
  assert.match(s.told[4]!, /Ridhi: Amazon's ad figures have not been read since 8 Dec 10:38, and no read was tried/);
  same((await s.read()), null);
});

test('the feed itself cannot be read: told at the third look, and the day\'s comparison waits for it', async () => {
  const s = await setup();
  s.feed.pageData = async () => { throw new Error('page_data: the database is away'); };
  for (let i = 0; i < 4; i++) { const r = await figuresTick(s.d); same(r.rows, 0); s.clock.t += 10 * MIN; }
  same(s.told, ['Live figures :: The live figures could not be read from Sellora\'s database since 8 Dec 16:10. page_data: the database is away']);
  delete (s.feed as J).pageData; s.say();
  same((await figuresTick(s.d)).rows, 32);
  same((await s.state()).blind, undefined);
});

test('its switch is its own cache name; by hand before that it is a side run, and the docs have the steps', async () => {
  same([liveCheck(FIGURES_TIMER.writes, [FC_CACHE], FIGURES_TIMER.waiting([])).live, liveCheck(FIGURES_TIMER.writes, [], []).live], [true, false]);
  const t = timers13(new Amazon13(), { orders: await ordersOf([]), env: { MIRROR_SKIP: '' } });
  t.clock.set('2026-12-08T03:00:00Z');
  (t.services.liveFigures as MemoryLiveFiguresStore).answer = { ok: true, runs: runs(t.clock.t) };
  const out: string[] = [], code = await adsByHand(t.services, ['figures', '--reset'], { out: l => out.push(l) }, { now: t.clock.now, log: t.log });
  same(code, 0);
  assert.match(out.join('\n'), /SIDE RUN/);
  assert.match(out.join('\n'), /compared with Amazon 2026-12-08 08:30: 6 off: Ridhi: no day totals/);
  const doc = readFileSync(new URL('../../docs/fill-listing.md', import.meta.url), 'utf8');
  assert.ok(doc.includes("s/^MIRROR_SKIP=.*/&," + FC_CACHE + '/') && doc.includes('s/,' + FC_CACHE + '//'), 'docs/fill-listing.md gives the line in and the line out');
});
