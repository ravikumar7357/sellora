/* ================= SALES · 1 · OVERVIEW · VARIATION INSIGHTS: what to do about colours, sizes and stock =================
 * Screens: Variation Insights (ensureVins runs when the tab opens — core/nav.js). Sales → 1 · Overview, after Sales Dashboard;
 * comes with the Sales Dashboard right (TAB_INHERIT). Draws all of #vinsPane.
 * THE LOOK (16 Dec 2026) is Sales Dashboard's Story view: the same sticky bar, big section titles with a grey line under them,
 * rounded cards, sparklines, the same page width and background — its own styles (styles.css "THE SALES DASHBOARD AS CHAPTERS"
 * cover #paneVins too; "VARIATION INSIGHTS" adds this screen's bars, grids and tables) and its own motion
 * (sales/variation-motion.js, built on Sales Dashboard's helpers).
 * ONE LONG PAGE, every section open, in this order: What to do now (4–6 action cards: Restock, Cap ads, Ad money wasted,
 * Shrinking, Dead stock, Growing, Add a size, each with the number behind it, and ✨ Insights — Sellora's own points; Claude's
 * only on a click, its price shown first) → Overview (the headline numbers, the trend) → Colours → Sizes → Categories →
 * Products → Stock → Period table → Data checks. Each section: a title, a subtitle, its charts, a one-line takeaway under each;
 * a long list shows its top 10 with "Show more". A card click filters and jumps to its section; a bar or row click filters
 * in place. The bar: brand, Week / Month / Quarter, vs previous / vs last year, "Last refreshed" (the list of every source on a
 * click), Refresh (an orange dot when a source is out of date, and one short line under it), Download Excel.
 * The headline is Sales Dashboard's total for the same brand and period, with the per-product split and any gap shown. Reads
 * only (sales/variation-data.js); the sums are sales/variation-calc.js (tested on its own: tests/sellora-variation-insights-test.js).
 * Main functions: ensureVins, vinsDraw, vinsCtl (every click), vinsExportSpec. */

PK_PAGES.vins = {
  t: 'Variation Insights', q: 'Which colours, sizes and products need action now?',
  how: 'Every figure is read live from Sellora\'s backend and kept only while the page is open: the catalogue (colour, size and '
    + 'sub-category per SKU), the nightly weekly caches (sales, Sponsored Products ads, sessions), the last 45 days per product and '
    + 'the saved stock. Month and Quarter add the Orders workbooks (as Sales Analysis reads them) and one Amazon ad report per whole '
    + 'month Amazon still keeps (about 95 days). The window is the last COMPLETE week, month or quarter (Sunday to Saturday, US '
    + 'Pacific), against the one before or the same one last year. The headline is Sales Dashboard\'s own total for the same brand '
    + 'and days; the products are added up under it and any part not split by product is shown. The cards: Restock — sells '
    + VINS_CFG.restockMinL30 + '+ a month, under ' + VINS_CFG.restockCoverDays + ' days of stock at the last 30 days\' pace. Cap ads — under '
    + VINS_CFG.capCoverDays + ' days of stock with $' + VINS_CFG.capMinSpend4w + '+ of ads in the last 4 weeks. Ad money wasted — a colour '
    + 'taking at least ' + VINS_CFG.wasteRatio + '× its share of sales in ad spend (and 5+ points more). Growing / Shrinking — a colour up or '
    + 'down ' + Math.round(VINS_CFG.movePct * 100) + '% or more, selling at least $' + VINS_CFG.moveMinSales30.toLocaleString('en-US') + ' a month. Dead stock — '
    + VINS_CFG.deadMinUnits + '+ units with no sale in 30 days, or over a year of stock. Add a size — a size that is '
    + Math.round(VINS_CFG.sizeTopShare * 100) + '%+ of a category\'s last 13 weeks in ' + VINS_CFG.sizeMinColours + '+ colours, missing in a colour '
    + 'that is ' + Math.round(VINS_CFG.sizeColourShare * 100) + '%+ of it (and not in the catalogue). ✨ Ask AI sends only the findings on screen '
    + '(never product data) and is refused if Claude names a number that is not on screen.',
  soon: [],
};

// The sections, in the page's order: [id, title, glow colour (Sales Dashboard's own seven), the jump row's word]
const VINS_SECS = [['do', 'What to do now.', '#4d8dff', 'What to do'], ['over', 'The overview.', '#8b5cf6', 'Overview'],
  ['colours', 'Colours, explained.', '#14b8a6', 'Colours'], ['sizes', 'Sizes, explained.', '#f59e0b', 'Sizes'],
  ['cats', 'Categories, explained.', '#22c3ee', 'Categories'], ['products', 'Products, explained.', '#22c55e', 'Products'],
  ['stock', 'Stock, explained.', '#4d8dff', 'Stock'], ['table', 'Period by period.', '#8b5cf6', 'Period table'],
  ['checks', 'Data checks.', '#64748b', 'Data checks']];
// The views the action cards point at (calc's c.focus.tab), and the section each one is now
const VINS_TABS = [['overview', 'Overview'], ['colours', 'Colours'], ['sizes', 'Sizes'], ['cats', 'Categories'], ['products', 'Products'], ['stock', 'Stock'], ['table', 'Period table']];
const VINS_TAB_SEC = { overview: 'over', colours: 'colours', sizes: 'sizes', cats: 'cats', products: 'products', stock: 'stock', table: 'table' };
const VINS_TONE = { restock: 'act', cap: 'bad', waste: 'bad', shrink: 'act', dead: 'act', grow: 'good', size: 'info' };
const VINS_ICON = { restock: '📦', cap: '⏸', waste: '💸', shrink: '↘', dead: '🧊', grow: '↗', size: '➕' };
const VINS_BY = [['total', 'Total'], ['color', 'Colour'], ['fam', 'Colour family'], ['size', 'Size'], ['cat', 'Category'], ['sub', 'Sub-category'], ['item', 'Product']];
const VINS_MEASURE = [['s', 'Sales', 'money'], ['u', 'Units', 'int'], ['sp', 'Ad spend', 'money'], ['as', 'Ad sales', 'money'], ['acos', 'ACoS', 'pct'],
  ['tacos', 'TACOS', 'pct'], ['ss', 'Sessions', 'int'], ['cvr', 'Conversion', 'pct'], ['aov', 'Average price', 'money2']];
const VINS_KEYFN = { total: () => 'Total', color: it => it.color, fam: it => it.fam, size: it => it.size, cat: it => it.cat, sub: it => it.sub, item: it => it.i };
const VINS_TOP = 10;                // a long list shows this many, then "Show more"
const VINS_BARS_MAX = 40;           // bars drawn after "Show more" (the table under them has every row)
const VINS_ROWS_MAX = 300;          // table rows drawn after "Show more" (the download has them all)
const VINS_SPARK_N = 13;            // the sparklines: the last 13 periods up to the window
// Where to fix a source that is out of date (the short line under Refresh, and the list of sources)
const VINS_FIX = { Catalogue: 'press Refresh', 'Weekly sales': 'check the nightly run', 'Weekly ads': 'check the nightly run', Sessions: 'check the nightly run',
  'Last 45 days': 'check the nightly run', Stock: 'refresh Inventory Age', 'Sales Dashboard': 'refresh Sales Dashboard', 'Monthly orders': 'press Refresh' };
// The screen's state: brand · period · compare · filters · the card in focus · the open lists · sorts · the AI's answers
let VS = { brand: '', gran: 'week', cmp: 'prev', cat: '', fam: '', size: '', color: '', list: null, card: '', more: '', open: {}, pop: false,
  heatCat: '', by: 'color', met: 's', sort: {}, D: null, Dver: -1, ver: 0, ai: {}, aiBusy: '', aiOwn: false, w: 0, drawn: false };

/* ---------- small helpers ---------- */
const vinsE = s => pkEsc(s);
const vinsTipAttr = html => ' data-tip="' + pkEsc(html) + '"';
const vinsFmt = (t, v) => (v == null || !vinsOk(v) ? '—' : t === 'money' ? vinsMoney(v) : t === 'money2' ? '$' + v.toFixed(2) : t === 'pct' ? vinsPct(v)
  : t === 'num' ? v.toLocaleString('en-US', { maximumFractionDigits: 1 }) : vinsInt(v));
const vinsChgHtml = ch => (vinsOk(ch) ? `<small class="vins-ch ${ch >= 0 ? 'up' : 'dn'}">${vinsChg(ch)}</small>` : '');
const vinsDelta = ch => (vinsOk(ch) ? `<span class="sdx-delta ${ch >= 0 ? 'up' : 'down'}">${vinsChg(ch)}</span>` : '');
const vinsBrandWord = b => (b === 'ALL' ? 'Ridhi + CPC' : VINS_BRAND[b] || b);
const vinsNice = v => { if (!(v > 0)) return 1; const e = Math.pow(10, Math.floor(Math.log10(v))), f = v / e; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * e; };
const vinsItemName = (D, i) => { const it = D.items[i]; return it ? vinsName(it) + (VS.brand === 'ALL' && D.brands.length > 1 ? ' (' + VINS_BRAND[it.b] + ')' : '') : String(i); };
const vinsFiltered = () => !!(VS.cat || VS.fam || VS.color || VS.size || VS.list);
const vinsHm = ms => { const d = new Date(ms); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };

/* ==================================================================================================================
 * OPENING THE TAB
 * ================================================================================================================== */
function ensureVins() {
  const root = $('vinsPane');
  if (!root) return;
  if (!VS.brand) { const bs = vinsBrandsAllowed(); VS.brand = bs.length > 1 ? 'ALL' : bs[0] || 'SP'; }
  if (!root.dataset.wired) { vinsShell(root); vinsWire(root); }
  VINS.onData = vinsOnData;
  if (typeof pkExportReg === 'function') pkExportReg('vins', vinsExportSpec);
  vinsDraw();
  if (typeof vinsMotionStart === 'function') vinsMotionStart();
  if (!VINS.L) vinsLoad(false).then(() => { VS.ver++; if (VS.gran !== 'week') vinsLoadMonths(); vinsDraw(); });
  if (typeof aiStatusCheck === 'function') aiStatusCheck().then(() => vinsDraw(), () => {});
}
// Something new arrived (variation-data.js): the month walk's progress only redraws the progress line.
function vinsOnData(what) {
  const M = VINS.mon;
  if (what === 'mon' && M && !M.done && !M.err) { const el = $('vinsProg'); if (el) el.innerHTML = vinsProgHtml(); return; }
  if (what !== 'sd') VS.ver++;                       // Sales Dashboard's days feed only the headline: same model
  if (vinsVisible()) vinsDraw();
}
const vinsVisible = () => { const p = $('paneVins'); return !!p && !p.classList.contains('hide'); };

/* The page's frame, made once: the background (glow, dots), the sticky bar, the sources' list, the top line, the nine sections
 * (each: its trend lines, title, subtitle and body), the foot, the hover tip. A redraw fills the bar, the top line, the
 * subtitles and the bodies — the frame stays, so the motion's entrances play once per visit. */
function vinsShell(root) {
  const secs = VINS_SECS.map(([id, h, glow]) => `<section class="sdx-ch vins-sec" id="vinsSec-${id}" data-sec="${id}" data-glow="${glow}" aria-labelledby="vinsH-${id}">`
    + (id === 'checks' ? '' : '<div class="sdx-lines-box" aria-hidden="true"><svg class="sdx-lines" viewBox="0 0 1200 420" preserveAspectRatio="none"></svg></div>')
    + `<h2 class="sdx-h" id="vinsH-${id}">${vinsE(h)}</h2><p class="sdx-sub" id="vinsSub-${id}"></p><div class="vins-body" id="vinsBody-${id}"></div></section>`).join('');
  root.innerHTML = '<div class="sdx-bg" aria-hidden="true"><div class="sdx-glow" id="vinsGlow"></div><canvas id="vinsDots"></canvas></div>'
    + '<header class="sdx-bar" id="vinsBar"></header>'
    + '<div class="vins-pop" id="vinsPop" role="dialog" aria-labelledby="vinsPopH" hidden></div>'
    + `<div class="sdx-main"><div class="vins-top" id="vinsTop"></div>${secs}<div id="vinsFoot"></div></div>`
    + '<div class="vins-tip" id="vinsTip" role="tooltip" hidden></div>';
}

