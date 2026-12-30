/* Which product an ad was for, the last 7, 14 and 60 days (modules/ads/timers/ad-products.ts, 30 Dec 2026, vishesh): agD7, agD14, agD60, behind the days of Campaigns' Parents tab. The pass itself is
 * windows.ts's own (test/vishesh-windows.test.ts). The stand-in Amazon and a fake clock (test/ads-13-standin.ts). No real Amazon, Apps Script, database or mail. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ADS_REPORT_TYPES_READ, isAdsWrite } from '../src/core/amazon/writes.ts';
import { ADS_TABS, storeOf } from '../src/core/gas/cache-doc.ts';
import { liveCheck } from '../src/core/jobs/live.ts';
import { APR, APR_JOBS, aprFold_, aprReset, aprState_, aprSummary, aprTick } from '../src/modules/ads/timers/ad-products.ts';
import { ADS_TIMERS, AD_PRODUCTS_TIMER, WINDOWS_TIMER } from '../src/modules/ads/timers/jobs.ts';
import { AD_PRODUCTS_CACHES, PPC_FROM_AMAZON, WINDOWS_CACHES, ppcMirrorSkipLine } from '../src/modules/ads/timers/ppc-from-amazon.ts';
import { winState_, winTick } from '../src/modules/ads/timers/windows.ts';
import { same } from './ads-standin.ts';
import { Amazon13, MIN, timers13, type AdsAsk, type J } from './ads-13-standin.ts';

const NAMES = ['agD7', 'agD14', 'agD60'];
// 19:30 in India on 8 Dec = 06:00 PT on 8 Dec: yesterday is 7 Dec
const AT = '2026-12-08T14:00:00Z', D7 = ['2026-12-01', '2026-12-07'], D14 = ['2026-11-24', '2026-12-07'], NEW30 = ['2026-11-08', '2026-12-07'], OLD30 = ['2026-10-09', '2026-11-07'];

/** Two products in one ad group; the older half of the 60 days calls the campaign by its old name and has a product the newer half does not. */
function rowsOf(a: AdsAsk): J[] {
  const n = a.brand === 'SP' ? 1 : 2, old = a.end === OLD30[1];
  const row = (asin: string, sku: string, f: J = {}) => ({ campaignId: 'C1', campaignName: old ? 'Old name' : 'New name', adGroupId: 'G1', adGroupName: 'Group', advertisedAsin: asin, advertisedSku: sku,
    impressions: 10 * n, clicks: 2 * n, cost: 1.005 * n, purchases7d: 1, sales7d: 20.5, purchases30d: 9, sales30d: 900, ...f });
  return [row('b0one', 'S-1'), row('B0TWO', 'S-2', { cost: 0, clicks: 0, purchases7d: 0, sales7d: 0 }), row('B0NEVER', 'S-3', { impressions: 0, clicks: 0, cost: 0, purchases7d: 0, sales7d: 0 }), ...(old ? [row('B0OLD', 'S-9')] : [])];
}
function setup(o: { live?: boolean; at?: string } = {}) {
  const amazon = new Amazon13();
  amazon.adsRows = rowsOf;
  const t = timers13(amazon, o.live === false ? {} : { env: { MIRROR_SKIP: NAMES.join(',') } });
  t.clock.set(o.at ?? AT);
  const d = t.deps(o.live === false);
  const ticks = async (max = 12) => {
    for (let n = 1; n <= max; n++) {
      await aprTick(d);
      if ((await aprState_(d)).phase === 'done') return n;
      t.clock.t += 10 * MIN;
    }
    return max;
  };
  return { amazon, t, d, ticks, read: async (n: string) => (await t.services.cacheDocs!.read(storeOf(n), n)) as J };
}

