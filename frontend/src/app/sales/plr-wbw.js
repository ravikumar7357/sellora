/* ================= SALES · PARENT LISTING REVIEW — WEEK BY WEEK, THE SUMMARY STRIP, THE WOW TABLE, DEAL BADGES (21 Dec 2026, Vansh) =================
 * The rest of the manager's Google Sheet "Ridhi Dashboard", on the same page and the same figures as the Table view:
 *   WEEK BY WEEK (#plwTable): one row per parent (its sizes under it, "N sizes ▸"), Avg then one column per period, oldest on the left,
 *     newest on the RIGHT (scrolled to on open); 6 / 12 / 24 / 52 periods of Week (Sun–Sat), Month or Quarter; "↳ TACoS" under each
 *     parent; each cell green / red against the period before (or the Compare choice) at ±5 / 10 / 15 / 20 %, costs reversed; a light
 *     band per month in the head; a narrow column after a week holding a sale event (sales/sale-events.js); deal badges from the Deal
 *     Calendar (read only); ● where a change was logged (sales/plr-chlog.js). The metric switch, the periods, the threshold and the
 *     comparison redraw from figures already in memory (wbwCube: built once): no request.
 *   THE SUMMARY STRIP (#plIns, both views): the sheet's "WOW Summary" for the brand choice and the period chosen, each figure against
 *     the comparison; "Show weekly table" opens the WOW table (#plWow: one row per period, an Avg row on top, Growth %), exportable.
 * The view, the metric, the periods and the threshold are in the address (#plaudit?v=wbw&m=sp&n=24&t=15) and kept per person.
 * The maths: sales/plr-wbw-calc.js. The bar, the filters, the product cell: sales/parent-listing-review.js. Tests: tests/plr-wbw-test.js,
 * tests/sellora-plr-chrome-test.js. */

const PLW = { cube: null, cubeV: '', P: null, rows: [], all: [], drawn: 0, gen: 0, io: null, sort: { k: 'avg', dir: -1 }, open: new Set(),
  es: null, esV: '', events: [], wow: false, firstMs: 0, dec: new Map() };
const PLW_PAGE = 25;
const plwOn = () => typeof PLR !== 'undefined' && PLR.view.v === 'wbw';

/* ---------- the cube for a grain and the brand choice (built once per data version) ---------- */
function plwCube(g, brands) {
  const D = plrModelD();
  if (!D || !D.grans[g]) return null;
  const br = brands || plrBrandSel(), pm = plrParentMap();
  const key = PLR.Dv + '#' + g + '#' + br.join(',') + '#' + (H_LOADED ? 'h' : '');
  PLW.cubes = PLW.cubes || new Map();
  if (PLW.cubes.has(key)) return PLW.cubes.get(key);
  if (PLW.cubes.size > 6) PLW.cubes.clear();
  const health = {};
  ['SP', 'CPC'].forEach(b => { health[b] = (HEALTH[b] && HEALTH[b].rows) || []; });
  const c = wbwCube(D, g, br, (b, a) => pm[b + '|' + a] || a, health);
  PLW.cubes.set(key, c);
  return c;
}
// the comparison's pending monthly ad reports (the reason a month's ad figures are "—" for now)
function plwAdWait(b, key) {
  const X = plrExtras(), g = PLR.view.p;
  if (g === 'week') return false;
  const months = g === 'month' ? [key] : [0, 1, 2].map(j => vinsMonthShift(key.slice(0, 4) + '-' + String((+key.slice(6) - 1) * 3 + 1).padStart(2, '0'), j));
  return months.some(m => (X.adWait[b] || {})[m]);
}

/* ---------- a parent's name, photo, category (the Table's decorated row when it has one) ---------- */
function plwDecor(fam, M) {
  const r = M && M.byKey ? M.byKey.get(fam.key) : null;
  const k = PLR.dec + '#' + fam.key;
  if (PLW.dec.has(k)) return PLW.dec.get(k);
  let d;
  if (r) d = { title: r.title, img: r.img, type: r.type, action: r.action, why: r.why };
  else {
    const h = ((HEALTH[fam.brand] && HEALTH[fam.brand].rows) || []).find(x => String(x.parent || x.asin || '').trim().toUpperCase() === fam.parent);
    const L = plLaunchOf(fam.brand, fam.parent, h ? [h] : []);
    const age = L.date ? Math.floor((Date.parse(sdToday() + 'T00:00:00Z') - Date.parse(L.date + 'T00:00:00Z')) / 86400000) : null;
    d = { title: parentName(fam.brand, fam.parent, (h && h.title) || '') || fam.parent, img: D_IMG[fam.parent] || '', type: age == null ? '?' : age < PL_NEW_DAYS ? 'New' : 'Old', action: '', why: '' };
  }
  d.cat = fam.cat;
  PLW.dec.set(k, d);
  return d;
}

