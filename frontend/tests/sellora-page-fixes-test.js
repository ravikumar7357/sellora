/* OUR OWN TEST (UI 4, 17 Dec 2026): the four page fixes on the Advertising pages, over the real files, with nothing else loaded.
 *   node tests/sellora-page-fixes-test.js
 * Covers:
 *   1. the chart tip (core/page-kit.js pkTipHtml / pkChartWire): every series listed at the point, a gap as "no data" (never 0),
 *      the period on top; the mouse and the keyboard (focus, ← →, Home / End, Esc) move the same tip; every chart on these
 *      pages uses it (Overview's line and bar charts, Product Performance, "Why did it move?", Placement, Live vs Last Year);
 *   2. the grid (pkChartGrid: faint, horizontal only, four steps) and the target band (pkBand: a soft fill with its label inside) —
 *      Overview's ACoS & TACoS chart draws the target ACoS range and the TACoS goal as bands, and no red dashed "high ACoS" line;
 *   3. the "vs previous" columns: the previous range is the days just before (pxPrevPlan); each change column right after its
 *      figure, Sales on by default (22 Dec 2026: the table opens on six figures); ACoS down = good (green), spend neither; Overview's Performance table gets a
 *      "vs prev" row from the periods it already holds (the period just before, never the running one);
 *   4. the menu and the links between pages: every menu item is <a class="nav" href="#tab"> with its old id; a plain click opens
 *      the screen here (one history step: the browser's own jump is stopped), Ctrl / Cmd / Shift / middle click is the browser's;
 *      the links inside pages carry the page's filters in their address, written as pkHashSet writes it.
 * Product Performance's layout (the Summary that folds, then the table): tests/xl-overview-weekly-ppcn-test.js, and the real
 * browser in tests/sellora-page-fixes-chrome-test.js. */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)) : '')); } };
const strip = h => String(h).replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
const ROOT = path.join(__dirname, '..'), APP = path.join(ROOT, 'src', 'app');
const SRC = f => fs.readFileSync(path.join(APP, f), 'utf8');
const KIT = SRC('core/page-kit.js'), CHARTS = SRC('ads/ads-charts.js'), PPCN = SRC('ads/ppc-new.js'), PLC = SRC('ads/placement.js'), NUMS = SRC('ads/ads-numbers.js');
const NAV = SRC('core/nav.js'), HTML = fs.readFileSync(path.join(ROOT, 'src', 'index.html'), 'utf8');

// One top-level function or const of a file, cut out by its name: a function to its closing brace; a const to the line before the
// next top-level statement (the files keep top-level code at the line start and everything inside indented).
function cut(src, name) {
  const re = new RegExp(`(^|\\n)(function ${name}\\(|const ${name} = )`);
  const m = re.exec(src);
  if (!m) throw new Error('not found: ' + name);
  const from = m.index + m[1].length;
  if (m[2].startsWith('function')) {
    let i = src.indexOf('{', src.indexOf(')', from)), depth = 0;
    for (; i < src.length; i++) {
      if (src[i] === '{') depth++;
      else if (src[i] === '}' && --depth === 0) break;
    }
    return src.slice(from, i + 1);
  }
  const lines = src.slice(from).split('\n');
  let n = 1;
  while (n < lines.length && /^(\s|[}\])])/.test(lines[n])) n++;
  return lines.slice(0, n).join('\n');
}
const kitPart = KIT.slice(KIT.indexOf('/* ---------- THE CHART KIT'), KIT.indexOf('/* ---------- wiring: once, for every page ---------- */'));

