/* Parent Performance — THE MATHS (src/app/sales/plr-calc.js, on Variation Insights' model: src/app/sales/variation-calc.js vinsBuild).
 *   node tests/plr-calc-test.js
 * Made-up figures, no page, no network. Checks: the periods and comparisons (Week, Month, Quarter, Year to date, Custom range ×
 * previous, last year, 6-week average, none), every column's sum (Sales, Share of sales, Change, Units, Sessions, Conversion, Ad spend,
 * Share of total ad spend, Share of parent's ad spend, Ad spend change, Ad sales, Ad share of sales, ACoS, TACoS, ROAS, Impressions,
 * Clicks, CTR, CPC, Ad orders, Ad conversion, Stock, Days of stock), the TOTAL from sums, and the cases: normal, empty, no ads data,
 * no last-year data, a parent's sizes adding up to 100% of its ad spend, both brands. */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + String(extra).slice(0, 500) : '')); } };
const near = (a, b, eps) => typeof a === 'number' && Math.abs(a - b) <= (eps || 1e-9);
const SRC = f => fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'sales', f), 'utf8');

/* ---- the sandbox: Variation Insights' maths + this page's maths (and the old page's Prime Day rule) ---- */
const box = { console, Map, Set, Float64Array, Int32Array, Uint8Array, Math, Date, Number, String, Object, Array, JSON, isFinite };
vm.createContext(box);
vm.runInContext(SRC('variation-calc.js') + '\n' + SRC('plr-calc.js') + `
const PL_EXCLUDE = [{ from: '2026-11-24', to: '2026-11-26', why: 'Test event' }];
function plExcludedWeek(wk) { const end = vinsAdd(wk, 6); return PL_EXCLUDE.find(r => wk <= r.to && end >= r.from) || null; }
this.api = { vinsBuild, vinsAdd, vinsSunday, plrKeys, plrSpan, plrCmp, plrSum, plrFigs, plrModel, plrTotal, PLR_KINDS, PLR_CMPS };`, box);
const A = box.api;

