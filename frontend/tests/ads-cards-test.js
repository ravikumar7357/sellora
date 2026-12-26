/* OUR OWN TEST (never touched by the sync): THE NEW ADVERTISING CARDS (step 9 of the 22 Dec 2026 plan, PR 9), over the real files in the
 * stand-in page of ads-audit-test.js. Every figure is added up here again. The same cards in a real browser: sellora-ads-cards-chrome-test.js.
 *   1. the sums (ads/cards-calc.js): the ACoS range, sales through ads and without, the chart's days, ad types, small terms, Amazon's clock
 *   2. the Overview (ads/ads-cards.js): Sales by day, Ad types, Do first
 *   3. the two bars, and the sales calendar's days (ads/ads-cal.js)
 *   4. Small search terms on Word patterns (ads/small-terms.js)
 *   5. Results of changes on PPC History (ads/results-calc.js, ads/results.js)
 *   node tests/ads-cards-test.js */
'use strict';
const { ads, stAccount, strip, day, tick } = require('./ads-audit-test.js');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 700) : '')); } };
const same = (name, a, b) => ok(name, JSON.stringify(a) === JSON.stringify(b), JSON.stringify(a) + ' instead of ' + JSON.stringify(b));
const FILES = ['sales/sales-charts.js', 'ads/cards-calc.js', 'ads/daypart.js', 'ads/daypart-cal.js', 'ads/ads-cal.js', 'ads/today-calc.js', 'ads/today.js', 'ads/night-list.js', 'ads/ads-cards.js', 'ads/small-terms.js', 'ads/results-calc.js', 'ads/results.js'];
const NOW = '2026-12-22T20:00:00Z';                       // 22 Dec 2026, noon in California: a Tuesday
const page = o => {
  const C = ads(Object.assign({ now: NOW, files: FILES, globals: { TAB_OK: () => true, TABS: [], TAB_TITLE: {}, TAB_INHERIT: {}, adsSettled: () => new Promise(() => {}), adsLeft: () => false } }, o));
  C.run("STS.where = 'fs'; pkChartWire = () => {}");                          // the mouse over a chart: the real browser's test
  return C;
};
const usd = v => '$' + Math.round(v).toLocaleString('en-US');

/* ---------- the account: every day its own figures, so a wrong day always shows ---------- */
const rnd = (d, k) => { let h = 2166136261; for (const c of d + k) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return (h >>> 0) % 1000 / 1000; };
const FROM = '2026-06-01', TODAY = '2026-12-22', AD_TO = '2026-12-21';
// a brand's day of the per-day campaign report: [impressions, clicks, cost, sales, orders] of the three ad types
function types(b, d) {
  const m = b === 'SP' ? 1 : 0.3, one = (k, c, acos) => { const cost = Math.round(m * c * (0.7 + 0.6 * rnd(d, b + k))); return [cost * 90, cost * 2, cost, Math.round(cost / (acos * (0.8 + 0.4 * rnd(d, k)))), Math.round(cost / 40)]; };
  return { sp: one('p', 3000, 0.3), sb: one('b', 500, 0.5), sd: [0, 0, 0, 0, 0] };
}
function account(C, o) {
  o = Object.assign({ adTo: AD_TO, hole: '' }, o);
  const T = { SP: {}, CPC: {} }, A = { SP: {}, CPC: {} };
  for (let d = FROM; d <= TODAY; d = day(d, 1)) ['SP', 'CPC'].forEach(b => {
    const t = types(b, d), k = i => t.sp[i] + t.sb[i] + t.sd[i], on = d <= o.adTo, sales = Math.round((b === 'SP' ? 1 : 0.3) * (22000 + 16000 * rnd(d, b + 's')));
    T[b][d] = [sales, Math.round(sales / 25), Math.round(sales / 28), on ? k(0) : 0, on ? k(1) : 0, on ? k(2) : 0, on ? k(4) : 0, on ? k(3) : 0];
    if (on && d !== o.hole) A[b][d] = t;
  });
  C.run(`TREND = { d: ${JSON.stringify(T)}, at: '2026-12-22 06:10', adAt: '', adFrom: '${FROM}', adTo: '${o.adTo}', pending: [], adDone: {} }; T_MATCH = { biz: null, ads: { at: '', d: ${JSON.stringify(A)} } };`);
  const sum = (k, i, from, to, bs) => { let t = 0; for (let d = from; d <= to; d = day(d, 1)) (bs || ['SP', 'CPC']).forEach(b => { t += k === 'T' ? T[b][d][i] : (A[b][d] || {})[k] ? A[b][d][k][i] : 0; }); return t; };
  return { T, A, sum };
}

