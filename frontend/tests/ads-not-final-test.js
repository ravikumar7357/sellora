/* OUR OWN TEST (never touched by the sync): THE OVERVIEW SAYS NOTHING ABOUT FIGURES THAT ARE NOT FINAL YET (29 Dec 2026, Vishesh: "no need to
 * say not final, we just have to show the best possible data"; ads/ads-charts.js, ads/side-by-side.js, ads/ads-cards.js), over the real files
 * in the stand-in page of ads-audit-test.js. Every figure is made up here and added up here again.
 * From 25 to 29 Dec 2026 the Overview marked the newest days: "still coming in" on Ad sales, "not final" and grey on ACoS, organic share and
 * ROAS, grey changes, dotted ends on the small lines. All of that is gone; the figures are the same sums as ever.
 *   1. the boxes: no mark and no grey on any range, however new its days; over the target red, a change good or bad, as on any other range
 *   2. each figure is the sum of its days and each change is what its two figures give
 *   3. the small lines: one full line, no dots; days, weeks, a long range
 *   4. the side-by-side table and the Ad types card say nothing either; a range picked by hand, ad figures a day late, no ad figures at all
 *   5. the other Advertising pages still ask whether a window's sales are all in (ads/ads-dates.js adsFinalTxt): the rule is as it was
 *   node tests/ads-not-final-test.js */
'use strict';
const { ads, strip, day } = require('./ads-audit-test.js');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 700) : '')); } };

/* ---------- the account: every day its own figures ---------- */
const NOW = '2026-12-22T20:00:00Z', YEST = '2026-12-21';                  // 22 Dec 2026, noon in California: Amazon still adds sales to the days from 15 Dec on
const rnd = (d, k) => { let h = 2166136261; for (const c of d + k) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return (h >>> 0) % 1000 / 1000; };
const I = { sales: 0, orders: 2, clicks: 4, spend: 5, adSales: 7 };
function dayOf(b, d) {
  const m = b === 'SP' ? 1 : 0.3, sales = Math.round(m * (20000 + 20000 * rnd(d, b + 's'))), spend = Math.round(m * (2000 + 3000 * rnd(d, b + 'a')));
  return [sales, Math.round(sales / 25), Math.round(sales / 28), spend * 90, spend * 2, spend, Math.round(spend / 40), Math.round(spend * (2 + 2 * rnd(d, b + 'x')))];
}
// the cards of the Overview (ads/ads-cards.js) with what they need, as in ads-cards-test.js
const FILES = ['sales/sales-charts.js', 'ads/cards-calc.js', 'ads/daypart.js', 'ads/daypart-cal.js', 'ads/ads-cal.js', 'ads/today-calc.js', 'ads/today.js', 'ads/night-list.js', 'ads/ads-cards.js'];
const more = { TAB_OK: () => true, TABS: [], TAB_TITLE: {}, TAB_INHERIT: {}, adsSettled: () => new Promise(() => {}), adsLeft: () => false };
function page(o) {
  o = Object.assign({ adTo: YEST, adFrom: '2026-05-01' }, o);
  const C = ads({ now: NOW, files: FILES, globals: more, vals: { tSpan: '1' } }), d = { SP: {}, CPC: {} }, types = { SP: {}, CPC: {} };
  for (let x = '2026-01-01'; x <= '2026-12-22'; x = day(x, 1)) ['SP', 'CPC'].forEach(b => {
    const v = dayOf(b, x), ad = x >= o.adFrom && x <= o.adTo;
    d[b][x] = v.map((n, i) => (i >= 3 && !ad ? 0 : n));
    if (ad) types[b][x] = { sp: [v[3], v[4], v[5], v[7], v[6]] };          // impressions, clicks, spend, sales, orders
  });
  C.run(`TREND = { d: ${JSON.stringify(d)}, at: '2026-12-22 06:10', adAt: '', adFrom: '${o.adFrom}', adTo: '${o.adTo}', pending: [], adDone: {} }; T_MATCH = { biz: null, ads: { at: '', d: ${JSON.stringify(o.none ? { SP: {}, CPC: {} } : types)} } };
    STS.where = 'fs'; STS.at = Date.now(); STS.SP = Object.assign({}, STS.SP, { fallbackTgt: 22, fallbackBe: 40 }); STS.CPC = Object.assign({}, STS.CPC, { fallbackTgt: 22, fallbackBe: 40 }); $('paneTrends').classList.remove('hide');`);
  C.sum = (a, z) => { const t = new Array(8).fill(0); for (let x = a; x <= z; x = day(x, 1)) ['SP', 'CPC'].forEach(b => d[b][x].forEach((n, i) => { t[i] += n; })); return t; };
  return C;
}
const VAL = {
  spend: v => v[I.spend], adSales: v => v[I.adSales], sales: v => v[I.sales], orders: v => v[I.orders], clicks: v => v[I.clicks],
  organicPct: v => (v[I.sales] - v[I.adSales]) / v[I.sales] * 100, acos: v => v[I.spend] / v[I.adSales] * 100, tacos: v => v[I.spend] / v[I.sales] * 100, roas: v => v[I.adSales] / v[I.spend],
};
const AD = ['adSales', 'organicPct', 'acos', 'roas'], ALL = Object.keys(VAL), PTS = ['organicPct', 'acos', 'tacos'];
const UP = { adSales: 1, sales: 1, orders: 1, clicks: 1, organicPct: 1, roas: 1, acos: -1, tacos: -1, spend: 0 };
// The boxes as they are on the page: { v, red, chg, tone, cls, said, svg }. said: any trace of the old marks.
const MARK = /not final|coming in|adx-late|adx-chip-soft|adx-soft|stroke-dasharray/;
function boxes(C) {
  const h = C.els.tBoxes.innerHTML, out = {};
  h.split('<div class="adx-box').slice(1).forEach(x => {
    const k = (/data-k="(\w+)"/.exec(x) || [])[1], b = /<div class="adx-v"><b( class="([^"]*)")?/.exec(x) || [], c = /pk-chg pk-chg-(\w+)([^"]*)"[^>]*>([^<]*)</.exec(x) || [];
    out[k] = { v: Number((/data-v="([\d.]+)"/.exec(x) || [])[1]), red: b[2] === 'ui-neg', cls0: b[2] || '', tone: c[1] || '', cls: (c[2] || '').trim(), chg: c[3] || '', said: (MARK.exec(x) || [''])[0], svg: (/<svg class="adx-spark"[\s\S]*?<\/svg>/.exec(x) || [])[0] || '' };
  });
  return out;
}
const near = (a, b) => Math.abs(a - b) < 1e-6 * Math.max(1, Math.abs(b));

