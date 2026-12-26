/* Parent Performance — THE PAGE'S RULES (src/app/sales/parent-listing-review.js + plr-insights.js), redesigned 21 Dec 2026 (Vansh).
 *   node tests/plr-test.js
 * No page and no network: the page's own files in a small sandbox, with Variation Insights' maths (variation-calc.js) and this page's
 * maths (plr-calc.js) under them. The sums themselves are checked in tests/plr-calc-test.js; the real page in Chrome in
 * tests/sellora-plr-chrome-test.js. Here:
 *   - the suggested action (plAction): every rule, in its order, the per-week limits scaled by the period's weeks, a missing figure
 *     never read as 0;
 *   - the cards, the KPIs and the summary sentence were removed on 21 Dec 2026 (the account summary replaced them: tests/plr-wbw-test.js):
 *     their code is gone (checked here);
 *   - the view: the comparisons each period can have (plrCmpWhy), the defaults (plrViewFix), the address first then the person's
 *     own last choice (plrViewRead); the Week by week settings (view, metric, periods, threshold) in the same view;
 *   - the column picker's default (the 13 columns asked for) and the person's own choice (plrColsRead);
 *   - a cell: "—" with the reason on hover, never 0 as if real; the share bar; the warning dot; the change colours (plrCell, plrChg);
 *   - sorting: numbers numerically, "—" always last, both ways (plrCmpVal). */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + String(extra).slice(0, 500) : '')); } };
const SRC = f => fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'sales', f), 'utf8');

/* ---- the sandbox ---- */
function sandbox(o) {
  o = o || {};
  const store = new Map(Object.entries(o.store || {}));
  const box = {
    console, Map, Set, Float64Array, Int32Array, Uint8Array, Math, Date, Number, String, Object, Array, JSON, Intl, isFinite, RegExp,
    localStorage: { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) },
    ME: { email: o.email || 'vansh@example.com' },
    adBrands: () => o.brands || ['SP', 'CPC'],
    pkHashGet: () => o.hash || {},
    BRAND_NAME: { SP: 'Ridhi', CPC: 'CPC' },
    sdShift: (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10),
    $: () => ({ classList: { add() {}, remove() {}, contains: () => true } }),
    document: { addEventListener() {}, getElementById: () => null },
  };
  vm.createContext(box);
  vm.runInContext(SRC('variation-calc.js') + '\n' + SRC('plr-calc.js') + '\n' + SRC('plr-wbw-calc.js') + '\n' + SRC('parent-listing-review.js') + '\n' + SRC('plr-insights.js') + `
this.api = { plAction, PL_ACT_TAG, plrCmpWhy, plrViewFix, plrViewRead, plrColsRead, PLR_COLS, PLR_GROUPS,
  plrCell, plrChg, plrWhy, plrCmpVal, plrWaste, PLR, PLR_KEY, plrViewWrite };`, box);
  return { A: box.api, store };
}
const { A } = sandbox();

/* =========================== 1. the suggested action =========================== */
console.log('\n1. The suggested action (plAction): the old rules, in their order, for any period');
const base = { u: 20, s: 600, sp: 40, ss: 1000, ssC: 1000, q: 400, dos: 140, ch: 0.02, type: 'Established' };
const act = (patch, ctx) => A.plAction(Object.assign({}, base, patch), ctx || { weeks: 1, pw: 'in Dec 13–19', cw: 'the 6-week average' });
ok('a steady parent is Steady', act({}).a === 'Steady');
ok('out of stock and selling → Restock — out', act({ q: 0, dos: 0 }).a === 'Restock — out');
ok('… and it says the ads still spend', /Ads are still spending \(\$40 in Dec 13–19\)/.test(act({ q: 0, dos: 0 }).why), act({ q: 0, dos: 0 }).why);
ok('out of stock but nothing sold is not a Restock — out', act({ q: 0, dos: 0, u: 0, s: 0 }).a !== 'Restock — out');
ok('under a month of cover → Restock — low', act({ dos: 20 }).a === 'Restock — low' && /About 20 days/.test(act({ dos: 20 }).why));
ok('stock comes before traffic (low cover + lost sessions → Restock — low)', act({ dos: 20, ss: 100 }).a === 'Restock — low');
ok('sessions under 60% of the comparison → Traffic drop', act({ ss: 500 }).a === 'Traffic drop' && /down 50% on the 6-week average/.test(act({ ss: 500 }).why));
ok('no sessions in the comparison says nothing about traffic', act({ ss: 100, ssC: null }).a !== 'Traffic drop');
ok('unknown sessions now say nothing about traffic', act({ ss: null }).a !== 'Traffic drop');
ok('converting under 1% on enough sessions → Fix the page', act({ u: 5, ss: 1000 }).a === 'Fix the page');
ok('… but not under 300 sessions a week', act({ u: 1, ss: 200, ssC: 200 }).a !== 'Fix the page');
ok('the session limit scales with the period (4 weeks: 1,200 needed)', act({ u: 5, ss: 1000, ssC: 1000 }, { weeks: 4 }).a !== 'Fix the page'
  && act({ u: 5, ss: 1300, ssC: 1300 }, { weeks: 4 }).a === 'Fix the page');