/* ---------- the deals of a parent (or one size) touching from..to: badges, and the Table view's icon ---------- */
const plwDealsOk = () => typeof D_PLAN !== 'undefined' && typeof D_HDA !== 'undefined';
function plwDeals(parent, asins, from, to) {
  if (!plwDealsOk()) return [];
  return wbwDealsOf(D_PLAN, D_HDA, parent, asins, from, to);
}
const plwDealTip = list => list.map(x => x.name + (x.v != null ? ' ' + x.v + '%' : '') + ' · ' + x.s + (x.e !== x.s ? ' to ' + x.e : '')).join('\n');
function plwBadges(list) {
  if (!list.length) return '';
  const codes = [...new Set(list.map(x => x.code))];
  return `<span class="plw-deals" title="${plrEsc(plwDealTip(list))}">${codes.map(c => `<span class="plw-deal">${plrEsc(c)}</span>`).join('')}</span>`;
}
/** The Table view's product cell: a deal icon (deals in the period) and the Changes button (parent-listing-review.js plrProductCell). */
function plwProdExtras(r) {
  const M = PLR.M, out = [];
  if (M && M.span && M.span.ok) {
    const list = plwDeals(r.parent, (r.kids || []).map(k => k.asin), M.span.from, M.span.to);
    if (list.length) out.push(`<span class="plw-dealico" role="img" aria-label="Deals in this period" title="${plrEsc('Deals in this period (Deal Calendar):\n' + plwDealTip(list))}">🏷</span>`);
  }
  out.push(plwChangesBtn(r.brand, r.parent, (r.kids || []).map(k => k.asin)));
  return out.join('');
}
function plwChangesBtn(brand, parent, asins) {
  const n = typeof chlCountFor === 'function' ? chlCountFor(brand, parent, asins) : 0;
  return `<button type="button" class="plw-chbtn" data-chl-open="${plrEsc(brand + '|' + parent)}" title="The change log of this parent (A+, title, price…) and what each change did">Changes${n ? ` <b>${n}</b>` : ''}</button>`;
}

/* ==================================================================================================================
 * DRAWING THE GRID
 * ================================================================================================================== */
