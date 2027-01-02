/* DASHBOARD — Home → Dashboard, "Briefing + Pulse" (19 Dec 2026): core/dashboard-brief.js + core/dashboard.js, in a sandbox on stand-in
 * figures (no backend, no Firebase, no Amazon).   node tests/dashboard-test.js
 * Covers:
 *   1. the headline and the story (brfHeadline): up · level · down (red words) · no last year · the 1st of the month · no sales at all;
 *      the story names the most urgent point, crit before warn, else "Nothing needs you urgently today."
 *   2. the sales figures = the Sales Dashboard's own cards (all three views); the ring (month ÷ projection) and the three small cards
 *   3. the five points on stand-in data, both brands and All:
 *        Inventory  Variation Insights' own model (vinsBuild): the top seller with the fewest days of stock, available + reserved
 *                   (two SKUs of one product added up; reserved unknown → "—"), the count under 30 days; no stock / no daily → said
 *        Advertising ad spend this week, TACoS, ▼ / ▲ pts vs last week (up 2+ pts = a thing to watch)
 *        Sales       Sales Analysis' Rising / Falling colour (saiModel, % share) in pts; All = the bigger move, with its brand
 *        Listing     listings and products per brand from the listing cache, its refresh; older than a day = to watch
 *   4. the page: the order (top bar, the Briefing, the Pulse), every state — skeleton while loading, "—" with the reason (failed, not
 *      in the access, nothing stored), a kept copy amber, the brand switch changing every figure, a month down in red; no made-up
 *      numbers anywhere; the CSS (tokens only, a phone stacks the Pulse)
 *   5. New listings (listing/new-listings.js, still read by Listing Health): the date, its source, the relisting rule, the status
 *   6. (21 Dec 2026) the three small fixes — the greeting with the name (and again once the account is known), the last complete week
 *      early in the week (point 3 and the TACoS card), "is out of stock" — and the motion: the one switch (✨, the timings in
 *      core/reveal.js RV_MS), the numbers (count up, count over for a brand, only a changed number flashes), the background reused from
 *      the Sales Dashboard, the CSS (transform / opacity only, every time a --mv-* variable, nothing moving with ✨ off)
 *   8. (2 Jan 2027) a source that could not be read: the line above the headline with the reason and "Try again", and the words beside each "—" */