/* ---- the figures: today Mon 21 Dec 2026 → this week starts Sun 20 Dec; the last complete week is 13–19 Dec ---- */
const TODAY = '2026-12-21', add = A.vinsAdd, LASTW = '2026-12-13', PREVW = '2026-12-06';
const WEEKS = Array.from({ length: 26 }, (_, i) => add('2026-12-20', -7 * (25 - i)));
// [brand, sku, asin, colour, size, parent, units a week, price, ad (im, c, sp, ao, as a week) or null, stock]
const P = [
  ['SP', 'TC-A1', 'BA1', 'sage green', '60x84', 'PA', 10, 30, [1000, 50, 60, 5, 150], 40],
  ['SP', 'TC-A2', 'BA2', 'sage green', '60x102', 'PA', 5, 40, [500, 20, 30, 2, 80], 10],
  ['SP', 'TC-A3', 'BA3', 'sage green', '60x120', 'PA', 2, 50, [100, 5, 10, 0, 0], 0],
  ['SP', 'TC-B1', 'BB1', 'red', '70 Round', 'PB', 4, 25, null, 100],
  ['CPC', 'PC-C1', 'BC1', 'navy blue', '18x18', 'PC', 20, 10, [2000, 80, 40, 8, 200], 300],
];
const sundays = WEEKS;
// a week's [units, sales]: the last complete week is 20% up on every other week
const wk = (p, w) => { const f = w === LASTW ? 1.2 : 1; return [p[6] * f, p[6] * p[7] * f]; };
function raw(o) {
  o = o || {};
  const byB = fn => Object.fromEntries(['SP', 'CPC'].map(b => [b, Object.fromEntries(P.filter(p => p[0] === b).map(p => [p[2], fn(p)]).filter(x => x[1]))]));
  const doneWeeks = sundays.filter(w => w < '2026-12-20');
  const days = []; for (let d = add(TODAY, -45); d < TODAY; d = add(d, 1)) days.push(d);
  const dayFig = (p, d) => { const [u, s] = wk(p, A.vinsSunday(d)); return [u / 7, s / 7]; };
  const months = ['2025-10', '2025-11', '2025-12', '2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12'];
  const r = {
    brands: o.brands || ['SP', 'CPC'], today: TODAY,
    cat: Object.fromEntries(['SP', 'CPC'].map(b => [b, Object.fromEntries(P.filter(p => p[0] === b).map(p => [p[1], { asin: p[2], color: p[3], size: p[4], subcat: 'Rectangle Tablecloth' }]))])),
    weekly: o.empty ? undefined : byB(p => Object.fromEntries(sundays.filter(w => w <= '2026-12-20').map(w => [w, wk(p, w)]))),
    adsW: o.empty || o.noAds ? { SP: undefined, CPC: undefined } : byB(p => (p[8] ? Object.fromEntries(doneWeeks.slice(-13).map(w => [w, p[8].map(v => v * (w === LASTW ? 2 : 1))])) : null)),
    sessW: o.empty ? undefined : byB(p => Object.fromEntries(doneWeeks.map(w => [w, [p[6] * 20, p[6] * 30, 0]]))),
    daily: o.empty ? undefined : byB(p => Object.fromEntries(days.map(d => [d, dayFig(p, d)]))),
    months: o.months === false || o.empty ? null : Object.fromEntries(['SP', 'CPC'].map(b => [b, Object.fromEntries(P.filter(p => p[0] === b).map(p => [p[1], Object.fromEntries((o.months || months).map(m => [m, [p[6] * 4, p[6] * 4 * p[7] * (m.startsWith('2025') ? 0.5 : 1)]]))]))])),
    adM: {}, adMState: {},
    stock: o.empty ? null : Object.fromEntries(['SP', 'CPC'].map(b => [b, Object.fromEntries(P.filter(p => p[0] === b).map(p => [p[1], p[9]]))])),
    stockAt: {},
  };
  // the monthly ad reports: Oct and Nov 2026, inside Amazon's ~95 days
  ['SP', 'CPC'].forEach(b => { r.adM[b] = {}; r.adMState[b] = {}; ['2026-10', '2026-11'].forEach(m => { r.adMState[b][m] = 'full'; r.adM[b][m] = Object.fromEntries(P.filter(p => p[0] === b && p[8]).map(p => [p[2], p[8].map(v => v * 4)])); }); });
  return r;
}
const parentOf = (b, a) => (P.find(p => p[0] === b && p[2] === a) || [])[5] || a;
const X = r => ({ today: TODAY, yest: add(TODAY, -1), daily: r.daily, dailyFrom: add(TODAY, -45), adsDay: Object.fromEntries(['SP', 'CPC'].map(b => [b, Object.fromEntries(P.filter(p => p[0] === b && p[8]).map(p => [p[2], Object.fromEntries(Object.keys(((r.daily || {})[b] || {})[p[2]] || {}).map(d => [d, p[8].map(v => v / 7)]))]))])), adsDayFrom: add(TODAY, -45), adsDayTo: add(TODAY, -1) });
const model = (o, m) => { const r = raw(m); const D = A.vinsBuild(r); return { D, r, M: A.plrModel(Object.assign({ D, X: X(r), kind: 'week', cmp: 'prev', brands: ['SP', 'CPC'], parentOf }, o)) }; };
const row = (M, parent) => M.rows.find(x => x.parent === parent);
const kid = (r, asin) => r.kids.find(k => k.asin === asin);

console.log('== the periods offered ==');
{
  const { D } = model({});
  const weeks = A.plrKeys(D, 'week');
  ok('Week: complete weeks only, newest first: the latest is 13–19 Dec (the week of today is not offered)', weeks[0].key === LASTW && !weeks.some(w => w.key === '2026-12-20'), JSON.stringify(weeks.slice(0, 2)));
  const months = A.plrKeys(D, 'month');
  ok('Month: the latest complete month is Nov 2026', months[0].key === '2026-11' && months[0].label === 'Nov 2026', JSON.stringify(months.slice(0, 2)));
  ok('Quarter: the latest complete quarter is Q3 2026', A.plrKeys(D, 'quarter')[0].key === '2026-Q3', JSON.stringify(A.plrKeys(D, 'quarter').slice(0, 2)));
  eq('the kinds and comparisons offered', [A.PLR_KINDS.map(k => k[1]), A.PLR_CMPS.map(k => k[1])],
    [['Week', 'Month', 'Quarter', 'YTD', 'Custom'], ['vs previous', 'vs last year', 'vs 6-wk avg', 'none']]);
}
function eq(name, got, want) { ok(name, JSON.stringify(got) === JSON.stringify(want), 'got ' + JSON.stringify(got) + ', want ' + JSON.stringify(want)); }

