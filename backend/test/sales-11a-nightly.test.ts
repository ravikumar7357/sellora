/* Batch 11a: the nightly's `daily` and `shop` steps (Nightly.gs nPhaseOrders_(…'daily') and nPhaseShop_), the `daily` cache,
 * and the hold that keeps the nightly from going live while the ERP still needs Apps Script's shopSku. Side runs by hand and
 * single steps, with the stand-in Amazon + Shopify and a fake clock (test/sales-11-standin.ts). No real Amazon, Shopify,
 * database or mail. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { liveCheck } from '../src/core/jobs/live.ts';
import { Scheduler } from '../src/core/jobs/scheduler.ts';
import { moduleJobs } from '../src/modules/index.ts';
import { adsByHand } from '../src/modules/ads/timers/by-hand.ts';
import { NIGHTLY_TIMER } from '../src/modules/ads/timers/jobs.ts';
import {
  NIGHTLY_HOLDS, NIGHTLY_NOT_HERE, NIGHTLY_PHASES, nPhaseOrders_, nPhaseShop_, nState_, nSaveState_, nightlyTick, nightlyWaiting,
  type StepCtx,
} from '../src/modules/ads/timers/nightly.ts';
import { weeklyKeys_ } from '../src/modules/ads/weekly.ts';
import { SIDE_BATCHES } from '../../tools/parity.ts';
import { order, ordersOf, same } from './ads-standin.ts';
import { MIN, T0, asin, runsOf, type J } from './ads-13-standin.ts';
import { Amazon11, shopOrder, timers11 } from './sales-11-standin.ts';
import { KEEP_WEEKS } from '../src/modules/ads/timers/keep-weeks.ts';

const TODAY = '2026-12-08';
const HOLD = 'the ERP does not build shopSku / shopSkuCPC itself yet: turning off Apps Script\'s nightly would stop them (NIGHTLY_ERP_BUILDS_SHOPSKU = false; docs/runbook.md, the blocker)';

const orders = () => ordersOf([
  order('SP', '2026-11-30', 'o1', asin('SP'), 2, 40), order('SP', '2026-11-30', 'o1b', asin('SP'), 1, 9.99), order('SP', '2026-12-02', 'o2', asin('SP'), 1, 20.5),
  order('CPC', '2026-12-01', 'o3', asin('CPC'), 3, 60),
]);
/** Ridhi's store: two paid orders and a voided one on 5 Dec; 20 Nov; 6 and 7 Oct (7 Oct is the day the walk never reads);
 *  a day 23 months back. CPC's store has an order too: the nightly never reads it. */
function shopOrders(a: Amazon11) {
  a.shop.orders.ridhi = [
    shopOrder('2026-12-05', 2, 15.5), shopOrder('2026-12-05', 1, 10, { hh: '23' }), shopOrder('2026-12-05', 5, 99, { status: 'voided' }),
    shopOrder('2026-11-20', 1, 30), shopOrder('2026-10-06', 1, 12, { offset: '-07:00' }), shopOrder('2026-10-07', 4, 25, { offset: '-07:00' }),
    shopOrder('2025-01-10', 3, 7),
  ];
  a.shop.orders.cpc = [shopOrder('2026-12-05', 1, 50)];
}
function allWeeksHeld(weeks: string[]): Record<string, number> {
  const have: Record<string, number> = {};
  for (const w of weeks.slice(0, -1)) for (const b of ['SP', 'CPC']) have[b + '|' + w] = 2;
  return have;
}
async function setup(o: { env?: Record<string, string>; noOrders?: boolean } = {}) {
  const amazon = new Amazon11();
  shopOrders(amazon);
  const t = timers11(amazon, { orders: o.noOrders ? null : await orders(), ...(o.env ? { env: o.env } : {}) });
  const d = t.deps(true);
  amazon.appsState = { ...amazon.appsState, sessHave: allWeeksHeld(weeklyKeys_(d, KEEP_WEEKS)) };
  const ctx = (): StepCtx => ({ d, left: () => 4.5 * MIN - (t.clock.now() - start), wrote: [] });
  let start = t.clock.now();
  const restart = () => { start = t.clock.now(); };
  return { amazon, t, d, ctx, restart, docs: t.services.cacheDocs! };
}
const DAILY_SHOP = { '2026-12-05': [41, 3, 2], '2026-11-20': [30, 1, 1], '2026-10-06': [12, 1, 1], '2025-01-10': [21, 3, 1] };

