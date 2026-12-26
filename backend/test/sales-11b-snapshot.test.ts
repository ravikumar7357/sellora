/* Batch 11b-3: the snapshot's parts — Vansh's liveYoy_ / liveRange_ / liveHist_ called as they are (with liveSnapshot_'s
 * days, through the side view) and liveRecentTick_ (cache recent: the last 7 Pacific days from Amazon's Sales API), translated
 * from SalesLive.gs; then the job writes its snapshot (side_liveSnapshot, or the live_snapshot row).
 * NO SHOPIFY (19 Dec 2026, Vansh — a deliberate change): liveShopCpcTick_ and the cache shopCPC are gone, and liveRecentTick_
 * never asks a Shopify store, even with every SHOPIFY_* setting set (the stand-in store records any call: none expected).
 * Stand-ins only (test/sales-11-standin.ts): no real Amazon, Shopify, Meta, database or mail. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isAdsWrite, isSpWrite, knownRead } from '../src/core/amazon/writes.ts';
import { adsByHand } from '../src/modules/ads/timers/by-hand.ts';
import { liveHist_, liveRange_, liveYoy_ } from '../src/modules/sales/live.ts';
import { LIVE_PARTS, LIVE_SNAP_PARTS, liveTick, liveWaiting } from '../src/modules/sales/timers/job.ts';
import { liveCtx } from '../src/modules/sales/timers/deps.ts';
import { LIVE_COPY_KEYS } from '../src/modules/sales/timers/ads.ts';
import { liveRecentTick_ } from '../src/modules/sales/timers/snapshot.ts';
import { same } from './ads-standin.ts';
import { MIN, T0, type J } from './ads-13-standin.ts';
import { Amazon11, liveRows, metricOf, shopOrder, timers11, withParts } from './sales-11-standin.ts';
import './try-again-standin.ts';   // the waits between tries without chance: 2 s, 4 s, 8 s

// T0 = 2026-12-08 00:00 UTC = 7 Dec 16:00 Pacific
const DAY = '2026-12-07', LY = '2025-12-08', LW = '2026-11-30', YEST = '2026-12-06';
const AT0 = new Date(T0).toISOString(), TRIED = 14_000,   // a 500 is tried 4 times: 2 + 4 + 8 s on the clock
  AT15 = new Date(T0 + 15 * MIN + TRIED).toISOString();
const WEEK = ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06'];
/** The 11b-4 parts: left out of this file's job runs (their own tests: sales-11b-months, sales-11b-msi). */
const STILL = ['liveMonthsTick_', 'liveAmzTick_', 'liveMonthsPublish_ (the months copy)'];
const LATER = { months: null, amz: null, monthsCopy: null };

function setup(o: { env?: Record<string, string> } = {}) {
  const amazon = new Amazon11();
  amazon.adsRows = liveRows;
  const t = timers11(amazon, o.env ? { env: o.env } : {});
  const docs = t.services.cacheDocs!;
  const ctx = (side = true) => liveCtx(t.deps(side));
  const run = async (args: string[]) => {
    const out: string[] = [];
    const code = await adsByHand(t.services, args, { out: l => out.push(l) }, { now: t.clock.now, log: t.log });
    return { code, out };
  };
  return { amazon, t, docs, ctx, run };
}

/** A Sales API day as recent keeps it: [sales to the cent, units, orders]. */
const dayRow = (b: string, day: string) => { const f = metricOf(b, day, null); return [Math.round(f.sales * 100) / 100, f.units, f.orders]; };
const week = (b: string) => Object.fromEntries(WEEK.map(d => [d, dayRow(b, d)]));

