/* OUR OWN TEST (never touched by the sync): A TARGET TACoS FOR EACH BRAND, AND THE TARGETS BOX (26 Dec 2026, step 1 of the final Advertising plan), over
 * the real files in the stand-in pages of ads-audit-test.js and ads-today-test.js. Every figure and target is made up here and added up here again.
 *   1. the rule (ads/ads-numbers.js ttgOf, ttgBand, ttgPer, ttgHigh): 20% until one is typed in; two brands together weighted by their sales
 *   2. nothing typed in: the Overview, PPC & Organic and Product Performance say and colour what they did before
 *   3. typed in: the same places go by each brand's own, and say so
 *   4. the Targets box (ads/targets-box.js): both brands side by side, what is used while a box is empty, what cannot be saved, only what was changed
 *      is written, a colleague's save is kept, a save that fails, one-brand accounts
 *   5. Lists & settings and Settings → Brands & ad targets read and save the same two figures, and leave the target TACoS as it is
 *   node tests/ads-target-tacos-test.js */
'use strict';
const { ads, day, strip } = require('./ads-audit-test.js');
const { app, settle, J } = require('./ads-today-test.js');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 700) : '')); } };
const same = (name, a, b) => ok(name, JSON.stringify(a) === JSON.stringify(b), JSON.stringify(a) + ' instead of ' + JSON.stringify(b));
const clone = x => JSON.parse(JSON.stringify(x));
const SP = 'adsSettings/SP', CPC = 'adsSettings/CPC';
const set = (C, sp, cpc) => C.run(`STS.where = 'fs'; STS.at = Date.now(); STS.stamp = (STS.stamp || 0) + 1; STS.SP = Object.assign({}, STA_SET_DEF.SP, ${JSON.stringify(sp)}); STS.CPC = Object.assign({}, STA_SET_DEF.CPC, ${JSON.stringify(cpc)});`);

/* ---------- the Overview over made-up days: $30,000 and $10,000 a day, ad spend as asked ---------- */
const YEST = '2026-12-21';
const FILES = ['sales/sales-charts.js', 'ads/cards-calc.js', 'ads/daypart.js', 'ads/daypart-cal.js', 'ads/ads-cal.js', 'ads/today-calc.js', 'ads/today.js', 'ads/night-list.js', 'ads/ads-cards.js'];
const more = { TAB_OK: () => true, TABS: [], TAB_TITLE: {}, TAB_INHERIT: {}, adsSettled: () => new Promise(() => {}), adsLeft: () => false };
function overview(pctSp, pctCpc, brand) {
  const C = ads({ now: '2026-12-22T20:00:00Z', files: FILES, globals: more, vals: { tSpan: '1', tBrand: brand || 'ALL' } }), d = { SP: {}, CPC: {} };
  for (let x = '2026-10-01'; x <= '2026-12-22'; x = day(x, 1)) [['SP', 30000, pctSp], ['CPC', 10000, pctCpc]].forEach(([b, s, p]) => { const sp = x <= YEST ? s * p / 100 : 0; d[b][x] = [s, 300, 280, sp * 90, sp * 2, sp, sp / 40, sp * 4]; });
  C.run(`TREND = { d: ${JSON.stringify(d)}, at: '2026-12-22 06:10', adAt: '', adFrom: '2026-10-01', adTo: '${YEST}', pending: [], adDone: {} }; T_MATCH = { biz: null, ads: { at: '', d: { SP: {}, CPC: {} } } }; $('paneTrends').classList.remove('hide');
    ['tChartMoney', 'tChartPct', 'tBarsPlot'].forEach(id => { $(id).firstChild = $(id); });`);       // (a chart reads the drawing it has just made)
  return C;
}
const T20 = { fallbackTgt: 24, fallbackBe: 40 };
const seen = C => {
  C.run(`tRangePick('30')`);
  const box = C.els.tBoxes.innerHTML.split('<div class="adx-box').find(x => /data-k="tacos"/.test(x)), old = /<div class="v" style="([^"]*)">([^<]*)<\/div><div class="l">TACOS/.exec(C.els.tKpis.innerHTML);
  return { red: /<div class="adx-v"><b class="ui-neg"/.test(box), v: (/data-v="([\d.]+)"/.exec(box) || [])[1], tip: (/class="adx-i" title="([^"]*)"/.exec(box) || [])[1], old: /--bad-ink/.test(old[1]), key: (/TACoS goal under [\d.]+%/.exec(C.els.tCharts.innerHTML) || [])[0],
    band: (/<text class="ck-band-t ck-band-tacos"[^>]*>([^<]*)</.exec(C.els.tChartPct.innerHTML) || [])[1], line: strip(C.els.tTgt.innerHTML) };
};
const TIP = 'Ad spend ÷ ALL the sales of the same days. ';