/* ==================================================================================================================
 * THE MODEL, rebuilt only when the figures change (a click redraws from the same model: well under a second)
 * ================================================================================================================== */
function vinsModel() {
  const L = VINS.L;
  if (!L) return null;
  if (VS.D && VS.Dver === VS.ver) return VS.D;
  VS.D = vinsBuild(vinsRawOf(L, VINS.mon));
  VS.Dver = VS.ver;
  return VS.D;
}
const vinsState = () => ({ brand: VS.brand, gran: VS.gran, cmp: VS.cmp, cat: VS.cat, fam: VS.fam, size: VS.size, color: VS.color, list: VS.list });

/* ==================================================================================================================
 * DRAWING: the bar · the top line · each section's subtitle and body · the foot. A part whose HTML did not change is left alone.
 * ================================================================================================================== */
function vinsSet(id, html) {
  const el = $(id);
  if (!el || el._vinsHtml === html) return false;
  el._vinsHtml = html;
  el.innerHTML = html;
  return true;
}
function vinsDraw() {
  const root = $('vinsPane');
  if (!root) return;
  if (!root.dataset.wired) { vinsShell(root); vinsWire(root); }
  const L = VINS.L, D = vinsModel(), busy = !!VINS.busy;
  root.classList.toggle('is-busy', busy && !!L);
  VS.w = root.clientWidth;
  const srcs = vinsSources();
  const body = {}, sub = {};
  let ctx = null;
  if (!L || !D) {
    const msg = busy || !L ? '' : pkEmpty('Nothing could be read: ' + (VINS.err || 'see "Last refreshed" for every source.'));
    VINS_SECS.forEach(([id]) => { body[id] = msg ? (id === 'do' ? `<div class="sdx-card vins-why">${msg}</div>` : '') : vinsSkeleton(id); });
  } else {
    ctx = vinsCtx(D, vinsState());
    if (!ctx.G) {
      body.do = vinsWhyHtml(ctx);
    } else {
      const w = ctx.w;
      const head = vinsHeadline(Object.assign({}, ctx, { mask: vinsMask(D, { brand: VS.brand }) }), vinsSdOf(ctx.brands));
      const cards = vinsCards(D, vinsState());
      VS.cardsNow = cards;
      ctx.head = head; // the trend's note says when its line (the products) is not Sales Dashboard's total
      const word = vinsCmpWord(w);
      sub.do = `${PK_PAGES.vins.q} ${w.label}, ${word}.`;
      sub.over = `Sales Dashboard's total for ${w.label}, with the products added up under it.`
        + (VS.gran === 'week' ? ' Vs last year: Month or Quarter only (26 weeks kept).' : '');
      sub.colours = 'Which colours sell, and where the ad money goes.';
      sub.sizes = 'Which sizes sell — and the sizes a colour is missing.';
      sub.cats = 'Where the sales come from, category by category.';
      sub.products = 'The products behind the numbers.';
      sub.stock = 'Days of stock at the last 30 days\' pace, product by product.';
      sub.table = `Every ${ctx.G.gran}, side by side: pick the rows and the measure.`;
      sub.checks = 'Sellora checks its own sums against Sales Dashboard on every draw.';
      body.do = vinsDoHtml(D, ctx, head, cards);
      body.over = vinsKpisHtml(D, ctx, head) + vinsTrendHtml(D, ctx);
      body.colours = vinsColoursHtml(D, ctx);
      body.sizes = vinsSizesHtml(D, ctx);
      body.cats = vinsCatsHtml(D, ctx);
      body.products = vinsProductsHtml(D, ctx);
      body.stock = vinsStockHtml(D, ctx);
      body.table = vinsPeriodHtml(D, ctx);
      body.checks = vinsChecksHtml(D, ctx, head);
    }
  }
  vinsSet('vinsBar', vinsBarHtml(srcs));
  vinsSet('vinsTop', vinsTopHtml(D, ctx));
  const changed = [];
  VINS_SECS.forEach(([id]) => {
    const sec = $('vinsSec-' + id), html = body[id] || '';
    if (sec) sec.hidden = !html;
    const s = $('vinsSub-' + id), t = sub[id] || (id === 'do' ? PK_PAGES.vins.q : '');
    if (s && s.textContent !== t) s.textContent = t;
    if (vinsSet('vinsBody-' + id, html)) changed.push(id);
  });
  vinsSet('vinsFoot', vinsFootHtml());
  vinsPopDraw(srcs);
  VS.drawn = true;
  if (typeof vinsMotionDrawn === 'function') vinsMotionDrawn(changed);
}
function vinsSkeleton(id) {
  const kpi = id === 'over', n = id === 'do' ? 3 : kpi ? 4 : 0;
  return `<div class="sdx-card vins-skel" aria-busy="true">${n ? '<div class="vins-skel-row">' + '<i></i>'.repeat(n) + '</div>' : ''}<div class="vins-skel-big"></div>`
    + (id === 'do' ? '<p class="vins-take">Reading the figures from Sellora\'s backend…</p>' : '') + '</div>';
}
function vinsWhyHtml(ctx) {
  const w = ctx.w, mon = VS.gran !== 'week' && (!VINS.mon || !VINS.mon.done);
  return `<div class="sdx-card vins-why">${pkEmpty(mon ? (VINS.mon && VINS.mon.err ? 'The monthly orders could not be read: ' + VINS.mon.err + '. Refresh to try again, or pick Week.'
    : 'Month and Quarter need the monthly orders: reading them now (the line above shows how far). Week works meanwhile.') : w.why || 'No figures for this choice.')}</div>`;
}

/* ---------- every source with its time (the list under "Last refreshed"), and whether any is out of date ---------- */
function vinsSources() {
  const L = VINS.L, M = VINS.mon;
  if (!L) return [];
  const src = [];
  const cat = L.brands.map(b => L.src['cat' + b]).filter(Boolean), catBad = cat.filter(x => x.err);
  src.push({ name: 'Catalogue', at: cat.length && !catBad.length ? L.at : '', bad: catBad.length === cat.length, note: catBad.map(x => x.err).join(' · ') });
  VINS_CACHES.forEach(([name, label]) => { const c = L.c[name] || {}; src.push({ name: label, at: c.at || '', bad: !!c.err && !c.d, note: c.err && !c.d ? c.err : '' }); });
  const st = L.brands.map(b => [b, L.src['stock' + b]]).filter(x => x[1]);
  const stAt = st.map(x => x[1].at).filter(Boolean).sort()[0] || '';
  src.push({ name: 'Stock', at: stAt, oldH: 36, none: !L.stockOk, txt: L.stockOk ? '' : 'not read',
    note: st.map(([b, s]) => VINS_BRAND[b] + ': ' + (s.err ? s.err : (s.fresh ? 'fresh from Amazon ' : 'saved ') + pkWhen(s.at))).join(' · ') });
  src.push({ name: 'Sales Dashboard', at: typeof SD !== 'undefined' && SD.at ? SD.at : '', txt: typeof SD !== 'undefined' && SD.at ? '' : 'not loaded',
    note: 'The headline. Sales Dashboard tops the last days up live and lays Seller Central\'s own day totals over the workbooks.' });
  if (M && M.done) src.push({ name: 'Monthly orders', at: M.at, note: M.brands.map(b => VINS_BRAND[b] + ' ' + vinsInt(M.last[b]) + ' rows').join(' · ') });
  src.forEach(s => { s.fix = VINS_FIX[s.name] || ''; });
  return vinsStale(src);
}
// "Last refreshed" opens this: every source, its time, a dot (green, orange when out of date, grey when not read), its note and fix.
function vinsPopDraw(srcs) {
  const pop = $('vinsPop');
  if (!pop) return;
  const opening = VS.pop && pop.hidden;
  pop.hidden = !VS.pop;
  if (!VS.pop) { vinsSet('vinsPop', ''); return; }
  const L = VINS.L;
  const li = (srcs || []).map(x => {
    const when = x.txt || pkWhen(x.at) || (x.bad ? 'could not be read' : 'not read yet');
    const st = x.bad ? 'could not be read' : x.old ? 'out of date (over ' + (x.lim >= 48 && x.lim % 24 === 0 ? x.lim / 24 + ' days' : x.lim + ' h') + ' old)' : x.none ? (x.txt || 'not read yet') : 'up to date';
    return `<li class="${x.old ? 'is-old' : x.none ? 'is-none' : 'is-ok'}"><i aria-hidden="true"></i><span><b>${vinsE(x.name)}</b> ${vinsE(when)} <span class="vins-src-st">· ${vinsE(st)}</span></span>`
      + (x.note || (x.old && x.fix) ? `<small>${vinsE(x.note || '')}${x.old && x.fix ? (x.note ? ' · ' : '') + 'To fix: ' + vinsE(x.fix) + '.' : ''}</small>` : '') + '</li>';
  }).join('');
  vinsSet('vinsPop', `<div class="vins-pop-h"><h3 id="vinsPopH">Where the figures come from</h3><button type="button" class="sdx-btn vins-pop-x" data-vact="srcs" aria-label="Close">✕</button></div>`
    + (li ? `<ul class="vins-src">${li}</ul>` : '<p>Nothing read yet.</p>')
    + (L ? `<p class="vins-pop-f">Read ${vinsE(pkWhen(L.at))} in ${(L.ms / 1000).toFixed(1)} s. Nothing on this screen is saved: Refresh reads everything again.</p>` : ''));
  vinsPopPlace();
  if (opening) { const x = pop.querySelector('.vins-pop-x'); if (x) x.focus({ preventScroll: true }); }
}
// Under the bar (and its short line), lined up with the bar's right end.
function vinsPopPlace() {
  const pop = $('vinsPop'), bar = $('vinsBar'), at = document.querySelector('#vinsBar .sdx-bar-r');
  if (!pop || pop.hidden || !bar || !at) return;
  const vw = document.documentElement.clientWidth || window.innerWidth;
  pop.style.top = Math.round(Math.max(0, bar.getBoundingClientRect().bottom) + 8) + 'px';
  pop.style.right = Math.max(12, Math.round(vw - at.getBoundingClientRect().right)) + 'px';
}

