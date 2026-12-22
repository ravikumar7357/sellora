/* OUR OWN TEST (never touched by the sync): THE DATES ON THE ADVERTISING PAGES (PR 2 of the 22 Dec 2026 plan), over the real files in the
 * stand-in page of ads-audit-test.js. Every date below is written out by hand; every figure is added up here again, from the made-up days.
 *   (and the words beside the date buttons, ads/ads-dates.js: the days on screen, what they are compared with, "still coming in")
 *   1. Overview: every range ends yesterday (today's few hours are in no figure), and the coloured change compares the whole
 *      range with the same number of days before it: the dates in its caption, and the sum of both, for sales, ad spend, ACoS
 *      and sessions
 *   2. This month on the Overview: its 1st to yesterday against the same days of last month; the 1st itself; month ends
 *   3. ad figures or sessions a day late: compared over the days they have, on both sides; too little history: no change, said
 *   4. Product Performance: opens on 7 days to yesterday; This month; the ads a day late; a month's short last column; the choices
 *      remembered from before
 *   5. the dates of one card never cover another ("What moved"): the rule that hid and floated every card's header is gone
 *   node tests/sellora-ads-dates-test.js */
'use strict';
const fs = require('fs'), path = require('path');
const { ads, strip, day } = require('./ads-audit-test.js');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 600) : '')); } };
const FRONT = path.join(__dirname, '..');

/* ---------- the account: every day its own figures, so a wrong day always shows ---------- */
const NOW = '2026-12-22T20:00:00Z';                       // 22 Dec 2026, noon in California: a Tuesday
const rnd = (d, k) => { let h = 2166136261; for (const c of d + k) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return (h >>> 0) % 1000 / 1000; };
const SLOT = { sales: 0, clicks: 4, spend: 5, adSales: 7 };
function dayOf(b, d) {
  const m = b === 'SP' ? 1 : 0.3, sales = Math.round(m * (20000 + 20000 * rnd(d, b + 's'))), spend = Math.round(m * (2000 + 3000 * rnd(d, b + 'a')));
  return [sales, Math.round(sales / 25), Math.round(sales / 28), spend * 90, spend * 2, spend, Math.round(spend / 40), Math.round(spend * (2 + 2 * rnd(d, b + 'x')))];
}
function account(C, o) {
  o = Object.assign({ from: '2026-01-01', today: '2026-12-22', adFrom: '2026-05-01', adTo: '2026-12-21' }, o);
  const d = { SP: {}, CPC: {} }, biz = { SP: {}, CPC: {} };
  for (let x = o.from; x <= o.today; x = day(x, 1)) ['SP', 'CPC'].forEach(b => {
    const v = dayOf(b, x), ad = x >= o.adFrom && x <= o.adTo;
    d[b][x] = v.map((n, i) => (i >= 3 && !ad ? 0 : x === o.today ? Math.round(n / 5) : n));       // today: a few hours so far
    if (x < o.today) biz[b][x] = [v[0], v[1], v[2], x <= (o.sessTo || '2026-12-21') ? Math.round(v[0] / 9) : 0];
  });
  C.run(`TREND = { d: ${JSON.stringify(d)}, at: '2026-12-22 06:10', adAt: '', adFrom: '${o.adFrom}', adTo: '${o.adTo}', pending: [], adDone: {} }; T_MATCH = { biz: { at: '', d: ${JSON.stringify(biz)} }, ads: null };`);
  return (from, to, k) => { let t = 0; for (let x = from; x <= to; x = day(x, 1)) t += d.SP[x][SLOT[k]] + d.CPC[x][SLOT[k]]; return t; };
}
const sessOf = (from, to) => { let t = 0; for (let x = from; x <= to; x = day(x, 1)) t += ['SP', 'CPC'].reduce((s, b) => s + Math.round(dayOf(b, x)[0] / 9), 0); return t; };
// One box of the Overview: its figure, its change (signed) and the line under it.
function box(C, k) {
  const h = C.els.tBoxes.innerHTML, at = k === 'sessions' ? h.indexOf('adx-static') : h.indexOf(`data-k="${k}"`), one = h.slice(at, h.indexOf('adx-spark', at));
  const p = />([▲▼]?) ?([\d.]+)(%| pts)<\/span>/.exec(one.slice(one.indexOf('adx-v')));
  return { v: Number((/data-v="([\d.]+)"/.exec(one) || [])[1]), txt: strip((/<div class="adx-v"><b[^>]*>([\s\S]*?)<\/b>/.exec(one) || [])[1] || ''), chg: p ? (p[1] === '▼' ? -1 : 1) * Number(p[2]) : null, tip: (/pk-chg[^>]*title="([^"]*)"/.exec(one) || [])[1] || '',
    cap: strip((/<div class="adx-note"[^>]*>([\s\S]*?)<\/div>/.exec(one) || [])[1] || '') };
}
const near = (a, b) => a != null && Math.abs(a - b) < 0.06;
const pct = (a, b) => (a / b - 1) * 100;

