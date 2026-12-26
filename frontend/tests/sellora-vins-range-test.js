/* OUR OWN TEST (never touched by the sync): the maths of Variation Insights' command centre (25 Dec 2026) on made-up figures —
 * any dates (sales/plr-calc.js plrPick, plrCover, plrRange, plrCmpRange, plrSum), the change basis (daily rate or total), the totals beside Sales
 * Dashboard's, months side by side, ranks, what stands out, the stock forecast, the sentence, the filters' lists, the page's numbers as text.
 *   node tests/sellora-vins-range-test.js */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + extra : '')); } };
const eq = (name, got, want) => ok(name, JSON.stringify(got) === JSON.stringify(want), 'got ' + JSON.stringify(got) + ', want ' + JSON.stringify(want));
const near = (name, got, want) => ok(name, Math.abs(got - want) < 1e-6 * Math.max(1, Math.abs(want)), 'got ' + got + ', want ' + want);

const SRC = ['plr-calc.js', 'variation-calc.js', 'variation-range.js'].map(f => fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'sales', f), 'utf8')).join('\n');
const names = [...new Set([...SRC.matchAll(/^(?:async )?(?:function|const) ((?:vins|plr|VINS_|PLR_)\w+)/gm)].map(m => m[1]))];
const box = vm.createContext({ console });
vm.runInContext(SRC + `;this.V = { ${names.join(', ')} };`, box, { filename: 'vins-range.js' });
const V = box.V;

/* ---------------- made-up figures: today is Monday 21 Dec 2026 (US Pacific), so the last day is Sunday 20 Dec ---------------- */
const TODAY = '2026-12-21', YEST = '2026-12-20', add = V.vinsAdd, sunday = V.vinsSunday;
// what a product sells: units a day (price $10), from a day on
const PRODS = [
  ['SP', 'A1', 'S-A1', 'sage green', '60x90', 'Square Tablecloth', d => (d >= '2026-12-01' ? 6 : 10)],     // falls by 40% in December
  ['SP', 'A2', 'S-A2', 'sage green', '70 Round', 'Round Tablecloth', d => (d >= '2026-12-01' ? 0 : 4)],    // stops: out of stock
  ['SP', 'A3', 'S-A3', 'blue', '60x90', 'Square Tablecloth', () => 20],
  ['SP', 'A4', 'S-A4', 'red', 'Set of 4', 'Embroidery Table Napkins', d => (d >= '2026-12-01' ? 3 : 2)],
  ['CPC', 'C1', 'C-C1', 'navy blue', '18x18', 'Piping Throw Pillow Cover', () => 5],
];
const days = (from, to) => { const o = []; for (let d = from; d <= to; d = add(d, 1)) o.push(d); return o; };
const HIST = days('2025-10-01', TODAY);
function raw(o = {}) {
  const r = { brands: o.brands || ['SP', 'CPC'], today: TODAY, cat: { SP: {}, CPC: {} }, weekly: { SP: {}, CPC: {} }, adsW: { SP: {}, CPC: {} }, sessW: { SP: {}, CPC: {} }, daily: { SP: {}, CPC: {} },
    months: o.months ? { SP: {}, CPC: {} } : null, adM: {}, adMState: {}, stock: { SP: { 'S-A1': 30, 'S-A2': 0, 'S-A3': 4000, 'S-A4': 60 }, CPC: { 'C-C1': 300 } }, stockAt: {} };
  const w0 = add(sunday(TODAY), -7 * 25), d0 = add(TODAY, -45);
  PRODS.forEach(([b, a, sku, color, size, sub, f]) => {
    r.cat[b][sku] = { asin: a, color, size, subcat: sub };
    const W = r.weekly[b][a] = {}, D = r.daily[b][a] = {}, S = r.sessW[b][a] = {}, A = r.adsW[b][a] = {};
    HIST.forEach(d => {
      const u = f(d);
      if (d >= w0) { const k = sunday(d), t = W[k] || (W[k] = [0, 0]); t[0] += u; t[1] += u * 10; const s = S[k] || (S[k] = [0, 0, 0]); s[0] += u * 4; s[1] += u * 6; }
      if (d >= add(w0, 7 * 13)) { const t = A[sunday(d)] || (A[sunday(d)] = [0, 0, 0, 0, 0]); t[0] += 100; t[1] += 5; t[2] += 4; t[3] += 1; t[4] += 20; }
      if (d >= d0) D[d] = [u, u * 10];
      if (o.months) { const M = r.months[b][sku] || (r.months[b][sku] = {}), t = M[d.slice(0, 7)] || (M[d.slice(0, 7)] = [0, 0]); t[0] += u; t[1] += u * 10; }
    });
  });
  if (o.noStock) r.stock = null;
  return r;
}
const adsDay = { SP: {}, CPC: {} };
PRODS.forEach(([b, a]) => { adsDay[b][a] = Object.fromEntries(days(add(TODAY, -45), YEST).map(d => [d, [100, 5, 4, 1, 20]])); });
const mk = o => { const R = raw(o), D = V.vinsTag(V.vinsBuild(R), { parentOf: (b, a) => (a === 'A1' || a === 'A2' ? 'PSAGE' : a), nameOf: (b, p) => (p === 'PSAGE' ? 'Sage Tablecloths' : p), launchOf: (b, p) => (p === 'A4' ? 'New' : p === 'C1' ? 'Unknown' : 'Old') });
  return { D, X: { today: TODAY, yest: YEST, daily: R.daily, dailyFrom: add(TODAY, -45), dailyTo: YEST, adsDay: o && o.noAds ? null : adsDay, adsDayFrom: add(TODAY, -45), adsDayTo: YEST, adsDayState: '', monLoading: !(o && o.months), adWait: {} } }; };
