/* Batch 5 — Live vs Last Year: ?live=yoy, ?live=range, ?live=hist, ?live=months, through the real door, against the stand-in
 * Amazon (Sales API getOrderMetrics), a stand-in Shopify and a stand-in Meta (test/sales-standin.ts). Answers compared as JSON
 * text (names, order, types). The clock is fixed: 8 Dec 2026 20:00 UTC = 12:00 Pacific (a Tuesday). */
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { isSpWrite, knownRead } from '../src/core/amazon/writes.ts';
import { MemoryCacheDocStore } from '../src/core/gas/cache-doc.ts';
import { MemoryPropertyStore } from '../src/core/gas/properties.ts';
import { liveIso_, liveShift_ } from '../src/modules/sales/live.ts';
import { META_ENV, MP, SHOP_ENV, salesServer, same } from './sales-standin.ts';
import type { Req } from './listing-standin.ts';

const NOW = Date.parse('2026-12-08T20:00:00Z');
const fixClock = () => mock.timers.enable({ apis: ['Date'], now: NOW });

/* ---- the stand-in Sales API: one row per hour / day of the window asked, brand-coded so the brands can be told apart ---- */
interface Metric { brand: string; start: string; end: string; gran: string }
const asked = (r: Req): Metric | null => {
  if (r.method !== 'GET' || !r.path.startsWith('/sales/v1/orderMetrics?')) return null;
  const q = new URL('https://x' + r.path).searchParams;
  assert.equal(q.get('marketplaceIds'), MP);
  assert.equal(q.get('granularityTimeZone'), 'US/Pacific');
  const [start, end] = q.get('interval')!.split('--') as [string, string];
  return { brand: r.brand, start, end, gran: q.get('granularity')! };
};
const row = (t: string, n: number) => ({ interval: t + '--x', orderCount: n, unitCount: n * 2, orderItemCount: n + 1,
  averageUnitPrice: { amount: 1, currencyCode: 'USD' }, totalSales: { amount: String(n * 10.5), currencyCode: 'USD' } });
function salesApi(o: { fail?: (m: Metric) => number | undefined } = {}) {
  const seen: Metric[] = [];
  const h = (r: Req) => {
    const m = asked(r); if (!m) return undefined;
    seen.push(m);
    const code = o.fail?.(m);
    if (code) return { status: code, json: { errors: [{ code: 'QuotaExceeded', message: 'busy' }] } };
    const k = m.brand === 'CPC' ? 2 : 1;
    return { json: { payload: [row(m.start, k), row(m.start.replace('T00', 'T01'), k + 1), { interval: '' }] } };
  };
  return { h, seen };
}
const R = (t: string, n: number) => ({ t, orders: n, units: n * 2, items: n + 1, sales: n * 10.5 });
const EMPTY = { t: '', orders: 0, units: 0, items: 0, sales: 0 };
const two = (t: string, k: number) => [R(t, k), R(t.replace('T00', 'T01'), k + 1), EMPTY];

test('getOrderMetrics is a known READ (a GET), never a write', () => {
  const p = '/sales/v1/orderMetrics?marketplaceIds=' + MP + '&interval=a--b&granularity=Hour';
  assert.equal(knownRead('GET', p), 'getOrderMetrics');
  assert.equal(isSpWrite('GET', p), false);
  assert.equal(knownRead('POST', p), null);
});

test('liveIso_ / liveShift_: Pacific midnight with the offset of that day\'s NOON (kept: on the day the clocks change, hour 0 carries the new offset)', () => {
  same([liveIso_('2026-12-08', 0), liveIso_('2026-07-04', 23), liveIso_('2026-12-08', 5)],
    ['2026-12-08T00:00:00-08:00', '2026-07-04T23:00:00-07:00', '2026-12-08T05:00:00-08:00']);
  // 1 Nov 2026 the clocks go back at 02:00: midnight was really -07:00, Apps Script writes -08:00 (noon's) — kept
  same([liveIso_('2026-11-01', 0), liveIso_('2026-03-08', 0)], ['2026-11-01T00:00:00-08:00', '2026-03-08T00:00:00-07:00']);
  same([liveShift_('2026-03-08', -1), liveShift_('2026-11-01', 1), liveShift_('2026-12-08', -364), liveShift_('2026-12-31', 1)],
    ['2026-03-07', '2026-11-02', '2025-12-09', '2027-01-01']);
});