ok('ads spending and nothing sold → Cut spend', act({ u: 0, s: 0, ss: 200, ssC: 200 }).a === 'Cut spend');
ok('ad spend over half the sales → Spend too high', act({ sp: 400 }).a === 'Spend too high' && /67%/.test(act({ sp: 400 }).why));
ok('no ad spend, selling, over 6 months of stock → Add budget', act({ sp: 0, dos: 250 }).a === 'Add budget');
ok('UNKNOWN ad spend is never read as "no ad spend" (no Add budget)', act({ sp: null, dos: 250 }).a !== 'Add budget');
ok('"tiny" spend scales with the period ($5 a week: $15 over 4 weeks is not advertised)', act({ sp: 15, dos: 250 }, { weeks: 4 }).a === 'Add budget'
  && act({ sp: 15, dos: 250 }, { weeks: 1 }).a !== 'Add budget');
ok('over 6 months of cover and sales falling → Overstocked', act({ dos: 250, ch: -0.2 }).a === 'Overstocked');
ok('… not when the change is unknown', act({ dos: 250, ch: null }).a === 'Steady');
ok('a new listing with nothing wrong → New — watch', act({ type: 'New', ageDays: 30 }).a === 'New — watch' && /Live 30 days/.test(act({ type: 'New', ageDays: 30 }).why));
ok('stock unknown → no stock rule fires', act({ q: null, dos: null }).a === 'Steady');
ok('stock and no sales (days of stock "no sales") → no stock rule fires', act({ u: 0, s: 0, sp: 0, dos: Infinity, ss: 50, ssC: 50 }).a === 'Steady');
ok('every action has its badge', ['Restock — out', 'Restock — low', 'Traffic drop', 'Fix the page', 'Cut spend', 'Spend too high', 'Add budget', 'Overstocked', 'New — watch', 'Steady'].every(a => A.PL_ACT_TAG[a]));

/* =========================== 2. the cards, KPIs and the sentence: removed (21 Dec 2026) =========================== */
console.log('\n2. The cards, the KPIs and the summary sentence are gone (the account summary replaced them)');
{
  const ins = SRC('plr-insights.js'), pl = SRC('parent-listing-review.js');
  ok('no card, KPI or sentence code is left in plr-insights.js', !/PLRX_CARDS|plrxModel|plrxCardOf|plrxStake|plrxShell|plrxFilter|plrx-cards|plrx-kpi|plrx-story/.test(ins));
  ok('the table no longer reads a card filter', !/PLRX\.card|plrxFilter|plrxShell/.test(pl));
  const css = fs.readFileSync(path.join(__dirname, '..', 'src', 'styles.css'), 'utf8');
  ok('their CSS is gone too (no hidden leftovers)', !/\.plrx-(cards?|kpis?|story|ct|sk|wk|ins)\b|plrxSk/.test(css));
}

