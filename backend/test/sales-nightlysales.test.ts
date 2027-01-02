/* Sales from Amazon, switch 2 (2 Jan 2027, Vishesh): the timer nightlysales builds daily, weekly, dailyAsin, v2_weekly and v2_dailyAsin from
 * Sellora's own orders (src/modules/ads/timers/nightly-sales.ts), in the morning and once the US day is over, and publishes nothing shorter than
 * what is there. Stand-in orders and a fake clock: no real Amazon, Apps Script, database or mail. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ORDERS_AMAZON_STATE } from '../src/core/data/orders-upto.ts';
import { MemoryOrdersStore } from '../src/core/db/orders.ts';
import { liveCheck } from '../src/core/jobs/live.ts';
import { adsByHand } from '../src/modules/ads/timers/by-hand.ts';
import { MATCH_TIMER, NIGHTLY_SALES_TIMER, NIGHTLY_TIMER, V2_TIMER } from '../src/modules/ads/timers/jobs.ts';
import { NIGHTLY_HOLDS } from '../src/modules/ads/timers/nightly.ts';
import { NS_CACHES, NS_WAIT_MIN, nightlySalesTick, nsDue_, nsHolds, nsReset, nsState_, nsSummary } from '../src/modules/ads/timers/nightly-sales.ts';
import { SIDE_BATCHES } from '../../tools/parity.ts';
import { order, ordersOf, same } from './ads-standin.ts';
import { Amazon13, MIN, asin, timers13, type J } from './ads-13-standin.ts';
import { OrdersAmazon, order as amzOrder, ordersRig } from './orders-amazon-standin.ts';

const SKIP = NS_CACHES.join(',');
const A = asin('SP'), B = asin('SP', 2), C = asin('CPC');
const shift = (d: string, n: number) => new Date(Date.parse(d + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10);
/** 40 days of orders to `last`: Ridhi 2 × A ($20) and 1 × B ($5) in ONE order a day, CPC 1 × C ($7). */
const lines = (last: string, n = 40) => Array.from({ length: n }, (_, i) => shift(last, i - n + 1)).flatMap(day => [
  order('SP', day, 's' + day, A, 2, 20), order('SP', day, 's' + day, B, 1, 5), order('CPC', day, 'c' + day, C, 1, 7)]);
const pulled = (sp: string, cpc: string) => JSON.stringify({ SP: { lastOrd: Date.parse(sp) + 5 * MIN, lastAsk: Date.parse(sp) }, CPC: { lastOrd: Date.parse(cpc) } });

async function setup(o: { at?: string; last?: string; list?: ReturnType<typeof order>[]; env?: Record<string, string>; side?: boolean } = {}) {
  const amazon = new Amazon13(), orders: MemoryOrdersStore = await ordersOf(o.list ?? lines(o.last ?? '2026-12-07'));
  const t = timers13(amazon, { orders, env: { MIRROR_SKIP: SKIP, ...(o.env ?? {}) } });
  t.clock.set(o.at ?? '2026-12-08T00:00:00Z');                       // 05:30 in India, 16:00 on 7 Dec in California
  const d = t.deps(!!o.side), docs = t.services.cacheDocs!, told: string[] = [];
  d.alert = (job, msg) => { told.push(job + ' :: ' + msg); };
  const read = async (n: string): Promise<J> => docs.read('main', n);
  const pass = async () => { let r: J = {}; for (let i = 0; i < 6; i++) { r = await nightlySalesTick(d); if ((await nsState_(d)).phase === 'done') return r; t.clock.t += 10 * MIN; } return r; };
  return { amazon, t, d, docs, told, orders, read, pass, props: t.services.props! };
}

