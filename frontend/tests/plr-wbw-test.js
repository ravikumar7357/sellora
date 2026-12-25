/* Parent Performance — WEEK BY WEEK, THE SUMMARY STRIP, THE WOW TABLE, DEALS, CHANGE EFFECTS: THE MATHS (src/app/sales/plr-wbw-calc.js)
 *   node tests/plr-wbw-test.js
 * Made-up figures (the same shape as tests/plr-calc-test.js), no page, no network. Checks:
 *   - the periods shown: 6 / 12 / 24 / 52, oldest first, the newest complete one last; a period older than the figures kept is "—";
 *   - the grid: normal, empty, monthly orders not read yet (the "error" case of a grain), both brands and each alone;
 *   - every metric of the switch (Sales, Units, Ad spend, Sessions, CVR, TACoS, ACoS, Organic vs Paid, Ad sales, Organic sales, Share
 *     of total ad spend, Share of parent's ad spend on the size rows only), the Avg column (ratios from sums), the TACoS line;
 *   - the colour rule: +10 % green, −10 % red, costs reversed, thresholds 5 / 15 / 20, no comparison → no colour;
 *   - the sale-event columns inside and outside the range, and their figures from the per-day caches;
 *   - the metric switch is instant: one cube, every metric read from it (no rebuild); 600 parents under a second;
 *   - the summary strip and the WOW table's maths (Avg row, Growth %);
 *   - deal badges from the Deal Calendar's planner cells and HDA list;
 *   - a change's 7 (and 14) days before against after: sales, sessions, CVR, "waiting (n days left)", "—" with the reason. */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + String(extra).slice(0, 500) : '')); } };
const near = (a, b, eps) => typeof a === 'number' && Math.abs(a - b) <= (eps || 1e-9);
const SRC = f => fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'sales', f), 'utf8');

const box = { console, Map, Set, Float64Array, Int32Array, Uint8Array, Math, Date, Number, String, Object, Array, JSON, isFinite };
vm.createContext(box);
vm.runInContext(SRC('variation-calc.js') + '\n' + SRC('plr-calc.js') + '\n' + SRC('plr-wbw-calc.js') + '\n' + SRC('sale-events.js') + `
const PL_EXCLUDE = [{ from: '2026-11-24', to: '2026-11-26', why: 'Test event' }];
function plExcludedWeek(wk) { const end = vinsAdd(wk, 6); return PL_EXCLUDE.find(r => wk <= r.to && end >= r.from) || null; }
this.api = { vinsBuild, vinsAdd, vinsSunday, plrModel, plrSpan, plrCmp, plrSum, wbwCube, wbwPeriods, wbwRow, wbwTotalRef, wbwVal, wbwColour, wbwEvents, wbwEventSum,
  wbwEventCell, wbwStrip, wbwWowRows, wbwDealsOf, plrChEffect, plrChItems, wbwMetric, WBW_METRICS, WBW_NS, WBW_TS, WBW_STRIP, SALE_EVENTS, wbwDayRange };`, box);
const A = box.api;