/* ---------- the bar: brand · period · compare | Last refreshed · Refresh · Download Excel; the out-of-date line; the filters ---------- */
function vinsBarHtml(srcs) {
  const bs = vinsBrandsAllowed(), seg = (attr, label, list, cur, dis) => `<div class="sdx-seg" role="group" aria-label="${label}">${list.map(([k, t, tip]) => {
    const off = dis && dis[k];
    return `<button type="button" data-${attr}="${k}" class="${cur === k ? 'on' : ''}" aria-pressed="${cur === k}"${off ? ' disabled aria-disabled="true"' : ''}${tip || off ? ` title="${vinsE(off || tip)}"` : ''}>${t}</button>`;
  }).join('')}</div>`;
  const brands = bs.length > 1 ? [['ALL', 'Ridhi + CPC'], ['SP', 'Ridhi'], ['CPC', 'CPC']] : bs.map(b => [b, VINS_BRAND[b]]);
  const weekWhy = 'Week vs last year needs a year of weekly figures, and Sellora keeps 26 weeks. Pick Month or Quarter to compare with last year.';
  const L = VINS.L, old = srcs.filter(x => x.old), line = vinsStaleLine(srcs);
  const when = L ? 'Last refreshed ' + (new Date(L.at).toDateString() === new Date().toDateString() ? vinsHm(L.at) : pkWhen(L.at)) : VINS.busy ? 'Reading…' : 'Not read yet';
  const refTip = 'Read every figure again from the backend' + (old.length ? ' — ' + old.length + ' source' + (old.length === 1 ? ' is' : 's are') + ' out of date' : '');
  let html = seg('vb', 'Brand', brands, VS.brand)
    + seg('vg', 'Period', [['week', 'Week', 'Sunday to Saturday, the last complete one'], ['month', 'Month', 'The last complete month'], ['quarter', 'Quarter', 'The last complete quarter']], VS.gran)
    + seg('vc', 'Compare', [['prev', 'vs previous'], ['yoy', 'vs last year']], VS.cmp, { yoy: VS.gran === 'week' ? weekWhy : '' })
    + '<div class="sdx-bar-r">'
    + `<button type="button" class="vins-when" data-vact="srcs" aria-expanded="${!!VS.pop}" aria-controls="vinsPop" title="Every source and its time">${vinsE(when)}</button>`
    + `<button type="button" class="sdx-btn vins-refresh${old.length ? ' is-old' : ''}" data-vact="refresh"${VINS.busy ? ' disabled' : ''} title="${vinsE(refTip)}">`
    + `${VINS.busy ? 'Reading…' : 'Refresh'}${old.length ? '<i class="vins-old-dot" aria-hidden="true"></i><span class="vins-sr"> (' + old.length + ' out of date)</span>' : ''}</button>`
    + '<button type="button" class="sdx-btn" data-pkxl="vins">Download Excel</button></div>';
  if (line) html += `<button type="button" class="vins-stale" data-vact="srcs" aria-controls="vinsPop">${vinsE(line)}</button>`;
  html += vinsChipsHtml();
  return html;
}
/* ---------- under the bar: progress, the window's note, the jump row, the category and colour family ---------- */
function vinsTopHtml(D, ctx) {
  const opts = (list, cur, all) => `<option value="">${all}</option>` + list.map(x => `<option value="${vinsE(x)}"${x === cur ? ' selected' : ''}>${vinsE(x)}</option>`).join('');
  const cats = D ? [...new Set(D.items.map(it => it.cat))].filter(c => c !== 'Unknown').sort() : [];
  const fams = D ? [...new Set(D.items.map(it => it.fam))].sort() : [];
  const why = ctx && ctx.G && ctx.w.why && !(VS.gran === 'week' && VS.cmp === 'yoy') ? `<p class="vins-note-line">${vinsE(ctx.w.why)}</p>` : '';
  const shown = !!(ctx && ctx.G);
  return `<div id="vinsProg" class="vins-prog" role="status">${vinsProgHtml()}</div>${why}`
    + '<div class="vins-nav">'
    + (shown ? '<nav class="vins-jump" aria-label="Jump to a section"><span class="vins-jump-l">Jump to</span>'
      + VINS_SECS.map(([id, , , w]) => `<button type="button" data-vjump="${id}">${vinsE(w)}</button>`).join('') + '</nav>' : '<span></span>')
    + '<div class="vins-filt">'
    + `<select class="vins-pick" data-vsel="cat" title="Category" aria-label="Category">${opts(cats, VS.cat, 'All categories')}</select>`
    + `<select class="vins-pick" data-vsel="fam" title="Colour family" aria-label="Colour family">${opts(fams, VS.fam, 'All colour families')}</select>`
    + '</div></div>';
}
function vinsProgHtml() {
  const M = VINS.mon, F = VINS.fresh, out = [];
  if (VINS.busy && VINS.L) out.push('Reading everything again…');
  if (M && !M.done) out.push(vinsMonTxt(M));
  const ad = vinsAdTxt(M);
  if (ad) out.push(ad);
  if (F && F.txt) out.push(F.txt);
  if (F && F.cut && F.state === 'done') out.push('Amazon\'s inventory report listed ' + vinsInt(F.cut) + ' more SKUs than it hands over: those keep no stock figure.');
  return out.map(t => `<span>${vinsE(t)}</span>`).join('');
}
/* ---------- the filters in force, each with ✕ (in the bar, so they stay in sight down the page) ---------- */
function vinsChipsHtml() {
  const chips = [];
  if (VS.cat) chips.push(['cat', 'Category: ' + VS.cat]);
  if (VS.fam) chips.push(['fam', 'Family: ' + VS.fam]);
  if (VS.color) chips.push(['color', 'Colour: ' + VS.color]);
  if (VS.size) chips.push(['size', 'Size: ' + VS.size]);
  if (VS.list) chips.push(['list', VS.list.label + ' (' + VS.list.ids.length + ')']);
  if (!chips.length) return '';
  return '<div class="vins-chips" role="group" aria-label="Filters"><span class="vins-chips-l">Filtered</span>' + chips.map(([k, t]) => `<button type="button" class="vins-chip" data-vclear="${k}" title="Remove this filter">${vinsE(t)} <span aria-hidden="true">✕</span></button>`).join('')
    + '<button type="button" class="vins-chip vins-chip-all" data-vclear="all">Clear all</button></div>';
}
/* ---------- the foot: what is coming, How Sellora decides ---------- */
function vinsFootHtml() {
  const soon = (PK_PAGES.vins.soon || []).join(' · ');
  return `<p class="sdx-foot">Coming: ${soon ? vinsE(soon) : 'nothing on the way for this page'} · <button type="button" class="sdx-link vins-how" data-pkhow="vins" aria-haspopup="dialog">How Sellora decides</button>`
    + ' · Read live from Sellora\'s backend; nothing on this screen is saved.</p>';
}

/* ==================================================================================================================
 * 1 · WHAT TO DO NOW: the action cards, ✨ Insights
 * ================================================================================================================== */
function vinsDoHtml(D, ctx, head, cards) {
  const n = Math.min(cards.length, VINS_CFG.cardsMax);
  const take = n ? `<p class="vins-take">${n} thing${n === 1 ? '' : 's'} to act on, most urgent first. A click on a card shows it in its section, filtered to it; a second click puts everything back.</p>` : '';
  return '<div class="vins-do">' + vinsCardsHtml(cards) + take + '</div>' + vinsInsightsHtml(D, ctx, head, cards);
}
/* the action cards: 4–6, most urgent first; a click filters to it and jumps to its section */
function vinsCardsHtml(cards) {
  if (!cards.length) return '<div class="vins-cards-none sdx-card"><b>Nothing needs action for this choice.</b> <span>No product is short of stock, no colour wastes ad money and none moved 20% or more.</span></div>';
  const shown = cards.slice(0, VINS_CFG.cardsMax);
  let html = `<div class="vins-cards" style="--vins-cn:${shown.length === 6 ? 3 : shown.length}" role="group" aria-label="What to do">` + shown.map(c => {
    const n = c.items.length, on = VS.card === c.kind;
    return `<div class="vins-card vins-${VINS_TONE[c.kind]}${on ? ' on' : ''}">`
      + `<button type="button" class="vins-card-main" data-vcard="${c.kind}" aria-pressed="${on}" title="${vinsE(c.text)}. Click: show it in ${vinsE(vinsTabName(c.focus.tab))}.">`
      + `<span class="vins-card-l"><span aria-hidden="true">${VINS_ICON[c.kind]}</span> ${vinsE(c.label)}</span>`
      + `<b class="vins-card-h">${vinsE(c.head)}</b><span class="vins-card-n">${vinsE(c.num)}</span></button>`
      + (n > 1 ? `<button type="button" class="vins-card-more" data-vmore="${c.kind}" aria-expanded="${VS.more === c.kind}">+${n - 1} more</button>` : '')
      + '</div>';
  }).join('') + '</div>';
  if (cards.length > shown.length) html += `<p class="vins-also">Also: ${cards.slice(shown.length).map(c => `<button type="button" class="sdx-link vins-link" data-vcard="${c.kind}" title="${vinsE(c.text)}">${vinsE(c.label)} · ${vinsE(c.head)}</button>`).join(' · ')}</p>`;
  const open = cards.find(c => c.kind === VS.more);
  if (open) {
    html += `<div class="sdx-card vins-more"><div class="vins-more-h"><b>${vinsE(open.label)} · ${open.items.length}</b><button type="button" class="sdx-btn" data-vcard="${open.kind}">Show them in ${vinsE(vinsTabName(open.focus.tab))}</button>`
      + `<button type="button" class="sdx-btn" data-vmore="" aria-label="Close">✕</button></div><ol>`
      + open.items.slice(0, 40).map(x => `<li><b>${vinsE(x.name)}</b> <span class="vins-mute">${vinsE(x.text)}</span></li>`).join('')
      + (open.items.length > 40 ? `<li class="vins-mute">…and ${open.items.length - 40} more (Download Excel lists them all)</li>` : '') + '</ol></div>';
  }
  return html;
}
const vinsTabName = t => (VINS_TABS.find(x => x[0] === t) || ['', t])[1];

/* ---------- ✨ Insights: Sellora's own points always; Claude's on a click (the price first) ---------- */
function vinsMix(D, ctx) {
  const all = Object.assign({}, ctx, { mask: vinsMask(D, { brand: VS.brand }) });
  const tot = vinsRows(D, all, () => 'ALL')[0], lines = [];
  const top = (keyFn, word) => { const r = vinsRows(D, all, keyFn).filter(x => x.key !== 'Unknown')[0]; if (r && vinsOk(r.share)) lines.push(r.key + ' is the biggest ' + word + ': ' + vinsPct(r.share) + ' of sales'); };
  top(it => it.color, 'colour'); top(it => it.size, 'size'); top(it => it.cat, 'category');
  const adOk = tot && tot.sp != null;
  return { adSpend: adOk ? tot.sp : null, tacos: adOk ? vinsRatio(tot.sp, tot.s) : null, acos: adOk ? vinsRatio(tot.sp, tot.as) : null, lines };
}
function vinsInsightsHtml(D, ctx, head, cards) {
  const own = vinsPoints(ctx, head, cards), mix = vinsMix(D, ctx);
  if (!own.length) own.push(...mix.lines.map(x => x + '.'));
  if (!own.length) own.push('Nothing stands out for ' + ctx.w.label + '.');
  const facts = vinsFacts(Object.assign({}, ctx, { S: vinsState() }), head, cards, mix), key = JSON.stringify([VS.brand, facts]);
  VS.factsNow = { key, facts };
  const got = VS.ai[key], on = typeof aiOn === 'function' && aiOn();
  const showAi = got && got.ok && !VS.aiOwn;
  const pts = showAi ? got.points : own;
  let foot = '';
  if (got && got.ok) {
    foot = `<span>${showAi ? 'Written by Claude from the findings on this screen' : 'Sellora\'s own points'}${got.cached ? ' · asked before: free' : got.costUsd != null ? ' · cost $' + (+got.costUsd < 0.01 ? (+got.costUsd).toFixed(3) : (+got.costUsd).toFixed(2)) : ''}</span>`
      + `<button type="button" class="sdx-link vins-link" data-vact="aiswap">${showAi ? 'Show Sellora\'s own points' : 'Show Claude\'s points'}</button>`;
  } else if (got && got.error) foot = `<span class="vins-bad">${vinsE(got.error)}</span> <span>Sellora's own points are shown.</span>`;
  else foot = `<span>Sellora's own points, from the cards and the headline.${on ? '' : ' AI is not set up on this backend: these work without it.'}</span>`;
  const used = typeof aiUsedLine === 'function' ? aiUsedLine() : '';
  const cost = on ? vinsCostTxt(vinsAiCost(facts, typeof AI !== 'undefined' ? AI.price : null)) : '';
  const btn = on && !(got && got.ok) ? `<button type="button" class="sdx-btn vins-ai-btn" data-vact="ai"${VS.aiBusy === key ? ' disabled' : ''} title="Sends only the findings listed here (never product data). Claude writes 3–6 points; a number not on screen is refused.">`
    + (VS.aiBusy === key ? 'Asking Claude…' : `✨ Ask AI · ${vinsE(cost)}`) + '</button>' : '';
  return `<section class="sdx-card vins-ins" aria-label="Insights"><div class="vins-ch-h"><h3 class="sdx-card-h">✨ Insights <small>${vinsE(ctx.w.label)} ${vinsE(vinsCmpWord(ctx.w))}</small></h3>${btn}</div>`
    + `<ul class="vins-pts">${pts.map(p => `<li>${vinsE(p)}</li>`).join('')}</ul><div class="vins-ins-f">${foot}${used ? `<span>${vinsE(used)}</span>` : ''}</div></section>`;
}
async function vinsAskAi() {
  const F = VS.factsNow;
  if (!F || VS.aiBusy) return;
  VS.aiBusy = F.key;
  vinsDraw();
  const ans = await vinsAiAsk(VS.brand, F.facts);
  let got;
  if (ans && ans.ok && Array.isArray(ans.points) && ans.points.length) {
    const pts = ans.points.map(p => String(p || '').trim()).filter(Boolean).slice(0, 6);
    got = vinsNumsOk(pts.join('\n'), F.facts) ? { ok: true, points: pts, cached: !!ans.cached, costUsd: ans.costUsd, model: ans.model || '' }
      : { ok: false, error: 'The AI named a number that is not on the screen.' };
  } else got = { ok: false, error: (ans && ans.error) || 'The AI did not answer.' };
  if (ans && typeof AI !== 'undefined') { if (ans.monthUsd != null) AI.month = Number(ans.monthUsd) || 0; if (ans.limitUsd != null) AI.limit = Number(ans.limitUsd) || AI.limit; }
  VS.ai[F.key] = got;
  VS.aiOwn = false;
  VS.aiBusy = '';
  vinsDraw();
}