console.log('== 1. Overview: every range ends yesterday, and its change is the whole range\'s ==');
{
  const C = ads({ now: NOW, vals: { tSpan: '1' } }), sum = account(C);
  // the range, its days, the days it is compared with, and the caption
  const WANT = [
    ['y', '2026-12-21', '2026-12-21', '2026-12-14', '2026-12-14', 'vs Mon 14 Dec'],
    ['7', '2026-12-15', '2026-12-21', '2026-12-08', '2026-12-14', 'vs 8 Dec – 14 Dec'],
    ['14', '2026-12-08', '2026-12-21', '2026-11-24', '2026-12-07', 'vs 24 Nov – 7 Dec'],
    ['30', '2026-11-22', '2026-12-21', '2026-10-23', '2026-11-21', 'vs 23 Oct – 21 Nov'],
    ['60', '2026-10-23', '2026-12-21', '2026-08-24', '2026-10-22', 'vs 24 Aug – 22 Oct'],
    ['lw', '2026-12-13', '2026-12-19', '2026-12-06', '2026-12-12', 'vs 6 Dec – 12 Dec'],
    ['month', '2026-12-01', '2026-12-21', '2026-11-01', '2026-11-21', 'vs 1 Nov – 21 Nov'],
    ['13w', '2026-09-27', '2026-12-21', '2026-06-28', '2026-09-21', 'vs 28 Jun – 21 Sep'],
    ['lm', '2026-11-01', '2026-11-30', '2026-10-01', '2026-10-31', 'vs 1 Oct – 31 Oct'],
  ];
  const WORDS = { y: 'Mon 21 Dec compared with Mon 14 Dec', 7: '15 to 21 Dec compared with 8 to 14 Dec', 14: '8 to 21 Dec compared with 24 Nov to 7 Dec', 30: '22 Nov to 21 Dec compared with 23 Oct to 21 Nov', 60: '23 Oct to 21 Dec compared with 24 Aug to 22 Oct',
    lw: '13 to 19 Dec compared with 6 to 12 Dec', month: '1 to 21 Dec compared with 1 to 21 Nov', '13w': '27 Sep to 21 Dec compared with 28 Jun to 21 Sep', lm: '1 to 30 Nov compared with 1 to 31 Oct' };
  const LATE = k => (k === 'lm' ? '' : 'still coming in'), WHOLE = ['y', '7'];   // in the longer ranges only the newest days are: the tip says it
  const late = (X, b) => { const h = X.els.tBoxes.innerHTML, at = h.indexOf(`data-k="${b}"`), one = h.slice(at, h.indexOf('adx-spark', at)); return (/adx-chip"[^>]*>([^<]*coming in)</.exec(one) || [])[1] || ''; };
  for (const [k, a, z, pa, pz, cap] of WANT) {
    C.run(`tRangePick('${k}')`);
    const s = box(C, 'sales'), sp = box(C, 'spend'), ac = box(C, 'acos'), se = box(C, 'sessions');
    const acos = (f, t) => sum(f, t, 'spend') / sum(f, t, 'adSales') * 100;
    ok(`${k}: ${a} to ${z}: sales and ad spend are those days' alone (today is in neither)`, C.run('tRangeKey()') === k && s.v === sum(a, z, 'sales') && sp.v === sum(a, z, 'spend'), { s, want: sum(a, z, 'sales'), sp, wantSp: sum(a, z, 'spend') });
    ok(`…each change is that whole range against ${pa} to ${pz}: sales, ad spend, ACoS in points, sessions`, near(s.chg, pct(sum(a, z, 'sales'), sum(pa, pz, 'sales'))) && near(sp.chg, pct(sum(a, z, 'spend'), sum(pa, pz, 'spend')))
      && near(ac.chg, acos(a, z) - acos(pa, pz)) && near(se.chg, pct(sessOf(a, z), sessOf(pa, pz))), { s: s.chg, wS: pct(sum(a, z, 'sales'), sum(pa, pz, 'sales')), sp: sp.chg, ac: ac.chg, se: se.chg });
    ok(`…and every box says so: "${cap}"`, [s, sp, ac, se].every(b => b.cap === cap), [s.cap, sp.cap, ac.cap, se.cap]);
    ok(`…and the words beside the buttons: "${WORDS[k]}"`, strip(C.els.tWhen.innerHTML) === WORDS[k] && C.els.tWhen.innerHTML.startsWith('<b>'), C.els.tWhen.innerHTML);
    ok(`…ad sales ${LATE(k) ? `marked "${LATE(k)}" (Amazon adds sales to a click for about a week)` : 'not marked: every sale of last month is in'}, and no other box`, late(C, 'adSales') === LATE(k) && ['sales', 'spend', 'acos'].every(b => !late(C, b))
      && /The newest days are not final yet/.test(C.els.tBoxes.innerHTML) === (!!LATE(k) && !WHOLE.includes(k)), late(C, 'adSales'));
  }
  const chips = [...C.els.tRangeSeg.innerHTML.matchAll(/data-trange="(\w+)"[^>]*>([^<]+)<small[^>]*>([^<]*)</g)].map(m => m.slice(1).join(' | '));
  ok('the buttons carry the same days', chips.join('\n') === ['y | Yesterday | Mon 21 Dec', '7 | 7 days | calendar 15 Dec–21 Dec', '14 | 14 days | calendar 8 Dec–21 Dec', '30 | 30 days | calendar 22 Nov–21 Dec', '60 | 60 days | calendar 23 Oct–21 Dec',
    'lw | Last full week | calendar 13 Dec–19 Dec', 'month | This month | calendar 1 Dec–21 Dec', '13w | 13 weeks | calendar 27 Sep–21 Dec', 'lm | Last month | calendar 1 Nov–30 Nov'].join('\n'), chips);
  const meta = () => strip(C.els.tBoxes.innerHTML.slice(0, C.els.tBoxes.innerHTML.indexOf('adx-boxes')));
  C.run(`tRangePick('30')`);
  ok('the line above the boxes names both stretches', meta().includes('the coloured change is this range against the one just before it (22 Nov – 21 Dec against 23 Oct – 21 Nov)'), meta());
  C.run(`tRangePick('y')`);
  ok('…Yesterday: still the same day last week', meta().includes('the coloured change is against the same day last week (Mon 21 Dec against Mon 14 Dec)'), meta());
  ok('no column for today in the table, whatever the range', ['7', '30', 'month'].every(k => { C.run(`tRangePick('${k}')`); return C.run('tSeries().keys').slice(-1)[0] === '2026-12-21'; }));
  // Weeks, months and quarters picked by hand
  C.run(`tSetGran('month'); $('tSpan').value = '3'; renderTrends()`);
  let s = box(C, 'sales');
  ok('Last 3 months: 1 Oct to yesterday against 1 Jul to 21 Sep, the same days of the three months before', s.v === sum('2026-10-01', '2026-12-21', 'sales') && s.cap === 'vs 1 Jul – 21 Sep' && near(s.chg, pct(sum('2026-10-01', '2026-12-21', 'sales'), sum('2026-07-01', '2026-09-21', 'sales'))), s);
  C.run(`tSetGran('day'); $('tSpan').value = 'custom'; $('tFrom').value = '2026-12-01'; $('tTo').value = '2026-12-10'; renderTrends()`);
  s = box(C, 'sales');
  ok('Custom dates, 1 to 10 Dec: against the 10 days before, 21 to 30 Nov', s.v === sum('2026-12-01', '2026-12-10', 'sales') && s.cap === 'vs 21 Nov – 30 Nov' && near(s.chg, pct(s.v, sum('2026-11-21', '2026-11-30', 'sales'))), s);
  C.run(`$('tTo').value = '2026-12-22'; renderTrends()`);
  ok('…today typed as the last day: yesterday', box(C, 'sales').v === sum('2026-12-01', '2026-12-21', 'sales') && strip(C.els.tWhen.innerHTML) === '1 to 21 Dec compared with 10 to 30 Nov', C.els.tWhen.innerHTML);
  ok('Last month is the Overview\'s own: picking it leaves the other Ads pages on theirs', (() => { C.sessionStorage = (m => ({ getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = v; }, removeItem: k => { delete m[k]; } }))({}); C.run(`tRangePick('30')`); const a = C.run('pkRangeGet()'); C.run(`tRangePick('lm')`); return a === '30' && C.run('pkRangeGet()') === ''; })());
  ok('the ranges on view: Yesterday, 7, 14, 30 days, This month; behind More, in order: Last full week, Last month, 60 days, 13 weeks', (() => { const b = [...C.els.tRangeSeg.innerHTML.matchAll(/data-trange="(\w+)"( data-more="(\d)")?/g)]; return b.filter(m => !m[3]).map(m => m[1]).join() === 'y,7,14,30,month' && b.filter(m => m[3]).sort((x, y) => x[3] - y[3]).map(m => m[1]).join() === 'lw,lm,60,13w'; })());
  C.run(`$('tFrom').value = ''; $('tTo').value = ''; tDatesFill($('tFrom'), $('tTo'))`);
  ok('…and the date boxes offer no later day', C.els.tTo.max === '2026-12-21' && C.els.tTo.value === '2026-12-21', [C.els.tTo.max, C.els.tTo.value]);
}

console.log('== 2. This month ==');
{
  const C = ads({ now: '2026-12-01T20:00:00Z', vals: { tSpan: '1' } });
  account(C, { today: '2026-12-01', adTo: '2026-11-30', sessTo: '2026-11-30' });
  C.run(`tRangePick('7')`);
  const b = (/<button[^>]*>This month<small>([^<]*)<\/small><\/button>/.exec(C.els.tRangeSeg.innerHTML) || []);
  ok('on the 1st no day of the month is over: the button waits, saying why', /disabled/.test(b[0] || '') && b[1] === 'from tomorrow' && /today is the 1st/.test(b[0]), b[0]);
  ok('…and cannot be picked; the range stays', C.run(`tRangePick('month'); tRangeKey()`) === '7');
  C.run(`$('tSpan').value = 'mtd'; renderTrends()`);
  ok('…a page left on This month over the turn of the month shows Yesterday', C.run('tRangeKey()') === 'y' && C.run('tSeries().keys').join() === '2026-11-30');
  C.run(`T_WAIT = true; tRangePick('y')`);
  ok('while the figures are still loading, the words already name the days that were picked, never older ones', strip(C.els.tWhen.innerHTML) === 'Mon 30 Nov compared with Mon 23 Nov', C.els.tWhen.innerHTML);
  C.run('T_WAIT = false');
  const D = ads({ now: '2026-12-02T20:00:00Z', vals: { tSpan: '1' } });
  account(D, { today: '2026-12-02', adTo: '2026-12-01', sessTo: '2026-12-01' });
  D.run(`tRangePick('month')`);
  ok('on the 2nd: one day, against 1 Nov, and it is still "This month"', D.run('tSeries().keys').join() === '2026-12-01' && box(D, 'sales').cap === 'vs Sun 1 Nov' && D.run('tRangeKey()') === 'month', box(D, 'sales'));
  ok('the same day n months before never passes a shorter month\'s end, and a month\'s last day stays the last day', D.run(`[tMonthsBack('2027-03-30', 1), tMonthsBack('2027-03-31', 1), tMonthsBack('2026-11-30', 1), tMonthsBack('2027-01-15', 1), tMonthsBack('2026-12-21', 3)].join(' ')`)
    === '2027-02-28 2027-02-28 2026-10-31 2026-12-15 2026-09-21');
}

console.log('== 3. figures that come late, and too little history ==');
{
  const C = ads({ now: NOW, vals: { tSpan: '1' } }), sum = account(C, { adTo: '2026-12-20', sessTo: '2026-12-20' });
  C.run(`tRangePick('7')`);
  const s = box(C, 'sales'), a = box(C, 'spend'), e = box(C, 'sessions');
  ok('the ad figures stop a day early: spend is 6 days\', compared with 6 days (15–20 Dec against 8–13 Dec); sales keep all 7', a.v === sum('2026-12-15', '2026-12-20', 'spend') && near(a.chg, pct(a.v, sum('2026-12-08', '2026-12-13', 'spend'))) && a.cap === 'vs 8 Dec – 13 Dec'
    && s.cap === 'vs 8 Dec – 14 Dec' && near(s.chg, pct(sum('2026-12-15', '2026-12-21', 'sales'), sum('2026-12-08', '2026-12-14', 'sales'))), { a, s });
  ok('…the change\'s tip names its own days', a.tip === '15 Dec – 20 Dec against 8 Dec – 13 Dec', a.tip);
  ok('the sessions a day late: the same rule', near(e.chg, pct(sessOf('2026-12-15', '2026-12-20'), sessOf('2026-12-08', '2026-12-13'))), e);
  const D = ads({ now: NOW, vals: { tSpan: '1' } }), sumD = account(D, { from: '2026-11-15', adFrom: '2026-11-15' });
  D.run(`tRangePick('30')`);
  const b = box(D, 'sales');
  ok('…and the words beside the buttons name no days to compare with', strip(D.els.tWhen.innerHTML) === '22 Nov to 21 Dec', D.els.tWhen.innerHTML);
  ok('only part of the days before are held: no change at all, and the page says why', b.chg === null && b.cap === 'last 30 days' && /no coloured change: the days before this range are not all held/.test(strip(D.els.tBoxes.innerHTML)), b);
  D.run(`tRangePick('14')`);
  ok('…14 days, whose days before are held: compared', near(box(D, 'sales').chg, pct(sumD('2026-12-08', '2026-12-21', 'sales'), sumD('2026-11-24', '2026-12-07', 'sales'))) && box(D, 'sales').cap === 'vs 24 Nov – 7 Dec', box(D, 'sales'));
  const E = ads({ now: NOW, vals: { tSpan: '1' } });
  account(E, { adFrom: '2026-12-01' });
  E.run(`tRangePick('14')`);
  ok('ad figures held from 1 Dec only: sales have a change, the ad figures none', box(E, 'sales').chg !== null && box(E, 'spend').chg === null && box(E, 'acos').chg === null, [box(E, 'sales'), box(E, 'spend')]);
}

console.log('== 4. Product Performance ==');
{
  const DAYS = (adTo, today) => {
    const mk = (a, k) => { const o = {}; for (let x = '2026-10-01'; x < today; x = day(x, 1)) { const rev = Math.round(k * (100 + 100 * rnd(x, a))), spend = Math.round(rev / 5 * (0.5 + rnd(x, a + 'q'))), ad = x <= adTo;
      o[x] = Object.assign({ u: Math.round(rev / 10), rev }, ad ? { spend, adSales: spend * 3, clicks: spend * 2, adOrders: 2 } : {}); } return { days: o }; };
    return { B0AAA00001: mk('a', 5), B0BBB00001: mk('b', 2) };
  };
  const page = (now, today, adTo, store) => {
    const C = ads({ now, store, vals: { wBrand: 'ALL', wView: 'asin', wMetric: 'sales', wWeeks: '13', wFilter: '' } }), rows = DAYS(adTo, today);
    C.run(`HEALTH = { SP: { rows: [{ asin: 'B0AAA00001', sku: 'A-1', title: 'Runner' }] }, CPC: { rows: [{ asin: 'B0BBB00001', sku: 'B-1', title: 'Napkins' }] } }; W_TITLES = null; PX_LOOK = null; PX_KIND = null;`);
    const wk = {}; C.run('wWeeksList(13)').forEach(w => { wk[w] = { u: 10, rev: 100, spend: 10, adSales: 30, clicks: 5, adOrders: 1, sessions: 50 }; });
    C.run(`WEEKLY.weeks = Object.keys(${JSON.stringify(wk)}); WEEKLY.rows = { B0AAA00001: { brand: 'SP', weeks: ${JSON.stringify(wk)} }, B0BBB00001: { brand: 'CPC', weeks: ${JSON.stringify(wk)} } }; WEEKLY.at = '2026-12-22 06:10'; WEEKLY.adAt = '2026-12-22 07:20';
      WDAY = { from: '2026-10-01', at: '2026-12-22 06:15', rows: ${JSON.stringify(rows)} }; PXN = { wk: {}, day: {}, acct: {}, miss: [], cov: { oWk: '', oDay: '', ad: '2026-10-01' }, oAt: '', run: 1 }; PX_MEMO = new Map(); T_MATCH = { biz: null, ads: null }; pxRender();`);
    const sum = (a, f, t, k) => { let n = 0; for (let x = f; x <= t; x = day(x, 1)) n += (rows[a].days[x] || {})[k] || 0; return n; };
    return { C, sum, rows, st: a => JSON.parse(C.run(`JSON.stringify((() => { const e = pxCtx().found.find(x => x.asins.includes('${a}')); return { rev: e.st.rev, spend: e.st.spend, acos: e.st.acos, vp: e.st.vp, vpSp: e.st.vpSp, vpAc: e.st.vpAc, lo: pxCtx().span.lo, hi: pxCtx().span.hi }; })())`)),
      html: () => C.els.panePpcn.innerHTML };
  };
  const P = page(NOW, '2026-12-22', '2026-12-21'), A = 'B0AAA00001';
  let s = P.st(A);
  ok('it opens on 7 days, 15 to 21 Dec: the 7 days to yesterday', P.C.run('PX.dkey') === 'd7' && s.lo === '2026-12-15' && s.hi === '2026-12-21' && s.rev === P.sum(A, '2026-12-15', '2026-12-21', 'rev'), s);
  const chips = [...P.html().matchAll(/class="px-dchip" data-pxdk="(\w+)" data-pxdays="([^"]*)"[^>]*>([^<]*)</g)].map(m => `${m[3]} | ${m[2]}`);
  ok('its buttons, each with its days: every range but Today and the whole weeks ends yesterday; no "Last 7 complete days" beside "7 days"', chips.join('\n') === ['Today | 22 Dec', 'Yesterday | 21 Dec', '7 days | 15–21 Dec', '14 days | 8–21 Dec', '30 days | 22 Nov–21 Dec', 'Last full week | 13–19 Dec', 'Last 4 weeks | 22 Nov–19 Dec', '13 weeks | 20 Sep–19 Dec', 'This month | 1–21 Dec', 'Last month | 1–30 Nov'].join('\n'), chips);
  P.C.run(`PX.dkey = 'month'; pxRender()`);
  s = P.st(A);
  ok('This month: 1 to 21 Dec, against 1 to 21 Nov (it had nothing to compare with while it held today)', s.lo === '2026-12-01' && s.hi === '2026-12-21' && near(s.vp, pct(P.sum(A, '2026-12-01', '2026-12-21', 'rev'), P.sum(A, '2026-11-01', '2026-11-21', 'rev')))
    && /px-rlabel"><b>1 to 21 Dec<\/b> compared with 1 to 21 Nov</.test(P.html()), [s, (/px-rlabel">[\s\S]{0,90}/.exec(P.html()) || [])[0]]);
  P.C.run(`PX.dkey = 'yest'; pxRender()`);
  s = P.st(A);
  ok('Yesterday: against the same day last week, Mon 21 Dec against Mon 14 Dec, as on the Overview', near(s.vp, pct(P.sum(A, '2026-12-21', '2026-12-21', 'rev'), P.sum(A, '2026-12-14', '2026-12-14', 'rev'))) && /px-rlabel"><b>Mon 21 Dec<\/b> compared with Mon 14 Dec</.test(P.html()), [s, (/px-rlabel">[\s\S]{0,90}/.exec(P.html()) || [])[0]]);
  P.C.run(`WDAY.from = '2026-11-08'; PX.dkey = 'd30'; pxRender()`);
  ok('30 days when the 30 before are no longer kept day by day (the page holds about 45): no change, and the page says why', P.st(A).vp == null && /<b>22 Nov to 21 Dec<\/b>, nothing to compare with: the days before 8 Nov are not kept day by day</.test(P.html()), (/px-rlabel">[\s\S]{0,160}/.exec(P.html()) || [])[0]);
  P.C.run(`WDAY.from = '2026-10-01'; WEEKLY.weeks.push('2026-09-20'); Object.values(WEEKLY.rows).forEach(r => { r.weeks['2026-09-20'] = Object.assign({}, r.weeks['2026-09-27']); }); PX_SALEWK = null; PX.dkey = 'w13'; pxRender()`);
  s = P.st(A);
  ok('13 weeks: whole Sunday–Saturday weeks to last Saturday, 20 Sep to 19 Dec, from the weekly figures', s.lo === '2026-09-20' && s.hi === '2026-12-19' && s.rev === 1300, s);
  P.C.run(`PX.dkey = 'd30'; pxRender()`);
  s = P.st(A);
  ok('30 days: against the 30 days before, sales, spend and ACoS alike', near(s.vp, pct(P.sum(A, '2026-11-22', '2026-12-21', 'rev'), P.sum(A, '2026-10-23', '2026-11-21', 'rev'))) && near(s.vpSp, pct(P.sum(A, '2026-11-22', '2026-12-21', 'spend'), P.sum(A, '2026-10-23', '2026-11-21', 'spend'))), s);
  // the ad report a day behind
  const Q = page(NOW, '2026-12-22', '2026-12-20');
  s = Q.st(A);
  const ac = (f, t) => Q.sum(A, f, t, 'spend') / Q.sum(A, f, t, 'adSales') * 100;
  ok('the ad report a day behind: 6 days of spend against 6 days (15–20 against 8–13 Dec), not against 7; sales keep 7 against 7', near(s.vpSp, pct(Q.sum(A, '2026-12-15', '2026-12-20', 'spend'), Q.sum(A, '2026-12-08', '2026-12-13', 'spend')))
    && near(s.vpAc, ac('2026-12-15', '2026-12-20') - ac('2026-12-08', '2026-12-13')) && near(s.vp, pct(Q.sum(A, '2026-12-15', '2026-12-21', 'rev'), Q.sum(A, '2026-12-08', '2026-12-14', 'rev'))), s);
  // Columns by date: the last week of a month so far has fewer days
  P.C.run(`PX.mode = 'cols'; PX.metric = 'rev'; PX.pc = { n: 4, len: 7, end: '', preset: 'month' }; pxRender()`);
  const cols = JSON.parse(P.C.run('JSON.stringify(pxCtx().cols.map(c => c.lo + ".." + c.hi))'));
  ok('Columns by date, This month: the weeks of the month to yesterday', cols.join() === '2026-12-01..2026-12-07,2026-12-08..2026-12-14,2026-12-15..2026-12-21', cols);
  const R = page('2026-12-24T20:00:00Z', '2026-12-24', '2026-12-23');
  R.C.run(`PX.mode = 'cols'; PX.metric = 'rev'; PX.pc = { n: 4, len: 7, end: '', preset: 'month' }; pxRender()`);
  const chg = R.C.run(`(() => { const x = pxCtx(), e = x.found.find(z => z.asins.includes('${A}')); return pxChange(e, x).v; })()`);
  ok('…on 24 Dec its last column is 22–23 Dec: the change is the last whole week\'s, 15–21 against 8–14 Dec, never 2 days against 7', near(chg, pct(R.sum(A, '2026-12-15', '2026-12-21', 'rev'), R.sum(A, '2026-12-08', '2026-12-14', 'rev'))), chg);
  // the 1st, and choices remembered from before
  const F = page('2026-12-01T20:00:00Z', '2026-12-01', '2026-11-30');
  F.C.run(`PX.dkey = 'month'; pxRender()`);
  ok('on the 1st: This month waits, and the page shows 7 days', F.C.run('PX.dkey') === 'd7' && /<button class="px-dchip" disabled title="Today is the 1st[^"]*">This month<\/button>/.test(F.html()), F.C.run('PX.dkey'));
  F.C.run(`PX.mode = 'cols'; PX.pc = { n: 4, len: 7, end: '', preset: 'month' }; pxRender()`);
  ok('…Columns by date: last month\'s weeks', JSON.parse(F.C.run('JSON.stringify(pxCtx().cols.map(c => c.lo))')).join() === '2026-11-01,2026-11-08,2026-11-15,2026-11-22,2026-11-29');
  const key = P.C.run('PX_KEY'), kept = d => page(NOW, '2026-12-22', '2026-12-21', { [key]: JSON.stringify({ dkey: d, c7: 1 }) }).C.run('PX.dkey');
  ok('remembered from before: "Last 7 complete days", Today, Yesterday and custom dates open on 7 days; 30 days and This month stay', ['c7', 'today', 'yest', 'custom'].every(d => kept(d) === 'd7') && kept('d30') === 'd30' && kept('month') === 'month', ['c7', 'today', 'yest', 'custom', 'd30', 'month'].map(kept));
  P.C.run(`PX.mode = 'range'; PX.dkey = 'd7'; PX.pop = 'date'; PX.draft = { lo: '2026-12-01', hi: '2026-12-10' }; pxRender()`);
  ok('Custom: the date boxes offer no day after yesterday', /id="pxTo" max="2026-12-21"/.test(P.html()) && /id="pxFrom" max="2026-12-21"/.test(P.html()));
}

console.log('== 5. one card\'s dates never cover another ==');
{
  const css = fs.readFileSync(path.join(FRONT, 'runtime', 'ppc-layout.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, ''), js = fs.readFileSync(path.join(FRONT, 'runtime', 'ppc-layout.js'), 'utf8');
  ok('no rule hides or floats a card\'s header by .px-hbar alone ("What moved" has one too)', !/\.px-card\.px-flush>\.px-hbar/.test(css) && !/\.px-hbar\{[^}]*position:fixed/.test(css));
  ok('only the table\'s own row of dates goes into the bar', /q\('\.px-tcard > \.px-hbar', pane\)/.test(js) && /px-alerts/.test(fs.readFileSync(path.join(FRONT, 'src', 'app', 'ads', 'ppc-new.js'), 'utf8')));
  ok('no date pop-up is left in the layout: the ranges are buttons in a row that wraps', !/sx-date-pop|sx-date-btn|sx-pxd/.test(css + js) && /\.sx-dates\{display:flex;flex-wrap:wrap/.test(css));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