/* ================================ ?live=yoy ================================ */

test('live:yoy today (SP): the day so far by hour, last year and last week whole (cached 6 h), the week by day; field order as SalesLive.gs', async t => {
  fixClock(); t.after(() => mock.timers.reset());
  const api = salesApi();
  const s = await salesServer({ amazon: api.h });
  const y = await s.get('live=yoy&brand=SP&day=2026-12-08&ly=2025-12-09');
  same(Object.keys(y), ['ok', 'brand', 'asOf', 'day', 'ly', 'lw', 'now', 'last', 'lastWeek', 'week', 'ads', 'meta']);   // no shop (19 Dec 2026)
  same([y.ok, y.brand, y.asOf, y.day, y.ly, y.lw], [true, 'SP', '2026-12-08T20:00:00.000Z', '2026-12-08', '2025-12-09', '2026-12-01']);
  same(y.now, two('2026-12-08T00:00:00-08:00', 1));
  same(api.seen, [
    { brand: 'SP', start: '2026-12-08T00:00:00-08:00', end: '2026-12-08T20:00:00.000Z', gran: 'Hour' },     // today, up to now
    { brand: 'SP', start: '2025-12-09T00:00:00-08:00', end: '2025-12-10T00:00:00-08:00', gran: 'Hour' },    // last year, whole
    { brand: 'SP', start: '2026-12-01T00:00:00-08:00', end: '2026-12-02T00:00:00-08:00', gran: 'Hour' },    // last week, whole
    { brand: 'SP', start: '2026-12-02T00:00:00-08:00', end: '2026-12-08T20:00:00.000Z', gran: 'Day' },      // the 7 days
  ]);
  // nothing stored, no Meta: ads null, meta not configured
  same([y.ads, y.meta], [null, { configured: false }]);
  // again: last year and last week come from the script cache; today and the week are asked again
  await s.get('live=yoy&brand=SP&day=2026-12-08&ly=2025-12-09');
  same(api.seen.slice(4).map(m => m.gran + ' ' + m.start), ['Hour 2026-12-08T00:00:00-08:00', 'Day 2026-12-02T00:00:00-08:00']);
  await s.app.close();
});

test('live:yoy a finished day (CPC): today is cached too; CPC\'s own keys; brand anything-but-CPC = SP', async t => {
  fixClock(); t.after(() => mock.timers.reset());
  const api = salesApi();
  const s = await salesServer({ amazon: api.h });
  const y = await s.get('live=yoy&brand=cpc&day=2026-12-07&ly=2025-12-08');
  same([y.brand, y.now, y.lw], ['CPC', two('2026-12-07T00:00:00-08:00', 2), '2026-11-30']);
  same(api.seen[0], { brand: 'CPC', start: '2026-12-07T00:00:00-08:00', end: '2026-12-08T00:00:00-08:00', gran: 'Hour' });
  same(api.seen.at(-1), { brand: 'CPC', start: '2026-12-01T00:00:00-08:00', end: '2026-12-08T08:00:00.000Z', gran: 'Day' });
  await s.get('live=yoy&brand=cpc&day=2026-12-07&ly=2025-12-08');
  same(api.seen.slice(4).map(m => m.gran), ['Day']);                   // only the week is asked again
  assert.equal((await s.get('live=yoy&brand=xx&day=2026-12-07&ly=2025-12-08')).brand, 'SP');
  await s.app.close();
});