/* ---------- a small DOM, enough for the tip ---------- */
function el(tag) {
  const cls = new Set(), attrs = {}, kids = [], on = {};
  const e = {
    tagName: tag.toUpperCase(), style: {}, hidden: false, innerHTML: '', offsetWidth: 180, clientWidth: 1000, scrollLeft: 0, on,
    classList: { add: c => cls.add(c), remove: c => cls.delete(c), contains: c => cls.has(c), toggle: (c, v) => { const x = v === undefined ? !cls.has(c) : !!v; if (x) cls.add(c); else cls.delete(c); return x; } },
    set className(v) { cls.clear(); String(v).split(/\s+/).filter(Boolean).forEach(c => cls.add(c)); }, get className() { return [...cls].join(' '); },
    setAttribute: (k, v) => { attrs[k] = String(v); }, getAttribute: k => (k in attrs ? attrs[k] : null), attrs,
    appendChild: c => { kids.push(c); return c; }, kids,
    querySelector: s => (s === ':scope > .ck-tip' ? kids.find(k => k.classList.contains('ck-tip')) || null : null),
    addEventListener: (k, f) => { (on[k] = on[k] || []).push(f); },
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 1000, height: 240 }),
    fire: (k, ev) => (on[k] || []).forEach(f => f(Object.assign({ preventDefault() { this.prevented = true; } }, ev || {}))),
  };
  return e;
}
const doc = { activeElement: null, createElement: tag => el(tag) };
const K = vm.createContext({ document: doc, Math, String, Object, Array, Number, URLSearchParams });
vm.runInContext(cut(KIT, 'pkEsc') + '\n' + kitPart + '\n;this.K = { pkTipHtml, pkChartWire, pkChartGrid, pkBand };', K);
const { pkTipHtml, pkChartWire, pkChartGrid, pkBand } = K.K;