/* ---- the figures: today Mon 21 Dec 2026; the last complete week is 13–19 Dec (20% up on every other week; ad figures doubled) ---- */
const TODAY = '2026-12-21', add = A.vinsAdd, LASTW = '2026-12-13';
const WEEKS = Array.from({ length: 26 }, (_, i) => add('2026-12-20', -7 * (25 - i)));
const P = [
  ['SP', 'TC-A1', 'BA1', 'sage green', '60x84', 'PA', 10, 30, [1000, 50, 60, 5, 150], 40],
  ['SP', 'TC-A2', 'BA2', 'sage green', '60x102', 'PA', 5, 40, [500, 20, 30, 2, 80], 10],
  ['SP', 'TC-A3', 'BA3', 'sage green', '60x120', 'PA', 2, 50, [100, 5, 10, 0, 0], 0],
  ['SP', 'TC-B1', 'BB1', 'red', '70 Round', 'PB', 4, 25, null, 100],
  ['CPC', 'PC-C1', 'BC1', 'navy blue', '18x18', 'PC', 20, 10, [2000, 80, 40, 8, 200], 300],
];
const wk = (p, w) => { const f = w === LASTW ? 1.2 : 1; return [p[6] * f, p[6] * p[7] * f]; };
function raw(o) {
  o = o || {};
  const list = o.P || P;
  const byB = fn => Object.fromEntries(['SP', 'CPC'].map(b => [b, Object.fromEntries(list.filter(p => p[0] === b).map(p => [p[2], fn(p)]).filter(x => x[1]))]));
  const doneWeeks = WEEKS.filter(w => w < '2026-12-20');
  const days = []; for (let d = add(TODAY, -45); d < TODAY; d = add(d, 1)) days.push(d);
  const dayFig = (p, d) => { const [u, s] = wk(p, A.vinsSunday(d)); return [u / 7, s / 7]; };
  const months = ['2025-10', '2025-11', '2025-12', '2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12'];
  const r = {
    brands: ['SP', 'CPC'], today: TODAY,
    cat: Object.fromEntries(['SP', 'CPC'].map(b => [b, Object.fromEntries(list.filter(p => p[0] === b).map(p => [p[1], { asin: p[2], color: p[3], size: p[4], subcat: p[0] === 'SP' ? 'Rectangle Tablecloth' : 'Cushion Cover' }]))])),
    weekly: o.empty ? undefined : byB(p => Object.fromEntries(WEEKS.map(w => [w, wk(p, w)]))),
    adsW: o.empty ? { SP: undefined, CPC: undefined } : byB(p => (p[8] ? Object.fromEntries(doneWeeks.slice(-13).map(w => [w, p[8].map(v => v * (w === LASTW ? 2 : 1))])) : null)),
    sessW: o.empty ? undefined : byB(p => Object.fromEntries(doneWeeks.map(w => [w, [p[6] * 20, p[6] * 30, 0]]))),
    daily: o.empty ? undefined : byB(p => Object.fromEntries(days.map(d => [d, dayFig(p, d)]))),
    months: o.months === false || o.empty ? null : Object.fromEntries(['SP', 'CPC'].map(b => [b, Object.fromEntries(list.filter(p => p[0] === b).map(p => [p[1], Object.fromEntries(months.map(m => [m, [p[6] * 4, p[6] * 4 * p[7]]]))]))])),
    adM: {}, adMState: {},
    stock: null, stockAt: {},
  };
  ['SP', 'CPC'].forEach(b => { r.adM[b] = {}; r.adMState[b] = {}; ['2026-10', '2026-11'].forEach(m => { r.adMState[b][m] = 'full'; r.adM[b][m] = Object.fromEntries(list.filter(p => p[0] === b && p[8]).map(p => [p[2], p[8].map(v => v * 4)])); }); });
  return r;
}
const parentOf = (b, a) => (P.find(p => p[0] === b && p[2] === a) || [])[5] || a;
const X = r => ({ today: TODAY, yest: add(TODAY, -1), daily: r.daily, dailyFrom: add(TODAY, -45),
  adsDay: Object.fromEntries(['SP', 'CPC'].map(b => [b, Object.fromEntries(P.filter(p => p[0] === b && p[8]).map(p => [p[2], Object.fromEntries(Object.keys(((r.daily || {})[b] || {})[p[2]] || {}).map(d => [d, p[8].map(v => v / 7)]))]))])),
  adsDayFrom: add(TODAY, -45), adsDayTo: add(TODAY, -1) });
const build = (o, brands, g) => { const r = raw(o); const D = A.vinsBuild(r); return { r, D, cube: A.wbwCube(D, g || 'week', brands || ['SP', 'CPC'], parentOf, {}) }; };
const famOf = (cube, parent) => cube.fams.find(f => f.parent === parent);
const opt = o => Object.assign({ cmp: 'prev', t: 10 }, o || {});
const last = row => row.cells[row.cells.length - 1];

console.log('== the periods shown ==');
{
  const { D } = build();
  for (const n of [6, 12, 24, 52]) {
    const Pn = A.wbwPeriods(D, 'week', '', n);
    ok(n + ' periods: ' + n + ' columns, oldest first, the newest complete week (13–19 Dec) last', Pn.ok && Pn.keys.length === n && Pn.keys[n - 1] === LASTW && Pn.keys[0] === add(LASTW, -7 * (n - 1)), JSON.stringify(Pn.keys.slice(-2)));
  }
  const P52 = A.wbwPeriods(D, 'week', '', 52);
  ok('52 weeks: the weeks older than the 26 kept have no position (their cells say why)', P52.pos.filter(p => p < 0).length === 52 - 25 && P52.pos[51] >= 0, P52.pos.filter(p => p < 0).length);
  const Pm = A.wbwPeriods(D, 'month', '', 6);
  ok('Month: the latest complete month (Nov 2026) last', Pm.ok && Pm.keys[5] === '2026-11' && Pm.keys[0] === '2026-06', JSON.stringify(Pm.keys));
  const Pq = A.wbwPeriods(D, 'quarter', '', 6);
  ok('Quarter: the latest complete quarter (Q3 2026) last', Pq.ok && Pq.keys[5] === '2026-Q3', JSON.stringify(Pq.keys));
  const Pk = A.wbwPeriods(D, 'week', '2026-11-29', 6);
  ok('a chosen newest week ends the range there', Pk.keys[5] === '2026-11-29', JSON.stringify(Pk.keys));
  ok('an unknown count falls back to 12', A.wbwPeriods(D, 'week', '', 7).n === 12);
  ok('the options offered: 6 / 12 / 24 / 52 periods, ±5 / 10 / 15 / 20 %', JSON.stringify(A.WBW_NS) === '[6,12,24,52]' && JSON.stringify(A.WBW_TS) === '[5,10,15,20]');
}