test('a pass: five caches from the same orders, in the shapes the pages read; no Amazon and no Apps Script call', async () => {
  const s = await setup({ last: '2026-12-07' });
  const r = await s.pass();
  same(r.details.wrote, [...NS_CACHES]);
  const [daily, weekly, days, v2w, v2d] = await Promise.all(NS_CACHES.map(s.read));
  same([daily.d.SP['2026-12-07'], daily.d.CPC['2026-12-07'], Object.keys(daily.d)], [[25, 3, 1], [7, 1, 1], ['SP', 'CPC']]);
  same([weekly.rows.SP[A]['2026-11-29'], v2w.rows.SP[A]['2026-11-29']], [[14, 140], [14, 140, 7]]);
  same([days.d.SP[B]['2026-12-07'], v2d.d.SP[B]['2026-12-07'], days.from === v2d.from], [[1, 5], [1, 5, 1], true]);
  same([daily.at, weekly.at, days.at, v2w.at, v2d.at], Array(5).fill('2026-12-08 05:30'));
  same([weekly.check.bad, weekly.check.checked > 4], [[], true]);
  same([s.amazon.calls.length, s.told], [0, []]);
});

test('when: in the morning, and once the US day is over AND both brands\' orders were pulled after it; a brand that does not come is waited for, then named', async () => {
  const s = await setup({ at: '2026-12-07T23:00:00Z' });              // 04:30 in India
  const due = async (at: string, st: J) => { s.t.clock.set(at); return nsDue_(s.d, st); };
  const done = { am: '2026-12-08', us: '2026-12-07', phase: 'done' };
  same(await due('2026-12-07T23:00:00Z', { am: '2026-12-07', us: '2026-12-07' }), null);
  same(await due('2026-12-07T23:30:00Z', { am: '2026-12-07', us: '2026-12-07' }), { why: 'the morning pass', am: '2026-12-08' });
  same(await due('2026-12-08T07:50:00Z', done), null);                 // 23:50 in California: the day is not over
  await s.props.setProperty(ORDERS_AMAZON_STATE, pulled('2026-12-08T07:30:00Z', '2026-12-08T08:40:00Z'));
  same(await due('2026-12-08T08:50:00Z', done), null);                 // over, but Ridhi's orders were asked for at 23:30
  await s.props.setProperty(ORDERS_AMAZON_STATE, pulled('2026-12-08T08:31:00Z', '2026-12-08T08:40:00Z'));
  same(await due('2026-12-08T08:50:00Z', done), { why: 'the US day 2026-12-07 is over', us: '2026-12-08' });
  await s.props.setProperty(ORDERS_AMAZON_STATE, pulled('2026-12-06T08:31:00Z', '2026-12-08T08:40:00Z'));
  same(await due(new Date(Date.parse('2026-12-08T08:00:00Z') + (NS_WAIT_MIN - 1) * MIN).toISOString(), done), null);
  same(await due(new Date(Date.parse('2026-12-08T08:00:00Z') + NS_WAIT_MIN * MIN).toISOString(), done), { why: 'the US day 2026-12-07 is over (no orders pulled since for Ridhi)', us: '2026-12-08' });
  // in summer US midnight is 12:30 in India: the same rule, by California's own clock
  await s.props.setProperty(ORDERS_AMAZON_STATE, pulled('2026-07-02T07:31:00Z', '2026-07-02T07:32:00Z'));
  same((await due('2026-07-02T07:40:00Z', { am: '2026-07-02', us: '2026-07-01' }))!.us, '2026-07-02');
});