function plwFmt(k, v) {
  const m = wbwMetric(k);
  if (v == null) return null;
  if (m.f === 'op') return 'Ad ' + Math.round(v * 100) + '% / Org ' + (100 - Math.round(v * 100)) + '%';
  return plrFmt(m.f, v);
}
const plwSpanTxt = (P, j) => P.spans[j][0] + ' to ' + P.spans[j][1];
// the change markers of a row in a period
function plwMarks(fam, asins, from, to) {
  if (typeof chlRowsFor !== 'function') return '';
  const list = chlRowsFor(fam.brand, fam.parent, asins).filter(c => c.change_date >= from && c.change_date <= to);
  if (!list.length) return '';
  const tip = list.map(c => c.change_date + ' · ' + c.change_type + ' · ' + c.status + ': ' + c.what).join('\n');
  return `<button type="button" class="plw-mark" data-chl-open="${plrEsc(fam.brand + '|' + fam.parent)}" title="${plrEsc(tip)}" aria-label="${list.length} change${list.length === 1 ? '' : 's'} logged: open the change log">●</button>`;
}
function plwCell(cell, k, extra, cls) {
  const v = plwFmt(k, cell.v);
  if (v == null) return `<td class="num plw-c${cls ? ' ' + cls : ''}">${plrNa(cell.why)}${extra || ''}</td>`;
  const tip = cell.base != null ? 'Against ' + plwFmt(k, cell.base) + (cell.cls ? '' : ' (inside ±' + PLR.view.t + '%)') : '';
  return `<td class="num plw-c${cell.cls ? ' plw-' + cell.cls : ''}${cls ? ' ' + cls : ''}"${tip ? ` title="${plrEsc(tip)}"` : ''}>${v}${extra || ''}</td>`;
}
// the header: a band per month (week grain) or per year (month and quarter), the period columns, the event columns after their period
function plwHead(P, evs, k) {
  const g = P.g, bandOf = j => (g === 'week' ? P.keys[j].slice(0, 7) : P.keys[j].slice(0, 4));
  const bands = [];
  P.keys.forEach((key, j) => {
    const b = bandOf(j), last = bands[bands.length - 1], n = 1 + evs.filter(e => e.after === j).length;
    if (last && last.b === b) last.n += n; else bands.push({ b, n });
  });
  const bandName = b => (g === 'week' ? VINS_MON[+b.slice(5, 7) - 1] + ' ' + b.slice(0, 4) : b);
  const s = PLW.sort, arrow = key => (s.k === key ? (s.dir > 0 ? '↑' : '↓') : '');
  const sortTh = (key, label, tip, cls) => `<th scope="col" class="num ${cls || ''}" aria-sort="${s.k === key ? (s.dir > 0 ? 'ascending' : 'descending') : 'none'}"><button type="button" class="plr-th" data-plw-sort="${plrEsc(key)}" title="${plrEsc(tip)}">${plrEsc(label)}<span class="plr-arrow" aria-hidden="true">${arrow(key)}</span></button></th>`;
  let cols = '';
  P.keys.forEach((key, j) => {
    cols += sortTh(key, P.labels[j], P.long[j] + ' (' + plwSpanTxt(P, j) + '): sort by it', 'plw-p plw-b' + (bands.findIndex(x => x.b === bandOf(j)) % 2));
    evs.filter(e => e.after === j).forEach(e => { cols += `<th scope="col" class="num plw-ev" title="${plrEsc(e.ev.name + ': ' + e.from + ' to ' + e.to + ' (its own days, from the per-day figures)')}"><span class="plw-evt">${plrEsc(e.label)}</span></th>`; });
  });
  return '<thead>'
    + `<tr class="plr-grp"><th scope="colgroup" class="plr-prod">${plrEsc(wbwMetric(k).t)}</th><th scope="colgroup" class="plw-avgh"></th>`
    + bands.map((b, i) => `<th scope="colgroup" colspan="${b.n}" class="plw-band plw-b${i % 2}">${plrEsc(bandName(b.b))}</th>`).join('') + '</tr>'
    + `<tr class="plr-hd"><th scope="col" class="plr-prod"><span class="plr-th plw-pt">Product</span></th>`
    + sortTh('avg', 'Avg', 'The average of the ' + P.n + ' periods shown (ratios from their sums): sort by it', 'plw-avg') + cols + '</tr></thead>';
}
// one parent: its row, its TACoS line, its sizes when open
function plwFamHtml(x, P, evs, k, M) {
  const fam = x.fam, d = plwDecor(fam, M), both = PLR.view.b === 'ALL' && plrBrands().length > 1, open = PLW.open.has(fam.key);
  const asins = fam.kids.map(c => c.asin);
  const pic = d.img ? `<img class="plr-pic" src="${plrEsc(plThumb(d.img))}" alt="" loading="lazy" decoding="async">` : `<span class="plr-pic plr-nopic" aria-hidden="true">${plrEsc(String(d.title || fam.parent).replace(/^~\s*/, '').charAt(0).toUpperCase())}</span>`;
  const n = fam.kids.length;
  const chip = n > 0 ? `<button type="button" class="plr-chip" data-plw-open="${plrEsc(fam.key)}" aria-expanded="${open}" title="${open ? 'Hide' : 'Show'} its sizes">${n} size${n === 1 ? '' : 's'} <span class="plr-caret" aria-hidden="true">▸</span></button>` : '';
  const asin = /^SKU:/.test(fam.parent) ? `<span class="plr-asin">${plrEsc(fam.parent.slice(4))}</span>` : `<a class="plr-asin" href="https://www.amazon.com/dp/${encodeURIComponent(fam.parent)}" target="_blank" rel="noopener" title="Open on Amazon (new tab)">${plrEsc(fam.parent)}</a>`;
  const prod = `<th scope="row" class="plr-prod">${pic}<span class="plr-pm"><span class="plr-name" title="${plrEsc(d.title)}">${plrEsc(d.title)}</span>`
    + `<span class="plr-ids">${chip}${asin}${both ? `<span class="plr-brand">${plrEsc(BRAND_NAME[fam.brand] || fam.brand)}</span>` : ''}${d.cat ? `<span class="plw-cat">${plrEsc(d.cat)}</span>` : ''}${plwChangesBtn(fam.brand, fam.parent, asins)}</span></span></th>`;
  const cells = x.row.cells.map((c, j) => {
    const [from, to] = P.spans[j];
    const extra = plwBadges(plwDeals(fam.parent, asins, from, to)) + plwMarks(fam, asins, from, to);
    return plwCell(c, k, extra) + evs.filter(e => e.after === j).map(e => plwCell(wbwEventCell(PLW.cube, { fam: fam.j }, k, plwEventSum(e)), k, '', 'plw-ev')).join('');
  }).join('');
  let html = `<tr class="plr-row plw-row${open ? ' is-open' : ''}" data-plw-row="${plrEsc(fam.key)}">${prod}${plwCell(x.row.avg, k, '', 'plw-avg')}${cells}</tr>`;
  // ↳ TACoS: ad spend ÷ total sales, every period (cost: up is red)
  const ta = x.tacos || (x.tacos = wbwRow(PLW.cube, { fam: fam.j }, P, 'tacos', plwOpt()));
  html += `<tr class="plw-tacos" data-plw-of="${plrEsc(fam.key)}"><th scope="row" class="plr-prod"><i>↳ TACoS</i></th>${plwCell(ta.avg, 'tacos', '', 'plw-avg')}`
    + ta.cells.map((c, j) => plwCell(c, 'tacos') + evs.filter(e => e.after === j).map(e => plwCell(wbwEventCell(PLW.cube, { fam: fam.j }, 'tacos', plwEventSum(e)), 'tacos', '', 'plw-ev')).join('')).join('') + '</tr>';
  if (open) html += plwKidsHtml(x, P, evs, k);
  return html;
}
function plwKidsHtml(x, P, evs, k) {
  const fam = x.fam, o = plwOpt();
  const kids = fam.kids.map(c => ({ c, row: wbwRow(PLW.cube, { item: c.item, famJ: fam.j }, P, k, o) }));
  const sv = y => (PLW.sort.k === 'avg' ? y.row.avg.v : (y.row.cells[P.keys.indexOf(PLW.sort.k)] || {}).v);
  kids.sort((a, b) => plwCmp(sv(a), sv(b), PLW.sort.dir));
  return kids.map(y => {
    const c = y.c, what = [c.size && c.size !== 'Unknown' ? c.size : '', c.color && c.color !== 'Unknown' ? c.color : ''].filter(Boolean).join(' · ') || c.sku || c.asin;
    const prod = `<th scope="row" class="plr-prod plr-kidp"><i class="plr-sw" style="background:${plrEsc(vinsSwatch(c.color))}" aria-hidden="true"></i><span class="plr-pm"><span class="plr-name">${plrEsc(what)}</span>`
      + `<span class="plr-ids"><a class="plr-asin" href="https://www.amazon.com/dp/${encodeURIComponent(c.asin)}" target="_blank" rel="noopener" title="Open on Amazon (new tab)">${plrEsc(c.asin)}</a>${c.sku ? `<span class="plr-sku">${plrEsc(c.sku)}</span>` : ''}</span></span></th>`;
    const ref = { item: c.item, famJ: fam.j };
    const cells = y.row.cells.map((cell, j) => {
      const [from, to] = P.spans[j];
      const extra = plwBadges(plwDeals('\u0000', [c.asin], from, to));
      return plwCell(cell, k, extra) + evs.filter(e => e.after === j).map(e => plwCell(c.item < 0 ? { v: null, why: 'No figures for this size.' } : wbwEventCell(PLW.cube, ref, k, plwEventSum(e)), k, '', 'plw-ev')).join('');
    }).join('');
    return `<tr class="plr-kid plw-kid" data-plw-kid="${plrEsc(fam.key)}">${prod}${plwCell(y.row.avg, k, '', 'plw-avg')}${cells}</tr>`;
  }).join('');
}
const plwCmp = (x, y, dir) => { const nx = x == null, ny = y == null; if (nx || ny) return nx && ny ? 0 : nx ? 1 : -1; return (x === y ? 0 : x > y ? 1 : -1) * dir; };
const plwOpt = () => ({ cmp: PLR.view.c, t: PLR.view.t, adWait: plwAdWait });
// an event's figures over its own days (the daily caches), once per data version
function plwEventSum(e) {
  const key = PLR.Dv + '#' + (PLR.adsDay ? PLR.adsDay.at : '') + '#' + PLW.cube.brands.join(',');
  if (PLW.esV !== key) { PLW.es = new Map(); PLW.esV = key; }
  if (!PLW.es.has(e.label)) PLW.es.set(e.label, wbwEventSum(PLW.cube.D, plrExtras(), PLW.cube, e.ev));
  return PLW.es.get(e.label);
}
function plwEmpty(kind, head, text) {
  const t = $('plwTable');
  if (!t) return;
  t.removeAttribute('aria-busy');
  t.innerHTML = `<tbody><tr><td class="plr-state is-${kind}"><b>${plrEsc(head)}</b>${text ? `<span>${plrEsc(text)}</span>` : ''}</td></tr></tbody>`;
}
function plwSkeleton() {
  const t = $('plwTable');
  if (!t) return;
  t.setAttribute('aria-busy', 'true');
  t.innerHTML = `<thead><tr class="plr-hd"><th class="plr-prod">Product</th>${Array.from({ length: 12 }, () => '<th class="num"><span class="pk-skel"></span></th>').join('')}</tr></thead><tbody>`
    + Array.from({ length: 10 }, () => `<tr class="plr-sk"><td class="plr-prod"><span class="pk-skel"></span></td>${Array.from({ length: 12 }, () => '<td><span class="pk-skel"></span></td>').join('')}</tr>`).join('') + '</tbody>';
}