console.log('== empty and not loaded ==');
{
  const { D, cube } = build({ empty: true });
  const Pw = A.wbwPeriods(D, 'week', '', 12);
  ok('empty: no weeks → not ok, with a reason (never a grid of zeros)', !Pw.ok && /No /.test(Pw.why), JSON.stringify(Pw));
  ok('empty: no families in the cube', !cube || cube.fams.length === 0);
  const m = build({ months: false });
  const Pm = A.wbwPeriods(m.D, 'month', '', 12);
  ok('monthly orders not read yet (or failed): Month says so and is "loading", no cube', !Pm.ok && Pm.loading && A.wbwCube(m.D, 'month', ['SP'], parentOf, {}) === null, JSON.stringify(Pm));
}

console.log('== the grid: normal, both brands ==');
const B = build();
const P12 = A.wbwPeriods(B.D, 'week', '', 12);
{
  const fa = famOf(B.cube, 'PA'), fc = famOf(B.cube, 'PC');
  ok('families: PA (3 sizes, SP), PB (SP), PC (CPC), each with its category (the catalogue\'s: Tablecloth, Seat Cushion)', B.cube.fams.length === 3 && fa.kids.length === 3 && fa.brand === 'SP' && fc.brand === 'CPC' && fa.cat === 'Tablecloth' && fc.cat === 'Seat Cushion',
    JSON.stringify(B.cube.fams.map(f => [f.parent, f.kids.length, f.cat])));
  const s = A.wbwRow(B.cube, { fam: fa.j }, P12, 's', opt());
  ok('Sales: the newest week is 720 (600 × 1.2), the week before 600', near(last(s).v, 720) && near(s.cells[10].v, 600), JSON.stringify(s.cells.slice(-2)));
  ok('Sales +20 % → green ("up") at ±10 %', last(s).cls === 'up' && s.cells[10].cls === '', last(s).cls + '/' + s.cells[10].cls);
  ok('Avg: the average of the 12 weeks shown (11 × 600 + 720) ÷ 12 = 610', near(s.avg.v, 610), s.avg.v);
  const u = A.wbwRow(B.cube, { fam: fa.j }, P12, 'u', opt());
  ok('Units: 17 × 1.2 = 20.4 in the newest week', near(last(u).v, 20.4), last(u).v);
  const sp = A.wbwRow(B.cube, { fam: fa.j }, P12, 'sp', opt());
  ok('Ad spend: (60 + 30 + 10) × 2 = 200 in the newest week, 100 the week before', near(last(sp).v, 200) && near(sp.cells[10].v, 100), JSON.stringify(sp.cells.slice(-2)));
  ok('Ad spend up 100 % → RED (a cost: up is bad)', last(sp).cls === 'dn', last(sp).cls);
  const P24 = A.wbwPeriods(B.D, 'week', '', 24), sp24 = A.wbwRow(B.cube, { fam: fa.j }, P24, 'sp', opt());
  ok('24 weeks: the oldest ad cells are "—" because weekly ad figures are kept for ~13 weeks', sp24.cells[0].v === null && /13 weeks/.test(sp24.cells[0].why) && sp24.cells[23].v !== null, JSON.stringify(sp24.cells[0]));
  const P52 = A.wbwPeriods(B.D, 'week', '', 52), s52 = A.wbwRow(B.cube, { fam: fa.j }, P52, 's', opt());
  ok('52 weeks: a week older than the 26 kept is "—" saying so; the Avg uses only the weeks held', s52.cells[0].v === null && /26 weeks/.test(s52.cells[0].why) && near(s52.avg.v, (24 * 600 + 720) / 25), JSON.stringify([s52.cells[0], s52.avg]));
  const ss = A.wbwRow(B.cube, { fam: fa.j }, P12, 'ss', opt());
  ok('Sessions: 17 × 20 = 340 a week', near(last(ss).v, 340), last(ss).v);
  const cvr = A.wbwRow(B.cube, { fam: fa.j }, P12, 'cvr', opt());
  ok('CVR: units ÷ sessions = 20.4 ÷ 340 = 6 %, +20 % → green', near(last(cvr).v, 0.06) && last(cvr).cls === 'up', JSON.stringify(last(cvr)));
  const ta = A.wbwRow(B.cube, { fam: fa.j }, P12, 'tacos', opt());
  ok('TACoS line: ad spend ÷ total sales = 200 ÷ 720', near(last(ta).v, 200 / 720), last(ta).v);
  ok('TACoS up (from 100/600 to 200/720) → red (a cost)', last(ta).cls === 'dn', last(ta).cls);
  ok('TACoS Avg is worked from the sums of the ad weeks (not an average of %)', near(ta.avg.v, (100 * 11 + 200) / (600 * 11 + 720)), ta.avg.v);
  const ac = A.wbwRow(B.cube, { fam: fa.j }, P12, 'acos', opt());
  ok('ACoS: ad spend ÷ ad sales = 200 ÷ 460', near(last(ac).v, 200 / 460), last(ac).v);
  const op = A.wbwRow(B.cube, { fam: fa.j }, P12, 'op', opt());
  ok('Organic vs Paid: the ads\' share = 460 ÷ 720', near(last(op).v, 460 / 720), last(op).v);
  const as = A.wbwRow(B.cube, { fam: fa.j }, P12, 'as', opt()), os = A.wbwRow(B.cube, { fam: fa.j }, P12, 'os', opt());
  ok('Ad sales 460, Organic sales 720 − 460 = 260', near(last(as).v, 460) && near(last(os).v, 260), last(as).v + '/' + last(os).v);
  const sh = A.wbwRow(B.cube, { fam: fa.j }, P12, 'spShare', opt());
  ok('Share of total ad spend: PA\'s 200 of both brands\' 200 + 80 = 280', near(last(sh).v, 200 / 280), last(sh).v);
  const spPar = A.wbwRow(B.cube, { fam: fa.j }, P12, 'spPar', opt());
  ok('Share of parent\'s ad spend on a parent row: "—", it belongs to the size rows', last(spPar).v === null && /size rows/.test(last(spPar).why) && spPar.avg.v === null);
  const kidRow = A.wbwRow(B.cube, { item: fa.kids.find(k => k.asin === 'BA1').item, famJ: fa.j }, P12, 'spPar', opt());
  ok('…and on the size BA1: 120 ÷ 200 = 60 %', near(last(kidRow).v, 0.6), last(kidRow).v);
  const pb = A.wbwRow(B.cube, { fam: famOf(B.cube, 'PB').j }, P12, 'acos', opt());
  ok('a parent with no ad sales: ACoS "—" with the reason (no ad sales), not 0', last(pb).v === null && /No ad sales/.test(last(pb).why), JSON.stringify(last(pb)));
  const kidS = A.wbwRow(B.cube, { item: fa.kids.find(k => k.asin === 'BA2').item, famJ: fa.j }, P12, 's', opt());
  ok('a size row: its own sales (5 × 40 × 1.2 = 240)', near(last(kidS).v, 240), last(kidS).v);
}