test('two passes a day, and nothing in between: yesterday is whole after the second one', async () => {
  const s = await setup({ last: '2026-12-07' });
  await s.pass();
  same((await nightlySalesTick(s.d)).details!.note, 'nothing to do');
  // the evening's orders come in with the pull after US midnight
  const all = [...lines('2026-12-07'), order('SP', '2026-12-07', 'late', B, 4, 20)];
  const again = await ordersOf(all);
  for (const b of ['SP', 'CPC'] as const) for (const ym of Object.keys(await again.monthCounts(b))) await s.orders.replaceMonth(b, ym, (await again.monthRows(b, ym, 0, 99)).map(({ brand: _b, seq: _s, ...l }) => l));
  s.t.clock.set('2026-12-08T08:50:00Z');
  await s.props.setProperty(ORDERS_AMAZON_STATE, pulled('2026-12-08T08:31:00Z', '2026-12-08T08:33:00Z'));
  await s.pass();
  same([(await s.read('daily')).d.SP['2026-12-07'], (await s.read('v2_dailyAsin')).d.SP[B]['2026-12-07']], [[45, 7, 2], [5, 25, 2]]);
  const st = await nsState_(s.d);
  same([st.am, st.us, st.phase, st.against, st.upTo], ['2026-12-08', '2026-12-08', 'done', { SP: 0, CPC: 0 }, { SP: '2026-12-07', CPC: '2026-12-07' }]);
  assert.match(nsSummary(st), /orders to Ridhi 2026-12-07, CPC 2026-12-07 · last 30 finished days against the figures there: Ridhi 0%, CPC 0%/);
});

test('nothing shorter is published: the caches there stay, and it is told', async () => {
  const list = lines('2026-12-07');
  const old = { at: '2026-12-08 05:12', d: { SP: Object.fromEntries(list.filter(x => x.brand === 'SP' && x.asin === A).map(x => [x.day_pt, [25, 3, 1]])), CPC: Object.fromEntries(list.filter(x => x.brand === 'CPC').map(x => [x.day_pt, [7, 1, 1]])), SHOP: { '2026-12-01': [1, 1, 1] } } };
  const held = async (keep: (x: ReturnType<typeof order>) => boolean) => {
    const s = await setup({ list: list.filter(keep) });
    await s.docs.write('main', 'daily', old);
    await s.pass();
    same([(await s.read('daily')).at, await s.read('weekly'), s.told.length], [old.at, null, 1]);
    const st = await nsState_(s.d);
    same([st.phase, st.held.why], ['done', s.told[0]!.match(/stay\. (.*)\.$/)![1]]);
    return st.held.why as string;
  };
  same(await held(x => x.brand === 'CPC'), 'Ridhi: no orders at all');
  same(await held(x => x.brand === 'SP' || x.day_pt !== '2026-11-25'), 'CPC: no orders for 2026-11-25, which the figures there have');
  same(await held(x => x.asin !== B), 'Ridhi: the last 30 finished days come to 20% less than the figures there');
  // a day the sheets lack is no reason, nor is the newest day, which they may have read later
  same([nsHolds({ SP: { '2026-12-01': [5, 1, 1] }, CPC: { '2026-12-01': [5, 1, 1] } }, { SP: {}, CPC: { '2026-12-01': [5, 1, 1], '2026-12-07': [5, 1, 1] } }, '2026-12-08'), ''], ['', '']);
});

test('orders that land during a pass: everything is added up once more; an order read that fails is tried again, and given up in the end', async () => {
  const s = await setup();
  await s.props.setProperty(ORDERS_AMAZON_STATE, pulled('2026-12-07T20:00:00Z', '2026-12-07T20:00:00Z'));
  const read = s.orders.monthRows.bind(s.orders);
  let n = 0;
  s.orders.monthRows = async (...a) => { if (++n === 1) await s.props.setProperty(ORDERS_AMAZON_STATE, pulled('2026-12-07T23:59:00Z', '2026-12-07T20:00:00Z')); return read(...a); };
  await s.pass();
  assert.ok(s.t.logs.some(l => /adding up once more/.test(l.msg)));
  same((await s.read('daily')).d.SP['2026-12-07'], [25, 3, 1]);

  const f = await setup();
  f.orders.monthRows = async () => { throw new Error('the database is away'); };
  for (let i = 0; i < 8; i++) { await nightlySalesTick(f.d); f.t.clock.t += 10 * MIN; }
  const st = await nsState_(f.d);
  same([st.phase, st.fails, f.told.length, await f.read('daily')], ['done', 6, 6, null]);
  assert.match(f.told[5]!, /Given up until the next pass/);
});

