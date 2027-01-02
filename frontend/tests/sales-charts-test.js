/* The Sales Dashboard charts (src/app/sales/sales-charts.js): they DRAW ONLY — every number comes from the Sales Dashboard's own sums.
 * Chapter 3 (21 Dec 2026): the windows, Compare to (last year / previous period / custom, day 1 beside day 1), Weekly (Sunday–Saturday,
 * part weeks), the totals row (complete days, "—" never +100%, ad spend never a made-up 0), Live (running totals by the hour, the "same
 * time" rule, the pickers, Ad spend off, the 5-minute timer, YOY never written) and full product names on hover.
 * Checks the per-day values (sales / units from sdDays, ad spend from Seller Central's ad totals), last year = the same weekday, the
 * monthly sums = sdSum, the smooth line (never overshoots, breaks at a gap), the y-axis top, and the annotations (at most 3, never
 * overlapping, only real deals typed in the Deal Calendar for the brand on view, plus last week's biggest mover).
 *   node tests/sales-charts-test.js */
const fs = require('fs'), path = require('path'), vm = require('vm');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra ? ' — ' + extra : '')); } };
const SRC = fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'sales', 'sales-charts.js'), 'utf8');
const shift = (iso, n) => new Date(Date.parse(iso + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);

function load(extra) {
  const ctx = vm.createContext(Object.assign({ console, Math, JSON, Number, String, Object, Array, Map, Set, Date, Intl, isFinite,
    SD_CH: 'SP', sdShift: shift, sdMoney: v => '$' + Math.round(v).toLocaleString('en-US'), T_MATCH: { biz: null, ads: null },
    localStorage: { getItem: () => null, setItem() {} } }, extra || {}));
  vm.runInContext(SRC + '\n;this.__x = { SDC, SDC_CDN, sdcValueOf, sdcNotes, sdcFmt };', ctx);
  return Object.assign(ctx.__x, { ctx });
}
// the Sales Dashboard's own days: Ridhi $100 + 2 units a day, CPC $50 + 1 — this year and last; and an old SHOP part ($20 a day),
// as a cache may still carry it: never counted (no Shopify since 19 Dec 2026)
const DAYS = { SP: {}, CPC: {}, SHOP: {} };
for (let i = 0; i < 800; i++) {
  const d = shift('2026-11-23', -i);
  DAYS.SP[d] = [100 + (i % 7), 2, 2]; DAYS.CPC[d] = [50, 1, 1]; DAYS.SHOP[d] = [20, 1, 1];
}
const sdDays = ch => DAYS[ch] || {};

(async () => {
  console.log('== the values per day: the Sales Dashboard\'s own days ==');
  {
    const X = load({ sdDays });
    ok('Ridhi sales on a day = sdDays(SP)[day][0]', X.sdcValueOf('sales')('2026-11-20') === DAYS.SP['2026-11-20'][0]);
    ok('Ridhi units = sdDays(SP)[day][1]', X.sdcValueOf('units')('2026-11-20') === 2);
    X.ctx.SD_CH = 'ALL';
    ok('All = Ridhi + CPC, as sdSum adds them — the SHOP part is never added', X.sdcValueOf('sales')('2026-11-20') === DAYS.SP['2026-11-20'][0] + 50);
    ok('a day nobody holds: no value (a gap, never 0)', X.sdcValueOf('sales')('2020-01-01') === null);
    X.ctx.SD_CH = 'SP';
    ok('last year = the same weekday 364 days back (Sat 21 Nov 2026 → Sat 22 Nov 2025)', new Date(shift('2026-11-21', -364) + 'T00:00:00Z').getUTCDay() === 6 && shift('2026-11-21', -364) === '2025-11-22');
  }
  console.log('== ad spend: Seller Central\'s ad totals (the Overview\'s definition) ==');
  {
    const ads = { d: { SP: { '2026-11-20': { sp: [1000, 50, 40.5, 0, 0], sb: [10, 1, 9.25], sd: [5, 1, 3] }, '2026-11-21': { sb: [1, 1, 99] } }, CPC: { '2026-11-20': { sp: [1, 1, 10] } } } };
    const X = load({ sdDays, T_MATCH: { biz: null, ads } });
    ok('SP + SB + SD spend on a day: $40.50 + $9.25 + $3 = $52.75', X.sdcValueOf('ads')('2026-11-20') === 52.75);
    ok('a day without Sponsored Products is not known (no value), as the Overview', X.sdcValueOf('ads')('2026-11-21') === null);
    X.ctx.SD_CH = 'ALL';
    ok('All = Ridhi + CPC', X.sdcValueOf('ads')('2026-11-20') === 62.75);
    const Y = load({ sdDays });
    ok('no matchAds loaded: no ad spend (never a made-up 0)', Y.sdcValueOf('ads')('2026-11-20') === null);
  }
  console.log('== the number formats and the settings ==');
  {
    const X = load({ sdDays });
    ok('money on the axis: $12k / $1.5k / $900; units as counts', X.sdcFmt('sales', 12000, true) === '$12k' && X.sdcFmt('sales', 1500, true) === '$1.5k' && X.sdcFmt('sales', 900, true) === '$900' && X.sdcFmt('units', 1234) === '1,234');
    ok('Story and ✨ on by default (a first visit)', X.SDC.mode === 'story' && X.SDC.fx === true);
    const Y = load({ sdDays, localStorage: { getItem: k => ({ sdxMode: 'compact', selloraDashFx: '0' }[k] || null), setItem() {} } });
    ok('the choices are remembered: Compact and ✨ off come back (✨ = the app\'s one switch, selloraDashFx)', Y.SDC.mode === 'compact' && Y.SDC.fx === false);
    const Z = load({ sdDays, localStorage: { getItem: k => ({ sdxFx: '0' }[k] || null), setItem() {} } });
    ok('the old page-only ✨ choice (sdxFx) no longer counts: the menu bar\'s ✨ decides', Z.SDC.fx === true);
    ok('the libraries: ECharts 5.5.1, and the Dashboard\'s own GSAP 3.12.5 + ScrollTrigger (one GSAP on the page), Lenis 1.1.13 — all jsDelivr, exact versions',
      /echarts@5\.5\.1/.test(X.SDC_CDN.echarts) && /gsap@3\.12\.5\/dist\/gsap\.min\.js/.test(X.SDC_CDN.gsap) && /gsap@3\.12\.5\/dist\/ScrollTrigger/.test(X.SDC_CDN.st)
      && /lenis@1\.1\.13/.test(X.SDC_CDN.lenis) && Object.values(X.SDC_CDN).every(u => u.startsWith('https://cdn.jsdelivr.net/npm/')));
  }
  console.log('== the annotations: real, at most 3, never overlapping ==');
  {
    const days = Array.from({ length: 90 }, (_, i) => shift('2026-08-26', i));
    const vals = days.map((d, i) => 100 + (i % 10) * 10);
    const xOf = i => 50 + i * 10, yOf = v => 300 - v;
    const plan = {
      'PA|2026-11-01': { t: 'LIGHTNING', v: 20 },             // Ridhi, in view
      'PB|2026-11-08': { t: 'PED', v: 15 },                   // Ridhi, in view
      'PC|2026-11-08': { t: 'COUPON', v: 5 },                 // CPC: not on the Ridhi chart
      'PD|2025-01-05': { t: 'DEAL', v: 10 },                  // long before the chart
      'PE|2026-10-04': { t: '' },                             // nothing planned
      'PF|2026-10-11': { t: 'BEST DEAL', v: 30 }, 'PG|2026-10-18': { t: 'PRICE DISC', v: 12 }, 'PH|2026-10-25': { t: 'DEAL', v: 8 },
    };
    const brands = new Map([['PA', 'SP'], ['PB', 'SP'], ['PC', 'CPC'], ['PF', 'SP'], ['PG', 'SP'], ['PH', 'SP']]);
    const X = load({ sdDays, D_PLAN: plan, dPlanSpan: (wk, p) => ({ start: wk, end: shift(wk, 6) }), dBrandOf: () => brands, parentName: (b, p) => 'Parent ' + p });
    const n = X.sdcNotes(days, vals, xOf, yOf, 'sales');
    ok('at most 3 annotations', n.length <= 3 && n.length > 0, n.map(a => a.text).join(' | '));
    ok('only deals typed for the brand on view, in view (never the CPC coupon, the old deal or an empty cell)', n.every(a => !/Coupon|Parent PC|Parent PD|Parent PE/.test(a.text)), n.map(a => a.text).join(' | '));
    ok('labels never overlap (a label that would touch another goes one row up, at most 2 rows)', n.every((a, i) => n.every((b, j) => i === j || a.row !== b.row || Math.abs(a.x - b.x) >= (a.w + b.w) / 2 + 6)) && n.every(a => a.row === 0 || a.row === 1));
    ok('each sits on its deal\'s highest day', n.every(a => vals[a.i] === Math.max(...days.map((d, i) => (d >= a.tip.match(/(\d{4}-\d\d-\d\d) →/)[1] && d <= a.tip.match(/→ (\d{4}-\d\d-\d\d)/)[1] ? vals[i] : -1)))));
    ok('a deal label names its type, % and parent: "Lightning 20% · Parent PA"', n.some(a => a.text === 'Lightning 20% · Parent PA') || n.length === 3, n.map(a => a.text).join(' | '));
    X.ctx.SD_CH = 'SP';
    const mover = { ok: true, wk: { L: '2026-11-15' }, movers: [{ name: 'Ridhi Napkins Set of 4', d: -120000, driver: { t: 'out of stock' } }] };
    const Y = load({ sdDays, D_PLAN: {}, dPlanSpan: () => ({}), dBrandOf: () => new Map(), viFor: () => mover, VI: { data: {} }, viMoney: c => (c < 0 ? '−' : '+') + '$' + Math.abs(c / 100) });
    const days2 = Array.from({ length: 30 }, (_, i) => shift('2026-10-25', i));
    const m = Y.sdcNotes(days2, days2.map(() => 50), xOf, yOf, 'sales');
    ok('last week\'s biggest mover is noted (Sales only), inside that week: "Ridhi Napkins Set of 4 −$1200"', m.length === 1 && m[0].k === 'mover' && days2[m[0].i] >= '2026-11-15' && days2[m[0].i] <= '2026-11-21' && /Ridhi Napkins Set of 4/.test(m[0].text), JSON.stringify(m));
    ok('…not on Units or Ad spend', Y.sdcNotes(days2, days2.map(() => 50), xOf, yOf, 'units').length === 0);
  }
  console.log('== the page: the approved chapters, every number still from renderSales ==');
  {
    const sd = fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'sales', 'sales-dashboard.js'), 'utf8');
    ok('renderSales calls sdcRender(today, yr, lyr); the old chart functions are gone', /if \(typeof sdcRender === 'function'\) sdcRender\(today, yr, lyr\)/.test(sd) && !/function sdChartDaily|function sdChartMonthly/.test(sd));
    ok('the monthly chart adds up months exactly as the Monthly Comparison table (sdSum, the same two date windows)',
      /sdSum\(`\$\{yr\}-\$\{mm\}-01`, last\)\[0\]/.test(SRC) && /sdSum\(`\$\{lyr\}-\$\{mm\}-01`, `\$\{lyr\}-\$\{mm\}-31`\)\[0\]/.test(SRC));
    const html = fs.readFileSync(path.join(__dirname, '..', 'src', 'index.html'), 'utf8');
    const pane = html.slice(html.indexOf('<div id="paneSales"'), html.indexOf('</div><!-- /paneSales -->'));
    const heads = [...pane.matchAll(/<h2 class="sdx-h">([^<]+)<\/h2>/g)].map(m => m[1]);
    ok('seven chapters, the preview\'s headings in order', JSON.stringify(heads) === JSON.stringify(['Sales today.', 'This week, explained.', 'Every day vs last year.', 'Your busiest days.', 'Your weekly rhythm.', 'Month by month.', 'The details.']), heads.join(' | '));
    ok('the order inside: the six numbers → this week → daily → calendar, top products → weekdays, channels → monthly → the tables → the Custom Range',
      ['class="sdx-kpis"', 'id="viBox"', 'id="sdChartDaily"', 'id="sdxHeat"', 'id="sdxTop"', 'id="sdxPolar"', 'id="sdxDonut"', 'id="sdChartMonthly"', 'id="sdTablesBtn"', 'id="sdPeriodBody"', 'id="sdrSales"']
        .map(k => pane.indexOf(k)).every((v, i, a) => v > 0 && (!i || v > a[i - 1])));
    ok('every number renderSales writes keeps its id (and each is there once)', ['sdToday', 'sdYest', 'sd7', 'sd7p', 'sdMtd', 'sdMtdp', 'sdProj', 'sdProjp', 'sdYtd', 'sdYtdp', 'sdBrandLabel',
      'sdPeriodBody', 'sdMonthlyBody', 'sdrSales', 'sdrQty', 'sdrItems', 'sdrAvg', 'sdSynced', 'sdFrom', 'sdTo', 'sdApply', 'sdRefresh', 'sdBrand', 'sdMsg', 'ncChipSd']
      .every(id => pane.split(`id="${id}"`).length === 2));
    ok('6 sparklines; the tables folded under "Show tables ▾"', (pane.match(/data-spark=/g) || []).length === 6 && /id="sdTables" hidden/.test(pane) && /Show tables ▾/.test(pane));
    ok('no "sample" anywhere on the page', !/sample/i.test(pane));
    ok('the libraries are not on the page: loaded only when the Sales Dashboard opens', !/<script[^>]+(echarts|lenis|ScrollTrigger)/i.test(html));
    const css = fs.readFileSync(path.join(__dirname, '..', 'src', 'styles.css'), 'utf8');
    const block = css.slice(css.lastIndexOf('/*', css.indexOf('THE SALES DASHBOARD AS CHAPTERS')), css.indexOf('@media (prefers-reduced-motion: reduce) { #paneSales'));
    // Sellora (16 Dec 2026): Variation Insights (#paneVins) wears the same look, so a rule may be :is(#paneSales, #paneVins) — read as #paneSales here
    // and (21 Dec 2026) Home → Dashboard (#paneDash) shares its --sx-* tokens and its story background (.sdx-bg, the glow, the dots, the line
    // colour): :is(#paneSales, #paneVins, #paneDash) — read as #paneSales too; the page's own look (type, cards, charts) stays the Sales page's.
    // (23 Dec 2026) Parent Performance (#panePlaudit) wears the whole look too
    const one = s => s.replace(/:is\(#paneSales, #paneVins(, #paneDash)?, #panePlaudit\)/g, '#paneSales').replace(/:is\(#sdxDots, #vinsDots(, #dashDots)?, #plrDots\)/g, '#sdxDots');
    const sels = [...one(block).replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/(^|[{}])\s*([^{}@]+?)\s*\{/g)].map(m => m[2].trim()).filter(s => s && !/^(from|to|\d)/.test(s));
    ok('the styles are the Sales page\'s only (and Variation Insights\', which shares them): every rule is under #paneSales (or the page behind it while it is open)',
      sels.length > 50 && sels.every(sel => sel.split(',').every(p => /#paneSales|body:has\(#paneSales:not\(\.hide\)\)/.test(p))), sels.filter(sel => !sel.split(',').every(p => /#paneSales|body:has\(#paneSales/.test(p))).slice(0, 3).join(' | '));
  }
  /* ===== CHAPTER 3: Compare to, Daily / Weekly, the totals row, Live (21 Dec 2026) and full names on hover — stand-in data only ===== */
  const T = '2026-12-21';                                       // a Monday (US Pacific)
  const dowOf = iso => new Date(iso + 'T00:00:00Z').getUTCDay();
  // the Sales Dashboard's days up to today: Ridhi $100 + the weekday (Saturday the most), 2 units; CPC $50, 1 unit
  const DAYS2 = { SP: {}, CPC: {} };
  for (let i = 0; i < 900; i++) { const d = shift(T, -i); DAYS2.SP[d] = [100 + dowOf(d), 2, 2]; DAYS2.CPC[d] = [50, 1, 1]; }
  const sdDays2 = ch => DAYS2[ch] || {};
  // a stand-in page: every element the code asks for by id is a plain object; the Ad spend button; a tip box made on demand
  const fakeDoc = () => {
    const els = {};
    const mk = id => els[id] || (els[id] = { id, textContent: '', innerHTML: '', hidden: false, value: '', max: '', className: '', style: {}, dataset: {},
      classList: { contains: () => false }, querySelector: () => null, setAttribute() {}, appendChild(c) { els[c.id] = c; } });
    const ads = { disabled: false, title: '', dataset: { m: 'ads' } };
    const doc = { hidden: false, visibilityState: 'visible', documentElement: { clientWidth: 1200 },
      getElementById: id => (id === 'sdcNameTip' ? els[id] || null : mk(id)),
      querySelector: sel => (/data-m="ads"/.test(sel) ? ads : null), querySelectorAll: () => [],
      createElement: tag => (tag === 'canvas' ? { getContext: () => null } : { setAttribute() {}, style: {}, dataset: {}, hidden: false, offsetWidth: 140, offsetHeight: 28 }),
      addEventListener() {} };
    return { els, ads, doc };
  };
  const C = { ink: '#111', muted: '#666', line: '#ddd', blue: '#0066cc', ly: '#aaa', card: '#fff', up: '#197d44', down: '#d70015', chip: '#eee', font: 'sans-serif', shadow: 'none' };
  const loadFull = extra => {
    const ctx = vm.createContext(Object.assign({ console, Math, JSON, Number, String, Object, Array, Map, Set, Date, Intl, isFinite, Promise,
      SD_CH: 'SP', sdShift: shift, sdToday: () => T, T_MATCH: { biz: null, ads: null }, sdDays: sdDays2, setTimeout, clearTimeout, getComputedStyle: () => ({ getPropertyValue: () => '' }),
      localStorage: { getItem: () => null, setItem() {} } }, extra || {}));
    vm.runInContext(SRC + `\n;this.__x = { SDC, SDC_MAKERS, sdcWindow, sdcCmpDefault, sdcCustomFix, sdcCmpDays, sdcWeeks, sdcSeries, sdcTotals, sdcSpan, sdcPctTxt,
      sdcValueOf, sdcNotes, sdcFitDx, sdcLiveDays, sdcLiveMerge, sdcLiveCum, sdcLiveSame, sdcLiveFrac, sdcLiveTime, sdcPickRange, sdcLiveGo, sdcLiveRead,
      sdcTeardown, sdcChartTips, sdcIsCut, sdcCtlPaint };`, ctx);
    return Object.assign(ctx.__x, { ctx });
  };
  console.log('== chapter 3: the windows and what they are compared with ==');
  {
    const X = loadFull();
    const w30 = X.sdcWindow('30', T), w90 = X.sdcWindow('90', T), ytd = X.sdcWindow('ytd', T);
    ok('30 days = the last 30 finished days and today so far (Nov 21 → Dec 21)', w30.days.length === 31 && w30.from === '2026-11-21' && w30.days[30] === T);
    ok('90 days = the last 90 finished days and today so far (Sep 22 → Dec 21)', w90.days.length === 91 && w90.from === '2026-09-22' && w90.days[90] === T);
    ok('This year = 1 Jan to today (355 days)', ytd.from === '2026-01-01' && ytd.days.length === 355 && ytd.days[354] === T);
    const ly = X.sdcCmpDays(w90.days, 'ly');
    ok('Last year = the same weekday 364 days back, day by day (today\'s rule)', ly.every((d, i) => d === shift(w90.days[i], -364) && dowOf(d) === dowOf(w90.days[i])));
    const p30 = X.sdcCmpDays(w30.days, 'prev');
    ok('Previous period (30 days) = as many days just before the window: Oct 21 → Nov 20', p30.length === 31 && p30[0] === '2026-10-21' && p30[30] === '2026-11-20' && shift(p30[30], 1) === w30.from);
    const pY = X.sdcCmpDays(ytd.days, 'prev');
    ok('Previous period (This year) = the same count of days just before 1 Jan', pY.length === 355 && pY[354] === '2025-12-31' && pY[0] === shift('2026-01-01', -355));
    ok('…and Custom starts from the previous period', JSON.stringify(X.sdcCmpDefault(w30.days)) === JSON.stringify({ from: '2026-10-21', to: '2026-11-20' }));
    const cu = X.sdcCustomFix('2026-10-10', '2026-10-01', T);
    ok('Custom dates: From after To are swapped; nothing after today; one missing → none yet',
      cu.from === '2026-10-01' && cu.to === '2026-10-10' && X.sdcCustomFix('2026-12-01', '2027-01-05', T).to === T && X.sdcCustomFix('', '2026-10-01', T) === null);
    const cd = X.sdcCmpDays(w30.days, 'custom', cu);
    ok('Custom lines up day 1 with day 1 (Nov 21 ↔ Oct 1, Nov 30 ↔ Oct 10)', cd[0] === '2026-10-01' && cd[9] === '2026-10-10' && w30.days[9] === '2026-11-30');
    ok('…a shorter compare leaves the extra days with no compare day', cd.slice(10).every(d => d === null) && cd.filter(Boolean).length === 10);
    const S = X.sdcSeries(w30.days, cd, () => 50, 'day');
    ok('…and so no grey value there: a gap (null), never 0', S.was.slice(10).every(v => v === null) && S.was.slice(0, 10).every(v => v === 50) && S.ty.every(v => v === 50));
  }
  console.log('== chapter 3: Weekly = Sunday–Saturday weeks ==');
  {
    const X = loadFull();
    const days = X.sdcWindow('90', T).days, W = X.sdcWeeks(days);
    ok('the window starts on a Tuesday: the first week is a part week of 5 days (Tue 22 → Sat 26 Sep), labelled by its first day',
      W[0].first === '2026-09-22' && W[0].last === '2026-09-26' && W[0].n === 5 && dowOf(W[0].last) === 6);
    ok('every week in between runs Sunday → Saturday (7 days)', W.slice(1, -1).every(w => w.n === 7 && dowOf(w.first) === 0 && dowOf(w.last) === 6));
    ok('the week holding today is a part week too (Sun 20 + Mon 21 Dec = 2 days)', W[W.length - 1].first === '2026-12-20' && W[W.length - 1].n === 2 && W[W.length - 1].last === T);
    ok('every day is in exactly one week', W.reduce((s, w) => s + w.n, 0) === 91);
    const cmp = X.sdcCmpDays(days, 'prev'), val = d => (d < '2026-09-22' ? 10 : 20);   // compare days 10 a day, this window 20 a day
    const S = X.sdcSeries(days, cmp, val, 'week');
    ok('a week\'s value adds up its days; its compare value adds up the MATCHING compare days only (a part week against a part week)',
      S.ty[0] === 100 && S.was[0] === 50 && S.ty[1] === 140 && S.was[1] === 70 && S.ty[S.ty.length - 1] === 40 && S.was[S.was.length - 1] === 20 && S.labels[0] === '2026-09-22');
    const cu = { from: '2026-06-01', to: '2026-06-02' };              // 2 compare days against a window of 90 days and today
    const S2 = X.sdcSeries(days, X.sdcCmpDays(days, 'custom', cu), () => 5, 'week');
    ok('…a week with no compare day at all has no grey point (null)', S2.was[0] === 10 && S2.was.slice(1).every(v => v === null));
  }
  console.log('== chapter 3: the totals row — complete days only, never +100%, never a made-up 0 ==');
  {
    const X = loadFull();
    const days = X.sdcWindow('30', T).days, cmp = X.sdcCmpDays(days, 'prev');
    const val = d => (d === T ? 1e6 : d === shift(T, -31) ? 5e5 : d >= days[0] ? 100 : 80);   // today and its compare day huge
    const t = X.sdcTotals(days, cmp, val, T);
    ok('today is left out on BOTH sides (30 complete days: $3,000 vs $2,400)', t.cur === 3000 && t.was === 2400 && t.n === 30, JSON.stringify(t));
    const sp = X.sdcSpan(days, cmp, T);
    ok('the line names the complete days: Nov 21 – Dec 20 vs Oct 21 – Nov 19, "complete days"', sp.from === '2026-11-21' && sp.to === '2026-12-20' && sp.cFrom === '2026-10-21' && sp.cTo === '2026-11-19' && sp.part === true);
    ok('% change: +25.0% / −10.0%; "—" when the compare total is 0 or missing (never +100%)',
      X.sdcPctTxt(2900, 2320) === '+25.0%' && X.sdcPctTxt(90, 100) === '−10.0%' && X.sdcPctTxt(100, 0) === '—' && X.sdcPctTxt(100, null) === '—' && X.sdcPctTxt(null, 100) === '—');
    const ads = { d: { SP: {} } };
    days.forEach((d, i) => { if (i < 25) ads.d.SP[d] = { sp: [0, 0, 10] }; });                 // Amazon has published 25 of the days
    cmp.forEach(d => { ads.d.SP[d] = { sp: [0, 0, 8] }; });
    const Y = loadFull({ T_MATCH: { biz: null, ads } });
    const a = Y.sdcTotals(days, cmp, Y.sdcValueOf('ads'), T, true);
    ok('ad spend: only the days Amazon has published (25 days: $250 vs their 25 compare days, $200) — a day not published yet is left out of both sides, never a 0', a.cur === 250 && a.was === 200 && a.n === 25, JSON.stringify(a));
    const sales = Y.sdcTotals(days, cmp, d => (d === days[3] ? null : 10), T);
    ok('…Sales and Units: every complete day (a day nobody holds adds nothing, and is not made a 0)', sales.cur === 290 && sales.was === 300 && sales.n === 29, JSON.stringify(sales));
    const cs = Y.sdcSpan(days, Y.sdcCmpDays(days, 'custom', { from: '2026-06-01', to: '2026-06-10' }), T);
    ok('…a shorter custom compare: the line can say both counts (30 days vs 10 days)', cs.n === 30 && cs.cn === 10 && cs.cFrom === '2026-06-01' && cs.cTo === '2026-06-10');
    const Z = loadFull();
    const none = Z.sdcTotals(days, cmp, Z.sdcValueOf('ads'), T, true);
    ok('…no ad figures at all: no total (shown "—"), never $0', none.cur === null && none.was === null && none.n === 0);
    const D = loadFull({ localStorage: { getItem: k => ({ sdcCmp: 'custom', sdcBy: 'week', sdcCmpDates: '2026-10-01|2026-10-20' }[k] || null), setItem() {} } });
    ok('Compare to, Daily / Weekly and the custom dates are remembered (sdcLs)', D.SDC.cmp === 'custom' && D.SDC.by === 'week' && D.SDC.custom.from === '2026-10-01' && D.SDC.custom.to === '2026-10-20');
    ok('…a first visit: Last year, Daily', X.SDC.cmp === 'ly' && X.SDC.by === 'day');
  }
  console.log('== chapter 3: Live — by the hour, against another day at the same time ==');
  {
    const X = loadFull();
    const rows = [{ sales: 10, units: 1 }, { sales: 5, units: 1 }, { sales: 20, units: 2 }];
    const cum = X.sdcLiveCum(rows, 'sales');
    ok('running totals by the hour: 0, 10, 15, 35, then nothing past the newest hour', cum.length === 25 && cum[0] === 0 && cum[1] === 10 && cum[2] === 15 && cum[3] === 35 && cum.slice(4).every(v => v === null));
    ok('…a whole (past) day runs to the end of the day', X.sdcLiveCum(rows, 'sales', true)[24] === 35 && X.sdcLiveCum(rows, 'units', true)[24] === 4);
    const day = Array.from({ length: 24 }, () => ({ sales: 10, units: 2 }));
    ok('"same time": the compare day\'s completed hours plus the same share of the current hour (3 hours read, half an hour gone: 10 + 10 + 5)',
      X.sdcLiveSame(day, 3, 0.5, true, 'sales') === 25 && X.sdcLiveSame(day, 3, 0.5, true, 'units') === 5);
    ok('…the whole day when the Live day is a past day', X.sdcLiveSame(day, 3, 0.5, false, 'sales') === 240);
    ok('…the share of the hour from the newest figures\' time, Pacific (6:30 PM → 0.5; at least 0.02; 1 on a past day)',
      Math.abs(X.sdcLiveFrac('2026-12-22T02:30:00Z', true) - 0.5) < 1e-9 && X.sdcLiveFrac('2026-12-22T02:00:00Z', true) === 0.02 && X.sdcLiveFrac('2026-12-22T02:30:00Z', false) === 1);
    ok('the time shown: "6:30 PM (PST)"', X.sdcLiveTime('2026-12-22T02:30:00Z') === '6:30 PM (PST)', X.sdcLiveTime('2026-12-22T02:30:00Z'));
    const L = (day0, cmp, o) => X.sdcLiveDays(Object.assign({ day: day0, cmp, dayPick: '', cmpPick: '' }, o || {}), T);
    ok('pickers: Yesterday = the day before (read on its own)', JSON.stringify(L('today', 'yest')) === JSON.stringify({ day: T, cmp: '2026-12-20', from: 'now' }));
    ok('…Same day last week = 7 days back, from the Live day\'s own answer (lastWeek)', JSON.stringify(L('today', 'lw')) === JSON.stringify({ day: T, cmp: '2026-12-14', from: 'lastWeek' }));
    ok('…Same day last year = the same weekday 364 days back (last)', JSON.stringify(L('today', 'ly')) === JSON.stringify({ day: T, cmp: '2025-12-22', from: 'last' }) && dowOf('2025-12-22') === dowOf(T));
    ok('…a picked compare date is that date (read on its own)', JSON.stringify(L('today', 'pick', { cmpPick: '2026-11-27' })) === JSON.stringify({ day: T, cmp: '2026-11-27', from: 'now' }));
    ok('…Live day Yesterday, or a picked date; no day after today', L('yest', 'yest').day === '2026-12-20' && L('yest', 'yest').cmp === '2026-12-19'
      && L('pick', 'lw', { dayPick: '2026-11-27' }).cmp === '2026-11-20' && L('pick', 'yest', { dayPick: '2027-01-04' }).day === T);
    const hr = (s, u) => ({ orders: 1, units: u, sales: s });
    const M = X.sdcLiveMerge({ SP: { day: T, ly: '2025-12-22', lw: '2026-12-14', asOf: 'x', now: [hr(10, 1), hr(20, 2)], last: [hr(1, 1)], lastWeek: [] },
      CPC: { day: T, now: [hr(5, 1)], last: [hr(2, 1), hr(3, 1)], lastWeek: [] } }, ['SP', 'CPC']);
    ok('All: the two brands added hour by hour (as Live vs Last Year\'s yoyView)', M.now.length === 2 && M.now[0].sales === 15 && M.now[1].sales === 20 && M.last[1].sales === 3 && M.ly === '2025-12-22');
    ok('…one brand: only its own hours', X.sdcLiveMerge({ SP: { now: [hr(10, 1)] }, CPC: { now: [hr(99, 9)] } }, ['CPC']).now[0].sales === 99);
  }
  {
    // the Live chart end to end, on a stand-in page: Ad spend off, the hours read (new backend, then Apps Script), the timer, YOY untouched
    const F = fakeDoc(), timers = [], cleared = [];
    const hours = (n, s) => Array.from({ length: n }, (_, h) => ({ orders: 1, units: 1, sales: s + h }));
    const ans = (b, day) => ({ ok: true, brand: b, day, ly: shift(day, -364), lw: shift(day, -7), asOf: '2026-12-22T02:30:00Z',
      now: day === T ? hours(19, 10) : hours(24, 8), last: hours(24, 5), lastWeek: hours(24, 6) });
    const asked = [], asAsked = [];
    const LiveData = { load: async day => { asked.push(day); return { day }; }, ready: (pd, day) => day !== '2026-11-01' && day !== '2026-10-01', brandYoy: (pd, b) => ans(b, pd.day) };
    const YOY = { SP: 'kept' }, before = JSON.stringify({ YOY, YOY_KEY: 'k', YOY_AT: 1, YOY_PD: null });
    const X = loadFull({ document: F.doc, window: { LiveData }, setInterval: (f, ms) => { timers.push(ms); return timers.length; }, clearInterval: id => cleared.push(id),
      baCall: async q => { asAsked.push(q); if (q.day === '2026-10-01') throw new Error('no hours'); return ans(q.brand, q.day); }, YOY, YOY_KEY: 'k', YOY_AT: 1, YOY_PD: null });
    X.SDC.up = true;
    X.SDC.metric = 'ads';
    X.sdcPickRange('live');
    ok('Live: Ad spend has no hour-by-hour figure — its button is off ("Not by the hour") and Sales comes on', F.ads.disabled === true && F.ads.title === 'Not by the hour' && X.SDC.metric === 'sales');
    ok('…while Live is on, Compare to, Daily / Weekly and the totals row are hidden; the Live pickers show', F.els.sdcCmpRow.hidden && F.els.sdcSumBox.hidden && !F.els.sdcLive.hidden);
    ok('…the 5-minute re-read starts (Live on today, the page up, the tab visible)', timers.length === 1 && timers[0] === 5 * 60 * 1000 && X.SDC.live.timer === 1);
    await new Promise(r => setTimeout(r, 20));
    ok('the hours come from Sellora\'s backend first: LiveData.load(today) and the day before (Yesterday), nothing from Apps Script', asked.includes(T) && asked.includes('2026-12-20') && asAsked.length === 0);
    const opt = X.SDC_MAKERS.daily(C, T, { clientWidth: 900 });
    const now = opt.series.find(s => s.id === 'sdcNow'), cmp = opt.series.find(s => s.id === 'sdcCmp');
    const nowTot = hours(19, 10).reduce((s, r) => s + r.sales, 0), ySame = hours(24, 8).slice(0, 18).reduce((s, r) => s + r.sales, 0) + 0.5 * (8 + 18);
    ok('the blue line stops at the newest figures (6:30 PM = 18.5 h) at the running total so far', now.data[now.data.length - 1][0] === 18.5 && now.data[now.data.length - 1][1] === nowTot, JSON.stringify(now.data.slice(-2)));
    ok('the grey line is the whole compare day (12:00 AM → 11:59 PM), with its value at the same time at 18.5 h', cmp.data[0][0] === 0 && cmp.data[cmp.data.length - 1][0] === 24 && cmp.data.find(p => p[0] === 18.5)[1] === ySame);
    ok('a faint line at every hour; the axis 12:00 AM → 11:59 PM', opt.xAxis.min === 0 && opt.xAxis.max === 24 && opt.xAxis.interval === 1 && opt.xAxis.splitLine.show && opt.xAxis.axisLabel.formatter(0) === '12:00 AM' && opt.xAxis.axisLabel.formatter(24) === '11:59 PM');
    ok('the two big numbers: the running total so far " / 6:30 PM (PST)", and yesterday by the same time', F.els.sdcLiveNow.textContent === '$' + nowTot.toLocaleString('en-US') && F.els.sdcLiveNowAt.textContent === ' / 6:30 PM (PST)'
      && F.els.sdcLiveCmpV.textContent === '$' + Math.round(ySame).toLocaleString('en-US') && /^▲ \d+\.\d%$/.test(F.els.sdcLiveChg.textContent), [F.els.sdcLiveNow.textContent, F.els.sdcLiveCmpV.textContent, F.els.sdcLiveChg.textContent].join(' | '));
    X.SDC.live.cmp = 'ly';
    const o2 = X.SDC_MAKERS.daily(C, T, { clientWidth: 900 });
    ok('Same day last year comes from today\'s own answer (its `last` hours), nothing more read', o2.series.find(s => s.id === 'sdcCmp').data[1][1] === 5 && !asked.includes('2025-12-22'));
    X.SDC.live.day = 'pick'; X.SDC.live.dayPick = '2026-11-01'; X.SDC.live.cmp = 'yest';
    await X.sdcLiveGo();
    ok('a day the new backend has no hours for: asked from Apps Script, as Live vs Last Year does (?live=yoy, brand, day, ly = 364 days back)',
      asAsked.some(q => q.live === 'yoy' && q.brand === 'SP' && q.day === '2026-11-01' && q.ly === '2025-11-02') && asAsked.some(q => q.brand === 'CPC'));
    const o3 = X.SDC_MAKERS.daily(C, T, { clientWidth: 900 });
    ok('…and drawn from those hours: the whole day', !o3.empty && F.els.sdcLiveNowAt.textContent === ' / whole day' && F.els.sdcLiveCmpAt.textContent === ' / whole day');
    X.SDC.live.dayPick = '2026-10-01';
    await X.sdcLiveGo();
    const o4 = X.SDC_MAKERS.daily(C, T, { clientWidth: 900 });
    ok('neither has the hours: "No hour-by-hour figures for that day" in the card (never a blank chart)', /^No hour-by-hour figures for that day/.test(o4.empty || ''), JSON.stringify(o4).slice(0, 120));
    X.SDC.live.day = 'today';
    X.sdcPickRange('live');
    X.sdcPickRange('90');
    ok('another range picked: the 5-minute timer stops, Ad spend is back on, the compare controls and totals come back',
      X.SDC.live.timer === 0 && cleared.length >= 1 && F.ads.disabled === false && !F.els.sdcCmpRow.hidden && !F.els.sdcSumBox.hidden && F.els.sdcLive.hidden);
    X.sdcPickRange('live');
    const tm = X.SDC.live.timer;
    X.sdcTeardown();
    ok('…and when the page is left (teardown)', tm > 0 && X.SDC.live.timer === 0 && cleared.includes(tm));
    X.SDC.up = true;
    F.doc.hidden = true;
    X.sdcPickRange('live');
    ok('…and it does not run while the tab is hidden', X.SDC.live.timer === 0);
    ok('Live vs Last Year\'s globals are never written (YOY, YOY_KEY, YOY_AT, YOY_PD)', JSON.stringify({ YOY: X.ctx.YOY, YOY_KEY: X.ctx.YOY_KEY, YOY_AT: X.ctx.YOY_AT, YOY_PD: X.ctx.YOY_PD }) === before
      && !/\bYOY(_[A-Z]+)?\s*(=[^=]|\+=|\[)/.test(SRC) && !/\bYOY(_[A-Z]+)?\./.test(SRC));
  }
  console.log('== product names: kept short, the full name on hover ==');
  {
    const LONG = 'Ridhi Christmas Tree Skirt 48 Inch Red Buffalo Check Plaid with Pom Poms';
    // "This week, explained": the name itself carries its full name; its text and the row's title stay as they were
    const VSRC = fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'sales', 'sales-insight.js'), 'utf8');
    const vctx = vm.createContext({ console, Intl, Math, JSON, Number, String, Object, Array, Set, Map, Promise, Date, isFinite, setTimeout, clearTimeout,
      localStorage: { getItem: () => null, setItem() {} }, SD_CH: 'SP', sdToday: () => T });
    vm.runInContext(VSRC + '\n;this.__x = { viBoxHtml };', vctx);
    const mover = { name: LONG.slice(0, 60), full: LONG, d: -12000, was: 30000, now: 18000, pct: -40, brand: 'SP', key: 'P1', parent: 'P1', driver: { k: 'none', t: 'no clear driver' } };
    const res = { ok: true, brand: 'SP', total: { d: -12000, pct: -10, was: 120000, now: 108000 }, asOf: { sales: '2026-12-20 08:00', stock: {} }, groups: 3, movers: [mover],
      rest: 0, explained: -12000, named: 0, check: true, labels: { L: 'Dec 13-19', P: 'Dec 6-12' }, wk: { L: '2026-12-13' }, ly: null };
    const html = vctx.__x.viBoxHtml(res, { by: 'rules', text: 'Revenue fell.' }, 'SP', false);
    const nm = html.match(/<span class="sdx-mv-n"([^>]*)>([^<]*)<\/span>/);
    ok('"This week, explained": the name\'s text is unchanged (its first 60 characters, cut by its box, as before)…', nm && nm[2] === LONG.slice(0, 60), nm && nm[0]);
    ok('…and the name itself carries the full name for the hover box (data-full)', nm && nm[1] === ` data-full="${LONG}"`);
    ok('…the row keeps its own title as it was', html.includes(`title="${LONG.slice(0, 60)}: $300 → $180 (−40%) · no clear driver"`), (html.match(/class="sdx-mv down" title="[^"]*"/) || [''])[0]);
    // the hover box: shown at once with the full name when the name on show is cut, not when it is whole
    const F = fakeDoc();
    const X = loadFull({ document: F.doc });
    const cut = { dataset: { full: LONG }, textContent: LONG, scrollWidth: 400, clientWidth: 220 }, whole = { dataset: { full: 'Napkins' }, textContent: 'Napkins', scrollWidth: 60, clientWidth: 220 };
    const jsCut = { dataset: { full: LONG }, textContent: LONG.slice(0, 46) + '…', scrollWidth: 200, clientWidth: 300 };
    ok('a name cut by its box, or cut short in the text, counts as cut; a whole name does not', X.sdcIsCut(cut) && X.sdcIsCut(jsCut) && !X.sdcIsCut(whole));
    // "Top products this month": the label text is unchanged (cut at 160 px by the chart), and hovering a cut one shows the full name
    const dd = {};
    for (let d = '2026-12-01'; d <= '2026-12-20'; d = shift(d, 1)) dd[d] = [2, 50];
    const V = loadFull({ document: F.doc, VI: { data: { days: { d: { B0LONG: dd, B0SHRT: dd }, brand: { B0LONG: 'SP', B0SHRT: 'SP' }, from: '2026-11-01', upTo: '2026-12-20' } } },
      viNameOf: (p, a) => (a === 'B0LONG' ? LONG : 'Napkins') });
    const top = V.SDC_MAKERS.top(C, T);
    ok('Top products: the y-axis shows the same names as before, cut at 160 px by the chart (overflow truncate)',
      top.yAxis.data.includes(LONG) && top.yAxis.data.includes('Napkins') && top.yAxis.axisLabel.width === 160 && top.yAxis.axisLabel.overflow === 'truncate');
    ok('…the labels send their hover (triggerEvent), and the bar\'s own box still has the full name', top.yAxis.triggerEvent === true && /Ridhi Christmas Tree Skirt 48 Inch/.test(top.tooltip.formatter({ dataIndex: top.yAxis.data.indexOf(LONG), value: 1000 })));
    const h = {}, chart = { on: (ev, f) => { h[ev] = f; }, getDom: () => ({ getBoundingClientRect: () => ({ left: 100, top: 300 }) }) };
    V.sdcChartTips(chart);
    h.mouseover({ componentType: 'yAxis', value: LONG, event: { offsetX: 80, offsetY: 40 } });
    const tip = F.els.sdcNameTip;
    ok('…hovering a cut label shows its FULL name in the small box, at once', tip && tip.textContent === LONG && tip.hidden === false && tip.className === 'sdx-nametip');
    h.mouseout({ componentType: 'yAxis' });
    ok('…and it goes when the pointer leaves', tip.hidden === true);
    h.mouseover({ componentType: 'yAxis', value: 'Napkins', event: { offsetX: 80, offsetY: 70 } });
    ok('…a short name (not cut) gets no box', tip.hidden === true);
    h.click({ componentType: 'yAxis', value: LONG, event: { offsetX: 80, offsetY: 40 } });
    ok('…a tap (phone) shows it too', tip.hidden === false && tip.textContent === LONG);
    // the daily chart's event label: the same text; one that would run past the chart's right edge moves left to fit inside
    const mover2 = { ok: true, wk: { L: '2026-12-13' }, movers: [{ name: LONG.slice(0, 60), full: LONG, d: -120000, driver: { t: 'out of stock' } }] };
    const Y = loadFull({ document: F.doc, D_PLAN: {}, dPlanSpan: () => ({}), dBrandOf: () => new Map(), viFor: () => mover2, VI: { data: {} }, viMoney: c => (c < 0 ? '−' : '+') + '$' + Math.abs(c / 100) });
    Y.SDC.range = '30';
    const d3 = Y.SDC_MAKERS.daily(C, T, { clientWidth: 900 });
    const mp = d3.series[1].markPoint.data[0];
    ok('the event label keeps its text ("Ridhi Christmas Tree Skirt 4… −$1200") and its hover still gives the full name',
      mp.text === LONG.slice(0, 28) + '… −$1200' && mp.tip.includes(LONG));
    ok('…near the right edge it moves left so it fits inside the chart', mp.label.offset[0] < 0, JSON.stringify(mp.label));
    ok('…and a label that already fits does not move (sdcFitDx = 0)', Y.sdcFitDx(400, 200, -52, 840) === 0 && Y.sdcFitDx(820, 200, -52, 840) === -80 && Y.sdcFitDx(10, 200, -52, 840) === 38);
  }
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