console.log('== both brands, and each alone ==');
{
  const sp = build({}, ['SP']).cube, cpc = build({}, ['CPC']).cube;
  ok('Ridhi only: PA and PB, no PC', sp.fams.map(f => f.parent).sort().join() === 'PA,PB');
  ok('CPC only: PC', cpc.fams.map(f => f.parent).join() === 'PC');
  const Ps = A.wbwPeriods(build({}, ['SP']).D, 'week', '', 12);
  const sh = A.wbwRow(sp, { fam: famOf(sp, 'PA').j }, Ps, 'spShare', opt());
  ok('Ridhi only: PA is 100 % of the brand choice\'s ad spend', near(last(sh).v, 1), last(sh).v);
}

console.log('== the TOTAL row ==');
{
  const f2 = B.cube.fams, tr = A.wbwTotalRef(B.cube, f2), row = k => A.wbwRow(B.cube, tr, P12, k, opt());
  const sumOf = (k, j) => f2.reduce((t, f) => t + (A.wbwRow(B.cube, { fam: f.j }, P12, k, opt()).cells[j].v || 0), 0);
  ok('every week\'s sales and units are the parents\' added up', P12.keys.every((w, j) => near(row('s').cells[j].v, sumOf('s', j)) && near(row('u').cells[j].v, sumOf('u', j))), JSON.stringify([last(row('s')).v, sumOf('s', 11)]));
  ok('its TACoS is the sums divided (never an average of the parents\' TACoS)', near(last(row('tacos')).v, sumOf('sp', 11) / sumOf('s', 11)), last(row('tacos')).v);
  ok('its colour is worked out against its own week before', last(row('s')).cls === A.wbwColour(last(row('s')).v, row('s').cells[10].v, 10, false) && near(last(row('s')).base, row('s').cells[10].v));
  const pa = A.wbwTotalRef(B.cube, [famOf(B.cube, 'PA')]);
  ok('of one parent (a filter): that parent\'s own row', JSON.stringify(A.wbwRow(B.cube, pa, P12, 's', opt())) === JSON.stringify(A.wbwRow(B.cube, { fam: famOf(B.cube, 'PA').j }, P12, 's', opt())));
  ok('Share of parent\'s ad spend is for sizes: "—" with the reason', last(row('spPar')).v === null && /size rows/.test(last(row('spPar')).why));
  ok('a share of the total ad spend: all parents = 100 %', near(last(row('spShare')).v, 1), last(row('spShare')).v);
  const old = A.wbwPeriods(B.D, 'week', '', 24);
  ok('weeks with no ad figures: "—" with the reason, not $0', A.wbwRow(B.cube, tr, old, 'sp', opt()).cells[0].v === null && /13 weeks|26 weeks/.test(A.wbwRow(B.cube, tr, old, 'sp', opt()).cells[0].why));
  const es = A.wbwEventSum(B.D, X(B.r), B.cube, { from: '2026-11-27', to: '2026-12-01' }), ev = A.wbwEventCell(B.cube, tr, 's', es);
  ok('a sale event\'s days: the parents added up too', near(ev.v, f2.reduce((t, f) => t + (A.wbwEventCell(B.cube, { fam: f.j }, 's', es).v || 0), 0)), JSON.stringify(ev));
}

