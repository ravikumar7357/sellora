/* 2 Jan 2027 (Vishesh): Dashboard › Overview — the sums (modules/sales/overview-calc.ts). Made-up figures only. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HOV_GONE, hovAdMonths, hovBizMonths, hovBuild, hovLaunch_, hovIsMwc, hovNoParent, hovYmAdd, hovYmOk, type HovCatLine } from '../src/modules/sales/overview-calc.ts';

const cat = (sku: string, asin: string, parent: string | null, title = 'Thing ' + asin, brand_name: string | null = null, parent_title: string | null = null): HovCatLine =>
  ({ sku, asin, parent_asin: parent, title, brand_name, parent_title });

/* Two parents (P1: A1, A2 · P2: B1), one listing with no parent (S1), one deleted listing (X1, not in the catalog), and a SKU
 * with no ASIN on its orders (N1). */
const CATALOG: HovCatLine[] = [
  cat('a1', 'A1', 'P1', 'Mat small', null, 'Mats'), cat('a2', 'A2', 'P1', 'Mat large', null, 'Mats'),
  cat('b1', 'B1', 'P2', 'Runner'), cat('s1', 'S1', 'N/A', 'Solo cushion'), cat('n1', '', null, 'No ASIN yet'),
];
const SALES = {
  skus: [['a1', 'A1'], ['a2', 'A2'], ['b1', 'B1'], ['n1', ''], ['s1', 'S1'], ['x1', 'X1']],
  m: {
    '2025-01': [[0, 100, 4, 3]],
    '2026-10': [[0, 50, 2, 2], [2, 30, 1, 1]],
    '2026-11': [[0, 200, 8, 7], [1, 100.5, 4, 4], [2, 40, 2, 2], [5, 10, 1, 1]],
    '2026-12': [[0, 120, 5, 5], [1, 80, 3, 3], [3, 7, 1, 1], [4, 25.25, 1, 1], [5, 5, 1, 1]],
  },
  o: { '2026-11': 13, '2026-12': 10 },
  ao: { A1: { '2026-12': 4 } },
};
const build = (over: object = {}) => hovBuild({ brand: 'SP', month: '2026-12', sales: SALES, ads: null, catalog: CATALOG, biz: null, mAds: null, from: '2025-01', ...over });

test('hov: months, and the small helpers', () => {
  assert.equal(hovYmAdd('2026-12', 1), '2027-01'); assert.equal(hovYmAdd('2026-01', -1), '2025-12'); assert.equal(hovYmAdd('2026-06', -6), '2025-12');
  for (const ok of ['2025-01', '2026-12']) assert.ok(hovYmOk(ok));
  for (const bad of ['2026-13', '2026-1', '26-01', '', null, '2026-00']) assert.ok(!hovYmOk(bad));
  for (const p of ['', null, 'N/A', 'NA', 'none', '--', '0']) assert.ok(hovNoParent(p), String(p));
  assert.ok(!hovNoParent('B0PARENT01'));
  assert.ok(hovIsMwc('THE WHIMSICAL CORNER') && hovIsMwc(null, 'My Whimsical  Corner Quilt') && !hovIsMwc('Whimsy', 'Corner shelf'));
});