/* ==================================================================================================================
 * 2 · THE OVERVIEW: Sales Dashboard's total, the split under it, ads, stock — each with its sparkline; the trend
 * ================================================================================================================== */
// A sparkline (Sales Dashboard's own drawing, sales-charts.js sdcSparks): the last periods up to the window, its latest move strong.
function vinsSpark(vals, label) {
  const pts = vals.map((v, i) => [i, v]).filter(p => vinsOk(p[1]));
  if (pts.length < 2) return '<div class="sdx-spark"></div>';
  const W = 200, H = 34, n = vals.length, max = Math.max(1, ...pts.map(p => p[1]));
  const xy = i => [(n > 1 ? i / (n - 1) * W : W / 2).toFixed(1), (H - 2 - vals[i] / max * (H - 6)).toFixed(1)];
  let all = '', on = false;
  vals.forEach((v, i) => { if (vinsOk(v)) { all += (on ? 'L' : 'M') + xy(i).join(','); on = true; } else on = false; });
  const b = pts[pts.length - 1][0];
  const area = all.split('M').filter(Boolean).map(seg => { const xs = seg.split('L'), x0 = xs[0].split(',')[0], x1 = xs[xs.length - 1].split(',')[0]; return `M${seg}L${x1},${H}L${x0},${H}Z`; }).join('');
  const own = vinsOk(vals[b - 1]) ? `M${xy(b - 1).join(',')}L${xy(b).join(',')}` : '';
  return `<div class="sdx-spark" title="${vinsE(label)}"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><path class="area" d="${area}"/>`
    + `<path d="${all}" style="opacity:.35"/>${own ? `<path d="${own}"/>` : ''}</svg></div>`;
}
function vinsKpisHtml(D, ctx, head) {
  const w = ctx.w, word = vinsCmpWord(w), G = ctx.G, K = ctx.K;
  const split = vinsRows(D, ctx, () => 'ALL')[0] || { s: 0, u: 0, sP: null, uP: null, sp: null, as: null };
  const all = vinsRows(D, Object.assign({}, ctx, { mask: vinsMask(D, { brand: VS.brand }) }), () => 'ALL')[0] || { s: 0, u: 0, sp: null, as: null, sP: null };
  const filtered = vinsFiltered();
  const sdCh = head.sales != null && head.salesP != null ? vinsChange(head.sales, head.salesP) : vinsChange(all.s, all.sP);
  const sdChU = head.units != null && head.unitsP != null ? vinsChange(head.units, head.unitsP) : vinsChange(all.u, all.uP);
  let sub;
  if (head.sales == null) {
    sub = head.sd ? `<span class="vi-pill is-warn">Sales Dashboard is missing ${head.missing} day${head.missing === 1 ? '' : 's'} of this window</span> the products add up to ${vinsMoney(head.split)}`
      : '<span class="vi-pill">Sales Dashboard is loading</span> the products add up to ' + vinsMoney(head.split);
  } else if (head.ok) {
    sub = `<span class="vi-pill is-up">Matches Sales Dashboard</span> the products add up to ${vinsMoney(head.split)}${Math.abs(head.gap) >= 1 ? ' (' + vinsMoney(head.gap) + ' apart)' : ''}`;
  } else {
    sub = `<span class="vi-pill is-warn">${vinsMoney(Math.abs(head.gap))} (${vinsPct(Math.abs(head.gapPct))}) ${head.gap > 0 ? 'not split by product' : 'more in the products'}</span> `
      + 'the products add up to ' + vinsMoney(head.split) + ' — see Data checks';
  }
  // the sparklines: the brand's products, the last 13 periods up to the window
  const g = vinsGroup(D, G, vinsMask(D, { brand: VS.brand }), () => 'ALL').get('ALL');
  const ps = []; for (let p = Math.max(0, w.last - VINS_SPARK_N + 1); p <= w.last; p++) ps.push(p);
  const per = G.gran, spark = (k, what) => (g ? vinsSpark(ps.map(p => vinsVal(g, k, p, K)), what + ' per ' + per + ', the last ' + ps.length + ' ' + per + 's (the products); the latest move drawn strong') : '<div class="sdx-spark"></div>');
  const tile = (label, val, ch, s, cls, sp) => `<div class="sdx-kpi vins-kpi${cls ? ' ' + cls : ''}"><div class="sdx-kpi-l vins-kpi-l">${label}</div><div class="sdx-kpi-v vins-kpi-v">${val}</div>`
    + (ch != null ? `<div class="sdx-kpi-s vins-kpi-c">${vinsDelta(ch)} ${vinsE(word)}</div>` : '') + (s ? `<div class="sdx-kpi-s vins-kpi-s">${s}</div>` : '') + (sp || '') + '</div>';
  const adOk = !!K.ad[w.last];
  const tacos = adOk ? vinsRatio(all.sp, head.sales != null ? head.sales : all.s) : null;
  const stk = D.hasStock ? vinsStockBy(D, ctx.mask, () => 'ALL').get('ALL') : null;
  const out = [
    tile('Sales · ' + vinsE(w.label), head.sales != null ? vinsMoney(head.sales) : vinsMoney(head.split), sdCh, sub, 'vins-kpi-main', spark('s', 'Sales')),
    tile('Units', vinsInt(head.units != null ? head.units : head.splitU), sdChU, head.units != null ? 'Sales Dashboard\'s units; the products: ' + vinsInt(head.splitU) : 'the products\' units', '', spark('u', 'Units')),
    tile('Ad spend', adOk ? vinsMoney(all.sp) : '—', null, adOk ? 'TACOS ' + vinsPct(tacos) + ' · ACoS ' + vinsPct(vinsRatio(all.sp, all.as)) + ' (Sponsored Products)' : 'No ad figures for ' + vinsE(w.label), '', spark('sp', 'Ad spend')),
    tile('Stock', stk ? vinsInt(stk.q) + ' units' : '—', null, stk ? (vinsOk(stk.cover) || stk.cover === Infinity ? vinsDaysTxt(stk.cover) + ' at the last 30 days\' pace' : 'pace not known') : 'not read'),
  ];
  if (filtered) out.push(tile('In view (filters)', vinsMoney(split.s), vinsChange(split.s, split.sP), vinsPct(vinsRatio(split.s, all.s)) + ' of the brand\'s product sales', 'vins-kpi-in'));
  return `<div class="sdx-card"><div class="sdx-kpis vins-kpis">${out.join('')}</div></div>`;
}
const vinsChart = (title, body, take, o) => `<div class="sdx-card vins-chart"><div class="vins-ch-h"><h3 class="sdx-card-h">${title}</h3>${(o && o.side) || ''}</div>${body}`
  + (take ? `<p class="vins-take">${take}</p>` : '') + '</div>';
const vinsSplit = (a, b) => `<div class="sdx-split even">${a}${b}</div>`;

