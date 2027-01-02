/* Every finished month's ad figures per product, kept for good (2 Jan 2027, Vishesh): the timer `admonths` (src/modules/ads/timers/ad-months.ts).
 * Made-up figures and a fake clock: no real Amazon, Supabase, Apps Script or mail. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { liveCheck } from '../src/core/jobs/live.ts';
import { adsByHand } from '../src/modules/ads/timers/by-hand.ts';
import { AD_MONTHS_TIMER } from '../src/modules/ads/timers/jobs.ts';
import { AM_CACHE, AM_KEY, adMonthsSummary, adMonthsTick, amLastDay, amMonths_ } from '../src/modules/ads/timers/ad-months.ts';
import { ordersOf, same } from './ads-standin.ts';
import { Amazon13, timers13, type J } from './ads-13-standin.ts';

const shift = (d: string, n: number) => new Date(Date.parse(d + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10);
const days = (from: string, to: string) => { const out: string[] = []; for (let d = from; d <= to; d = shift(d, 1)) out.push(d); return out; };
/** [impressions, clicks, spend, orders, sales] on every day of a run. */
const run = (from: string, to: string, v: number[]) => Object.fromEntries(days(from, to).map(d => [d, v]));

test('the sums: only finished months wholly inside the days; a month partly inside, or still running, is not written', () => {
  // the days run from 17 November to 1 January: December is whole, November is not, January is running
  const d = { A1: run('2026-11-17', '2027-01-01', [100, 5, 2, 1, 10]), a2: run('2026-12-10', '2026-12-12', [10, 1, 0.5, 0, 0]) };
  const m = amMonths_(d, '2026-11-17', '2027-01-02');
  same(Object.keys(m), ['2026-12']);
  same(m['2026-12'], { from: '2026-12-01', to: '2026-12-31', rows: [['A1', 62, 310, 31, 155, 3100], ['A2', 1.5, 0, 0, 3, 30]], spend: 63.5 });
  same(Object.keys(amMonths_(d, '2026-11-01', '2027-01-02')), ['2026-11', '2026-12']);                 // from the 1st: November is whole too
  same(Object.keys(amMonths_({ A1: run('2026-11-17', '2026-12-30', [1, 1, 1, 0, 0]) }, '2026-11-17', '2027-01-02')), []);       // the last day of December is not in yet
  same(Object.keys(amMonths_({ A1: run('2026-12-01', '2026-12-31', [1, 1, 1, 0, 0]) }, '2026-12-01', '2026-12-31')), []);       // the 31st is not over in Amazon's time
  same([amMonths_(null, '2026-11-17', '2027-01-02'), amMonths_(d, '', '2027-01-02'), amMonths_({}, '2026-11-17', '2027-01-02')], [{}, {}, {}]);
  same([amLastDay('2026-02'), amLastDay('2028-02'), amLastDay('2026-12')], ['2026-02-28', '2028-02-29', '2026-12-31']);
});

/** 2 January 2027, 12:10 in India. The nightly's days run from 17 November to 1 January, for both brands. */
async function setup(at = '2027-01-02T06:40:00Z') {
  const t = timers13(new Amazon13(), { orders: await ordersOf([]), env: { MIRROR_SKIP: AM_CACHE } });
  t.clock.set(at);
  const d = t.deps(false), docs = t.services.cacheDocs!;
  const src: J = { at: '2027-01-02 10:29', from: '2026-11-17', d: { SP: { B0SP000001: run('2026-11-17', '2027-01-01', [100, 5, 2, 1, 10]) }, CPC: { B0CPC00001: run('2026-11-17', '2027-01-01', [50, 2, 1, 0, 0]) } } };
  await docs.write('main', 'adsAsinDay', src);
  const state = async (): Promise<J> => JSON.parse((await t.services.props!.getProperty(AM_KEY)) || '{}');
  return { t, d, docs, src, state, clock: t.clock, read: async (): Promise<J> => docs.read('main', AM_CACHE) };
}

test('once a day, from 12:00: December is added up for both brands and kept; the second look of the day does nothing', async () => {
  const s = await setup('2027-01-02T06:00:00Z');                           // 11:30 in India
  same((await adMonthsTick(s.d)).details, { note: 'waits for 12:00' });
  same(await s.read(), null);
  s.clock.set('2027-01-02T06:40:00Z');
  const r = await adMonthsTick(s.d);
  same([r.rows, r.details!.wrote, r.details!.source], [2, ['SP 2026-12', 'CPC 2026-12'], '2027-01-02 10:29']);
  const c = await s.read();
  same([c.v, Object.keys(c.d.SP), Object.keys(c.d.CPC)], [1, ['2026-12'], ['2026-12']]);
  same(c.d.SP['2026-12'], { from: '2026-12-01', to: '2026-12-31', at: '2027-01-02 12:10', rows: [['B0SP000001', 62, 310, 31, 155, 3100]] });
  same(c.d.CPC['2026-12'].rows, [['B0CPC00001', 31, 0, 0, 62, 1550]]);
  same((await adMonthsTick(s.d)).details, { note: 'done for today' });
  assert.match(adMonthsSummary(await s.state()), /last added up 2027-01-02 12:10: SP 2026-12, CPC 2026-12 · months kept: SP 1, CPC 1/);
});

