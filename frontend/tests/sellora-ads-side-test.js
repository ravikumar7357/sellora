/* OUR OWN TEST (never touched by the sync): THE OVERVIEW SIDE BY SIDE (PR 4 of the 22 Dec 2026 plan; ads/side-by-side.js, ads/ads-charts.js,
 * ads/placement.js), over the real files in the stand-in page of ads-audit-test.js. Every figure is added up here again, from the made-up days.
 *   1. the table: nine measures, each with now, before and the change in ONE row; every change is what its own two figures give, over
 *      the right days, on every range; the figures are those of the boxes
 *   2. Compare with: what each range offers, the days each choice means, the whole page following it, and a new range starting afresh
 *   3. ad figures a day late, days before that are not held, no ad figures at all, one brand, nothing stored
 *   4. the boxes: six on view in the money's order, Organic share beside All sales, four under More
 *   5. the Excel sheet: all 16 measures
 *   node tests/sellora-ads-side-test.js */
'use strict';
const fs = require('fs'), path = require('path');
const { ads, strip, day } = require('./ads-audit-test.js');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 700) : '')); } };

/* ---------- the account: every day its own figures, so a wrong day always shows ---------- */
const NOW = '2026-12-22T20:00:00Z';                       // 22 Dec 2026, noon in California: a Tuesday
const rnd = (d, k) => { let h = 2166136261; for (const c of d + k) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return (h >>> 0) % 1000 / 1000; };
const S = { sales: 0, units: 1, orders: 2, impr: 3, clicks: 4, spend: 5, adOrders: 6, adSales: 7 };
function dayOf(b, d) {
  const m = b === 'SP' ? 1 : 0.3, sales = Math.round(m * (20000 + 20000 * rnd(d, b + 's'))), spend = Math.round(m * (2000 + 3000 * rnd(d, b + 'a')));
  return [sales, Math.round(sales / 25), Math.round(sales / 28), spend * 90, spend * 2, spend, Math.round(spend / 40), Math.round(spend * (2 + 2 * rnd(d, b + 'x')))];
}
function account(C, o) {
  o = Object.assign({ from: '2026-01-01', today: '2026-12-22', adFrom: '2026-05-01', adTo: '2026-12-21', brands: ['SP', 'CPC'] }, o);
  const d = { SP: {}, CPC: {} };
  for (let x = o.from; x <= o.today; x = day(x, 1)) o.brands.forEach(b => {
    const v = dayOf(b, x), ad = x >= o.adFrom && x <= o.adTo;
    d[b][x] = v.map((n, i) => (i >= 3 && !ad ? 0 : x === o.today ? Math.round(n / 5) : n));       // today: a few hours so far
  });
  C.run(`TREND = { d: ${JSON.stringify(d)}, at: '2026-12-22 06:10', adAt: '', adFrom: '${o.adFrom}', adTo: '${o.adTo}', pending: [], adDone: {} }; T_MATCH = { biz: null, ads: { at: '', d: { SP: {}, CPC: {} } } };`);
  const sum = (from, to) => { const t = new Array(8).fill(0); for (let x = from; x <= to; x = day(x, 1)) ['SP', 'CPC'].forEach(b => (d[b][x] || []).forEach((n, i) => { t[i] += n; })); return t; };
  return sum;
}
// The measures as they are defined, worked out from a stretch's sums.
const DEF = {
  sales: v => v[S.sales], orders: v => v[S.orders], adSales: v => v[S.adSales], organic: v => v[S.sales] - v[S.adSales], organicPct: v => (v[S.sales] - v[S.adSales]) / v[S.sales] * 100,
  spend: v => v[S.spend], acos: v => v[S.spend] / v[S.adSales] * 100, tacos: v => v[S.spend] / v[S.sales] * 100, cpc: v => v[S.spend] / v[S.clicks],
};
const PCT = ['organicPct', 'acos', 'tacos'], KEYS = Object.keys(DEF);
const shown = (k, v) => (PCT.includes(k) ? v.toFixed(1) + '%' : k === 'cpc' ? '$' + v.toFixed(2) : (k === 'orders' ? '' : '$') + Math.round(v).toLocaleString('en-US'));
// The table as it is on the page: its heads, and per measure { name, now, was, chg, tone }.
function side(C) {
  const h = C.els.tSide.innerHTML, heads = [...h.matchAll(/<th scope="col"[^>]*>([\s\S]*?)<\/th>/g)].map(m => strip(m[1])), rows = {};
  [...h.matchAll(/<tr data-k="(\w+)"([^>]*)>([\s\S]*?)<\/tr>/g)].forEach(([, k, at, x]) => {
    const td = [...x.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(m => m[1]);
    rows[k] = { name: strip((/<th scope="row">([\s\S]*?)<\/th>/.exec(x) || [])[1]), now: strip(td[0]), was: strip(td[1]), chg: strip(td[2]), tone: (/pk-chg-(\w+)/.exec(td[2]) || [])[1] || '', tips: td.map(t => (/title="([^"]*)"/.exec(t) || [])[1] || ''), cells: td.length, grey: /\bts-late\b/.test(at) };
  });
  return { h, heads, rows, order: Object.keys(rows), opts: [...h.matchAll(/<option value="(\w*)"( selected)?>([^<]*)</g)].map(m => [m[1], !!m[2], m[3]]) };
}
// Is every line right for these two stretches? Its two figures, and a change that is what THEY give. Returns what is wrong.
// (a line in grey, not final yet, has a grey change too, and so has Ad sales beside it: which lines are grey, and when, is checked by name below and in ads-not-final-test.js)
const GOOD = { sales: 1, orders: 1, adSales: 1, organic: 1, organicPct: 1, spend: 0, acos: -1, tacos: -1, cpc: -1 };
function wrong(T, A, B, keys) {
  return (keys || KEYS).filter(k => {
    const a = DEF[k](A), b = DEF[k](B), r = T.rows[k] || {}, d = PCT.includes(k) ? a - b : (a / b - 1) * 100, flat = Math.abs(d) < 0.05;
    const chg = (flat ? '' : d > 0 ? '▲ ' : '▼ ') + Math.abs(d).toFixed(1) + (PCT.includes(k) ? ' pts' : '%'), tone = flat ? 'flat' : !GOOD[k] || r.grey || (k === 'adSales' && (T.rows.acos || {}).grey) ? 'neutral' : (d > 0) === (GOOD[k] > 0) ? 'good' : 'bad';
    return !(r.now === shown(k, a) && r.was === shown(k, b) && r.chg === chg && r.tone === tone && r.cells === 3);
  }).map(k => [k, T.rows[k], shown(k, DEF[k](A)), shown(k, DEF[k](B))]);
}

console.log('== 1. now, before and the change in one row, on every range ==');
{
  const C = ads({ now: NOW, vals: { tSpan: '1' } }), sum = account(C);
  const WANT = [
    ['y', '2026-12-21', '2026-12-21', '2026-12-14', '2026-12-14', 'Yesterday Mon 21 Dec', 'Last week Mon 14 Dec'],
    ['7', '2026-12-15', '2026-12-21', '2026-12-08', '2026-12-14', '7 days 15 to 21 Dec', 'Week before 8 to 14 Dec'],
    ['14', '2026-12-08', '2026-12-21', '2026-11-24', '2026-12-07', '14 days 8 to 21 Dec', '14 days before 24 Nov to 7 Dec'],
    ['30', '2026-11-22', '2026-12-21', '2026-10-23', '2026-11-21', '30 days 22 Nov to 21 Dec', '30 days before 23 Oct to 21 Nov'],
    ['60', '2026-10-23', '2026-12-21', '2026-08-24', '2026-10-22', '60 days 23 Oct to 21 Dec', '60 days before 24 Aug to 22 Oct'],
    ['lw', '2026-12-13', '2026-12-19', '2026-12-06', '2026-12-12', 'Last week 13 to 19 Dec', 'Week before 6 to 12 Dec'],
    ['month', '2026-12-01', '2026-12-21', '2026-11-01', '2026-11-21', 'This month 1 to 21 Dec', 'Last month 1 to 21 Nov'],
    ['13w', '2026-09-27', '2026-12-21', '2026-06-28', '2026-09-21', '13 weeks 27 Sep to 21 Dec', '13 weeks before 28 Jun to 21 Sep'],
    ['lm', '2026-11-01', '2026-11-30', '2026-10-01', '2026-10-31', 'Last month 1 to 30 Nov', 'Month before 1 to 31 Oct'],
  ];
  for (const [k, a, z, pa, pz, now, was] of WANT) {
    C.run(`tRangePick('${k}')`);
    const T = side(C), bad = wrong(T, sum(a, z), sum(pa, pz));
    ok(`${k}: the nine measures over ${a}..${z} and ${pa}..${pz}, each change worked out from the two figures beside it`, !bad.length, bad);
    ok(`…the columns say so: "${now}" | "${was}" | "Change"`, T.heads.join('|') === ['Measure', now, was, 'Change'].join('|'), T.heads);
    // ad sales still come in for about a week: grey while all the days are that new, "not final" while some are
    const grey = KEYS.filter(x => T.rows[x].grey).join(), said = KEYS.filter(x => / not final$/.test(T.rows[x].name)).join();
    ok(`…organic sales, organic share and ACoS: ${k === 'lm' ? 'as always, every sale is in' : ['y', '7'].includes(k) ? 'in grey, "not final"' : '"not final", in their colours'}`,
      grey === (['y', '7'].includes(k) ? 'organic,organicPct,acos' : '') && said === (k === 'lm' ? '' : 'organic,organicPct,acos'), [grey, said]);
  }
  C.run(`tRangePick('month')`);
  const T = side(C);
  ok('the lines: All sales, Order items, Ad sales, Organic sales, Organic share under Sales; Ad spend, ACoS, TACoS, Cost per click under Ads', T.order.join() === 'sales,orders,adSales,organic,organicPct,spend,acos,tacos,cpc'
    && T.order.map(k => T.rows[k].name.replace(/ (still coming in|not final)$/, '')).join('|') === 'All sales|Order items|Ad sales|Organic sales|Organic share|Ad spend|ACoS|TACoS|Cost per click' && /ts-grp"><th[^>]*>Sales<[\s\S]*data-k="sales"[\s\S]*ts-grp"><th[^>]*>Ads<[\s\S]*data-k="spend"/.test(T.h), T.order.map(k => T.rows[k].name));
  ok('organic share stands out and carries its bar, now and before', /<tr data-k="organicPct" class="ts-key">/.test(T.h) && (C.run(`tRangePick('y')`), /<tr data-k="organicPct" class="ts-key ts-late">/.test(side(C).h)) && (C.run(`tRangePick('month')`), true) && (T.h.match(/class="ts-bar"/g) || []).length === 2);
  const V = sum('2026-12-01', '2026-12-21');
  ok('All sales = ad sales + organic sales; the shares add up', Math.round(DEF.adSales(V) + DEF.organic(V)) === Math.round(DEF.sales(V)) && Math.abs(100 - DEF.organicPct(V) - DEF.adSales(V) / DEF.sales(V) * 100) < 1e-9);
  ok('"still coming in" on the ad sales alone; not on a month that is over', KEYS.filter(k => /still coming in/.test(T.rows[k].name)).join() === 'adSales' && (C.run(`tRangePick('lm')`), !/still coming in/.test(side(C).h)));
  // the figures are the boxes' own
  C.run(`tRangePick('30')`);
  const h = C.els.tBoxes.innerHTML, R = side(C).rows;
  const box = k => { const at = h.indexOf(`data-k="${k}"`), one = h.slice(at, h.indexOf('adx-spark', at)); return { v: Number((/data-v="([\d.]+)"/.exec(one) || [])[1]), chg: strip((/pk-chg[^>]*>([^<]*)</.exec(one) || [])[1] || '') }; };
  ok('every box with a line in the table says the same figure and the same change', ['spend', 'adSales', 'sales', 'organicPct', 'acos', 'tacos', 'orders'].every(k => shown(k, box(k).v) === R[k].now && box(k).chg === R[k].chg), ['spend', 'adSales', 'sales', 'organicPct', 'acos', 'tacos', 'orders'].map(k => [k, box(k), R[k]]));
  C.run(`tSetGran('month'); $('tSpan').value = '3'; renderTrends()`);
  const Q = side(C);
  ok('three months picked by hand: "Last 3 months" against the 3 months before', Q.heads[1] === 'Last 3 months 1 Oct to 21 Dec' && Q.heads[2] === '3 months before 1 Jul to 21 Sep' && !wrong(Q, sum('2026-10-01', '2026-12-21'), sum('2026-07-01', '2026-09-21')).length, Q.heads);
  C.run(`tSetGran('day'); $('tSpan').value = 'custom'; $('tFrom').value = '2026-12-01'; $('tTo').value = '2026-12-10'; renderTrends()`);
  const O = side(C);
  ok('own dates: "Your own dates", 1 to 10 Dec against the 10 days before', O.heads[1] === 'Your own dates 1 to 10 Dec' && O.heads[2] === '10 days before 21 to 30 Nov' && !wrong(O, sum('2026-12-01', '2026-12-10'), sum('2026-11-21', '2026-11-30')).length, O.heads);
}

console.log('== 2. Compare with ==');
{
  const C = ads({ now: NOW, vals: { tSpan: '1' } }), sum = account(C);
  const offers = k => { C.run(`tRangePick('${k}')`); const T = side(C); return T.opts.length ? T.opts.map(o => o[2]).join(' | ') : (/Compared with<\/span><b>([^<]*)</.exec(T.h) || [])[1]; };
  // everyday words with the real days (PR 11, 23 Dec 2026)
  const WANT = { y: 'Last week (Mon 14 Dec) | Day before (Sun 20 Dec) | Last month (Mon 23 Nov)', 7: 'Week before (8 to 14 Dec) | Last month (17 to 23 Nov)',
    14: '14 days before (24 Nov to 7 Dec) | Last month (10 to 23 Nov)', 30: 'the 30 days before (23 Oct to 21 Nov)', 60: 'the 60 days before (24 Aug to 22 Oct)',
    lw: 'Week before (6 to 12 Dec) | Last month (15 to 21 Nov)', month: 'Last month (1 to 21 Nov) | 21 days before (10 to 30 Nov)', '13w': 'the 13 weeks before (28 Jun to 21 Sep)', lm: 'the month before (1 to 31 Oct)' };
  const got = Object.fromEntries(Object.keys(WANT).map(k => [k, offers(k)]));
  ok('what each range offers, its own first; one choice alone is said in words, not in a list', JSON.stringify(got) === JSON.stringify(WANT), got);
  const pick = (range, cmp) => { C.run(`tRangePick('${range}'); T_CMP = '${cmp}'; renderTrends()`); return side(C); };
  // [range, choice, its days, the days it means, the words beside the date buttons]
  [['y', 'before', '2026-12-21', '2026-12-21', '2026-12-20', '2026-12-20', 'Mon 21 Dec compared with Sun 20 Dec', 'Day before Sun 20 Dec'],
    ['y', 'w4', '2026-12-21', '2026-12-21', '2026-11-23', '2026-11-23', 'Mon 21 Dec compared with Mon 23 Nov', 'Last month Mon 23 Nov'],
    ['7', 'w4', '2026-12-15', '2026-12-21', '2026-11-17', '2026-11-23', '15 to 21 Dec compared with 17 to 23 Nov', 'Last month 17 to 23 Nov'],
    ['month', 'before', '2026-12-01', '2026-12-21', '2026-11-10', '2026-11-30', '1 to 21 Dec compared with 10 to 30 Nov', '21 days before 10 to 30 Nov']].forEach(([r, c, a, z, pa, pz, words, head]) => {
    const T = pick(r, c), bad = wrong(T, sum(a, z), sum(pa, pz)), bx = C.els.tBoxes.innerHTML, bs = strip((/data-k="sales"[\s\S]*?pk-chg[^>]*>([^<]*)</.exec(bx) || [])[1] || '');
    ok(`${r}, "${T.opts.find(o => o[0] === c)[2]}": ${pa}..${pz}, as many days; the choice stays picked`, !bad.length && T.heads[2] === head && T.opts.filter(o => o[1]).map(o => o[0]).join() === c, [bad, T.heads, T.opts]);
    ok('…and the whole page says the same: the boxes and the words beside the dates', bs === T.rows.sales.chg && strip(C.els.tWhen.innerHTML) === words, [bs, T.rows.sales.chg, C.els.tWhen.innerHTML]);
  });
  pick('y', 'before');
  const meta = strip(C.els.tBoxes.innerHTML.slice(0, C.els.tBoxes.innerHTML.indexOf('adx-boxes')));
  ok('…the note behind the ⓘ too: "against the day before (Mon 21 Dec against Sun 20 Dec)"', meta.includes('the coloured change is against the day before (Mon 21 Dec against Sun 20 Dec)'), meta);
  C.run(`tRangePick('month')`);
  ok('another range starts on its own comparison again: "Day before" does not turn into "21 days before"', C.run('tCmp()') === '' && side(C).heads[2] === 'Last month 1 to 21 Nov', side(C).heads);
  C.run(`T_CMP = 'w4'; renderTrends()`);
  ok('a choice the range does not offer is not used', C.run('tCmp()') === '' && side(C).heads[2] === 'Last month 1 to 21 Nov');
  const D = ads({ now: '2026-12-02T20:00:00Z', vals: { tSpan: '1' } });
  account(D, { today: '2026-12-02', adTo: '2026-12-01' });
  D.run(`tRangePick('month')`);
  ok('on the 2nd of a month, one day: "Last month | Day before", with their days', side(D).opts.map(o => o[2]).join(' | ') === 'Last month (Sun 1 Nov) | Day before (Mon 30 Nov)', side(D).opts);
}

console.log('== 3. figures late, or not held ==');
{
  const SALES = ['sales', 'orders'], ADS = KEYS.filter(k => !SALES.includes(k));
  const C = ads({ now: NOW, vals: { tSpan: '1' } }), sum = account(C, { adTo: '2026-12-20' });
  C.run(`tRangePick('7')`);
  let T = side(C);
  ok('the ad figures a day late: sales over 7 days against 7, everything with ads in it over 6 against 6', !wrong(T, sum('2026-12-15', '2026-12-21'), sum('2026-12-08', '2026-12-14'), SALES).length
    && !wrong(T, sum('2026-12-15', '2026-12-20'), sum('2026-12-08', '2026-12-13'), ADS).length, [T.rows]);
  ok('…and a chip says which days the ads have', /class="adx-chip ts-ad" title="[^"]*15 to 20 Dec against 8 to 13 Dec[^"]*">Ads: 15 to 20 Dec</.test(T.h), T.h.slice(0, 500));
  C.run(`tRangePick('lw')`);
  ok('…no chip where every day has them', !/ts-ad/.test(side(C).h));
  const D = ads({ now: NOW, vals: { tSpan: '1' } }), sumD = account(D, { from: '2026-11-15', adFrom: '2026-11-15' });
  D.run(`tRangePick('30')`);
  T = side(D);
  ok('the days before only partly held: no figure before and no change, never a part of them, with the reason', KEYS.every(k => T.rows[k].was === '—' && T.rows[k].chg === '—' && T.rows[k].now === shown(k, DEF[k](sumD('2026-11-22', '2026-12-21')))) && T.heads[2] === '30 days before not all held'
    && T.rows.sales.tips[1] === 'The days before are not all held' && /No ad figures for all of the days before/.test(T.rows.spend.tips[2]), T.rows);
  const E = ads({ now: NOW, vals: { tSpan: '1' } }), sumE = account(E, { adFrom: '2026-12-01' });
  E.run(`tRangePick('14')`);
  T = side(E);
  ok('ad figures held from 1 Dec only: the sales are compared, the ads show now alone', !wrong(T, sumE('2026-12-08', '2026-12-21'), sumE('2026-11-24', '2026-12-07'), SALES).length && ADS.every(k => T.rows[k].now === shown(k, DEF[k](sumE('2026-12-08', '2026-12-21'))) && T.rows[k].was === '—' && T.rows[k].chg === '—'), T.rows);
  E.run(`TREND.adFrom = ''; TREND.adTo = ''; renderTrends()`);
  T = side(E);
  ok('no ad figures at all: a dash with the reason, never $0', ADS.every(k => T.rows[k].now === '—' && T.rows[k].tips[0] === 'No ad figures for these days yet') && !wrong(T, sumE('2026-12-08', '2026-12-21'), sumE('2026-11-24', '2026-12-07'), SALES).length, T.rows);
  const F = ads({ now: NOW, vals: { tSpan: '1', tBrand: 'CPC' } }), sumF = account(F, { brands: ['CPC'] });
  F.run(`tRangePick('7')`);
  ok('one brand: that brand\'s figures', !wrong(side(F), sumF('2026-12-15', '2026-12-21'), sumF('2026-12-08', '2026-12-14')).length, side(F).rows);
  F.run(`TREND = { d: { SP: {}, CPC: {} }, at: '', adAt: '', adFrom: '', adTo: '', pending: [], adDone: {} }; renderTrends()`);
  ok('nothing stored yet: the card says so and what to press', /Nothing stored yet\. Press Refresh/.test(strip(F.els.tSide.innerHTML)) && !/<table/.test(F.els.tSide.innerHTML), F.els.tSide.innerHTML);
  C.run(`T_MATCH.ads = null; tRangePick('7')`);
  ok('last night\'s report of all ad types missing: the card and the boxes say "Sponsored Products only" / "SP only"', /ts-sp"[^>]*>Sponsored Products only</.test(side(C).h) && (C.els.tBoxes.innerHTML.match(/adx-sp"[^>]*>SP only</g) || []).length === 7);
  // yesterday's sales not in yet
  const G = ads({ now: NOW, vals: { tSpan: '1' } }), sumG = account(G, { adTo: '2026-12-20' });
  G.run(`['SP', 'CPC'].forEach(b => { delete TREND.d[b]['2026-12-21']; delete TREND.d[b]['2026-12-22']; }); tRangePick('y')`);
  T = side(G);
  ok('yesterday\'s sales not in: the last day that has them, never called yesterday', T.heads[1] === 'Last day with sales Sun 20 Dec' && T.heads[2] === 'Last week Sun 13 Dec' && !wrong(T, sumG('2026-12-20', '2026-12-20'), sumG('2026-12-13', '2026-12-13')).length, T.heads);
}