test('yoy, range, hist: Vansh\'s own liveYoy_ / liveRange_ / liveHist_, handed liveSnapshot_\'s days (day, ly · 15 Nov – 1 Dec, 364 · day), through the side view; each brand its own figures; getOrderMetrics only', async () => {
  const { amazon, ctx } = setup();
  const x = ctx();
  const sp: J = await LIVE_PARTS.yoy!(x, 'SP'), cpc: J = await LIVE_PARTS.yoy!(x, 'CPC');
  same([sp.ok, sp.brand, sp.asOf, sp.day, sp.ly, sp.lw, cpc.brand, cpc.day, cpc.ly], [true, 'SP', AT0, DAY, LY, LW, 'CPC', DAY, LY]);
  // today so far by Pacific hour (16:00: hours 0–15); the same weekday last year and last week, whole; CPC its own figures
  same([sp.now.length, sp.now[0], cpc.now[0], sp.last.length, sp.last[0].t, sp.lastWeek[0].t], [16,
    { t: '2026-12-07T00:00-08:00', orders: 7, units: 14, items: 8, sales: 70.125 }, { t: '2026-12-07T00:00-08:00', orders: 14, units: 28, items: 15, sales: 140.125 },
    24, '2025-12-08T00:00-08:00', '2026-11-30T00:00-08:00']);
  same([sp.ads, sp.meta], [null, { configured: false }]);           // nothing in side_LIVE_ADS_SP yet · no META_TOKEN
  same(sp, await liveYoy_(x.sd, 'SP', DAY, LY));                    // exactly what live:yoy answers
  const range: J = await LIVE_PARTS.range!(x, 'CPC');
  same([range.ok, range.brand, range.from, range.to, range.lyFrom, range.lyTo, range.dates.length, Object.keys(range.now).length, Object.keys(range.last).length],
    [true, 'CPC', '2026-11-15', '2026-12-01', '2025-11-16', '2025-12-02', 17, 17, 17]);
  same([range.now['2026-11-15'].orders, range.last['2025-11-16'].orders], [230, 1232]);
  same(range, await liveRange_(x.sd, 'CPC', '2026-11-15', '2026-12-01', 364));
  // hist reads the caches only: run after recent, it carries this run's last days
  await LIVE_PARTS.recent!(x);
  const hist: J = await LIVE_PARTS.hist!(x);
  same([hist.ok, hist.from, hist.through, hist.recentAt, hist.d.SP[YEST], hist.d.CPC[YEST]], [true, '2024-09-28', YEST, AT0, [1060.13, 212, 106], [2120.13, 424, 212]]);
  same(hist, await liveHist_(x.sd, DAY));
  const asked = amazon.calls.filter(c => c.api === 'sp');
  assert.ok(asked.length > 0 && asked.every(c => knownRead(c.method, c.path) === 'getOrderMetrics' && !isSpWrite(c.method, c.path)), 'getOrderMetrics only: on the read-only list');
});

test('liveRecentTick_: the last 7 finished Pacific days again, both brands from the Sales API by day (sales to the cent); never a Shopify store (an old SHOP part dropped); to = yesterday; starts from the mirrored copy', async () => {
  const { amazon, docs, ctx } = setup();
  amazon.shop.orders.ridhi = [shopOrder('2026-12-07', 1, 50), shopOrder('2026-12-06', 2, 12.5), shopOrder('2026-12-04', 1, 0.1), shopOrder('2026-12-03', 1, 9)];
  amazon.shop.orders.cpc = [shopOrder('2026-12-06', 1, 1000)];
  const mirrored = { at: '2026-12-07T23:45:00.000Z', to: '2026-12-05', d: { SHOP_X: 1, SP: { '2026-11-29': [1, 1, 1] }, SHOP: { '2026-12-03': [3, 3, 3] } }, err: 'old' };
  await docs.write('main', 'recent', mirrored);                              // the real copy, from the mirror
  const x = ctx();
  await liveRecentTick_(x);
  const span = { start: '2026-11-30T00:00:00-08:00', end: '2026-12-07T00:00:00-08:00', gran: 'Day' };
  same(amazon.metricsAsked, [{ brand: 'SP', ...span }, { brand: 'CPC', ...span }]);
  same(amazon.shop.calls.length, 0);                                         // no Shopify: the stores are never asked
  same(dayRow('SP', '2026-11-30'), [1300.13, 260, 130]);
  // a brand's days replaced whole (29 Nov drops out: the nightly's figure stands for it); other keys kept
  same(await docs.read('main', 'side_recent'), { at: AT0, to: YEST,
    d: { SHOP_X: 1, SP: week('SP'), CPC: week('CPC') }, err: '' });
  same(x.wrote, ['recent']);
  same(await docs.read('main', 'recent'), mirrored);                         // the real copy is not touched
});

test('liveRecentTick_: a brand that fails (its error, 120 characters) or answers nothing keeps its last days; errors joined with " · "; a failing Shopify store changes nothing (never asked); without SHOPIFY_TOKEN the same', async () => {
  const { amazon, docs, ctx } = setup();
  const mirrored = { at: '2026-12-07T23:45:00.000Z', to: '2026-12-05', d: { SP: { '2026-11-29': [1, 1, 1] }, CPC: { '2026-11-29': [2, 2, 2] }, SHOP: { '2026-12-03': [3, 3, 3] } }, err: '' };
  await docs.write('main', 'recent', mirrored);
  amazon.metricsAnswer = m => (m.brand === 'SP' ? { status: 500, json: { errors: [{ code: 'InternalFailure', message: 'x'.repeat(200) }] } }
    : { status: 200, json: { payload: [] } });
  amazon.shop.fails = s => (s === 'ridhi' ? 503 : undefined);
  await liveRecentTick_(ctx());
  let got: J = await docs.read('main', 'side_recent');
  same([got.at, got.to, got.d], [new Date(T0 + TRIED).toISOString(), YEST, { SP: mirrored.d.SP, CPC: mirrored.d.CPC }]);
  const [spErr, more] = String(got.err).split(' · ');
  assert.match(spErr!, /^SP: SP-API 500 on \/sales\/v1\/orderMetrics\?marketplaceIds=/);
  same([spErr!.length, more, amazon.shop.calls.length], [4 + 120, undefined, 0]);

  amazon.metricsAnswer = m => (m.brand === 'CPC' ? { status: 500, json: { errors: [{ code: 'InternalFailure', message: 'down' }] } } : { status: 500, json: { errors: [{ code: 'InternalFailure', message: 'also' }] } });
  await liveRecentTick_(ctx());
  got = await docs.read('main', 'side_recent');
  same([String(got.err).split(' · ').map(e => e.slice(0, 4)), got.d.CPC], [['SP: ', 'CPC:'], mirrored.d.CPC]);

  const s2 = setup({ env: { SHOPIFY_TOKEN: '' } });
  await s2.docs.write('main', 'recent', mirrored);
  await liveRecentTick_(s2.ctx());
  got = await s2.docs.read('main', 'side_recent');
  same([got.d, got.err, s2.amazon.shop.calls.length], [{ SP: week('SP'), CPC: week('CPC') }, '', 0]);
});