test('a pass: three caches, both brands, eight reports of the advertised products, reads only; 7-day sales; 60 days in two parts, added up', async () => {
  const x = setup();
  await x.ticks();
  same(x.amazon.adsAsked.length, 8);
  same(x.amazon.adsAsked.slice(0, 4).map(a => [a.name.split('-').slice(0, 3).join('-'), a.start, a.end]), [['win-agD7-SP', ...D7], ['win-agD7-CPC', ...D7], ['win-agD14-SP', ...D14], ['win-agD14-CPC', ...D14]]);
  same(x.amazon.adsAsked.filter(a => a.name.startsWith('win-agD60-SP-')).map(a => [a.start, a.end]), [NEW30, OLD30]);
  assert.ok(x.amazon.adsAsked.every(a => a.type === 'spAdvertisedProduct' && a.timeUnit === 'SUMMARY' && a.columns.includes('sales7d') && !a.columns.includes('sales30d')));
  assert.ok(x.amazon.calls.filter(c => c.api === 'ads').every(c => !isAdsWrite(c.method, c.path)));
  const d7 = await x.read('agD7');
  same([d7.from, d7.to, d7.err, d7.d.SP.from], [...D7, {}, D7[0]]);
  same(d7.d.SP.rows, [{ ag: 'G1', cid: 'C1', a: 'B0ONE', sku: 'S-1', i: 10, c: 2, sp: 1, o: 1, s: 20.5 }, { ag: 'G1', cid: 'C1', a: 'B0TWO', sku: 'S-2', i: 10, c: 0, sp: 0, o: 0, s: 0 }]);
  const d60 = await x.read('agD60');
  same(d60.d.SP.rows.map((r: J) => [r.a, r.i, r.c, r.sp, r.o, r.s]), [['B0ONE', 20, 4, 2.01, 2, 41], ['B0TWO', 20, 0, 0, 0, 0], ['B0OLD', 10, 2, 1, 1, 20.5]]);
  same([d60.d.SP.names, d60.d.CPC.rows[0].c], [{ G1: 'Group', C1: 'New name' }, 8]);
  assert.match(aprSummary(await aprState_(x.d)), /^pass of 2026-12-08: done · 6 window\(s\) in of 6 · 7 days 2026-12-01 – 2026-12-07 · 14 days 2026-11-24 – 2026-12-07 · 60 days 2026-10-09 – 2026-12-07/);
});

test('when: nothing before 19:00, once a day, again on --reset; its state is its own, so the windows timer neither starts nor stops with it', async () => {
  const x = setup({ at: '2026-12-08T13:20:00Z' });                                  // 18:50 in India
  same((await aprTick(x.d)).details!.note, 'adproducts: nothing to do (idle).');
  x.t.clock.set('2026-12-08T13:30:00Z');
  await x.ticks();
  same([(await aprTick(x.d)).details!.note, x.amazon.adsAsked.length], ['adproducts: nothing to do (done).', 8]);
  same((await winState_(x.d)).phase, undefined);
  await winTick(x.d);
  same([(await winState_(x.d)).jobs.length, (await aprState_(x.d)).phase], [12, 'done']);
  same((await aprReset(x.d)).reset, true);
});

test('a brand that fails keeps its last copy, the other is new', async () => {
  const x = setup();
  await x.t.services.cacheDocs!.write('main', 'agD7', { v: 1, at: 'x', err: {}, d: { SP: { rows: [{ old: 1 }] } } });
  x.amazon.adsStatus = a => (a.name.startsWith('win-agD7-SP') ? 'FAILED' : 'COMPLETED');
  await x.ticks(20);
  const c = await x.read('agD7');
  same([c.d.SP, c.err.SP, c.d.CPC.rows.length], [{ rows: [{ old: 1 }], stale: true }, 'Amazon could not build it: stand-in failure', 2]);
});

test('the fold: a row without an ad group or a product is left out', () => {
  same(aprFold_([{ adGroupId: '', advertisedAsin: 'B0X', impressions: 5 }, { adGroupId: 'G', advertisedAsin: '', impressions: 5 }]).rows, []);
});

test('off until its three names are in MIRROR_SKIP; nothing that is live today needs them; no other timer or mirror has them; the docs give the names', () => {
  same([[...AD_PRODUCTS_CACHES], Object.keys(APR_JOBS), APR.job], [NAMES, NAMES, 'adproducts']);
  same([liveCheck(AD_PRODUCTS_TIMER.writes, []).live, liveCheck(AD_PRODUCTS_TIMER.writes, ['agD7']).live, liveCheck(AD_PRODUCTS_TIMER.writes, NAMES).live], [false, false, true]);
  same(liveCheck(WINDOWS_TIMER.writes, [...WINDOWS_CACHES]).live, true);
  same(ADS_TIMERS.filter(t => t.writes.some(n => NAMES.includes(n))), [AD_PRODUCTS_TIMER]);
  same(NAMES.filter(n => (ADS_TABS as readonly string[]).includes(n) || PPC_FROM_AMAZON.includes(n) || ppcMirrorSkipLine(3).includes(n)), []);
  same(ADS_REPORT_TYPES_READ.filter(r => /adproducts: /.test(r.by)).map(r => r.type), ['spAdvertisedProduct']);
  const text = (p: string) => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
  assert.ok(text('docs/fill-listing.md').includes('&,' + NAMES.join(',') + '/'));
  for (const n of NAMES) assert.ok(text('CLAUDE.md').includes('`' + n + '`') && text('docs/ownership.md').includes(n), 'the docs name ' + n);
});