test('hov: every product is under its parent, itself, or "not in the catalog"; the month adds up to the cent', () => {
  const r = build(), P = r.parents.map((p: { k: string }) => p.k);
  assert.deepEqual(P, ['P1', 'S1', 'SKU:n1', HOV_GONE, 'P2'], 'in the order of the chosen month\'s sales; no sale this month last');
  const row = (ym: string, k: string) => r.m[ym].find((x: number[]) => x[0] === P.indexOf(k));
  assert.deepEqual(row('2026-12', 'P1'), [0, 200, 8, 7, 2, null, null], 'sales, units, orders (A1 by the report\'s own count 4 + A2\'s 3), 2 children sold, no ad report');
  assert.deepEqual(row('2026-12', 'S1'), [1, 25.25, 1, 1, 1, null, null]);
  assert.deepEqual(row('2026-12', HOV_GONE), [3, 5, 1, 1, 1, null, null]);
  assert.equal(row('2026-12', 'P2'), undefined, 'a parent with no sale and no ad in a month has no row');
  const total = (ym: string) => Math.round(r.m[ym].reduce((s: number, x: number[]) => s + x[1]!, 0) * 100) / 100;
  assert.equal(total('2026-12'), 237.25); assert.equal(total('2026-11'), 350.5);
  assert.deepEqual(r.months, ['2025-01', '2026-10', '2026-11', '2026-12']);
  assert.deepEqual(r.orders, { '2026-11': 13, '2026-12': 10 }, 'the brand\'s own count of orders, each once');
  const p1 = r.parents[0], gone = r.parents[3], solo = r.parents[1];
  assert.deepEqual([p1.t, p1.n, p1.f], ['Mats', 2, '2025-01']);
  assert.equal(gone.gone, 1); assert.equal(solo.solo, 1); assert.equal(solo.t, 'Solo cushion');
  assert.equal(r.parents[4].t, '~ Runner', 'no parent title: the parent\'s own listing, else a child\'s with a ~');
});

test('hov: the launch month is the first sale — of the child, and of the parent the earliest child', () => {
  const r = build(), kids = r.kids['2026-12'];
  const kid = (a: string) => kids.find((k: unknown[]) => k[1] === a);
  assert.equal(kid('A1')[8], '2025-01'); assert.equal(kid('A2')[8], '2026-11'); assert.equal(kid('S1')[8], '2026-12');
  assert.equal(r.parents.find((p: { k: string }) => p.k === 'P1').f, '2025-01');
  assert.equal(r.parents.find((p: { k: string }) => p.k === 'P2').f, '2026-10');
  assert.equal(r.parents.find((p: { k: string }) => p.k === 'S1').f, '2026-12');
});

test('hov: the children are listed for the chosen month and the one before, under their parent, best seller first', () => {
  const r = build();
  assert.deepEqual(Object.keys(r.kids), ['2026-11', '2026-12']);
  assert.deepEqual(r.kids['2026-12'].map((k: unknown[]) => [k[0], k[1], k[3], k[4], k[5]]),
    [[0, 'A1', 120, 5, 4], [0, 'A2', 80, 3, 3], [1, 'S1', 25.25, 1, 1], [2, 'SKU:n1', 7, 1, 1], [3, 'X1', 5, 1, 1]]);
  assert.equal(r.kids['2026-12'][0][2], 'Mat small');
  assert.equal(r.prev, '2026-11');
  assert.deepEqual(Object.keys(build({ month: '2025-01' }).kids), ['2025-01'], 'no month before the first');
});

test('hov: ad figures only for a month with an uploaded report — null otherwise, never 0', () => {
  const ads = { '2026-12': { sp: [['A1', 'a1', 10, 40, 2, 2, 9, 99], ['', 'a2', 5.5, 0, 0, 0, 1, 9], ['Z9', 'z9', 3, 0, 0, 0, 1, 1]], sd: [['A1', 'a1', 1.25, 2, 1, 1, 1, 1]] } };
  const r = build({ ads }), P = r.parents.map((p: { k: string }) => p.k);
  assert.deepEqual(r.ads, { '2026-12': ['sd', 'sp'] });
  const row = (ym: string, k: string) => r.m[ym].find((x: number[]) => x[0] === P.indexOf(k));
  assert.deepEqual(row('2026-12', 'P1').slice(5), [16.75, 42], 'A1 both types + A2 found by its SKU');
  assert.deepEqual(row('2026-12', 'S1').slice(5), [0, 0], 'the month has a report and this product has no row: 0 spend');
  assert.deepEqual(row('2026-11', 'P1').slice(5), [null, null], 'no report for November: no figure');
  assert.deepEqual(row('2026-12', HOV_GONE).slice(5), [3, 0], 'an advertised product nobody knows goes under "not in the catalog"');
  const spend = r.m['2026-12'].reduce((s: number, x: number[]) => s + x[5]!, 0);
  assert.equal(spend, 19.75, 'every row of the report is in the total');
  const kid = (a: string) => r.kids['2026-12'].find((k: unknown[]) => k[1] === a);
  assert.deepEqual(kid('A1').slice(6, 8), [11.25, 42]); assert.deepEqual(kid('Z9').slice(3, 8), [0, 0, 0, 3, 0]);
  assert.deepEqual(r.kids['2026-11'][0].slice(6, 8), [null, null]);
});