test('live:yoy errors: missing / bad dates, a day not started yet, Amazon failing (the week alone fails quietly)', async t => {
  fixClock(); t.after(() => mock.timers.reset());
  const bad = { ok: false, error: 'day and ly must be YYYY-MM-DD.' };
  const s = await salesServer({ amazon: salesApi().h });
  same(await s.get('live=yoy&brand=SP'), bad);
  same(await s.get('live=yoy&brand=SP&day=2026-12-08'), bad);
  same(await s.get('live=yoy&brand=SP&day=8-12-2026&ly=2025-12-09'), bad);
  same(await s.get('live=yoy&brand=SP&day=2026-12-09&ly=2025-12-10'), { ok: false, error: '2026-12-09 has not started yet in Pacific time.' });
  assert.equal(s.calls.length, 0);
  await s.app.close();
  // the week's call fails: week = [] and the rest goes out
  const w = await salesServer({ amazon: salesApi({ fail: m => (m.gran === 'Day' ? 500 : undefined) }).h });
  const y = await w.get('live=yoy&brand=SP&day=2026-12-08&ly=2025-12-09');
  same([y.ok, y.week, y.now.length], [true, [], 3]);
  await w.app.close();
  // today's call fails: the whole answer fails (Code.gs's catch: the error text)
  const f = await salesServer({ amazon: salesApi({ fail: m => (m.gran === 'Hour' ? 500 : undefined) }).h });
  const e = await f.get('live=yoy&brand=SP&day=2026-12-08&ly=2025-12-09');
  assert.equal(e.ok, false);
  assert.match(e.error, /SP-API 500 on \/sales\/v1\/orderMetrics/);
  await f.app.close();
});

test('live:yoy ads: what LIVE_ADS_<b> holds, the three types added up by day; the oldest `at`; errors joined with " · "; nothing stored = null', async t => {
  fixClock(); t.after(() => mock.timers.reset());
  const props = new MemoryPropertyStore();
  await props.setProperty('LIVE_ADS_CPC', JSON.stringify({ t: {
    sp: { at: '2026-12-08T19:00:00Z', days: { '2026-12-07': { impressions: 100, clicks: 5, spend: 10.111, orders: 2, sales: 40.004 } } },
    sb: { at: '2026-12-08T18:00:00Z', days: { '2026-12-07': { impressions: 50, clicks: 1, spend: 2.222, orders: 1, sales: 9.999 }, '2026-12-08': { spend: 'x' } } },
    sd: { err: 'report FAILED' },
  } }));
  await props.setProperty('LIVE_ADS_SP', JSON.stringify({ t: { sd: { err: 'ask: boom' } } }));
  const s = await salesServer({ amazon: salesApi().h, props });
  same((await s.get('live=yoy&brand=CPC&day=2026-12-08&ly=2025-12-09')).ads, {
    at: '2026-12-08T18:00:00Z',
    days: { '2026-12-07': { impressions: 150, clicks: 6, spend: 12.33, orders: 3, sales: 50 }, '2026-12-08': { impressions: 0, clicks: 0, spend: 0, orders: 0, sales: 0 } },
    types: ['Products', 'Brands'], err: 'Display: report FAILED' });
  same((await s.get('live=yoy&brand=SP&day=2026-12-08&ly=2025-12-09')).ads, { err: 'Display: ask: boom' });
  await props.setProperty('LIVE_ADS_SP', 'not json');
  same((await s.get('live=yoy&brand=SP&day=2026-12-08&ly=2025-12-09')).ads, null);
  await props.setProperty('LIVE_ADS_SP', JSON.stringify({ sp: {} }));     // the old Products-only shape: no `t`
  same((await s.get('live=yoy&brand=SP&day=2026-12-08&ly=2025-12-09')).ads, null);
  await s.app.close();
  // no database: nothing stored
  const n = await salesServer({ amazon: salesApi().h, props: null });
  same((await n.get('live=yoy&brand=CPC&day=2026-12-08&ly=2025-12-09')).ads, null);
  await n.app.close();
});

