/* Sales Analysis (src/app/sales/sales-analysis.js) + its insights (sales-analysis-insights.js, 28 Nov 2026) in a stub page.
 *   node tests/sales-analysis-test.js
 * The table — every view and metric — is the SAME as before this change (a7f61e07): every row, cell and value; Export the same file
 * (all rows). Only the cells' COLOUR and tooltip differ since 19 Dec 2026 (section 7: each month against the same row's month before). The top 15 + "Show other N", Show fewer, search over all rows, the story / cards / charts following brand, view
 * and metric, a card or a bar showing rows outside the top 15. */
const fs = require('fs'), path = require('path');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + String(extra).slice(0, 600) : '')); } };
const SRC = f => fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'sales', f), 'utf8');
const strip = h => String(h).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

/* ---- the fixture: 30 months newest first (Nov '26 … Jun '24), built 20 Nov 2026 (Nov still running → the latest COMPLETE month is Oct) ---- */
const MONTHS = [];
for (let i = 0; i < 30; i++) { const d = new Date(Date.UTC(2026, 10 - i, 1)); MONTHS.push(d.toISOString().slice(0, 7)); }
const MON = ['', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const LABELS = MONTHS.map(m => `${MON[+m.slice(5, 7)]} '${m.slice(2, 4)}`);
let seed = 5; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
function build(names, special, price) {
  const rows = names.map((name, k) => {
    const base = Math.max(3, Math.round(200 / (k + 1)));
    const q = MONTHS.map((m, i) => {
      const mo = +m.slice(5, 7);
      let u = Math.round(base * (0.8 + rnd() * 0.4));
      const s = special[name];
      if (s === 'rise') u = i <= 3 ? 220 + i * 5 : i >= 12 ? 25 : 60;                     // the last months up, a year ago low
      if (s === 'fall') u = i <= 3 ? 40 : i >= 12 && i <= 16 ? 260 : 150;
      if (s === 'season') u = mo === 11 || mo === 12 ? 300 : 20;
      if (s === 'top') u = 600 + Math.round(rnd() * 40);
      return u;
    });
    return { name, skus: 1 + (k % 5), q };
  });
  const total = MONTHS.map((m, i) => rows.reduce((t, r) => t + r.q[i], 0));
  return rows.map(r => ({ name: r.name, skus: r.skus, m: r.q.map((u, i) => ({ qty: u, amt: Math.round(u * price), pct: total[i] ? u / total[i] : 0 })), _r: r.q[0] * price + r.q[1] * price }))
    .sort((a, b) => b._r - a._r).map(r => { delete r._r; return r; });
}
const COLORS = ['Asparagus Green', 'Oak Brown', 'Light Steel Blue', 'Christmas Red'].concat(Array.from({ length: 36 }, (x, i) => `Colour ${String(i + 1).padStart(2, '0')}`));
function dataFor(brand) {
  seed = brand === 'CPC' ? 77 : 5;
  const color = build(brand === 'CPC' ? COLORS.slice(4) : COLORS, brand === 'CPC' ? { 'Colour 05': 'top' } : { 'Asparagus Green': 'top', 'Oak Brown': 'rise', 'Light Steel Blue': 'fall', 'Christmas Red': 'season' }, 20);
  const article = build(['Tablecloths', 'Napkins', 'Table Runners', 'Placemats', 'Pillow Covers', 'Aprons', 'Quilts', 'Coasters'], { Tablecloths: 'top' }, 30);
  const sku = build(Array.from({ length: 60 }, (x, i) => `RT-${100 + i}`), {}, 25).map((r, i) => Object.assign(r, { subcat: ['Tablecloths', 'Napkins'][i % 2], color: COLORS[i % 10], size: ['60x90', '18x18'][i % 2] }));
  return { months: MONTHS, labels: LABELS, at: '2026-11-20 10:00', color, article, sku, skuChunks: 2 };
}

function load(srcText, opts) {
  opts = opts || {};
  const els = {};
  const cl = () => { const s = new Set(); return { add: c => s.add(c), remove: c => s.delete(c), contains: c => s.has(c), toggle: (c, on) => ((on === undefined ? !s.has(c) : on) ? s.add(c) : s.delete(c)) }; };
  const el = id => els[id] || (els[id] = { id, value: { saBrand: 'SP', saView: 'color', saMetric: 'pct' }[id] || '', innerHTML: '', textContent: '', dataset: {}, style: {}, classList: cl(),
    addEventListener(t, fn) { (this._on = this._on || {})[t] = fn; }, querySelectorAll: () => [], querySelector: () => null, isConnected: true });
  const blobs = [];
  const docs = { 'salesanalysis/SP': dataFor('SP'), 'salesanalysis/CPC': dataFor('CPC') };
  // the SKU rows live in their own chunks (sarows/<brand>_<n>), as the real save writes them
  ['SP', 'CPC'].forEach(b => { const rows = docs['salesanalysis/' + b].sku; docs['sarows/' + b + '_0'] = { r: rows.slice(0, 30) }; docs['sarows/' + b + '_1'] = { r: rows.slice(30) }; delete docs['salesanalysis/' + b].sku; });
  const ctx = {
    $: el, document: { getElementById: el, addEventListener() {}, querySelectorAll: () => [], createElement: () => ({ click() {} }) }, window: undefined,
    db: {}, doc: (d, c, id) => ({ path: c + '/' + id }), getDoc: async ref => ({ exists: () => ref.path in docs, data: () => JSON.parse(JSON.stringify(docs[ref.path])) }), setDoc: async () => {},
    serverTimestamp: () => 0, baCall: async () => ({ ok: false }), ME: { email: 'x' }, dToday: () => '2026-11-28', Blob: class { constructor(parts) { blobs.push(parts.join('')); } },
    URL: { createObjectURL: () => 'blob:x', revokeObjectURL() {} }, setTimeout: () => 0, clearTimeout() {}, matchMedia: () => ({ matches: false }), getComputedStyle: () => ({ getPropertyValue: () => '' }),
  };
  Object.assign(ctx, opts.ctx ? opts.ctx(docs) : {});
  const tail = '\n;return { SA: () => SA, renderSa, ensureSa, loadSaCache, saRebuild' + (srcText.includes('function saAgain') ? ', saAgain' : '') + (opts.sai ? ', SAI, saiModel, saiRender, saiReveal, saiToggleTrend, saiLimit, saCellMark' : '') + ' };';
  const api = new Function(...Object.keys(ctx), srcText + tail)(...Object.values(ctx));
  return Object.assign(api, { el, els, blobs, docs });
}
const NOW = () => load(SRC('sales-analysis.js') + '\n;' + SRC('sales-analysis-insights.js'), { sai: true });
let OLD = null;
try { OLD = require('./sellora-old-code.js').show('a7f61e07', 'Pricing-App/src/app/sales/sales-analysis.js'); } catch (e) { OLD = null; }
const noRowAttr = h => String(h).replace(/<tr data-sa-row="[^"]*">/g, '<tr>');
// (19 Dec 2026) the month cells without their colour class and tooltip: the old heat-map (sa-hot / sa-warm / sa-mild) and the
// new up / down marks (sa-up1..3 / sa-dn1..3) are compared in section 7, everything else must stay the same
const plain = h => noRowAttr(h).replace(/<td class="num(?: sa-(?:hot|warm|mild|up[1-3]|dn[1-3]))?"(?: title="[^"]*")?>/g, '<td class="num">');
const rowsOf = h => (String(h).match(/<tr[ >]/g) || []).length - 1;              // minus the head row

(async () => {
  console.log('== 1. the table is the same as before, every view and metric (rows, cells, values; not the colours: section 7); Export the same ==');
  if (!OLD) ok('(the file before this change, a7f61e07, is not in this checkout — skipped)', true);
  else {
    for (const view of ['color', 'article', 'sku']) {
      for (const metric of ['pct', 'qty', 'amt']) {
        const O = load(OLD), N = NOW();
        for (const X of [O, N]) { await X.loadSaCache(); X.el('saView').value = view; X.el('saMetric').value = metric; X.SA().view = view; X.SA().metric = metric; }
        O.renderSa();
        N.renderSa(); N.SAI.all = true; N.renderSa();                    // the first draw of a view starts on the top 15; then Show other
        const same = plain(N.el('saTable').innerHTML) === plain(O.el('saTable').innerHTML);
        const A1 = plain(O.el('saTable').innerHTML), B1 = plain(N.el('saTable').innerHTML); let di = 0; while (di < A1.length && A1[di] === B1[di]) di++;
        ok(`${view} · ${metric}: every row and cell the same (all rows shown)`, same, same ? '' : 'at ' + di + ': OLD …' + A1.slice(di - 80, di + 120) + ' ||| NEW …' + B1.slice(di - 80, di + 120));
        N.SAI.all = false; N.renderSa();
        const oldRows = plain(O.el('saTable').innerHTML).split('</tr>');
        const firstN = plain(N.el('saTable').innerHTML);
        const n = Math.min(15, rowsOf(O.el('saTable').innerHTML));
        ok(`${view} · ${metric}: by default the first ${n} rows, exactly as before`, firstN === oldRows.slice(0, n + 1).join('</tr>') + '</tr></tbody>' && rowsOf(firstN) === n, firstN.slice(-200));
        O.el('saExport').onclick(); N.el('saExport').onclick();
        ok(`${view} · ${metric}: Export the same file (every row)`, O.blobs[0] === N.blobs[0] && O.blobs[0].split('\r\n').length - 1 === (N.SA().data[view] || []).length, O.blobs[0].slice(0, 120));
      }
    }
  }

  console.log('== 2. the top 15, "Show other N colours", Show fewer, search over all rows ==');
  const N = NOW();
  await N.ensureSa();
  ok('top 15 by default (the table\'s own order) and "Show other 25 colours ▾"', rowsOf(N.el('saTable').innerHTML) === 15 && /Show other 25 colours ▾/.test(N.el('saMore').innerHTML), N.el('saMore').innerHTML);
  N.SAI.all = true; N.renderSa();
  ok('"Show other …" → all 40, then "Show fewer ▴"', rowsOf(N.el('saTable').innerHTML) === 40 && /Show fewer ▴/.test(N.el('saMore').innerHTML));
  N.SAI.all = false; N.renderSa();
  ok('"Show fewer" → the top 15 again', rowsOf(N.el('saTable').innerHTML) === 15);
  N.el('saView').value = 'article'; N.SA().view = 'article'; N.renderSa();
  ok('the word follows the view: 8 articles → no button (all fit)', N.el('saMore').innerHTML === '' && rowsOf(N.el('saTable').innerHTML) === 8);
  N.SA().view = 'sku'; N.el('saView').value = 'sku'; N.renderSa();
  ok('…SKUs: "Show other 45 SKUs ▾"', /Show other 45 SKUs ▾/.test(N.el('saMore').innerHTML));
  N.SA().view = 'color'; N.el('saView').value = 'color'; N.renderSa();
  const late = N.SA().data.color[30].name;
  N.el('saFilter').value = late.toLowerCase(); N.renderSa();
  ok(`search looks through ALL rows: "${late}" (row 31) found`, rowsOf(N.el('saTable').innerHTML) >= 1 && N.el('saTable').innerHTML.includes(`data-sa-row="${late}"`) && N.el('saMore').innerHTML === '');
  N.el('saFilter').value = ''; N.renderSa();

  console.log('== 3. the story, the cards, the charts — for the brand / view / metric picked ==');
  const m = N.SAI.model;
  ok('the latest COMPLETE month: Oct (the data was built on 20 Nov — Nov is still running)', m.L === 1 && m.month === 'Oct');
  ok('the story: "Top colour: Asparagus Green (…% of units in Oct). Rising: Oak Brown (… → … vs last year). Falling: Light Steel Blue (…)."', /^Top colour: Asparagus Green \(\d+\.\d% of units in Oct\)\. Rising: Oak Brown \(\d+\.\d% → \d+\.\d% vs last year\)\. Falling: Light Steel Blue \(\d+\.\d% → \d+\.\d% vs last year\)\.$/.test(m.story), m.story);
  ok('the cards: 🔥 Rising led by Oak Brown, 📉 Falling by Light Steel Blue, 🎄 Seasonal: Christmas Red "best in Nov–Dec · ×… normal"', m.rise[0].name === 'Oak Brown' && m.fall[0].name === 'Light Steel Blue' && m.season.some(x => x.name === 'Christmas Red' && /^best in Nov–Dec · ×\d+\.\d normal$/.test(x.line)), JSON.stringify([m.rise.map(x => x.name), m.fall.map(x => x.name), m.season]));
  const ins = N.el('saIns').innerHTML;
  ok('drawn above the table: the story, two charts (top 10 · last 12 months), three cards with their top 5 and change ("+… pts")', /class="sai-story"/.test(ins) && /Top 10 colours · Oct · % share of units/.test(ins) && /Last 12 months · % share of units · last year dotted/.test(ins)
    && /data-sai-card="rise"/.test(ins) && /data-sai-card="fall"/.test(ins) && /data-sai-card="season"/.test(ins) && /<b>\+\d+\.\d pts<\/b>/.test(ins), strip(ins).slice(0, 600));
  await new Promise(r => setImmediate(r));
  ok('no chart library here: the top 10 as a plain list of 10 bars (the safety net); the trend says it could not be drawn', (N.el('saiBars').innerHTML.match(/data-sai-bar=/g) || []).length === 10 && /could not be drawn/.test(N.el('saiTrend').innerHTML), N.el('saiBars').innerHTML.slice(0, 200));
  N.SA().metric = 'qty'; N.el('saMetric').value = 'qty'; N.renderSa();
  ok('metric "Units": the story in units ("… units in Oct"), cards in units', /^Top colour: Asparagus Green \([\d,]+ units in Oct\)/.test(N.SAI.model.story) && /units<\/b>/.test(N.el('saIns').innerHTML), N.SAI.model.story);
  N.SA().metric = 'amt'; N.el('saMetric').value = 'amt'; N.renderSa();
  ok('metric "Sales $": "$…"', /^Top colour: Asparagus Green \(\$[\d,]+ in Oct\)/.test(N.SAI.model.story), N.SAI.model.story);
  N.SA().view = 'article'; N.el('saView').value = 'article'; N.renderSa();
  ok('view "Article study": "Top article: Tablecloths …"', /^Top article: Tablecloths/.test(N.SAI.model.story), N.SAI.model.story);
  N.SA().view = 'color'; N.el('saView').value = 'color'; N.SA().metric = 'pct'; N.el('saMetric').value = 'pct';
  N.SA().brand = 'CPC'; N.SA().data = null; await N.loadSaCache(); N.renderSa();
  ok('brand CPC: its own story (Top colour: Colour 05 …)', /^Top colour: Colour 05/.test(N.SAI.model.story), N.SAI.model.story);
  N.SA().brand = 'SP'; N.SA().data = null; await N.loadSaCache(); N.renderSa();

  console.log('== 4. a card or a bar shows rows outside the top 15 ==');
  const rows = N.SA().data.color;
  const rising = N.SAI.model.rise.map(x => x.name);
  const outside = rising.filter(nm => rows.findIndex(r => r.name === nm) >= 15);
  N.SAI.only = 'rise'; N.renderSa();
  ok('🔥 Rising card: the table shows exactly its rows — also those outside the top 15', rising.every(nm => N.el('saTable').innerHTML.includes(`data-sa-row="${nm}"`)) && rowsOf(N.el('saTable').innerHTML) === rising.length && /Showing the \d+ 🔥 Rising colours/.test(N.el('saMore').innerHTML), JSON.stringify([rising, outside]));
  N.SAI.only = ''; N.renderSa();
  ok('…again (Show all): the top 15', rowsOf(N.el('saTable').innerHTML) === 15);
  const hidden = rows[33].name;
  N.saiReveal(hidden);
  ok(`a bar click on "${hidden}" (row 34): shown in the table (16 rows), highlighted`, N.el('saTable').innerHTML.includes(`data-sa-row="${hidden}"`) && rowsOf(N.el('saTable').innerHTML) === 16 && /Show other 24 colours/.test(N.el('saMore').innerHTML));
  ok('the trend: the top 3 by default; a table row click adds one (up to 5, the oldest goes)', N.SAI.trend.length === 3 && (N.saiToggleTrend('Colour 20'), N.saiToggleTrend('Colour 21'), N.saiToggleTrend('Colour 22'), N.SAI.trend.length === 5 && !N.SAI.trend.includes(N.SAI.model.trendDef[0]) && N.SAI.trend.includes('Colour 22')));
  N.saiToggleTrend('Colour 22');
  ok('…and a second click removes it', !N.SAI.trend.includes('Colour 22'));

  console.log('== 5. read-only; the page unchanged ==');
  const ins2 = SRC('sales-analysis-insights.js');
  ok('the insights read only SA.data: no backend, Amazon or database call', !/\b(baCall|getDoc|setDoc|fetch|imPost)\(/.test(ins2));
  const html = fs.readFileSync(path.join(__dirname, '..', 'src', 'index.html'), 'utf8');
  ok('the toolbar unchanged (brand, view, metric, search, Rebuild from orders, Export); the insights above the table, then the colour key (19 Dec 2026), "Show other" under it', /<select id="saBrand"[\s\S]*<select id="saView"[\s\S]*<select id="saMetric"[\s\S]*<input id="saFilter"[\s\S]*<button id="saRebuild"[\s\S]*<button id="saExport"/.test(html)
    && /<section id="saIns" class="sai"[^>]*><\/section>\r?\n\s*<!--[^\n]*-->\r?\n\s*<div id="saLegend" class="sa-legend" hidden[^>]*>[\s\S]*?<\/div>\r?\n\s*<div class="card xlwrap mt-12">\r?\n\s*<table id="saTable" class="xl"><\/table>\r?\n\s*<\/div>\r?\n\s*<div id="saMore"/.test(html));
  console.log('== 6. (28 Nov 2026) the 🎄 Seasonal rule: units, one full year is enough, peaking now, the hint; "No colour in catalog" ==');
  {
    const S = NOW();
    await S.ensureSa();
    const d = S.SA().data;
    // only 14 months of data (Nov '26 running … Oct '25): ONE full past year
    const one = Object.assign({}, d, { months: d.months.slice(0, 14), labels: d.labels.slice(0, 14), color: d.color.map(r => Object.assign({}, r, { m: r.m.slice(0, 14) })) });
    const m1 = S.saiModel(one, 'color', 'qty', '2026-11-28');
    const xmas = m1.season.find(x => x.name === 'Christmas Red');
    ok('a Christmas item peaking Nov–Dec is found with ONE year of data: "best in Nov–Dec · ×… normal"', !!xmas && /^best in Nov–Dec · ×\d+\.\d normal$/.test(xmas.line) && xmas.x >= 1.5, JSON.stringify(m1.season));
    ok('…sorted by peak strength (the strongest first)', m1.season.every((x, i, a) => !i || a[i - 1].x >= x.x));
    const mPct = S.saiModel(one, 'color', 'pct', '2026-11-28'), mAmt = S.saiModel(one, 'color', 'amt', '2026-11-28');
    ok('the share metric does not hide it: judged on units whatever the metric (% share, units, $ — the same seasonal list)', JSON.stringify(mPct.season) === JSON.stringify(m1.season) && JSON.stringify(mAmt.season) === JSON.stringify(m1.season));
    ok('"Peaking now 🎄": in November its Nov–Dec peak is now; in June it is not', m1.peakNow.includes('Christmas Red') && !S.saiModel(one, 'color', 'qty', '2026-06-15').peakNow.includes('Christmas Red') && S.saiModel(one, 'color', 'qty', '2026-10-05').peakNow.includes('Christmas Red'));
    // the rule's edges: a peak under 1.5 × its average is not seasonal; under 30 units a year it is not judged
    const flatRow = { name: 'Flat', skus: 1, m: one.months.map((x, i) => ({ qty: 10 + (i % 2), amt: 100, pct: 0.01 })) };
    const tinyRow = { name: 'Tiny', skus: 1, m: one.months.map(mm => ({ qty: +mm.slice(5, 7) === 12 ? 9 : 1, amt: 10, pct: 0.001 })) };
    const edge = S.saiModel(Object.assign({}, one, { color: [flatRow, tinyRow] }), 'color', 'qty', '2026-11-28');
    ok('no month at 1.5 × → not seasonal; under 30 units a year → not judged', edge.season.length === 0);
    // a 2nd year that peaks elsewhere → not seasonal
    const two = d.color.find(r => r.name === 'Christmas Red');
    const moved = Object.assign({}, two, { m: two.m.map((c, i) => (i >= 13 && i <= 24 ? { qty: [5, 6].includes(+d.months[i].slice(5, 7)) ? 300 : 20, amt: 0, pct: 0 } : c)) });
    ok('with a 2nd full year that peaks in other months (May–Jun) → not seasonal', !S.saiModel(Object.assign({}, d, { color: [moved] }), 'color', 'qty', '2026-11-28').season.length);
    // none → the hint, naming the other views
    S.SA().data = Object.assign({}, d, { color: [flatRow, tinyRow], article: d.article });
    S.SAI.key = ''; S.renderSa();
    ok('none in this view → "No clear seasonal pattern in this view — try Article or SKU view."', /No clear seasonal pattern in this view — try Article or SKU view\./.test(S.el('saIns').innerHTML));
    // the catalogue-less group
    const unknown = { name: '(unknown)', skus: 3, m: d.color[5].m };
    const skuRows = [{ name: 'RT-X1', subcat: 'Napkins', color: '', size: '', m: [] }, { name: 'RT-X2', subcat: '', color: '', size: '', m: [] }, { name: 'RT-X3', subcat: 'Quilts', color: '  ', size: '', m: [] }, { name: 'RT-OK', subcat: 'Quilts', color: 'Red', size: '', m: [] }];
    S.SA().data = Object.assign({}, d, { color: d.color.slice(0, 4).concat([unknown]), sku: skuRows });
    S.SAI.key = ''; S.renderSa();
    const tb = S.el('saTable').innerHTML;
    ok('"(unknown)" shows as "No colour in catalog (3 SKUs)", its SKUs in the tooltip (RT-X1, RT-X2, RT-X3)', /<td class="frz" title="Not in the Catalog tab: RT-X1, RT-X2, RT-X3">No colour in catalog \(3 SKUs\)<\/td>/.test(tb) && !/>\(unknown\)</.test(tb), (tb.match(/<td class="frz"[^>]*>[^<]*catalog[^<]*<\/td>/) || [''])[0]);
    S.SA().view = 'article'; S.el('saView').value = 'article';
    S.SA().data = Object.assign({}, S.SA().data, { article: [unknown] });
    S.SAI.key = ''; S.renderSa();
    ok('…and in the Article view: "No article in catalog (3 SKUs)" (tooltip: the SKUs with no article: RT-X2)', /title="Not in the Catalog tab: RT-X2">No article in catalog \(3 SKUs\)</.test(S.el('saTable').innerHTML));
    S.el('saExport').onclick();
    ok('Export unchanged: it still writes "(unknown)" (the file is the data, as before)', /^\(unknown\),3,/m.test(S.blobs[S.blobs.length - 1]));
  }

  console.log('== 7. (19 Dec 2026) the cell colour: each month against the same row\'s month before — up green, down red, about the same none ==');
  {
    const C = NOW();
    const mk = C.saCellMark;
    const is = (name, got, cls, title) => ok(name, got.cls === cls && (title === undefined || got.title === title), JSON.stringify(got));
    // % share: the change in points; within ±0.5 pts no colour; 3 steps
    is('% share +1.3 pts → green (step 1), tooltip "Nov \'26: 7.0% (+1.3 pts vs Oct \'26)"', mk('pct', 0.070, 0.057, "Nov '26", "Oct '26", false), ' sa-up1', "Nov '26: 7.0% (+1.3 pts vs Oct '26)");
    is('% share −1.3 pts → red (step 1), "(-1.3 pts vs Oct \'26)"', mk('pct', 0.057, 0.070, "Nov '26", "Oct '26", false), ' sa-dn1', "Nov '26: 5.7% (-1.3 pts vs Oct '26)");
    is('% share +0.5 pts → about the same: no colour', mk('pct', 0.065, 0.060, "Nov '26", "Oct '26", false), '', "Nov '26: 6.5% (+0.5 pts vs Oct '26)");
    is('% share −0.5 pts → no colour', mk('pct', 0.060, 0.065, 'a', 'b', false), '');
    is('% share +0.6 pts → green step 1', mk('pct', 0.066, 0.060, 'a', 'b', false), ' sa-up1');
    is('% share +1.5 pts → green step 2', mk('pct', 0.075, 0.060, 'a', 'b', false), ' sa-up2');
    is('% share +3.0 pts → green step 3', mk('pct', 0.090, 0.060, 'a', 'b', false), ' sa-up3');
    is('% share −2.0 pts → red step 2', mk('pct', 0.040, 0.060, 'a', 'b', false), ' sa-dn2');
    is('% share −4.0 pts → red step 3', mk('pct', 0.020, 0.060, 'a', 'b', false), ' sa-dn3');
    is('the oldest month (no older month) → no colour, "(no older month)"', mk('pct', 0.07, null, "Jun '24", undefined, false), '', "Jun '24: 7.0% (no older month)");
    is('% share of the month still running is coloured (a share is fair mid-month)', mk('pct', 0.09, 0.06, 'a', 'b', true), ' sa-up3');
    // units and $: the change as a % of the older month; within ±10% no colour
    is('units 120 vs 100 (+20%) → green step 1, "Nov \'26: 120 units (+20, +20% vs Oct \'26)"', mk('qty', 120, 100, "Nov '26", "Oct '26", false), ' sa-up1', "Nov '26: 120 units (+20, +20% vs Oct '26)");
    is('units 109 vs 100 (+9%) → no colour', mk('qty', 109, 100, 'a', 'b', false), '');
    is('units 90 vs 100 (−10%) → no colour', mk('qty', 90, 100, 'a', 'b', false), '');
    is('units 70 vs 100 (−30%) → red step 2', mk('qty', 70, 100, 'a', 'b', false), ' sa-dn2');
    is('units 50 vs 100 (−50%) → red step 3', mk('qty', 50, 100, 'a', 'b', false), ' sa-dn3');
    is('units 12 vs 0 (nothing to compare with) → no colour', mk('qty', 12, 0, "Nov '26", "Oct '26", false), '', "Nov '26: 12 units (+12 vs Oct '26, which had none)");
    is('units of the month still running → no colour, "so far"', mk('qty', 40, 100, "Nov '26", "Oct '26", true), '', "Nov '26: 40 units so far (month not finished; Oct '26: 100 units)");
    is('$1,200 vs $1,050 (+14%) → green step 1, "(+$150, +14% vs Oct \'26)"', mk('amt', 1200, 1050, "Nov '26", "Oct '26", false), ' sa-up1', "Nov '26: $1,200 (+$150, +14% vs Oct '26)");
    is('$600 vs $1,300 (−54%) → red step 3', mk('amt', 600, 1300, 'a', 'b', false), ' sa-dn3', 'a: $600 (-$700, -54% vs b)');

    // the drawn table: every view and metric, every row — a month that went UP is never red, one that went DOWN never green
    const cellRe = /<td class="num( sa-(up|dn)([1-3]))?" title="([^"]*)">/g;
    for (const view of ['color', 'article', 'sku']) for (const metric of ['pct', 'qty', 'amt']) {
      await C.loadSaCache(); C.SA().view = view; C.SA().metric = metric; C.el('saView').value = view; C.el('saMetric').value = metric;
      C.SAI.all = true; C.SAI.key = ''; C.renderSa();
      const rows = C.el('saTable').innerHTML.split('</tr>').slice(1, -1);
      let bad = [], coloured = 0, up = 0, dn = 0, lastPlain = true, runningPlain = true;
      for (const r of rows) {
        const cells = [...r.matchAll(cellRe)];
        cells.forEach((m, i) => {
          const dir = m[2], title = m[4].replace(/&#39;/g, "'");
          if (dir) { coloured++; dir === 'up' ? up++ : dn++; }
          const delta = (title.match(/\(([+-])/) || [])[1];
          if (dir === 'up' && delta !== '+') bad.push(title);
          if (dir === 'dn' && delta !== '-') bad.push(title);
          if (i === cells.length - 1 && (dir || !/\(no older month\)$/.test(title))) lastPlain = false;
          if (i === 0 && metric !== 'pct' && (dir || !/so far \(month not finished/.test(title))) runningPlain = false;
        });
      }
      ok(`${view} · ${metric}: up = green, down = red, never the other way (${coloured} coloured: ${up} up, ${dn} down)`, !bad.length && coloured > 0 && up > 0 && dn > 0, bad.slice(0, 3).join(' | '));
      ok(`${view} · ${metric}: the oldest month has no colour ("no older month")`, lastPlain);
      if (metric !== 'pct') ok(`${view} · ${metric}: Nov '26 (built 20 Nov, still running) has no colour, "so far"`, runningPlain);
    }
    // a month that went up but is not the row's peak: green now (the old heat-map painted peaks red / brown)
    await C.loadSaCache(); C.SA().view = 'color'; C.SA().metric = 'qty'; C.SAI.all = true; C.SAI.key = ''; C.renderSa();
    const fall = C.el('saTable').innerHTML.split('</tr>').find(r => r.includes('data-sa-row="Light Steel Blue"'));
    const fallCells = [...fall.matchAll(cellRe)];
    // its units, newest first: 40 for 4 months, 150, 260 a year ago (5 months), 150 before that
    ok('Light Steel Blue (units): the month it fell to 40 is red (−73%), "(-110, -73% vs …)"', fallCells.some(m => m[2] === 'dn' && m[3] === '3' && /: 40 units \(-110, -73% vs /.test(m[4])), fallCells.map(m => m[1] + ' ' + m[4]).slice(0, 6).join(' | '));
    ok('Light Steel Blue (units): down from 260 to 150 is red (−42%), up from 150 to 260 is green (+73%)', fallCells.some(m => m[2] === 'up' && /: 260 units \(\+110, \+73% vs /.test(m[4])) && fallCells.some(m => m[2] === 'dn' && /: 150 units \(-110, -42% vs /.test(m[4])));
    ok('money is coloured too now (the same rule)', (() => { C.SA().metric = 'amt'; C.renderSa(); return / sa-(up|dn)[1-3]"/.test(C.el('saTable').innerHTML); })());

    // the legend above the table: only with a table
    ok('the colour key shows with a table: "green = up vs previous month · red = down"', C.el('saLegend').hidden === false);
    const H = load(SRC('sales-analysis.js') + '\n;' + SRC('sales-analysis-insights.js'), { sai: true });
    delete H.docs['salesanalysis/SP']; await H.ensureSa();
    ok('nothing built for this brand → the colour key is hidden', H.el('saLegend').hidden === true && /Nothing built for this brand yet/.test(H.el('saTable').innerHTML));
    const legend = (html.match(/<div id="saLegend"[^>]*>([\s\S]*?)<\/div>/) || [])[1] || '';
    ok('the key reads "green = up vs previous month · red = down", with a green and a red swatch', strip(legend) === 'green = up vs previous month · red = down' && /sa-key-up/.test(legend) && /sa-key-dn/.test(legend), strip(legend));

    // the colours: Sellora's own green / red tokens (light and dark follow them); the old heat-map classes are gone
    const css = fs.readFileSync(path.join(__dirname, '..', 'src', 'styles.css'), 'utf8');
    const rule = cls => (css.match(new RegExp('#saTable \\.' + cls + '\\{([^}]*)\\}')) || [])[1] || '';
    ok('green steps use --accent (Sellora\'s good colour), red steps --bad; no fixed colour', [1, 2, 3].every(n => /var\(--accent/.test(rule('sa-up' + n)) && /var\(--bad/.test(rule('sa-dn' + n)) && !/#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\(/i.test(rule('sa-up' + n) + rule('sa-dn' + n))));
    ok('the old peak heat-map classes are gone (sa-hot / sa-warm / sa-mild)', !/sa-(hot|warm|mild)\b/.test(css) && !/sa-(hot|warm|mild)\b/.test(SRC('sales-analysis.js')));
    // the insights cards are not touched
    ok('the insights file is unchanged by this (no colour rule in it)', !/saCellMark|sa-up|sa-dn/.test(SRC('sales-analysis-insights.js')));
  }

  console.log('== 8. a rebuild replaces the saved table only when the new one is whole (2 Jan 2027) ==');
  {
    const core = f => fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'core', f), 'utf8');
    // the real words for a failed save or read, and core/page-kit.js's own "Try again"
    const WORDS = core('save-errors.js') + '\n;' + (s => "const pkEsc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;');\n" + s.slice(s.indexOf('const PK_RETRY = new Map()'), s.indexOf('// The brands whose Listing Health could not be read')))(core('page-kit.js'));
    // an order book of 600 SKUs (three documents of rows), one unit at $10 a month for two months; the catalogue knows half of them
    const book = n => Object.fromEntries(Array.from({ length: n }, (x, i) => ['NEW-' + i, { '2026-10': [1, 10], '2026-09': [1, 10] }]));
    const net = { down: null, hold: null, writes: [] };
    const page = () => load(WORDS + '\n;' + SRC('sales-analysis.js'), { ctx: docs => ({
      setDoc: async (ref, d) => { if (net.hold) await net.hold(ref.path); if (net.down && net.down(ref.path)) throw new Error('Failed to fetch'); net.writes.push(ref.path); docs[ref.path] = JSON.parse(JSON.stringify(d)); },
      baCall: async q => (q.sales === 'cat' ? { ok: true, map: Object.fromEntries(Object.keys(book(300)).map(s => [s, { color: 'Blue', subcat: 'Napkins', size: 'S' }])) } : { ok: true, lastRow: 1200, d: book(600), next: 0, book: q.book }),
    }) });
    const A = page();
    await A.ensureSa();
    const before = JSON.stringify(A.docs), shown = A.el('saTable').innerHTML, names0 = A.SA().data.sku.map(r => r.name).join();
    let n = 0;
    net.down = () => ++n === 3;                            // the line goes at the last of the three documents of rows
    await A.saRebuild();
    const readable = docs => JSON.stringify(Object.fromEntries(Object.entries(docs).filter(([k]) => !/^sarows\/SPb_/.test(k))));
    ok('a save that breaks off: everything the saved table is made of is unchanged', readable(A.docs) === before && net.writes.join() === 'sarows/SPb_0,sarows/SPb_1', net.writes);
    ok('…the page says so, and still shows the saved table, in every view', /^The new table was worked out but not saved: Sellora could not reach the database .* The saved one is unchanged\. Press Rebuild from orders to try again\.$/.test(A.el('saMsg').innerHTML)
      && A.el('saTable').innerHTML === shown && A.SA().data.sku.map(r => r.name).join() === names0, A.el('saMsg').innerHTML);
    await A.loadSaCache();
    ok('…read again: the table of before, whole', A.SA().err === '' && A.SA().data.sku.map(r => r.name).join() === names0);

    net.down = null; net.writes = [];
    await A.saRebuild();
    ok('with the line back: the rows first, in the place not in use, the summary that points to them last', net.writes.join() === 'sarows/SPb_0,sarows/SPb_1,sarows/SPb_2,salesanalysis/SP', net.writes);
    ok('…it is on screen: 600 SKUs, half of them "(unknown)"', A.SA().data.sku.length === 600 && /\(unknown\)/.test(A.el('saTable').innerHTML));
    const B = page(); Object.keys(B.docs).forEach(k => delete B.docs[k]); Object.assign(B.docs, JSON.parse(JSON.stringify(A.docs)));
    await B.ensureSa();
    ok('…somebody else reads the new one', B.SA().err === '' && B.SA().data.sku.length === 600 && B.SA().data.sku[599].name.startsWith('NEW-'), B.SA().err);
    net.writes = [];
    await B.saRebuild();
    ok('the next rebuild goes back to the first place', net.writes.join() === 'sarows/SP_0,sarows/SP_1,sarows/SP_2,salesanalysis/SP', net.writes);
    await A.loadSaCache();
    ok('…a page that reads the older one meanwhile still gets it whole', A.SA().err === '' && A.SA().data.sku.length === 600);

    // two rebuilds written over each other: said, never shown mixed
    B.docs['sarows/SP_1'].build += 1;
    await B.loadSaCache();
    ok('rows of two rebuilds mixed: not shown as one table, and it says what to do', B.SA().data === null && /two rebuilds were saved at the same moment .* press Rebuild from orders once more/.test(B.SA().err), B.SA().err);

    B.renderSa();
    ok('…on the page too', /The saved table of Ridhi could not be read: two rebuilds were saved at the same moment .* press Rebuild from orders once more\. Try again$/.test(strip(B.el('saTable').innerHTML)), strip(B.el('saTable').innerHTML));

    // the saved table cannot be read: the reason and "Try again", not "Nothing to show" (and not "Nothing built")
    let off = true;
    const R = load(WORDS + '\n;' + SRC('sales-analysis.js'), { ctx: docs => ({ getDoc: async ref => { if (off) throw new Error('Failed to fetch'); return { exists: () => ref.path in docs, data: () => JSON.parse(JSON.stringify(docs[ref.path])) }; } }) });
    await R.ensureSa();
    ok('a failed read says why, with "Try again"', strip(R.el('saTable').innerHTML) === 'The saved table of Ridhi could not be read: Sellora could not reach the database — check your internet connection and try again. Try again' && /data-pkretry="sa"/.test(R.el('saTable').innerHTML), strip(R.el('saTable').innerHTML));
    off = false;
    await R.saAgain();
    ok('…pressed with the line back: the table', R.SA().err === '' && (R.el('saTable').innerHTML.match(/<tr[ >]/g) || []).length > 20);

    // the other brand is picked while one is being rebuilt
    const C = page();
    await C.ensureSa();
    const cpc = JSON.stringify([C.docs['salesanalysis/CPC'], C.docs['sarows/CPC_0'], C.docs['sarows/CPC_1']]);
    net.writes = [];
    net.hold = async p => { if (p === 'sarows/SPb_0') { net.hold = null; C.el('saBrand').value = 'CPC'; await C.el('saBrand')._on.change(); } };
    await C.saRebuild();
    ok('CPC picked while Ridhi is rebuilt: Ridhi\'s table is saved as Ridhi\'s, CPC\'s is untouched and is the one on screen', net.writes.every(p => /\/SPb?(_|$)/.test(p)) && net.writes.includes('salesanalysis/SP')
      && JSON.stringify([C.docs['salesanalysis/CPC'], C.docs['sarows/CPC_0'], C.docs['sarows/CPC_1']]) === cpc && C.SA().brand === 'CPC' && C.SA().data.sku.every(r => r.name.startsWith('RT-')), net.writes);
    ok('…and it says so', C.el('saMsg').innerHTML === 'The Ridhi table is rebuilt and saved.', C.el('saMsg').innerHTML);
  }

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