console.log('== 4. the boxes ==');
{
  const C = ads({ now: NOW, vals: { tSpan: '1' } });
  account(C);
  C.run(`tRangePick('month')`);
  const h = C.els.tBoxes.innerHTML, at = h.indexOf('id="tBoxesMore"'), names = x => [...x.matchAll(/class="adx-lt"[^>]*>([^<]*)<|<\/svg><\/span>(Sessions)</g)].map(m => m[1] || m[2]);
  ok('six on view, in the order the money goes, Organic share in its own box beside All sales', names(h.slice(0, at)).join('|') === 'Ad spend|Ad sales|All sales|Organic share|ACoS|TACoS', names(h.slice(0, at)));
  ok('ROAS, Order items, Sessions and Clicks under More, closed to start with', names(h.slice(at)).join('|') === 'ROAS|Order items|Sessions|Clicks' && /id="tBoxesMore" class="hide"/.test(h) && /adx-moreb" aria-expanded="false" aria-controls="tBoxesMore">More: ROAS, order items, sessions, clicks</.test(h), names(h.slice(at)));
  ok('a box is a button only where it has a line in the table to open', [...h.matchAll(/<div class="adx-box([^"]*)"[^>]*data-k="(\w+)"([^>]*)>/g)].every(m => /role="button"/.test(m[3]) === !/adx-static/.test(m[1]) && /role="button"/.test(m[3]) === !['roas', 'clicks', 'sessions'].includes(m[2])));
}

console.log('== 5. all 16 measures in Excel ==');
{
  const C = ads({ now: NOW, vals: { tSpan: '1' } }), sum = account(C, { adTo: '2026-12-20' });
  C.run(`tRangePick('7')`);
  const sh = JSON.parse(C.run(`JSON.stringify((() => { const s = adshXlSpec(); return { names: s.sheets.map(x => x.name), side: s.sheets[0], per: s.sheets[1].rows.length, f: s.filters }; })())`));
  const row = n => sh.side.rows.find(r => r[0].startsWith(n)) || [], A = sum('2026-12-15', '2026-12-21'), B = sum('2026-12-08', '2026-12-14'), a = sum('2026-12-15', '2026-12-20'), b = sum('2026-12-08', '2026-12-13');
  ok('the first sheet after the Summary is "Side by side", 16 lines; the days one by one follow', sh.names.slice(0, 2).join('|') === 'Side by side|Periods' && sh.side.rows.length === 16 && sh.per === 7, sh.names);
  ok('…Sales over 7 days, clicks over the 6 days that have them, each with its days', row('Sales')[1].v === A[S.sales] && row('Sales')[2].v === B[S.sales] && Math.abs(row('Sales')[3] - (A[S.sales] / B[S.sales] - 1) * 100) < 1e-9 && row('Sales')[5] === '2026-12-15 to 2026-12-21'
    && row('Clicks')[1].v === a[S.clicks] && row('Clicks')[2].v === b[S.clicks] && row('Clicks')[5] === '2026-12-15 to 2026-12-20' && row('Clicks')[6] === '2026-12-08 to 2026-12-13', [row('Sales'), row('Clicks')]);
  ok('…a ratio changes in points', row('ACOS')[3] === null && Math.abs(row('ACOS')[4] - (DEF.acos(a) - DEF.acos(b))) < 1e-9 && row('ACOS')[1].t === 'pct' && row('CPC')[1].t === 'money' && row('ROAS')[1].t === 'num', [row('ACOS'), row('CPC')]);
  ok('…and the Summary says what it is compared with', sh.f.some(x => x[0] === 'Compared with' && x[1] === 'the week before'), sh.f);
}

console.log('== 6. it stays in Advertising\'s own files ==');
{
  const F = path.join(__dirname, '..'), read = f => fs.readFileSync(path.join(F, f), 'utf8'), css = read('runtime/ppc-layout.css');
  ok('its look is in the layer alone: styles.css and core/ know nothing of it', !/ts-t\b|tSide|adx-moreb/.test(read('src/styles.css')) && fs.readdirSync(path.join(F, 'src', 'app', 'core')).every(f => !/tSide|T_CMP/.test(read('src/app/core/' + f))) && /#tSide \.ts-t\{/.test(css));
  ok('left with the page, like the others (ads-leave.js)', /'tChart', 'tSide'\]/.test(read('src/app/ads/ads-leave.js')));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