console.log('== the colour rule ==');
{
  const C = A.wbwColour;
  ok('+10 % → green, −10 % → red, +9 % → plain (threshold 10)', C(110, 100, 10, false) === 'up' && C(90, 100, 10, false) === 'dn' && C(109, 100, 10, false) === '');
  ok('a cost is reversed: +10 % → red, −10 % → green', C(110, 100, 10, true) === 'dn' && C(90, 100, 10, true) === 'up');
  ok('threshold 5: +5 % green, +4 % plain', C(105, 100, 5) === 'up' && C(104, 100, 5) === '');
  ok('threshold 15: +12 % plain, −15 % red', C(112, 100, 15) === '' && C(85, 100, 15) === 'dn');
  ok('threshold 20: +19 % plain, +20 % green, −20 % red', C(119, 100, 20) === '' && C(120, 100, 20) === 'up' && C(80, 100, 20) === 'dn');
  ok('no base, or a base of 0: no colour', C(100, null, 10) === '' && C(100, 0, 10) === '');
  const fa = famOf(B.cube, 'PA');
  const t20 = A.wbwRow(B.cube, { fam: fa.j }, P12, 's', opt({ t: 20 })), t5 = A.wbwRow(B.cube, { fam: fa.j }, P12, 'u', opt({ t: 5 }));
  ok('in the grid: +20 % is green at ±20 % and at ±5 %', last(t20).cls === 'up' && last(t5).cls === 'up');
  const none = A.wbwRow(B.cube, { fam: fa.j }, P12, 's', opt({ cmp: 'none' }));
  ok('Compare with None: no colours at all', none.cells.every(c => c.cls === ''));
  const yoy = A.wbwRow(B.cube, { fam: fa.j }, P12, 's', opt({ cmp: 'yoy' }));
  ok('a week against last year: no colour (Sellora keeps 26 weeks)', yoy.cells.every(c => c.cls === ''));
  const avg6 = A.wbwRow(B.cube, { fam: fa.j }, P12, 's', opt({ cmp: 'avg6' }));
  ok('against the 6 weeks before (the test event week left out): +20 % → green', last(avg6).cls === 'up' && near(last(avg6).base, 600), JSON.stringify(last(avg6)));
  const Bm = build({}, null, 'month'), Pm = A.wbwPeriods(Bm.D, 'month', '', 6);
  const yoyM = A.wbwRow(Bm.cube, { fam: famOf(Bm.cube, 'PA').j }, Pm, 's', opt({ cmp: 'yoy' }));
  ok('a month against the same month last year: compared (Nov 2026 vs Nov 2025, the same orders → plain)', near(last(yoyM).base, last(yoyM).v) && last(yoyM).cls === '', JSON.stringify(last(yoyM)));
}

console.log('== sale events ==');
{
  ok('the list holds Prime Day, PBDD and BFCM for 2025 and 2026', ['2025', '2026'].every(y => ['Prime Day', 'PBDD', 'BFCM'].every(s => A.SALE_EVENTS.some(e => e.short === s && e.from.startsWith(y)))));
  ok('every event: from ≤ to, real dates', A.SALE_EVENTS.every(e => /^\d{4}-\d{2}-\d{2}$/.test(e.from) && e.from <= e.to));
  const list = [{ short: 'BFCM', name: 'BFCM 2026', from: '2026-11-27', to: '2026-12-01' }, { short: 'PBDD', name: 'PBDD 2026', from: '2026-10-06', to: '2026-10-07' }, { short: 'Prime Day', name: 'PD 2026', from: '2026-06-23', to: '2026-06-26' }];
  const P6 = A.wbwPeriods(B.D, 'week', '', 6), ev6 = A.wbwEvents(P6, list);
  ok('6 weeks (8 Nov – 19 Dec): only BFCM is inside', ev6.length === 1 && ev6[0].ev.short === 'BFCM', JSON.stringify(ev6.map(e => e.label)));
  ok('…labelled "BFCM 27 Nov–1 Dec", right after the week of 22 Nov', ev6[0].label === 'BFCM 27 Nov–1 Dec' && P6.keys[ev6[0].after] === '2026-11-22', JSON.stringify(ev6[0]));
  const ev12 = A.wbwEvents(P12, list);
  ok('12 weeks: PBDD (6–7 Oct) and BFCM, in date order; Prime Day (June) is outside', ev12.map(e => e.label).join(' · ') === 'PBDD 6–7 Oct · BFCM 27 Nov–1 Dec', JSON.stringify(ev12.map(e => e.label)));
  ok('52 weeks: Prime Day 23–26 Jun is inside', A.wbwEvents(A.wbwPeriods(B.D, 'week', '', 52), list).some(e => e.label === 'Prime Day 23–26 Jun'));
  ok('a day range: "6–7 Oct", "27 Nov–1 Dec", "15 Jul"', A.wbwDayRange('2026-10-06', '2026-10-07') === '6–7 Oct' && A.wbwDayRange('2026-11-27', '2026-12-01') === '27 Nov–1 Dec' && A.wbwDayRange('2026-07-15', '2026-07-15') === '15 Jul');
  const es = A.wbwEventSum(B.D, X(B.r), B.cube, list[0]);
  const fa = famOf(B.cube, 'PA');
  const cell = A.wbwEventCell(B.cube, { fam: fa.j }, 's', es);
  ok('an event cell: PA\'s sales over its 5 days from the per-day figures (600 ÷ 7 × 5)', es.ok && near(cell.v, 600 / 7 * 5, 1e-6), JSON.stringify(cell));
  const ssCell = A.wbwEventCell(B.cube, { fam: fa.j }, 'ss', es);
  ok('an event cell has no sessions (Amazon gives them per week): "—" saying so', ssCell.v === null && /per week/.test(ssCell.why), JSON.stringify(ssCell));
  const old = A.wbwEventSum(B.D, X(B.r), B.cube, list[1]);
  ok('an event older than the 45 days of per-day figures: "—" with the reason', !old.ok && /45 days/.test(old.why), JSON.stringify(old));
}