test('its switch: live only with all five names in MIRROR_SKIP; the PPC halves keep waiting; the whole nightly, once live, takes over', async () => {
  same(liveCheck(NIGHTLY_SALES_TIMER.writes, [...NS_CACHES], NIGHTLY_SALES_TIMER.waiting([...NS_CACHES])).live, true);
  for (const n of NS_CACHES) same(liveCheck(NIGHTLY_SALES_TIMER.writes, NS_CACHES.filter(x => x !== n), []), { live: false, missing: [n], waiting: [] });
  for (const t of [NIGHTLY_TIMER, V2_TIMER, MATCH_TIMER]) same(liveCheck(t.writes, [...NS_CACHES], t.waiting([...NS_CACHES])).live, false);
  const all = [...new Set([...NIGHTLY_TIMER.writes, ...NS_CACHES])];
  NIGHTLY_HOLDS.NIGHTLY_ERP_BUILDS_SHOPSKU = true;
  try { same(NIGHTLY_SALES_TIMER.waiting(all), ['the nightly is live here and builds these caches itself']); } finally { NIGHTLY_HOLDS.NIGHTLY_ERP_BUILDS_SHOPSKU = false; }
  same(SIDE_BATCHES['batch-sales-2'], [...NS_CACHES]);
  const doc = readFileSync(new URL('../../docs/fill-listing.md', import.meta.url), 'utf8');
  assert.ok(doc.includes("s/^MIRROR_SKIP=.*/&," + SKIP + '/'), 'docs/fill-listing.md gives the line that adds the five names');
  assert.ok(doc.includes('s/,' + SKIP + '//'), '…and the one that takes them out again');
});

test('by hand before the switch: a side run, side_ copies only, and the screen says how far the figures are from the sheets\' own', async () => {
  const s = await setup({ env: { MIRROR_SKIP: '' } });
  const now = { at: '2026-12-08 05:20' };
  for (const n of NS_CACHES) s.amazon.appsCaches[n] = { ...now };
  await s.docs.write('main', 'daily', { at: '2026-12-08 05:12', d: { SP: { '2026-12-01': [20, 2, 1] }, CPC: { '2026-12-01': [7, 1, 1] } } });
  s.t.clock.set('2026-12-08T01:00:00Z');
  const out: string[] = [];
  const code = await adsByHand(s.t.services, ['nightlysales', '--until-done'], { out: l => out.push(l) }, { now: s.t.clock.now, log: s.t.log });
  same(code, 0);
  assert.match(out.join('\n'), /SIDE RUN/);
  assert.match(out.join('\n'), /against the figures there: Ridhi \+25%, CPC 0%/);
  same([(await s.read('daily')).at, (await s.read('side_daily')).d.SP['2026-12-01'], await s.read('weekly')], ['2026-12-08 05:12', [25, 3, 1], null]);
  await nsReset(s.d);
  same((await nsState_(s.d)).reset, true);
});

test('the orders pull follows the end of the US day, only while the product sales are built here: one report more a day', async () => {
  const run = async (afterMidnight: boolean) => {
    const amz = new OrdersAmazon();
    amz.orders.SP = [amzOrder('1', '2026-12-11T18:00:00Z', 'NAP-1'), amzOrder('2', '2026-12-13T07:50:00Z', 'NAP-1')];
    const r = ordersRig(amz, '2026-12-12T18:30:00Z', {}, { afterMidnight });
    await r.run('SP');
    const asked: string[] = [];
    for (let t = Date.parse('2026-12-13T02:30:00Z'); t < Date.parse('2026-12-13T16:00:00Z'); t += 3600_000) {
      const n = amz.asked.length; r.clock.t = t;
      await r.run('SP');
      if (amz.asked.length > n) asked.push(new Date(t).toISOString().slice(11, 16) + ((await r.orders.monthCounts('SP'))['2026-12'] === 2 ? ' whole' : ''));
    }
    return asked;
  };
  same(await run(false), ['02:30', '09:30 whole', '16:30 whole'].slice(0, 2));
  same(await run(true), ['02:30', '08:30 whole', '15:30 whole']);          // 08:30 UTC = half past midnight in California
});