const fs = require('fs'), path = require('path'), vm = require('vm');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 700) : '')); } };
const eq = (name, got, want) => ok(name, JSON.stringify(got) === JSON.stringify(want), `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
const strip = html => String(html).replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();
const LATER = [], later = fn => LATER.push(fn);          // what has to wait for an answer: run one after the other at the end
const APP = path.join(__dirname, '..', 'src', 'app');
const read = p => fs.readFileSync(p, 'utf8');
const CLOCK = `(() => { const RD = Date; class FD extends RD { constructor(...a) { if (a.length) super(...a); else super(globalThis.__now); }
  static now() { return globalThis.__now; } } globalThis.Date = FD; })();`;
const FILES = ['core/save-errors.js', 'core/page-kit.js', 'sales/sales-dashboard.js', 'ads/account-trends.js', 'ads/ppc-organic.js', 'listing/listing-match.js', 'listing/new-listings.js', 'sales/sales-insight.js',
  'sales/sales-analysis-insights.js', 'sales/variation-calc.js', 'sales/variation-data.js', 'core/dashboard-brief.js', 'core/dashboard.js'];
const SRC = FILES.map(f => `/* ${f} */\n` + read(path.join(APP, f))).join('\n;\n');
function makeEl(id, vals) {
  const cls = new Set();
  return {
    id, value: vals[id] != null ? vals[id] : '', checked: false, innerHTML: '', textContent: '', hidden: false, title: '', dataset: {}, style: {}, disabled: false,
    options: [], listeners: {}, className: '',
    classList: { add: c => cls.add(c), remove: c => cls.delete(c), contains: c => cls.has(c), toggle: (c, on) => { const v = on === undefined ? !cls.has(c) : !!on; if (v) cls.add(c); else cls.delete(c); return v; } },
    addEventListener(t, f) { (this.listeners[t] = this.listeners[t] || []).push(f); }, setAttribute() {}, removeAttribute() {}, getAttribute: () => null,
    querySelector: () => null, querySelectorAll: () => [], focus() {}, closest: () => null, insertAdjacentHTML() {}, appendChild() {}, scrollIntoView() {}, insertBefore() {},
  };
}
const stub = () => new Proxy(function () {}, { get: (t, k) => (k === 'then' ? undefined : k === Symbol.toPrimitive ? () => '' : stub()), apply: () => stub() });
let STUBS = [];
function app(nowIso) {
  for (let tries = 0; tries < 300; tries++) {
    const els = {};
    const vals = { wWeeks: '13', wBrand: 'ALL', wView: 'asin', wFilter: '', wMetric: 'sales' };
    const $ = id => els[id] || (els[id] = makeEl(id, vals));
    const store = {};
    const base = {
      __now: Date.parse(nowIso), $, els, console: { log() {}, table() {}, warn() {}, error() {}, info() {} }, Intl, Math, JSON, Promise, Set, Map, WeakMap, Number, String, Object, Array,
      isFinite, isNaN, parseFloat, parseInt, Symbol, Proxy, Error, RegExp, Uint8Array, Int32Array, Float64Array,
      setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {}, performance: { now: () => 0 }, requestAnimationFrame: () => 0, cancelAnimationFrame() {},
      localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } }, store,
      document: { addEventListener() {}, querySelectorAll: () => [], querySelector: () => null, visibilityState: 'visible', createElement: () => makeEl('x', {}), head: makeEl('head', {}), getElementById: () => null },
      window: { addEventListener() {} }, TAB_OK: () => true, PNAME: {}, HEALTH: { SP: { rows: [] }, CPC: { rows: [] } }, H_LOADED: true,
      ME: { email: 'vansh.k@example.com', admin: true, tabs: [], brands: [] }, MutationObserver: function () { this.observe = () => {}; },
    };
    STUBS.forEach(n => { if (!(n in base)) base[n] = stub(); });
    const ctx = vm.createContext(base);
    vm.runInContext(CLOCK, ctx);
    try {
      vm.runInContext(SRC, ctx, { filename: 'app.js' });
      ctx.run = code => vm.runInContext(code, ctx);
      return ctx;
    } catch (e) {
      const m = /^(\w+) is not defined/.exec(e.message);
      if (m && !STUBS.includes(m[1])) { STUBS.push(m[1]); continue; }
      throw e;
    }
  }
  throw new Error('sandbox: too many missing globals');
}

const NOW = '2026-11-24T18:00:00Z';                          // 10:00 PT, Tue 24 Nov 2026
const day = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
/* ---------- stand-in figures ---------- */
// Sales: every day from 1 Oct 2025 to today, both brands (and January of both years); one missing day this year (12 Nov). down: this
// year is LOWER than last year (the month behind).
function salesFixture(o = {}) {
  const d = { SP: {}, CPC: {} };
  for (let x = '2025-01-01'; x <= '2026-11-24'; x = day(x, 1)) {
    if (x > '2025-01-31' && x < '2025-10-01') continue;
    if (x > '2026-01-31' && x < '2026-10-01') continue;
    if (x === '2026-11-12') continue;
    const dow = new Date(x + 'T00:00:00Z').getUTCDay(), ty = x >= '2026-01-01';
    const sp = o.down ? (ty ? 700 : 900) : (ty ? 1500 : 900), cpc = o.down ? (ty ? 200 : 260) : (ty ? 300 : 260);
    d.SP[x] = [Math.round((sp + dow * 37 + Number(x.slice(8)) * 3.25) * 100) / 100, 20, 18];
    d.CPC[x] = [Math.round((cpc + dow * 11) * 100) / 100, 6, 5];
  }
  d.SP['2026-11-24'] = [410.5, 5, 5];                        // today: a few hours of trading
  d.CPC['2026-11-24'] = [88, 1, 1];
  return { at: '2026-11-24 04:10', d };
}
// PPC & Organic's weekly store: Ridhi's last week $40 on $500 (TACoS 8 %), the week before $100 on $1,000 (10 %); CPC 30 on 200.
const weeklyJs = (o = {}) => `{ weeks: ['2026-11-08', '2026-11-15', '2026-11-22'], at: '2026-11-24 05:10', adAt: '2026-11-24 07:40', rows: {
  A1: { brand: 'SP', weeks: { '2026-11-08': { rev: 1000, spend: 120 }, '2026-11-15': { rev: 1000, spend: 100 }, '2026-11-22': { rev: 500, spend: ${o.spSpend || 40} } } },
  C1: { brand: 'CPC', weeks: { '2026-11-15': { rev: 400, spend: 40 }, '2026-11-22': { rev: 200, spend: 30 } } } } }`;
// Variation Insights' load (what vinsLoad keeps in VINS.L): the catalogue, the per-day units (45 days), the saved stock.
//   SP  B0RED   stock 20, 4 a day  → 5 days   (crit)        B0SAGE (two SKUs, 20 + 10) 3 a day → 10 days, reserved 4 + 2
//       B0BLUE  stock 900, 2 a day → 450 days               B0SLOW stock 5, 0.5 a day (under 30 a month: not judged)
//   CPC B0NAVY  stock 100, 2 a day → 50 days               B0OLIVE stock 30, 1.5 a day → 20 days
const VI_CAT = {
  SP: { 'SP-RED': { asin: 'B0RED', color: 'Red', size: '60x90', subcat: 'Rectangle Tablecloth' }, 'SP-SAGE-1': { asin: 'B0SAGE', color: 'Sage Green', size: '60x90', subcat: 'Rectangle Tablecloth' },
    'SP-SAGE-2': { asin: 'B0SAGE', color: 'Sage Green', size: '60x90', subcat: 'Rectangle Tablecloth' }, 'SP-BLUE': { asin: 'B0BLUE', color: 'Blue', size: '18x18', subcat: 'Napkins' },
    'SP-SLOW': { asin: 'B0SLOW', color: 'Ivory', size: '18x18', subcat: 'Napkins' } },
  CPC: { 'CPC-NAVY': { asin: 'B0NAVY', color: 'Navy', size: '18x18', subcat: 'Pillow Cover' }, 'CPC-OLIVE': { asin: 'B0OLIVE', color: 'Olive Green', size: '18x18', subcat: 'Pillow Cover' } },
};
const VI_STOCK = { SP: { 'SP-RED': 20, 'SP-SAGE-1': 20, 'SP-SAGE-2': 10, 'SP-BLUE': 900, 'SP-SLOW': 5 }, CPC: { 'CPC-NAVY': 100, 'CPC-OLIVE': 30 } };
const PER_DAY = { SP: { B0RED: 4, B0SAGE: 3, B0BLUE: 2, B0SLOW: 0.5 }, CPC: { B0NAVY: 2, B0OLIVE: 1.5 } };
function viL(o = {}) {
  const daily = {};
  ['SP', 'CPC'].forEach(b => { daily[b] = {}; Object.entries(PER_DAY[b]).forEach(([a, u]) => { daily[b][a] = {}; for (let i = 1; i <= 45; i++) daily[b][a][day('2026-11-24', -i)] = [u, u * 20]; }); });
  const stockOk = !o.noStock;
  return { brands: ['SP', 'CPC'], today: '2026-11-24', at: 1, cat: VI_CAT,
    c: { weekly: { d: { rows: { SP: {}, CPC: {} } } }, adsAsin: { d: { d: { SP: {}, CPC: {} } } }, sessions: { d: { d: { SP: {}, CPC: {} } } },
      dailyAsin: o.noDaily ? { d: null } : { d: { d: daily } } },
    stock: stockOk ? VI_STOCK : {}, stockAt: stockOk ? { SP: '2026-11-24T08:00:00Z', CPC: '2026-11-24T09:00:00Z' } : {}, stockOk, src: {}, held: [] };
}
const RSV = { SP: { 'SP-SAGE-1': [4, 0], 'SP-SAGE-2': [2, 0] }, CPC: null };   // CPC's stock read has no reserved column
// Sales Analysis' saved summaries (colour rows, % share per month, newest month first; built in Nov, so October is the latest complete).
//   SP  Sage Green 30 % now vs 20 % a year ago (+10 pts) · Navy 10 % vs 25 % (−15 pts) · Red 60 % vs 55 % (+5 pts)
//   CPC Olive 52 % vs 40 % (+12 pts) · Mustard 48 % vs 60 % (−12 pts)  →  All: Olive (CPC) the biggest rise, Navy (Ridhi) the biggest fall
function saData(rows) {
  const months = []; for (let i = 0; i < 18; i++) { const d = new Date(Date.UTC(2026, 10 - i, 1)); months.push(d.toISOString().slice(0, 7)); }
  return { months, labels: months, at: '2026-11-23 06:00', article: [], sku: [],
    color: Object.entries(rows).map(([name, [now, was]]) => ({ name, m: months.map((m, i) => ({ qty: 100, amt: 1000, pct: i >= 1 && i <= 3 ? now : i >= 13 && i <= 15 ? was : (now + was) / 2 })) })) };
}
const SA = { SP: saData({ 'Sage Green': [0.30, 0.20], Navy: [0.10, 0.25], Red: [0.60, 0.55] }), CPC: saData({ Olive: [0.52, 0.40], Mustard: [0.48, 0.60] }) };
// The listing cache: Ridhi 3 listings (2 products), CPC 2 (1); its last full pass 24 Nov 13:14 IST (10 h before NOW).
const lmJs = (fin = '2026-11-24 13:14') => `LM.meta = { finishedAt: '${fin}', kind: 'full', lastFull: { finishedAt: '${fin}' } };
  LM.list = { SP: new Map([['SP-RED', {}], ['SP-SAGE-1', {}], ['SP-SAGE-2', {}]]), CPC: new Map([['CPC-NAVY', {}], ['CPC-OLIVE', {}]]) };
  LM.cat = { SP: new Map([['B0RED', {}], ['B0SAGE', {}]]), CPC: new Map([['B0NAVY', {}]]) }; LM.v++;`;
// Everything loaded, for one view.
function loaded(o = {}) {
  const C = app(o.now || NOW);
  C.run(`SD = ${JSON.stringify(salesFixture(o))}; SD_CH = 'ALL'; adBrands = () => ['SP', 'CPC'];
    DASH.weekly = ${weeklyJs(o)}; VINS.L = ${JSON.stringify(viL(o))}; DASH.rsv = ${JSON.stringify(RSV)}; DASH.sa = ${JSON.stringify(o.sa || SA)}; ${lmJs(o.lmAt)}
    ['sales', 'ads', 'inv', 'sa', 'lc'].forEach(k => { DASH.st[k] = { s: 'ok' }; }); DASH.memo = {}; DASH.brand = '${o.brand || 'ALL'}';`);
  return C;
}
const T = (C, id) => strip(C.$(id).innerHTML || C.$(id).textContent);
const P = (C, brand) => { C.run(`DASH.brand = '${brand}'`); return C.run('dashPoints()'); };

console.log('== 1. the headline and the story: written from the numbers ==');
{
  const C = app(NOW);
  const H = (s, pts) => C.run(`brfHeadline(${JSON.stringify(Object.assign({ month: 'December', doneDays: 18, rate7: 30000, today: '2026-12-19' }, s))}, ${JSON.stringify(pts || [])})`);
  const up = H({ mtd: 665000, mc: 640000, ml: 372000, proj: 1210000 });
  eq('up: "December is going well: $665k so far, +72% vs last year."', [up.tone, up.head], ['up', 'December is going well: $665k so far, +72% vs last year.']);
  eq('…the story: "On track for about $1.21M by the end of December." (no points given: no verdict on them)', up.story, 'On track for about $1.21M by the end of December.');
  const dn = H({ mtd: 41200, mc: 39600, ml: 45000, proj: 58000 });
  eq('down: red, "December is behind last year: $41.2k so far, −12% vs last year."', [dn.tone, dn.head], ['down', 'December is behind last year: $41.2k so far, −12% vs last year.']);
  ok('…and the story says the pace must pick up', /On track for about \$58k by the end of December, unless the pace picks up\./.test(dn.story), dn.story);
  eq('level (within ±2 %)', H({ mtd: 300000, mc: 290000, ml: 286000, proj: 410000 }).head, 'December is level with last year: $300k so far (+1.4%).');
  const nly = H({ mtd: 1234567, mc: 1200000, ml: 0, proj: 1.6e6 });
  eq('no last-year figures: no %, and the story says so', [nly.tone, nly.head, /No last-year figures to compare with yet\./.test(nly.story)], ['neutral', 'December so far: $1.23M.', true]);
  eq('the 1st of the month', H({ doneDays: 0, mtd: 950, mc: 0, ml: 0, proj: 300000 }).head, 'December has just begun: $950 so far today.');
  eq('no sales in the last 7 days: no projection, said so (never a made-up one)', H({ rate7: 0, mtd: 5000, mc: 5000, ml: 4000, proj: 5000 }).story, 'No month projection yet: no sales in the last 7 complete days.');
  eq('no sales figures at all → nothing written', C.run('brfHeadline(null, [])'), null);
  // the one thing to watch: crit before warn, then the first; nothing to watch once every point is in
  const pt = (n, sev, watch, state) => ({ n, sev, watch, state: state || 'ok' });
  ok('the story names the most urgent point (crit beats an earlier warn)', /The one thing to watch: RED is nearly out\.$/.test(H({ mtd: 1, mc: 1, ml: 1, proj: 2 }, [pt(1, 'warn', 'BLUE runs low'), pt(3, 'crit', 'RED is nearly out')]).story));
  ok('…two warns: the first', /The one thing to watch: first\.$/.test(H({ mtd: 1, mc: 1, ml: 1, proj: 2 }, [pt(2, 'warn', 'first'), pt(4, 'warn', 'second')]).story));
  ok('…nothing urgent and every point in: "Nothing needs you urgently today."', /Nothing needs you urgently today\.$/.test(H({ mtd: 1, mc: 1, ml: 1, proj: 2 }, [pt(1, 'ok', ''), pt(2, 'info', '')]).story));
  ok('…a point still loading: no "nothing urgent" yet', !/Nothing needs you/.test(H({ mtd: 1, mc: 1, ml: 1, proj: 2 }, [pt(1, 'ok', ''), pt(2, 'info', '', 'loading')]).story));
  eq('money words: $8,450 · $56.3k · $560k · $1.24M', ['8450', '56320', '560400', '1239000'].map(v => C.run(`brfCompact(${v})`)), ['$8,450', '$56.3k', '$560k', '$1.24M']);
}

console.log('== 2. the sales figures = the Sales Dashboard\'s cards; the ring and the three small cards ==');
{
  const C = app(NOW);
  C.run(`SD = ${JSON.stringify(salesFixture())}; SD_CH = 'SP';`);
  const d = C.run('DASH_CALC.sales()');
  [['SP', 'SP'], ['CPC', 'CPC'], ['ALL', 'ALL']].forEach(([view, ch]) => {
    C.run(`SD_CH = '${ch}'; renderSales();`);
    const v = d[view];
    const money = x => C.run(`DASH_FMT.money(${x})`);
    eq(`${view}: month sales = the Sales Dashboard's MTD card`, money(v.mtd), T(C, 'sdMtd'));
    eq(`${view}: Yesterday = its Yesterday card`, money(v.yest), T(C, 'sdYest'));
    eq(`${view}: year to date = its YTD card`, money(v.ytd), T(C, 'sdYtd'));
    eq(`${view}: % vs last year = its MTD % (complete days)`, '▲' + ((v.mc - v.ml) / v.ml * 100).toFixed(1) + '%', (T(C, 'sdMtdp').match(/[▲▼][\d.]+%/) || [''])[0]);
    eq(`${view}: YTD % = its YTD % (complete days)`, '▲' + ((v.yc - v.yl) / v.yl * 100).toFixed(1) + '%', (T(C, 'sdYtdp').match(/[▲▼][\d.]+%/) || [''])[0]);
    eq(`${view}: the projection = its "Expected — month"`, money(v.proj), T(C, 'sdProj'));
  });
  eq('the Dashboard put the channel back (SD_CH unchanged)', C.run('SD_CH'), 'ALL');
  eq('Yesterday\'s last year = the same weekday 364 days back (Mon 23 Nov 2026 ↔ Mon 24 Nov 2025)', [d.SP.yestLyDay, d.SP.yestLy], ['2025-11-24', salesFixture().d.SP['2025-11-24'][0]]);
  const r = C.run(`brfRing(${JSON.stringify(d.ALL)})`);
  eq('the ring = month sales ÷ projection, whole per cent', r.pct, Math.round(d.ALL.mtd / d.ALL.proj * 100));
  ok('…its fill is that share (capped at a full ring), green when ahead of last year', Math.abs(r.fill - d.ALL.mtd / d.ALL.proj) < 1e-9 && r.tone === 'up', r);
  eq('no projection → the ring says why, never a made-up %', C.run('brfRing({ mtd: 10, proj: 0 })'), { none: 'no month projection yet: no sales in the last 7 complete days' });
  const cards = C.run(`brfCards(${JSON.stringify(d.SP)}, { tacos: 8, prevTacos: 10 })`);
  eq('the small cards: Yesterday vs the same weekday, YTD vs last year, TACoS −2 pts (down is good)',
    [cards.yest.v, +cards.yest.chg.toFixed(4), cards.ytd.v, +cards.ytd.chg.toFixed(4), cards.tacos.v, cards.tacos.chg, cards.tacos.good],
    [d.SP.yest, +((d.SP.yest - d.SP.yestLy) / d.SP.yestLy * 100).toFixed(4), d.SP.ytd, +((d.SP.yc - d.SP.yl) / d.SP.yl * 100).toFixed(4), 8, -2, 'down']);
  eq('no ads loaded → no TACoS card figure; no sales → no sales cards', C.run('brfCards(null, null)'), { yest: null, ytd: null, tacos: null });
}