/* ---------- the window: its boxes hold what was drawn in them, as a browser's do ---------- */
function boxes(C) {
  const el = C.$('tgBox');
  let html = '';
  Object.defineProperty(el, 'innerHTML', { get: () => html, set: h => {
    html = h;
    [...h.matchAll(/<input id="(\w+)"[^>]*? value="([^"]*)"/g)].forEach(m => { C.$(m[1]).value = m[2]; });
    [...h.matchAll(/<select id="(\w+)"[^>]*>([\s\S]*?)<\/select>/g)].forEach(m => { const on = /<option value="([^"]*)" selected/.exec(m[2]); C.$(m[1]).value = on ? on[1] : ''; });
  } });
  el.classList.add('hide');
  C.run(`$('stSet').classList.add('hide')`);
  return C;
}
const MORE = ['core/save-errors.js', 'ads/targets-box.js', 'core/ads-targets.js'];
async function person(store, o) {
  const C = boxes(app(Object.assign({ store, files: MORE }, o || {})));
  C.DRAWN = 0;
  C.run('renderSt = () => { DRAWN++; }; atgRedraw = () => {}; staRedrawAds = () => {};');
  await C.run('atgLoad()');
  return C;
}
const open = async (C, b) => { C.run(`tgbOpen('${b || 'SP'}')`); await settle(4); };
const save = async C => { await C.run('tgbSave()'); await settle(4); };
const shut = C => C.$('tgBox').classList.contains('hide'), under = (C, id) => strip(C.$(id + 'N').innerHTML), foot = C => strip(C.$('tgbNote').innerHTML);
const ONE = { fallbackTgt: 24, fallbackBe: 40, brandTerms: ['ridhi'], productWords: ['runner'], blocked: ['cheap'], competitors: ['solino'], ig: { win: 14, low: 7, watch: 14 }, later: 'a field of a newer page' };
const TWO = { fallbackTgt: 18, fallbackBe: null, brandTerms: ['cotton print club'], productWords: [], blocked: ['free'], competitors: [], fallbackTacos: 11 };