test('hov: with no uploaded report, a month wholly inside Sellora\'s own nightly read takes its ad figures from there; a month partly inside stays null', () => {
  const day = (spend: number, sales: number) => [100, 5, spend, 1, sales];
  // the nightly read starts on 17 November: all of December and January so far are inside, November is not
  const adDays = { A1: { '2026-11-20': day(9, 30), '2026-12-01': day(2, 10), '2026-12-31': day(3.5, 0), '2027-01-01': day(1, 4) }, a2: { '2026-12-15': day(4, 20) }, Z9: { '2026-12-02': day(1, 0) } };
  const r = build({ adDays, adFrom: '2026-11-17', cur: '2027-01' }), P = r.parents.map((p: { k: string }) => p.k);
  const row = (ym: string, k: string) => r.m[ym].find((x: number[]) => x[0] === P.indexOf(k));
  assert.deepEqual(r.ads, { '2026-12': ['auto'], '2027-01': ['auto'] }, 'December whole, January so far; not November');
  assert.equal(r.adTo, '2027-01-01');
  assert.deepEqual(row('2026-12', 'P1').slice(5), [9.5, 30], 'A1 2 + 3.5 and A2 4 (an ASIN in small letters is the same ASIN)');
  assert.deepEqual(row('2026-11', 'P1').slice(5), [null, null], 'November is only partly inside: no figure, never a part of one');
  assert.deepEqual(row('2026-12', HOV_GONE).slice(5), [1, 0]);
  assert.equal(r.m['2026-12'].reduce((s: number, x: number[]) => s + x[5]!, 0), 10.5, 'every day of the month is in the total');
  // an uploaded report for the month always wins
  const up = build({ adDays, adFrom: '2026-11-17', cur: '2027-01', ads: { '2026-12': { sp: [['A1', 'a1', 7, 21, 1, 1, 1, 1]] } } });
  assert.deepEqual(up.ads['2026-12'], ['sp']); assert.deepEqual(up.m['2026-12'].find((x: number[]) => x[0] === 0).slice(5), [7, 21]);
  // a finished month whose last days the read has not reached yet is not shown as whole
  assert.deepEqual(build({ adDays: { A1: { '2026-12-01': day(2, 10), '2026-12-30': day(1, 1) } }, adFrom: '2026-11-17', cur: '2027-01' }).ads, {});
  assert.deepEqual(build({ adDays: null, adFrom: '', cur: '2027-01' }).ads, {});
});

test('hov: a month kept for good (adsAsinMonth) gives its ad figures when there is neither an uploaded report nor the days themselves', () => {
  const adKept = { '2026-11': { from: '2026-11-01', to: '2026-11-30', rows: [['A1', 12.5, 40, 2, 9, 99], ['a2', 2.5, 0, 0, 1, 9]] }, '2026-12': { rows: [['A1', 99, 99, 1, 1, 1]] }, junk: { rows: [['A1', 1, 1]] } };
  const adDays = { A1: { '2026-12-01': [1, 1, 2, 1, 10], '2026-12-31': [1, 1, 3, 0, 0] } };
  const r = build({ adKept, adDays, adFrom: '2026-11-17', cur: '2027-01' }), P = r.parents.map((p: { k: string }) => p.k);
  assert.deepEqual(r.ads, { '2026-11': ['kept'], '2026-12': ['auto'] }, 'December still has its days: they win over the kept copy');
  assert.deepEqual(r.m['2026-11'].find((x: number[]) => x[0] === P.indexOf('P1')).slice(5), [15, 40]);
  assert.deepEqual(r.m['2026-12'].find((x: number[]) => x[0] === P.indexOf('P1')).slice(5), [5, 10]);
  const up = build({ adKept, ads: { '2026-11': { sp: [['A1', 'a1', 7, 21, 1, 1, 1, 1]] } } });
  assert.deepEqual(up.ads['2026-11'], ['sp'], 'an uploaded report wins over a kept month');
});