test('a kept month stays when its days have left the 45 days; while it is inside, it is added up again; it is never made smaller', async () => {
  const s = await setup();
  await adMonthsTick(s.d);
  // the next day the ad sales of December have grown (they count 30 days after a click): the month is written again
  s.clock.set('2027-01-03T06:40:00Z');
  s.src.d.SP.B0SP000001['2026-12-31'] = [100, 5, 2, 2, 25];
  await s.docs.write('main', 'adsAsinDay', s.src);
  same((await adMonthsTick(s.d)).details!.wrote, ['SP 2026-12', 'CPC 2026-12']);
  same((await s.read()).d.SP['2026-12'].rows, [['B0SP000001', 62, 325, 32, 155, 3100]]);
  // a night whose report came in short: the kept month stays, and the state says so
  s.clock.set('2027-01-04T06:40:00Z');
  for (const day of Object.keys(s.src.d.SP.B0SP000001)) if (day >= '2026-12-20' && day <= '2026-12-31') s.src.d.SP.B0SP000001[day] = [0, 0, 0, 0, 0];
  await s.docs.write('main', 'adsAsinDay', s.src);
  const r = await adMonthsTick(s.d);
  same([r.details!.wrote, (r.details!.held as string[]).length], [['CPC 2026-12'], 1]);
  assert.match((r.details!.held as string[])[0]!, /^SP 2026-12: the new sum 38 is under the kept 62$/);
  same((await s.read()).d.SP['2026-12'].rows, [['B0SP000001', 62, 325, 32, 155, 3100]]);
  // 20 January: December's first days have left the 45 days. Nothing to add up, and December is still there
  s.clock.set('2027-01-20T06:40:00Z');
  await s.docs.write('main', 'adsAsinDay', { at: '2027-01-20 10:29', from: '2026-12-05', d: { SP: { B0SP000001: run('2026-12-05', '2027-01-19', [100, 5, 2, 1, 10]) }, CPC: {} } });
  same((await adMonthsTick(s.d)).details!.wrote, []);
  same(Object.keys((await s.read()).d.SP), ['2026-12']);
  assert.match(adMonthsSummary(await s.state()), /no finished month inside the 45 days · months kept: SP 1, CPC 1/);
  // 2 February: January is whole and joins December
  s.clock.set('2027-02-02T06:40:00Z');
  await s.docs.write('main', 'adsAsinDay', { at: '2027-02-02 10:29', from: '2026-12-18', d: { SP: { B0SP000001: run('2026-12-18', '2027-02-01', [100, 5, 2, 1, 10]) }, CPC: {} } });
  same((await adMonthsTick(s.d)).details!.wrote, ['SP 2027-01']);
  same(Object.keys((await s.read()).d.SP), ['2026-12', '2027-01']);
  same(Object.keys((await s.read()).d.CPC), ['2026-12']);                     // a brand with nothing new keeps what it has
});

test('nothing saved yet: no cache is written, and it says so; --reset runs it whatever the hour', async () => {
  const t = timers13(new Amazon13(), { orders: await ordersOf([]), env: { MIRROR_SKIP: AM_CACHE } });
  t.clock.set('2027-01-02T06:40:00Z');
  const d = t.deps(false);
  const r = await adMonthsTick(d);
  same([r.rows, r.details], [0, { wrote: [], source: 'adsAsinDay is not written yet' }]);
  same(await t.services.cacheDocs!.read('main', AM_CACHE), null);
  t.clock.set('2027-01-03T01:00:00Z');                                      // 06:30 in India: before 12:00
  await AD_MONTHS_TIMER.reset!(d);
  same((await adMonthsTick(d)).details!.source, 'adsAsinDay is not written yet');
});

test('its switch is its own cache name; by hand before that it is a side run, and the docs have the steps', async () => {
  same([liveCheck(AD_MONTHS_TIMER.writes, [AM_CACHE], AD_MONTHS_TIMER.waiting([])).live, liveCheck(AD_MONTHS_TIMER.writes, [], []).live], [true, false]);
  same([AD_MONTHS_TIMER.noAmazon, AD_MONTHS_TIMER.writes], [true, [AM_CACHE]]);
  const amazon = new Amazon13(), t = timers13(amazon, { orders: await ordersOf([]), env: { MIRROR_SKIP: '' } });
  t.clock.set('2027-01-02T06:40:00Z');
  const out: string[] = [], code = await adsByHand(t.services, ['admonths', '--reset'], { out: l => out.push(l) }, { now: t.clock.now, log: t.log });
  same(code, 0);
  assert.match(out.join('\n'), /SIDE RUN/);
  same(amazon.calls.filter(c => c.api !== 'apps').length, 0);                // no Amazon call
  const doc = readFileSync(new URL('../../docs/fill-listing.md', import.meta.url), 'utf8');
  assert.ok(doc.includes("s/^MIRROR_SKIP=.*/&," + AM_CACHE + '/') && doc.includes('s/,' + AM_CACHE + '//'), 'docs/fill-listing.md gives the line in and the line out');
});
