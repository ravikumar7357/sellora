/* OUR OWN TEST (never touched by the sync): Sales → Variation Insights' maths (src/app/sales/variation-calc.js) on made-up
 * figures — every action card's rule, each view's numbers (colour, size, category, period, vs last year), the cross-check
 * with Sales Dashboard, empty data, one brand and both, the AI's facts and number check, and the redraw's speed.
 *   node tests/sellora-variation-insights-test.js */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');

let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + extra : '')); } };
const eq = (name, got, want) => ok(name, JSON.stringify(got) === JSON.stringify(want), 'got ' + JSON.stringify(got) + ', want ' + JSON.stringify(want));

// the period and comparison maths is Parent Performance's (plr-calc.js): one shared helper
const SRC = ['plr-calc.js', 'variation-calc.js'].map(f => fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'sales', f), 'utf8')).join('\n');
const ctx = vm.createContext({ console });
vm.runInContext(SRC + `;this.V = { VINS_CFG, vinsBuild, vinsWindow, vinsCtx, vinsRows, vinsMask, vinsKnown, vinsVal, vinsGroup, vinsCards, vinsSizeGaps,
  vinsHeadline, vinsChecks, vinsPoints, vinsFacts, vinsNumsOk, vinsAiCost, vinsCostTxt, vinsColor, vinsFamily, vinsSize, vinsCat, vinsSwatch, vinsLabel,
  vinsSpan, vinsSunday, vinsMoney, vinsPct, vinsChg, vinsInt, vinsDaysTxt, vinsStockBy, vinsStale, vinsStaleLine, VINS_OLD_H };`, ctx, { filename: 'variation-calc.js' });
const V = ctx.V;

