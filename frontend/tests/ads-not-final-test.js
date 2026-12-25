/* OUR OWN TEST (never touched by the sync): FIGURES THAT ARE NOT FINAL YET, on the Overview (25 Dec 2026; ads/ads-charts.js LATE and spark,
 * ads/side-by-side.js, ads/ads-cards.js), over the real files in the stand-in page of ads-audit-test.js. Every figure is made up here and
 * added up here again.
 *   1. the boxes: ACoS, organic share and ROAS in grey with "not final" on Yesterday and 7 days; "not final" in their own colours on a longer
 *      range up to yesterday; nothing said on a month that is over; TACoS, ad spend, all sales and order items never
 *   2. nothing but the look: each figure is the sum of its days and each change is what its two figures give, grey or not
 *   3. the small lines: dotted from the last final day on, the same curve as the fill under it; days, weeks, all of it, none of it
 *   4. the Ad types card says it too; a range picked by hand, ad figures a day late, no ad figures at all
 *   node tests/ads-not-final-test.js */
'use strict';
const { ads, strip, day } = require('./ads-audit-test.js');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 700) : '')); } };

/* ---------- the account: every day its own figures ---------- */
const NOW = '2026-12-22T20:00:00Z', YEST = '2026-12-21';                  // 22 Dec 2026, noon in California: final up to 14 Dec, not final from 15 Dec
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
const SOFT = ['organicPct', 'acos', 'roas'], ALL = Object.keys(VAL), PTS = ['organicPct', 'acos', 'tacos'];
const UP = { adSales: 1, sales: 1, orders: 1, clicks: 1, organicPct: 1, roas: 1, acos: -1, tacos: -1, spend: 0 };
// The boxes as they are on the page: { v, grey, red, chg, tone, chip, tip, svg }.
function boxes(C) {
  const h = C.els.tBoxes.innerHTML, out = {};
  h.split('<div class="adx-box').slice(1).forEach(x => {
    const k = (/data-k="(\w+)"/.exec(x) || [])[1], b = /<div class="adx-v"><b( class="([^"]*)")?/.exec(x) || [], c = /pk-chg pk-chg-(\w+)([^"]*)"[^>]*>([^<]*)</.exec(x) || [], s = /<span class="adx-chip( adx-chip-soft)?" title="([^"]*)">([^<]*)</.exec(x) || [];
    out[k] = { v: Number((/data-v="([\d.]+)"/.exec(x) || [])[1]), grey: b[2] === 'adx-late', red: b[2] === 'ui-neg', tone: c[1] || '', cls: (c[2] || '').trim(), chg: c[3] || '', chip: s[3] || '', soft: !!s[1], tip: s[2] || '', svg: (/<svg class="adx-spark"[\s\S]*?<\/svg>/.exec(x) || [])[0] || '', bar: /class="ac-r/.test(x) };
  });
  return out;
}
const near = (a, b) => Math.abs(a - b) < 1e-6 * Math.max(1, Math.abs(b));

console.log('== 1 and 2. the boxes: which are not final, and every figure as before ==');
// [range, its days, the days it is compared with, how new: all of it | some of it | none of it]
const RANGES = [['y', YEST, YEST, '2026-12-14', '2026-12-14', 'all'], ['7', '2026-12-15', YEST, '2026-12-08', '2026-12-14', 'all'], ['14', '2026-12-08', YEST, '2026-11-24', '2026-12-07', 'some'],
  ['30', '2026-11-22', YEST, '2026-10-23', '2026-11-21', 'some'], ['month', '2026-12-01', YEST, '2026-11-01', '2026-11-21', 'some'], ['lm', '2026-11-01', '2026-11-30', '2026-10-01', '2026-10-31', 'none']];