/** Draw the grid from the figures in memory. rows: the parents left after the shared filters (Listings, Category, search). */
function plwRender(M, keepRows) {
  const t = $('plwTable'), v = PLR.view, D = plrModelD();
  if (!t || !D) return;
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  plwBarDraw();
  const P = wbwPeriods(D, v.p, v.k, v.n);
  if (!P.ok) { if (P.loading || (v.p !== 'week' && VINS.mon && !VINS.mon.done && !VINS.mon.err)) plwSkeleton(); else plwEmpty('empty', 'Nothing to show', P.why); PLW.P = null; return; }
  const cube = plwCube(v.p);
  if (!cube) { plwSkeleton(); return; }
  PLW.cube = cube; PLW.P = P;
  const evs = PLW.events = wbwEvents(P);
  const k = v.m, o = plwOpt();
  // the families left after the shared filters
  const typeSel = $('plType').value, cat = $('plCat') ? $('plCat').value : 'ALL', q = $('plFilter').value.trim().toLowerCase();
  let fams = cube.fams;
  if (typeSel !== 'ALL' || q) fams = fams.filter(f => {
    const d = plwDecor(f, M);
    if (typeSel !== 'ALL' && d.type !== typeSel) return false;
    return !q || (f.parent + ' ' + d.title + ' ' + f.kids.map(c => c.asin + ' ' + c.sku).join(' ')).toLowerCase().includes(q);
  });
  if (cat !== 'ALL') fams = fams.filter(f => f.cat === cat);
  // every row's cells for the metric (needed to sort by any column), then the sort
  const rows = keepRows && PLW.rowsV === plwRowsKey(P) ? PLW.all : fams.map(f => ({ fam: f, row: wbwRow(cube, { fam: f.j }, P, k, o) }));
  PLW.all = rows; PLW.rowsV = plwRowsKey(P);
  const s = PLW.sort, j = s.k === 'avg' ? -1 : P.keys.indexOf(s.k);
  if (s.k !== 'avg' && j < 0) PLW.sort = { k: 'avg', dir: -1 };
  const sv = x => (PLW.sort.k === 'avg' ? x.row.avg.v : x.row.cells[j].v);
  const order = rows.slice().sort((a, b) => plwCmp(sv(a), sv(b), PLW.sort.dir) || ((b.row.avg.v || 0) - (a.row.avg.v || 0)));
  PLW.rows = order;
  PLW.gen++;
  const gen = PLW.gen;
  t.removeAttribute('aria-busy');
  PLW.drawn = Math.min(order.length, PLW_PAGE);
  const nCols = 2 + P.n + evs.length;
  t.innerHTML = plwHead(P, evs, k) + '<tbody>'
    + (order.length ? order.slice(0, PLW.drawn).map(x => plwFamHtml(x, P, evs, k, M)).join('') + plwSentinel(nCols)
      : `<tr><td colspan="${nCols}" class="plr-state is-empty"><b>Nothing matches</b><span>${q ? 'No parent, size or SKU contains “' + plrEsc(q) + '”.' : 'No parent is left after the filters.'}</span></td></tr>`)
    + '</tbody>';
  plwPinHead();
  const ms = Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0);
  PLW.lastMs = ms;
  if (!PLW.firstMs) PLW.firstMs = Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - PLR.t0);
  // the newest period is on the right: scroll to it on open (and when the periods change)
  const wrap = $('plwWrap'), at = P.g + P.end + P.n;
  if (wrap && PLW.scrolled !== at) { PLW.scrolled = at; wrap.scrollLeft = wrap.scrollWidth; }
  [1, 2].forEach(n => setTimeout(() => { if (PLW.gen === gen) plwMore(); }, 30 * n));
}
const plwRowsKey = P => [PLR.Mv, PLW.cube && PLW.cube.g, P.end, P.n, PLR.view.m, PLR.view.c, PLR.view.t, $('plType').value, ($('plCat') || {}).value, $('plFilter').value].join('|');
const plwSentinel = n => (PLW.drawn < PLW.rows.length ? `<tr class="plr-more"><td colspan="${n}"><span class="pk-skel"></span> ${(PLW.rows.length - PLW.drawn).toLocaleString('en-US')} more parents…</td></tr>` : '');
function plwMore() {
  const t = $('plwTable'), P = PLW.P;
  if (!t || !P || !t.tBodies[0] || PLW.drawn >= PLW.rows.length) return;
  const tb = t.tBodies[0], from = PLW.drawn, to = Math.min(PLW.rows.length, from + PLW_PAGE);
  const old = tb.querySelector('tr.plr-more');
  if (old) old.remove();
  PLW.drawn = to;
  tb.insertAdjacentHTML('beforeend', PLW.rows.slice(from, to).map(x => plwFamHtml(x, P, PLW.events, PLR.view.m, PLR.M)).join('') + plwSentinel(2 + P.n + PLW.events.length));
  plwWatch();
}
function plwWatch() {
  const row = document.querySelector('#plwTable tr.plr-more');
  if (!row) return;
  if (typeof IntersectionObserver !== 'function') { plwMore(); return; }
  if (!PLW.io) PLW.io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) plwMore(); }, { root: $('plwWrap'), rootMargin: '300px' });
  PLW.io.disconnect();
  PLW.io.observe(row);
}
function plwPinHead() {
  const go = () => {
    const t = $('plwTable');
    if (!t) return;
    const g = t.querySelector('tr.plr-grp'), p = t.querySelector('tr.plr-hd th.plr-prod');
    t.style.setProperty('--plr-h1', (g ? Math.round(g.getBoundingClientRect().height) : 0) + 'px');
    // the Avg column stays pinned next to Product while the weeks scroll (the grid opens scrolled to the newest)
    if (p) t.style.setProperty('--plw-pw', Math.round(p.getBoundingClientRect().width) + 'px');
  };
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(go); else go();
}
function plwToggle(key) {
  const t = $('plwTable'), x = PLW.rows.find(y => y.fam.key === key);
  if (!t || !x || !PLW.P) return;
  const tr = t.querySelector(`tr[data-plw-row="${CSS.escape(key)}"]`), btn = tr && tr.querySelector('[data-plw-open]');
  if (PLW.open.has(key)) {
    PLW.open.delete(key);
    t.querySelectorAll(`tr[data-plw-kid="${CSS.escape(key)}"]`).forEach(r => r.remove());
  } else {
    PLW.open.add(key);
    const ta = t.querySelector(`tr[data-plw-of="${CSS.escape(key)}"]`);
    if (ta) ta.insertAdjacentHTML('afterend', plwKidsHtml(x, PLW.P, PLW.events, PLR.view.m));
  }
  if (tr) tr.classList.toggle('is-open', PLW.open.has(key));
  if (btn) { btn.setAttribute('aria-expanded', String(PLW.open.has(key))); btn.title = (PLW.open.has(key) ? 'Hide' : 'Show') + ' its sizes'; }
}