const { D, X } = mk({}), M = mk({ months: true });
const sold = (f, from, to) => days(from, to).reduce((a, d) => a + f(d), 0), of = (T, a) => T.items.findIndex(it => it.asin === a);
const S = (o, T = M) => Object.assign({ brand: 'ALL', gran: 'range', cmp: 'prev', pick: 'mtd', from: '2026-12-01', to: YEST, rate: true, X: T.X }, o || {});

console.log('the quick picks');
eq('this month to date ends on the last complete day', V.plrPick('mtd', TODAY, YEST), { from: '2026-12-01', to: YEST, why: '' });
eq('last month · this quarter · year to date', ['lm', 'qtd', 'ytd'].map(k => { const p = V.plrPick(k, TODAY, YEST); return p.from + ' ' + p.to; }), ['2026-11-01 2026-11-30', '2026-10-01 2026-12-20', '2026-01-01 2026-12-20']);
eq('the last 7, 14, 30 and 90 days', ['d7', 'd14', 'd30', 'd90'].map(k => { const p = V.plrPick(k, TODAY, YEST); return V.plrDays(p.from, p.to); }), [7, 14, 30, 90]);
ok('the 1st of a month has no complete day yet: it says so', V.plrPick('mtd', '2026-12-01', '2026-11-30').why !== '');
eq('the button\'s days', [V.plrDayText('2026-12-01', YEST), V.plrDayText('2025-12-28', '2026-01-03'), V.plrDayText(YEST, YEST)], ['1 Dec – 20 Dec 2026', '28 Dec 2025 – 3 Jan 2026', '20 Dec 2026']);
eq('days in few letters', [V.plrShort('2026-11-01', '2026-11-30'), V.plrShort('2026-07-01', '2026-09-30'), V.plrShort('2025-01-01', '2025-12-31'), V.plrShort('2026-11-01', '2026-11-20'), V.plrShort('2026-10-26', '2026-11-24')],
  ['Nov\'26', 'Q3\'26', '2025', 'Nov 1–20', 'Oct 26–Nov 24']);
eq('the last day: yesterday; the sales\' last day when older; the ads\' last day when at most 3 days earlier', [V.vinsLastDay(TODAY, YEST, ''), V.vinsLastDay(TODAY, '2026-12-18', ''), V.vinsLastDay(TODAY, YEST, '2026-12-18'), V.vinsLastDay(TODAY, YEST, '2026-12-01')],
  [YEST, '2026-12-18', '2026-12-18', YEST]);
eq('the newest day of a per-day cache', [V.vinsMaxDay(X.daily), V.vinsMaxDay(null)], [TODAY, '']);