(async () => {
  console.log('== 1. the rule ==');
  {
    const C = app();
    set(C, T20, {});
    same('none typed in: 20% for either brand and for both, and it says it was not typed', J(C, `[ttgOf('SP'), ttgOf('CPC'), ttgBand(['SP', 'CPC'], () => 5), ttgEach(['SP', 'CPC'])]`), [{ top: 20, set: false }, { top: 20, set: false }, { top: 20, set: false }, '']);
    set(C, { fallbackTacos: 12 }, { fallbackTacos: 16 });
    same('typed in: each brand\'s own; both together weighted by their sales (12 on $30,000 and 16 on $10,000: 13)', J(C, `[ttgOf('SP'), ttgOf('CPC'), ttgBand(['SP', 'CPC'], b => ({ SP: 30000, CPC: 10000 })[b])]`), [{ top: 12, set: true }, { top: 16, set: true }, { top: 13, set: true, mixed: true }]);
    ok('…which is the TACoS both have together with each exactly on its own', Math.abs((30000 * 0.12 + 10000 * 0.16) / 40000 * 100 - 13) < 1e-9);
    same('…no sales yet: halfway; one brand in view: its own', J(C, `[ttgBand(['SP', 'CPC'], () => 0).top, ttgBand(['CPC'], () => 1).top]`), [14, 16]);
    set(C, { fallbackTacos: 12 }, {});
    same('one typed in: the other keeps 20%, and is named as not saved', J(C, `[ttgBand(['SP', 'CPC'], () => 1), ttgEach(['SP', 'CPC'])]`), [{ top: 16, set: true, mixed: true }, 'Ridhi 12%, Cotton Print Club 20%, none saved']);
    same('a typed one is held to a tenth of a percent, as shown; the old 20 to the last digit, as before; no TACoS, no verdict', J(C, `[ttgHigh(12.04, ttgOf('SP')), ttgHigh(12.06, ttgOf('SP')), ttgHigh(20.01, ttgOf('CPC')), ttgHigh(20, ttgOf('CPC')), ttgHigh(null, ttgOf('SP')), ttgHigh(Infinity, ttgOf('SP'))]`), [false, true, true, false, false, false]);
    same('nothing, 0 or a word in the store: none typed in', J(C, `[null, 0, -3, '', 'x'].map(v => { STS.SP = { fallbackTacos: v }; return ttgOf('SP').set; })`), [false, false, false, false, false]);
    C.run(`STS.SP = { fallbackTacos: 12 }; STS.where = 'local'`);
    same('the shared lists could not be read: an old copy in this browser is not gone by', J(C, `ttgOf('SP')`), { top: 20, set: false });
  }

  console.log('\n== 2 and 3. the Overview ==');
  {
    // Ridhi 14% of $30,000 and Cotton Print Club 18% of $10,000 a day: 15% together
    const C = overview(14, 18), at = (a, b) => { set(C, a, b); return seen(C); };
    const none = at(T20, T20);
    same('none typed in: the words and the 20% of before, nothing red at 15%', [none.v, none.red, none.old, none.tip, none.key, none.band, none.line], ['15', false, false, TIP + '20% or under is the goal.', 'TACoS goal under 20%', 'TACoS goal under 20%', 'Target ACoS: Ridhi 24%, Cotton Print Club 24% Change']);
    const X = overview(20, 20), Y = overview(20.04, 20.04);
    set(X, T20, T20); set(Y, T20, T20);
    same('…red from the first bit over 20%, exactly as before', [seen(X).red, seen(X).old, seen(Y).red, seen(Y).old], [false, false, true, true]);
    const both = at(Object.assign({ fallbackTacos: 12 }, T20), Object.assign({ fallbackTacos: 16 }, T20));
    same('12% and 16% typed in: 13% for the two, and 15% is red', [both.red, both.old, both.key, both.band], [true, true, 'TACoS goal under 13%', 'TACoS goal under 13%']);
    ok('…the tip says whose it is and how the two were joined', both.tip === TIP + '13% or under is the goal: the target TACoS of both brands, weighted by their sales (Ridhi 12%, Cotton Print Club 16%).', both.tip);
    ok('…and the line under the boxes says both targets', both.line === 'Target ACoS: Ridhi 24%, Cotton Print Club 24%. Target TACoS: Ridhi 12%, Cotton Print Club 16% Change', both.line);
    const hi = at(Object.assign({ fallbackTacos: 15 }, T20), Object.assign({ fallbackTacos: 15 }, T20));
    same('15% and 15%: exactly on it is good', [hi.red, hi.old, hi.key], [false, false, 'TACoS goal under 15%']);
    for (const [b, red, tip] of [['SP', true, '12% or under is the goal: the target TACoS (Ridhi 12%).'], ['CPC', false, '20% or under is the goal.']]) {
      const O = overview(14, 18, b);
      set(O, Object.assign({ fallbackTacos: 12 }, T20), T20);
      const s = seen(O);
      same(`only Ridhi has one, ${b === 'SP' ? 'Ridhi' : 'Cotton Print Club'} on view: ${red ? 'its own' : 'the 20% of before, and not a word more'}`, [s.red, s.tip, / TACoS:/.test(s.line)], [red, TIP + tip, b === 'SP']);
    }
    const D = overview(14, 18);
    set(D, Object.assign({ fallbackTacos: 12 }, T20), Object.assign({ fallbackTacos: 16 }, T20));
    const per = (g, from, to) => J(D, `(() => { const was = T_GRAN; T_GRAN = '${g}'; try { const s = tSeries(${from ? `{ from: '${from}', to: '${to}' }` : '{ n: 1e9 }'}); return ttgPer(['SP', 'CPC'], s.keys.filter(k => s.adKnown[k]), ${from ? `{ from: '${from}', to: '${to}' }` : '{}'}).top; } finally { T_GRAN = was; } })()`);
    D.run(`Object.keys(TREND.d.CPC).filter(d => d >= '2026-12-01').forEach(d => { TREND.d.CPC[d][T_I.sales] = 30000; }); TREND.adFrom = '2026-10-05';`);       // December: the two sell the same; ad figures from 5 October
    const mix = (from, to) => { let a = 0, b = 0; for (let x = from; x <= to; x = day(x, 1)) { a += 30000; b += x >= '2026-12-01' ? 30000 : 10000; } return Math.round((a * 12 + b * 16) / (a + b) * 10) / 10; };
    same('over days, weeks and months: weighted by the very periods the TACoS adds up (whole weeks from 11 October; whole months from November; none half read)', [per('day'), per('week'), per('month')], [mix('2026-10-05', YEST), mix('2026-10-11', YEST), mix('2026-11-01', YEST)]);
    D.run(`TREND.adFrom = '2026-10-01'`);
    same('…over quarters too, whose names are no dates', [per('quarter'), mix('2026-10-01', YEST) === 14], [mix('2026-10-01', YEST), false]);
    same('…own dates cut the first and the last period', [per('month', '2026-11-20', '2026-12-05'), per('day', '2026-12-02', '2026-12-08')], [mix('2026-11-20', '2026-12-05'), 14]);
    same('today\'s sales have no part in it, whatever the period', (D.run(`TREND.d.CPC['2026-12-22'] = [9e9, 0, 0, 0, 0, 0, 0, 0]`), ['day', 'week', 'month', 'quarter'].map(g => per(g))), ['2026-10-01', '2026-10-01', '2026-10-01', '2026-10-01'].map(x => mix(x, YEST)));
    // the page itself: own dates by month, and weeks of which the first is half read
    const page = () => [(/([\d.]+)% or under is the goal/.exec(D.els.tBoxes.innerHTML) || [])[1], (/TACoS goal under ([\d.]+)%/.exec(D.els.tCharts.innerHTML) || [])[1]].map(Number);
    D.run(`TREND.d.CPC['2026-12-22'] = [30000, 0, 0, 0, 0, 0, 0, 0]; tRangePick('30'); $('tSpan').value = 'custom'; $('tFrom').value = '2026-11-20'; $('tTo').value = '2026-12-05'; tSetGran('month'); renderTrends()`);
    same('own dates by month on the page: the box and the chart by the days between them', [page(), J(D, 'tRange()').from], [[mix('2026-11-20', '2026-12-05'), mix('2026-11-20', '2026-12-05')], '2026-11-20']);
    D.run(`TREND.adFrom = '2026-10-05'; tSetGran('week'); $('tSpan').value = '26'; renderTrends()`);
    same('weeks, the first of them half read: not weighed, as its sales are in no TACoS', page()[0], mix('2026-10-11', YEST));
    D.run(`TREND.adFrom = '2026-10-01'`);
    // …and by quarters: the box, the older box and the chart
    D.run(`TREND.d.CPC['2026-12-22'] = [30000, 0, 0, 0, 0, 0, 0, 0]; tSetGran('quarter'); $('tSpan').value = '6'; renderTrends()`);
    const q = mix('2026-10-01', YEST);
    ok('Quarter on the page: the same target in the box\'s tip and in the chart, weighted by the sales as the tip says', D.els.tBoxes.innerHTML.includes(`${q}% or under is the goal: the target TACoS of both brands, weighted by their sales`) && D.els.tCharts.innerHTML.includes(`TACoS goal under ${q}%`), [q, D.els.tBoxes.innerHTML.match(/[\d.]+% or under is the goal[^"]*/), D.els.tCharts.innerHTML.match(/TACoS goal under [\d.]+%/)]);
  }

  console.log('\n== 2 and 3. PPC & Organic and Product Performance ==');
  {
    const C = ads({ now: '2026-12-22T20:00:00Z', vals: { wBrand: 'ALL', wWeeks: '4', wView: 'asin', wMetric: 'sales', wFilter: '' } }), wk = {}, W = ['2026-11-29', '2026-12-06', '2026-12-13'];
    [['B0MADE0001', 'SP', 3000, 420], ['B0MADE0002', 'CPC', 1000, 180]].forEach(([a, b, rev, spend]) => { wk[a] = { brand: b, weeks: Object.fromEntries(W.map(w => [w, { u: 10, rev, spend, adSales: spend * 3, sessions: 90 }])) }; });
    C.run(`WEEKLY.rows = ${JSON.stringify(wk)}; WEEKLY.weeks = ${JSON.stringify(W)}; WEEKLY.at = 'x'; $('paneWeekly').classList.remove('hide')`);
    const card = () => { C.run('renderWeekly()'); const m = /title="(Ad spend ÷ TOTAL[^"]*)">TACoS <b style="color:([^"]*)">([^<]*)</.exec(C.els.wKpis.innerHTML); return [m[3], m[2] !== 'inherit', m[1].replace(/^.*in advertising\./, '')]; };
    const cls = v => J(C, `[wTacBand(${v}, { brand: 'SP' }), wTacBand(${v}, { brand: 'CPC' })]`);
    set(C, T20, T20);
    same('PPC & Organic, none typed in: 15% is not red, nothing more in the tip; green to 10, orange to 20, red above', [card(), cls(10), cls(20), cls(20.01)], [['15%', false, ''], ['gd-good', 'gd-good'], ['gd-warn', 'gd-warn'], ['gd-bad', 'gd-bad']]);
    set(C, Object.assign({ fallbackTacos: 12 }, T20), Object.assign({ fallbackTacos: 16 }, T20));
    same('…12% and 16% typed in: 15% is over the 13% of the two; a product is green up to its own brand\'s, red above it', [card(), cls(12), cls(14), cls(16.2)], [['15.0%', true, ' The target: 13% or under.'], ['gd-good', 'gd-good'], ['gd-bad', 'gd-good'], ['gd-bad', 'gd-bad']]);
    ok('…in the grid too: Ridhi\'s 14% red, Cotton Print Club\'s 18% red, under their sales', (C.els.wTable.innerHTML.match(/gd gd-bad">TACoS (14|18)\.0%/g) || []).length === 6, C.els.wTable.innerHTML.slice(0, 600));

    // what is written is what is judged, at the edge too: 12.04% of $3,000 reads 12.0% and is on a target of 12, 12.3% reads 12.3% and is over it
    const cell = (spend, metric) => { C.run(`WEEKLY.rows.B0MADE0001.weeks['2026-12-13'].spend = ${spend}; $('wMetric').value = '${metric}'; $('wBrand').value = 'SP'`); const c = card(), h = C.els.wTable.innerHTML; const m = [...h.matchAll(/gd (gd-\w+)">(?:TACoS )?([\d.]+)%/g)].pop(); return [c[0], c[1], m[2], m[1]]; };
    same('…written with a tenth, so a figure and its colour never contradict each other: 12.04% is on 12%, 12.3% is over it', [cell(361.2, 'sales'), cell(369, 'sales'), cell(369, 'tacos')], [['12.0%', false, '12.0', 'gd-good'], ['12.3%', true, '12.3', 'gd-bad'], ['12.3%', true, '12.3', 'gd-bad']]);
    set(C, T20, T20);
    same('…none typed in: whole percents, as before', [cell(369, 'sales'), cell(369, 'tacos'), cell(609, 'tacos')], [['12%', false, '12', 'gd-warn'], ['12%', false, '12', 'gd-warn'], ['20%', false, '20', 'gd-bad']]);
    C.run(`$('wBrand').value = 'ALL'; $('wMetric').value = 'sales'`);
    set(C, Object.assign({ fallbackTacos: 12 }, T20), Object.assign({ fallbackTacos: 16 }, T20));

    const px = v => J(C, `[pxTacC(${v}, 'SP'), pxTacC(${v}, 'CPC')]`);
    same('Product Performance: by the product\'s own brand, green up to the target and red above it', [px(12), px(14), px(17), px('null')], [['px-pos', 'px-pos'], ['px-neg', 'px-pos'], ['px-neg', 'px-neg'], ['px-dim', 'px-dim']]);
    ok('…and the page says so', C.run('pxTacSay()') === 'TACoS green up to the brand’s target TACoS (Ridhi 12%, Cotton Print Club 16%), red above it', C.run('pxTacSay()'));
    set(C, Object.assign({ fallbackTacos: 12 }, T20), T20);
    same('…one brand without: 15 and 30 for that one, as before, and said', [px(14), px(16), px(30), C.run('pxTacSay()')], [['px-neg', 'px-pos'], ['px-neg', ''], ['px-neg', 'px-neg'], 'TACoS green up to the brand’s target TACoS (Ridhi 12%), red above it; Cotton Print Club, with none typed in: green at 15% or less, red at 30% or more']);
    const chip = () => J(C, `[PX_FILTERS.tac[0], [[14, 'SP'], [14, 'CPC'], [29.9, 'CPC'], [30, 'CPC'], [null, 'SP']].map(([tacos, brand]) => PX_FILTERS.tac[1]({ tacos, brand }))]`);
    same('…the quick filter: over the target of the product\'s own brand, the red ones; 30% for the brand without', chip(), ['SP TACoS over target', [true, false, false, true, false]]);
    set(C, T20, T20);
    same('…none typed in: the filter of before', chip(), ['SP TACoS 30%+', [false, false, false, true, false]]);
    same('…none typed in: the words and the colours of before', [px(15), px(15.1), px(30), C.run('pxTacSay()')], [['px-pos', 'px-pos'], ['', ''], ['px-neg', 'px-neg'], 'TACoS green at 15% or less, red at 30% or more']);
  }

  console.log('\n== 4. the Targets box ==');
  {
    const docs = { [SP]: clone(ONE), [CPC]: clone(TWO) }, A = await person(docs);
    await open(A);
    const at = id => A.$(id).value, h = A.$('tgBox').innerHTML;
    same('both brands side by side, each with what is saved for it', [strip((/<div class="tgb-grid">([\s\S]*?)<div class="tgb-l">/.exec(h) || [])[1]), ['Tgt', 'Be', 'Tac'].map(k => [at('tgb' + k + 'SP'), at('tgb' + k + 'CPC')])], ['Ridhi Cotton Print Club', [['24', '18'], ['40', ''], ['', '11']]]);
    same('an empty box says "Not set", in orange, and what is used; a filled one says nothing', [under(A, 'tgbBeCPC'), under(A, 'tgbTacSP'), under(A, 'tgbBeSP'), under(A, 'tgbTacCPC'), /<span class="atg-nobe">Not set\.<\/span>/.test(A.$('tgbTacSPN').innerHTML)], ['Not set. 38% used: target + 20', 'Not set. 20% used', '', '', true]);
    ok('every box has its name and its note for a screen reader', ['Target ACoS', 'Break-even ACoS', 'Target TACoS'].every(n => ['Ridhi', 'Cotton Print Club'].every(b => h.includes(`aria-label="${n} for ${b}, in percent"`))) && (h.match(/aria-describedby="tgb\w+N"/g) || []).length === 6);
    A.$('tgbTgtCPC').value = '16';
    A.run('tgbSay()');
    ok('…the break-even\'s follows the target picked', under(A, 'tgbBeCPC') === 'Not set. 36% used: target + 20', under(A, 'tgbBeCPC'));
    A.$('tgbTgtCPC').value = '18';
    A.run('tgbSay()');

    // a target TACoS for one brand
    A.$('tgbTacSP').value = '12.5';
    await save(A);
    same('12.5 typed for Ridhi and saved: the window is shut, the pages are drawn again, and only Ridhi is written', [shut(A), docs[SP].fallbackTacos, A.DRAWN > 0, A.writes], [true, 12.5, true, [SP]]);
    same('…nothing else in it moved, not even a field this page does not know', Object.keys(ONE).map(k => docs[SP][k]), Object.values(ONE));
    ok('…and who saved it, and when', docs[SP].by === 'asha.verma@example.com' && docs[SP].up > 0);
    ok('…the pages go by it', A.run(`ttgOf('SP').top`) === 12.5);
    await open(A);
    A.writes.length = 0;
    await save(A);
    same('Save with nothing changed: shut, and nothing written', [shut(A), A.writes], [true, []]);
    await open(A);
    A.$('tgbTacSP').value = '';
    A.$('tgbBeCPC').value = '35';
    await save(A);
    same('emptied again for one, a break-even for the other: both saved, the empty box as empty', [docs[SP].fallbackTacos, docs[CPC].fallbackBe, docs[CPC].fallbackTacos, A.writes], [null, 35, 11, [SP, CPC]]);
  }
  {
    const docs = { [SP]: clone(ONE), [CPC]: clone(TWO) }, A = await person(docs);
    for (const [id, v, why, what] of [['tgbBeSP', '24', 'Break-even must be above the target.', 'a break-even that is not above the target'], ['tgbTacCPC', '0', 'Type a number from 1 to 100, or leave it empty.', '0'], ['tgbTacCPC', '135', 'Type a number from 1 to 100, or leave it empty.', 'a missing point'], ['tgbBeCPC', '-5', 'Type a number from 1 to 150, or leave it empty.', 'a minus']]) {
      await open(A);
      A.$(id).value = v;
      await save(A);
      ok(`${what}: not saved, the window stays open and says why under that box`, !shut(A) && under(A, id) === why && !A.writes.length, [under(A, id), A.writes]);
      A.run('tgbShut()');
    }
    await open(A);
    A.$('tgbTacSP').validity = { badInput: true };       // what a browser says of "12,5" or a word in a number box: its value reads as empty
    await save(A);
    ok('something that is no number: said, never saved as an empty box', !shut(A) && under(A, 'tgbTacSP') === 'Type a number from 1 to 100, or leave it empty.' && !A.writes.length, under(A, 'tgbTacSP'));
    A.$('tgbTacSP').validity = undefined;
    A.run('tgbShut()');

    // two people
    const B = await person(docs);
    await open(A);
    await open(B);
    A.$('tgbTacSP').value = '13';
    B.$('tgbBeSP').value = '45';
    docs[SP].blocked = ['cheap', 'plastic'];          // …and a third in Lists & settings
    await save(A);
    await save(B);
    same('two people save the same brand at nearly the same time: each one\'s figure is kept, and the word a third added', [docs[SP].fallbackTacos, docs[SP].fallbackBe, docs[SP].blocked, docs[SP].fallbackTgt], [13, 45, ['cheap', 'plastic'], 24]);
    docs[CPC].fallbackTacos = 9;
    A.run('tgbShut()');
    await open(A);
    ok('what a colleague saved since is there when it opens', A.$('tgbTacCPC').value === '9', A.$('tgbTacCPC').value);
    A.$('tgbTacSP').value = '14';
    A.run('tgbLists()');
    ok('Lists & settings pressed with something typed: the window stays and says to save or cancel first', !shut(A) && foot(A) === 'Save or cancel what you changed here first.', foot(A));
    A.run('tgbShut()');
    await open(A);
    A.run('tgbLists()');
    ok('…with nothing typed: it opens Lists & settings in its place', shut(A) && !A.$('stSet').classList.contains('hide'));
    await open(A, 'CPC');
    A.run('tgbLists()');
    ok('…on the brand the window was opened on', A.run('STS_B') === 'CPC', A.run('STS_B'));
  }
  {
    // figures saved elsewhere that this window would not take: they stay, and stop nothing
    const docs = { [SP]: Object.assign(clone(ONE), { fallbackBe: 160 }), [CPC]: Object.assign(clone(TWO), { fallbackTgt: 30, fallbackBe: 30 }) }, A = await person(docs);
    await open(A);
    ok('a break-even of 160 from Settings: shown, and nothing red about it', A.$('tgbBeSP').value === '160' && under(A, 'tgbBeSP') === '' && A.run('tgbTyped()') === false, under(A, 'tgbBeSP'));
    A.$('tgbTacSP').value = '12';
    await save(A);
    same('…a target TACoS is saved beside it', [shut(A), docs[SP].fallbackTacos, docs[SP].fallbackBe], [true, 12, 160]);
    await open(A);
    A.$('tgbTacCPC').value = '13';
    await save(A);
    same('…and beside a break-even that is not above its target, saved so long ago', [shut(A), docs[CPC].fallbackTacos, docs[CPC].fallbackTgt, docs[CPC].fallbackBe, foot(A)], [true, 13, 30, 30, 'Shared with everyone who has this tab.']);
    await open(A);
    A.$('tgbBeSP').value = '170';
    await save(A);
    ok('…but 170 typed here is not', !shut(A) && under(A, 'tgbBeSP') === 'Type a number from 1 to 150, or leave it empty.', under(A, 'tgbBeSP'));
    A.run('tgbShut()');
  }
  {
    // while a save is on its way
    const docs = { [SP]: clone(ONE), [CPC]: clone(TWO) }, A = await person(docs);
    await open(A);
    A.$('tgbTacSP').value = '12';
    const p = A.run('tgbSave()');
    const during = [A.$('tgbIn').inert, A.$('tgbOk').disabled];
    A.run('tgbShut()');
    during.push(shut(A));
    await p;
    await settle(4);
    same('while it saves the boxes are shut and Close waits; then they are open again', [during, shut(A), A.$('tgbIn').inert, docs[SP].fallbackTacos], [[true, true, false], true, false, 12]);
    // before the shared targets are read
    const B = boxes(app({ store: docs, files: MORE }));
    B.run('renderSt = () => {}; atgRedraw = () => {}; staRedrawAds = () => {};');
    B.run(`tgbOpen('SP')`);
    const was = [B.$('tgbIn').inert, foot(B)];
    await B.run('tgbSave()');
    was.push(shut(B), foot(B));
    await settle(8);
    const L = boxes(app({ store: Object.assign({ 'adsSettings/brandLock': { on: true } }, docs), files: MORE, brands: ['CPC'], me: { admin: false } }));
    L.run('renderSt = () => {}; atgRedraw = () => {}; staRedrawAds = () => {}; atgAgain = () => new Promise(() => {});');       // the switch is read, the targets still are not
    L.run(`tgbOpen('CPC')`);
    await settle(8);
    same('…the same for an account of one brand, when the switch is read first', [/View only/.test(L.$('tgBox').innerHTML), L.$('tgbIn').inert], [true, true]);
    same('opened before the shared targets are read: shut and said, nothing can be saved; then drawn with them', [was, B.$('tgbIn').inert, B.$('tgbTacSP').value, foot(B)], [[true, 'Reading the saved targets…', false, 'The saved targets are still being read. Try again in a moment.'], false, '12', 'Shared with everyone who has this tab.']);
  }
  {
    let no = false;
    const docs = { [SP]: clone(ONE), [CPC]: clone(TWO) }, A = await person(docs, { refuse: p => no && p === CPC });
    await open(A);
    A.$('tgbTacSP').value = '12';
    A.$('tgbTacCPC').value = '15';
    no = true;
    await save(A);
    ok('one brand saved and the other refused: open, with what was typed, and it says which is which', !shut(A) && docs[SP].fallbackTacos === 12 && docs[CPC].fallbackTacos === 11 && A.$('tgbTacCPC').value === '15' && /Ridhi's targets are saved, Cotton Print Club's are not\.$/.test(foot(A)), foot(A));
    no = false;
    A.writes.length = 0;
    await save(A);
    same('…Save again when it works: only the one that was left', [shut(A), docs[CPC].fallbackTacos, A.writes], [true, 15, [CPC]]);
  }
  {
    // an account of one brand, with "One-brand accounts" switched on
    const docs = { [SP]: clone(ONE), [CPC]: clone(TWO), 'adsSettings/brandLock': { on: true } }, A = await person(docs, { brands: ['CPC'], me: { admin: false } });
    await open(A, 'CPC');
    await settle(6);
    const h = A.$('tgBox').innerHTML;
    ok('One-brand accounts on: the other brand\'s boxes are shut, its own are open, and it says why', ['Tgt', 'Be', 'Tac'].every(k => new RegExp(`id="tgb${k}SP"[^>]* disabled`).test(h) && !new RegExp(`id="tgb${k}CPC"[^>]* disabled`).test(h)) && /can't change Ridhi's target/.test(foot(A)), foot(A));
    A.$('tgbTacSP').value = '5';
    A.$('tgbTacCPC').value = '14';
    await save(A);
    same('…it saves its own only', [docs[SP].fallbackTacos, docs[CPC].fallbackTacos, A.writes], [undefined, 14, [CPC]]);
  }
  {
    const docs = {}, A = await person(docs);
    await open(A);
    ok('nothing saved for either brand yet: it opens, and says what every page goes by', under(A, 'tgbTgtSP') === 'Not set. 25 to 35% counts as good' && under(A, 'tgbTacSP') === 'Not set. 20% used', [under(A, 'tgbTgtSP'), under(A, 'tgbTacSP')]);
    A.$('tgbTgtSP').value = '18';
    A.$('tgbTacSP').value = '12';
    await save(A);
    ok('…the first save makes the document, with the lists as they stood', docs[SP] && docs[SP].fallbackTgt === 18 && docs[SP].fallbackTacos === 12 && docs[SP].brandTerms.join() === 'ridhi' && !docs[CPC], docs);
  }

  console.log('\n== 5. the other two places ==');
  {
    const docs = { [SP]: Object.assign(clone(ONE), { fallbackTacos: 12 }), [CPC]: clone(TWO) }, A = await person(docs);
    await A.run(`adtSave('SP', 20, 45)`);
    same('Settings → Brands & ad targets saves its two: the target TACoS stays, and the box shows all three', [docs[SP].fallbackTgt, docs[SP].fallbackBe, docs[SP].fallbackTacos, A.run(`ttgOf('SP').top`)], [20, 45, 12, 12]);
    await open(A);
    same('…the box shows what Settings saved', [A.$('tgbTgtSP').value, A.$('tgbBeSP').value], ['20', '45']);
    A.$('tgbTgtSP').value = '16';
    await save(A);
    same('…and Settings reads what the box saved', (x => [x.tgt, x.be])(JSON.parse(JSON.stringify(await A.run(`adtLoad(['SP'])`))).SP), [16, 45]);
    // Lists & settings: a target and a word changed there
    await A.run(`staSetSaveOver('SP', { brandTerms: ['ridhi'], productWords: ['runner'], blocked: ['cheap'], competitors: ['solino'], fallbackTgt: 16, fallbackBe: 45 }, { brandTerms: ['ridhi'], productWords: ['runner'], blocked: ['cheap', 'vinyl'], competitors: ['solino'], fallbackTgt: 18, fallbackBe: 45 })`);
    same('Lists & settings saves a word and a target: the target TACoS stays', [docs[SP].blocked, docs[SP].fallbackTgt, docs[SP].fallbackTacos], [['cheap', 'vinyl'], 18, 12]);
    // the shared lists refused: kept in this browser, and Lists & settings does not drop it there either
    A.run(`STS.where = 'local'`);
    await A.run(`staSetSaveOver('SP', {}, { fallbackTgt: 18, fallbackBe: 45, blocked: [] })`);
    ok('…also while the shared lists cannot be read (this browser\'s copy)', A.run('STS.SP.fallbackTacos') === 12);
  }

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