console.log('== 1 and 2. the boxes: nothing marked, every figure and colour as on any other range ==');
// [range, its days, the days it is compared with, how new its days are]
const RANGES = [['y', YEST, YEST, '2026-12-14', '2026-12-14', 'all of them from the last week'], ['7', '2026-12-15', YEST, '2026-12-08', '2026-12-14', 'all of them from the last week'], ['14', '2026-12-08', YEST, '2026-11-24', '2026-12-07', 'half of them'],
  ['30', '2026-11-22', YEST, '2026-10-23', '2026-11-21', 'its last week'], ['month', '2026-12-01', YEST, '2026-11-01', '2026-11-21', 'its last week'], ['lm', '2026-11-01', '2026-11-30', '2026-10-01', '2026-10-31', 'none']];
const C = page();
for (const [k, a, z, pa, pz, how] of RANGES) {
  C.run(`tRangePick('${k}')`);
  const B = boxes(C), A = C.sum(a, z), P = C.sum(pa, pz);
  ok(`${k} (new days: ${how}): no box says "not final" or "still coming in", none is grey`, ALL.every(x => !B[x].said && (!B[x].cls0 || B[x].cls0 === 'ui-neg')) && !MARK.test(C.els.tBoxes.innerHTML), ALL.map(x => [x, B[x].said, B[x].cls0]));
  ok('…each figure is the sum of its days, each change what its two figures give', ALL.every(x => {
    const v = VAL[x](A), w = VAL[x](P), d = PTS.includes(x) ? v - w : (v / w - 1) * 100;
    return near(B[x].v, v) && B[x].chg === (Math.abs(d) < 0.05 ? '' : d > 0 ? '▲ ' : '▼ ') + Math.abs(d).toFixed(1) + (PTS.includes(x) ? ' pts' : '%');
  }), ALL.map(x => [x, B[x].v, VAL[x](A), B[x].chg]));
  ok('…the colours are every range\'s: over the target red, a change good or bad, ad spend neither', ALL.every(x => {
    const v = VAL[x](A), w = VAL[x](P), d = PTS.includes(x) ? v - w : (v / w - 1) * 100;
    return B[x].tone === (Math.abs(d) < 0.05 ? 'flat' : !UP[x] ? 'neutral' : (d > 0) === (UP[x] > 0) ? 'good' : 'bad') && B[x].red === (x === 'acos' ? Math.round(v * 10) / 10 > 22 : x === 'tacos' && v > 20);
  }), ALL.map(x => [x, B[x].tone, B[x].red]));
  ok('…ad sales, organic share, ACoS and ROAS are judged like the rest: a good change green, a bad one red', AD.every(x => ['good', 'bad', 'flat'].includes(B[x].tone) && (B[x].tone === 'flat' || /is-(ok|bad)/.test(B[x].cls))), AD.map(x => [x, B[x].tone, B[x].cls]));
}