console.log('== 1. the sums ==');
{
  const C = page(), f = code => JSON.parse(C.run(`JSON.stringify(${code})`)), B = '{ low: 25, high: 35 }';
  same('the range: 25 and 35 are inside it, 24.9 is Low, 35.1 High; the bar fills at 60%; no sales, no ACoS', [25, 35, 24.9, 35.1, 90, null].map(v => { const x = f(`crdAcos(${v}, ${B})`); return x && [x.k, x.t, Math.round(x.w)]; }),
    [['in', 'In range', 42], ['in', 'In range', 58], ['low', 'Low', 42], ['high', 'High', 59], ['high', 'High', 100], null]);
  same('a day whose ad figures are not in is not split; ad sales are never more than all sales', [f('crdSplit(100, null)'), f('crdSplit(100, 130)'), f('crdSplit(100, 40)')],
    [{ sales: 100, ad: null, rest: null }, { sales: 100, ad: 100, rest: 0 }, { sales: 100, ad: 40, rest: 60 }]);
  same('the money axis ends at a round figure at or over the highest day', [0, 7, 100, 101, 1501, 46000, 81000].map(v => f(`crdTop(${v})`)), [100, 8, 100, 150, 2000, 50000, 100000]);
  // small terms
  const S = f(`crdSmall([{ brand: 'SP', n: 1200, sp: 900.5, ad: 2000, grams: [['table', 300, 400, 260, 0, 0], ['table runner', 280, 380, 250, 0, 0], ['green', 40, 50, 30, 0, 0]] }, { brand: 'CPC', n: 100, sp: 99.5, ad: 500, grams: [['table', 20, 25, 18, 0, 0]] }], 3)`);
  same('small terms: the brands added up; the dearest words first; a word that is nearly all inside a dearer pair is left to the pair', S, { n: 1300, sp: 1000, ad: 2500,
    words: [{ g: 'table runner', brand: 'SP', n: 280, sp: 250 }, { g: 'green', brand: 'SP', n: 40, sp: 30 }, { g: 'table', brand: 'CPC', n: 20, sp: 18 }] });
  // Amazon's clock
  const clock = t => f(`crdClock(Date.parse('${t}'))`);
  same('Amazon\'s clock: the morning of the 22nd in India is still the 21st at Amazon, so "yesterday" is the 20th', clock('2026-12-22T04:25:00Z'),
    { day: 'Mon 21 Dec', time: '8:25 pm', inDay: 'Tue 22 Dec', inTime: '9:55 am', yday: 'Sun 20 Dec', next: '1:30 pm', nextDay: 'Tue 22 Dec' });
  same('…in summer time Amazon\'s next day starts at 12:30 in India', [clock('2026-07-01T05:00:00Z').next, clock('2026-07-01T05:00:00Z').nextDay], ['12:30 pm', 'Wed 1 Jul']);
  same('…and on the day the clocks change (25 hours long) yesterday is still the day before', [clock('2026-11-02T07:30:00Z').day, clock('2026-11-02T07:30:00Z').yday], ['Sun 1 Nov', 'Sat 31 Oct']);
}