/* ---------- the bar above the grid: the metric, the periods, the threshold ---------- */
function plwBarDraw() {
  const box = $('plWbwBar');
  if (!box) return;
  const v = PLR.view;
  const pills = `<div class="plr-seg plw-mets" role="radiogroup" aria-label="Metric">` + WBW_METRICS.map(m =>
    `<button type="button" role="radio" class="plr-segb${m.k === v.m ? ' is-on' : ''}" data-plw-m="${m.k}" aria-checked="${m.k === v.m}" tabindex="${m.k === v.m ? 0 : -1}"${m.kidOnly ? ' title="Shown on the size rows (open a parent)"' : ''}>${plrEsc(m.t)}</button>`).join('') + '</div>';
  const word = { week: 'weeks', month: 'months', quarter: 'quarters' }[v.p] || 'periods';
  const cmpTxt = v.c === 'none' ? 'no colours (no comparison chosen)' : 'against ' + ({ prev: 'the period before', yoy: 'the same period last year', avg6: 'the 6 weeks before' }[v.c] || 'the comparison');
  const html = pills + `<span class="plw-opts"><label>Show <select id="plwN" aria-label="Periods shown">${WBW_NS.map(n => `<option value="${n}"${n === v.n ? ' selected' : ''}>${n} ${word}</option>`).join('')}</select></label>`
    + `<label>Colour at <select id="plwT" aria-label="Colour threshold">${WBW_TS.map(n => `<option value="${n}"${n === v.t ? ' selected' : ''}>±${n}%</option>`).join('')}</select></label>`
    + `<span class="plw-legend"><span class="plw-up">up</span> <span class="plw-dn">down</span> ${plrEsc(cmpTxt)}; for Ad spend, ACoS, TACoS and the ads' share, up is red.</span></span>`;
  if (box.dataset.h !== html) { box.innerHTML = html; box.dataset.h = html; }
}