const C = page();
for (const [k, a, z, pa, pz, how] of RANGES) {
  C.run(`tRangePick('${k}')`);
  const B = boxes(C), A = C.sum(a, z), P = C.sum(pa, pz);
  ok(`${k}: ${how === 'all' ? 'in grey, "not final"' : how === 'some' ? '"not final", in their own colours' : 'nothing said, every sale is in'}: ACoS, organic share and ROAS, no other box`,
    ALL.every(x => B[x].grey === (how === 'all' && SOFT.includes(x)) && (B[x].chip === 'not final') === (how !== 'none' && SOFT.includes(x)) && (!B[x].grey || (!B[x].red && ['neutral', 'flat'].includes(B[x].tone) && B[x].cls === 'ui-badge'))), B);
  ok(`…ad sales say "still coming in", as before${how === 'all' ? ', and their change is grey: no good or bad until they are in' : ''}`, B.adSales.chip === (how === 'none' ? '' : 'still coming in') && !B.adSales.soft && !B.adSales.grey
    && (how !== 'all' || (['neutral', 'flat'].includes(B.adSales.tone) && B.adSales.cls === 'ui-badge')), B.adSales);
  ok('…the tip says which way it goes, and in a longer range that only its newest days are open', how === 'none' || (/still reads too high: it comes down as they arrive$/.test(B.acos.tip) && /too high: it comes down/.test(B.organicPct.tip) && /too low: it goes up/.test(B.roas.tip)
    && SOFT.concat('adSales').every(x => /^The newest days are not final yet\. /.test(B[x].tip) === (how === 'some'))), [B.acos.tip, B.organicPct.tip, B.roas.tip]);
  ok('…each figure is the sum of its days, each change what its two figures give', ALL.every(x => {
    const v = VAL[x](A), w = VAL[x](P), d = PTS.includes(x) ? v - w : (v / w - 1) * 100;
    return near(B[x].v, v) && B[x].chg === (Math.abs(d) < 0.05 ? '' : d > 0 ? '▲ ' : '▼ ') + Math.abs(d).toFixed(1) + (PTS.includes(x) ? ' pts' : '%');
  }), ALL.map(x => [x, B[x].v, VAL[x](A), B[x].chg]));
  ok('…where it is not in grey, the colours are as before: over the target red, a change good or bad', ALL.filter(x => !B[x].grey && !(x === 'adSales' && how === 'all')).every(x => {
    const v = VAL[x](A), w = VAL[x](P), d = PTS.includes(x) ? v - w : (v / w - 1) * 100;
    return B[x].tone === (Math.abs(d) < 0.05 ? 'flat' : !UP[x] ? 'neutral' : (d > 0) === (UP[x] > 0) ? 'good' : 'bad') && B[x].red === (x === 'acos' ? Math.round(v * 10) / 10 > 22 : x === 'tacos' && v > 20);
  }), ALL.map(x => [x, B[x].tone, B[x].red]));
}

console.log('== 3. the small lines ==');
{
  // A line as drawn: the whole curve (the fill's own), its solid part and its dotted part; n: how many steps each has.
  const read = svg => { const p = [...svg.matchAll(/<path( class="([^"]*)")?( stroke-dasharray="[^"]*")? d="([^"]*)"/g)].map(m => ({ c: m[2] || '', dash: !!m[3], d: m[4] }));
    const steps = d => (d ? d.split(/ (?=[CL])/).length - 1 : 0), whole = (p.find(x => x.c === 'adx-a') || { d: '' }).d.replace(/ L100,32 L0,32 Z$/, ''), solid = p.find(x => !x.c), soft = p.find(x => x.c === 'adx-soft');
    return { whole, solid: solid ? solid.d : '', soft: soft ? soft.d : '', dash: !!soft && soft.dash, n: [steps(solid && solid.d), steps(soft && soft.d)] }; };
  // the two parts, one after the other, are the whole curve, and the dots start exactly where the full line ends
  const fits = L => { const end = d => d.split(' ').pop().replace(/^[ML]/, ''); if (!L.soft) return L.solid === L.whole;
    const from = L.solid ? end(L.solid) : L.whole.split(' ')[0].slice(1); return L.dash && L.soft.startsWith('M' + from + ' ') && (L.solid || L.whole.split(' ')[0]) + L.soft.slice(('M' + from).length) === L.whole; };
  const at = k => { C.run(`tRangePick('${k}')`); const B = boxes(C); return Object.fromEntries(['organicPct', 'adSales', 'roas', 'spend', 'sales', 'tacos'].map(x => [x, read(B[x].svg)])); };
  const OPEN = ['organicPct', 'adSales', 'roas'], SHUT = ['spend', 'sales', 'tacos'];
  for (const [k, solid, soft, what] of [['30', 22, 7, 'the 23 final days in full, then 7 dotted steps'], ['14', 6, 7, '7 final days, then 7 dotted steps'], ['y', 0, 7, 'its line is the last 8 days: dotted from the one final day on'], ['lm', 29, 0, 'no dots, every sale is in']]) {
    const L = at(k);
    ok(`${k}: ${what}: ad sales, organic share, ROAS`, OPEN.every(x => L[x].n.join() === [solid, soft].join()), OPEN.map(x => L[x].n));
    ok('…ad spend, all sales and TACoS in full', SHUT.every(x => !L[x].soft && L[x].n[0] === solid + soft), SHUT.map(x => L[x].n));
    ok('…the same curve as before, only drawn in two', OPEN.concat(SHUT).every(x => L[x].whole && fits(L[x])), OPEN.map(x => L[x]));
  }
  C.run(`tSetGran('week'); $('tSpan').value = '13'; renderTrends()`);
  const W = read(boxes(C).organicPct.svg);
  ok('weeks: the last finished week, 13 to 19 Dec, has open days: its step alone is dotted', W.n[1] === 1 && W.n[0] >= 8 && fits(W), W.n);
  C.run(`tSetGran('day')`);
  // the first open day is looked for from the newest day back: a long range by day asks for the age of its last week only, not of every day
  C.run(`asked = 0; const was = adsFinalTxt; adsFinalTxt = (a, z) => { asked++; return was(a, z); }; $('tSpan').value = 'custom'; $('tFrom').value = '2026-05-10'; $('tTo').value = '${YEST}'; renderTrends()`);
  const L = read(boxes(C).organicPct.svg);
  ok('226 days, one by one: the last 7 steps dotted, and the days are not all asked about', L.n.join() === '218,7' && fits(L) && C.run('asked') < 60, [L.n, C.run('asked')]);
}