console.log('== 3. the five points, on stand-in data (both brands and All) ==');
{
  const C = loaded();
  const sp = P(C, 'SP'), cpc = P(C, 'CPC'), all = P(C, 'ALL');
  eq('five points, numbered, one per module, tags in order', sp.map(p => [p.n, p.tag]), [[1, 'Inventory'], [2, 'Inventory'], [3, 'Advertising'], [4, 'Sales'], [5, 'Listing']]);
  ok('every point is filled', [sp, cpc, all].every(ps => ps.every(p => p.state === 'ok')), sp.map(p => p.state + ':' + p.why));
  // 1 · the top seller with the fewest days of stock
  const t1 = strip(sp[0].html);
  ok('Ridhi 1: the red 60x90 has 20 available (0 reserved), sells 4 a day — about 5 days (crit)', /^Red Rectangle Tablecloth 60 x 90 has 20 available \(0 reserved\), sells 4 a day — about 5 days of stock\.$/.test(t1) && sp[0].sev === 'crit', t1);
  const inv = C.run("DASH_CALC.inv()");
  eq('Ridhi: Variation Insights\' sums — the two Sage SKUs are one product: 30 available, 6 reserved, 90 in 30 days, 10 days',
    (() => { const p = C.run(`brfProducts(vinsBuild(vinsRawOf(VINS.L, null)), brfRsvBy(VINS.L.cat, DASH.rsv, ['SP']), ['SP']).find(x => x.asin === 'B0SAGE')`); return [p.q, p.rsv, p.l30, Math.round(p.cover)]; })(),
    [30, 6, 90, 10]);
  eq('Ridhi: under 30 days = Red and Sage (2); Blue 450 days; Ivory sells under 30 a month, not judged', [inv.SP.nLow, inv.SP.judged], [2, 3]);
  const c1 = strip(cpc[0].html);
  ok('CPC 1: Olive Green 18x18 has 30 available, reserved "—" (that read has no reserved column), 1.5 a day, 20 days (warn)',
    /^Olive Green Pillow Cover 18 x 18 has 30 available \(reserved: — \), sells 1\.5 a day — about 20 days of stock\.$/.test(c1) && cpc[0].sev === 'warn', c1);
  ok('…the "—" carries its reason on hover', /class="dash-na" title="this stock read has no reserved column"/.test(cpc[0].html));
  ok('All 1: the same Red, with its brand "(Ridhi)"', /^Red Rectangle Tablecloth 60 x 90 \(Ridhi\) has 20 available/.test(strip(all[0].html)), strip(all[0].html));
  // 2 · the count under 30 days
  eq('2: Ridhi 2 · CPC 1 · All 3 products under 30 days', [sp, cpc, all].map(ps => strip(ps[1].html)), ['2 products selling 30+ a month are under 30 days of stock.',
    '1 product selling 30+ a month is under 30 days of stock.', '3 products selling 30+ a month are under 30 days of stock.']);
  // 3 · ads
  ok('3 Ridhi: ad spend $40 this week (its days so far; last week $100), TACoS 8%, ▼ 2 pts vs last week (green)',
    /^Ad spend this week \$40 \(\d\/7 days so far\); last week \$100 · TACoS 8% , ▼ 2 pts vs last week\.$/.test(strip(sp[2].html)) && /class="is-up">▼ 2 pts/.test(sp[2].html), strip(sp[2].html));
  ok('3 CPC: $30, TACoS 15% (▲ 5 pts vs 10%) → red, and a thing to watch', /\$30 .*TACoS 15% , ▲ 5 pts vs last week/.test(strip(cpc[2].html)) && /class="is-dn"/.test(cpc[2].html) && cpc[2].sev === 'warn', strip(cpc[2].html));
  // 4 · colours
  eq('4 Ridhi: Sage Green +10.0 pts, Navy −15.0 pts (a fall of 2+ pts: to watch)', [strip(sp[3].html), sp[3].sev],
    ['Fastest-growing colour: Sage Green +10.0 pts ; fastest-falling: Navy −15.0 pts (share of units, the last 3 complete months vs the same months last year) .', 'warn']);
  ok('4 All: the biggest rise and the biggest fall of either brand, with their brand', /Olive \(CPC\) \+12\.0 pts ; fastest-falling: Navy \(Ridhi\) −15\.0 pts/.test(strip(all[3].html)), strip(all[3].html));
  // 5 · listings
  eq('5: listings per brand and the refresh (IST, as the listing screens say it)', [strip(sp[4].html), strip(all[4].html), sp[4].sev],
    ['Ridhi 3 listings (2 products) · last refreshed 24 Nov 13:14 .', 'Ridhi 3 listings (2 products) · CPC 2 listings (1 product) · last refreshed 24 Nov 13:14 .', 'ok']);
  // the story picks the most urgent: Ridhi's crit stock; CPC's first warn (its stock, before TACoS and the colours)
  C.run("DASH.brand = 'SP'");
  ok('Ridhi\'s story: "The one thing to watch: Red … has only about 5 days of stock left (20 available)."', /The one thing to watch: Red Rectangle Tablecloth 60 x 90 has only about 5 days of stock left \(20 available\)\. Sales Dashboard figures · nightly run/.test(strip(C.run('DASH_PAINT.headline()'))), strip(C.run('DASH_PAINT.headline()')));
  C.run("DASH.brand = 'CPC'");
  ok('CPC\'s story: its first warn, the Olive stock', /The one thing to watch: Olive Green Pillow Cover 18 x 18 has only about 20 days of stock left \(30 available\)\./.test(strip(C.run('DASH_PAINT.headline()'))), strip(C.run('DASH_PAINT.headline()')));
  // the warn and old cases
  const old = loaded({ lmAt: '2026-11-22 13:14' });
  const o5 = P(old, 'SP')[4];
  eq('5: a listing cache older than a day → amber, and a thing to watch', [o5.sev, /class="is-old">22 Nov 13:14/.test(o5.html), o5.watch], ['warn', true, 'the listing data is older than a day (last refreshed 22 Nov 13:14)']);
  const tac = P(loaded({ spSpend: 70 }), 'SP')[2];
  eq('3: Ridhi TACoS 14% (▲ 4 pts) → a thing to watch', [tac.sev, tac.watch], ['warn', 'TACoS rose 4 pts to 14% this week']);
}
{
  // empty: no stock saved, no per-day sales, Sales Analysis never built, a listing cache with no listings
  const C = loaded({ noStock: true });
  const p = P(C, 'SP');
  eq('no stock saved → points 1 and 2 are "—" with the reason', [p[0].state, p[0].why, p[1].state], ['none', 'no stock saved yet (Listing Health or Inventory Age refresh saves it)', 'none']);
  ok('…shown as "—" with that reason beside it in words (a phone has no mouse tip), no number', /^<span class="dash-na" title="no stock saved yet/.test(p[0].html) && strip(p[0].html) === '— no stock saved yet (Listing Health or Inventory Age refresh saves it)', strip(p[0].html));
  const nd = P(loaded({ noDaily: true }), 'SP');
  eq('no per-day sales → nothing is judged, said in words (no made-up days)', [nd[0].state, strip(nd[0].html), strip(nd[1].html)],
    ['ok', 'No product sells 30 or more a month, so none is judged for stock yet.', 'No product selling 30+ a month is under 30 days of stock.']);
  const ns = P(loaded({ sa: { SP: null, CPC: null } }), 'SP')[3];
  eq('Sales Analysis not built → "—", why', [ns.state, ns.why], ['none', 'Sales Analysis has not been built for Ridhi yet']);
  const half = P(loaded({ sa: { SP: SA.SP, CPC: null } }), 'ALL')[3];
  ok('All with only Ridhi built: Ridhi\'s colours, no brand tag needed', half.state === 'ok' && /Sage Green \+10\.0 pts/.test(strip(half.html)), strip(half.html));
  const L = loaded();
  L.run('LM.list = { SP: null, CPC: null }; LM.v++; DASH.memo = {};');
  const nl = P(L, 'SP')[4];
  eq('a listing cache with no Ridhi listings → "—", why', [nl.state, nl.why], ['none', 'the listing cache holds no Ridhi listings yet']);
}

console.log('== 4. the page ==');
{
  const C = loaded({ brand: 'SP' });
  C.run("auth = { currentUser: { displayName: 'Vansh Kumar', email: 'vansh.k@example.com' } }; dashRender();");
  const root = C.$('dashRoot').innerHTML;
  const order = ['dash-top', 'dash-logo', 'your end-to-end seller partner', 'dash-now', 'data-dash-brand="SP"', 'dash-left', 'dash-hello', 'dash-headline', 'dash-points', 'dash-right', 'Are we OK today?', 'dash-ring', 'dash-cards', 'Open the full Sales story']
    .map(k => root.indexOf(k));
  ok('the order: top bar (logo, tagline, date and time, brand switch) · the Briefing (greeting, headline, points) · the Pulse (ring, cards, button)',
    order.every((x, i) => x >= 0 && (i === 0 || x > order[i - 1])), order);
  ok('the greeting: the time of day and the signed-in person\'s first name', /<p class="dash-hello">Good (morning|afternoon|evening), Vansh\. Here is your business in two minutes\.<\/p>/.test(root), root.slice(0, 900));
  ok('the date and the time in the top bar', /class="dash-now">\w+day,? \d{1,2} November 2026 · \d\d:\d\d</.test(root), (root.match(/class="dash-now">[^<]*/) || [''])[0]);
  ok('the button opens the Sales Dashboard', /<button type="button" class="dash-cta" data-dash-open="sales">Open the full Sales story/.test(root));
  const head = C.$('dash-headline').innerHTML, ring = C.$('dash-ring').innerHTML, cards = C.$('dash-cards').innerHTML, pts = C.$('dash-points').innerHTML;
  const d = C.run('DASH_CALC.sales()').SP;
  ok('the headline is the big serif line, written from the Sales Dashboard\'s month', /<h2 class="dash-headline is-up"[^>]*>November is going well: \$[\d.]+k so far, \+\d+% vs last year\.<\/h2>/.test(head), head);
  ok('the ring\'s centre: month sales, % vs LY, "X% of ~$Y projected" — the same numbers', strip(ring).includes(C.run(`brfCompact(${d.mtd})`)) && strip(ring).includes(`% vs LY ${Math.round(d.mtd / d.proj * 100)}% of ~${C.run(`brfCompact(${d.proj})`)} projected`) && /^\$[\d.]+k \+\d+% vs LY/.test(strip(ring)), strip(ring));
  ok('the three small cards: Yesterday (▲ vs the same weekday), Year to date, TACoS 8% ▼ 2 pts (green: lower is better)',
    /Yesterday \$[\d,]+ ▲ [\d.]+% vs Mon 24 Nov last year Year to date \$[\d.]+[kM] ▲ [\d.]+% vs last year TACoS 8% ▼ 2 pts vs last week/.test(strip(cards)) && /dash-chg is-up"><span aria-hidden="true">▼<\/span> 2 pts/.test(cards), strip(cards));
  ok('each point opens its module: Variation Insights, Product Performance, Sales Analysis, Listing Health', ['vins', 'vins', 'ppcn', 'sa', 'health'].every((t, i) => (pts.match(/data-dash-open="(\w+)"/g) || [])[i] === `data-dash-open="${t}"`), pts.match(/data-dash-open="\w+"/g));
  ok('…each with its coloured tag; the most urgent (Ridhi\'s crit stock) is marked', ['is-inv', 'is-inv', 'is-ads', 'is-sales', 'is-list'].every(c => pts.includes(`dash-tag ${c}`)) && /class="dash-pt is-crit is-urgent"/.test(pts));
  // every dollar figure on the page is one the Sales Dashboard or PPC & Organic gave
  const page = strip(head + ring + cards + pts);
  const allowed = new Set([d.mtd, d.proj, d.yest, d.ytd, 40, 100].flatMap(v => [C.run(`DASH_FMT.money(${v})`), C.run(`brfCompact(${v})`)]));
  const seen = page.match(/\$[\d,.]+[kM]?/g) || [];
  ok('no made-up money: every $ figure on the page is a loaded one', seen.length >= 6 && seen.every(x => allowed.has(x)), seen.filter(x => !allowed.has(x)));
  // the brand switch changes every figure
  const look = b => { C.run(`DASH.brand = '${b}'`); return ['headline', 'ring', 'cards', 'points'].map(id => strip(C.run(`DASH_PAINT.${id}()`))); };
  const [lsp, lcpc, lall] = ['SP', 'CPC', 'ALL'].map(look);
  ok('Ridhi / CPC / All: every slot shows other figures', [0, 1, 2, 3].every(i => lsp[i] !== lcpc[i] && lcpc[i] !== lall[i] && lsp[i] !== lall[i]), [lsp[1], lcpc[1], lall[1]]);
}
{
  // a month behind last year: red words, a red ring
  const C = loaded({ down: true, brand: 'ALL' });
  const head = C.run('DASH_PAINT.headline()'), ring = C.run('DASH_PAINT.ring()');
  ok('month down: "November is behind last year: … −…% vs last year." in red', /<h2 class="dash-headline is-down"[^>]*>November is behind last year: \$[\d.]+k so far, −\d+% vs last year\.<\/h2>/.test(head), strip(head));
  ok('…the ring red, its % vs LY red', /dash-ring-fg is-down/.test(ring) && /dash-ring-chg is-dn"><span data-cu="-[\d.]+" data-fmt="chg" data-k="ringc">−\d+%<\/span> vs LY/.test(ring), ring.slice(0, 600));
}
{
  // loading: skeletons, no numbers
  const C = app(NOW);
  C.run("adBrands = () => ['SP', 'CPC']; DASH.brand = 'SP';");
  const html = ['headline', 'ring', 'cards', 'points'].map(id => C.run(`DASH_PAINT.${id}()`)).join('');
  ok('nothing loaded yet: skeletons in every slot', ['headline', 'ring', 'cards'].every(id => /dash-sk/.test(C.run(`DASH_PAINT.${id}()`))) && (C.run('DASH_PAINT.points()').match(/dash-sk/g) || []).length === 10);
  ok('…and not one figure on screen: no $, no %, no digit but the five point numbers', !/\$|%/.test(strip(html)) && (strip(html).match(/\d+/g) || []).join(',') === '1,2,3,4,5', strip(html));
  // failed, not in the access
  C.run("DASH.st.sales = { s: 'fail', why: 'the backend did not answer' }; DASH.st.inv = { s: 'fail', why: 'boom' }; TAB_OK = t => t !== 'sa' && t !== 'ppcn' && t !== 'weekly'; DASH.memo = {};");
  const ps = C.run('dashPoints()');
  eq('a source that failed → "—" with why; one not in the access → "—", "not in your access"', [ps[0].state, ps[0].why, ps[2].why, ps[3].why],
    ['none', "couldn't load just now (boom)", 'not in your access', 'not in your access']);
  ok('…a point not in the access is not a button (nothing to open)', !/data-dash-open="sa"/.test(C.run('DASH_PAINT.points()')) && !/data-dash-open="ppcn"/.test(C.run('DASH_PAINT.points()')));
  ok('sales failed: the headline and the ring say "—" with the reason, no number', /dash-na" title="couldn&#39;t|dash-na" title="couldn't load just now \(the backend did not answer\)"/.test(C.run('DASH_PAINT.headline()'))
    && /dash-na/.test(C.run('DASH_PAINT.ring()')) && !/\$/.test(C.run('DASH_PAINT.ring()')), C.run('DASH_PAINT.headline()'));
  // (2 Jan 2027) the same in words on the page: the line above the headline, the points, the ring and the cards
  const why = strip(C.run('DASH_PAINT.why()'));
  eq('the line above the headline names them with the reason, and "Try again"', why, 'The sales figures could not be read: the backend did not answer. The stock figures could not be read: boom. Try again');
  ok('…its button is the shared "Try again"; the line is read out once', /data-pkretry="dash"/.test(C.run('DASH_PAINT.why()')) && !/role="alert"/.test(C.run('DASH_PAINT.why()')));
  ok('…a source that is not in the access is not named', !/advertising|Sales Analysis/.test(why));
  eq('the points, the ring and the cards say it too, without a mouse', [strip(C.run('dashPoints()')[0].html), strip(C.run('DASH_PAINT.ring()')), /Yesterday — couldn't load just now Year to date — couldn't load just now TACoS — not in your access/.test(strip(C.run('DASH_PAINT.cards()')))],
    ["— couldn't load just now", "— couldn't load just now", true]);
  C.run("DASH.st.sales = { s: 'timeout' }; DASH.st.inv = { s: 'timeout' }; DASH.memo = {};");
  eq('two with the same reason: one sentence', strip(C.run('DASH_PAINT.why()')), 'The sales figures and the stock figures could not be read: it took longer than 15 seconds. Try again');
  C.run("DASH.st.sales = { s: 'loading', was: 'boom' }; DASH.st.inv = { s: 'loading' }; DASH.memo = {};");
  ok('tried again: the line stays till the answer is in; one that loads for the first time is not in it', /^The sales figures could not be read: boom\./.test(strip(C.run('DASH_PAINT.why()'))) && !/stock/.test(C.run('DASH_PAINT.why()')));
  eq('everything read: no line at all', loaded().run('DASH_PAINT.why()'), '');
  // a copy kept from the last visit: shown at once, amber, "updating…"
  const K = loaded({ brand: 'SP' });
  K.run("dashStore('sales'); dashStore('inv'); DASH.st.sales = { s: 'loading' }; DASH.st.inv = { s: 'loading' }; DASH.memo = {};");
  const kh = K.run('DASH_PAINT.headline()');
  ok('a kept copy: the figures at once, the "as of" amber and "updating…"', /November is going well/.test(kh) && /class="dash-asof is-old"[^>]*>Sales Dashboard figures · as of [^<]*· updating…/.test(kh), strip(kh));
  ok('…the points from the kept copy are marked amber too', /class="dash-pt is-crit is-old/.test(K.run('DASH_PAINT.points()')));
  K.run("DASH.st.sales = { s: 'fail', why: 'boom' }; DASH.memo = {};");
  eq('…and when the new ones cannot be read, the line says the amber ones are the last ones read', strip(K.run('DASH_PAINT.why()')), 'The sales figures could not be read: boom. The figures in amber are the last ones read. Try again');
  // no sales at all: "$0" is real here, but no projection and no %
  const Z = app(NOW);
  Z.run("SD = { at: '2026-11-24 04:10', d: { SP: {}, CPC: {} } }; DASH.st.sales = { s: 'ok' }; DASH.brand = 'SP'; DASH.memo = {};");
  ok('no sales recorded: "November so far: $0.", no projection, the ring "—" with why', /November so far: \$0\./.test(strip(Z.run('DASH_PAINT.headline()'))) && /No month projection yet/.test(strip(Z.run('DASH_PAINT.headline()')))
    && /dash-na" title="no month projection yet/.test(Z.run('DASH_PAINT.ring()')) && /— no month projection yet: no sales in the last 7 complete days/.test(strip(Z.run('DASH_PAINT.ring()'))), strip(Z.run('DASH_PAINT.headline()')));
}
later(async () => {
  // the loaders hand the reason on, and "Try again" reads only what failed
  const C = app(NOW), asked = [];
  const net = { down: true };
  C.net = net; C.asked = asked;
  C.run(`API = { url: 'x' }; adBrands = () => ['SP', 'CPC']; DASH.brand = 'SP'; SD = { at: '', d: {} }; SD_BUSY = null; db = {}; doc = (d, c, id) => c + '/' + id;
    ensureSales = async () => { asked.push('sales'); SD_BAD.hist = net.down ? 'the line is down' : ''; if (!net.down) SD = ${JSON.stringify(salesFixture({}))}; };
    getDoc = async ref => { asked.push(ref); if (net.down) throw new Error('Failed to fetch'); return { exists: () => false, data: () => null }; };
    stockSnap = async b => { asked.push('stock ' + b); if (net.down) throw new Error('Failed to fetch'); return { exists: () => false }; };
    vinsLoad = async force => { asked.push('vins' + (force ? ' again' : '')); VINS.L = Object.assign(${JSON.stringify(viL({ noStock: true }))}, { stockOk: !net.down }); return VINS.L; };
    lmAsk = async () => { LM.meta = net.down ? null : { finishedAt: 1 }; LM.state = net.down ? 'err' : 'ok'; LM.err = net.down ? 'no answer' : ''; };
    lmSettled = async () => { if (!LM.ready) { LM.ready = true; await lmAsk(); } };          // answers once: after that only lmRefresh asks the backend
    lmRefresh = async () => { asked.push('listings again'); await lmAsk(); };`);
  await C.run('Promise.all(Object.keys(DASH_KEYS).map(dashRun))');
  const WHY = 'Sellora could not reach the database — check your internet connection and try again';
  eq('nothing could be read: each source keeps its reason, in words', C.run('Object.fromEntries(Object.keys(DASH_KEYS).map(k => [k, DASH.st[k].s + ": " + DASH.st[k].why]))'),
    { sales: 'fail: the line is down', ads: 'fail: ' + WHY, inv: 'fail: ' + WHY, sa: 'fail: ' + WHY, lc: 'fail: no answer' });
  eq('…the line puts the same reasons together', strip(C.run('DASH_PAINT.why()')), `The sales figures could not be read: the line is down. The advertising figures, the stock figures and the colours of Sales Analysis could not be read: ${WHY}. The listing counts could not be read: no answer. Try again`);
  C.run("DASH.st.ads = { s: 'ok' }"); asked.length = 0; net.down = false;
  await C.run('dashAgain()');
  ok('"Try again": only what failed is read again, the stock and the listings from the backend', asked.includes('sales') && asked.includes('vins again') && asked.includes('listings again') && !asked.includes('audit/weekly'), asked);
  eq('…and the line is gone', [C.run('DASH_PAINT.why()'), C.run('Object.values(DASH.st).map(s => s.s).join()')], ['', 'ok,ok,ok,ok,ok']);
  C.run("SD = { at: '', d: {} }; ensureSales = async () => { SD_BAD.hist = 'none yet'; }; DASH.st.sales = null; DASH.memo = {}; localStorage.removeItem(DASH_LS.cache);");
  await C.run("dashRun('sales')");
  eq('no nightly run yet: said as it is', strip(C.run('DASH_PAINT.why()')), 'The sales figures could not be read: the nightly run has not made any yet. Try again');
});
{
  const css = read(path.join(__dirname, '..', 'src', 'styles.css'));
  const a = css.indexOf('THE PAGE: "BRIEFING + PULSE"'), block = css.slice(a, css.indexOf('/* Listing Health "New (30 days)"', a));
  ok('the CSS: two columns, the Pulse under the Briefing at 900 px and below', /#paneDash \.dash-body\{display:grid;grid-template-columns:minmax\(0,1\.7fr\) minmax\(300px,1fr\)/.test(block)
    && /@media \(max-width:900px\)\{\s*#paneDash \.dash-body\{grid-template-columns:minmax\(0,1fr\)\}/.test(block));
  ok('…the headline in Fraunces (loaded with the page\'s fonts)', /--d-serif:"Fraunces",var\(--serif\)/.test(block) && /family=Fraunces:opsz,wght@9\.\.144,400\.\.600/.test(read(path.join(__dirname, '..', 'src', 'index.html'))));
  ok('…tokens only: no fixed colour in the Dashboard\'s CSS', !/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/.test(block.replace(/\/\*[\s\S]*?\*\//g, '')));
  ok('…the four module tags have their own colours', ['is-inv', 'is-ads', 'is-sales', 'is-list'].every(c => block.includes(`.dash-tag.${c}{`)));
  ok('…no motion with reduced motion', /@media \(prefers-reduced-motion:reduce\)\{ #paneDash \*/.test(block));
  const js = read(path.join(APP, 'core', 'dashboard.js'));
  ok('the Dashboard writes nowhere but this browser: no setDoc / addDoc / an Amazon refresh', !/setDoc|addDoc|updateDoc|baCallNet|route: 'ai/.test(js));
  ok('the old page is gone: no KPI row, no chart, no New listings / Wins cards', !/dash-kpis|dashChartHtml|cNew|cWins|cVi\b/.test(js));
}

console.log('== 5. New listings (listing/new-listings.js, read by Listing Health): the date, its source, the relisting rule, the status ==');
const LMX = {
  'SP|SP-N1': { cr: '2026-11-20T03:00:00Z', as: 'BUYABLE,DISCOVERABLE' },        // 19 Nov in PT
  'SP|SP-N3': { cr: '2026-11-01T12:00:00Z', as: 'BUYABLE' },                     // the report's open date (30 Oct) is earlier
  'CPC|CPC-N1': { cr: '', as: 'DISCOVERABLE' },                                   // not buyable
};
const ROWS = {
  SP: [
    { sku: 'SP-N1', asin: 'B0N1', parent: 'P1', title: 'Ridhi Block Print Napkin Set of 4', qty: 10, status: 'Active', opened: '' },
    { sku: 'SP-N2', asin: 'B0N2', parent: 'P2', title: 'Ridhi Table Runner', qty: 5, status: 'Active', opened: '2026-11-10' },
    { sku: 'SP-N3', asin: 'B0N3', parent: 'P3', title: 'Ridhi Quilt', qty: 0, status: 'Active', opened: '2026-10-30' },
    { sku: 'SP-R1', asin: 'B0R1', title: 'sold before', qty: 3, status: 'Active', opened: '2026-11-15' },
    { sku: 'SP-OLD', asin: 'B0OLD', title: 'old one', qty: 3, status: 'Active', opened: '2024-05-01' },
    { sku: 'SP-R2-NEW', asin: 'B0OLD', title: 'a new SKU on an old product', qty: 3, status: 'Active', opened: '2026-11-18' },
    { sku: 'SP-R3', asin: 'B0R3', title: 'weekly sold before', qty: 3, status: 'Active', opened: '2026-11-12' },
    { sku: 'SP-R4', asin: 'B0R4', title: 'sent before', qty: 3, status: 'Active', opened: '2026-11-16' },
    { sku: 'SP-L1', asin: 'B0L1', title: 'Made in Create Listing', qty: null, status: '', opened: '', lmAdded: true },
    { sku: 'SP-S1', asin: 'B0S1', title: 'Seen after the snapshot', qty: 2, status: 'Active', opened: '', lmAdded: true },
    { sku: 'SP-U1', asin: 'B0U1', title: 'no date anywhere', qty: 2, status: 'Active', opened: '' },
  ],
  CPC: [{ sku: 'CPC-N1', asin: 'B0C1', title: 'CPC Pillow Cover', qty: 4, status: 'Active', opened: '2026-11-23' }],
};
const DAILY = { d: { B0N1: { '2026-11-21': [3, 89.97] }, B0R1: { '2026-10-20': [1, 20] }, B0S1: { '2026-11-23': [1, 15] }, B0N2: { '2026-11-22': [0, 0] } }, from: '2026-10-11', upTo: '2026-11-23' };
const WEEKLY_ROWS = { B0R3: { brand: 'SP', weeks: { '2026-09-27': { u: 2, rev: 40 } } }, B0N2: { brand: 'SP', weeks: { '2026-11-08': { u: 2, rev: 50 } } } };
const LHR = [
  { brand: 'SP', sku: 'SP-R4', at: Date.parse('2026-11-02T20:00:00Z'), screen: 'Listing Health', result: 'accepted' },
  { brand: 'SP', sku: 'SP-L1', at: Date.parse('2026-11-22T20:00:00Z'), screen: 'Create Listing', result: 'accepted' },
];
const inputJs = (o = {}) => `({ today: '2026-11-24', brands: ['SP', 'CPC'], rows: ${JSON.stringify(ROWS)}, snapAt: { SP: Date.parse('2026-11-21T20:00:00Z'), CPC: null },
  lm: (b, sku) => (${JSON.stringify(LMX)})[b + '|' + sku] || null, lh: ${JSON.stringify(LHR)},
  daily: ${JSON.stringify(o.daily === undefined ? DAILY : o.daily)}, weekly: { rows: ${JSON.stringify(WEEKLY_ROWS)}, at: '2026-11-24 05:10' } })`;
{
  const C = app(NOW);
  const res = C.run(`nlCompute(${inputJs()})`);
  const by = Object.fromEntries(res.items.map(it => [it.sku, it]));
  eq('the new ones: SP-L1, SP-S1, CPC-N1, SP-N1, SP-N2, SP-N3 (newest first; the "after" one by its bound)', res.items.map(it => it.sku), ['CPC-N1', 'SP-L1', 'SP-S1', 'SP-N1', 'SP-N2', 'SP-N3']);
  eq('Amazon\'s createdDate is a UTC time → the PT day (20 Nov 03:00 UTC = 19 Nov)', [by['SP-N1'].date, by['SP-N1'].srcText], ['2026-11-19', 'Amazon create date']);
  eq('both Amazon dates held → the earlier (the report\'s open date 30 Oct)', [by['SP-N3'].date, by['SP-N3'].srcText], ['2026-10-30', 'Amazon open date']);
  eq('no Amazon date, a Create Listing send in Listing History → that day', [by['SP-L1'].date, by['SP-L1'].src], ['2026-11-22', 'lh']);
  eq('no Amazon date, no History: added after the 21 Nov snapshot → "after 21 Nov", a bound (≤ 2 days), never a guessed day',
    [by['SP-S1'].date, by['SP-S1'].after, by['SP-S1'].approx, by['SP-S1'].maxDays, by['SP-S1'].src], ['', '2026-11-21', true, 2, 'snapshot']);
  eq('no date anywhere → not counted (1 undated)', [!by['SP-U1'], res.undated], [true, 1]);
  eq('sources used: Amazon 4 · snapshot 1 · Listing History 1', res.src, { amazon: 4, snapshot: 1, lh: 1 });
  const rel = Object.fromEntries(res.relisted.map(r => [r.sku, r.why]));
  eq('relistings, not new: SP-R1, SP-R2-NEW, SP-R3, SP-R4', Object.keys(rel).sort(), ['SP-R1', 'SP-R2-NEW', 'SP-R3', 'SP-R4']);
  ok('…SP-R1: its ASIN sold on 20 Oct, before its 15 Nov date (the per-day cache)', /sold on 20 Oct/.test(rel['SP-R1']), rel['SP-R1']);
  ok('…SP-R2-NEW: the same product was listed earlier as SP-OLD', /same product \(B0OLD\) was listed earlier as SP-OLD/.test(rel['SP-R2-NEW']), rel['SP-R2-NEW']);
  ok('…SP-R3: sold in the week of 27 Sep (the weekly store)', /week of 27 Sep/.test(rel['SP-R3']), rel['SP-R3']);
  ok('…SP-R4: a Listing History send on 2 Nov, before its 16 Nov date', /Listing History has a send for it on 2 Nov/.test(rel['SP-R4']), rel['SP-R4']);
  ok('the old SKU itself (2024) is not looked at', !by['SP-OLD'] && !rel['SP-OLD']);
  eq('status: N1 selling (3 units, $89.97 since listed)', [by['SP-N1'].state, by['SP-N1'].units, by['SP-N1'].rev, by['SP-N1'].salesSrc], ['selling', 3, 89.97, 'daily']);
  eq('status: N2 live (Active + stock, no cache read), 0 units → live, no sale yet', [by['SP-N2'].state, by['SP-N2'].live], ['nosale', true]);
  eq('status: N3 stock 0 → not live yet', [by['SP-N3'].state, by['SP-N3'].live], ['notlive', false]);
  eq('status: CPC-N1 Amazon says DISCOVERABLE, not BUYABLE → not live yet', by['CPC-N1'].state, 'notlive');
  eq('status: S1 (after the snapshot) sold 1 on 23 Nov → selling', by['SP-S1'].state, 'selling');
  eq('days since listed: N1 5, N2 14, N3 25, CPC-N1 1', ['SP-N1', 'SP-N2', 'SP-N3', 'CPC-N1'].map(s => by[s].days), [5, 14, 25, 1]);
  const s30 = C.run(`nlSummary(nlCompute(${inputJs()}), ['SP', 'CPC'], 30)`), s7 = C.run(`nlSummary(nlCompute(${inputJs()}), ['SP', 'CPC'], 7)`);
  eq('All, 30 days: 6 new · 2 selling · 1 live, no sale yet · 3 not live yet', [s30.n, s30.selling, s30.nosale, s30.notlive, s30.nodata], [6, 2, 1, 3, 0]);
  eq('All, 7 days: 4 (N1 5 days, L1 2, S1 ≤2, CPC-N1 1)', s7.n, 4);
  eq('top new listing: the Napkin Set, 3 units', [s30.top.name, s30.top.units], ['Ridhi Block Print Napkin Set of 4', 3]);
  eq('bars, 8 weeks (Sun 4 Oct … Sun 22 Nov): 0 0 0 1 0 1 1 2 (the "after" one has no day of its own)', s30.bars.map(b => b.n), [0, 0, 0, 1, 0, 1, 1, 2]);
  const sp = C.run(`nlSummary(nlCompute(${inputJs()}), ['SP'], 30)`), cpc = C.run(`nlSummary(nlCompute(${inputJs()}), ['CPC'], 30)`);
  eq('Ridhi 5 + CPC 1 = All 6; relisted counted per brand (4 · 0)', [sp.n, cpc.n, sp.relisted, cpc.relisted], [5, 1, 4, 0]);
  const w = C.run(`nlCompute(${inputJs({ daily: Object.assign({}, DAILY, { from: '2026-11-15' }) })}).items.find(it => it.sku === 'SP-N2')`);
  eq('per-day cache starts 15 Nov, N2 listed 10 Nov → the weekly store (week of 8 Nov: 2 units, $50) → selling', [w.salesSrc, w.units, w.rev, w.state], ['weekly', 2, 50, 'selling']);
  const none = C.run(`nlCompute(Object.assign(${inputJs({ daily: null })}, { weekly: null })).items.find(it => it.sku === 'SP-N2')`);
  eq('no sales store at all → units unknown ("no sales data"), never "no sale"', [none.units, none.state], [null, 'nodata']);
}

console.log('== 6. the three fixes (21 Dec 2026) ==');
{
  // 1 · the greeting: the signed-in person's first name; no comma when truly unknown; written again once the account is known
  const C = app(NOW);
  C.run("ME = { email: '' }; auth = { currentUser: null };");
  ok('no name known: "Good morning. Here is …" — no comma, no made-up name', /^Good (morning|afternoon|evening)\. Here is your business in two minutes\.$/.test(C.run('dashHelloText()')), C.run('dashHelloText()'));
  C.run("ME = { email: 'vansh@ridhihome.com' };");
  ok('…the account known a moment later: "Good morning, Vansh."', /^Good (morning|afternoon|evening), Vansh\. Here is your business in two minutes\.$/.test(C.run('dashHelloText()')), C.run('dashHelloText()'));
  C.run("auth = { currentUser: { displayName: 'Vishesh Gyanchandani', email: 'x@example.com' } };");
  ok('…the account\'s display name first: "Good morning, Vishesh."', /^Good \w+, Vishesh\./.test(C.run('dashHelloText()')), C.run('dashHelloText()'));
  const js = read(path.join(APP, 'core', 'dashboard.js'));
  ok('…and the greeting is written again then: on sign-in (once the account is read) and every 2 s while the Dashboard is on screen',
    /dashHello\(\);\s+\/\/ the page may have been drawn before the account was known[^\n]*\n\s+if \(typeof adsSettled === 'function'\) await adsSettled\(\);\n\s+dashPrefetch\(\);/.test(js) && /if \(dashShown\(\) && DASH\.rendered\) \{ dashClock\(\); dashHello\(\); \}/.test(js));
}
{
  // 2 · early in the week (Sunday 22 Nov, 10:00 PT: the week from Sun 22 Nov has no complete day yet): the last complete week
  const SUN = '2026-11-22T18:00:00Z';
  const C = loaded({ now: SUN });
  const ads = C.run('DASH_CALC.ads()');
  eq('PPC & Organic\'s figures: the week of 15 Nov (Ridhi $100 on $1,000 = 10%) against the week of 8 Nov (12%)', [ads.SP.wk, ads.SP.last.w, ads.SP.last.spend, ads.SP.tacos, ads.SP.prevTacos], ['last', '2026-11-15', 100, 10, 12]);
  const sp = P(C, 'SP'), cpc = P(C, 'CPC');
  ok('point 3: "Last week: $100 · TACoS 10%, ▼ 2 pts vs the week before." — not "$0 (0/7 days)"',
    /^Last week: \$100 · TACoS 10% , ▼ 2 pts vs the week before\. \(ad spend; this week has no complete day yet\)$/.test(strip(sp[2].html)) && !/0\/7/.test(sp[2].html), strip(sp[2].html));
  ok('…CPC (nothing the week before to compare with): "Last week: $40 · TACoS 10%."', /^Last week: \$40 · TACoS 10% \. \(ad spend; this week has no complete day yet\)$/.test(strip(cpc[2].html)), strip(cpc[2].html));
  C.run("DASH.brand = 'SP'");
  const cards = strip(C.run('DASH_PAINT.cards()'));
  ok('the TACoS card too: "TACoS 10% · last week · ▼ 2 pts vs the week before"', /TACoS 10% last week ▼ 2 pts vs the week before$/.test(cards), cards);
  const tac = P(loaded({ now: SUN, spSpend: 70 }), 'SP')[2];
  eq('…the running week (no complete day) does not count yet: its spend, however high, is not a thing to watch', [tac.sev, tac.watch], ['ok', '']);
  const tue = loaded().run('DASH_CALC.ads()');
  eq('Tuesday (2 complete days): this week again, as before', [tue.SP.wk, tue.SP.last.w, tue.SP.days], ['this', '2026-11-22', 2]);
  ok('…and the card says "TACoS" with "vs last week"', /TACoS 8% ▼ 2 pts vs last week$/.test(strip(loaded({ brand: 'SP' }).run('DASH_PAINT.cards()'))));
}
{
  // 3 · nothing available: "is out of stock", never "about 0 days of stock left"
  const C = app(NOW);
  const pts = top => C.run(`brfPoints({ inv: { state: 'ok', v: { top: ${JSON.stringify(top)}, nLow: 1, judged: 3, minL30: 30, coverDays: 30 } }, brands: ['SP'] })`);
  const out = pts({ name: 'Sage Napkin', q: 0, rsv: 3, l30: 90, cover: 0 })[0];
  eq('0 available: "Sage Napkin is out of stock (3 reserved), sells 3 a day." (crit)', [strip(out.html), out.sev, out.watch], ['Sage Napkin is out of stock (3 reserved), sells 3 a day.', 'crit', 'Sage Napkin is out of stock']);
  const story = C.run(`brfHeadline({ month: 'November', mtd: 1, mc: 1, ml: 1, proj: 2, doneDays: 5, rate7: 1 }, ${JSON.stringify([out])}).story`);
  ok('…the story: "The one thing to watch: Sage Napkin is out of stock." — no "0 days"', /The one thing to watch: Sage Napkin is out of stock\.$/.test(story) && !/0 days/.test(story), story);
  const thin = pts({ name: 'Red Runner', q: 1, rsv: null, l30: 90, cover: 1 / 3 })[0];
  ok('1 available, 3 a day: "less than a day of stock", never "about 0 days"', /^Red Runner has 1 available \(reserved: — \), sells 3 a day — less than a day of stock\.$/.test(strip(thin.html))
    && thin.watch === 'Red Runner has less than a day of stock left (1 available)', strip(thin.html));
}

console.log('== 7. the motion: the one switch, the numbers, the background, the CSS ==');
const RV_SRC = read(path.join(APP, 'core', 'reveal.js'));
const RV_DEF = (RV_SRC.match(/\nconst RV_MS = \{[^]*?\n\};/) || [''])[0];
const RVMS = new Function(RV_DEF + '\nreturn RV_MS;')();
{
  const C = loaded({ brand: 'SP' });
  eq('without core/reveal.js\'s timings (RV_MS) nothing moves: the engine is "none"', C.run('dashEngine()'), 'none');
  C.run(RV_DEF.replace('const RV_MS', 'globalThis.RV_MS'));
  eq('with them and ✨ on: it moves', C.run('dashEngine()'), 'css');
  C.run("store.selloraDashFx = '0'");
  eq('✨ off: nothing moves', C.run('dashEngine()'), 'none');
  C.run("delete store.selloraDashFx; window.matchMedia = q => ({ matches: /reduce/.test(q) });");
  eq('…nor when the computer asks for reduced motion', C.run('dashEngine()'), 'none');
  C.run('delete window.matchMedia');
  ok('the timings are RV_MS\'s: the points 60 ms apart, a count 800 ms, the ring 1 s, the glow every few seconds', RVMS.cascade === 60 && RVMS.count === 800 && RVMS.draw === 1000 && RVMS.pulse >= 3000 && RVMS.flash <= 800
    && C.run("[dashMv('cascade'), dashMv('count'), dashMv('draw'), dashPlan('points') - dashPlan('headline')].join()") === '60,800,1000,120', RVMS);
  // the numbers, on stand-in elements
  C.run(`DASH.eng = 'css'; DASH.cu.clear();
    globalThis.__mk = (k, v, fmt, txt) => { const n = $('cu-' + k + '-' + Math.random()); n.dataset = { cu: String(v), fmt, k }; n.textContent = txt; return n; };
    globalThis.__in = ns => ({ querySelectorAll: () => ns });`);
  C.run(`DASH.shown = { yest: 100, ytd: 5000 }; globalThis.__ns = [__mk('yest', 150, 'money', '$150'), __mk('ytd', 5000, 'compact', '$5,000')]; dashNumbers('cards', __in(__ns), 'swap', null);`);
  eq('fresh figures after the saved ones: only the number that changed counts over, and flashes', [C.run("__ns[0].classList.contains('dash-flash')"), C.run("__ns[1].classList.contains('dash-flash')"), C.run('[...DASH.cu.keys()]')], [true, false, ['yest']]);
  eq('…from the figure that was on screen, ending on the exact text', [C.run('__ns[0].textContent'), C.run("DASH.cu.get('yest').from"), C.run("DASH.cu.get('yest').end"), C.run("DASH.cu.get('yest').dur")], ['$100', 100, '$150', 800]);
  C.run(`DASH.cu.clear(); DASH.shown = { yest: 100 }; globalThis.__nb = [__mk('yest', 90, 'money', '$90')]; dashNumbers('cards', __in(__nb), 'brand', null);`);
  eq('another brand: counts over from the old figure — no flash', [C.run("__nb[0].classList.contains('dash-flash')"), C.run("DASH.cu.get('yest').from"), C.run("DASH.cu.get('yest').v")], [false, 100, 90]);
  C.run(`DASH.cu.clear(); DASH.shown = {}; globalThis.__ni = [__mk('ringv', 755000, 'compact', '$755k')]; dashNumbers('ring', __in(__ni), 'intro', { t0: 1000, base: 180 });`);
  eq('the page arriving: up from 0, in its slot\'s turn (t0 + its place + one cascade step)', [C.run('__ni[0].textContent'), C.run("DASH.cu.get('ringv').from"), C.run("DASH.cu.get('ringv').start")], ['$0', 0, 1240]);
  C.run(`DASH.cu.clear(); DASH.cu.set('ringv', { el: $('gone'), from: 0, v: 1000, fmt: DASH_FMT.compact, end: '$1,000', start: 0, dur: 800 }); performance.now = () => 400;
    DASH.shown = { ringv: 1000 }; globalThis.__nc = [__mk('ringv', 2000, 'compact', '$2,000')]; dashNumbers('ring', __in(__nc), 'swap', null);`);
  eq('a redraw while a number is still counting: it goes on from where it was (875 at half-way, ease-out), no jump', [C.run("Math.round(DASH.cu.get('ringv').from)"), C.run("DASH.cu.get('ringv').v"), C.run('__nc[0].textContent')], [875, 2000, '$875']);
  C.run(`performance.now = () => 0; DASH.cu.clear(); DASH.eng = 'none'; DASH.shown = { yest: 100 }; globalThis.__no = [__mk('yest', 150, 'money', '$150')]; dashNumbers('cards', __in(__no), 'swap', null);`);
  eq('✨ off: the exact figure at once, no count, no flash', [C.run('__no[0].textContent'), C.run('DASH.cu.size'), C.run("__no[0].classList.contains('dash-flash')")], ['$150', 0, false]);
}
{
  const js = read(path.join(APP, 'core', 'dashboard.js')), sc = read(path.join(APP, 'sales', 'sales-charts.js'));
  const css = read(path.join(__dirname, '..', 'src', 'styles.css'));
  ok('the background is the Sales Dashboard\'s own code — its wave lines (sdcLinePaths) and its dots (sdcDotsRun) — not a copy',
    /sdcLinePaths\(sdcSeeded\(7\)\)/.test(js) && /sdcDotsRun\(\{ cv, st: DASH\.bg, alive: /.test(js) && !/16807|\.arc\(|getContext/.test(js)
    && /function sdcDotsStart\(\) \{\s+sdcDotsRun\(/.test(sc) && /svg\.innerHTML = sdcLinePaths\(rnd\)/.test(sc));
  ok('…the dots stop by themselves off screen (another screen, the tab hidden, a phone, ✨ off) and start again when it comes back',
    /const dashBgMotion = \(\) => DASH\.rendered && DASH\.eng === 'css' && dashShown\(\) && !\(typeof sdcPhone === 'function' && sdcPhone\(\)\);/.test(js)
    && /if \(!dashShown\(\) \|\| hidden\) \{ dashStop\(\); dashDotsStop\(\); \} else dashDots\(\);/.test(js) && /if \(!o\.alive\(\) \|\| document\.hidden\) \{ ctx\.clearRect/.test(sc));
  ok('…its CSS is the Sales Dashboard\'s too: the --sx-* tokens, .sdx-bg, .sdx-glow, the dots canvas and the line colour, shared with #paneDash',
    /:is\(#paneSales, #paneVins, #paneDash, #panePlaudit\) \{\s+--sx-page/.test(css) && /:root\[data-theme="dark"\] :is\(#paneSales, #paneVins, #paneDash, #panePlaudit\) \{/.test(css)
    && ['.sdx-bg { position: fixed', '.sdx-glow { position: absolute', ':is(#sdxDots, #vinsDots, #dashDots, #plrDots) {', '.sdx-lines path { fill: none'].every(x => css.includes(':is(#paneSales, #paneVins, #paneDash, #panePlaudit) ' + x))
    && /:is\(#paneSales, #paneVins, #panePlaudit\) \{ position: relative; font-family: var\(--sx-font\)/.test(css));
  const a = css.indexOf('THE MOTION (21 Dec 2026)'), mv = css.slice(a, css.indexOf('/* narrower: the Pulse under the Briefing', a));
  const bare = mv.replace(/\/\*[\s\S]*?\*\//g, '');
  ok('the motion CSS: every time is a --mv-* variable of core/reveal.js, its fall-back the same number', a > 0 && (bare.match(/var\(--mv-(\w+),(\d+)ms\)/g) || []).length >= 10
    && [...bare.matchAll(/var\(--mv-(\w+),(\d+)ms\)/g)].every(m => RVMS[m[1]] === Number(m[2])) && !/\d+m?s\b/.test(bare.replace(/var\(--mv-\w+,\d+ms\)/g, '')));
  const kf = [...bare.matchAll(/@keyframes (dash\w+)\{([^@]*?\})\}/g)].map(m => [m[1], [...m[2].matchAll(/([a-z-]+):/g)].map(x => x[1])]);
  ok('…its loops move only transform and opacity (the drift, the glow, the flash)', kf.length === 3 && kf.every(([, props]) => props.every(p => p === 'transform' || p === 'opacity')), kf);
  ok('…and nothing moves without ✨: every animation and transition there is under #paneDash.dash-fx, and without it every one is off (not even a colour fades)',
    bare.split('\n').filter(l => /(animation|transition):(?!none)/.test(l)).every(l => l.includes('#paneDash.dash-fx'))
    && bare.includes('#paneDash:not(.dash-fx) *,#paneDash:not(.dash-fx) *::before,#paneDash:not(.dash-fx) *::after{transition:none!important;animation:none!important}'));
  const mjs = js.slice(js.indexOf('/* ================= MOTION'), js.indexOf('/* ================= OPENING A SCREEN'));
  ok('the motion code takes every time from RV_MS (dashMv): no time of its own but the 3-second safety net',
    mjs.length > 2000 && !/\b(?!3000\b)\d{3,}\b/.test(mjs.replace(/\d+px/g, '').replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, '')) && /dashMv\('count'\)/.test(mjs) && /dashMv\('draw'\)/.test(mjs));
  ok('…its entrances only give a FROM state (fill backwards), so a failed or cut move leaves the page in place', /fill: 'backwards'/.test(mjs) && !/fill: '(forwards|both)'/.test(mjs));
}

(async () => {
  console.log('== 8. what could not be read: the reason, and "Try again" (2 Jan 2027) ==');
  for (const fn of LATER) await fn();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(err => { console.error(err); process.exit(1); });