/* The trend: one line (the brand's sales per period, with the filters), the window shaded, a crosshair tip on every period. */
function vinsTrendHtml(D, ctx) {
  const G = ctx.G, K = ctx.K, w = ctx.w, g = vinsGroup(D, G, ctx.mask, () => 'ALL').get('ALL');
  if (!g) return vinsChart('Sales per ' + G.gran, pkEmpty('Nothing sold for this choice.'), '');
  const n = G.keys.length, Wd = vinsCardW(), H = 230, ml = 54, mr = 14, mt = 12, mb = 28;
  const iw = Wd - ml - mr, ih = H - mt - mb, step = n > 1 ? iw / (n - 1) : iw;
  const vals = Array.from(g.s), top = vinsNice(Math.max(...vals) * 1.08 || 1);
  const x = p => ml + (n > 1 ? p * step : iw / 2), y = v => mt + ih - (v / top) * ih;
  let svg = `<svg viewBox="0 0 ${Wd} ${H}" width="${Wd}" height="${H}" role="img" aria-label="Sales per ${G.gran}">`;
  for (let t = 0; t <= 4; t++) { const v = top * t / 4, yy = y(v).toFixed(1); svg += `<line class="vins-gl" x1="${ml}" x2="${Wd - mr}" y1="${yy}" y2="${yy}"/><text x="${ml - 6}" y="${(+yy + 3.5).toFixed(1)}" text-anchor="end">${vinsMoneyShort(v)}</text>`; }
  const half = n > 1 ? step / 2 : iw / 2;
  if (w.last >= 0) svg += `<rect class="vins-band" x="${(x(w.last) - half).toFixed(1)}" y="${mt}" width="${(half * 2).toFixed(1)}" height="${ih}"/>`;
  if (w.prev >= 0) svg += `<rect class="vins-band2" x="${(x(w.prev) - half).toFixed(1)}" y="${mt}" width="${(half * 2).toFixed(1)}" height="${ih}"/>`;
  let d = '', dt = '';
  for (let p = 0; p < n; p++) {
    const pt = `${x(p).toFixed(1)},${y(vals[p]).toFixed(1)}`;
    if (!G.thin[p]) d += (d ? 'L' : 'M') + pt;
    else if (p > 0) dt += `M${x(p - 1).toFixed(1)},${y(vals[p - 1]).toFixed(1)}L${pt}`;
  }
  svg += `<path class="vins-ln" d="${d}" pathLength="1"/>` + (dt ? `<path class="vins-ln vins-ln-thin" d="${dt}"/>` : '');
  [w.last, w.prev].forEach(p => { if (p >= 0) svg += `<circle class="vins-dot" cx="${x(p).toFixed(1)}" cy="${y(vals[p]).toFixed(1)}" r="4.5"/>`; });
  for (let p = 0; p < n; p++) if (G.thin[p]) svg += `<circle class="vins-dot-thin" cx="${x(p).toFixed(1)}" cy="${y(vals[p]).toFixed(1)}" r="3.5"/>`;
  const every = Math.max(1, Math.ceil(n / Math.max(3, Math.floor(iw / 64))));
  for (let p = 0; p < n; p++) if (p % every === 0 || p === w.last) svg += `<text x="${x(p).toFixed(1)}" y="${H - 8}" text-anchor="middle"${p === w.last ? ' class="vins-xl-on"' : ''}>${vinsE(vinsShort(G.gran, G.keys[p]))}</text>`;
  svg += `<line class="vins-xh" x1="0" x2="0" y1="${mt}" y2="${mt + ih}" visibility="hidden"/>`;
  for (let p = 0; p < n; p++) {
    const tip = [`<b>${vinsE(vinsLabel(G.gran, G.keys[p], true))}${G.thin[p] ? ' (so far)' : ''}</b>`, 'Sales ' + vinsMoney(vals[p]), 'Units ' + vinsInt(g.u[p])];
    const sp = vinsVal(g, 'sp', p, K); if (sp != null) tip.push('Ad spend ' + vinsMoney(sp) + ' · TACOS ' + vinsPct(vinsVal(g, 'tacos', p, K)));
    const ss = vinsVal(g, 'ss', p, K); if (ss != null) tip.push('Sessions ' + vinsInt(ss) + ' · conversion ' + vinsPct(vinsVal(g, 'cvr', p, K)));
    svg += `<rect class="vins-hit" x="${(x(p) - half).toFixed(1)}" y="${mt}" width="${(half * 2).toFixed(1)}" height="${ih}" data-x="${x(p).toFixed(1)}"${vinsTipAttr(tip.join('<br>'))}/>`;
  }
  svg += '</svg>';
  const now = vals[w.last], was = w.prev >= 0 ? vals[w.prev] : null, ch = vinsChange(now, was);
  const filtered = vinsFiltered(), hd = ctx.head;
  const apart = !filtered && hd && hd.sales != null && Math.abs(hd.gap) >= 1;
  const lead = apart ? `The products add up to <b>${vinsMoney(now)}</b> in ${vinsE(w.label)} (Sales Dashboard: ${vinsMoney(hd.sales)}, see Data checks)` : `${vinsE(w.label)}: <b>${vinsMoney(now)}</b>`;
  const take = `${lead}${vinsOk(ch) ? `, ${vinsChg(ch)} ${vinsE(vinsCmpWord(w))} (${vinsMoney(was)})` : ''}. The shaded ${G.gran} is the window${w.prev >= 0 ? ', the lighter one what it is compared with' : ''}; a dashed end is the ${G.gran} still running.`;
  return vinsChart('Sales per ' + G.gran + (filtered ? ' <small>(filtered)</small>' : ''), `<div class="vins-plot">${svg}</div>`, take);
}
// The width a chart has inside a card (the card's own padding is Sales Dashboard's clamp(22px, 3.4vw, 44px)).
function vinsCardW() {
  const b = $('vinsBody-over'), vw = typeof window !== 'undefined' && window.innerWidth ? window.innerWidth : 1200;
  const w = (b && b.clientWidth) || Math.min(1200, (VS.w || 900));
  return Math.max(280, Math.round(w - 2 * Math.min(44, Math.max(22, vw * 0.034))));
}

/* ==================================================================================================================
 * THE CHARTS AND TABLES the sections share
 * ================================================================================================================== */
// "Show more" under a long list: the top 10 first; a click shows the rest (and "Show less" folds it again)
function vinsMoreBtn(id, total) {
  if (total <= VINS_TOP) return '';
  const open = !!VS.open[id];
  return `<button type="button" class="sdx-link vins-more-btn" data-vopen="${vinsE(id)}" aria-expanded="${open}">${open ? 'Show less' : 'Show more (' + (total - VINS_TOP) + ')'}</button>`;
}
/* Ranked bars, one hue (a swatch dot carries the colour's identity); a click filters. rows: [{ key, label, val, txt, ch, sw, f, tip, on }]
 * o: { id (its "Show more"), max (bars after "Show more"), empty } */
function vinsBars(rows, o) {
  o = o || {};
  if (!rows.length) return pkEmpty(o.empty || 'Nothing sold in this window.');
  const lim = o.max || VINS_BARS_MAX, show = rows.slice(0, o.id && VS.open[o.id] ? lim : VINS_TOP);
  const max = Math.max(...rows.map(r => r.val || 0)) || 1;
  return '<div class="vins-bars">' + show.map(r => `<button type="button" class="vins-bar${r.on ? ' on' : ''}"${r.f ? ` data-f="${vinsE(r.f)}"` : ''}${vinsTipAttr(r.tip)} aria-label="${vinsE(r.label + ': ' + r.txt)}">`
    + `<span class="vins-bl">${r.sw ? `<i class="vins-sw" style="background:${vinsE(r.sw)}"></i>` : ''}<span>${vinsE(r.label)}</span></span>`
    + `<span class="vins-bt"><i style="width:${Math.max(0.5, (r.val || 0) / max * 100).toFixed(1)}%"></i></span>`
    + `<span class="vins-bv">${vinsE(r.txt)}${vinsOk(r.ch) && Math.abs(r.ch) >= 0.0005 ? vinsChgHtml(r.ch) : ''}</span></button>`).join('') + '</div>'
    + (o.id ? vinsMoreBtn(o.id, Math.min(rows.length, lim)) : '');
}
function vinsRowTip(r, label, w, D) {
  const parts = [`<b>${vinsE(label)}</b>`, `Sales ${vinsMoney(r.s)}${vinsOk(r.share) ? ' · ' + vinsPct(r.share) + ' of sales' : ''}`];
  if (r.sP != null) parts.push(`${vinsE(w.prevLabel)}: ${vinsMoney(r.sP)}${vinsOk(r.ch) ? ' (' + vinsChg(r.ch) + ')' : ''}`);
  parts.push('Units ' + vinsInt(r.u));
  if (r.sp != null) parts.push(`Ad spend ${vinsMoney(r.sp)} · ACoS ${vinsPct(r.acos)} · TACOS ${vinsPct(r.tacos)}`);
  if (r.q != null) parts.push(`Stock ${vinsInt(r.q)} · ${vinsDaysTxt(r.cover)}`);
  return parts.join('<br>');
}
const vinsBarRows = (rows, w, D, kind, labelFn) => rows.map(r => {
  const label = labelFn ? labelFn(r.key) : String(r.key);
  return { key: r.key, label, val: r.s, txt: vinsMoney(r.s), ch: r.ch, sw: kind === 'color' ? vinsSwatch(r.key) : kind === 'fam' ? VINS_FAMILY_HEX[r.key] || '' : '',
    f: kind ? kind + '|' + r.key : '', tip: vinsRowTip(r, label, w, D), on: VS[kind] === r.key };
});
function vinsTake(rows, word, w) {
  const r = rows.find(x => x.key !== 'Unknown');
  if (!r) return '';
  let t = `<b>${vinsE(r.key)}</b> is the biggest ${word}: ${vinsPct(r.share)} of sales`;
  if (vinsOk(r.ch)) t += `, ${vinsChg(r.ch)} ${vinsE(vinsCmpWord(w))}`;
  const mover = rows.filter(x => x.key !== 'Unknown' && vinsOk(x.d) && x !== r).sort((a, b) => Math.abs(b.d) - Math.abs(a.d))[0];
  if (mover && Math.abs(mover.d) >= 1) t += `. Biggest move: <b>${vinsE(mover.key)}</b> ${mover.d >= 0 ? '+' : '−'}${vinsMoney(Math.abs(mover.d)).replace('−', '')}`;
  return t + '.';
}
/* Share of sales against share of ad spend, per colour: two dots on one 0–100% line (never two axes). */
function vinsShareSpendHtml(D, ctx, rows) {
  const w = ctx.w;
  if (!ctx.K.ad[w.last]) return vinsChart('Share of sales vs share of ad spend', pkEmpty('No ad figures for ' + w.label + (w.gran === 'week' ? ': the weekly ad figures cover about 13 weeks.' : ': Amazon keeps about 95 days of ad reports.')), '');
  const all = rows.filter(r => r.key !== 'Unknown' && ((r.sp || 0) > 0 || (r.s || 0) > 0)).sort((a, b) => Math.max(b.spshare || 0, b.share || 0) - Math.max(a.spshare || 0, a.share || 0));
  if (!all.length) return vinsChart('Share of sales vs share of ad spend', pkEmpty('No colour sold or spent in this window.'), '');
  const rs = all.slice(0, VS.open.spend ? VINS_BARS_MAX : VINS_TOP);
  const top = Math.min(1, vinsNice(Math.max(...all.map(r => Math.max(r.spshare || 0, r.share || 0))) * 100) / 100);
  const pos = v => ((v || 0) / top * 100).toFixed(1);
  const body = '<div class="vins-legend"><span><i class="vins-k-s"></i>Share of sales</span><span><i class="vins-k-a"></i>Share of ad spend</span><span>scale 0–' + vinsPct(top) + '</span></div><div class="vins-bars">'
    + rs.map(r => {
      const a = Math.min(+pos(r.share), +pos(r.spshare)), b = Math.max(+pos(r.share), +pos(r.spshare)), bad = (r.spshare || 0) >= VINS_CFG.wasteRatio * (r.share || 0) && (r.spshare || 0) - (r.share || 0) >= VINS_CFG.wastePts;
      const tip = `<b>${vinsE(r.key)}</b><br>${vinsPct(r.share)} of sales (${vinsMoney(r.s)})<br>${vinsPct(r.spshare)} of ad spend (${vinsMoney(r.sp)})<br>ACoS ${vinsPct(r.acos)} · TACOS ${vinsPct(r.tacos)}`;
      return `<button type="button" class="vins-bar vins-db${VS.color === r.key ? ' on' : ''}" data-f="${vinsE('color|' + r.key)}"${vinsTipAttr(tip)} aria-label="${vinsE(r.key + ': ' + vinsPct(r.share) + ' of sales, ' + vinsPct(r.spshare) + ' of ad spend')}">`
        + `<span class="vins-bl"><i class="vins-sw" style="background:${vinsE(vinsSwatch(r.key))}"></i><span>${vinsE(r.key)}</span></span>`
        + `<span class="vins-dbt"><i class="vins-dbl${bad ? ' bad' : ''}" style="left:${a}%;width:${(b - a).toFixed(1)}%"></i><i class="vins-dt s" style="left:${pos(r.share)}%"></i><i class="vins-dt a" style="left:${pos(r.spshare)}%"></i></span>`
        + `<span class="vins-bv">${vinsPct(r.share)} · ${vinsPct(r.spshare)}${bad ? ' <small class="vins-ch dn">waste</small>' : ''}</span></button>`;
    }).join('') + '</div>' + vinsMoreBtn('spend', Math.min(all.length, VINS_BARS_MAX));
  const worst = all.filter(r => vinsOk(r.spshare) && vinsOk(r.share)).sort((a, b) => (b.spshare - b.share) - (a.spshare - a.share))[0];
  const take = worst && worst.spshare - worst.share > 0.01 ? `<b>${vinsE(worst.key)}</b> takes ${vinsPct(worst.spshare)} of ad spend for ${vinsPct(worst.share)} of sales — the widest gap.` : 'Ad spend follows sales: no colour takes much more than its share.';
  return vinsChart('Share of sales vs share of ad spend', body, take);
}