console.log('== the metric switch is instant: one cube, every metric from it ==');
{
  const cube = B.cube, t0 = Date.now();
  const before = cube.iv;
  A.WBW_METRICS.forEach(m => cube.fams.forEach(f => A.wbwRow(cube, { fam: f.j }, P12, m.k, opt())));
  [5, 15, 20].forEach(t => cube.fams.forEach(f => A.wbwRow(cube, { fam: f.j }, P12, 's', opt({ t }))));
  ok('every metric and threshold read from the same cube (nothing rebuilt)', cube.iv === before && Date.now() - t0 < 200, Date.now() - t0 + ' ms');
}

console.log('== speed: 600 parents × 4 sizes ==');
{
  const big = [];
  for (let i = 0; i < 600; i++) for (let k = 0; k < 4; k++) big.push(['SP', 'S' + i + '-' + k, 'Z' + String(i * 4 + k).padStart(9, '0'), 'red', k + 'x', 'Q' + String(i).padStart(9, '0'), 3 + k, 20, [100, 5, 6, 1, 20], 10]);
  const r = raw({ P: big });
  const t0 = Date.now();
  const D = A.vinsBuild(r);
  const pof = (b, a) => 'Q' + String(Math.floor(+a.slice(1) / 4)).padStart(9, '0');
  const cube = A.wbwCube(D, 'week', ['SP', 'CPC'], pof, {});
  const P = A.wbwPeriods(D, 'week', '', 12);
  const rows = cube.fams.map(f => ({ f, row: A.wbwRow(cube, { fam: f.j }, P, 's', opt()) }));
  rows.sort((a, b) => (b.row.avg.v || 0) - (a.row.avg.v || 0));
  rows.slice(0, 25).forEach(x => A.wbwRow(cube, { fam: x.f.j }, P, 'tacos', opt()));
  const ms = Date.now() - t0;
  ok('600 parents: the model, the cube, every row sorted and the first 25 TACoS lines under 1 s (' + ms + ' ms)', cube.fams.length === 600 && ms < 1000, ms + ' ms, ' + cube.fams.length + ' parents');
  const t1 = Date.now();
  cube.fams.forEach(f => A.wbwRow(cube, { fam: f.j }, P, 'acos', opt()));
  ok('switching the metric for 600 parents: ' + (Date.now() - t1) + ' ms (under 300 ms)', Date.now() - t1 < 300);
}

console.log('== the summary strip ==');
{
  const M = A.plrModel({ D: B.D, X: X(B.r), kind: 'week', cmp: 'prev', brands: ['SP', 'CPC'], parentOf });
  const sd = { SP: {}, CPC: {} };
  for (let d = '2026-06-01'; d < TODAY; d = add(d, 1)) { sd.SP[d] = [100, 5, 4]; sd.CPC[d] = [30, 3, 2]; }
  const strip = A.wbwStrip(B.D, M.now, M.was, M.span, M.cmpSpan, ['SP', 'CPC'], sd, 10), g = k => strip.find(x => x.k === k);
  ok('the strip has the sheet\'s 17 figures in order', strip.map(x => x.t).join('|') === 'Sessions|Clicks|Ad spend|Ad orders|Ad sales|CPC|CVR|ACoS|ROAS|Cost per ad order|AOV ads|Total orders|Total sales|TACoS|AOV|Organic orders|Organic sales', strip.map(x => x.t).join('|'));
  // newest week, both brands: sp = 200 + 80 = 280, clicks = (50+20+5)*2 + 80*2 = 310, ad orders = (5+2+0)*2 + 16 = 30, ad sales = 460 + 400 = 860
  ok('Ad spend 280, Clicks 310, Ad orders 30, Ad sales 860', near(g('sp').v, 280) && near(g('c').v, 310) && near(g('ao').v, 30) && near(g('as').v, 860), JSON.stringify([g('sp').v, g('c').v, g('ao').v, g('as').v]));
  ok('CPC = 280 ÷ 310, ROAS = 860 ÷ 280, Cost per ad order = 280 ÷ 30, AOV ads = 860 ÷ 30', near(g('cpc').v, 280 / 310) && near(g('roas').v, 860 / 280) && near(g('cpo').v, 280 / 30) && near(g('aovAds').v, 860 / 30));
  const tot = 720 + 120 + 240;   // PA + PB (4 × 25 × 1.2) + PC (20 × 10 × 1.2)
  ok('Total sales ' + tot + ', TACoS = 280 ÷ ' + tot + ', ACoS = 280 ÷ 860', near(g('s').v, tot) && near(g('tacos').v, 280 / tot) && near(g('acos').v, 280 / 860), g('s').v);
  ok('Total orders from Sales Dashboard\'s days: 7 × (4 + 2) = 42; AOV = 7 × 130 ÷ 42; Organic orders 42 − 30 = 12; Organic sales ' + tot + ' − 860', near(g('orders').v, 42) && near(g('aov').v, 910 / 42) && near(g('orgOrders').v, 12) && near(g('orgSales').v, tot - 860),
    JSON.stringify([g('orders').v, g('aov').v, g('orgOrders').v, g('orgSales').v]));
  ok('a change against the comparison: Ad spend +100 % is RED (cost), Total sales +20 % green', g('sp').cls === 'dn' && near(g('sp').ch, 1) && g('s').cls === 'up' && near(g('s').ch, 0.2), JSON.stringify([g('sp'), g('s')]));
  const noSd = A.wbwStrip(B.D, M.now, M.was, M.span, M.cmpSpan, ['SP', 'CPC'], null, 10);
  ok('Sales Dashboard not loaded: orders and AOV "—" with the reason, the rest still shown', noSd.find(x => x.k === 'orders').v === null && /Sales Dashboard/.test(noSd.find(x => x.k === 'orders').why) && near(noSd.find(x => x.k === 'sp').v, 280));
  const one = A.wbwStrip(B.D, M.now, M.was, M.span, M.cmpSpan, ['CPC'], sd, 10);
  ok('CPC alone: Ad spend 80, Total sales 240, orders 14', near(one.find(x => x.k === 'sp').v, 80) && near(one.find(x => x.k === 's').v, 240) && near(one.find(x => x.k === 'orders').v, 14));
}