console.log('== 3. the small lines ==');
{
  // A line as drawn: the whole curve (the fill's own) and the line over it; n: how many steps the line has.
  const read = svg => { const p = [...svg.matchAll(/<path( class="([^"]*)")?( stroke-dasharray="[^"]*")? d="([^"]*)"/g)].map(m => ({ c: m[2] || '', dash: !!m[3], d: m[4] }));
    const steps = d => (d ? d.split(/ (?=[CL])/).length - 1 : 0), whole = (p.find(x => x.c === 'adx-a') || { d: '' }).d.replace(/ L100,32 L0,32 Z$/, ''), lines = p.filter(x => x.c !== 'adx-a');
    return { whole, paths: p.length, one: lines.length === 1 && !lines[0].c && !lines[0].dash && lines[0].d === whole, n: steps(lines[0] && lines[0].d) }; };
  const KEYS = ['organicPct', 'adSales', 'roas', 'spend', 'sales', 'tacos'];
  const at = k => { C.run(`tRangePick('${k}')`); const B = boxes(C); return Object.fromEntries(KEYS.map(x => [x, read(B[x].svg)])); };
  for (const [k, n, what] of [['30', 29, '30 days in 29 steps'], ['14', 13, '14 days in 13 steps'], ['y', 7, 'its line is the last 8 days'], ['lm', 29, '30 days in 29 steps']]) {
    const L = at(k);
    ok(`${k}: ${what}, one full line over its fill and no dots: ad sales, organic share, ROAS, ad spend, all sales, TACoS`, KEYS.every(x => L[x].one && L[x].paths === 2 && L[x].n === n), KEYS.map(x => [x, L[x].one, L[x].paths, L[x].n]));
  }
  C.run(`tSetGran('week'); $('tSpan').value = '13'; renderTrends()`);
  const W = read(boxes(C).organicPct.svg);
  ok('weeks: the last finished week, 13 to 19 Dec, is drawn like the weeks before it', W.one && W.paths === 2 && W.n >= 9, W);
  C.run(`tSetGran('day')`);
  // the Overview no longer asks how new a day is: not once, on a long range by day
  C.run(`asked = 0; const was = adsFinalTxt; adsFinalTxt = (a, z) => { asked++; return was(a, z); }; $('tSpan').value = 'custom'; $('tFrom').value = '2026-05-10'; $('tTo').value = '${YEST}'; renderTrends()`);
  const L = read(boxes(C).organicPct.svg);
  ok('226 days, one by one: one full line of 225 steps, and no day is asked whether its sales are all in', L.one && L.n === 225 && C.run('asked') === 0, [L.one, L.n, C.run('asked')]);
}