/* ---------- the tables (a table for every chart): sortable by a click on the heading; the top 10, then "Show more" ---------- */
// cols: [[key, heading, type, get(row)]]; rows already in the screen's order; f: the filter a row click applies
function vinsTable(id, cols, rows, o) {
  o = o || {};
  const st = VS.sort[id];
  let list = rows.slice();
  if (st) {
    const c = cols.find(x => x[0] === st.k);
    if (c) list.sort((a, b) => { const x = c[3](a), y = c[3](b), nx = x == null || (typeof x === 'number' && !isFinite(x) && x !== Infinity), ny = y == null || (typeof y === 'number' && !isFinite(y) && y !== Infinity);
      if (nx || ny) return nx && ny ? 0 : nx ? 1 : -1;
      return (typeof x === 'string' ? x.localeCompare(y) : x - y) * st.dir; });
  }
  const open = !!VS.open['t-' + id], shown = list.slice(0, open ? VINS_ROWS_MAX : VINS_TOP);
  const th = cols.map(([k, h, t]) => `<th class="${t !== 'text' ? 'num' : ''}"><button type="button" class="vins-th" data-vsort="${id}|${k}">${vinsE(h)}${st && st.k === k ? (st.dir > 0 ? ' ▲' : ' ▼') : ''}</button></th>`).join('');
  const td = r => cols.map(([k, h, t, get]) => { const v = get(r); return `<td class="${t !== 'text' ? 'num' : ''}">${t === 'text' ? vinsE(v == null ? '—' : v) : t === 'chg' ? vinsChgHtml(v) || '—' : t === 'days' ? vinsDaysTxt(v) : vinsFmt(t, v)}</td>`; }).join('');
  return `<div class="vins-tscroll"><table class="sdx-tbl vins-table"><thead><tr>${th}</tr></thead><tbody>`
    + shown.map(r => `<tr${o.f ? ` data-f="${vinsE(o.f(r))}" tabindex="0"` : ''}${o.on && o.on(r) ? ' class="on"' : ''}>${td(r)}</tr>`).join('')
    + '</tbody></table></div>' + vinsMoreBtn('t-' + id, Math.min(list.length, VINS_ROWS_MAX))
    + (open && list.length > shown.length ? `<p class="vins-small">Showing ${shown.length} of ${vinsInt(list.length)} — Download Excel has them all.</p>` : '');
}
const VINS_GROUP_COLS = (first, firstGet) => [['key', first, 'text', firstGet || (r => r.key)], ['s', 'Sales', 'money', r => r.s], ['share', 'Share', 'pct', r => r.share],
  ['ch', 'Change', 'chg', r => r.ch], ['u', 'Units', 'int', r => r.u], ['sp', 'Ad spend', 'money', r => r.sp], ['spshare', 'Share of ad spend', 'pct', r => r.spshare],
  ['acos', 'ACoS', 'pct', r => r.acos], ['tacos', 'TACOS', 'pct', r => r.tacos], ['ss', 'Sessions', 'int', r => r.ss], ['cvr', 'Conversion', 'pct', r => r.cvr],
  ['q', 'Stock', 'int', r => r.q], ['cover', 'Days of stock', 'days', r => r.cover]];

/* ==================================================================================================================
 * 3–9 · THE SECTIONS
 * ================================================================================================================== */
function vinsColoursHtml(D, ctx) {
  const w = ctx.w, rows = vinsRows(D, ctx, it => it.color, { withStock: true }), fams = vinsRows(D, ctx, it => it.fam);
  const sold = rows.filter(r => r.s > 0);
  return vinsSplit(vinsChart('Colours by sales', vinsBars(vinsBarRows(sold, w, D, 'color'), { id: 'colours' }), vinsTake(rows, 'colour', w) + (sold.length > VINS_BARS_MAX ? ' The table below has every colour.' : '')),
    vinsChart('Colour families', vinsBars(vinsBarRows(fams.filter(r => r.s > 0), w, D, 'fam'), { id: 'fams' }), vinsTake(fams, 'colour family', w)))
    + vinsShareSpendHtml(D, ctx, rows)
    + vinsChart('Every colour', vinsTable('colours', [...VINS_GROUP_COLS('Colour'), ['fam', 'Family', 'text', r => vinsFamily(r.key)]], rows, { f: r => 'color|' + r.key, on: r => VS.color === r.key }), '');
}
function vinsSizesHtml(D, ctx) {
  const w = ctx.w, rows = vinsRows(D, ctx, it => it.size, { withStock: true });
  return vinsChart('Sizes by sales', vinsBars(vinsBarRows(rows.filter(r => r.s > 0), w, D, 'size'), { id: 'sizes' }), vinsTake(rows, 'size', w) + (VS.cat ? '' : ' Sizes from every category are mixed here: pick a category to compare like with like.'))
    + vinsHeatHtml(D, ctx)
    + vinsChart('Every size', vinsTable('sizes', VINS_GROUP_COLS('Size'), rows, { f: r => 'size|' + r.key, on: r => VS.size === r.key }), '');
}
/* Colour × size in one category: sales per cell (one hue, darker = more); a size the catalogue lacks in that colour is marked,
 * and the ones the Add-a-size rule picks say "+ add". A click filters to the colour and size. */