console.log('== the WOW table ==');
{
  const sd = { SP: {}, CPC: {} };
  for (let d = '2026-06-01'; d < TODAY; d = add(d, 1)) { sd.SP[d] = [100, 5, 4]; sd.CPC[d] = [30, 3, 2]; }
  const P6 = A.wbwPeriods(B.D, 'week', '', 6), W = A.wbwWowRows(B.cube, P6, sd);
  ok('one row per week, the newest LAST', W.rows.length === 6 && W.rows[5].key === LASTW && W.rows[0].key === add(LASTW, -35));
  ok('Total sales growth of the newest week: +20 %', near(W.rows[5].growth.s, 0.2) && near(W.rows[4].growth.s, 0), JSON.stringify(W.rows.map(r => r.growth.s)));
  ok('Ad sales growth of the newest week: +100 %; Organic sales growth (1080 − 860 vs 900 − 430)', near(W.rows[5].growth.as, 1) && near(W.rows[5].growth.orgSales, (1080 - 860) / (900 - 430) - 1), JSON.stringify(W.rows[5].growth));
  ok('the first row has no growth (no row before it)', W.rows[0].growth.s === null);
  ok('the Avg row: the average of the 6 weeks\' total sales (5 × 900 + 1080) ÷ 6', near(W.avg.v.s, (5 * 900 + 1080) / 6) && /6 weeks/.test(W.avg.label), JSON.stringify([W.avg.v.s, W.avg.label]));
  ok('orders per week from Sales Dashboard: 7 × 6 = 42', near(W.rows[5].v.orders, 42));
  const W52 = A.wbwWowRows(B.cube, A.wbwPeriods(B.D, 'week', '', 52), sd);
  ok('52 weeks: the weeks with no figures are marked missing, the Avg uses only the others', W52.rows.filter(r => r.missing).length === 27 && /25 weeks/.test(W52.avg.label), W52.avg.label);
}

console.log('== deal badges (the Deal Calendar, read only) ==');
{
  const plan = { 'PA|2026-11-22': { t: 'LIGHTNING', v: 20 }, 'PA|2026-11-29': { t: 'BEST DEAL', v: 15, s: '2026-12-02', d: 3 }, 'PB|2026-11-22': { t: 'COUPON', v: 5 }, 'PA|bad': { t: 'DEAL' } };
  const hda = [{ asin: 'BA2', parent: 'PA', t: 'DEAL', v: 30, s: '2026-12-14', e: '2026-12-20' }, { asin: 'BC1', parent: 'PC', t: 'PED', v: 10, s: '2026-12-14', e: '2026-12-15' }, { asin: 'BA1', parent: '', t: 'PRICE DISC', v: 12, s: '2026-12-15', e: '2026-12-16' }];
  const w = (parent, asins, from, to) => A.wbwDealsOf(plan, hda, parent, asins, from, to).map(x => x.code).join(',');
  ok('a Lightning Deal in the planner\'s week → "LD"', w('PA', ['BA1', 'BA2', 'BA3'], '2026-11-22', '2026-11-28') === 'LD');
  ok('a Best Deal with its own start and 3 days (2–4 Dec) → "BD" in that week only', w('PA', [], '2026-11-29', '2026-12-05') === 'BD' && w('PA', [], '2026-12-06', '2026-12-12') === '');
  ok('a coupon → "Coupon"; another parent\'s deals are not shown', w('PB', [], '2026-11-22', '2026-11-28') === 'Coupon');
  ok('the HDA list: a 7-day deal on a size → "7D"; a price discount on a size with no parent recorded found by its ASIN → "Disc"', w('PA', ['BA1', 'BA2'], '2026-12-13', '2026-12-19') === '7D,Disc', w('PA', ['BA1', 'BA2'], '2026-12-13', '2026-12-19'));
  ok('Prime Exclusive Discount → "PED"', w('PC', ['BC1'], '2026-12-13', '2026-12-19') === 'PED');
  ok('nothing in the dates → no badge; a bad planner key is skipped', w('PA', [], '2026-10-01', '2026-10-07') === '');
  const d = A.wbwDealsOf(plan, hda, 'PA', [], '2026-11-22', '2026-11-28')[0];
  ok('a badge carries its name, discount and dates (for the tooltip)', d.name === 'Lightning Deal' && d.v === 20 && d.s === '2026-11-22' && d.e === '2026-11-28', JSON.stringify(d));
  ok('no Deal Calendar data: no badge, no error', A.wbwDealsOf(null, null, 'PA', [], '2026-11-22', '2026-11-28').length === 0);
}