test('hov: the kept list — ASINs in capitals, once each, a named group wins over New, junk dropped', () => {
  const raw = { new: ['b0newprod01', 'B0NEWPROD1', ' b0newprod2 ', 'B0NEWPROD1', 'B0GROUP001', 'junk', 7], groups: { ' Pillow Inserts ': ['b0group001', 'B0GROUP001'], '': ['B0EMPTY001'], Empty: [] } };
  assert.deepEqual(hovLaunch_(raw), { new: ['B0NEWPROD1', 'B0NEWPROD2'], groups: { 'Pillow Inserts': ['B0GROUP001'] } });
  assert.deepEqual(build({ launch: raw }).launch, { new: ['B0NEWPROD1', 'B0NEWPROD2'], groups: { 'Pillow Inserts': ['B0GROUP001'] } });
  assert.equal(build().launch, null, 'no kept list: the page goes by the first sale');
  for (const none of [null, undefined, {}, { new: [] }, { new: 'B0NEWPROD1' }, { new: ['P1', 'too long for an ASIN'] }, 'x']) assert.equal(hovLaunch_(none as never), null);
  assert.deepEqual(hovLaunch_({ groups: { G: ['B0GROUP001'] } }), { new: [], groups: { G: ['B0GROUP001'] } });
});

test('hov: My Whimsical Corner is told by the brand or the title, in CPC\'s account only; a parent by most of its listings', () => {
  const c: HovCatLine[] = [
    cat('w1', 'W1', 'PW', 'The Whimsical Corner Quilt'), cat('w2', 'W2', 'PW', 'Quilt', 'THE WHIMSICAL CORNER'), cat('w3', 'W3', 'PW', 'Quilt plain'),
    cat('c1', 'C1', 'PC', 'Cotton print'), cat('c2', 'C2', 'PC', 'My Whimsical Corner napkin'), cat('c3', 'C3', 'PC', 'Cotton print 3'),
  ];
  const sales = { skus: [['w1', 'W1'], ['c1', 'C1']], m: { '2026-12': [[0, 10, 1, 1], [1, 20, 1, 1]] }, o: {}, ao: {} };
  const g = (brand: 'SP' | 'CPC') => Object.fromEntries(hovBuild({ brand, month: '2026-12', sales, ads: null, catalog: c, biz: null, mAds: null, from: '2025-01' })
    .parents.map((p: { k: string; g?: string }) => [p.k, p.g || '']));
  assert.deepEqual(g('CPC'), { PC: '', PW: 'mwc' });
  assert.deepEqual(g('SP'), { PC: '', PW: '' });
});

test('hov: Amazon\'s own days added up per month; empty stores give empty answers', () => {
  assert.deepEqual(hovBizMonths({ '2026-12-01': [100.1, 4, 5], '2026-12-02': [50.2, 2, 2], '2026-11-30': [9, 1, 1], junk: 'x' }),
    { '2026-12': [150.3, 6, 2, '2026-12-02'], '2026-11': [9, 1, 1, '2026-11-30'] });
  assert.deepEqual(hovAdMonths({ '2026-12-01': { sp: [1, 2, 10.5], sb: [0, 0, 2], sd: [0, 0, 1] }, '2026-12-02': { sp: [0, 0, 4.25] } }), { '2026-12': [14.75, 2, 1, 2] });
  const e = hovBuild({ brand: 'CPC', month: '2026-12', sales: null, ads: null, catalog: [], biz: null, mAds: null, from: '2025-01' });
  assert.deepEqual([e.months, e.parents, e.m, e.kids, e.ads, e.adTo, e.launch, e.amz, e.amzAds], [[], [], {}, {}, {}, '', null, {}, {}]);
});
