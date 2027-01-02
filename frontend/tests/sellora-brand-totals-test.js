/* PRODUCT PERFORMANCE: A WHOLE BRAND'S TOTALS ARE AMAZON'S, DAY BY DAY (2 Jan 2027). node tests/sellora-brand-totals-test.js
 * The All products row and the six boxes took the products' sheets for every day Seller Central had not published yet, for both brands as
 * soon as one was late, and for the whole 13 weeks while last Saturday was not published. Over the real files (ads-audit-test.js's sandbox)
 * with made-up figures, one product a brand:
 *   1. the newest days     2. both brands, one of them late     3. 13 weeks on a Sunday     4. one parent     5. a day nobody has
 *   6. the ad ratios over the same days                         7. the words behind the (i) */
'use strict';
const { ads } = require('./ads-audit-test.js');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('  PASS ' + n); } else { fail++; console.log('  FAIL ' + n + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 500) : '')); } };
const near = (n, got, want) => ok(n, got != null && Math.abs(got - want) < 0.01, { got, want });
const shift = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const span = (a, b) => { const o = []; for (let d = a; d <= b; d = shift(d, 1)) o.push(d); return o; };
const strip = h => String(h).replace(/<[^>]+>/g, '').replace(/’/g, "'");

// Products: $300 and 10 units a day for Ridhi (two parents: 200 + 100), $150 and 5 for CPC. Amazon counts a little more: 310 / 11 and 155 / 6.
const A = { SP: ['B0AAA00001', 'B0AAA00002'], CPC: ['B0CCC00001'] }, PAR = { B0AAA00001: 'B0AAAPAR01', B0AAA00002: 'B0AAAPAR02', B0CCC00001: 'B0CCCPAR01' };
const REV = { B0AAA00001: 200, B0AAA00002: 100, B0CCC00001: 150 };
function page(now, { sheetTo, bizTo, liveTo, adsTo }) {
  const C = ads({ now, vals: { wBrand: 'ALL', wView: 'asin', wMetric: 'sales', wWeeks: '13', wFilter: '' } });
  const today = C.run('sdToday()'), from = shift(today, -40), rows = b => A[b].map(a => ({ asin: a, sku: 'S' + a, title: 'Table runner ' + a, parent: PAR[a] }));
  const weeks = C.run('wWeeksList(16)'), wk = {}, dd = {}, daily = { SP: {}, CPC: {} }, biz = { SP: {}, CPC: {} }, adm = { SP: {}, CPC: {} }, live = { SP: { amazon: {} }, CPC: { amazon: {} } };
  ['SP', 'CPC'].forEach(b => {
    A[b].forEach(a => {
      wk[a] = { brand: b, weeks: Object.fromEntries(weeks.map(w => [w, { u: REV[a] / 30 * 7, rev: REV[a] * 7, spend: 70, adSales: 210, clicks: 70, adOrders: 7 }])) };
      dd[a] = { days: {} };
      span(from, adsTo).forEach(d => { dd[a].days[d] = { u: d <= sheetTo[b] ? REV[a] / 30 : 0, rev: d <= sheetTo[b] ? REV[a] : 0, spend: 10, adSales: 33, clicks: 10, adOrders: 1 }; });
    });
    const sum = A[b].reduce((t, a) => t + REV[a], 0);
    span(shift(today, -120), sheetTo[b]).forEach(d => { daily[b][d] = [sum, sum / 30, sum / 30 - 1]; });
    span(shift(today, -120), bizTo[b]).forEach(d => { biz[b][d] = b === 'SP' ? [310, 11, 11, 900, 1200] : [155, 6, 6, 400, 500]; });
    span(shift(today, -9), liveTo[b]).forEach(d => { live[b].amazon[d] = b === 'SP' ? [305, 11, 9] : [152, 6, 5]; });
    span(from, adsTo).forEach(d => { adm[b][d] = { sp: [1000, 10, 25, 75, 3, 76, 3, 78, 3, 25] }; });
  });
  C.run(`HEALTH = { SP: { rows: ${JSON.stringify(rows('SP'))} }, CPC: { rows: ${JSON.stringify(rows('CPC'))} } }; W_TITLES = null; PX_LOOK = null; PX_KIND = null;
    WEEKLY.weeks = ${JSON.stringify(weeks)}; WEEKLY.rows = ${JSON.stringify(wk)}; WEEKLY.at = 'x'; WEEKLY.adAt = 'x';
    WDAY = { from: '${from}', at: 'x', rows: ${JSON.stringify(dd)} };
    PXN = { wk: {}, day: {}, acct: {}, own: ${JSON.stringify(daily)}, miss: [], cov: { oWk: '', oDay: '', ad: '2026-08-01' }, oAt: '', run: 1 };
    SD = { at: 'x', d: ${JSON.stringify(daily)} };
    T_MATCH = { biz: { at: 'x', d: ${JSON.stringify(biz)} }, ads: { at: 'x', d: ${JSON.stringify(adm)} } };
    ADS_LIVE.pd = ${JSON.stringify({ ok: true, day: today, daily: live, hours: {}, ads: {}, runs: {} })}; ADS_LIVE.at = 1; ADS_LIVE.st = 'ready'; PX_MEMO = new Map();`);
  const tot = (brand, dkey, more) => C.run(`PX.brand = '${brand}'; PX.dkey = '${dkey}'; PX.q = ''; PX.par = ''; ${more || ''}; PX_MEMO = new Map(); PX_SALEWK = null; PX_ADEND = null;
    (() => { const ctx = pxCtx(); return JSON.parse(JSON.stringify(Object.assign({ lo: ctx.span.lo, hi: ctx.span.hi, txt: '' }, (() => { const t = pxTotStats(ctx.found.flatMap(e => e.asins), ctx.span); return Object.assign(t, { txt: pxAmzGapTxt(t) }); })()))); })()`);
  const sd = (brand, lo, hi) => C.run(`SD_CH = '${brand}'; sdSum('${lo}', '${hi}')`);
  return { C, tot, sd, today };
}