console.log('== 4. the Ad types card, own dates, figures late or missing ==');
{
  const T = () => C.els.tTypes.innerHTML;
  C.run(`tRangePick('y')`);
  const tones = () => [...T().matchAll(/data-l="Ad sales">[\s\S]*?<\/td>/g)].map(m => (/pk-chg-(\w+)/.exec(m[0]) || [])[1]).filter(Boolean);
  ok('Yesterday: "ACoS not final", the ACoS column in grey', /<table class="ovt is-late">/.test(T()) && / · ACoS not final<\/small>/.test(T()), T().slice(0, 400));
  ok('…the change of its ad sales is grey too', tones().length === 2 && tones().every(t => t === 'neutral' || t === 'flat'), tones());
  C.run(`tRangePick('30')`);
  ok('30 days: said, in its colours', /<table class="ovt">/.test(T()) && / · ACoS not final<\/small>/.test(T()) && tones().length === 2 && tones().every(t => t === 'good' || t === 'bad'), [T().slice(0, 400), tones()]);
  C.run(`tRangePick('lm')`);
  ok('last month: not said', /<table class="ovt">/.test(T()) && !/not final/.test(T()), T().slice(0, 400));
  const own = (a, z) => { C.run(`tSetGran('day'); $('tSpan').value = 'custom'; $('tFrom').value = '${a}'; $('tTo').value = '${z}'; renderTrends()`); return boxes(C); };
  ok('own dates, 8 to 14 Dec: 14 Dec is 8 days ago, so all is final', !own('2026-12-08', '2026-12-14').acos.chip && !boxes(C).acos.grey);
  ok('…8 to 15 Dec: "not final"; 15 to 16 Dec: in grey', own('2026-12-08', '2026-12-15').acos.chip === 'not final' && !boxes(C).acos.grey && own('2026-12-15', '2026-12-16').acos.grey);
  const D = page({ adTo: '2026-12-20' });
  D.run(`tRangePick('7')`);
  ok('the ad figures a day late: grey still, over the days that have them', boxes(D).acos.grey && near(boxes(D).acos.v, VAL.acos(D.sum('2026-12-15', '2026-12-20'))), boxes(D).acos);
  const E = page({ adTo: '2026-12-10' });
  E.run(`tRangePick('7')`);
  const e = boxes(E);
  ok('no ad figures for these days: a dash, and nothing about "not final"', SOFT.every(x => !e[x].v && !e[x].chip && !e[x].grey) && /<b>—<\/b>/.test(E.els.tBoxes.innerHTML), SOFT.map(x => e[x]));
  ok('the ⓘ of the page says what the grey means', /in grey while all the days picked are from the last week/.test(C.run('PK_PAGES.trends.how')));
  ok('no real figure, name or mark is lost: the page\'s words hold no broken markup', !/undefined|NaN|\[object/.test(strip(C.els.tBoxes.innerHTML + C.els.tSide.innerHTML + T())));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