console.log('== 2. the Overview ==');
const over = (C, r) => { C.run(`$('paneTrends').classList.remove('hide'); tRangePick('${r || '7'}')`); return C.els; };
{
  const C = page(), A = account(C), E = over(C, '7');
  const h = E.tDays.innerHTML, p = E.tDaysPlot.innerHTML;
  ok('Sales by day: 14 days up to yesterday, said in words', /Sales by day/.test(h) && strip(h).includes('14 days, 8 to 21 Dec') && /Through ads.*Without ads.*Ad spend/.test(strip(h)), strip(h));
  same('…a bar in two parts for each of the 14 days, a dot of ad spend on each, a line between them', [/class="ovc-b is-ad"/g, /class="ovc-b is-rest"/g, /class="ovc-dot"/g, /class="ovc-sp"/g].map(r => (p.match(r) || []).length), [14, 14, 14, 13]);
  same('…the 7 days picked are lit', (p.match(/class="ovc-lit"/g) || []).length, 7);
  same('…days of the month under it, the month once', [[...p.matchAll(/class="ovc-x[^"]*"[^>]*>(\d+)</g)].map(m => Number(m[1])), [...p.matchAll(/class="ovc-m"[^>]*>(\w+)</g)].map(m => m[1])], [Array.from({ length: 14 }, (_, i) => 8 + i), ['Dec']]);
  // each bar's height against its own day's figures
  const D = JSON.parse(C.run(`JSON.stringify(crdDays('2026-12-21', 14, d => dscDay(TREND, 'ALL', d, { SP: dscSpan(TREND, 'SP'), CPC: dscSpan(TREND, 'CPC') }).x))`));
  ok('…each day is that day\'s: all sales, ad sales, ad spend, both brands', D.days.every(x => x.sales === A.sum('T', 0, x.d, x.d) && x.ad === A.sum('T', 7, x.d, x.d) && x.rest === x.sales - x.ad && x.spend === A.sum('T', 5, x.d, x.d)), D.days.slice(0, 2));
  // ad types
  const rows = Object.fromEntries([...E.tTypes.innerHTML.matchAll(/<tr class="ovt-(\w+)[^"]*">([\s\S]*?)<\/tr>/g)].map(m => [m[1], [...m[2].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/g)].map(x => strip(x[1]))]));
  const S = (k, i) => A.sum(k, i, '2026-12-15', '2026-12-21'), all = i => S('sp', i) + S('sb', i) + S('sd', i);
  ok('Ad types: spend, share, ad sales and ACoS of each for the 7 days, and the three add up to the last line', rows.sp[1].startsWith(usd(S('sp', 2))) && rows.sb[1].startsWith(usd(S('sb', 2))) && rows.all[1].startsWith(usd(all(2))) && rows.sp[3].startsWith(usd(S('sp', 3)))
    && rows.sp[2] === (S('sp', 2) / all(2) * 100).toFixed(1) + '%' && rows.sp[4].startsWith((S('sp', 2) / S('sp', 3) * 100).toFixed(1) + '%') && rows.all[4].startsWith((all(2) / all(3) * 100).toFixed(1) + '%'), rows);
  same('…the last line is the Overview\'s own ad spend and ad sales for the same days', [all(2), all(3)], [A.sum('T', 5, '2026-12-15', '2026-12-21'), A.sum('T', 7, '2026-12-15', '2026-12-21')]);
  ok('…Sponsored Display, not used here, says so; the names are whole', rows.sd[0] === 'Sponsored Display' && rows.sd[4] === 'not used' && rows.sp[0] === 'Sponsored Products', rows.sd);
  ok('…each against the 7 days before', strip(E.tTypes.innerHTML).includes('15 to 21 Dec, compared with 8 to 14 Dec') && /[▲▼]/.test(rows.sp[1]) && /[▲▼]/.test(rows.all[3]), strip(E.tTypes.innerHTML).slice(0, 200));
  const w = /class="ac-w is-(\w+)">([^<]+)</.exec(E.tTypes.innerHTML), sp = S('sp', 2) / S('sp', 3) * 100;
  ok('…the word beside the ACoS is the range\'s: ' + (w || [])[2], w && w[1] === (sp > 35 ? 'high' : sp < 25 ? 'low' : 'in'), [w && w[0], sp]);
  // the ACoS box on its line
  const box = E.tBoxes.innerHTML, at = box.indexOf('data-k="acos"'), one = box.slice(at, box.indexOf('data-k=', at + 10) > 0 ? box.indexOf('data-k=', at + 10) : undefined);
  ok('the ACoS box stands on its line with the good range named, in place of the small trend line', /class="ac-r is-box is-/.test(one) && />25 to 35%<\/small>/.test(one) && !/adx-spark/.test(one), one.slice(0, 300));
  // two targets, 18 and 12: the range of a figure over both is worked out here again, from each brand's own ad sales of the same 7 days
  C.run(`STS.SP = Object.assign({}, STS.SP, { fallbackTgt: 18, fallbackBe: 40 }); STS.CPC = Object.assign({}, STS.CPC, { fallbackTgt: 12, fallbackBe: 30 }); STS.stamp = 7; atgRedraw()`);
  {
    const a = A.sum('T', 7, '2026-12-15', '2026-12-21', ['SP']), b = A.sum('T', 7, '2026-12-15', '2026-12-21', ['CPC']), r1 = v => Math.round(v * 10) / 10;
    const top = r1((18 * a + 12 * b) / (a + b)), low = r1((13.5 * a + 9 * b) / (a + b)), box2 = E.tBoxes.innerHTML, i2 = box2.indexOf('data-k="acos"');
    ok(`two targets, 18 and 12: the ACoS box and Ad types say ${low} to ${top}% at once, the targets by each brand's ad sales`, box2.slice(i2).includes(`>${low} to ${top}%</small>`) && strip(E.tTypes.innerHTML).includes(`good range ${low} to ${top}%`) && top > 12 && top < 18, [strip(E.tTypes.innerHTML).slice(0, 300), a, b]);
    ok('…and the page says both', strip(E.tTgt.innerHTML).startsWith('Target ACoS: Ridhi 18%, Cotton Print Club 12%'), strip(E.tTgt.innerHTML));
  }
  C.run(`STS.SP.fallbackTgt = STS.SP.fallbackBe = STS.CPC.fallbackTgt = STS.CPC.fallbackBe = null; STS.stamp = 8; atgRedraw()`);
  // one brand
  C.run(`$('tBrand').value = 'CPC'; tRangePick('30')`);
  ok('one brand and 30 days: the chart keeps its 14 days with none lit, the types are that brand\'s', !/ovc-lit/.test(E.tDaysPlot.innerHTML) && strip(E.tTypes.innerHTML).includes(usd(A.sum('sp', 2, '2026-11-22', '2026-12-21', ['CPC']))), strip(E.tTypes.innerHTML).slice(0, 300));
}
{
  const C = page(), E = (account(C, { adTo: '2026-12-19', hole: '2026-12-17' }), over(C, '14'));
  const p = E.tDaysPlot.innerHTML;
  same('ad figures two days late: those days are drawn whole, not split, without a dot of ad spend', [/class="ovc-b is-no"/g, /class="ovc-b is-ad"/g, /class="ovc-dot"/g].map(r => (p.match(r) || []).length), [2, 12, 12]);
  ok('ad types: only the days both brands have, and it says how many', /11 of 1[24] days in/.test(strip(E.tTypes.innerHTML)) && !/[▲▼]/.test(E.tTypes.innerHTML), strip(E.tTypes.innerHTML).slice(0, 200));
}
{
  const C = page();
  account(C);
  C.run('T_MATCH.ads = null');
  const E = over(C, '7');
  ok('last night\'s report by ad type is not in: no Ad types card, the chart stays', E.tTypes.classList.contains('hide') && !E.tDays.classList.contains('hide'));
}
{
  // do first: the Today page's own list, then the day's kept list, then the page's own checks
  const C = page();
  account(C);
  const list = n => JSON.stringify(Array.from({ length: n }, (_, i) => ({ id: ['oosSpend', 'cut', 'neg', 'stBids', 'harvest'][i], n: 10 + i, v: 5000 - 900 * i, tags: [['why ' + i, '']] })));
  const kinds = C.run('Object.keys(TDY_KINDS).join()').split(',');
  C.run(`TDY.T = { list: ${list(5)}.map((x, i) => Object.assign(x, { id: Object.keys(TDY_KINDS)[i] })), stake: 0, lists: tdyLists() }; TDY.st = 'ready'; TDY.brand = 'ALL'; OVC.asked = 'in';`);
  const E = over(C, '7'), h = E.tFirst.innerHTML;
  same('Actions at a Glance: four actions of Today\'s list in its order, with their money, "4 of 5" and the way to Today', [(h.match(/class="ovf-a"/g) || []).length, [...h.matchAll(/class="ovf-v">([^<]*)</g)].map(m => m[1]), /4 of 5/.test(h), /href="#today"[^>]*>Open Today</.test(h)],
    [4, ['$5,000', '$4,100', '$3,200', '$2,300'], true, true]);
  ok('…each line starts with what to do', [...h.matchAll(/class="ovf-t"><b>([^<]*)</g)].every((m, i) => m[1].length > 5 && /\d/.test(m[1])), [kinds.slice(0, 4), h.slice(0, 200)]);
  C.run(`TDY.T.list[0].c = { n: 2, m: 2, of: 9, d: 0, k: 7, w: 'x' }; TDY.T.list[1].c = { n: 0, m: 0, of: 9, d: 0, k: 9, w: 'x' }; TDY.T.list[2].was = { n: 30, m: 8, of: 12, d: 2, k: 4, w: 'x' }; ovcFirstAgain();`);
  same('…and says what is ready for the bulk file, as Today does; nothing ready, or not counted: what was found', [...C.els.tFirst.innerHTML.matchAll(/class="ovf-t"><b>([^<]*)</g)].map(m => m[1]), ['2 campaigns ready to pause', 'Reduce bids on 11 products', '28 bids ready to lower, 2 to pause', 'Check 13 search terms']);
  C.run(`TDY.T.list = []; ovcFirstAgain();`);
  ok('…nothing to do: it says so', strip(C.els.tFirst.innerHTML).includes('Nothing to do in the ads right now'));
  C.run(`TDY.T = null; TDY.st = 'idle'; OVC.asked = 'busy'; ovcFirstAgain();`);
  ok('…while its list is on the way: four grey lines, never an empty card', /aria-busy="true"/.test(C.els.tFirst.innerHTML) && (C.els.tFirst.innerHTML.match(/adh-skel/g) || []).length === 4);
}

console.log('== 3. the two bars and the calendar ==');
{
  const C = page(), R = (v, box) => C.run(`adsRange(${v}, { band: { low: 25, high: 35 }, box: ${!!box} })`), B = (...a) => C.run(`adsSaleBar(${a.map(x => JSON.stringify(x)).join()})`);
  ok('the range bar says its figure and the range to a screen reader; with no ad sales nothing is drawn on it', /aria-label="ACoS 38\.6%: high\. Good range 25 to 35%"/.test(R(38.6)) && /is-high/.test(R(38.6)) && /--w:64\.3%/.test(R(38.6)) && /is-none/.test(R(null)) && !/<i>/.test(R(null)), R(38.6));
  ok('the sales bar: ad part, the rest, a mark at the spend, against the longest', /sb-ad" style="width:20\.0%"/.test(B(500, 200, 100, 1000)) && /sb-rest" style="width:30\.0%"/.test(B(500, 200, 100, 1000)) && /<u style="left:10\.0%">/.test(B(500, 200, 100, 1000)) && B(500, null, 100, 1000).includes('sb-no') && B(0, 0, 0, 1000) === '', B(500, 200, 100, 1000));
  account(C);
  const M = JSON.parse(C.run(`JSON.stringify(acalModel({ T: TREND, brand: 'ALL', today: '2026-12-22', page: 0, max: '2026-12-21', min: '2026-06-10', events: new Map([['2026-11-27', ['Black Friday']]]) }))`));
  const days = M.rows.flatMap(r => r.days), one = d => days.find(x => x.d === d);
  ok('the calendar: 13 whole weeks to this one, a day that is not over cannot be picked', M.rows.length === 13 && days.length === 91 && one('2026-12-21') && !one('2026-12-21').off && one('2026-12-22').off && M.older === true, [M.rows.length, days.length, one('2026-12-22')]);
  const inn = days.filter(x => !x.off && x.x), top = inn.reduce((a, b) => (b.x.sales > a.x.sales ? b : a)), low = inn.reduce((a, b) => (b.x.sales < a.x.sales ? b : a));
  ok('…the day that sold most is the darkest, the one that sold least the lightest', top.h === Math.max(...inn.map(x => x.h)) && low.h === Math.min(...inn.map(x => x.h)) && top.h > low.h, [top.h, low.h]);
  ok('…events are marked, the first of a month names it', (one('2026-11-27').event || []).join() === 'Black Friday' && one('2026-12-01').month === 'Dec' && !one('2026-12-02').month, one('2026-11-27'));
  same('a drag either way gives the days in order, inside what can be picked', [C.run(`JSON.stringify(acalRange('2026-12-10', '2026-12-03', '2026-06-10', '2026-12-21'))`), C.run(`JSON.stringify(acalRange('2026-12-20', '2026-12-30', '2026-06-10', '2026-12-21'))`)],
    ['{"from":"2026-12-03","to":"2026-12-10"}', '{"from":"2026-12-20","to":"2026-12-21"}']);
}

console.log('== 4. small search terms ==');
{
  const C = page({ vals: { ngBrand: 'ALL', ngMin: '10' } });
  C.stAccount = stAccount;
  C.run('stAccount(ST, STS, STA_SET_DEF, {})');
  C.run(`Object.assign(ST.set.d.SP, { dropped: 132205, dropSpend: 97442, grams: [['runner', 400, 520, 310.5, 0, 0, [['c1', 200]]], ['for tables', 9, 9, 8, 0, 0, []], ['plastic', 60, 80, 42, 0, 0, [['c1', 42]]]] });
    Object.assign(ST.set.d.CPC, { dropped: 1000, dropSpend: 558, grams: [['napkins', 30, 34, 21, 0, 0, [['k1', 21]]]] });
    $('paneNgram').classList.remove('hide'); renderNg();`);
  const h = C.els.ngSmall.innerHTML, w = [...h.matchAll(/data-smt="(\w+)" data-g="([^"]+)"/g)].map(m => m[1] + ' ' + m[2]);
  ok('the card: what they cost together, how many', !C.els.ngSmall.classList.contains('hide') && strip(h).includes('$98,000') && strip(h).includes('133,205 terms'), strip(h).slice(0, 200));
  same('…the words that took the most, dearest first, only those with a pattern in the table ("for tables" has none)', w, ['SP runner', 'SP plastic', 'CPC napkins']);
  C.run(`smtOpen('SP', 'plastic')`);
  ok('…a word opens its own pattern in the table: that brand, that word, any class', C.els.ngBrand.value === 'SP' && C.els.ngFilter.value === 'plastic' && C.run('NGS.size') === 1 && C.run('NGS.cls') === '' && /plastic/.test(C.els.ngTable.innerHTML), [C.els.ngBrand.value, C.els.ngFilter.value]);
  ok('…with one brand picked: that brand\'s money alone', strip(C.els.ngSmall.innerHTML).includes('$97,442'));
  C.run(`['SP', 'CPC'].forEach(b => { ST.set.d[b].dropped = 0; ST.set.d[b].dropSpend = 0; }); renderNg();`);
  ok('…none held: no card', C.els.ngSmall.classList.contains('hide'));
}

console.log('== 5. results of changes ==');
const pt = (d, h) => Date.parse(`${d}T${h || '20'}:00:00Z`);                 // 20:00 UTC is noon in California
// a campaign's days: [n, spend, clicks, orders, ad sales] from one day to another
const fill = (from, a, z, v) => { const out = []; for (let d = a; d <= z; d = day(d, 1)) out.push([Math.round((Date.parse(d) - Date.parse(from)) / 864e5), ...v]); return out; };
const PACK = (() => {
  const from = '2026-09-20', to = '2026-12-21', cut = '2026-11-10', two = (b, a) => fill(from, from, cut, b).concat(fill(from, day(cut, 1), to, a));
  return { at: '', from, to, low: from, cp: {
    good: ['Good', two([50, 60, 5, 120], [35, 50, 5, 120])], bad: ['Bad', two([40, 50, 5, 130], [60, 60, 4, 100])], flat: ['Flat', two([40, 50, 4, 120], [41, 50, 4, 121])],
    thin: ['Thin', two([1, 1, 0, 0], [1, 1, 0, 0])], up: ['Up', two([50, 60, 5, 120], [75, 90, 9, 230])], dead: ['Dead', two([9, 10, 0, 0], [3, 4, 0, 0])], rest: ['Rest', fill(from, from, to, [900, 1000, 90, 3000])] } };
})();
{
  const C = page(), R = (items, packs) => { C.__i = items; C.__p = packs === undefined ? { SP: PACK } : packs; return new Map(JSON.parse(C.run('JSON.stringify([...rslAll(__i, __p, rslDay)])'))); };
  const x = (id, cid, o) => Object.assign({ id, brand: 'SP', kind: 'bid', cid, status: 'done', exportedAt: pt('2026-11-10'), doneAt: pt('2026-11-10', '23') }, o);
  const r = R([x('a', 'good'), x('b', 'bad'), x('c', 'flat'), x('d', 'thin'), x('e', 'up'), x('f', 'dead')]);
  same('worked, made worse, no clear effect, too few clicks', ['a', 'b', 'c', 'd', 'e', 'f'].map(k => r.get(k).k), ['worked', 'worse', 'none', 'few', 'worked', 'worked']);
  const a = r.get('a');
  same('14 days before and 14 after, the change\'s own day on neither side', [a.days, a.b, a.a], [{ b: ['2026-10-27', '2026-11-09'], a: ['2026-11-11', '2026-11-24'] }, { sp: 700, c: 840, o: 70, s: 1680 }, { sp: 490, c: 700, o: 70, s: 1680 }]);
  same('…and why, in words', ['a', 'b', 'd', 'e', 'f'].map(k => r.get(k).why), ['Lower ACoS, sales held', 'Higher ACoS and fewer ad sales', 'Under 30 clicks before it', 'Lower ACoS and more ad sales', 'Less money on ads that sold nothing']);
  // the days between the download and Amazon's record count on neither side
  const g = R([x('a', 'good', { exportedAt: pt('2026-11-06'), doneAt: pt('2026-11-10') })]).get('a');
  same('a change downloaded on the 6th and seen at Amazon on the 10th: before ends on the 5th, after starts on the 11th', [g.days.b[1], g.days.a[0]], ['2026-11-05', '2026-11-11']);
  // waiting
  const w = R([x('a', 'good', { exportedAt: pt('2026-12-01'), doneAt: pt('2026-12-01') }), x('b', 'good', { exportedAt: pt('2026-11-29'), doneAt: pt('2026-11-29') })]);
  same('a result waits for its 14 days and 8 more for the last sales: not judged a day early', [w.get('a').k, w.get('a').ready, w.get('b').k], ['wait', '2026-12-24', 'worked'].slice(0, 2).concat(w.get('b').k));
  ok('…the 29th\'s is final on the evening of the 22nd', w.get('b').ready === '2026-12-22' && w.get('b').k !== 'wait', w.get('b'));
  // undone, older than the days held, no figures, not at Amazon
  const z = R([x('a', 'good', { status: 'undone', undoneAt: pt('2026-11-15') }), x('b', 'good', { exportedAt: pt('2026-09-25'), doneAt: pt('2026-09-25') }), x('c', 'good', { status: 'exported', doneAt: 0 }), x('d', 'good', { brand: 'CPC' })]);
  same('taken back within its 14 days; older than the days held; never at Amazon; a brand with nothing saved', [z.get('a').k, z.get('b').k, z.has('c'), z.get('d').k], ['undone', 'old', false, 'off']);
  // the season
  const season = JSON.parse(JSON.stringify(PACK));
  season.cp.rest[1].forEach(d => { if (d[0] > 51) { d[4] = 6000; d[3] = 180; } });
  season.cp.flat[1].forEach(d => { if (d[0] > 51) { d[4] = 242; d[3] = 8; } });
  same('a campaign that doubles its sales while the whole brand does is no result; one that stays level then has fallen behind', [R([x('c', 'flat')], { SP: season }).get('c').k, R([x('b', 'bad')], { SP: season }).get('b').k], ['none', 'worse']);
  // luck
  const J = (b, a) => JSON.parse(C.run(`JSON.stringify(rslJudge(${JSON.stringify(b)}, ${JSON.stringify(a)}, { sp: 100, c: 100, o: 100, s: 300 }, { sp: 100, c: 100, o: 100, s: 300 }))`)).k;
  same('4 orders against 3 is luck, 400 against 300 is not', [J({ sp: 40, c: 60, o: 3, s: 90 }, { sp: 40, c: 60, o: 4, s: 120 }), J({ sp: 4000, c: 6000, o: 300, s: 9000 }, { sp: 4000, c: 6000, o: 400, s: 12000 })], ['none', 'worked']);
  same('it stopped selling, it sells now, one order is no proof', [J({ sp: 40, c: 60, o: 5, s: 90 }, { sp: 40, c: 60, o: 0, s: 0 }), J({ sp: 40, c: 60, o: 0, s: 0 }, { sp: 40, c: 60, o: 3, s: 90 }), J({ sp: 40, c: 60, o: 0, s: 0 }, { sp: 40, c: 60, o: 1, s: 30 })], ['worse', 'worked', 'none']);
  // shared
  const m = R([x('a', 'good'), x('b', 'good', { exportedAt: pt('2026-11-14'), doneAt: pt('2026-11-14') }), x('c', 'good', { exportedAt: pt('2026-10-01'), doneAt: pt('2026-10-01') })]);
  same('changes close together in one campaign know of each other', ['a', 'b', 'c'].map(k => m.get(k).n), [1, 1, 0]);
  const dp = R([{ id: 'q', brand: 'SP', kind: 'daypart', dp: { cids: ['good', 'up'] }, status: 'applied', appliedAt: pt('2026-11-10') }]).get('q');
  ok('a dayparting rule: its campaigns together', dp.b.sp === 1400 && dp.k === 'worked', dp);
}
(async () => {
  const items = [['w1', 'good', '2026-11-10', 'done'], ['w2', 'bad', '2026-11-10', 'done'], ['w3', 'good', '2026-12-10', 'done'], ['w4', 'flat', '2026-11-10', 'review']].map(([id, cid, d, status]) => ({ id, brand: 'SP', kind: 'bid', cid, cn: 'SP - ' + cid, agn: 'g',
    term: 'term ' + id, what: 'Bid $1.00 → $0.80', bid: { from: 1, to: 0.8 }, status, at: pt(d, '10'), exportedAt: status === 'done' ? pt(d) : 0, doneAt: status === 'done' ? pt(d) : 0, byEmail: 'asha.verma@example.com', trail: [] }));
  const asked = [], draw = async cache => {
    const C = page({ vals: { ppchBrand: 'ALL' }, baCall: async q => { asked.push(q.cache); if (q.cache === 'adCampDays' && cache) return { ok: true, data: cache }; throw new Error('nothing cached for "' + q.cache + '" yet'); } });
    C.__items = items;
    C.run(`getDocs = async () => ({ docs: __items.map(x => ({ id: x.id, data: () => x })), forEach() {} }); $('panePpch').classList.remove('hide'); TAB_NOW = 'ppch'; void ensurePpch();`);
    for (let i = 0; i < 40; i++) await tick();
    return C;
  };
  let C = await draw({ v: 1, d: { SP: PACK } });
  const E = C.els, tiles = () => [...E.ppchRes.innerHTML.matchAll(/data-rsl="(\w+)"[^>]*><b>(\d+)<\/b>/g)].map(m => m[1] + ' ' + m[2]).join();
  same('PPC History: the counts, over the changes that reached Amazon', tiles(), 'worked 1,none 0,worse 1,few 0,wait 1');
  ok('…when the next one comes', strip(E.ppchRes.innerHTML).includes('next on 2 Jan'), strip(E.ppchRes.innerHTML));
  const cells = () => [...E.ppchTable.innerHTML.matchAll(/<td class="rsl-td"[^>]*>([\s\S]*?)<\/td>/g)].map(m => strip(m[1]));
  ok('…and each change\'s own in its row: its ACoS before and after, the ad sales and the reason in its tip', /title="Lower ACoS, sales held\. Ad sales \$1,680 to \$1,680"/.test(E.ppchTable.innerHTML) && cells().some(t => t === 'Worked ACoS 42% to 29%') && cells().some(t => /^Made worse/.test(t)) && cells().some(t => t === "Waiting result on 2 Jan '27") && cells().length === 4, cells());
  C.run(`PPCH.res = 'worse'; renderPpch();`);
  ok('…a count picked: only those changes in the table, the counts unchanged', cells().length === 1 && /^Made worse/.test(cells()[0]) && tiles() === 'worked 1,none 0,worse 1,few 0,wait 1', [cells(), tiles()]);
  C.run(`PPCH.res = ''; PPCH.open.add('w1'); renderPpch();`);
  ok('…an opened row: the days, both sides\' figures, the brand\'s other campaigns', /27 Oct to 9 Nov/.test(E.ppchTable.innerHTML) && /11 to 24 Nov/.test(E.ppchTable.innerHTML) && /Against the brand's other campaigns in the same days: ACoS 3\d% lower, ad sales \d% (more|less)/.test(strip(E.ppchTable.innerHTML)), strip(E.ppchTable.innerHTML).slice(0, 900));
  same('…asked for once', asked.filter(x => x === 'adCampDays').length, 1);
  C = await draw(null);
  ok('the backend has not saved the days yet: the card says what is missing, no result is guessed', strip(C.els.ppchRes.innerHTML).includes('No results yet for 3 changes at Amazon') && !/Worked/.test(C.els.ppchTable.innerHTML), strip(C.els.ppchRes.innerHTML));

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