// 1 Jan 2027, 18:00 Pacific. Ridhi: sheets to 30 Dec, report to 28 Dec. CPC: sheets to 31 Dec, report to 30 Dec. Amazon's live sales: both to 31 Dec.
const P = page('2027-01-02T02:00:00Z', { sheetTo: { SP: '2026-12-30', CPC: '2026-12-31' }, bizTo: { SP: '2026-12-28', CPC: '2026-12-30' }, liveTo: { SP: '2026-12-31', CPC: '2026-12-31' }, adsTo: '2026-12-31' });
console.log('== 1. the newest days ==');
{
  const y = P.tot('SP', 'yest');
  near('Ridhi yesterday, a day its sheet does not have: Amazon\'s $305, not $0', y.rev, 305);
  near('…11 units', y.u, 11);
  near('…its orders (9) stand for the order items until the report has them', y.o, 9);
  const w = P.tot('SP', 'd7');
  near('Ridhi 7 days (25 to 31 Dec): 4 days of the report (310) + 3 live (305)', w.rev, 4 * 310 + 3 * 305);
  near('…the same as the Sales Dashboard\'s own sum', w.rev, P.sd('SP', w.lo, w.hi)[0]);
  const m = P.tot('SP', 'd30');
  near('Ridhi 30 days: the same as the Sales Dashboard too', m.rev, P.sd('SP', m.lo, m.hi)[0]);
  ok('…exactly 30 days, 2 to 31 Dec', m.lo === '2026-12-02' && m.hi === '2026-12-31', [m.lo, m.hi]);
}
console.log('== 2. both brands, one of them late ==');
{
  const w = P.tot('ALL', 'd7');
  near('Ridhi\'s late report does not take CPC\'s away: 2155 + 6 × 155 + 152', w.rev, 2155 + 6 * 155 + 152);
  near('…the Sales Dashboard\'s All', w.rev, P.sd('ALL', w.lo, w.hi)[0]);
  ok('…Seller Central holds every brand\'s day up to 28 Dec', w.amz.cut === '2026-12-28', w.amz.cut);
}
console.log('== 3. 13 weeks on a Sunday, last Saturday not published ==');
{
  const Q = page('2026-12-28T02:00:00Z', { sheetTo: { SP: '2026-12-26', CPC: '2026-12-26' }, bizTo: { SP: '2026-12-24', CPC: '2026-12-25' }, liveTo: { SP: '2026-12-26', CPC: '2026-12-26' }, adsTo: '2026-12-26' });
  const t = Q.tot('ALL', 'w13');
  ok('the range is 13 whole weeks to Saturday 26 Dec', t.hi === '2026-12-26' && t.lo === shift('2026-12-27', -91), [t.lo, t.hi]);
  near('…and still Amazon\'s own totals', t.rev, 89 * 310 + 2 * 305 + 90 * 155 + 152);
  ok('…with a TACoS', t.tacos != null, t.tacos);
}
console.log('== 4. one parent is not a whole brand ==');
{
  const one = P.tot('SP', 'lwk', "PX.par = 'B0AAAPAR02'");
  near('one parent picked: its own sales (7 × 100), not the brand\'s', one.rev, 700);
  ok('…and nothing of Seller Central\'s is laid over them', !one.amz);
}
console.log('== 5. a day nobody has ==');
{
  const N = page('2027-01-02T02:00:00Z', { sheetTo: { SP: '2026-12-30', CPC: '2026-12-31' }, bizTo: { SP: '2026-12-28', CPC: '2026-12-30' }, liveTo: { SP: '2026-12-30', CPC: '2026-12-31' }, adsTo: '2026-12-31' });
  const w = N.tot('SP', 'd7');
  near('the days that are there are still Amazon\'s (4 × 310 + 2 × 305)', w.rev, 4 * 310 + 2 * 305);
  ok('…and the page says which day is missing', /No sales figure yet for Ridhi 31 Dec: the total is short by that day/.test(strip(w.txt)), strip(w.txt));
}
console.log('== 6. the ad ratios ==');
{
  const w = P.tot('SP', 'd7');
  near('spend and ad sales: the campaign report\'s 7 days (7 × 25, 7 × 75)', w.spend * 1000 + w.adSales, 175 * 1000 + 525);
  near('TACoS = 175 ÷ Amazon\'s own sales of the same days', w.tacos, 175 / (4 * 310 + 3 * 305) * 100);
}
console.log('== 7. the words ==');
{
  const t = strip(P.tot('SP', 'd7').txt);
  ok('it names each source with its days', /Seller Central's own \(Business Reports\), to 28 Dec at least; Amazon's live sales for the days the report does not have yet \(Ridhi 29 Dec to 31 Dec\)/.test(t) && !/order sheets where/.test(t), t);
  const last = strip(P.tot('SP', 'lwk').txt);
  ok('a range the report has whole names no other source', /Business Reports\), to 26 Dec at least\./.test(last), last);
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