console.log('== a change: 7 days before against 7 days after ==');
{
  const X0 = X(B.r), fx = c => A.plrChEffect(c, { D: B.D, X: X0, cube: B.cube, today: TODAY, days: c.days || 7, items: A.plrChItems(B.D, B.cube, c) });
  const e = fx({ brand: 'SP', asin: 'PA', change_date: '2026-12-09' });
  // before: 2–8 Dec (normal weeks) = 600; after: 10–12 Dec (3 normal days) + 13–16 Dec (4 days of the +20 % week)
  const after = 600 / 7 * 3 + 720 / 7 * 4;
  ok('Sales: 600 before, ' + after.toFixed(2) + ' after, Δ +' + ((after / 600 - 1) * 100).toFixed(1) + ' %', near(e.sales.before, 600, 1e-6) && near(e.sales.after, after, 1e-6) && near(e.sales.d, after / 600 - 1, 1e-9), JSON.stringify(e.sales));
  ok('Sessions per whole week: 340 the week before (29 Nov) and 340 the week after (13 Dec)', near(e.sessions.before, 340) && near(e.sessions.after, 340) && near(e.sessions.d, 0), JSON.stringify(e.sessions));
  ok('CVR: 17 ÷ 340 = 5 % before, 20.4 ÷ 340 = 6 % after (+20 %)', near(e.cvr.before, 0.05) && near(e.cvr.after, 0.06) && near(e.cvr.d, 0.2), JSON.stringify(e.cvr));
  ok('nothing is waiting', e.waiting === 0);
  const w = fx({ brand: 'SP', asin: 'PA', change_date: '2026-12-18' });
  ok('a change 3 days ago: the 7 days after are not over → "waiting (5 days left)", the before still shown', w.waiting === 5 && w.sales.after === null && /^waiting \(5 days left\)/.test(w.sales.why) && w.sales.before > 0, JSON.stringify(w.sales));
  ok('…and sessions wait for the whole week after: "waiting (6 days left…"', w.sessions.after === null && /^waiting \(6 days left/.test(w.sessions.why), JSON.stringify(w.sessions));
  const e14 = fx({ brand: 'SP', asin: 'PA', change_date: '2026-12-01', days: 14 });
  ok('14 against 14: 17 Nov–30 Nov (1200) against 2–15 Dec (12 normal days + 3 of the +20 % week)', near(e14.sales.before, 1200, 1e-6) && near(e14.sales.after, 600 / 7 * 11 + 720 / 7 * 3, 1e-6) && e14.weeks.before.length === 2, JSON.stringify(e14.sales));
  const kid = fx({ brand: 'SP', asin: 'BA2', change_date: '2026-12-09' });
  ok('a change on one size counts that size only (5 × 40 a week = 200 before)', near(kid.sales.before, 200, 1e-6), JSON.stringify(kid.sales));
  const old = fx({ brand: 'SP', asin: 'PA', change_date: '2026-03-10' });
  ok('a change older than the per-day figures (45 days): Sales "—" with that reason; sessions too old: "—"', old.sales.before === null && /45 days/.test(old.sales.why) && old.sessions.before === null && /26 weeks/.test(old.sessions.why), JSON.stringify([old.sales, old.sessions]));
  const none = fx({ brand: 'SP', asin: 'B0NOTHERE1', change_date: '2026-12-09' });
  ok('an ASIN with no figures: "—" with the reason, not 0', none.sales.before === null && /No figures/.test(none.sales.why), JSON.stringify(none.sales));
  const cpc = fx({ brand: 'CPC', asin: 'PC', change_date: '2026-12-09' });
  ok('CPC: 200 a week before (20 × 10)', near(cpc.sales.before, 200, 1e-6), JSON.stringify(cpc.sales));
  ok('the note says which days and weeks were compared', /2026-12-02 to 2026-12-08/.test(e.note) && /Sun–Sat/.test(e.note), e.note);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