console.log('== normal: the last complete week against the week before, both brands ==');
{
  const { M } = model({});
  ok('the window is 13–19 Dec 2026, 7 days; the comparison is 6–12 Dec', M.span.ok && M.span.label === 'Dec 13–19, 2026' && M.span.nDays === 7 && M.cmpSpan.ok && M.cmpSpan.key === PREVW, JSON.stringify([M.span.label, M.cmpSpan.key]));
  const a = row(M, 'PA'), c = row(M, 'PC');
  // PA: units 17 × 1.2, sales (10×30 + 5×40 + 2×50) × 1.2 = 600 × 1.2 = 720
  ok('Sales and Units: the sizes added up (PA: $720, 20.4 units)', near(a.s, 720) && near(a.u, 20.4), JSON.stringify([a.s, a.u]));
  ok('a parent knows its sizes: 3 (the "3 sizes ▸" chip)', a.n === 3 && a.kids.length === 3, a.n);
  const T = 720 + 4 * 25 * 1.2 + 20 * 10 * 1.2;
  ok('Share of sales = the parent\'s sales ÷ ALL sales of the brand choice (both brands)', near(a.share, 720 / T) && near(c.share, 240 / T), JSON.stringify([a.share, c.share]));
  ok('…and the parents\' shares add up to 100%', near(M.rows.reduce((t, r) => t + r.share, 0), 1), M.rows.reduce((t, r) => t + r.share, 0));
  ok('Change against the week before: +20% and +$120', near(a.ch, 0.2) && near(a.d, 120), JSON.stringify([a.ch, a.d]));
  // ads: PA's sizes, doubled in the last week: spend (60+30+10)×2 = 200, ad sales (150+80+0)×2 = 460, impressions 3200, clicks 150, ad orders 14
  ok('Ad spend, Ad sales, Impressions, Clicks, Ad orders: the sizes added up', near(a.sp, 200) && near(a.as, 460) && near(a.im, 3200) && near(a.c, 150) && near(a.ao, 14), JSON.stringify([a.sp, a.as, a.im, a.c, a.ao]));
  ok('ACoS = ad spend ÷ ad sales · TACoS = ad spend ÷ sales · ROAS = ad sales ÷ ad spend', near(a.acos, 200 / 460) && near(a.tacos, 200 / 720) && near(a.roas, 460 / 200), JSON.stringify([a.acos, a.tacos, a.roas]));
  ok('Ad share of sales = ad sales ÷ sales · CTR = clicks ÷ impressions · CPC = ad spend ÷ clicks · Ad conversion = ad orders ÷ clicks',
    near(a.adShare, 460 / 720) && near(a.ctr, 150 / 3200) && near(a.cpc, 200 / 150) && near(a.adCvr, 14 / 150), JSON.stringify([a.adShare, a.ctr, a.cpc, a.adCvr]));
  ok('Ad spend change against the week before: +100% (+$100)', near(a.spCh, 1) && near(a.spD, 100), JSON.stringify([a.spCh, a.spD]));
  const SPT = 200 + 80;    // PA 200 + PC 40×2 (PB has no ads)
  ok('Share of total ad spend = the parent\'s ad spend ÷ ALL ad spend of the brand choice', near(a.spShare, 200 / SPT) && near(c.spShare, 80 / SPT), JSON.stringify([a.spShare, c.spShare]));
  ok('Sessions and Conversion = units ÷ sessions (sessions are not up in the last week: 17×20 = 340)', near(a.ss, 340) && near(a.cvr, 20.4 / 340), JSON.stringify([a.ss, a.cvr]));
  ok('Stock = the sizes\' saved stock added up (40 + 10 + 0)', a.q === 50, a.q);
  ok('Days of stock = stock ÷ the period\'s average units a day (50 ÷ (20.4 ÷ 7))', near(a.dos, 50 / (20.4 / 7)), a.dos);
  const b = row(M, 'PB');
  ok('a parent with no ad figures in a week that has them: $0 spent (its ASIN had no ads), not "—"', b.sp === 0 && b.acos === null && b.tacos === 0, JSON.stringify([b.sp, b.acos, b.tacos]));
}