console.log('any dates, put together');
const r1 = V.plrRange(D, X, '2026-12-01', YEST);
ok('inside the 45 days: one piece of days', r1.ok && r1.parts.length === 1 && r1.parts[0].src === 'day' && r1.nDays === 20);
const r2 = V.plrRange(M.D, M.X, '2026-09-01', YEST);
ok('Sep to 20 Dec: whole months, then days', r2.ok && r2.parts.map(p => p.src).join() === 'month,month,month,day', JSON.stringify(r2.parts));
near('…and it adds up to exactly those days', V.plrSum(M.D, M.X, r2).by.get(of(M.D, 'A1'))[0], sold(PRODS[0][6], '2026-09-01', YEST));
const r3 = V.plrRange(D, X, '2026-10-04', YEST);
ok('without the monthly orders: whole weeks, then days', r3.ok && r3.parts[0].src === 'week' && r3.parts[r3.parts.length - 1].src !== 'month');
near('…exactly those days too', V.plrSum(D, X, r3).by.get(of(D, 'A3'))[0], 20 * V.plrDays('2026-10-04', YEST));
const r4 = V.plrRange(D, X, '2026-10-01', YEST);
ok('a Thursday 80 days back without the monthly orders: refused, with the reason', !r4.ok && /45 days per day/.test(r4.why) && /still being read/.test(r4.why), r4.why);
const r5 = V.plrRange(D, X, '2026-10-01', YEST, { snap: true });
ok('…with snap it starts on the nearest Sunday, and says which days', r5.ok && r5.from === '2026-10-04' && r5.asked[0] === '2026-10-01');
eq('refused: no dates, the wrong way round, past yesterday', [V.plrRange(D, X, '', '').why, V.plrRange(D, X, YEST, '2026-12-01').why, V.plrRange(D, X, '2026-12-01', TODAY).why.slice(0, 32)],
  ['Pick the first and the last day.', 'The first day is after the last day.', 'The range runs past yesterday: t']);

console.log('compared with');
let c = V.vinsCtx(M.D, S());
eq('this month to date at a daily rate: against the whole month before', [c.w.short, c.w.prevShort, V.vinsBasis(c.w), c.w.nDays], ['Dec 1–20', 'Nov\'26', 'vs Nov\'26 · daily rate', 20]);
near('…November brought to 20 days', c.was.by.get(of(M.D, 'A1'))[0], 10 * 20);
c = V.vinsCtx(M.D, S({ rate: false }));
eq('as totals: the first 20 days of November', [c.w.prevDays, V.vinsBasis(c.w)], [['2026-11-01', '2026-11-20'], 'vs Nov 1–20 · total']);
c = V.vinsCtx(M.D, S({ pick: 'lm', from: '2026-11-01', to: '2026-11-30' }));
near('last month against the month before (31 days brought to 30)', c.was.by.get(of(M.D, 'A3'))[0], 600);
eq('…named', c.w.prevShort, 'Oct\'26');
c = V.vinsCtx(M.D, S({ pick: 'd7', from: '2026-12-14', to: YEST }));
eq('the last 7 days against the 7 before', c.w.prevDays, ['2026-12-07', '2026-12-13']);
c = V.vinsCtx(M.D, S({ cmp: 'yoy' }));
eq('last year, month to date: the whole December of last year (only months are kept that far back)', [c.w.cmpOk, c.w.prevShort], [true, 'Dec\'25']);
c = V.vinsCtx(M.D, S({ cmp: 'yoy', rate: false }));
ok('…as totals it is refused, with the reason', !c.w.cmpOk && /whole months before that/.test(c.w.why) && c.was === null, c.w.why);
c = V.vinsCtx(M.D, S({ cmp: 'none' }));
eq('none', [c.w.none, c.w.cmpOk, V.vinsBasis(c.w)], [true, false, 'no comparison']);
const cd = V.vinsCtx(D, S({}, { X }));
ok('before the monthly orders: November from whole weeks and days', cd.w.cmpOk && cd.w.prevShort === 'Nov\'26');

console.log('ads and sessions are known on their own days');
c = V.vinsCtx(M.D, S());
ok('month to date: ads from the days, no sessions (they come per week), with the reason', c.adOk && !c.ssOk && /per week/.test(V.vinsWhyNo(c, 'ss')));
near('…ad spend: $4 a day for each of 5 products', V.vinsTotals(M.D, M.X, c.w.span, c.mask, c.brands).sp, 4 * 20 * 5);
c = V.vinsCtx(M.D, S({ pick: 'custom', from: '2026-12-06', to: '2026-12-19' }));
ok('two whole weeks have sessions', c.ssOk);
const N = mk({ months: true, noAds: true }), cn = V.vinsCtx(N.D, S({ X: N.X }));
ok('no ad figures per day: null with a reason, never 0', !cn.adOk && V.vinsTab(N.D, cn, it => it.color, 'sp').every(r => r.v === null) && V.vinsWhyNo(cn, 'sp').length > 20);