/* =========================== 3. the view: period, comparison, address, remembered choice =========================== */
console.log('\n3. The period and the comparison (plrCmpWhy, plrViewFix, plrViewRead)');
ok('Week: previous, 6-week average and none are offered; last year is refused with a reason', !A.plrCmpWhy('week', 'prev') && !A.plrCmpWhy('week', 'avg6') && !A.plrCmpWhy('week', 'none') && /26 weeks/.test(A.plrCmpWhy('week', 'yoy')));
ok('Month / Quarter: previous and last year; not the 6-week average', ['month', 'quarter'].every(p => !A.plrCmpWhy(p, 'prev') && !A.plrCmpWhy(p, 'yoy') && /weekly baseline/.test(A.plrCmpWhy(p, 'avg6'))));
ok('Year to date: last year only (no previous period)', !A.plrCmpWhy('ytd', 'yoy') && /no previous period/.test(A.plrCmpWhy('ytd', 'prev')));
ok('Custom range: previous and last year', !A.plrCmpWhy('custom', 'prev') && !A.plrCmpWhy('custom', 'yoy'));
const fx = v => A.plrViewFix(v);
ok('nothing chosen → Both brands, Week against the week before (both views), Snapshot; Sales, 12 periods, ±10 % for Week by week', JSON.stringify(fx({})) === JSON.stringify({ b: 'ALL', p: 'week', k: '', c: 'prev', from: '', to: '', v: 'table', m: 's', n: 12, t: 10 }), JSON.stringify(fx({})));
ok('Week by week: a metric, 6 / 12 / 24 / 52 periods and ±5 / 10 / 15 / 20 % are kept; anything else falls back', (v => v.v === 'wbw' && v.m === 'sp' && v.n === 24 && v.t === 15)(fx({ v: 'wbw', m: 'sp', n: '24', t: '15' }))
  && (v => v.m === 's' && v.n === 12 && v.t === 10)(fx({ v: 'wbw', m: 'nope', n: '7', t: '3' })));
ok('Week by week works with Week, Month or Quarter: Year to date or a custom range become Week', fx({ v: 'wbw', p: 'ytd' }).p === 'week' && fx({ v: 'wbw', p: 'custom', from: '2026-11-01', to: '2026-11-02' }).p === 'week' && fx({ v: 'wbw', p: 'month' }).p === 'month');
ok('Week by week with nothing chosen → against the week before, not the 6-week average', fx({ v: 'wbw' }).c === 'prev' && fx({ v: 'wbw', p: 'month' }).c === 'prev' && fx({ v: 'wbw', c: 'avg6' }).c === 'avg6');
ok('Snapshot keeps Year to date', fx({ v: 'table', p: 'ytd' }).p === 'ytd');
ok('Month with no comparison chosen → previous period', fx({ p: 'month' }).c === 'prev');
ok('Year to date → same period last year', fx({ p: 'ytd' }).c === 'yoy');
ok('a refused pair is mended (Week + last year → previous; YTD + previous → last year)', fx({ p: 'week', c: 'yoy' }).c === 'prev' && fx({ p: 'ytd', c: 'prev' }).c === 'yoy');
ok('a made-up period or comparison falls back', fx({ p: 'decade', c: 'whatever' }).p === 'week' && fx({ p: 'decade', c: 'whatever' }).c === 'prev');
ok('the dates stay only on a custom range; the period key only on week / month / quarter', fx({ p: 'month', from: '2026-01-01', to: '2026-01-31', k: '2026-11' }).from === '' && fx({ p: 'ytd', k: '2026-11' }).k === ''
  && fx({ p: 'custom', from: '2026-11-01', to: '2026-11-30' }).to === '2026-11-30');
ok('one brand only on the account → that brand', sandbox({ brands: ['CPC'] }).A.plrViewFix({}).b === 'CPC');
const me = 'sellora.plr.view.vansh@example.com';
const S1 = sandbox({ hash: { p: 'quarter', c: 'yoy', b: 'SP' }, store: { [me]: JSON.stringify({ p: 'month', c: 'prev', b: 'CPC' }) } });
ok('the address wins over the remembered choice (links, Back / Forward)', (v => v.p === 'quarter' && v.c === 'yoy' && v.b === 'SP')(S1.A.plrViewRead()));
const S2 = sandbox({ store: { [me]: JSON.stringify({ p: 'month', c: 'none', b: 'CPC' }) } });
ok('no address → the person\'s own last choice', (v => v.p === 'month' && v.c === 'none' && v.b === 'CPC')(S2.A.plrViewRead()));
const S3 = sandbox({ email: 'Vishesh@Example.com', store: { [me]: JSON.stringify({ p: 'month', c: 'none', b: 'CPC' }) } });
ok('… and someone else\'s choice is not used', S3.A.plrViewRead().p === 'week');
S2.A.PLR.view = { b: 'SP', p: 'ytd', k: '', c: 'yoy', from: '', to: '', v: 'table', m: 's', n: 12, t: 10 };
S2.A.plrViewWrite(false);
ok('a choice is remembered per person (not the week itself)', JSON.parse(S2.store.get(me)).p === 'ytd' && !('k' in JSON.parse(S2.store.get(me))));
S2.A.PLR.view = { b: 'SP', p: 'month', k: '', c: 'prev', from: '', to: '', v: 'wbw', m: 'tacos', n: 24, t: 5 };
S2.A.plrViewWrite(false);
ok('…the Week by week view, metric, periods and threshold too', (v => v.v === 'wbw' && v.m === 'tacos' && v.n === 24 && v.t === 5)(JSON.parse(S2.store.get(me))));
const SW4 = sandbox({ store: { [me]: JSON.stringify({ p: 'week', c: 'prev', b: 'SP', v: 'wbw', m: 'acos', n: 6, t: 20 }) } });
ok('…and read back next time', (v => v.v === 'wbw' && v.m === 'acos' && v.n === 6 && v.t === 20)(SW4.A.plrViewRead()));
const SW5 = sandbox({ hash: { p: 'week', v: 'wbw', m: 'ss', n: '52' } });
ok('the address holds them as well (#parents?v=wbw&m=ss&n=52)', (v => v.v === 'wbw' && v.m === 'ss' && v.n === 52)(SW5.A.plrViewRead()));