function vinsHeatHtml(D, ctx) {
  const w = ctx.w, p = w.last, brands = ctx.brands;
  const catsAll = vinsRows(D, ctx, it => it.cat).filter(r => r.key !== 'Unknown' && r.s > 0);
  const cat = VS.cat || (catsAll.find(r => r.key === VS.heatCat) || catsAll[0] || {}).key;
  if (!cat) return vinsChart('Colour × size', pkEmpty('Nothing sold in this window.'), '');
  const mask = vinsMask(D, Object.assign(vinsState(), { cat }));
  const cell = new Map(), colT = new Map(), sizeT = new Map(), f = ctx.G.f;
  for (let r = 0; r < f.n; r++) {
    if (f.p[r] !== p || !mask[f.i[r]] || !f.s[r]) continue;
    const it = D.items[f.i[r]], k = it.color + '\u0001' + it.size;
    cell.set(k, (cell.get(k) || 0) + f.s[r]);
    colT.set(it.color, (colT.get(it.color) || 0) + f.s[r]);
    sizeT.set(it.size, (sizeT.get(it.size) || 0) + f.s[r]);
  }
  const cols = [...colT.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12).map(x => x[0]), sizes = [...sizeT.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(x => x[0]);
  const side = VS.cat ? '' : `<select class="vins-pick" data-vsel="heatCat" aria-label="Category for the grid">${catsAll.map(r => `<option${r.key === cat ? ' selected' : ''}>${vinsE(r.key)}</option>`).join('')}</select>`;
  if (!cols.length) return vinsChart('Colour × size · ' + vinsE(cat), pkEmpty('Nothing sold in ' + cat + ' in this window.'), '', { side });
  const inCat = new Set(), adds = new Set();
  D.has.forEach(k => { const [b, c, color, size] = k.split('|'); if (brands.includes(b) && c === cat) inCat.add(color + '\u0001' + size); });
  vinsSizeGaps(D, vinsState()).forEach(g => { if (g.cat === cat) adds.add(g.color + '\u0001' + g.size); });
  const max = Math.max(...cell.values());
  let html = `<div class="vins-tscroll"><table class="vins-heat"><thead><tr><th>Colour</th>${sizes.map(s => `<th>${vinsE(s)}</th>`).join('')}</tr></thead><tbody>`;
  cols.forEach(c => {
    html += `<tr><th><i class="vins-sw" style="background:${vinsE(vinsSwatch(c))}"></i>${vinsE(c)}</th>`;
    sizes.forEach(s => {
      const k = c + '\u0001' + s, v = cell.get(k) || 0, f2 = `cs|${c}|${s}`;
      if (v > 0) {
        const h = Math.round(12 + 80 * Math.sqrt(v / max));
        html += `<td class="vins-hc${h > 55 ? ' dark' : ''}" style="--h:${h}%" data-f="${vinsE(f2)}" tabindex="0"${vinsTipAttr(`<b>${vinsE(c)} · ${vinsE(s)}</b><br>Sales ${vinsMoney(v)} · ${vinsPct(v / colT.get(c))} of ${vinsE(c)}`)}>${vinsMoneyShort(v)}</td>`;
      } else if (adds.has(k)) html += `<td class="vins-hc add"${vinsTipAttr(`<b>${vinsE(c)} · ${vinsE(s)}</b><br>Not in the catalogue — the Add a size card suggests it`)}>+ add</td>`;
      else if (!inCat.has(k)) html += `<td class="vins-hc gap"${vinsTipAttr(`<b>${vinsE(c)} · ${vinsE(s)}</b><br>Not in the catalogue`)}>·</td>`;
      else html += `<td class="vins-hc zero"${vinsTipAttr(`<b>${vinsE(c)} · ${vinsE(s)}</b><br>In the catalogue, no sale in ${vinsE(w.label)}`)}>0</td>`;
    });
    html += '</tr>';
  });
  html += '</tbody></table></div><div class="vins-legend"><span><i class="vins-k-h1"></i>less</span><span><i class="vins-k-h2"></i>more sales</span><span>0 = in the catalogue, no sale</span><span>· = not in the catalogue</span><span>+ add = the Add a size card</span></div>';
  const best = [...cell.entries()].sort((a, b) => b[1] - a[1])[0];
  const take = best ? `In ${vinsE(cat)}, <b>${vinsE(best[0].split('\u0001').join(' · '))}</b> sells most (${vinsMoney(best[1])})${adds.size ? '; ' + adds.size + ' missing size' + (adds.size === 1 ? '' : 's') + ' worth adding are marked' : ''}.` : '';
  return vinsChart('Colour × size · ' + vinsE(cat), html, take, { side });
}
function vinsCatsHtml(D, ctx) {
  const w = ctx.w, rows = vinsRows(D, ctx, it => it.cat, { withStock: true }), subs = vinsRows(D, ctx, it => it.sub, { withStock: true });
  return vinsSplit(vinsChart('Categories by sales', vinsBars(vinsBarRows(rows.filter(r => r.s > 0), w, D, 'cat'), { id: 'cats' }), vinsTake(rows, 'category', w)),
    vinsChart('Sub-categories by sales', vinsBars(vinsBarRows(subs.filter(r => r.s > 0), w, D, ''), { id: 'subs' }), vinsTake(subs, 'sub-category', w)))
    + vinsChart('Every category', vinsTable('cats', VINS_GROUP_COLS('Category'), rows, { f: r => 'cat|' + r.key, on: r => VS.cat === r.key }), '')
    + vinsChart('Every sub-category', vinsTable('subs', VINS_GROUP_COLS('Sub-category'), subs), '');
}
function vinsProductsHtml(D, ctx) {
  const w = ctx.w, rows = vinsRows(D, ctx, it => it.i, { withStock: true });
  const name = i => vinsItemName(D, i);
  const bars = vinsBarRows(rows.filter(r => r.s > 0).slice(0, VINS_TOP), w, D, '', name).map(b => Object.assign(b, { sw: vinsSwatch(D.items[b.key].color) }));
  const cols = [['key', 'Product', 'text', r => name(r.key)], ['asin', 'ASIN', 'text', r => D.items[r.key].asin], ['sku', 'SKU', 'text', r => D.items[r.key].sku || null], ...VINS_GROUP_COLS('').slice(1)];
  const t = rows.find(r => r.s > 0);
  return vinsChart('Top products', vinsBars(bars), t ? `<b>${vinsE(name(t.key))}</b> sells most: ${vinsMoney(t.s)} (${vinsPct(t.share)} of sales in view)${vinsOk(t.ch) ? ', ' + vinsChg(t.ch) + ' ' + vinsE(vinsCmpWord(w)) : ''}.` : '')
    + vinsChart('Every product', vinsTable('products', cols, rows), VS.list ? 'Showing the ' + vinsE(VS.list.label) + ' list only.' : '');
}
function vinsStockHtml(D, ctx) {
  const F = VINS.fresh;
  const freshBtn = `<button type="button" class="sdx-btn" data-vact="fresh"${F && F.busy ? ' disabled' : ''} title="Asks Amazon for the FBA inventory report now (a few minutes); kept only while this page is open">${F && F.busy ? 'Asking Amazon…' : 'Fresh stock from Amazon'}</button>`;
  if (!D.hasStock) return vinsChart('Stock', pkEmpty('No stock figures: this account cannot read the saved stock, or none is saved yet.') + `<p>${freshBtn}</p>`, '');
  const list = [];
  D.stock.forEach((s, i) => { if (ctx.mask[i]) list.push({ i, s, it: D.items[i] }); });
  const low = list.filter(x => x.s.l30 != null && x.s.l30 >= VINS_CFG.restockMinL30 && vinsOk(x.s.cover)).sort((a, b) => a.s.cover - b.s.cover).slice(0, VINS_TOP);
  const bars = low.map(x => ({ key: x.i, label: vinsItemName(D, x.i), val: Math.min(x.s.cover, 120), txt: vinsDaysTxt(x.s.cover), sw: vinsSwatch(x.it.color), f: 'color|' + x.it.color,
    tip: `<b>${vinsE(vinsItemName(D, x.i))}</b><br>${vinsInt(x.s.q)} in stock · ${vinsInt(x.s.l30)} sold in 30 days (${vinsPerDay(x.s.l30)}/day)<br>${vinsDaysTxt(x.s.cover)} of stock · last sale ${vinsE(x.s.last || '—')}` }));
  const atTxt = Object.entries(D.stockAt || {}).map(([b, at]) => VINS_BRAND[b] + ' ' + (pkWhen(at) || 'time unknown')).join(' · ');
  const nLow = list.filter(x => x.s.l30 != null && x.s.l30 >= VINS_CFG.restockMinL30 && x.s.cover < VINS_CFG.restockCoverDays).length;
  const cols = [['key', 'Product', 'text', x => vinsItemName(D, x.i)], ['asin', 'ASIN', 'text', x => x.it.asin], ['q', 'In stock', 'int', x => x.s.q], ['l30', 'Sold in 30 days', 'int', x => x.s.l30],
    ['pd', 'Per day', 'num', x => (x.s.l30 == null ? null : +(x.s.l30 / 30).toFixed(1))], ['cover', 'Days of stock', 'days', x => x.s.cover], ['last', 'Last sale', 'text', x => x.s.last || null]];
  list.sort((a, b) => (vinsOk(a.s.cover) ? a.s.cover : 1e9) - (vinsOk(b.s.cover) ? b.s.cover : 1e9));
  return vinsChart('Fewest days of stock <small>(selling ' + VINS_CFG.restockMinL30 + '+ a month)</small>', low.length ? vinsBars(bars) : pkEmpty('No product selling ' + VINS_CFG.restockMinL30 + '+ a month is low.'),
    `${nLow} product${nLow === 1 ? '' : 's'} under ${VINS_CFG.restockCoverDays} days of stock at the last 30 days' pace. The bar is days of stock (capped at 120).`, { side: freshBtn })
    + vinsChart('Every product with stock', vinsTable('stock', cols, list), 'Stock as of ' + vinsE(atTxt || '—') + (VS.list ? '. Showing the ' + vinsE(VS.list.label) + ' list only.' : '.'));
}
/* The period table: one row per group, one column per period (the window marked), a measure at a time. */
function vinsPeriodHtml(D, ctx) {
  const G = ctx.G, K = ctx.K, w = ctx.w, n = G.keys.length, want = G.gran === 'week' ? 14 : G.gran === 'month' ? 13 : 8;
  const ps = []; for (let p = Math.max(0, n - want); p < n; p++) ps.push(p);
  const m = VINS_MEASURE.find(x => x[0] === VS.met) || VINS_MEASURE[0];
  const by = VS.by === 'item' ? 'item' : VS.by;
  const map = vinsGroup(D, G, ctx.mask, VINS_KEYFN[by] || VINS_KEYFN.color);
  let groups = [...map.values()].sort((a, b) => (b.s[w.last] || 0) - (a.s[w.last] || 0));
  const total = groups.length > 1 ? vinsGroup(D, G, ctx.mask, () => 'Total').get('Total') : null;
  groups = groups.slice(0, 40);
  const nAll = groups.length;
  if (!VS.open['t-period']) groups = groups.slice(0, VINS_TOP);
  const label = g => (by === 'item' ? vinsItemName(D, g.key) : String(g.key));
  const sel = (k, list, cur) => `<select class="vins-pick" data-vsel="${k}" aria-label="${k === 'by' ? 'Rows' : 'Measure'}">${list.map(([v, t]) => `<option value="${v}"${v === cur ? ' selected' : ''}>${t}</option>`).join('')}</select>`;
  const side = `<span class="vins-sel">Rows ${sel('by', VINS_BY, VS.by)} Measure ${sel('met', VINS_MEASURE, VS.met)}</span>`;
  const head = ps.map(p => `<th class="num${p === w.last ? ' win' : p === w.prev ? ' cmp' : ''}">${vinsE(vinsShort(G.gran, G.keys[p]))}${G.thin[p] ? '<br><small>so far</small>' : ''}</th>`).join('');
  const row = (g, cls) => `<tr${cls ? ` class="${cls}"` : ''}><th>${by === 'color' && cls !== 'tot' ? `<i class="vins-sw" style="background:${vinsE(vinsSwatch(g.key))}"></i>` : ''}${vinsE(cls === 'tot' ? 'Total' : label(g))}</th>`
    + ps.map(p => `<td class="num${p === w.last ? ' win' : p === w.prev ? ' cmp' : ''}">${vinsFmt(m[2], vinsVal(g, m[0], p, K))}</td>`).join('') + '</tr>';
  const html = `<div class="vins-tscroll"><table class="sdx-tbl vins-table vins-ptable"><thead><tr><th>${vinsE((VINS_BY.find(x => x[0] === VS.by) || VINS_BY[1])[1])}</th>${head}</tr></thead><tbody>`
    + groups.map(g => row(g)).join('') + (total ? row(total, 'tot') : '') + '</tbody></table></div>' + vinsMoreBtn('t-period', nAll);
  const unk = ['sp', 'as', 'acos', 'tacos'].includes(m[0]) ? ' "—" = no ad figures for that ' + G.gran + ' (Amazon keeps about 95 days).' : ['ss', 'cvr'].includes(m[0]) ? ' "—" = no sessions for that ' + G.gran + '.' : '';
  return vinsChart(m[1] + ' per ' + G.gran, html, `The ${vinsE(w.label)} column is the window${w.prev >= 0 ? ', ' + vinsE(w.prevLabel) + ' what it is compared with' : ''}.${unk}` + (map.size > 40 ? ` The first 40 of ${map.size} rows (Download Excel has them all).` : ''), { side });
}

/* ---------- the data checks: the cross-check with Sales Dashboard, the prototype's checks, the held weeks (always open) ---------- */
function vinsChecksHtml(D, ctx, head) {
  const rows = [];
  if (head.sales != null) rows.push({ ok: head.ok, t: 'Total sales equal Sales Dashboard\'s', d: `Sales Dashboard ${vinsMoney(head.sales)} for ${ctx.w.label} (${vinsBrandWord(VS.brand)}); the products add up to ${vinsMoney(head.split)} — `
    + (head.ok ? 'within 1%.' : `${vinsMoney(Math.abs(head.gap))} (${vinsPct(Math.abs(head.gapPct))}) apart: orders on SKUs the catalogue does not know, a day the nightly run has not caught up on, or Seller Central's own day totals, which Sales Dashboard prefers.`) });
  else rows.push({ ok: false, t: 'Total sales equal Sales Dashboard\'s', d: head.sd ? `Sales Dashboard has ${head.missing} day(s) of ${ctx.w.label} missing, so no total is compared.` : 'Sales Dashboard\'s figures have not loaded yet.' });
  if (head.units != null) rows.push({ ok: Math.abs(head.units - head.splitU) <= Math.max(1, head.units * VINS_CFG.gapOk * 2), t: 'Total units equal Sales Dashboard\'s', d: `Sales Dashboard ${vinsInt(head.units)}; the products ${vinsInt(head.splitU)}.` });
  if (VS.brand === 'ALL' && D.brands.length > 1) {
    const one = b => (vinsRows(D, Object.assign({}, ctx, { mask: vinsMask(D, { brand: b }) }), () => 'x')[0] || { s: 0 }).s;
    const a = one('SP'), b = one('CPC'), t = (vinsRows(D, Object.assign({}, ctx, { mask: vinsMask(D, { brand: 'ALL' }) }), () => 'x')[0] || { s: 0 }).s;
    rows.push({ ok: Math.abs(a + b - t) < 1, t: 'Ridhi + CPC = Both', d: `${vinsMoney(a)} + ${vinsMoney(b)} = ${vinsMoney(t)}.` });
  }
  const held = (VINS.L && VINS.L.held) || [];
  rows.push({ ok: !held.length, t: 'Every week passed the nightly cross-check', d: held.length ? 'Flagged (the weekly cache disagreed with the daily one): ' + held.map(h => vinsLabel('week', h.wk) + ' (' + VINS_BRAND[h.b] + ')').join(', ') + '. Those weeks\' split may be off.' : 'Yes.' });
  vinsChecks(D, ctx).forEach(c => rows.push(c));
  const bad = rows.filter(r => !r.ok).length;
  return `<div class="sdx-card vins-checks"><div class="vins-ch-h"><h3 class="sdx-card-h">Every check</h3><span class="vi-pill ${bad ? 'is-warn' : 'is-up'}">${bad ? bad + ' to look at' : 'all fine'}</span></div><ul>`
    + rows.map(r => `<li><span class="vi-pill ${r.ok ? 'is-up' : 'is-warn'}">${r.ok ? 'OK' : 'Look'}</span> <b>${vinsE(r.t)}</b> <span class="vins-mute">${vinsE(r.d)}</span></li>`).join('') + '</ul>'
    + `<p class="vins-take">${bad ? bad + ' check' + (bad === 1 ? '' : 's') + ' to look at: the figures above may be off where they say so.' : 'Every check passed: the figures above add up.'}</p></div>`;
}

/* ==================================================================================================================
 * EVERY CLICK (one delegated handler on the pane), the hover tips, and redrawing when the width changes a lot
 * ================================================================================================================== */
function vinsSetFilter(f) {
  const [k, a, b] = String(f).split('|');
  if (k === 'cs') { const same = VS.color === a && VS.size === b; VS.color = same ? '' : a; VS.size = same ? '' : b; }
  else if (['color', 'size', 'cat', 'fam'].includes(k)) VS[k] = VS[k] === a ? '' : a;
  VS.card = '';
}
// The sticky bars' bottom edge on screen (the app's top bar and this page's own): what a jump keeps clear of.
function vinsBarBottom() {
  const bar = $('vinsBar');
  if (!bar) return 0;
  const cs = getComputedStyle(bar);
  return cs.position === 'sticky' ? (parseFloat(cs.top) || 0) + bar.offsetHeight : parseFloat(cs.getPropertyValue('--sdx-top')) || 0;   // a phone: the bar scrolls away
}
// A redraw in place: the section being read stays where it was on screen (a filter that adds a row to the bar, a list folding).
function vinsKeep(t, fn) {
  let sec = t && t.closest ? t.closest('.vins-sec') : null;
  if (!sec && typeof document !== 'undefined') { const y = vinsBarBottom() + 2; sec = [...document.querySelectorAll('#vinsPane .vins-sec:not([hidden])')].find(s => { const r = s.getBoundingClientRect(); return r.bottom > y; }) || null; }
  const y0 = sec ? sec.getBoundingClientRect().top : 0;
  fn();
  if (!sec || !sec.isConnected || sec.hidden) return;
  const d = sec.getBoundingClientRect().top - y0;
  if (Math.abs(d) > 1) vinsScrollTo(window.scrollY + d, false);
}
function vinsScrollTo(y, smooth) {
  if (typeof vinsMotionScroll === 'function') return vinsMotionScroll(y, smooth);
  window.scrollTo({ top: Math.max(0, Math.round(y)), behavior: smooth ? 'smooth' : 'auto' });
  return undefined;
}
// Jump to a section: its title just under the sticky bars.
function vinsGo(id) {
  const sec = $('vinsSec-' + id), h = $('vinsH-' + id);
  if (!sec || sec.hidden || !h) return;
  vinsScrollTo(window.scrollY + h.getBoundingClientRect().top - vinsBarBottom() - 24, true);
}
function vinsCtl(t) {
  const el = s => t.closest(s);
  let e;
  if ((e = el('[data-vjump]'))) return vinsGo(e.dataset.vjump);
  if ((e = el('[data-vb]'))) { VS.brand = e.dataset.vb; VS.list = null; VS.card = ''; return vinsKeep(t, vinsDraw); }
  if ((e = el('[data-vg]'))) {
    VS.gran = e.dataset.vg;
    if (VS.gran === 'week' && VS.cmp === 'yoy') VS.cmp = 'prev';
    if (VS.gran !== 'week') vinsLoadMonths();
    return vinsKeep(t, vinsDraw);
  }
  if ((e = el('[data-vc]'))) { if (!e.disabled) VS.cmp = e.dataset.vc; return vinsKeep(t, vinsDraw); }
  if ((e = el('[data-vclear]'))) {
    const k = e.dataset.vclear;
    if (k === 'all') { VS.cat = VS.fam = VS.color = VS.size = ''; VS.list = null; VS.card = ''; }
    else if (k === 'list') { VS.list = null; VS.card = ''; }
    else VS[k] = '';
    return vinsKeep(t, vinsDraw);
  }
  if ((e = el('[data-vcard]'))) return vinsFocus(e.dataset.vcard);
  if ((e = el('[data-vmore]'))) { VS.more = VS.more === e.dataset.vmore ? '' : e.dataset.vmore; return vinsKeep(t, vinsDraw); }
  if ((e = el('[data-vopen]'))) { const k = e.dataset.vopen; VS.open[k] = !VS.open[k]; return vinsKeep(t, vinsDraw); }
  if ((e = el('[data-vsort]'))) {
    const [id, k] = e.dataset.vsort.split('|'), st = VS.sort[id];
    VS.sort[id] = st && st.k === k ? (st.dir < 0 ? { k, dir: 1 } : null) : { k, dir: -1 };
    if (!VS.sort[id]) delete VS.sort[id];
    return vinsKeep(t, vinsDraw);
  }
  if ((e = el('[data-f]'))) { vinsSetFilter(e.dataset.f); return vinsKeep(t, vinsDraw); }
  if ((e = el('[data-vact]'))) {
    const a = e.dataset.vact;
    if (a === 'srcs') { VS.pop = !VS.pop; return vinsDraw(); }
    if (a === 'refresh') {
      vinsLoad(true).then(() => { VS.ver++; if (VS.gran !== 'week') vinsLoadMonths(); vinsDraw(); });
      return vinsDraw();
    }
    if (a === 'ai') return vinsAskAi();
    if (a === 'aiswap') { VS.aiOwn = !VS.aiOwn; return vinsKeep(t, vinsDraw); }
    if (a === 'fresh') { vinsStockFresh(); return vinsDraw(); }
  }
  return undefined;
}
// A card: filtered to it (its colour, size or category, or its list of products), and the section it belongs to in view;
// again: everything back.
function vinsFocus(kind) {
  const c = (VS.cardsNow || []).find(x => x.kind === kind);
  if (!c) return vinsDraw();
  if (VS.card === kind) { VS.card = ''; VS.list = null; VS.cat = VS.fam = VS.color = VS.size = ''; return vinsKeep(null, vinsDraw); }
  VS.card = kind;
  VS.more = '';
  VS.cat = c.focus.cat || ''; VS.fam = ''; VS.color = c.focus.color || ''; VS.size = c.focus.size || '';
  const ids = c.items.map(x => x.i).filter(i => i != null);
  VS.list = c.focus.list && ids.length ? { name: c.focus.list, label: c.label, ids } : null;
  vinsDraw();
  vinsGo(VINS_TAB_SEC[c.focus.tab] || 'over');
  return undefined;
}
// A hover tip beside the pointer, inside the window (Parent Performance's grid uses it too, with its own box)
function vinsTipPut(tip, html, x, y) {
  if (tip._html !== html) { tip.innerHTML = html; tip._html = html; }
  tip.hidden = false;
  const r = tip.getBoundingClientRect(), vw = window.innerWidth, vh = window.innerHeight;
  let lx = x + 14, ly = y + 14;
  if (lx + r.width > vw - 8) lx = Math.max(8, x - r.width - 14);
  if (ly + r.height > vh - 8) ly = Math.max(8, y - r.height - 14);
  tip.style.left = lx + 'px';
  tip.style.top = ly + 'px';
}
function vinsTipShow(t, x, y) {
  const tip = $('vinsTip');
  if (!tip) return;
  vinsTipPut(tip, t.dataset.tip, x, y);
  const svg = t.closest('svg'), xh = svg && svg.querySelector('.vins-xh');
  if (xh && t.dataset.x) { xh.setAttribute('x1', t.dataset.x); xh.setAttribute('x2', t.dataset.x); xh.setAttribute('visibility', 'visible'); }
}
function vinsTipHide() {
  const tip = $('vinsTip');
  if (tip) tip.hidden = true;
  document.querySelectorAll('#vinsPane .vins-xh').forEach(l => l.setAttribute('visibility', 'hidden'));
}
function vinsPopClose() { if (VS.pop) { VS.pop = false; vinsDraw(); } }
function vinsWire(root) {
  root.dataset.wired = '1';
  root.addEventListener('click', ev => {
    vinsTipHide();
    if (VS.pop && !ev.target.closest('#vinsPop, [data-vact="srcs"]')) vinsPopClose();
    vinsCtl(ev.target);
  });
  root.addEventListener('keydown', ev => {
    if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.matches('tr[data-f],td[data-f]')) { ev.preventDefault(); vinsCtl(ev.target); }
  });
  root.addEventListener('change', ev => {
    const s = ev.target.closest('[data-vsel]');
    if (!s) return;
    const k = s.dataset.vsel;
    VS[k] = s.value;
    if (k === 'cat' || k === 'fam') VS.card = '';
    vinsKeep(s, vinsDraw);
  });
  root.addEventListener('mousemove', ev => { const t = ev.target.closest('[data-tip]'); if (t) vinsTipShow(t, ev.clientX, ev.clientY); else vinsTipHide(); });
  root.addEventListener('mouseleave', vinsTipHide);
  root.addEventListener('focusin', ev => { const t = ev.target.closest('[data-tip]'); if (t) { const r = t.getBoundingClientRect(); vinsTipShow(t, r.left + r.width / 2, r.bottom); } });
  root.addEventListener('focusout', vinsTipHide);
  // a click anywhere else on the app closes the list of sources
  // Escape closes the list of sources wherever the focus is, and gives it back to "Last refreshed"
  document.addEventListener('keydown', ev => { if (ev.key === 'Escape' && VS.pop && vinsVisible()) { vinsPopClose(); const b = root.querySelector('#vinsBar .vins-when'); if (b) b.focus(); } });
  // (a click that redrew what it landed on — the bar's own buttons — has a target no longer on the page: not "elsewhere")
  document.addEventListener('click', ev => { if (VS.pop && ev.target.isConnected && !root.contains(ev.target)) vinsPopClose(); });
  let tm = 0;
  window.addEventListener('resize', () => { clearTimeout(tm); tm = setTimeout(() => { if (!vinsVisible()) return; vinsPopPlace(); if (Math.abs(root.clientWidth - VS.w) > 40) vinsDraw(); }, 150); });
  window.addEventListener('scroll', () => { if (VS.pop) vinsPopPlace(); }, { passive: true });
}