test('11a side run by hand: daily (the orders, both brands) → shop (Ridhi\'s Shopify, 60 days a step back 800 days) → the `daily` cache, side_ copy only; then the rest of the pass', async () => {
  const { amazon, t, docs } = await setup();
  const out: string[] = [];
  const code = await adsByHand(t.services, ['nightly', '--until-done'], { out: l => out.push(l) }, { now: t.clock.now, log: t.log });
  assert.equal(code, 0, out.join('\n'));
  assert.match(out[0]!, /^nightly: SIDE RUN — writes side_ copies only \(side_nightly, side_NIGHTLY_STATE\), never a real name\. Not live: not in MIRROR_SKIP: daily, weekly, .*, sessions; the ERP does not build shopSku \/ shopSkuCPC itself yet/);
  assert.match(out[3]!, /^tick 1: ok · day 2026-12-08 · phase sess · .* · wrote side_daily, side_weekly, side_dailyAsin, side_ads, /);
  assert.equal(out.at(-1), 'The pass is done.');
  const daily = await docs.read('main', 'side_daily') as J;
  same(daily, { at: '2026-12-08 05:30', d: { SP: { '2026-11-30': [49.99, 3, 2], '2026-12-02': [20.5, 1, 1] }, CPC: { '2026-12-01': [60, 3, 1] }, SHOP: DAILY_SHOP } });
  assert.equal(await docs.read('main', 'daily'), null, 'the real `daily` is the mirror\'s');
  // Ridhi's store only, GET orders.json only; 13 slices, newest first: each reads 61 days and skips the day before it
  const shop = amazon.shop.calls;
  assert.ok(shop.every(c => c.store === 'ridhi' && c.method === 'GET' && c.path === '/admin/api/2024-10/orders.json'));
  const first = shop.filter(c => c.q.created_at_min);
  same(first.slice(0, 3).map(c => [c.q.created_at_min, c.q.created_at_max]), [
    ['2026-10-07T00:00:00Z', '2026-12-08T23:59:59Z'], ['2026-08-06T00:00:00Z', '2026-10-07T23:59:59Z'], ['2026-06-05T00:00:00Z', '2026-08-06T23:59:59Z']]);
  assert.equal(first.length, 13);
  same([first[0]!.q.status, first[0]!.q.limit, first[0]!.q.fields], ['any', '250', 'id,created_at,financial_status,line_items']);
  const st = await nState_(t.deps(true));
  same([st.phase, st.shopTo, st.shopNote, st.lastError], ['done', '2024-09-27', undefined, undefined]);
  same(t.logs.filter(l => l.msg === 'nightly: step skipped').map(l => l.o), [{ phase: 'shopSku', why: 'stays with the ERP', next: 'weekly' }]);
  assert.ok(t.logs.some(l => l.msg === 'merge daily: 15 slice(s) written, 15 counted, 0 dropped as repeats'));
  same(runsOf(t.jobLog).map(r => r.job), ['side_nightly', 'side_nightly', 'side_nightly']);
  same(t.services.mail.sentCount, { logged: 0, sent: 0 });
  void T0;
});

test('11a shop: no Shopify settings → a note, `daily` without SHOP; an empty store → SHOP {}; a Shopify error ends the walk (lastError, no mail) and `daily` keeps the days read so far', async () => {
  let x = await setup({ env: { SHOPIFY_TOKEN: '' } });
  let st: J = { day: TODAY, phase: 'shop', book: 0, row: 2, acc: {} };
  same(await nPhaseShop_(st, x.ctx()), true);
  same([st.phase, st.shopNote], ['shopSku', 'Shopify skipped â€” SHOPIFY_STORE / SHOPIFY_TOKEN not set.']);
  same(await x.docs.read('main', 'side_daily'), { at: '2026-12-08 05:30', d: {} });
  same(x.amazon.shop.calls.length, 0);

  x = await setup();
  x.amazon.shop.orders.ridhi = [];
  st = { day: TODAY, phase: 'shop', book: 0, row: 2, acc: {} };
  while (st.phase === 'shop') await nPhaseShop_(st, x.ctx());
  same((await x.docs.read('main', 'side_daily') as J).d, { SHOP: {} });

  // the daily step's own slices first, then a Shopify 500 on the second slice
  x = await setup();
  x.amazon.shop.fails = (_s, _n, c) => (String(c.q.created_at_min).startsWith('2026-08-06') ? 500 : undefined);
  st = { day: TODAY, phase: 'daily', book: 0, row: 2, acc: {} };
  while (st.phase === 'daily') await nPhaseOrders_(st, 'daily', x.ctx());
  same([st.phase, st.shopTo], ['shop', '']);
  while (st.phase === 'shop') await nPhaseShop_(st, x.ctx());
  same([st.phase, st.shopTo, st.lastError, st.lastErrorAt], ['shopSku', '2026-10-07', 'shopify: Shopify 500: {"errors":"stand-in 500"}', '2026-12-08 05:30']);
  same((await x.docs.read('main', 'side_daily') as J).d.SHOP, { '2026-12-05': [41, 3, 2], '2026-11-20': [30, 1, 1] });
  same(x.t.services.mail.sentCount, { logged: 0, sent: 0 });
  same(await x.t.services.scratch!.readRaw('side_nightly', 'daily'), []);          // emptied once `daily` is written
});