/* ==================================================================================================================
 * THE SUMMARY STRIP (the sheet's "WOW Summary") and the WOW table
 * ================================================================================================================== */
function plwStripFmt(f, v) {
  if (v == null) return null;
  if (f === 'money2') return '$' + v.toFixed(2);
  return plrFmt(f, v);
}
function plrStripDraw(M) {
  const box = $('plIns');
  if (!box) return;
  if (!M || !M.span || !M.span.ok) { box.innerHTML = ''; return; }
  const brands = plrBrandSel(), v = PLR.view, c = M.cmpSpan;
  const sd = typeof vinsSdOf === 'function' ? vinsSdOf(brands) : null;
  const list = wbwStrip(plrModelD(), M.now, c && c.ok ? M.was : null, M.span, c, brands, sd, v.t);
  PLW.strip = list;
  const who = v.b === 'ALL' ? 'Ridhi + CPC' : BRAND_NAME[v.b] || v.b;
  const vs = c.none ? 'no comparison' : c.ok ? 'against ' + c.label : 'no comparison: ' + c.why;
  const tiles = list.map(x => {
    const val = plwStripFmt(x.f, x.v);
    const ch = x.ch == null ? '' : `<small class="plw-sch${x.cls ? ' plw-' + x.cls : ''}">${vinsChg(x.ch)}</small>`;
    const tip = x.v == null ? x.why : x.base != null ? 'Was ' + plwStripFmt(x.f, x.base) : '';
    return `<div class="plw-st"${tip ? ` title="${plrEsc(tip)}"` : ''}><span>${plrEsc(x.t)}</span><b>${val == null ? '<span class="ui-dim">—</span>' : val}</b>${ch}</div>`;
  }).join('');
  box.innerHTML = `<div class="plw-strip card"><div class="plw-sh"><b>${plrEsc(who)} · ${plrEsc(M.span.label)}</b><span class="muted">${plrEsc(vs)}</span>`
    + `<button type="button" class="ghost plw-wowbtn" id="plWowBtn" aria-expanded="${PLW.wow}" aria-controls="plWow">${PLW.wow ? 'Hide weekly table' : 'Show weekly table'}</button></div>`
    + `<div class="plw-tiles">${tiles}</div></div>`;
  if (PLW.wow) plwWowDraw();
}
// The WOW table: the periods of the grid (Week, Month or Quarter; the Table view's Year to date and Custom range use weeks)
function plwWowDraw() {
  const box = $('plWow'), D = plrModelD();
  if (!box || !D) return;
  box.hidden = !PLW.wow;
  if (!PLW.wow) return;
  const v = PLR.view, g = WBW_GRAINS.includes(v.p) ? v.p : 'week';
  const P = wbwPeriods(D, g, g === v.p ? v.k : '', v.n), cube = P.ok ? plwCube(g) : null;
  if (!P.ok || !cube) { box.innerHTML = `<div class="card plw-wow"><p class="muted">${plrEsc(P.why || 'Loading…')}</p></div>`; return; }
  const sd = typeof vinsSdOf === 'function' ? vinsSdOf(cube.brands) : null;
  const W = wbwWowRows(cube, P, sd);
  PLW.wowData = { W, P, g };
  const cols = WBW_STRIP;
  const cell = (f, x, cls) => { const t = plwStripFmt(f, x); return `<td class="num${cls ? ' ' + cls : ''}">${t == null ? '<span class="ui-dim">—</span>' : t}</td>`; };
  const gcell = (x, cost) => (x == null ? '<td class="num"><span class="ui-dim">—</span></td>' : `<td class="num plw-c plw-${wbwColour(1 + x, 1, v.t, cost) || 'flat'}">${vinsChg(x)}</td>`);
  const head = `<tr><th scope="col" class="plr-prod">${g === 'week' ? 'Week' : g === 'month' ? 'Month' : 'Quarter'}</th>${cols.map(c => `<th scope="col" class="num">${plrEsc(c[1])}</th>`).join('')}<th scope="col" class="num">Ad sales growth</th><th scope="col" class="num">Total sales growth</th><th scope="col" class="num">Organic sales growth</th></tr>`;
  const row = (label, r, cls, title) => `<tr class="${cls || ''}"${title ? ` title="${plrEsc(title)}"` : ''}><th scope="row" class="plr-prod">${plrEsc(label)}</th>${cols.map(c => cell(c[2], r.v[c[0]])).join('')}${gcell(r.growth.as)}${gcell(r.growth.s)}${gcell(r.growth.orgSales)}</tr>`;
  box.innerHTML = `<div class="card plw-wow"><div class="plw-sh"><b>Week on week: ${plrEsc(cube.brands.map(b => BRAND_NAME[b] || b).join(' + '))}</b><span class="muted">${P.n} ${g}s, newest at the bottom · orders and AOV from Sales Dashboard's days</span>`
    + '<button type="button" class="ghost" id="plWowXl">Export (Excel)</button></div>'
    + `<div class="plw-wowwrap"><table class="plr-t plw-wowt" aria-label="Week on week table"><thead>${head}</thead><tbody>${row(W.avg.label, W.avg, 'plw-wavg')}`
    + W.rows.map(r => row(r.label, r, r.missing ? 'plw-wmiss' : '', r.missing ? 'No figures for this period (older than the figures Sellora keeps).' : r.sdWhy)).join('') + '</tbody></table></div></div>';
}
function plwWowExport() {
  const x = PLW.wowData;
  if (!x) return null;
  const pct = v => (plrOk(v) ? Math.round(v * 10000) / 100 : null), num = v => (plrOk(v) ? v : null);
  const cols = [['Period', 'text', r => r.label]].concat(WBW_STRIP.map(([k, t, f]) => [t + (f === 'pct' ? ' %' : ''), f === 'pct' ? 'pct' : f === 'money' || f === 'money2' ? 'money' : 'num', r => (f === 'pct' ? pct(r.v[k]) : num(r.v[k]))]),
    [['Ad sales growth %', 'pct', r => pct(r.growth.as)], ['Total sales growth %', 'pct', r => pct(r.growth.s)], ['Organic sales growth %', 'pct', r => pct(r.growth.orgSales)]]);
  return { page: 'Parent Listing Review — week on week', brand: PLR.view.b === 'ALL' ? 'Ridhi + CPC' : BRAND_NAME[PLR.view.b] || PLR.view.b,
    from: x.P.spans[0][0], to: x.P.spans[x.P.n - 1][1], winNote: x.P.n + ' ' + x.g + 's', sheets: [pkSheet('Week on week', cols, [x.W.avg].concat(x.W.rows))],
    note: 'An Avg row first, then one row per period, newest last. "—" on screen is an empty cell here.' };
}
// Export of the grid (the Week by week view's Export button): every parent, its TACoS line and its sizes, the metric chosen
function plwExportSpec() {
  const P = PLW.P, cube = PLW.cube;
  if (!P || !cube) return null;
  const k = PLR.view.m, m = wbwMetric(k), o = plwOpt();
  const val = x => (x == null ? null : m.f === 'pct' || m.f === 'op' ? Math.round(x * 10000) / 100 : x);
  const typ = m.f === 'pct' || m.f === 'op' ? 'pct' : m.f === 'money' ? 'money' : 'num';
  const cols = [['Row', 'text', x => x.lvl], ['Brand', 'text', x => BRAND_NAME[x.b] || x.b], ['Parent ASIN', 'text', x => x.parent], ['ASIN', 'text', x => x.asin || null],
    ['Name', 'text', x => x.name || null], ['Category', 'text', x => x.cat || null], ['Avg', typ, x => val(x.row.avg.v)]]
    .concat(P.keys.map((key, j) => [P.long[j], typ, x => val(x.row.cells[j].v)]));
  const list = [];
  PLW.rows.forEach(x => {
    const d = plwDecor(x.fam, PLR.M);
    list.push({ lvl: 'Parent · ' + m.t, b: x.fam.brand, parent: x.fam.parent, name: d.title, cat: x.fam.cat, row: x.row });
    list.push({ lvl: 'TACoS %', b: x.fam.brand, parent: x.fam.parent, row: wbwRow(cube, { fam: x.fam.j }, P, 'tacos', o), pctRow: 1 });
    x.fam.kids.forEach(c => list.push({ lvl: 'Size · ' + m.t, b: x.fam.brand, parent: x.fam.parent, asin: c.asin, name: [c.size, c.color].filter(z => z && z !== 'Unknown').join(' · '), row: wbwRow(cube, { item: c.item, famJ: x.fam.j }, P, k, o) }));
  });
  // the TACoS lines are percentages whatever the metric
  const sheet = pkSheet('Week by week', cols, list);
  list.forEach((x, i) => { if (x.pctRow) P.keys.forEach((key, j) => { const v = x.row.cells[j].v; sheet.rows[i][7 + j] = v == null ? null : Math.round(v * 10000) / 100; }); if (x.pctRow) sheet.rows[i][6] = x.row.avg.v == null ? null : Math.round(x.row.avg.v * 10000) / 100; });
  return { page: 'Parent Listing Review — week by week', brand: PLR.view.b === 'ALL' ? 'Ridhi + CPC' : BRAND_NAME[PLR.view.b] || PLR.view.b,
    from: P.spans[0][0], to: P.spans[P.n - 1][1], winNote: m.t + ' · ' + P.n + ' ' + P.g + 's', sheets: [sheet],
    note: 'Every parent (its TACoS line under it) and every size; percentages as numbers (12.5 = 12.5%). "—" on screen is an empty cell here.' };
}