/* ---------- Download Excel: what is on screen, every row ---------- */
function vinsExportSpec() {
  const D = VS.D;
  if (!D) return null;
  const ctx = vinsCtx(D, vinsState());
  if (!ctx.G) return null;
  const w = ctx.w, head = vinsHeadline(Object.assign({}, ctx, { mask: vinsMask(D, { brand: VS.brand }) }), vinsSdOf(ctx.brands));
  const pct = v => (vinsOk(v) ? Math.round(v * 10000) / 100 : null), num = v => (vinsOk(v) ? v : null);
  const gcols = first => [[first, 'text', r => String(r.key)], ['Sales', 'money', r => r.s], ['Share %', 'pct', r => pct(r.share)], ['Previous sales', 'money', r => r.sP], ['Change %', 'pct', r => pct(r.ch)],
    ['Units', 'int', r => r.u], ['Ad spend', 'money', r => r.sp], ['Share of ad spend %', 'pct', r => pct(r.spshare)], ['ACoS %', 'pct', r => pct(r.acos)], ['TACOS %', 'pct', r => pct(r.tacos)],
    ['Sessions', 'int', r => r.ss], ['Conversion %', 'pct', r => pct(r.cvr)], ['Stock', 'int', r => r.q], ['Days of stock', 'num', r => (r.cover === Infinity ? null : num(r.cover))]];
  const sheets = [
    pkSheet('Colours', gcols('Colour'), vinsRows(D, ctx, it => it.color, { withStock: true })),
    pkSheet('Sizes', gcols('Size'), vinsRows(D, ctx, it => it.size, { withStock: true })),
    pkSheet('Categories', gcols('Category'), vinsRows(D, ctx, it => it.cat, { withStock: true })),
    pkSheet('Products', [...pkProdCols(r => ({ asin: D.items[r.key].noAsin ? '' : D.items[r.key].asin, sku: D.items[r.key].sku, brand: D.items[r.key].b, title: vinsName(D.items[r.key]) })),
      ['Brand', 'text', r => VINS_BRAND[D.items[r.key].b]], ['Colour', 'text', r => D.items[r.key].color], ['Size', 'text', r => D.items[r.key].size], ['Category', 'text', r => D.items[r.key].cat],
      ...gcols('Product').slice(1)], vinsRows(D, ctx, it => it.i, { withStock: true })),
    pkSheet('Actions', [['Action', 'text', x => x.label], ['Product or colour', 'text', x => x.name], ['Detail', 'text', x => x.text]],
      (VS.cardsNow || []).flatMap(c => c.items.map(x => ({ label: c.label, name: x.name, text: x.text })))),
  ];
  return { page: 'Variation Insights', brand: vinsBrandWord(VS.brand), from: w.days[0], to: w.days[1], winNote: vinsCmpWord(w) + ': ' + (w.prevLabel || '—'),
    sources: VINS_CACHES.map(([n, l]) => [l, (VINS.L.c[n] || {}).at || '']).concat([['Sales Dashboard', typeof SD !== 'undefined' ? SD.at : '']]),
    filters: [['Category', VS.cat], ['Colour family', VS.fam], ['Colour', VS.color], ['Size', VS.size], ['List', VS.list ? VS.list.label : '']],
    totals: [['Sales (Sales Dashboard)', head.sales, 'money'], ['Sales (the products added up)', head.split, 'money'], ['Not split by product', head.gap, 'money']].filter(x => x[1] != null),
    sheets, note: 'Read live from Sellora\'s backend; nothing on this screen is saved.' };
}