// Snapshot started on the 6-week average until 23 Dec 2026: that kept start is dropped once, a choice made after it stays
const SV = v => { const s = sandbox({ store: { [me]: JSON.stringify(v) } }); return { v: s.A.plrViewRead(), cv: s.A.PLR.cv, s }; };
ok('a kept Snapshot on the old start (6-week average) opens on "vs previous"', SV({ p: 'week', c: 'avg6', b: 'SP', v: 'table', cv: { table: 'avg6' } }).v.c === 'prev'
  && SV({ p: 'week', c: 'prev', v: 'wbw', cv: { table: 'avg6', wbw: 'prev' } }).cv.table === undefined);
ok('…a 6-week average chosen in Week by week, or after the change (dv 2), is kept', SV({ p: 'week', c: 'avg6', v: 'wbw', cv: { wbw: 'avg6' } }).v.c === 'avg6' && SV({ p: 'week', c: 'avg6', v: 'table', cv: { table: 'avg6' }, dv: 2 }).v.c === 'avg6');

/* =========================== 4. the columns =========================== */
console.log('\n4. The columns and the picker\'s default (PLR_COLS, plrColsRead)');
const heads = A.PLR_COLS.map(c => c.t);
ok('the groups in order: Product, Sales, Advertising, Stock', A.PLR_GROUPS.map(g => g[1]).join() === 'Product,Sales,Advertising,Stock');
ok('every column asked for, in order', heads.join('|') === ['Product', 'Sales', 'Share of sales', 'Change', 'Units', 'Sessions', 'Conversion', 'Ad spend', 'Share of total ad spend',
  'Share of parent\'s ad spend', 'Ad spend change', 'Ad sales', 'Ad share of sales', 'ACoS', 'TACoS', 'ROAS', 'Impressions', 'Clicks', 'CTR', 'CPC', 'Ad orders', 'Ad conversion', 'Stock', 'Days of stock'].join('|'), heads.join('|'));
ok('columns of a group sit together', A.PLR_COLS.every((c, i, a) => i === 0 || c.g === a[i - 1].g || a.slice(i).every(x => x.g !== a[i - 1].g)));
const def = [...A.plrColsRead()];
ok('the default: Product, Sales, Share of sales, Change, Units, Ad spend, Share of total ad spend, ACoS, TACoS, Sessions, Conversion, Stock, Days of stock',
  def.length === 13 && ['product', 's', 'share', 'ch', 'u', 'sp', 'spShare', 'acos', 'tacos', 'ss', 'cvr', 'q', 'dos'].every(k => def.includes(k)), def.join());
const colsKey = 'sellora.plr.cols.vansh@example.com';
const S4 = sandbox({ store: { [colsKey]: JSON.stringify(['s', 'roas', 'nonsense']) } });
const mine = [...S4.A.plrColsRead()];
ok('a person\'s own columns are used (unknown names dropped, Product always there)', mine.join() === 'product,s,roas', mine.join());
ok('"Share of parent\'s ad spend" is for size rows only', A.PLR_COLS.find(c => c.k === 'spPar').kidOnly === 1);

/* =========================== 5. a cell: "—" with its reason, never 0 as if real =========================== */
console.log('\n5. A cell (plrCell, plrChg)');
const col = k => A.PLR_COLS.find(c => c.k === k);
const M = { adWhy: 'No ad figures for Aug 2026: Amazon keeps about 95 days of ad reports.', sessWhy: 'No sessions for Mar 2026: Sellora keeps 26 weeks of sessions per product.',
  cmpSpan: { ok: true, label: 'Oct 2026' }, cmpAdWhy: '' };