/* ---- No Shopify (19 Dec 2026, Vansh — a deliberate change: we sell only on Amazon) ---- */
test('live:yoy never asks Shopify, both brands, even with every SHOPIFY_* setting set: no shop field, nothing sent to a store', async t => {
  fixClock(); t.after(() => mock.timers.reset());
  const s = await salesServer({ amazon: salesApi().h, env: SHOP_ENV, shopify: () => { throw new Error('Shopify was asked'); } });
  for (const [brand, ly] of [['SP', '2025-12-09'], ['CPC', '2025-12-09']]) {
    const y = await s.get('live=yoy&brand=' + brand + '&day=2026-12-08&ly=' + ly);
    same([y.ok, y.brand, 'shop' in y], [true, brand, false]);
    same(Object.keys(y), ['ok', 'brand', 'asOf', 'day', 'ly', 'lw', 'now', 'last', 'lastWeek', 'week', 'ads', 'meta']);
  }
  same(s.outside, []);                                                     // no store (and no Meta: not set here)
  await s.app.close();
});

/* ---- Meta ---- */
test('live:yoy meta: the 8 days to the day, by account; purchases / value the larger of purchase / omni_purchase; kept 5 minutes; a GET with the token in a header', async t => {
  fixClock(); t.after(() => mock.timers.reset());
  const meta = (r: { url: string }) => {
    const u = new URL(r.url);
    if (u.pathname.endsWith('/insights')) return { json: { data: [
      { date_start: '2026-12-07', spend: '12.5', clicks: '3', impressions: '400', actions: [{ action_type: 'purchase', value: '2' }, { action_type: 'omni_purchase', value: '3' }, { action_type: 'link_click', value: '9' }], action_values: [{ action_type: 'purchase', value: '55.5' }] },
      { date_start: '2026-12-08', spend: 'x' },
    ] } };
    return undefined;
  };
  const s = await salesServer({ amazon: salesApi().h, env: META_ENV, meta });
  const y = await s.get('live=yoy&brand=SP&day=2026-12-08&ly=2025-12-09');
  same(y.meta, { configured: true, at: '2026-12-08T20:00:00.000Z', days: {
    '2026-12-07': { spend: 12.5, clicks: 3, impressions: 400, purchases: 3, value: 55.5 },
    '2026-12-08': { spend: 0, clicks: 0, impressions: 0, purchases: 0, value: 0 } } });
  same(s.outside.map(r => r.method + ' ' + decodeURIComponent(r.url)), ['GET https://graph.facebook.com/v23.0/act_111/insights?level=account&time_increment=1'
    + '&fields=spend,clicks,impressions,actions,action_values&time_range={"since":"2026-12-01","until":"2026-12-08"}']);
  same(s.outside[0]!.headers.Authorization, 'Bearer meta-tok');
  assert.ok(!s.outside[0]!.url.includes('meta-tok'));
  await s.get('live=yoy&brand=SP&day=2026-12-08&ly=2025-12-09');
  assert.equal(s.outside.length, 1);                                   // the 5-minute cache
  // CPC: its own account ("222" without act_), a set API version
  await s.get('live=yoy&brand=CPC&day=2026-12-08&ly=2025-12-09');
  assert.match(s.outside[1]!.url, /^https:\/\/graph\.facebook\.com\/v23\.0\/act_222\/insights\?/);
  await s.app.close();
  const v = await salesServer({ amazon: salesApi().h, env: { ...META_ENV, META_API_VERSION: 'v24.0' }, meta });
  await v.get('live=yoy&brand=SP&day=2026-12-08&ly=2025-12-09');
  assert.match(v.outside[0]!.url, /^https:\/\/graph\.facebook\.com\/v24\.0\/act_111\//);
  await v.app.close();
});

test('live:yoy meta errors and not configured: a Meta error → configured:true + err (Meta <code>: message, 160); no token or no account → configured:false', async t => {
  fixClock(); t.after(() => mock.timers.reset());
  const q = 'live=yoy&brand=SP&day=2026-12-08&ly=2025-12-09';
  const e = await salesServer({ amazon: salesApi().h, env: META_ENV, meta: () => ({ status: 400, json: { error: { message: 'Invalid OAuth access token. ' + 'x'.repeat(300) } } }) });
  same((await e.get(q)).meta, { configured: true, err: 'Meta 400: Invalid OAuth access token. ' + 'x'.repeat(160 - 'Invalid OAuth access token. '.length) });
  await e.app.close();
  const down = await salesServer({ amazon: salesApi().h, env: META_ENV, meta: () => { throw new Error('down'); } });
  same((await down.get(q)).meta, { configured: true, err: 'Address unavailable: https://graph.facebook.com/v23.0/act_111/insights?level=account&time_increment=1&fields=spend%2Cclicks%2Cimpressions%2Cactions%2Caction_values&time_range=%7B%22since%22%3A%222026-12-01%22%2C%22until%22%3A%222026-12-08%22%7D'.slice(0, 200) });
  await down.app.close();
  for (const env of [{ META_TOKEN: 't' }, { META_AD_ACCOUNT: '1' }, { META_TOKEN: 't', META_AD_ACCOUNT: '1' }]) {
    const n = await salesServer({ amazon: salesApi().h, env: env as Record<string, string>, meta: () => undefined });
    same((await n.get('live=yoy&brand=CPC&day=2026-12-08&ly=2025-12-09')).meta, { configured: false });   // CPC needs CPC_META_AD_ACCOUNT
    assert.equal(n.outside.length, 0);
    await n.app.close();
  }
});

/* ================================ ?live=range ================================ */

test('live:range: a finished run against last year\'s (both cached 6 h), by day; field order; CPC; shift 364 by default, 365 asked', async t => {
  fixClock(); t.after(() => mock.timers.reset());
  const api = salesApi();
  const s = await salesServer({ amazon: api.h });
  const r = await s.get('live=range&brand=CPC&from=2026-11-27&to=2026-11-28');
  same(Object.keys(r), ['ok', 'brand', 'asOf', 'from', 'to', 'lyFrom', 'lyTo', 'dates', 'lyDates', 'now', 'last']);
  same([r.brand, r.lyFrom, r.lyTo, r.dates, r.lyDates], ['CPC', '2025-11-28', '2025-11-29', ['2026-11-27', '2026-11-28'], ['2025-11-28', '2025-11-29']]);
  
  // rows are keyed by their day: a second row on the same day replaces the first (kept); a row with no interval keys ''
  same(r.last, { '2025-11-28': R('2025-11-28T01:00:00-08:00', 3), '': EMPTY });
  same(r.now, { '2026-11-27': R('2026-11-27T01:00:00-08:00', 3), '': EMPTY });
  same(api.seen, [
    { brand: 'CPC', start: '2025-11-28T00:00:00-08:00', end: '2025-11-30T00:00:00-08:00', gran: 'Day' },
    { brand: 'CPC', start: '2026-11-27T00:00:00-08:00', end: '2026-11-29T00:00:00-08:00', gran: 'Day' },
  ]);
  await s.get('live=range&brand=CPC&from=2026-11-27&to=2026-11-28');
  assert.equal(api.seen.length, 2);                                    // both from the cache
  same((await s.get('live=range&brand=SP&from=2026-11-27&to=2026-11-27&shift=365')).lyDates, ['2025-11-27']);
  same(api.seen.at(-1)!.brand, 'SP');
  await s.app.close();
});

test('live:range running through today (asked up to now, not cached) and wholly ahead (now = {}); the refusals', async t => {
  fixClock(); t.after(() => mock.timers.reset());
  const api = salesApi();
  const s = await salesServer({ amazon: api.h });
  await s.get('live=range&brand=SP&from=2026-12-07&to=2026-12-10');
  await s.get('live=range&brand=SP&from=2026-12-07&to=2026-12-10');
  same(api.seen.map(m => m.start + ' ' + m.end), [
    '2025-12-08T00:00:00-08:00 2025-12-12T00:00:00-08:00',
    '2026-12-07T00:00:00-08:00 2026-12-08T20:00:00.000Z',
    '2026-12-07T00:00:00-08:00 2026-12-08T20:00:00.000Z',              // today's run is asked again; last year's is cached
  ]);
  const ahead = await s.get('live=range&brand=SP&from=2026-12-09&to=2026-12-10');
  same([ahead.now, Object.keys(ahead.last).length > 0], [{}, true]);
  for (const [q, error] of [
    ['live=range&brand=SP', 'from and to must be YYYY-MM-DD.'],
    ['live=range&brand=SP&from=2026-12-01', 'from and to must be YYYY-MM-DD.'],
    ['live=range&brand=SP&from=2026-12-02&to=2026-12-01', 'from is after to.'],
    ['live=range&brand=SP&from=2026-12-01&to=2026-12-02&shift=300', 'shift must be about a year (364 or 365 days).'],
    ['live=range&brand=SP&from=2026-12-01&to=2026-12-02&shift=372', 'shift must be about a year (364 or 365 days).'],
    ['live=range&brand=SP&from=2026-10-01&to=2026-12-02', 'Pick 62 days or fewer.'],
  ] as const) same(await s.get(q), { ok: false, error });
  assert.equal((await s.get('live=range&brand=SP&from=2026-10-01&to=2026-12-01')).dates.length, 62);   // 62 is allowed
  await s.app.close();
  const f = await salesServer({ amazon: salesApi({ fail: () => 403 }).h });
  const e = await f.get('live=range&brand=SP&from=2026-11-01&to=2026-11-02');
  assert.equal(e.ok, false);
  assert.match(e.error, /SP-API 403/);
  await f.app.close();
});

/* ================================ ?live=hist ================================ */

async function histDocs() {
  const docs = new MemoryCacheDocStore();
  await docs.write('main', 'daily', { at: '2026-12-08 05:47', d: {
    SP: { '2024-09-28': [1, 1, 1], '2024-09-29': [2, 2, 2], '2026-12-06': [10, 1, 1], '2026-12-07': [5, 1, 1], '2026-12-08': [99, 9, 9] },
    CPC: { '2026-12-07': [7, 7, 7] }, SHOP: { '2026-12-01': [3, 3, 3] } } });
  await docs.write('main', 'recent', { at: '2026-12-08T19:45:00Z', d: { SP: { '2026-12-07': [50, 5, 5], '2026-12-08': [1, 1, 1] }, SHOP: { '2026-12-02': [4, 4, 4] } } });
  await docs.write('main', 'shopCPC', { at: 'x', back: '2025-01-01', d: { '2026-12-05': [8, 8, 8], '2026-12-08': [1, 1, 1] } });
  await docs.write('main', 'ads', { at: '2026-12-08 05:50', d: { SP: { '2026-12-05': [1, 1, 1.5, 1, 2], '2026-12-06': [9, 9, 9, 9, 9] }, CPC: {} } });
  await docs.write('main', 'adsDay', { SP: {
    '2026-12-06': { sp: [10, 2, 3.333, 1, 10.005], sb: [5, 1, 1.111, 0, 0], u: { sb: 1 } },
    '2026-12-08': { sd: [1, 1, 1, 1, 1] },                              // today: kept (the archive is cut at > day, not >= day)
    '2026-12-09': { sp: [1, 1, 1, 1, 1] },
    '2024-01-01': { sp: [1, 1, 1, 1, 1] },
    '2026-12-04': { u: {} },
  } });
  return docs;
}

test('live:hist: finished days only (800 back), "recent" laid over the nightly, the ad archive added up over the nightly Products figure; no Shopify (an old SHOP / shopCPC is not handed on)', async t => {
  fixClock(); t.after(() => mock.timers.reset());
  const s = await salesServer({ docs: await histDocs() });
  const h = await s.get('live=hist&day=2026-12-08');
  same(h, { ok: true, at: '2026-12-08 05:47', through: '2026-12-07', from: '2024-09-29',
    d: { SP: { '2024-09-29': [2, 2, 2], '2026-12-06': [10, 1, 1], '2026-12-07': [50, 5, 5] },
      CPC: { '2026-12-07': [7, 7, 7] } },
    recentAt: '2026-12-08T19:45:00Z',
    ads: { SP: { '2026-12-05': [1, 1, 1.5, 1, 2], '2026-12-06': [15, 3, 4.44, 1, 10.01], '2026-12-08': [1, 1, 1, 1, 1] }, CPC: {} },
    adsAt: '2026-12-08 05:50' });
  // a bad or missing day = today (Pacific) — same answer
  same(await s.get('live=hist&day=nope'), h);
  same(await s.get('live=hist'), h);
  await s.app.close();
});

test('live:hist with nothing written yet, and with no database: empty slices, not an error', async t => {
  fixClock(); t.after(() => mock.timers.reset());
  const want = { ok: true, at: '', through: '', from: '2024-09-29', d: { SP: {}, CPC: {} }, recentAt: '', ads: { SP: {}, CPC: {} }, adsAt: '' };
  for (const docs of [undefined, null]) {
    const s = await salesServer({ docs });
    same(await s.get('live=hist&day=2026-12-08'), want);
    await s.app.close();
  }
});

/* ================================ ?live=months ================================ */

test('live:months: the month report, the uploaded ads, the pass in progress, the MSI page — as stored; empty and no database', async t => {
  fixClock(); t.after(() => mock.timers.reset());
  const docs = new MemoryCacheDocStore();
  const monthAsin = { v: 2, at: '2026-12-08T03:00:00Z', day: '2026-12-08', from: '2025-01', d: { SP: { skus: [['A', 'B0A']], m: { '2026-11': [[0, 10, 1, 1]] }, o: { '2026-11': 1 }, ao: {} }, CPC: { skus: [], m: {}, o: {}, ao: {} } } };
  await docs.write('main', 'monthAsin', monthAsin);
  await docs.write('main', 'monthAds', { at: '2026-12-01T00:00:00Z', d: { SP: { '2025-01': { sp: [['B0A', 'A', 1, 2, 3, 4, 5, 6]] } } }, files: [{ name: 'f.csv' }] });
  await docs.write('main', 'monthWip', { v: 2, day: '2026-12-08', book: 1, row: 15002, acc: {} });
  await docs.write('main', 'amzPage', { at: 'x', SP: { inv: {} } });
  const s = await salesServer({ docs });
  same(await s.get('live=months'), { ok: true, at: '2026-12-08T03:00:00Z', from: '2025-01', d: monthAsin.d,
    ads: { SP: { '2025-01': { sp: [['B0A', 'A', 1, 2, 3, 4, 5, 6]] } } }, adsAt: '2026-12-01T00:00:00Z', files: [{ name: 'f.csv' }],
    building: { book: 1, row: 15002, of: 2 }, amz: { at: 'x', SP: { inv: {} } } });
  await docs.write('main', 'monthWip', {});                             // a finished pass leaves {} behind: not building
  assert.equal((await s.get('live=months')).building, null);
  await s.app.close();
  const empty = { ok: true, at: '', from: '2025-01', d: null, ads: {}, adsAt: '', files: [], building: null, amz: null };
  for (const d of [undefined, null]) {
    const e = await salesServer({ docs: d });
    same(await e.get('live=months&brand=CPC'), empty);
    await e.app.close();
  }
});