console.log('== a parent\'s sizes add up to 100% of its ad spend ==');
{
  const { M } = model({});
  const a = row(M, 'PA');
  const shares = a.kids.map(k => k.spPar);
  ok('Share of parent\'s ad spend: 60×84 = 120 of 200 = 60%, 60×102 = 30%, 60×120 = 10%', near(kid(a, 'BA1').spPar, 0.6) && near(kid(a, 'BA2').spPar, 0.3) && near(kid(a, 'BA3').spPar, 0.1), JSON.stringify(shares));
  ok('…and together exactly 100%', near(shares.reduce((t, v) => t + v, 0), 1), shares.reduce((t, v) => t + v, 0));
  ok('a size\'s Share of total ad spend is of the brand choice\'s total too (60×84: 120 of 280)', near(kid(a, 'BA1').spShare, 120 / 280), kid(a, 'BA1').spShare);
  ok('a size\'s own Days of stock and Change', near(kid(a, 'BA1').dos, 40 / (12 / 7)) && near(kid(a, 'BA1').ch, 0.2) && kid(a, 'BA3').dos === 0, JSON.stringify([kid(a, 'BA1').dos, kid(a, 'BA3').dos]));
  ok('a size with stock and no sale has "no sales" days of stock (Infinity), never a number', (() => { const k = Object.assign({}, kid(a, 'BA1')); const f = A.plrFigs(new Float64Array(9), null, { ad: true, ss: true, n: 7, q: 30 }); return f.dos === Infinity; })());
}

console.log('== both brands, one brand ==');
{
  const both = model({}).M, sp = model({ brands: ['SP'] }).M;
  ok('Ridhi only: no CPC parent, and the shares are of Ridhi\'s own total', !row(sp, 'PC') && near(sp.rows.reduce((t, r) => t + r.share, 0), 1) && row(sp, 'PA').share > row(both, 'PA').share, JSON.stringify([row(sp, 'PA').share, row(both, 'PA').share]));
  ok('…and Share of total ad spend of Ridhi\'s ad spend only (PA: 200 of 200)', near(row(sp, 'PA').spShare, 1), row(sp, 'PA').spShare);
  const cpc = model({ brands: ['CPC'] }).M;
  ok('CPC only: one parent, 100% of its sales and its ad spend', cpc.rows.length === 1 && near(cpc.rows[0].share, 1) && near(cpc.rows[0].spShare, 1), JSON.stringify(cpc.rows.map(r => [r.parent, r.share, r.spShare])));
}

console.log('== empty: nothing came back ==');
{
  const { M } = model({}, { empty: true });
  ok('no weekly figures: the window says why, no rows, nothing shown as 0', !M.span.ok && /No weekly figures/.test(M.why) && M.rows.length === 0, M.why);
  const t = A.plrTotal([], { s: 0, sp: null }, { n: 7 });
  ok('…and a TOTAL of nothing has no ratios ("—")', t.s === 0 && t.acos === null && t.cvr === null && t.share === null && t.n === 0, JSON.stringify(t));
}

console.log('== no ads data ==');
{
  const { M } = model({}, { noAds: true });
  const a = row(M, 'PA');
  ok('every ad column is unknown (null → "—"), not $0', [a.sp, a.as, a.im, a.c, a.ao, a.acos, a.tacos, a.roas, a.ctr, a.cpc, a.adCvr, a.adShare, a.spShare, a.spCh].every(v => v === null), JSON.stringify([a.sp, a.acos, a.spShare]));
  ok('…with the reason for the hover', /No ad figures for Dec 13–19, 2026/.test(M.adWhy), M.adWhy);
  ok('…the sizes too, Share of parent\'s ad spend included', a.kids.every(k => k.sp === null && k.spPar === null && k.spShare === null));
  ok('…while sales, units, sessions and stock are all there', near(a.s, 720) && near(a.ss, 340) && a.q === 50);
  ok('the TOTAL\'s ad spend is unknown too', A.plrTotal(M.rows, M.T, { n: 7 }).sp === null);
}