console.log('the totals beside Sales Dashboard\'s');
const sd = { SP: {}, CPC: {} };
HIST.forEach(d => { sd.SP[d] = [400, 40, 30]; sd.CPC[d] = [50, 5, 4]; });
c = V.vinsCtx(M.D, S());
let t = V.vinsTotals(M.D, M.X, c.w.span, c.mask, c.brands, sd), tp = V.vinsTotals(M.D, M.X, c.w.cmpSpan, c.mask, c.brands, sd);
eq('no filter: sales, units and orders are Sales Dashboard\'s; order value from them', [t.src, t.s, t.u, t.o, +t.aov.toFixed(2)], ['sd', 9000, 900, 680, 13.24]);
near('…November at its daily rate for 20 days', tp.s, 450 * 20);
near('organic sales = sales − ad sales', t.org, 9000 - 20 * 20 * 5);
t = V.vinsTotals(M.D, M.X, c.w.span, c.mask, c.brands);
ok('with a filter: the products\' own; orders are not known, with the reason', t.src === 'products' && t.o === null && /not per product/.test(V.vinsTotWhy(t, 'o')));
const hl = V.vinsHeadline(c, sd);
eq('the headline follows the same basis', [hl.sales, Math.round(hl.salesP), hl.orders], [9000, 9000, 680]);

console.log('one measure per row: change, share, rank');
let rows = V.vinsTab(M.D, c, it => it.color, 's');
const row = k => rows.find(r => r.key === k);
eq('sales, biggest first', rows.map(r => [r.key, Math.round(r.v)]), [['Blue', 4000], ['Sage Green', 1200], ['Navy Blue', 1000], ['Red', 600]]);
near('Sage Green against November\'s daily rate', row('Sage Green').ch, 1200 / 2800 - 1);
eq('shares add up to 1; ranks and moves', [+rows.reduce((a, r) => a + r.share, 0).toFixed(6), rows.map(r => r.move)], [1, [0, 0, 0, 0]]);
rows = V.vinsTab(M.D, c, it => it.color, 'acos');
ok('a rate has no share', rows.every(r => r.share === null) && Math.abs(rows[0].v - 0.2) < 1e-9);
ok('Orders per product: null, with the reason', V.vinsTab(M.D, c, it => it.color, 'o').every(r => r.v === null) && V.vinsWhyNo(c, 'o') === V.VINS_NO_ORDERS);
eq('the masks: sub-category, launch, parent, find a colour', [{ sub: 'Round Tablecloth' }, { launch: 'New' }, { par: 'SP|PSAGE' }, { find: 'BLU' }].map(o => { const m = V.vinsMask(M.D, S(o)); return M.D.items.filter((x, i) => m[i]).map(x => x.asin).join(); }), ['A2', 'A4', 'A1,A2', 'A3,C1']);
const fc0 = V.vinsFacets(M.D, S({ cat: 'Tablecloth' }));
eq('the filters\' lists follow the other filters', [fc0.color, fc0.cat, fc0.n, fc0.parents], [['Blue', 'Sage Green'], ['Napkins', 'Pillow Cover', 'Tablecloth'], 3, 2]);

console.log('what stands out');
const out = V.vinsOutliers(Array.from({ length: 12 }, (_, i) => ({ key: 'K' + i, s: 100, sP: 100, ch: i === 5 ? -0.8 : 0.01 * i })));
eq('one far from the rest is marked, the others are not', [...out.keys()], ['K5']);
eq('too few rows to judge: none', V.vinsOutliers(rows).size, 0);

console.log('months side by side');
const cols = V.vinsMonthCols(M.D, M.X, 8), all = V.vinsMask(M.D, S()), ser = V.vinsSeries(M.D, cols, all, it => it.color);
eq('the last 8 months, December so far', [cols.length, cols[0].ym, cols[7].ym, cols[7].sofar, cols[7].days], [8, '2026-05', '2026-12', true, 20]);
eq('Sage Green per day: November, December', [6, 7].map(j => V.vinsCell(ser.get('Sage Green'), j, cols, 's', ['SP', 'CPC'], true)), [140, 60]);
ok('ads of a month with none: null, with the reason', V.vinsCell(ser.get('Blue'), 0, cols, 'sp', ['SP', 'CPC'], true) === null && V.vinsCellWhy(cols[0], 'sp', ['SP', 'CPC']).length > 20);
const early = V.vinsMonthCols(D, X, 8);
ok('before the monthly orders: the months the weeks reach, each saying which days stand for it', early.length >= 5 && early.some(x => x.approx), early.map(x => x.ym).join());
eq('Sales Dashboard\'s months', V.vinsSdMonths(sd, ['SP', 'CPC'], YEST, 2).map(m => [m.ym, m.s, m.days, m.full]), [['2026-11', 13500, 30, true], ['2026-12', 9000, 20, true]]);