console.log('== 4. the side-by-side table, the Ad types card, own dates, figures late or missing ==');
{
  const T = () => C.els.tTypes.innerHTML, S = () => C.els.tSide.innerHTML;
  const tones = () => [...T().matchAll(/data-l="Ad sales">[\s\S]*?<\/td>/g)].map(m => (/pk-chg-(\w+)/.exec(m[0]) || [])[1]).filter(Boolean);
  const sideTone = k => (/pk-chg-(\w+)/.exec((new RegExp(`<tr data-k="${k}"[\\s\\S]*?</tr>`).exec(S()) || [''])[0]) || [])[1] || '';
  for (const k of ['y', '7', '30', 'lm']) {
    C.run(`tRangePick('${k}')`);
    ok(`${k}: Ad types: a plain table, nothing about "not final", its ad sales' changes good or bad`, /<table class="ovt">/.test(T()) && !/not final|coming in|is-late/.test(T()) && tones().length === 2 && tones().every(t => t === 'good' || t === 'bad'), [T().slice(0, 400), tones()]);
    ok('…the side-by-side table: no mark, no grey line, and ad sales, organic share and ACoS judged good or bad', !/not final|coming in|ts-late|adx-chip-soft/.test(S()) && ['adSales', 'organicPct', 'acos'].every(x => ['good', 'bad', 'flat'].includes(sideTone(x))), ['adSales', 'organicPct', 'acos'].map(sideTone));
  }
  const own = (a, z) => { C.run(`tSetGran('day'); $('tSpan').value = 'custom'; $('tFrom').value = '${a}'; $('tTo').value = '${z}'; renderTrends()`); return boxes(C); };
  ok('own dates, 8 to 14 Dec, 8 to 15 Dec, 15 to 16 Dec: nothing marked in any of them', [['2026-12-08', '2026-12-14'], ['2026-12-08', '2026-12-15'], ['2026-12-15', '2026-12-16']].every(([a, z]) => { const B = own(a, z); return ALL.every(x => !B[x].said && B[x].cls0 !== 'adx-late') && !MARK.test(S() + T()); }));
  ok('…and 15 to 16 Dec is the sum of its two days', near(boxes(C).acos.v, VAL.acos(C.sum('2026-12-15', '2026-12-16'))) && near(boxes(C).adSales.v, VAL.adSales(C.sum('2026-12-15', '2026-12-16'))), boxes(C).acos);
  const D = page({ adTo: '2026-12-20' });
  D.run(`tRangePick('7')`);
  ok('the ad figures a day late: ACoS over the days that have them, in its own colour', !boxes(D).acos.said && near(boxes(D).acos.v, VAL.acos(D.sum('2026-12-15', '2026-12-20'))) && boxes(D).acos.red === (Math.round(VAL.acos(D.sum('2026-12-15', '2026-12-20')) * 10) / 10 > 22), boxes(D).acos);
  const E = page({ adTo: '2026-12-10' });
  E.run(`tRangePick('7')`);
  const e = boxes(E);
  ok('no ad figures for these days: a dash, and nothing else said', AD.every(x => !e[x].v && !e[x].said) && /<b>—<\/b>/.test(E.els.tBoxes.innerHTML), AD.map(x => e[x]));
  ok('the ⓘ of the page says nothing about it either', !/not final|in grey|dotted/.test(C.run('PK_PAGES.trends.how')) && /Ad types adds up the days that have every brand's report, each type as Amazon counts its sales\. The mark on the ACoS line/.test(C.run('PK_PAGES.trends.how')));
  ok('no real figure, name or mark is lost: the page\'s words hold no broken markup', !/undefined|NaN|\[object/.test(strip(C.els.tBoxes.innerHTML + S() + T())));
}

console.log('== 5. the rule the other pages decide by is as it was ==');
{
  const fin = (a, z) => C.run(`adsFinalTxt('${a}', '${z}')`);
  ok('8 or more days back: "final figures"; the last week: "still coming in"; a longer range to yesterday: its newest days', fin('2026-11-14', '2026-12-13') === 'final figures' && fin('2026-12-15', YEST) === 'still coming in' && fin('2026-11-22', YEST) === 'newest days still coming in',
    [fin('2026-11-14', '2026-12-13'), fin('2026-12-15', YEST), fin('2026-11-22', YEST)]);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