console.log('== no last-year data ==');
{
  const w = model({ cmp: 'yoy' }).M;
  ok('Week vs last year: not possible (26 weeks kept), said why, no change shown', !w.cmpSpan.ok && /26 weeks/.test(w.cmpSpan.why) && row(w, 'PA').ch === null && row(w, 'PA').sC === null, w.cmpSpan.why);
  const m = model({ kind: 'month', key: '2026-11', cmp: 'yoy' }).M;
  ok('Nov 2026 vs Nov 2025: from the monthly orders (Nov 2025 sold half as much: +100%)', m.cmpSpan.ok && near(row(m, 'PA').ch, 1), JSON.stringify([m.cmpSpan.label, row(m, 'PA').ch]));
  ok('…its ad spend change is unknown: Amazon keeps about 95 days of ad reports', row(m, 'PA').sp != null && row(m, 'PA').spC === null && row(m, 'PA').spCh === null);
  const short = model({ kind: 'month', key: '2026-11', cmp: 'yoy' }, { months: ['2026-09', '2026-10', '2026-11', '2026-12'] }).M;
  ok('…with no orders a year back: the comparison says so, the change is "—"', !short.cmpSpan.ok && /No orders for Nov 2025/.test(short.cmpSpan.why) && row(short, 'PA').ch === null, short.cmpSpan.why);
  const loading = model({ kind: 'month' }, { months: false });
  const M2 = A.plrModel({ D: loading.D, X: Object.assign(X(loading.r), { monLoading: true }), kind: 'month', cmp: 'prev', parentOf });
  ok('Month before the monthly orders are in: "loading", not an empty table', !M2.span.ok && M2.loading && /monthly orders/.test(M2.why), M2.why);
}

console.log('== Month, Quarter, Year to date ==');
{
  const m = model({ kind: 'month', key: '2026-11', cmp: 'prev' }).M, a = row(m, 'PA');
  ok('Nov 2026: 30 days; sales from the monthly orders (600 × 4 = $2,400)', m.span.nDays === 30 && near(a.s, 2400), JSON.stringify([m.span.nDays, a.s]));
  ok('…ads from Amazon\'s monthly report (spend 100 × 4 = $400)', near(a.sp, 400) && near(a.acos, 400 / 920), JSON.stringify([a.sp, a.acos]));
  ok('…previous period = Oct 2026', m.cmpSpan.ok && m.cmpSpan.key === '2026-10' && near(a.ch, 0), m.cmpSpan.key);
  const q = model({ kind: 'quarter', key: '2026-Q3', cmp: 'prev' }).M;
  ok('Q3 2026 = Jul + Aug + Sep (3 × $2,400); compared with Q2', near(row(q, 'PA').s, 7200) && q.cmpSpan.key === '2026-Q2' && q.span.nDays === 92, JSON.stringify([row(q, 'PA').s, q.cmpSpan.key, q.span.nDays]));
  ok('…no ad report for Q3 (older than ~95 days): ads "—" with the reason', row(q, 'PA').sp === null && /95 days/.test(q.adWhy), q.adWhy);
  const y = model({ kind: 'ytd', cmp: 'yoy' }).M;
  ok('Year to date: the whole months Jan–Nov 2026 (11 × $2,400)', y.span.ok && y.span.label === 'Year to date · Jan–Nov 2026' && near(row(y, 'PA').s, 26400), JSON.stringify([y.span.label, row(y, 'PA').s]));
  ok('…against Jan–Nov 2025 when the workbooks hold it (here: Oct–Dec 2025 only → said why)', !y.cmpSpan.ok && /2025/.test(y.cmpSpan.why), y.cmpSpan.why);
  const yp = model({ kind: 'ytd', cmp: 'prev' }).M;
  ok('Year to date has no previous period: said why', !yp.cmpSpan.ok && /same period last year/.test(yp.cmpSpan.why), yp.cmpSpan.why);
}

console.log('== the 6-week average (the old page\'s baseline) ==');
{
  const { M } = model({ cmp: 'avg6' });
  ok('the six weeks up to and including the week, the test event\'s week left out', M.cmpSpan.ok && M.cmpSpan.weeks.length === 6 && M.cmpSpan.weeks[5] === LASTW && !M.cmpSpan.weeks.includes('2026-11-22') && /leaving out/.test(M.cmpSpan.label), JSON.stringify(M.cmpSpan.weeks));
  const a = row(M, 'PA');
  // five normal weeks at 600 and the last at 720 → average 620
  ok('the average sales: (5 × $600 + $720) ÷ 6 = $620; change +16.1%', near(a.sC, 620) && near(a.ch, 720 / 620 - 1), JSON.stringify([a.sC, a.ch]));
  ok('the average ad spend: (5 × 100 + 200) ÷ 6', near(a.spC, 700 / 6), a.spC);
  const m = model({ kind: 'month', key: '2026-11', cmp: 'avg6' }).M;
  ok('Month with the average: the complete months up to and including it (Variation Insights offers it; this page does not)', m.cmpSpan.ok && m.cmpSpan.avg && m.cmpSpan.keys.length >= 2 && m.cmpSpan.keys.length <= 6
    && m.cmpSpan.keys[m.cmpSpan.keys.length - 1] === '2026-11' && /-month average/.test(m.cmpSpan.label), JSON.stringify(m.cmpSpan.keys));
  {
    // the average is the plain mean of those months' own sums
    const a = row(m, 'PA'), each = m.cmpSpan.keys.map(k => row(model({ kind: 'month', key: k, cmp: 'none' }).M, 'PA').s);
    ok('…its sales: those months added up ÷ how many', near(a.sC, each.reduce((t, x) => t + x, 0) / each.length), JSON.stringify([a.sC, each]));
  }
  const y = model({ kind: 'ytd', cmp: 'avg6' }).M, c = model({ kind: 'custom', from: '2026-12-14', to: '2026-12-18', cmp: 'avg6' }).M;
  ok('Year to date and Custom: no average, with the reason', !y.cmpSpan.ok && !c.cmpSpan.ok && /one length/.test(y.cmpSpan.why) && /one length/.test(c.cmpSpan.why), c.cmpSpan.why);
}