/* ---------------- made-up figures: today is Wednesday 16 Dec 2026 (US Pacific) ---------------- */
const TODAY = '2026-12-16';
const add = (iso, n) => new Date(Date.parse(iso + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
const WEEKS = Array.from({ length: 26 }, (_, i) => add('2026-12-13', -7 * (25 - i)));   // 26 Sundays, the last one still running
const LAST = WEEKS[24], PREV = WEEKS[23];                                                 // 6 Dec (last complete), 29 Nov
// SP's products: [sku, asin, colour, size, sub, sales a week, units a week]
const SP = [
  ['TC-SAGE-6090', 'B0SAGE6090', 'sage green', '60x90', 'Square Tablecloth', 500, 10],
  ['TC-SAGE-70R', 'B0SAGE070R', 'sage green', '70 Round', 'Round Tablecloth', 300, 6],
  ['TC-RED-6090', 'B0RED06090', 'red', '60x90', 'Square Tablecloth', 100, 2],
  ['TC-BLUE-6090', 'B0BLUE6090', 'blue', '60x90', 'Square Tablecloth', 1000, 20],
  ['TC-IVORY-6090', 'B0IVOR6090', 'ivory', '60x90', 'Square Tablecloth', 1200, 24],
  ['TC-RED-70R', 'B0RED0070R', 'red', '70 Round', 'Round Tablecloth', 100, 2],
  ['TC-BLUE-70R', 'B0BLUE070R', 'blue', '70 Round', 'Round Tablecloth', 400, 8],
  ['NP-MUSTARD', 'B0MUSTNAPK', 'mustard yellow', 'Set of 4', 'Embroidery Table Napkins', 0, 0],
];
const CPC = [['CPC-NAVY-PC', 'B0CPCNAVY1', 'navy blue', '18x18', 'Piping Throw Pillow Cover', 700, 35]];
function salesOf(sku, w, base) {
  if (sku === 'TC-BLUE-6090' && w === LAST) return 1380;          // Blue grows: (1380 + 400) against (1000 + 400)
  if (sku === 'TC-IVORY-6090' && w === LAST) return 1000;         // Ivory shrinks: 1000 against 1500
  if (sku === 'TC-IVORY-6090' && w === PREV) return 1500;
  return base;
}
function raw(o = {}) {
  const r = { brands: o.brands || ['SP', 'CPC'], today: TODAY, cat: {}, weekly: {}, adsW: {}, sessW: {}, daily: {}, months: null, adM: {}, adMState: {}, stock: {}, stockAt: {} };
  const put = (b, list) => {
    r.cat[b] = {}; r.weekly[b] = {}; r.adsW[b] = {}; r.sessW[b] = {}; r.daily[b] = {};
    list.forEach(([sku, asin, color, size, sub, s, u]) => {
      r.cat[b][sku] = { asin, color, size, subcat: sub };
      if (s) r.weekly[b][asin] = Object.fromEntries(WEEKS.map(w => [w, [u, salesOf(sku, w, s)]]));
      r.sessW[b][asin] = Object.fromEntries(WEEKS.map(w => [w, [100, 150, 90]]));
    });
  };
  put('SP', SP); put('CPC', CPC);
  // ads: 13 weeks (WEEKS[12..24]); the oldest is not judged (Amazon's window may cut it)
  const ad = (b, asin, v) => { r.adsW[b][asin] = Object.fromEntries(WEEKS.slice(12, 25).map(w => [w, v])); };
  ad('SP', 'B0RED06090', [1000, 50, 50, 1, 60]); ad('SP', 'B0RED0070R', [2000, 100, 100, 2, 100]);
  ['B0SAGE6090', 'B0BLUE6090', 'B0IVOR6090'].forEach(a => ad('SP', a, [500, 20, 20, 2, 200]));
  ad('CPC', 'B0CPCNAVY1', [800, 40, 70, 7, 300]);
  // the last 45 days, per day: Sage 60x90 sells 9 a day; Red 60x90 27 in 30 days; Ivory 5 a day; Navy 5 a day; the napkins nothing
  for (let d = 1; d <= 45; d++) {
    const day = add(TODAY, -d), dd = (b, a, u) => { (r.daily[b][a] = r.daily[b][a] || {})[day] = [u, u * 50]; };
    dd('SP', 'B0SAGE6090', 9); dd('SP', 'B0RED06090', d <= 27 ? 1 : 0); dd('SP', 'B0IVOR6090', 5); dd('SP', 'B0BLUE6090', 3); dd('CPC', 'B0CPCNAVY1', 5);
  }
  r.stock.SP = { 'TC-SAGE-6090': 108, 'TC-RED-6090': 10, 'NP-MUSTARD': 340, 'TC-BLUE-6090': 500, 'TC-IVORY-6090': 600 };
  r.stock.CPC = { 'CPC-NAVY-PC': 400 };
  if (o.months) {
    r.months = { SP: {}, CPC: {} };
    const months = []; for (let y = 2024; y <= 2026; y++) for (let m = 1; m <= 12; m++) { const ym = y + '-' + String(m).padStart(2, '0'); if (ym <= '2026-12') months.push(ym); }
    SP.forEach(([sku, , , , , s, u]) => { if (s) r.months.SP[sku] = Object.fromEntries(months.map(m => [m, [u * 4, (m.startsWith('2026') ? 1.25 : 1) * s * 4 + (m === '2026-11' && sku === 'TC-BLUE-6090' ? 800 : 0)]])); });
    CPC.forEach(([sku, , , , , s, u]) => { r.months.CPC[sku] = Object.fromEntries(months.map(m => [m, [u * 4, s * 4]])); });
    r.months.SP['NO-ASIN-SKU'] = { '2026-11': [40, 2000] };          // a SKU the catalogue does not know
    r.adMState = { SP: { '2026-10': 'full', '2026-11': 'full', '2026-09': 'part' }, CPC: { '2026-10': 'full', '2026-11': 'full' } };
    r.adM = { SP: { '2026-11': { B0RED06090: [4000, 200, 200, 4, 240] }, '2026-10': { B0RED06090: [4000, 200, 180, 4, 240] } }, CPC: { '2026-11': { B0CPCNAVY1: [100, 10, 90, 2, 60] } } };
  }
  if (o.noStock) { r.stock = null; }
  return r;
}
const S0 = o => Object.assign({ brand: 'SP', gran: 'week', cmp: 'prev', cat: '', fam: '', color: '', size: '', list: null }, o || {});

/* ---------------- the words ---------------- */
console.log('the words');
eq('a colour: one spelling (the prototype\'s aliases), capitalised', [V.vinsColor('royal biege'), V.vinsColor(' sage  green '), V.vinsColor('')], ['Royal Beige', 'Sage Green', 'Unknown']);
eq('a colour family', [V.vinsFamily('Sage Green'), V.vinsFamily('Navy Blue'), V.vinsFamily('White Floral'), V.vinsFamily('Mix Assorted'), V.vinsFamily('Zebra')], ['Green', 'Blue', 'White', 'Mix / Assorted', 'Pattern / Other']);
eq('a size: "60X90" and "60 x 90" are one size', [V.vinsSize('60X90'), V.vinsSize('60 x 90'), V.vinsSize('')], ['60 x 90', '60 x 90', 'Unknown']);
eq('a category from the sub-category (the table, then a guess)', [V.vinsCat('Square Tablecloth'), V.vinsCat('Embroidery Table Napkins'), V.vinsCat('Fancy table runner'), V.vinsCat('Zzz')], ['Tablecloth', 'Napkins', 'Table Runner', 'Unknown']);
ok('a swatch for a known colour, else its family\'s', V.vinsSwatch('Sage Green') === '#a3b18a' && /^#/.test(V.vinsSwatch('Zebra Green')));
eq('numbers as text', [V.vinsMoney(48200.4), V.vinsMoney(-1200), V.vinsPct(0.2213), V.vinsPct(0.0612), V.vinsChg(0.38), V.vinsChg(-0.24), V.vinsChg(0.061), V.vinsInt(1930), V.vinsDaysTxt(12.4), V.vinsDaysTxt(Infinity), V.vinsDaysTxt(null)],
  ['$48,200', '−$1,200', '22%', '6.1%', '+38%', '−24%', '+6.1%', '1,930', '12 days', 'no sales', '—']);
eq('periods: a week Sunday to Saturday, a month, a quarter', [V.vinsSpan('week', '2026-11-29'), V.vinsSpan('month', '2026-02'), V.vinsSpan('quarter', '2026-Q3')],
  [['2026-11-29', '2026-12-05'], ['2026-02-01', '2026-02-28'], ['2026-07-01', '2026-09-30']]);
eq('period names', [V.vinsLabel('week', '2026-12-06'), V.vinsLabel('week', '2026-11-29'), V.vinsLabel('month', '2026-11'), V.vinsLabel('quarter', '2026-Q4')], ['Dec 6–12', 'Nov 29–Dec 5', 'Nov 2026', 'Q4 2026']);
eq('the Sunday of a day', [V.vinsSunday('2026-12-16'), V.vinsSunday('2026-12-13')], ['2026-12-13', '2026-12-13']);

/* ---------------- the model ---------------- */
console.log('the model');
const D = V.vinsBuild(raw());
eq('26 weeks; the running week is "thin" (left out of every comparison)', [D.grans.week.keys.length, D.grans.week.thin[25], D.grans.week.thin[24]], [26, 1, 0]);
ok('one product per brand + ASIN; the napkins (no sales) are there through their stock', D.items.length === 9 && D.items.some(it => it.asin === 'B0MUSTNAPK'));
ok('no monthly figures yet: no Month or Quarter', D.grans.month === null && D.grans.quarter === null);
const Kw = V.vinsKnown(D.grans.week, ['SP']);
eq('ad weeks known: 12 (13 came back; the oldest is not judged); sessions all 26', [Kw.ad.reduce((a, x) => a + x, 0), Kw.ad[12], Kw.ad[13], Kw.sess.reduce((a, x) => a + x, 0)], [12, 0, 1, 26]);
const sage = D.stock.get(D.items.findIndex(it => it.asin === 'B0SAGE6090'));
eq('stock: units, the last 30 complete days, days of stock, the last sale', [sage.q, sage.l30, Math.round(sage.cover), sage.last], [108, 270, 12, '2026-12-15']);

/* ---------------- the window ---------------- */
console.log('the window');
let w = V.vinsWindow(D, 'week', 'prev');
eq('Week vs previous: the last complete week against the one before', [w.key, w.prevKey, w.label, w.prevLabel, w.nDays, w.why], [LAST, PREV, 'Dec 6–12, 2026', 'Nov 29–Dec 5, 2026', 7, '']);
w = V.vinsWindow(D, 'week', 'yoy');
ok('Week vs last year: not possible (26 weeks kept), and it says why', /26 weeks/.test(w.why) && w.prev === -1, w.why);
w = V.vinsWindow(D, 'month', 'prev');
ok('Month before the monthly orders are in: it says they are being read', /Reading the monthly orders/.test(w.why) && w.loading, w.why);

/* ---------------- each view's numbers ---------------- */
console.log('the views (week, SP)');
const C = V.vinsCtx(D, S0());
const colours = V.vinsRows(D, C, it => it.color);
const row = k => colours.find(r => r.key === k);
const T = 500 + 300 + 100 + 1380 + 1000 + 100 + 400;
eq('colours: sales in the window, biggest first; a colour with stock but no sale is still listed (last)', colours.map(r => [r.key, r.s]), [['Blue', 1780], ['Ivory', 1000], ['Sage Green', 800], ['Red', 200], ['Mustard Yellow', 0]]);
eq('…the share of sales, the change against the week before', [row('Blue').share, +row('Blue').ch.toFixed(4), +row('Ivory').ch.toFixed(4)], [1780 / T, +(1780 / 1400 - 1).toFixed(4), +(1000 / 1500 - 1).toFixed(4)]);
eq('…ad spend, its share, ACoS, TACOS (Red: $150 of $210)', [row('Red').sp, +row('Red').spshare.toFixed(4), +row('Red').acos.toFixed(4), +row('Red').tacos.toFixed(4)], [150, +(150 / 210).toFixed(4), +(150 / 160).toFixed(4), +(150 / 200).toFixed(4)]);
eq('…stock per colour, days of stock', [row('Sage Green').q, Math.round(row('Sage Green').cover)], [108, 12]);
const sizes = V.vinsRows(D, V.vinsCtx(D, S0({ cat: 'Tablecloth' })), it => it.size);
eq('sizes in Tablecloth', sizes.map(r => [r.key, r.s]), [['60 x 90', 2980], ['70 Round', 800]]);
const cats = V.vinsRows(D, C, it => it.cat);
eq('categories (the napkins: stock, no sale)', cats.map(r => [r.key, r.s]), [['Tablecloth', T], ['Napkins', 0]]);
const fam = V.vinsRows(D, C, it => it.fam);
eq('colour families', fam.map(r => [r.key, r.s]), [['Blue', 1780], ['Pattern / Other', 1000], ['Green', 800], ['Red', 200], ['Yellow / Gold', 0]]);
const g = V.vinsGroup(D, D.grans.week, C.mask, () => 'ALL').get('ALL');
eq('the period table: sales per week (the last three)', [g.s[22], g.s[23], g.s[24]], [3600, 3600 - 1200 + 1500, T]);
eq('a week without ad figures says so (null), never 0', [V.vinsVal(g, 'sp', 5, C.K), V.vinsVal(g, 'sp', 24, C.K)], [null, 210]);
const flt = V.vinsCtx(D, S0({ color: 'Blue' }));
eq('a filter (colour) narrows everything', V.vinsRows(D, flt, it => it.size).map(r => [r.key, r.s]), [['60 x 90', 1380], ['70 Round', 400]]);

/* ---------------- each action card's rule ---------------- */
console.log('the action cards');
const cards = V.vinsCards(D, S0());
const card = k => cards.find(c => c.kind === k);
eq('one card per kind, most urgent first', cards.map(c => c.kind), ['cap', 'restock', 'waste', 'shrink', 'dead', 'grow', 'size']);
eq('Restock: sells 30+ a month, under 30 days of stock', [card('restock').head, card('restock').num], ['Sage Green Square Tablecloth 60 x 90', '12 days left, sells 9/day']);
eq('Cap ads: under 15 days of stock, $150+ of ads in 4 weeks', [card('cap').head, card('cap').num], ['Red Square Tablecloth 60 x 90', '$200 ad spend in 4 weeks, 11 days of stock left']);
eq('Ad money wasted: 2× its share of sales and 5+ points', [card('waste').head, card('waste').num], ['Red', '71% of ad spend, 5.3% of sales']);
eq('Shrinking: −20% or more', [card('shrink').head, card('shrink').num], ['Ivory', '−33% vs the week before ($500 less)']);
eq('Growing: +20% or more', [card('grow').head, card('grow').num], ['Blue', '+27% vs the week before ($380 more)']);
eq('Dead stock: 100+ units, no sale in 30 days', [card('dead').head, card('dead').num], ['Mustard Yellow Embroidery Table Napkins Set of 4', '340 units, no sale in 30 days']);
eq('Add a size: Ivory has no 70 Round, the category\'s other colours sell it', [card('size').head, card('size').num], ['Ivory 70 Round', '70 Round is 22% of Tablecloth sales, in 3 colours']);
ok('each card has its plain sentence, its list and where a click goes', cards.every(c => c.text && c.items.length && c.focus && c.focus.tab));
eq('…a click goes to the view, filtered', [card('restock').focus, card('waste').focus, card('size').focus], [{ tab: 'stock', list: 'restock' }, { tab: 'colours', color: 'Red' }, { tab: 'sizes', cat: 'Tablecloth', color: 'Ivory' }]);
// below the line: no card
const quiet = raw();
quiet.stock.SP['TC-SAGE-6090'] = 400; quiet.stock.SP['TC-RED-6090'] = 40; quiet.stock.SP['NP-MUSTARD'] = 99;
quiet.cat.SP['TC-IVORY-70R'] = { asin: 'B0IVOR070R', color: 'ivory', size: '70 Round', subcat: 'Round Tablecloth' };
const Dq = V.vinsBuild(quiet);
const unk = raw(); delete unk.stock.SP['TC-SAGE-6090']; delete unk.stock.SP['TC-RED-6090'];
const Du = V.vinsBuild(unk);
ok('a product that sells but is not in the stock record: stock not known, never "out of stock" (no Restock, no Cap ads)',
  !Du.stock.has(Du.items.findIndex(it => it.asin === 'B0SAGE6090')) && !V.vinsCards(Du, S0()).some(c => c.kind === 'restock' || c.kind === 'cap'));
eq('no card when no rule is met (stock fine, under a year of stock, 99 units, the size in the catalogue)', V.vinsCards(Dq, S0()).map(c => c.kind).filter(k => ['restock', 'cap', 'dead', 'size'].includes(k)), []);
eq('no stock figures: no stock cards, the rest still come', V.vinsCards(V.vinsBuild(raw({ noStock: true })), S0()).map(c => c.kind), ['waste', 'shrink', 'grow', 'size']);

/* ---------------- one brand and both ---------------- */
console.log('one brand and both');
const Cb = V.vinsCtx(D, S0({ brand: 'ALL' })), Cc = V.vinsCtx(D, S0({ brand: 'CPC' }));
eq('Both = Ridhi + CPC (sales in the window)', [V.vinsRows(D, Cb, () => 'x')[0].s, V.vinsRows(D, Cc, () => 'x')[0].s], [T + 700, 700]);
ok('CPC alone: only its products', V.vinsRows(D, Cc, it => it.color).map(r => r.key).join() === 'Navy Blue');
ok('Both: ad figures only where BOTH brands have them', V.vinsKnown(D.grans.week, ['SP', 'CPC']).ad.reduce((a, x) => a + x, 0) === 12);
ok('Both: a card names the brand', V.vinsCards(D, S0({ brand: 'ALL' })).some(c => / \(Ridhi\)$/.test(c.head)));

/* ---------------- months, quarters, vs last year ---------------- */
console.log('month and quarter, vs last year');
const Dm = V.vinsBuild(raw({ months: true }));
let wm = V.vinsWindow(Dm, 'month', 'prev');
eq('Month vs previous: Nov against Oct (December is still running)', [wm.key, wm.prevKey, wm.why], ['2026-11', '2026-10', '']);
wm = V.vinsWindow(Dm, 'month', 'yoy');
eq('Month vs last year: Nov 2026 against Nov 2025', [wm.key, wm.prevKey, wm.why], ['2026-11', '2025-11', '']);
const Cm = V.vinsCtx(Dm, S0({ gran: 'month', cmp: 'yoy' }));
const all = V.vinsRows(Dm, Cm, () => 'x')[0], base = (500 + 300 + 100 + 1000 + 1200 + 100 + 400) * 4;
eq('…sales this year are 25% up on last year (made up that way), + the extra $800, + the SKU with no ASIN', [all.s, all.sP], [base * 1.25 + 800 + 2000, base]);
const wq = V.vinsWindow(Dm, 'quarter', 'yoy');
eq('Quarter vs last year: Q3 2026 against Q3 2025 (Q4 is still running)', [wq.key, wq.prevKey, wq.why], ['2026-Q3', '2025-Q3', '']);
const Cq = V.vinsCtx(Dm, S0({ gran: 'quarter', cmp: 'prev' }));
eq('…a quarter is its three months added up', V.vinsRows(Dm, Cq, () => 'x')[0].s, base * 1.25 * 3);
const Km = V.vinsKnown(Dm.grans.month, ['SP']);
eq('monthly ad figures: only the months Amazon still had in full', Dm.grans.month.keys.filter((m, p) => Km.ad[p]), ['2026-10', '2026-11']);
eq('…Nov\'s ad spend from the monthly report', V.vinsRows(Dm, V.vinsCtx(Dm, S0({ gran: 'month' })), () => 'x')[0].sp, 200);
const noA = Dm.items.find(it => it.noAsin);
const chk = V.vinsChecks(Dm, V.vinsCtx(Dm, S0({ gran: 'month' })));
ok('a SKU with no ASIN still counts (as "SKU:…"), and the data check says how much', noA && noA.asin === 'SKU:NO-ASIN-SKU' && !chk[0].ok && /^9\.6% of sales are SKUs/.test(chk[0].d), chk[0].d);
eq('the other data checks: colours, sizes, categories, ad orders, ad figures, stock', chk.slice(1).map(c => c.ok), [false, false, false, true, true, true]);

/* ---------------- the cross-check with Sales Dashboard ---------------- */
console.log('the headline: Sales Dashboard\'s total, the split under it');
const sd = (k, extra) => { const o = { SP: {}, CPC: {} }; for (let d = 0; d < 7; d++) { o.SP[add(LAST, d)] = [T / 7 * k + (d === 0 ? extra || 0 : 0), 100, 90]; o.SP[add(PREV, d)] = [3900 / 7, 90, 80]; o.CPC[add(LAST, d)] = [100, 5, 5]; } return o; };
let h = V.vinsHeadline(C, sd(1));
eq('equal: the headline is Sales Dashboard\'s, nothing unsplit (✓)', [Math.round(h.sales), Math.round(h.split), Math.round(h.gap), h.ok, h.units], [T, T, 0, true, 700]);
h = V.vinsHeadline(C, sd(1, 120));
eq('a gap: $120 not split by product (3%), shown', [Math.round(h.gap), +h.gapPct.toFixed(3), h.ok], [120, +(120 / (T + 120)).toFixed(3), false]);
h = V.vinsHeadline(V.vinsCtx(D, S0({ brand: 'ALL' })), sd(1));
eq('Both: Sales Dashboard\'s Ridhi + CPC', Math.round(h.sales), T + 700);
const short = sd(1); delete short.SP[add(LAST, 6)];
h = V.vinsHeadline(C, short);
eq('a day missing in Sales Dashboard: no headline (never a part-week total), and it says how many', [h.sales, h.missing], [null, 1]);
h = V.vinsHeadline(C, null);
eq('Sales Dashboard not loaded yet: the split only', [h.sales, Math.round(h.split), h.sd], [null, T, false]);

/* ---------------- empty data ---------------- */
console.log('empty data');
const E = V.vinsBuild({ brands: ['SP'], today: TODAY, cat: {}, weekly: {}, adsW: {}, sessW: {}, daily: {}, months: null, stock: null });
const Ec = V.vinsCtx(E, S0());
ok('nothing at all: no crash, the window says why, no cards, no checks', /No weekly figures/.test(Ec.w.why) && V.vinsCards(E, S0()).length === 0 && V.vinsChecks(E, Ec).length === 0, Ec.w.why);
const E2 = V.vinsBuild(Object.assign(raw(), { brands: ['SP'], weekly: { SP: { B0SAGE6090: { [WEEKS[25]]: [1, 50] } } }, adsW: {}, sessW: {} }));
ok('only the running week: "No complete week yet"', /No complete week/.test(V.vinsWindow(E2, 'week', 'prev').why));

/* ---------------- the insights box and the AI's facts ---------------- */
console.log('the ✨ insights: our own points, the facts for the AI');
const head = V.vinsHeadline(C, sd(1));
const pts = V.vinsPoints(C, head, cards);
eq('our points: the headline first, then the top cards (at most 6 in all)', [pts.length, pts[0]], [6, 'Sales $3,780 in Dec 6–12, 2026, −3.1% vs the week before.']);
const facts = V.vinsFacts(C, head, cards, { adSpend: 210, tacos: 210 / T, acos: 210 / 760, lines: ['Blue is the biggest colour: 37% of sales'] });
eq('the facts: brand, period, window, compare, totals', [facts.brand, facts.period, facts.window, facts.compare, facts.totals.sales, facts.totals.adSpend], ['Ridhi', 'week', 'Dec 6–12, 2026 vs Nov 29–Dec 5, 2026', 'previous period', '$3,780', '$210']);
ok('…every finding is a card\'s sentence or a mix line (at most 14)', facts.findings.length === cards.length + 1 && facts.findings.length <= 14);
ok('the number check: our own points pass', V.vinsNumsOk(pts.slice(1).join(' '), facts));
ok('…a number not in the facts is refused', !V.vinsNumsOk('Restock Sage Green now: 13 days left.', facts));
const cost = V.vinsCostTxt(V.vinsAiCost(facts, { fast: [1, 5, 0.1] }));
ok('the price before the click: about $0.00x at the fast model\'s price ($1 / $5 a million tokens); "under a cent" when unknown', /^about \$0\.00\d$/.test(cost) && V.vinsCostTxt(V.vinsAiCost(facts, null)) === 'under a cent', cost);

/* ---------------- speed: a redraw with every view's numbers, on 2,500 products ---------------- */
console.log('speed');
const big = { brands: ['SP', 'CPC'], today: TODAY, cat: { SP: {}, CPC: {} }, weekly: { SP: {}, CPC: {} }, adsW: { SP: {}, CPC: {} }, sessW: { SP: {}, CPC: {} }, daily: { SP: {}, CPC: {} }, months: { SP: {}, CPC: {} },
  adM: {}, adMState: {}, stock: { SP: {}, CPC: {} } };
const COLS = ['red', 'blue', 'sage green', 'ivory', 'mustard yellow', 'navy blue', 'coral pink', 'olive green', 'taupe', 'indigo'];
const SIZES = ['60x90', '60x120', '70 Round', '18x18', '20x20'], SUBS = ['Square Tablecloth', 'Ruffle Throw Pillow Cover', 'Embroidery Table Napkins', 'Kitchen Towel'];
for (let n = 0; n < 2500; n++) {
  const b = n % 2 ? 'CPC' : 'SP', sku = 'SKU' + n, asin = 'B0' + String(n).padStart(8, '0');
  big.cat[b][sku] = { asin, color: COLS[n % 10], size: SIZES[n % 5], subcat: SUBS[n % 4] };
  big.weekly[b][asin] = Object.fromEntries(WEEKS.map((wk, i) => [wk, [1 + (n + i) % 5, 20 + (n * 7 + i) % 90]]));
  if (n % 3 === 0) big.adsW[b][asin] = Object.fromEntries(WEEKS.slice(12, 25).map(wk => [wk, [100, 5, 4, 1, 12]]));
  big.sessW[b][asin] = Object.fromEntries(WEEKS.map(wk => [wk, [10, 12, 9]]));
  big.daily[b][asin] = Object.fromEntries(Array.from({ length: 45 }, (_, d) => [add(TODAY, -1 - d), [n % 3, 40]]));
  big.months[b][sku] = Object.fromEntries(Array.from({ length: 24 }, (_, m) => ['20' + (25 + Math.floor(m / 12)) + '-' + String(m % 12 + 1).padStart(2, '0'), [5, 100 + n % 50]]));
  big.stock[b][sku] = n % 7 * 40;
}
let t0 = Date.now();
const DB = V.vinsBuild(big);
const tBuild = Date.now() - t0;
t0 = Date.now();
for (const S of [S0({ brand: 'ALL' }), S0({ brand: 'ALL', gran: 'month', cmp: 'yoy' }), S0({ brand: 'SP', gran: 'quarter', color: 'Red' })]) {
  const c = V.vinsCtx(DB, S);
  V.vinsCards(DB, S);
  [it => it.color, it => it.size, it => it.cat, it => it.sub, it => it.fam, it => it.i].forEach(k => V.vinsRows(DB, c, k, { withStock: true }));
  V.vinsGroup(DB, c.G, c.mask, it => it.color);
  V.vinsChecks(DB, c);
}
const tRedraw = (Date.now() - t0) / 3;
console.log(`  (2,500 products: built in ${tBuild} ms, one redraw's numbers in ${Math.round(tRedraw)} ms)`);
ok('the first build of 2,500 products takes under 2 s', tBuild < 2000, tBuild + ' ms');
ok('a redraw\'s numbers (every view, the cards) take well under a second', tRedraw < 500, Math.round(tRedraw) + ' ms');

console.log('== how old the figures are: an orange dot only when a source is out of date (the page kit\'s rule) ==');
{
  const NOW = Date.parse('2026-12-16T14:28:00');
  const hAgo = h => NOW - h * 3600e3;
  const st = V.vinsStale([{ name: 'Weekly sales', at: hAgo(5) }, { name: 'Stock', at: hAgo(30), oldH: 36, fix: 'refresh Inventory Age' }, { name: 'Sales Dashboard', at: '', txt: 'not loaded' }], NOW);
  eq('fresh sources: nothing out of date, no line', [st.map(x => x.old), V.vinsStaleLine(st)], [[false, false, false], '']);
  ok('…the limit is the page kit\'s 24 h', V.VINS_OLD_H === 24 && !V.vinsStale([{ name: 'A', at: hAgo(24) }], NOW)[0].old && V.vinsStale([{ name: 'A', at: hAgo(24.1) }], NOW)[0].old);
  const old = V.vinsStale([{ name: 'Weekly sales', at: hAgo(5) }, { name: 'Stock', at: Date.parse('2026-12-02T09:00:00'), oldH: 36, fix: 'refresh Inventory Age' }, { name: 'Sales Dashboard', at: hAgo(50), fix: 'refresh Sales Dashboard' }], NOW);
  eq('stock from 2 Dec (over its 36 h) and Sales Dashboard 50 h old: both out of date', old.map(x => x.old), [false, true, true]);
  eq('…one short line: the oldest first, with its fix, and how many more', V.vinsStaleLine(old), 'Stock is from 2 Dec, refresh Inventory Age · 1 more');
  const bad = V.vinsStale([{ name: 'Stock', at: hAgo(100), oldH: 36, fix: 'refresh Inventory Age' }, { name: 'Weekly ads', bad: true, fix: 'check the nightly run' }], NOW);
  eq('a source that could not be read comes first', V.vinsStaleLine(bad), 'Weekly ads could not be read, check the nightly run · 1 more');
  const grey = V.vinsStale([{ name: 'Stock', none: true, txt: 'not read' }, { name: 'Monthly orders', at: 0 }], NOW);
  eq('not read, or no time: grey, never out of date', [grey.map(x => [x.old, x.none]), V.vinsStaleLine(grey)], [[[false, true], [false, true]], '']);
}

console.log('== reads only: the screen\'s files never write or save ==');
const SCREEN = ['variation-calc.js', 'variation-range.js', 'variation-data.js', 'variation-sections.js', 'variation-insights.js', 'variation-motion.js'].map(f => [f, fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'sales', f), 'utf8')]);
const WRITES = /\b(setDoc|addDoc|updateDoc|deleteDoc|runTransaction|writeBatch|baSave|localStorage\.setItem|sessionStorage\.setItem)\s*\(|\bindexedDB\.open\s*\(/;
SCREEN.forEach(([f, s]) => ok(f + ': no Firestore write, no saved copy (no setDoc/addDoc/updateDoc/deleteDoc, no local storage)', !WRITES.test(s), (s.match(WRITES) || [])[0]));
const posts = SCREEN.map(([f, s]) => [f, (s.match(/method:\s*'POST'/g) || []).length]);
ok('one POST in all six files: the ✨ Ask AI call (variation-data.js)', posts.every(([f, n]) => n === (f === 'variation-data.js' ? 1 : 0)), JSON.stringify(posts));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