test('11a shop: a slice the page walk could not finish in time is asked again (the later read wins), and the tick stops; then the walk goes on', async () => {
  const x = await setup();
  x.amazon.shop.pageSize = 1;
  // the first page of the second slice takes 4.4 minutes: its walk runs out of time with a page still to read
  x.amazon.shop.onCall = (_c, n) => { if (n === 5) x.t.clock.t += 4.4 * MIN; };
  const st: J = { day: TODAY, phase: 'shop', book: 0, row: 2, acc: {} };
  x.restart();
  same(await nPhaseShop_(st, x.ctx()), true);                                     // slice 1: five pages (7 Oct is read, then trimmed)
  same(await nPhaseShop_(st, x.ctx()), false);                                    // slice 2: out of time → stop this tick
  same([st.phase, st.shopTo], ['shop', '2026-10-07']);
  const raw = await x.t.services.scratch!.readRaw('side_nightly', 'daily') as J[];
  same(raw.map(p => [p.k, Object.keys(p.d)]), [['shop|2026-10-08|2026-12-07', ['2026-12-05', '2026-11-20']], ['shop|2026-08-07|2026-10-06', ['2026-10-06']]]);
  x.restart();
  while (st.phase === 'shop') await nPhaseShop_(st, x.ctx());
  same((await x.docs.read('main', 'side_daily') as J).d.SHOP, DAILY_SHOP);
  assert.ok(x.t.logs.some(l => /^merge daily: 14 slice\(s\) written, 13 counted, 1 dropped as repeats$/.test(l.msg)));
});

test('11a daily: the orders scan fails → straight to weekly (no shop, no `daily` cache that day), one mail; a crash inside a step stays in the state', async () => {
  const x = await setup({ noOrders: true });
  await nSaveState_(x.d, { sessHave: allWeeksHeld(weeklyKeys_(x.d, KEEP_WEEKS)) });
  await nightlyTick(x.d);
  const st = await nState_(x.d);
  assert.match(st.lastError, /^Could not open orders workbook #0: /);
  assert.equal(await x.docs.read('main', 'side_daily'), null);
  same(x.amazon.shop.calls.length, 0);
  same(x.t.logs.filter(l => l.msg === 'nightly: step skipped').length, 0);
  assert.ok(x.t.logs.filter(l => /mail/i.test(l.msg) || /Pricing-API nightly orders scan \(daily\)/.test(JSON.stringify(l.o))).length >= 1);

  const y = await setup();
  y.t.services.scratch!.append = async () => { throw new Error('scratch table down'); };
  const r = await y.t.services.runner.runJob('side_nightly', () => nightlyTick(y.d));
  same([r.status, r.details!.lastError, (await nState_(y.d)).phase], ['ok', 'scratch table down', 'daily']);
});

test('11a hold: daily and shop are in, so nothing is missing — but the nightly stays WAITING while the ERP needs Apps Script\'s shopSku; flipping the hold is the only way live', async () => {
  same(Object.keys(NIGHTLY_PHASES).sort(), ['adsAsk', 'adsGet', 'daily', 'sess', 'shop', 'weekly']);
  same(NIGHTLY_NOT_HERE, { shopSku: 'stays with the ERP' });
  same([NIGHTLY_HOLDS.NIGHTLY_ERP_BUILDS_SHOPSKU, nightlyWaiting(), NIGHTLY_TIMER.waiting([])], [false, [HOLD], [HOLD]]);
  const all = [...NIGHTLY_TIMER.writes];
  same(all, ['daily', 'weekly', 'dailyAsin', 'ads', 'adsAsin', 'adsAsinDay', 'srchTerm', 'targeting', 'adGroup', 'placement', 'sessions']);
  assert.equal(liveCheck(all, all, NIGHTLY_TIMER.waiting(all)).live, false, 'every name in MIRROR_SKIP is not enough');
  const x = await setup({ env: { MIRROR_SKIP: all.join(',') } });
  const sch = (skip: string[]) => {
    const s = new Scheduler({ runner: x.t.services.runner, tz: 'Asia/Kolkata', timersOn: true, mirrorSkip: skip,
      logger: { info: () => undefined }, now: () => new Date(T0), setTimer: () => 1, clearTimer: () => undefined });
    s.start(moduleJobs(x.t.services).jobs);
    return [...s.planned.keys()].filter(k => k === 'nightly' || k === 'v2');
  };
  same(sch(all), []);
  NIGHTLY_HOLDS.NIGHTLY_ERP_BUILDS_SHOPSKU = true;
  try {
    same(nightlyWaiting(), []);
    assert.equal(liveCheck(all, all, NIGHTLY_TIMER.waiting(all)).live, true);
    same(sch(all), ['nightly']);
    same(sch(all.slice(1)), []);                                  // still every name, `daily` included
  } finally {
    NIGHTLY_HOLDS.NIGHTLY_ERP_BUILDS_SHOPSKU = false;
  }
});

test('11a parity: --side batch-11a compares the daily cache', () => {
  same(SIDE_BATCHES['batch-11a'], ['daily']);
});