console.log('== Custom range ==');
{
  const inDays = model({ kind: 'custom', from: '2026-12-14', to: '2026-12-18', cmp: 'prev' }).M, a = row(inDays, 'PA');
  ok('inside the 45 days: from the daily caches (5 days of the last week: 720 × 5 ÷ 7)', inDays.span.ok && inDays.span.src === 'day' && near(a.s, 720 * 5 / 7), JSON.stringify([inDays.span.src, a.s]));
  ok('…ads from the ad figures per day (all five)', near(a.sp, 100 * 5 / 7) && near(a.im, 1600 * 5 / 7), JSON.stringify([a.sp, a.im]));
  ok('…sessions "—" (Amazon gives them per week), with the reason', a.ss === null && a.cvr === null && /per week/.test(inDays.sessWhy), inDays.sessWhy);
  ok('…compared with the 5 days before', inDays.cmpSpan.ok && inDays.cmpSpan.from === '2026-12-09' && inDays.cmpSpan.to === '2026-12-13', JSON.stringify([inDays.cmpSpan.from, inDays.cmpSpan.to]));
  const whole = model({ kind: 'custom', from: '2026-11-29', to: '2026-12-19', cmp: 'none' }).M;
  ok('three whole weeks inside the 45 days: sessions too (3 weeks × 340)', whole.span.ok && near(row(whole, 'PA').ss, 1020) && whole.cmpSpan.none && row(whole, 'PA').ch === null, JSON.stringify([row(whole, 'PA').ss]));
  const old = model({ kind: 'custom', from: '2026-08-03', to: '2026-08-20', cmp: 'none' }).M;
  ok('older and not whole weeks or months: refused, with the rule in words', !old.span.ok && /45 days/.test(old.why) && /whole weeks/.test(old.why), old.why);
  const oldWeeks = model({ kind: 'custom', from: '2026-08-02', to: '2026-08-15', cmp: 'none' }).M;
  ok('…whole weeks older than 45 days: from the weekly figures', oldWeeks.span.ok && oldWeeks.span.src === 'week' && near(row(oldWeeks, 'PA').s, 1200), JSON.stringify([oldWeeks.span.src, row(oldWeeks, 'PA').s]));
  const future = model({ kind: 'custom', from: '2026-12-14', to: '2026-12-21', cmp: 'none' }).M;
  ok('a range that runs into today: refused (today is not complete)', !future.span.ok && /yesterday/.test(future.why), future.why);
}

console.log('== the TOTAL: sums, ratios from the sums ==');
{
  const { M } = model({});
  const t = A.plrTotal(M.rows, M.T, { n: 7 });
  const s = M.rows.reduce((x, r) => x + r.s, 0), sp = M.rows.reduce((x, r) => x + r.sp, 0), as = M.rows.reduce((x, r) => x + r.as, 0);
  ok('the TOTAL adds the parents and works ACoS out from the sums (not an average of ACoS)', near(t.s, s) && near(t.sp, sp) && near(t.acos, sp / as) && near(t.share, 1) && near(t.spShare, 1), JSON.stringify([t.s, t.acos, t.share]));
  const part = A.plrTotal(M.rows.filter(r => r.brand === 'SP'), M.T, { n: 7 });
  ok('a filtered TOTAL: its share of the brand choice', near(part.share, (720 + 120) / s), part.share);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