const R = { s: 1200, share: 0.05, sp: null, spShare: null, ss: null, cvr: null, acos: null, q: null, dos: null, ch: 0.12, d: 130, spCh: null, spD: null, child: false };
const cell = (k, r, m) => A.plrCell(col(k), Object.assign({}, R, r || {}), m || M);
ok('unknown ad spend → "—" with the reason on hover (not $0)', /plr-na" title="No ad figures for Aug 2026: Amazon keeps about 95 days/.test(cell('sp')) && !/\$0/.test(cell('sp')), cell('sp'));
ok('unknown sessions → "—" with the reason on hover', /title="No sessions for Mar 2026/.test(cell('ss')));
ok('conversion with sessions known but 0 → says why', /No sessions in this period: conversion cannot be worked out/.test(cell('cvr', { ss: 0 })));
ok('ACoS with spend but no ad sales → says why', /No ad sales in this period/.test(cell('acos', { sp: 10 })));
ok('unknown stock → "—" naming the reason', /No saved stock for these sizes/.test(cell('q')) && /No saved stock for this size/.test(cell('q', { child: true })));
ok('a real $0 ad spend shows $0', /\$0</.test(cell('sp', { sp: 0 })), cell('sp', { sp: 0 }));
ok('Share of parent\'s ad spend on a parent row → "—" (sizes only)', /plr-na/.test(cell('spPar', { sp: 10, spPar: 1 })));
ok('… on a size row → the %', /18%|18\.0%/.test(cell('spPar', { sp: 10, spPar: 0.18, child: true })), cell('spPar', { sp: 10, spPar: 0.18, child: true }));
ok('no comparison chosen → Change "—" saying so', /No comparison chosen/.test(cell('ch', { ch: null, d: null }, Object.assign({}, M, { cmpSpan: { none: true } }))));
ok('a refused comparison → Change "—" with its reason', /26 weeks/.test(cell('ch', { ch: null, d: null }, Object.assign({}, M, { cmpSpan: { ok: false, why: 'Sellora keeps 26 weeks …' } }))));
ok('sales up → green, % and $', /plr-chg is-up"><b>\+12%<\/b><small>\(\+\$130\)<\/small>/.test(cell('ch')), cell('ch'));
ok('sales down → red', /plr-chg is-down/.test(cell('ch', { ch: -0.1, d: -50 })));
ok('ad spend up → amber, not green', /plr-chg is-amber/.test(cell('spCh', { sp: 10, spCh: 0.3, spD: 20 })));
ok('ad spend down → red', /plr-chg is-down/.test(cell('spCh', { sp: 10, spCh: -0.3, spD: -20 })));
A.PLR.max = { share: 0.1, spShare: 0.4 };
ok('Share of sales has its bar, sized to the biggest (5% of a 10% max = 50%)', /plr-bar[^>]*><i style="--w:50\.0%">/.test(cell('share')), cell('share'));
const waste = cell('spShare', { sp: 300, spShare: 0.2, share: 0.05 });
ok('20% of the ad spend for 5% of sales → the warning dot, with the reason', /plr-dot[^>]*title="20% of the ad spend for 5\.0% of sales: spending more than it earns\./.test(waste) || /plr-dot/.test(waste) && /spending more than it earns/.test(waste), waste);
ok('in line with its sales → no dot', !/plr-dot/.test(cell('spShare', { sp: 30, spShare: 0.06, share: 0.05 })));

/* =========================== 6. sorting =========================== */
console.log('\n6. Sorting (plrCmpVal): numbers, unknowns always last');
const list = [{ s: 10, sp: 5 }, { s: 30, sp: null }, { s: 20, sp: 9 }, { s: 5, sp: 1 }];
const sorted = (k, dir) => list.slice().sort((a, b) => A.plrCmpVal(a, b, col(k), dir)).map(r => r[k] == null ? '—' : r[k]).join();
ok('Sales ↓', sorted('s', -1) === '30,20,10,5');
ok('Sales ↑', sorted('s', 1) === '5,10,20,30');
ok('Ad spend ↓ with an unknown last', sorted('sp', -1) === '9,5,1,—');
ok('Ad spend ↑ with the unknown still last', sorted('sp', 1) === '1,5,9,—');
ok('Change sorts on the % (ch)', [{ ch: -0.2 }, { ch: 0.4 }, { ch: null }].sort((a, b) => A.plrCmpVal(a, b, col('ch'), -1)).map(r => r.ch).join() === '0.4,-0.2,');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