/* ---------- the controls (wired once, from plrWire) ---------- */
function plwWire() {
  const bar = $('plWbwBar');
  if (bar) {
    bar.addEventListener('click', e => {
      const b = e.target.closest('[data-plw-m]');
      if (!b) return;
      plrSetView({ m: b.dataset.plwM }, false);
      const again = $('plWbwBar').querySelector(`[data-plw-m="${CSS.escape(b.dataset.plwM)}"]`);
      if (again) again.focus();
    });
    bar.addEventListener('keydown', e => {
      const b = e.target.closest('[data-plw-m]');
      if (!b || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
      const list = [...b.parentNode.querySelectorAll('[data-plw-m]')], i = list.indexOf(b);
      const to = e.key === 'Home' ? 0 : e.key === 'End' ? list.length - 1 : (i + (e.key === 'ArrowRight' ? 1 : -1) + list.length) % list.length;
      e.preventDefault();
      list[to].click();
    });
    bar.addEventListener('change', e => {
      if (e.target.id === 'plwN') plrSetView({ n: +e.target.value }, false);
      if (e.target.id === 'plwT') plrSetView({ t: +e.target.value }, false);
    });
  }
  const t = $('plwTable');
  if (t) t.addEventListener('click', e => {
    const s = e.target.closest('[data-plw-sort]');
    if (s) {
      const k = s.dataset.plwSort;
      PLW.sort = { k, dir: PLW.sort.k === k ? -PLW.sort.dir : -1 };
      plwRender(PLR.M, true);
      const again = $('plwTable').querySelector(`[data-plw-sort="${CSS.escape(k)}"]`);
      if (again) again.focus();
      return;
    }
    const o = e.target.closest('[data-plw-open]');
    if (o) { plwToggle(o.dataset.plwOpen); return; }
    if (e.target.closest('a, button')) return;
    const tr = e.target.closest('tr[data-plw-row]');
    if (tr && typeof plrxPanelOpen === 'function' && PLR.M && PLR.M.byKey && PLR.M.byKey.has(tr.dataset.plwRow)) plrxPanelOpen(tr.dataset.plwRow);
  });
  document.addEventListener('click', e => {
    if (e.target.closest('#plWowBtn')) { PLW.wow = !PLW.wow; plrStripDraw(PLR.M); if (!PLW.wow && $('plWow')) $('plWow').hidden = true; return; }
    if (e.target.closest('#plWowXl')) {
      const spec = plwWowExport();
      if (!spec) return;
      try { const book = pkExport(spec); plMsg('Downloaded ' + book.name + '.'); } catch (err) { plMsg('Could not write the Excel file: ' + ((err && err.message) || err), true); }
    }
  });
}