test('the job with every snapshot part (the 11b-4 parts left out here): a side run writes side_recent, side_liveSnapshot (Apps Script\'s fields; monthsGid \'\'), never a real name; a LIVE run the live_snapshot row, a brand whose Sales API fails with its own error', () => withParts(LATER, async () => {
  const { amazon, t, docs, run } = setup();
  assert.ok(LIVE_SNAP_PARTS.every(p => LIVE_PARTS[p]), 'every part of the snapshot is here');
  assert.match(liveWaiting()[0]!, new RegExp('^parts ' + STILL.join(', ').replace(/[()]/g, '\\$&') + ' are not in Sellora yet: '));
  for (const k of LIVE_COPY_KEYS) await t.services.props!.setProperty('side_' + k, '{}');   // copied from Apps Script (11b-2)
  amazon.shop.orders.cpc = [shopOrder('2026-12-06', 1, 10)];
  amazon.shop.orders.ridhi = [shopOrder('2026-12-05', 2, 5)];
  const r = await run(['live', '--force']);
  same([r.code, r.out.at(-1)], [0, 'tick 1: ok · snapshot of ' + DAY + ', made ' + AT0 + ' · months done for — · wrote side_recent, side_liveSnapshot · not in Sellora yet: ' + STILL.join(', ')]);
  const snap: J = await docs.read('main', 'side_liveSnapshot');
  same(Object.keys(snap), ['asOf', 'day', 'ly', 'lw', 'from', 'to', 'brands', 'hist', 'monthsGid']);
  same([snap.asOf, snap.day, snap.ly, snap.lw, snap.from, snap.to, snap.monthsGid, Object.keys(snap.brands.SP), Object.keys(snap.brands.CPC)],
    [AT0, DAY, LY, LW, '2026-11-15', '2026-12-01', '', ['yoy', 'range'], ['yoy', 'range']]);
  const sd = liveCtx(t.deps(true)).sd;
  same(snap.brands.CPC.yoy, await liveYoy_(sd, 'CPC', DAY, LY));
  same(snap.hist, await liveHist_(sd, DAY));
  same([Object.keys(snap.hist.d), snap.hist.shopCpcFrom, snap.hist.d.SP[YEST], amazon.shop.calls.length], [['SP', 'CPC'], undefined, dayRow('SP', YEST), 0]);   // no Shopify
  for (const n of ['shopCPC', 'side_shopCPC', 'recent', 'adsDay', 'liveSnapshot']) assert.equal(await docs.read('main', n), null, n + ': never the real name');
  assert.equal(await t.services.liveSnapshot!.read('snapshot'), null, 'a side run never writes the table');

  await t.clock.sleep(15 * MIN);
  amazon.metricsAnswer = m => (m.brand === 'CPC' ? { status: 500, json: { errors: [{ code: 'InternalFailure', message: 'down' }] } } : undefined);
  const res = await liveTick(t.deps(false));
  same(res, { rows: 2, details: { day: DAY, wrote: ['recent', 'live_snapshot.snapshot'], snapshot: AT15, note: 'not in Sellora yet: ' + STILL.join(', ') } });
  const row = (await t.services.liveSnapshot!.read('snapshot'))!, data: J = row.data;
  same([row.asOf, data.asOf, Object.keys(data.brands.SP), Object.keys(data.brands.CPC)], [new Date(T0 + 15 * MIN + 2 * TRIED).toISOString(), AT15, ['yoy', 'range'], ['yoyErr', 'range']]);
  assert.match(data.brands.CPC.yoyErr, /^SP-API 500 on \/sales\/v1\/orderMetrics\?/);   // its last year and range: the six-hour cache
  const rec: J = await docs.read('main', 'recent');
  same([Object.keys(rec.d), rec.err.slice(0, 18)], [['SP'], 'CPC: SP-API 500 on']);
  assert.ok(amazon.calls.filter(c => c.api === 'sp').every(c => !isSpWrite(c.method, c.path)), 'Amazon: reads only');
  assert.ok(amazon.calls.filter(c => c.api === 'ads').every(c => !isAdsWrite(c.method, c.path)), 'report requests and reads only');
}));