console.log('== 1. one tip: every series at the point, a gap as "no data" ==');
{
  const h = pkTipHtml('Week of 7 Dec', [{ c: 'var(--adx-acos)', t: 'ACoS', v: '31.2%' }, { c: 'var(--adx-tacos)', t: 'TACoS', v: null }, { c: '#E11D48', t: 'Sales <b>', v: '$1,200', sq: true }]);
  ok('the period on top', /^<div class="ck-tip-h">Week of 7 Dec<\/div>/.test(h), h);
  ok('every series listed, in order, each with its colour dot, name and value', (h.match(/class="ck-tip-r"/g) || []).length === 3
    && /--c:var\(--adx-acos\)[^]*ACoS[^]*31\.2%[^]*TACoS[^]*#E11D48[^]*\$1,200/.test(h), strip(h));
  ok('…a gap says "no data" (never 0 or a blank)', /<span>TACoS<\/span><b class="ck-nd">no data<\/b>/.test(h) && !/>0</.test(h), h);
  ok('…a bar\'s key is a square, a line\'s a dash; names are escaped', /class="ck-key ck-sq"/.test(h) && /Sales &lt;b&gt;/.test(h));
  ok('…and an optional note under them', /class="ck-tip-n">Ads to 5 Dec<\/div>$/.test(pkTipHtml('x', [], 'Ads to 5 Dec')));
}
{
  const host = el('div'), svg = el('svg'), marks = [];
  const xs = [60, 160, 260, 360];
  const w = pkChartWire(host, { svg, n: 4, W: 1000, at: i => xs[i], html: i => pkTipHtml('P' + i, [{ c: 'red', t: 'A', v: i === 2 ? null : String(i) }]), mark: i => marks.push(i), label: 'A chart' });
  const tip = host.kids[0];
  ok('the tip lives in the chart\'s own box (role=status, read out as it changes), hidden until asked', tip && tip.classList.contains('ck-tip') && tip.hidden && tip.getAttribute('role') === 'status' && tip.getAttribute('aria-live') === 'polite');
  ok('the chart takes the keyboard focus (tabindex 0) and says how to use it', svg.getAttribute('tabindex') === '0' && /arrow keys/.test(svg.getAttribute('aria-roledescription')) && svg.getAttribute('aria-label') === 'A chart');
  svg.fire('pointermove', { clientX: 250 });
  ok('the mouse snaps to the nearest point: its period and figures', !tip.hidden && /P2/.test(tip.innerHTML) && /no data/.test(tip.innerHTML) && marks[marks.length - 1] === 2, tip.innerHTML);
  svg.fire('pointerleave');
  ok('…and leaving the chart hides it (and the crosshair)', tip.hidden && marks[marks.length - 1] === -1);
  ok('…and the tests get show / hide', typeof w.show === 'function' && typeof w.hide === 'function');
}
{
  const host = el('div'), svg = el('svg'), marks = [];
  pkChartWire(host, { svg, n: 4, W: 1000, at: i => 60 + 100 * i, html: i => pkTipHtml('P' + i, [{ c: 'red', t: 'A', v: String(i) }]), mark: i => marks.push(i) });
  const tip = host.kids[0];
  svg.fire('focus');
  ok('the keyboard: focus shows the newest point', !tip.hidden && /P3/.test(tip.innerHTML));
  svg.fire('keydown', { key: 'ArrowLeft' });
  ok('…← moves one point back', /P2/.test(tip.innerHTML) && marks[marks.length - 1] === 2);
  svg.fire('keydown', { key: 'Home' });
  ok('…Home goes to the first, End to the last', /P0/.test(tip.innerHTML) && (svg.fire('keydown', { key: 'End' }), /P3/.test(tip.innerHTML)));
  svg.fire('keydown', { key: 'ArrowRight' });
  ok('…never past the ends', /P3/.test(tip.innerHTML));
  svg.fire('keydown', { key: 'Escape' });
  ok('…Esc hides it', tip.hidden);
  ok('a page drawn without a real DOM (a test\'s stand-in) gets no tip and nothing breaks', typeof pkChartWire({}, { svg: {}, n: 3 }).show === 'function');
}
{
  ok('Overview\'s line charts: the one tip, every series, a gap as null ("no data")', /pkChartWire\(el, \{\s*svg, n: keys\.length, W, at: x,\s*html: i => pkTipHtml\(opt\.lab \? opt\.lab\[keys\[i\]\] : tPeriodLabel\(keys\[i\]\),\s*series\.map\(s => \(\{ c: `var\(--adx-\$\{s\.c\}\)`, t: s\.t, v: s\.v\[i\] == null \? null : full\(s\.v\[i\]\) \}\)\)\)/.test(CHARTS));
  ok('Overview\'s bar chart: all four figures every time (sales, ad spend, ACoS, TACoS), a missing one "no data"', /t: 'Sales', v: kShort\(sales\[i\]\)[^]*t: 'Ad spend', v: spend\[i\] == null \? null[^]*t: 'ACoS', v: acos\[i\] == null \? null[^]*t: 'TACoS', v: tac\[i\] == null \? null/.test(CHARTS)
    && !/adx-tip hide/.test(CHARTS) && !/addEventListener\('pointermove'/.test(CHARTS));
  ok('Product Performance\'s chart: sales, organic, SP ad sales, SP ad spend, SP TACoS and SP ACoS at every bar; wired after each drawing',
    /function pxChartTip\(i\)[^]*t: 'Sales'[^]*t: 'Organic'[^]*t: 'SP ad sales'[^]*t: 'SP ad spend'[^]*t: 'SP TACoS'[^]*t: 'SP ACoS'/.test(PPCN) && /pxChartWire\(pane\);\n\s*pwWfWire\(pane\);/.test(PPCN)
    && !/pane\.addEventListener\('mouseover'/.test(PPCN));
  ok('"Why did it move?": the waterfall\'s steps get the same tip (no browser title tooltips)', /function pwWfTip\(i\)[^]*pkTipHtml/.test(SRC('ads/product-why.js')) && !/<title>/.test(cut(SRC('ads/product-why.js'), 'pwWaterfall')));
  ok('Placement: every placement\'s spend at the period, and the total; no title tooltips', /A\.names\.map\(p => \(\{ c: plcColor\(p\), t: p, v: box\[p\] && box\[p\]\[2\] != null \? money\(box\[p\]\[2\]\) : null, sq: true \}\)\)/.test(PLC) && !/<title>/.test(cut(PLC, 'plcChartSvg')));
  const yoy = SRC('sales/live-yoy.js');
  ok('Live vs Last Year: its bar, line and event charts on the same tip, every series (a line not there yet "no data")', (yoy.match(/yoyWire\(/g) || []).length >= 4 && !/'data-tip':/.test(yoy) && !/data-tip="/.test(yoy) && /lines\.map\(x => \(\{ c: x\.stroke, t: x\.name, v: x\.vals\[i\] == null \? null/.test(yoy));
  ok('…and its dashed line breaks over a gap rather than diving to 0', !/y\(v \|\| 0\)/.test(yoy));
}

console.log('== 2. the grid and the target band ==');
{
  const y = v => 200 - v * 5, g = pkChartGrid(y, 50, 950, 40, v => v + '%', 'adx-gl');
  ok('the grid: five hairlines (0 and four equal steps), horizontal only, with their labels', (g.match(/<line class="ck-gl adx-gl" x1="50" x2="950"/g) || []).length === 5
    && [0, 10, 20, 30, 40].every(v => g.includes(`>${v}%</text>`)) && !/y1="([\d.]+)" y2="(?!\1)/.test(g), g);
  const b = pkBand({ lo: 25, hi: 35 }, y, 50, 950, 'Target 25–35%', 'ck-band-good');
  ok('the band: one soft fill from the low to the high value, the full width of the plot', /<rect class="ck-band ck-band-good" x="50" y="25\.0" width="900\.0" height="50\.0"/.test(b), b);
  ok('…with its label inside, at the top left', /<text class="ck-band-t ck-band-good" x="58\.0" y="37\.0">Target 25–35%<\/text>/.test(b), b);
  ok('…nothing for an empty or upside-down range', pkBand({ lo: 5, hi: 5 }, y, 0, 10, 'x') === '' && pkBand(null, y, 0, 10, 'x') === '');
  const plot = cut(CHARTS.replace(/\n {2}/g, '\n'), 'plot').replace(/^\s*\/\/.*$/gm, '');   // its code, not its comments
  ok('ACoS & TACoS: the target ACoS range (BAND) and the TACoS goal (TACOS_T) are bands, labelled "Target 25–35%" and "TACoS goal under 20%"',
    /bands: \[\{ lo: BAND\.low, hi: BAND\.high, t: `Target \$\{BAND\.low\}–\$\{BAND\.high\}%`, cls: 'ck-band-good' \},\s*\{ lo: 0, hi: TACOS_T, t: `TACoS goal under \$\{TACOS_T\}%`, cls: 'ck-band-tacos' \}\]/.test(plot), plot.slice(-900));
  ok('…in place of the red dashed "Over 35% · high ACoS" line (and the other dashed lines): no refs on that chart', !/refs:/.test(plot) && !/high ACoS/.test(plot) && !/adx-be/.test(plot));
  ok('…and the legend names the two bands', /Target ACoS \$\{BAND\.low\}–\$\{BAND\.high\}%/.test(CHARTS) && /TACoS goal under \$\{TACOS_T\}%/.test(CHARTS) && !/\$\{BAND\.high\}% high<\/span>/.test(CHARTS));
  ok('…a gap still breaks the line (a null starts a new run, never a zero)', /if \(v == null\) \{\s*if \(run\.length\) runs\.push\(run\);\s*run = \[\];\s*\} else run\.push/.test(CHARTS));
  ok('every chart on these pages draws the same faint grid (class ck-gl)', [CHARTS, PPCN, PLC, SRC('sales/live-yoy.js')].every(s => /ck-gl/.test(s)));
  const css = fs.readFileSync(path.join(ROOT, 'src', 'styles.css'), 'utf8');
  ok('…styled once: faint, solid, one pixel; the bands soft green / soft TACoS orange; the tip a card', /svg \.ck-gl\{stroke:color-mix\(in srgb,var\(--line\) 80%,transparent\)!important;stroke-width:1!important;stroke-dasharray:none!important/.test(css)
    && /\.ck-band\.ck-band-good\{fill:var\(--accent\);opacity:\.14\}/.test(css) && /\.ck-tip\{position:absolute;/.test(css));
}

console.log('== 3. "vs previous": the days just before, good or bad ==');
{
  const C = vm.createContext({ Math, String, Object, Number, Array, JSON });
  const sdShift = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
  C.sdShift = sdShift;
  // the change badge is the page kit's (pkDiff), in Product Performance's own classes (PX_DL)
  vm.runInContext(['pkEsc', 'pkHas', 'PK_GOOD', 'pkDiffOf', 'pkMoveOf', 'pkChgHtml', 'pkDiff', 'pkMove'].map(n => cut(KIT, n)).join('\n'), C);
  vm.runInContext(['PX_DL', 'pxLen', 'pxDelta', 'pxPrevPlan', 'PX_CHG', 'pxChgFill', 'pxChgPill'].map(n => cut(PPCN, n)).join('\n')
    + "\nconst pxPlan = (lo, hi) => ({ lo, hi });\nthis.P = { pxPrevPlan, pxChgFill, pxChgPill, pxDelta, PX_CHG };", C);
  const P = C.P;
  const prev = P.pxPrevPlan({ lo: '2026-12-07', hi: '2026-12-13' });
  ok('the previous range is the same number of days just before (7–13 Dec → 30 Nov–6 Dec)', prev.lo === '2026-11-30' && prev.hi === '2026-12-06', prev);
  const prev30 = P.pxPrevPlan({ lo: '2026-11-01', hi: '2026-11-30' });
  ok('…30 days → the 30 before (2–31 Oct)', prev30.lo === '2026-10-02' && prev30.hi === '2026-10-31', prev30);
  const o = P.pxChgFill({ has: true, rev: 1200, spend: 300, acos: 25, o: 40, cr: 12 }, { has: true, rev: 1000, spend: 200, acos: 30, o: 50, cr: 10 });
  ok('each change worked out: orders −20%, spend +50%, ACoS −5 pt, conv. rate +2 pt (ratios in points)', Math.round(o.vpO) === -20 && Math.round(o.vpSp) === 50 && o.vpAc === -5 && o.vpCr === 2, o);
  ok('ACoS down = good (green), sales up = good, orders down = bad, spend neither', /px-dl-up">▼ 5\.0 pts/.test(P.pxChgPill(o, 'vpAc')) && /px-dl-dn">▼ 20\.0%/.test(P.pxChgPill(o, 'vpO'))
    && /px-dl-0">▲ 50\.0%/.test(P.pxChgPill(o, 'vpSp')) && /px-dl-up">▲ 20\.0%/.test(P.pxChgPill(Object.assign({}, o, { pv: { rev: 1000 } }), 'vp')), [P.pxChgPill(o, 'vpAc'), P.pxChgPill(o, 'vpO'), P.pxChgPill(o, 'vpSp')]);
  const none = P.pxChgFill({ has: true, rev: 5, acos: 20 }, null);
  ok('nothing to compare (a running period, nothing stored before): no figure, a dim dash', none.vpAc == null && none.vpSp == null && /px-dim">—/.test(P.pxChgPill(none, 'vpAc')));
  ok('…and a missing side is no figure either (never a made-up change)', P.pxChgFill({ has: true, acos: null, cr: 3 }, { has: true, acos: 30, cr: null }).vpAc == null);
  const cols = (cut(PPCN, 'PX_RCOLS').match(/\['(\w+)', '[^']+'\]/g) || []).map(x => x.match(/'(\w+)'/)[1]);
  const after = (k, f) => cols.indexOf(k) === cols.indexOf(f) + 1;
  ok('each change column right after its figure: Order items, Sales, SP ad spend, SP conv. rate, SP ACoS', after('vpO', 'o') && after('vp', 'rev') && after('vpSp', 'spend') && after('vpCr', 'cr') && after('vpAc', 'acos'), cols);
  ok('…all in Columns (PX_RCOLS), Sales keeping its key \'vp\' (saved choices, sorting, the Falling chip)', ['vp', 'vpO', 'vpSp', 'vpCr', 'vpAc'].every(k => cols.includes(k)) && /fall: \['Falling 30%\+', o => o\.vp != null && o\.vp <= -30\]/.test(PPCN));
  const hidden = ((/^ {2}pc: .*\bhide: \[([^\]]*)\]/m.exec(PPCN) || [])[1] || '').match(/\w+/g) || [];
  ok('Sales\' change on by default, beside Sales; the other four in Columns, off', !hidden.includes('vp') && !hidden.includes('rev') && ['vpO', 'vpSp', 'vpCr', 'vpAc'].every(k => hidden.includes(k)), hidden);
  ok('…a saved choice from before gets the ACoS change with its ACoS column, and the rest hidden', /!\(k === 'vpAc' && !PX\.hide\.includes\('acos'\)\)/.test(PPCN));
  ok('the All row compares against the same totals just before (pxChgFill(tot, prv))', /pxChgFill\(tot, prv\);/.test(PPCN));
  ok('…the CSV and the Excel download carry them (per cent, or points)', /'SP ACoS vs prev \(pt\)'/.test(PPCN) && /num\(s\.vpAc, 1\)\]/.test(PPCN) && /pxIsPct\(k\) \|\| pxIsChg\(k\) \? 'pct'/.test(PPCN));
}
{
  // Overview's Performance Overview table: the periods it already holds.
  const C = vm.createContext({ Math, String, Object, Number, Array });
  C.sdShift = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
  C.sdToday = () => '2026-12-17';
  C.T_GRAN = 'week';
  C.span = 26;
  vm.runInContext('const tRange = () => ({ n: span });\n' + [cut(NUMS, 'ADS_MON'), cut(NUMS, 'tDayTxt'), cut(PLC, 'tOneDay'), cut(PLC, 'tWeekday'), cut(PLC, 'tPeriodKey'), cut(PLC, 'tKeyLast'), cut(PLC, 'tKeyEnd'), cut(PLC, 'T_CHG'), cut(PLC, 'tChg'), cut(PLC, 'tPrevKey'), cut(PLC, 'tChgRow')].join('\n')
    + '\nthis.T = { tChg, tPrevKey, tChgRow };', C);
  const T = C.T;
  // Sunday–Saturday weeks, the week of 13 Dec still running on 17 Dec
  const agg = { '2026-11-22': [1000, 30], '2026-11-29': [1200, 25], '2026-12-06': [900, 40], '2026-12-13': [100, 20] };
  ok('the period just before is the one the page holds right before it (29 Nov → 22 Nov)', T.tPrevKey('2026-11-29', agg) === '2026-11-22' && T.tPrevKey('2026-11-22', agg) === '');
  ok('…never one further back when a period is missing', T.tPrevKey('2026-12-06', { '2026-11-22': [1], '2026-12-06': [1] }) === '');
  const sales = { k: 'sales', money: 1, get: v => v[0] }, acos = { k: 'acos', pct: 1, ad: 1, get: v => v[1] };
  const row = T.tChgRow(sales, Object.keys(agg), agg, {});
  ok('a "vs prev" row under Sales: +20.0% (green), −25.0% (red), the running week none', /<tr class="t-chg"><td class="frz">vs prev<\/td>/.test(row) && /t-chg-up">▲ 20\.0%/.test(row) && /t-chg-dn">▼ 25\.0%/.test(row)
    && /title="Still running: compared once it is over"><span class="muted">—/.test(row) && /title="The period before is not on this page"/.test(row), row);
  const ar = T.tChgRow(acos, Object.keys(agg), agg, { '2026-11-22': true, '2026-11-29': true, '2026-12-06': false });
  ok('ACOS in points, a fall green (30 → 25: ▼ 5.0 pt good); none where a period has no ad figures', /t-chg-up">▼ 5\.0 pt/.test(ar) && /No ad figures for one of the two periods/.test(ar), ar);
  ok('only Sales, Ad Spend, ACOS, Order items and CVR get the row; spend is neither good nor bad', T.tChgRow({ k: 'roas', get: v => v[0] }, ['2026-11-29'], agg, {}) === ''
    && /T_CHG = \{ sales: 'up', spend: '', acos: 'down', orders: 'up', cvr: 'up' \}/.test(PLC));
  // Yesterday on its own (22 Dec 2026): against the same weekday of the week before, not the day before. 16 Dec 2026 = a Wednesday.
  C.T_GRAN = 'day';
  C.span = 1;
  const days = { '2026-12-08': [500, 30], '2026-12-09': [1000, 30], '2026-12-15': [2000, 20], '2026-12-16': [1100, 25] };
  const yd = T.tChgRow(sales, ['2026-12-16'], days, {});
  ok('Yesterday alone: a "vs last week" row, 16 Dec against 9 Dec (+10.0%), never against 15 Dec', /<td class="frz">vs last week<\/td>/.test(yd) && /t-chg-up">▲ 10\.0%/.test(yd) && /title="Against Wed 9 Dec, the same day last week"/.test(yd), yd);
  ok('…no figure for that day last week: a dash, never another day', /The period before is not on this page"><span class="muted">—/.test(T.tChgRow(sales, ['2026-12-16'], { '2026-12-15': [2000], '2026-12-16': [1100] }, {})));
  C.span = 30;
  ok('more than one day on screen: still "vs prev", each day against the day before', /vs prev/.test(T.tChgRow(sales, ['2026-12-15', '2026-12-16'], days, {})) && /t-chg-dn">▼ 45\.0%/.test(T.tChgRow(sales, ['2026-12-15', '2026-12-16'], days, {})));
  ok('…drawn under its measure; the box that opens the table still lights the measure\'s own row', /'<\/tr>' \+ tChgRow\(row, keys, agg, adKnown\)/.test(PLC) && /querySelectorAll\('tbody tr:not\(\.t-chg\)'\)\[i\]/.test(CHARTS));
}

console.log('== 4. real links: the menu and the links between pages ==');
{
  const items = [...HTML.matchAll(/<(a|button) id="tab(\w+)" class="(nav|navdash)"([^>]*)>/g)].filter(m => !/<!--/.test(HTML.slice(HTML.lastIndexOf('\n', m.index), m.index)));
  const TABS = new Function(NAV.slice(NAV.indexOf('const TABS'), NAV.indexOf(';', NAV.indexOf('const TABS')) + 1) + '\nreturn TABS;')();
  const key = id => id[0].toLowerCase() + id.slice(1);
  ok('every menu item is a link (<a>), none a button', items.length >= TABS.length && items.every(m => m[1] === 'a'), items.filter(m => m[1] !== 'a').map(m => m[2]));
  ok('…each with the address of its own tab (href="#st"), and every tab has one', items.every(m => new RegExp(`^ href="#${key(m[2])}"`).test(m[4])) && TABS.every(t => items.some(m => key(m[2]) === t)), items.map(m => m[2] + m[4]).slice(0, 5));
  ok('…the same id and class as before (nav.js, access.js and the layout layer find them as they did)', items.every(m => (m[2] === 'Dash' ? m[3] === 'navdash' : m[3] === 'nav')) && /\$\('tab' \+ capId\(t\)\)\.classList\.toggle\('hide', hide\)/.test(SRC('core/access.js')));
  ok('…the moved Shopify Orders and Adjustments screens are gone (no Shopify, 19 Dec 2026): no button, no pane, not in TABS', !/id="tabShop"|id="tabAdj"|id="paneShop"|id="paneAdj"/.test(HTML) && !/'shop'|'adj'/.test((SRC('core/nav.js').match(/const TABS = \[[^\]]*\]/) || [''])[0]) && /const TABS = \[/.test(SRC('core/nav.js')));
  const N = vm.createContext({});
  vm.runInContext(cut(NAV, 'navPlainClick') + '\n' + cut(NAV, 'navClick') + '\nthis.N = { navPlainClick, navClick };', N);
  const ev = o => Object.assign({ button: 0, prevented: false, preventDefault() { this.prevented = true; } }, o);
  let went = 0;
  const plain = ev();
  ok('a plain click: the screen opens here and the browser\'s own jump is stopped (one history step: showTab\'s)', N.N.navClick(plain, () => went++) === true && plain.prevented && went === 1);
  const asks = [ev({ ctrlKey: true }), ev({ metaKey: true }), ev({ shiftKey: true }), ev({ button: 1 })];
  ok('Ctrl / Cmd / Shift click and a middle click: left to the browser (a new tab or window), nothing opened here', asks.every(e => N.N.navClick(e, () => went++) === false && !e.prevented) && went === 1);
  ok('every tab\'s click goes through it', /TABS\.forEach\(t => \{ \$\('tab' \+ capId\(t\)\)\.onclick = e => \{ navClick\(e, \(\) => showTab\(t\)\); \}; \}\);/.test(NAV));
  ok('a new tab opens on its address as any deep link does (applyPerms opens the tab the address names)', /const asked = tabFromHash\(\);[^]*showTab\(TAB_OK\(asked\) \? asked : first\)/.test(SRC('core/access.js')));
}
{
  const C = vm.createContext({ URLSearchParams, Object, String, location: { hash: '', pathname: '/', search: '' }, history: { state: null, replaceState(s, t, u) { C.location.hash = u.slice(u.indexOf('#')); } } });
  vm.runInContext(cut(KIT, 'pkHref') + '\n' + cut(KIT, 'pkHashGet') + '\n' + cut(KIT, 'pkHashSet') + '\nthis.H = { pkHref, pkHashSet };', C);
  const o = { brand: 'SP', win: 30, q: 'table runner', view: '' };
  C.H.pkHashSet('st', o);
  ok('a link\'s address is written exactly as the page writes its own (pkHref = pkHashSet): #st?brand=SP&win=30&q=table+runner', C.H.pkHref('st', o) === '#st?brand=SP&win=30&q=table+runner' && C.location.hash === C.H.pkHref('st', o), C.H.pkHref('st', o));
  const NG = SRC('ads/ngram.js'), PH = SRC('ads/ppc-history.js'), PD = SRC('ads/placement-decide.js'), AH = SRC('ads/ads-health.js');
  ok('N-Gram "Open in Search Term Analysis" / "Lower bids where it sells": links to #st with the brand, the window and the text', /<a class="sta-btn dim sm ng-gost" href="\$\{staEsc\(ngStHref\(g\.brand, g\.gram\)\)\}" data-ngact="st"/.test(NG)
    && /const o = \{ brand: brand && brand !== 'ALL' \? brand : '', win: typeof staWin === 'function' \? staWin\(\) : '', q: text \|\| '' \};/.test(NG) && /<a class="sta-btn dim sm" href="\$\{staEsc\(ngStHref\(r\.brand, r\.term\)\)\}" data-ngterm=/.test(NG));
  ok('…a plain click still does what the button did (ngToSt); Ctrl / middle click is the browser\'s', /if \(act\.tagName === 'A' && !ngLinkClick\(e\)\) return;/.test(NG) && /if \(!ngLinkClick\(e\)\) return;\n\s*const r = NGX/.test(NG));
  ok('PPC History "Open in Search Term Analysis": #st with the brand and the term or campaign', /pkHref\('st', \{ brand: b && b !== 'ALL' \? b : '', q: x\.term \|\| x\.cn \|\| '' \}\)/.test(PH) && /<a class="sta-btn sm" href=/.test(PH));
  ok('Placement "Lower keyword bids" / "Its search terms": #st with the brand, the view and the campaign', /const o = \{ brand: r\.brand, view: view \|\| 'burn', sub: view \? '' : 'target', q: r\.cn \|\| '' \};/.test(PD) && /<a class="sta-btn dim sm" href="\$\{staEsc\(plxStHref\(r, ''\)\)\}"/.test(PD));
  ok('Overview\'s suggestions "Open Search Term Analysis · Burning money": #st with the brand and the view', /pkHref\('st', \{ brand: b && b !== 'ALL' \? b : '', view: l\.v \|\| '' \}\)/.test(AH) && /<a class="adh-link" href=/.test(AH));
  ok('the drawers\' "Open Search Term Analysis →" / "Open PPC History →", Inventory Guard\'s Forecast / Listing Health, Product Performance\'s old view: links too',
    /<a class="sta-linkbtn" href="#st" data-pkgo="st">/.test(AH) && /<a class="sta-linkbtn" href="#ppch" data-pkgo="ppch">/.test(KIT) && /<a class="sta-linkbtn" href="#fcast"/.test(SRC('ads/inv-guard.js'))
    && /<a class="px-link" href="#weekly" data-px="old"/.test(PPCN));
  ok('…each of their clicks lets Ctrl / middle click through to the browser', [AH, KIT, PH, PD, SRC('ads/inv-guard.js'), PPCN].every(s => /navPlainClick\(e\)/.test(s)));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