console.log('the stock forecast');
const F = V.vinsForecast(M.D, M.X, all, 'mix'), f = a => F.rows.find(r => r.it.asin === a);
near('Sage 60x90: blended 6 a day… (7 and 14 days at 6, 30 days at 7⅓)', f('A1').rate, (6 + 6 + (20 * 6 + 10 * 10) / 30) / 3);
eq('statuses', PRODS.map(p => f(p[1]).st), ['crit', 'out', 'over', 'low', 'ok']);
near('need in 30 days, and the units stock cannot serve', f('A1').lost, f('A1').rate * 30 - 30);
near('…in dollars at its own price', f('A1').lostS, f('A1').lost * 10);
ok('a product out of stock counts at a pace it still has', f('A2').rate > 0 && f('A2').q === 0);
eq('the counts add up', [F.tot.n, Object.values(F.tot.st).reduce((a, x) => a + x, 0), F.tot.st.out], [5, 5, 1]);
eq('per colour: Sage Green loses most', V.vinsFcGroup(F.rows, it => it.color)[0].key, 'Sage Green');
ok('90 days of pace: 91 days or fewer, brought to 90', V.vinsForecast(M.D, M.X, all, '90').ok);
const ns = mk({ months: true, noStock: true });
eq('no stock read: no rows, and it says so', [V.vinsForecast(ns.D, ns.X, all, 'mix').rows.length, V.vinsForecast(ns.D, ns.X, all, 'mix').why], [0, 'The saved stock was not read.']);
ok('a product selling with no stock record is counted apart, never as out of stock', (() => { const q = mk({ months: true }); q.D.stock.delete(of(q.D, 'A3')); const z = V.vinsForecast(q.D, q.X, all, 'mix'); return z.unknown === 1 && z.rows.length === 4; })());

console.log('the sentence');
rows = V.vinsTab(M.D, c, it => it.color, 's');
const say = V.vinsSay(M.D, c, rows, { word: 'colour', dim: 'color', m: 's', fc: F });
eq('the biggest mover, how much, against what, and why', say.text, 'Sage Green is down 57.1% vs Nov\'26 on daily rate — the biggest drop (−$1,600); the 70 Round is out of stock; most of it is the Sage Green Square Tablecloth 60 x 90.');
const cN = V.vinsCtx(M.D, S({ cmp: 'none' }));
eq('no comparison: the biggest', V.vinsSay(M.D, cN, V.vinsTab(M.D, cN, it => it.color, 's'), { word: 'colour', dim: 'color', m: 's' }).text, 'Blue is the biggest colour: 58.8% of total sales (no comparison chosen).');
ok('a rate: in points of the rate, and only among rows that sell', /ACoS/.test(V.vinsSay(M.D, c, V.vinsTab(M.D, c, it => it.color, 'acos'), { word: 'colour', dim: 'color', m: 'acos' }).text));
ok('the stock\'s sentence', /^1 product is out of stock; \$[\d,.K]+ of sales are at risk in the next 30 days, most in Tablecloth/.test(V.vinsSayStock(M.D, F)), V.vinsSayStock(M.D, F));

console.log('numbers as text');
eq('money', [371000, 9300, 12345, 1240000, 999960, 0, 0.4, -15600, null].map(V.vinsUsd), ['$371.0K', '$9,300', '$12.3K', '$1.24M', '$1.00M', '$0', '<$1', '−$15.6K', '—']);
eq('percent: one decimal always', [0.273, 0.05, 1, null].map(V.vinsPc), ['27.3%', '5.0%', '100.0%', '—']);
eq('a change', [0.273, -0.041, 0, 20, null].map(V.vinsMove), ['▲ 27.3%', '▼ 4.1%', '0.0%', '▲ >999%', '—']);
eq('counts', [1234.4, 3.25, 0, 1240000].map(V.vinsCount), ['1,234', '3.3', '0', '1.24M']);
eq('a difference in the measure\'s own words', [V.vinsDiff('s', 1200), V.vinsDiff('u', -35), V.vinsDiff('acos', 0.021)], ['+$1,200', '−35', '+2.1 pts']);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
