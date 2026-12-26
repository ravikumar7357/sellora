/* ================= SALES · PARENT PERFORMANCE — WEEK BY WEEK, THE ACCOUNT SUMMARY, ACCOUNT BY WEEK, DEAL BADGES (21 Dec 2026; the look: 23 Dec 2026, Vansh) =================
 * The rest of the manager's Google Sheet "Ridhi Dashboard", on the same page and the same figures as the Snapshot view:
 *   WEEK BY WEEK (#plwTable): a pinned TOTAL of the parents the filters left (with its own TACoS line), then one row per parent (its sizes
 *     under it, "N sizes ▸"), Avg then one column per period, oldest on the left, newest on the RIGHT (scrolled to on open; the columns are
 *     fitted so that none is cut off beside the Avg: plwFit); 6 / 12 / 24 / 52 periods of Week (Sun–Sat), Month or Quarter; "↳ TACoS" under each
 *     parent; each cell softly tinted green / red against the period before (or the comparison chosen) at ±5 / 10 / 15 / 20 %, a little stronger from
 *     twice that, costs reversed, the change in small letters under the value (not in Compact); the TACoS lines only colour their text; a cell's tip (#plTip, made on hover) says the value, the one before, the change, the deals and the
 *     changes; a sparkline beside the Avg; a very light
 *     band per month in the head; a narrow column after a week holding a sale event (sales/sale-events.js), only a thin marker when no row has a figure for it; deal badges from the Deal
 *     Calendar (read only); ● where a change was logged (sales/plr-chlog.js). The metric list, the periods, the threshold and the
 *     comparison redraw from figures already in memory (wbwCube: built once): no request.
 *   THE ACCOUNT SUMMARY (#plIns, both views): the sheet's "WOW Summary" for the brand choice and the period chosen, each figure against
 *     the comparison: six big ones with their sparkline, the other eleven under "More figures"; "Account by week" opens the WOW table in
 *     a panel on the right (#plWow: one row per period, an Avg row on top, Growth %), exportable.
 * The view, the metric, the periods and the threshold are in the address (#parents?v=wbw&m=sp&n=24&t=15) and kept per person.
 * The maths: sales/plr-wbw-calc.js. The bar, the filters, the product cell: sales/parent-listing-review.js. Tests: tests/plr-wbw-test.js,
 * tests/sellora-plr-chrome-test.js. */

const PLW = { cube: null, cubeV: '', P: null, rows: [], all: [], drawn: 0, gen: 0, io: null, sort: { k: 'avg', dir: -1 }, open: new Set(),
  es: null, esV: '', events: [], wow: false, more: false, shown: {}, spk: { key: '', by: null }, tipTd: null, firstMs: 0, dec: new Map(),
  tot: null, thin: new Set(), fitW: 0 };       // the TOTAL's rows · the sale events shown as a thin marker · the width the columns were fitted to
const PLW_PAGE = 25;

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

/* ---------- a parent's name, photo, category (Snapshot's decorated row when it has one) ---------- */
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

/* ---------- the deals of a parent (or one size) touching from..to: badges, and Snapshot's icon ---------- */
const plwDealsOk = () => typeof D_PLAN !== 'undefined' && typeof D_HDA !== 'undefined';
function plwDeals(parent, asins, from, to) {
  if (!plwDealsOk()) return [];
  return wbwDealsOf(D_PLAN, D_HDA, parent, asins, from, to);
}
const plwDealTip = list => list.map(x => x.name + (x.v != null ? ' ' + x.v + '%' : '') + ' · ' + x.s + (x.e !== x.s ? ' to ' + x.e : '')).join('\n');
function plwBadges(list) {
  if (!list.length) return '';
  const codes = [...new Set(list.map(x => x.code))];
  return `<span class="plw-deals" role="img" aria-label="${plrEsc(plwDealTip(list))}">${codes.map(c => `<span class="plw-deal">${plrEsc(c)}</span>`).join('')}</span>`;
}
/** Snapshot's product cell: a deal icon (deals in the period) and the clock button (parent-listing-review.js plrProductCell). */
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
  return `<button type="button" class="plw-chbtn" data-chl-open="${plrEsc(brand + '|' + parent)}" title="Changes to this listing" aria-label="Changes to this listing${n ? ' (' + n + ')' : ''}">${plrIco(PLR_CLOCK)}${n ? `<b>${n}</b>` : ''}</button>`;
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
// the changes logged on a row in a period, and their marker
function plwChanges(brand, parent, asins, from, to) {
  return typeof chlRowsFor !== 'function' ? [] : chlRowsFor(brand, parent, asins).filter(c => c.change_date >= from && c.change_date <= to);
}
const plwChangeTxt = c => c.change_date + ' · ' + c.change_type + ' · ' + c.status + ': ' + c.what;
function plwMarks(fam, asins, from, to) {
  const list = plwChanges(fam.brand, fam.parent, asins, from, to);
  if (!list.length) return '';
  return `<button type="button" class="plw-mark" data-chl-open="${plrEsc(fam.brand + '|' + fam.parent)}" aria-label="${plrEsc(list.map(plwChangeTxt).join('; '))}: open the change log">●</button>`;
}
// One cell. at: its place for the tip ('a' = Avg, '3' = the 4th period, 'e0' = the first sale event). The tint is wbwRow's own colour; plw-x2 =
// at least twice the threshold.
const plwChTxt = ch => { const n = Math.round(Math.abs(ch) * 100); return (n ? (ch > 0 ? '+' : '−') : '') + n.toLocaleString('en-US') + '%'; };
function plwCell(cell, k, extra, cls, at, noCh) {
  const ch = !noCh && cell.v != null && plrOk(cell.base) && cell.base !== 0 ? `<small class="plw-ch">${plwChTxt((cell.v - cell.base) / Math.abs(cell.base))}</small>` : '';
  const v = plwFmt(k, cell.v), x2 = cell.cls && Math.abs(cell.v - cell.base) / Math.abs(cell.base) >= 2 * PLR.view.t / 100 - 1e-12;
  return `<td class="num plw-c${cell.cls ? ' plw-' + cell.cls : ''}${x2 ? ' plw-x2' : ''}${cls ? ' ' + cls : ''}" data-at="${at}">`
    + (v == null ? `<span class="ui-dim plr-na" aria-label="${plrEsc('No figure: ' + (cell.why || ''))}">—</span>` : v) + (extra || '') + ch + '</td>';
}
/** A row's cells: its periods, each sale event after its own. ref: wbwRow's; badges(j): what stands beside a period's value; noCh: no change line. */
function plwCells(row, ref, k, badges, noCh) {
  const none = ref.item != null && ref.item < 0;
  return row.cells.map((c, j) => plwCell(c, k, badges ? badges(j) : '', '', j, noCh) + PLW.events.map((e, n) => {
    if (e.after !== j) return '';
    const x = none ? { v: null, why: 'No figures for this size.' } : wbwEventCell(PLW.cube, ref, k, plwEventSum(e));
    return PLW.thin.has(e.label) ? `<td class="plw-c plw-ev plw-evthin" data-at="e${n}" aria-label="${plrEsc(e.label + ': no figure. ' + (x.why || ''))}"></td>` : plwCell(x, k, '', 'plw-ev', 'e' + n, true);
  }).join('')).join('');
}
// The sale events no row has a figure for (too old for the per-day figures, or a metric that has none per day): a thin marker, not a column of "—"
function plwThin(fams, k) {
  const m = wbwMetric(k).kidOnly ? 'sp' : k;       // the share of a parent's spend is on the size rows: known when the spend is
  return new Set(PLW.events.filter(e => { const es = plwEventSum(e); return !es.ok || !fams.some(f => wbwEventCell(PLW.cube, { fam: f.j }, m, es).v != null); }).map(e => e.label));
}
/* ---------- a cell's tip, made only when the pointer is on it ---------- */
const PLW_BASE = { prev: { week: 'Week before', month: 'Month before', quarter: 'Quarter before' }, yoy: { month: 'Same month last year', quarter: 'Same quarter last year' }, avg6: { week: 'Average of the 6 weeks before' } };
function plwTipHtml(td) {
  const tr = td.parentNode, d = tr.dataset, key = d.plwRow || d.plwOf || d.plwKid, tot = d.plwTot ? PLW.tot : null, x = tot || PLW.rows.find(y => y.fam.key === key), P = PLW.P, at = td.dataset.at;
  if (!x || !P || !at) return '';
  const kid = d.plwKid ? x.fam.kids.find(c => c.asin === d.asin) : null, ta = d.plwOf || d.plwTot === 'tacos', k = ta ? 'tacos' : PLR.view.m;
  const ref = tot ? tot.ref : kid ? { item: kid.item, famJ: x.fam.j } : { fam: x.fam.j };
  const row = kid ? wbwRow(PLW.cube, ref, P, k, plwOpt()) : ta ? x.tacos : x.row;
  const ev = at[0] === 'e' ? PLW.events[+at.slice(1)] : null, j = at === 'a' || ev ? -1 : +at;
  const cell = ev ? (kid && kid.item < 0 ? { v: null, why: 'No figures for this size.' } : wbwEventCell(PLW.cube, ref, k, plwEventSum(ev))) : j < 0 ? row.avg : row.cells[j];
  const head = ev ? ev.ev.name + ' · ' + ev.from + ' to ' + ev.to : j < 0 ? 'Average of the ' + P.n + ' ' + P.g + 's shown' : P.long[j];
  const out = [`<b>${plrEsc(head)}</b>`, plrEsc(wbwMetric(k).t) + ': <b>' + (cell.v == null ? '—' : plwFmt(k, cell.v)) + '</b>'];
  if (cell.v == null) out.push(plrEsc(cell.why || 'No figure.'));
  if (cell.v != null && cell.base != null) {
    out.push(plrEsc((PLW_BASE[PLR.view.c] || {})[P.g] || 'Comparison') + ': ' + plwFmt(k, cell.base));
    if (cell.base !== 0) out.push('Change: <b class="' + cell.cls + '">' + vinsChg((cell.v - cell.base) / Math.abs(cell.base)) + '</b>' + (cell.cls ? '' : ' (inside ±' + PLR.view.t + '%)'));
  }
  let html = '<div class="plw-tipb">' + out.join('<br>');
  if (j >= 0 && !ta && !tot) {
    const [from, to] = P.spans[j], asins = kid ? [kid.asin] : x.fam.kids.map(c => c.asin);
    const deals = plwDeals(kid ? '\u0000' : x.fam.parent, asins, from, to), chs = plwChanges(x.fam.brand, kid ? kid.asin : x.fam.parent, asins, from, to);
    if (deals.length) html += '<p>Deals: ' + plrEsc(plwDealTip(deals)).replace(/\n/g, '<br>') + '</p>';
    if (chs.length) html += '<p>Changes: ' + chs.map(c => plrEsc(plwChangeTxt(c))).join('<br>') + '</p>';
  }
  return html + '</div>';
}
function plwTipAt(td, x, y) {
  const tip = $('plTip');
  if (!tip) return;
  if (PLW.tipTd !== td) { PLW.tipTd = td; PLW.tipHtml = plwTipHtml(td); }
  if (PLW.tipHtml) vinsTipPut(tip, PLW.tipHtml, x, y); else tip.hidden = true;
}
function plwTipHide() { PLW.tipTd = null; const tip = $('plTip'); if (tip) tip.hidden = true; }
/** A sparkline (Variation Insights' vinsSpark), scaled to its own highest value: a share like 0.12 reads as well as $12,000. */
function plwSpark(vals, label) {
  const max = Math.max(0, ...vals.filter(plrOk));
  return max > 0 ? vinsSpark(vals.map(v => (plrOk(v) ? v / max : null)), label || '') : '';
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
    evs.filter(e => e.after === j).forEach(e => {
      const thin = PLW.thin.has(e.label), es = thin ? plwEventSum(e) : null, why = !thin ? 'its own days, from the per-day figures' : !es.ok ? es.why : wbwMetric(k).fam === 'sess' ? es.sessWhy : es.adWhy || 'no figure for its days';
      cols += `<th scope="col" class="num plw-ev${thin ? ' plw-evthin' : ''}" title="${plrEsc((thin ? e.label + '\n' : '') + e.ev.name + ': ' + e.from + ' to ' + e.to + ' (' + why + ')')}">`
        + (thin ? `<span class="plw-evm" role="img" aria-label="${plrEsc(e.label + ': no figures')}"></span>` : `<span class="plw-evt">${plrEsc(e.label)}</span>`) + '</th>';
    });
  });
  return '<thead>'
    + `<tr class="plr-grp"><th scope="colgroup" class="plr-prod">${plrEsc(wbwMetric(k).t)}</th><th scope="colgroup" class="plw-avgh"></th>`
    + bands.map((b, i) => `<th scope="colgroup" colspan="${b.n}" class="plw-band plw-b${i % 2}">${plrEsc(bandName(b.b))}</th>`).join('') + '</tr>'
    + `<tr class="plr-hd"><th scope="col" class="plr-prod"><span class="plr-th plw-pt">Product</span></th>`
    + sortTh('avg', 'Avg', 'The average of the ' + P.n + ' periods shown (ratios from their sums): sort by it', 'plw-avg') + cols + '</tr>' + plwTotHtml(k) + '</thead>';
}
/** The TOTAL of the parents the filters left, pinned under the heads, and its own TACoS line. */
function plwTotHtml(k) {
  const x = PLW.tot;
  if (!x) return '';
  return `<tr class="plr-tot plw-tot" data-plw-tot="1"><th scope="row" class="plr-prod plr-totl">TOTAL <small>${x.n.toLocaleString('en-US')} parent${x.n === 1 ? '' : 's'}</small></th>${plwAvgCell(x.row, k)}${plwCells(x.row, x.ref, k)}</tr>`
    + `<tr class="plw-tacos plw-tott" data-plw-tot="tacos"><th scope="row" class="plr-prod"><i>↳ TACoS</i></th>${plwCell(x.tacos.avg, 'tacos', '', 'plw-avg', 'a', true)}${plwCells(x.tacos, x.ref, 'tacos', null, true)}</tr>`;
}
// one parent: its row, its TACoS line, its sizes when open
function plwFamHtml(x, P, k, M) {
  const fam = x.fam, d = plwDecor(fam, M), open = PLW.open.has(fam.key), asins = fam.kids.map(c => c.asin);
  const prod = plrProdHtml({ key: fam.key, brand: fam.brand, parent: fam.parent, title: d.title, img: d.img, n: fam.kids.length, cat: d.cat, action: d.action, why: d.why,
    extras: plwChangesBtn(fam.brand, fam.parent, asins) }, 'data-plw-open', open);
  const cells = plwCells(x.row, { fam: fam.j }, k, j => plwBadges(plwDeals(fam.parent, asins, P.spans[j][0], P.spans[j][1])) + plwMarks(fam, asins, P.spans[j][0], P.spans[j][1]));
  let html = `<tr class="plr-row plw-row${open ? ' is-open' : ''}" data-plw-row="${plrEsc(fam.key)}">${prod}${plwAvgCell(x.row, k)}${cells}</tr>`;
  // ↳ TACoS: ad spend ÷ total sales, every period (cost: up is red)
  const ta = x.tacos || (x.tacos = wbwRow(PLW.cube, { fam: fam.j }, P, 'tacos', plwOpt()));
  html += `<tr class="plw-tacos" data-plw-of="${plrEsc(fam.key)}"><th scope="row" class="plr-prod"><i>↳ TACoS</i></th>${plwCell(ta.avg, 'tacos', '', 'plw-avg', 'a', true)}${plwCells(ta, { fam: fam.j }, 'tacos', null, true)}</tr>`;
  if (open) html += plwKidsHtml(x, P, k);
  return html;
}
// Avg, with the row's own little line beside it
function plwAvgCell(row, k) {
  const v = plwFmt(k, row.avg.v);
  if (v == null) return plwCell(row.avg, k, '', 'plw-avg', 'a');
  return `<td class="num plw-c plw-avg" data-at="a"><span class="plw-avb">${plwSpark(row.cells.map(c => c.v))}<span>${v}</span></span></td>`;
}
function plwKidsHtml(x, P, k) {
  const fam = x.fam, o = plwOpt();
  const kids = fam.kids.map(c => ({ c, row: wbwRow(PLW.cube, { item: c.item, famJ: fam.j }, P, k, o) }));
  const sv = y => (PLW.sort.k === 'avg' ? y.row.avg.v : (y.row.cells[P.keys.indexOf(PLW.sort.k)] || {}).v);
  kids.sort((a, b) => plwCmp(sv(a), sv(b), PLW.sort.dir));
  return kids.map(y => {
    const c = y.c, prod = plrKidCell(c);
    const cells = plwCells(y.row, { item: c.item, famJ: fam.j }, k, j => plwBadges(plwDeals('\u0000', [c.asin], P.spans[j][0], P.spans[j][1])));
    return `<tr class="plr-kid plw-kid" data-plw-kid="${plrEsc(fam.key)}" data-asin="${plrEsc(c.asin)}">${prod}${plwCell(y.row.avg, k, '', 'plw-avg', 'a')}${cells}</tr>`;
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
  plwTipHide();
  const P = wbwPeriods(D, v.p, v.k, v.n);
  if (!P.ok) { if (P.loading || (v.p !== 'week' && VINS.mon && !VINS.mon.done && !VINS.mon.err)) plwSkeleton(); else plwEmpty('empty', 'Nothing to show', P.why); PLW.P = null; return; }
  const cube = plwCube(v.p);
  if (!cube) { plwSkeleton(); return; }
  PLW.cube = cube; PLW.P = P;
  const evs = PLW.events = wbwEvents(P);
  const k = v.m, o = plwOpt();
  // the families left after the shared filters
  const typeSel = $('plType').value, cat = $('plCat') ? $('plCat').value : 'ALL', q = plrSearch(), act = q ? '' : PLR.act;
  let fams = cube.fams;
  if (typeSel !== 'ALL' || q || act) fams = fams.filter(f => {
    const d = plwDecor(f, M);
    if (typeSel !== 'ALL' && d.type !== typeSel) return false;
    if (act && !plrActOk(d.action)) return false;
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
  // the TOTAL of these parents, and the sale events that are only a marker
  const tref = fams.length ? wbwTotalRef(cube, fams) : null;
  PLW.tot = tref && { ref: tref, n: fams.length, row: wbwRow(cube, tref, P, k, o), tacos: wbwRow(cube, tref, P, 'tacos', o) };
  PLW.thin = plwThin(fams, k);
  PLW.gen++;
  const gen = PLW.gen;
  t.removeAttribute('aria-busy');
  PLW.drawn = Math.min(order.length, PLW_PAGE);
  const nCols = 2 + P.n + evs.length;
  t.innerHTML = plwHead(P, evs, k) + '<tbody>'
    + (order.length ? order.slice(0, PLW.drawn).map(x => plwFamHtml(x, P, k, M)).join('') + plwSentinel(nCols)
      : `<tr><td colspan="${nCols}" class="plr-state is-empty"><b>Nothing matches</b><span>${q ? 'No parent, size or SKU contains “' + plrEsc(q) + '”.' : 'No parent is left after the filters: press the Jump to button again to see all, or pick another category.'}</span></td></tr>`)
    + '</tbody>';
  plwPinHead();
  const ms = Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0);
  PLW.lastMs = ms;
  if (!PLW.firstMs) PLW.firstMs = Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - PLR.t0);
  // the newest period is on the right: scroll to it on open (and when the periods change)
  const wrap = $('plwWrap'), at = P.g + P.end + P.n;
  if (wrap && PLW.scrolled !== at) { PLW.scrolled = at; PLW.toEnd = true; wrap.scrollLeft = wrap.scrollWidth; }
  [1, 2].forEach(n => setTimeout(() => { if (PLW.gen === gen) plwMore(); }, 30 * n));
}
const plwRowsKey = P => [PLR.Mv, PLW.cube && PLW.cube.g, P.end, P.n, PLR.view.m, PLR.view.c, PLR.view.t, PLR.act, $('plType').value, ($('plCat') || {}).value, $('plFilter').value].join('|');
const plwSentinel = n => (PLW.drawn < PLW.rows.length ? `<tr class="plr-more"><td colspan="${n}"><span class="pk-skel"></span> ${(PLW.rows.length - PLW.drawn).toLocaleString('en-US')} more parents…</td></tr>` : '');
function plwMore() {
  const t = $('plwTable'), P = PLW.P;
  if (!t || !P || !t.tBodies[0] || PLW.drawn >= PLW.rows.length) return;
  const tb = t.tBodies[0], from = PLW.drawn, to = Math.min(PLW.rows.length, from + PLW_PAGE);
  const old = tb.querySelector('tr.plr-more');
  if (old) old.remove();
  PLW.drawn = to;
  tb.insertAdjacentHTML('beforeend', PLW.rows.slice(from, to).map(x => plwFamHtml(x, P, PLR.view.m, PLR.M)).join('') + plwSentinel(2 + P.n + PLW.events.length));
  plwPinHead(true);                                   // a wider figure further down can widen a column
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
/** Where the pinned parts stand (the heads, the TOTAL and its TACoS line, the Avg beside Product), then the columns' width (plwFit).
 *  more: rows were added under the same heads: only fit again if a column got wider. */
function plwPinHead(more) {
  const go = () => {
    const t = $('plwTable'), hd = t && t.querySelector('tr.plr-hd');
    if (!hd) return;
    if (!more) {
      const h = sel => { const r = t.querySelector('thead ' + sel); return r ? r.getBoundingClientRect().height : 0; };
      const g = h('tr.plr-grp'), d = h('tr.plr-hd'), tot = h('tr.plw-tot');
      const p = hd.querySelector('th.plr-prod').getBoundingClientRect().width;
      const set = (k, v) => t.style.setProperty(k, v + 'px');
      set('--plr-h1', g); set('--plr-h2', g + d); set('--plr-h3', g + d + tot);
      // the Avg column stays pinned next to Product while the weeks scroll: at Product's exact width (rounded, a line of the week behind showed)
      set('--plw-pw', p);
    }
    plwFit(more);
  };
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(go); else go();
}
/** No column cut off beside the pinned Avg: the periods get one width, so that a whole number of columns fills the room between the Avg and
 *  the right edge. Scrolling sideways then stops on a column's edge (scroll-snap in styles.css). All of them fit: nothing to do. */
function plwFit(more) {
  const t = $('plwTable'), wrap = $('plwWrap'), hd = t && t.querySelector('tr.plr-hd');
  if (!hd || !wrap || !wrap.clientWidth) return;
  const w = el => el.getBoundingClientRect().width, cols = [...hd.children].slice(2), per = cols.filter(c => c.classList.contains('plw-p'));
  if (!per.length) return;
  if (more && !per.some(c => w(c) > PLW.fitW + 0.5)) return;
  const end = PLW.toEnd || wrap.scrollLeft >= wrap.scrollWidth - wrap.clientWidth - 2;
  t.style.setProperty('--plw-cw', '0px');
  const avg = hd.querySelector('th.plw-avg'), pinned = w(hd.children[0]) + (getComputedStyle(t.querySelector('td.plw-avg') || avg).position === 'sticky' ? w(avg) : 0);
  wrap.style.setProperty('--plw-pin', pinned + 'px');
  const room = wrap.clientWidth - pinned, need = Math.max(...per.map(w));
  let n = 0, other = 0;                                // from the newest back: how many periods fit whole, and the events among them
  for (let j = cols.length - 1; j >= 0; j--) {
    const c = cols[j], isP = c.classList.contains('plw-p');
    if ((isP ? (n + 1) : n) * need + other + (isP ? 0 : w(c)) > room + 0.01) break;
    if (isP) n++; else other += w(c);
  }
  PLW.fitW = n && n < per.length ? (room - other) / n : need;
  t.style.setProperty('--plw-cw', PLW.fitW + 'px');
  if (end) wrap.scrollLeft = wrap.scrollWidth;
  PLW.toEnd = false;
}
function plwToggle(key) {
  const t = $('plwTable'), x = PLW.rows.find(y => y.fam.key === key);
  if (!t || !x || !PLW.P) return;
  const tr = t.querySelector(`tr[data-plw-row="${CSS.escape(key)}"]`), btn = tr && tr.querySelector('[data-plw-open]');
  const kids = () => [...t.querySelectorAll(`tr[data-plw-kid="${CSS.escape(key)}"]:not(.is-leaving)`)];
  if (PLW.open.has(key)) {
    PLW.open.delete(key);
    plrKidsOut(kids());
  } else {
    PLW.open.add(key);
    const ta = t.querySelector(`tr[data-plw-of="${CSS.escape(key)}"]`);
    if (ta) ta.insertAdjacentHTML('afterend', plwKidsHtml(x, PLW.P, PLR.view.m));
    plrKidsIn(kids());
  }
  if (tr) tr.classList.toggle('is-open', PLW.open.has(key));
  if (btn) { btn.setAttribute('aria-expanded', String(PLW.open.has(key))); btn.title = (PLW.open.has(key) ? 'Hide' : 'Show') + ' its sizes'; }
}

/* ---------- the grid's own choices, in the bar (Week by week only): the metric, the periods, the threshold; and the legend over the grid ---------- */
const PLW_MGROUPS = [['Sales', ['s', 'u', 'ss', 'cvr', 'os']], ['Advertising', ['sp', 'as', 'acos', 'tacos', 'op', 'spShare', 'spPar']]];
function plwBarDraw() {
  const v = PLR.view, word = { week: 'weeks', month: 'months', quarter: 'quarters' }[v.p] || 'periods';
  const opt = (val, t, cur) => `<option value="${val}"${val === cur ? ' selected' : ''}>${plrEsc(t)}</option>`;
  plrPut('plWbwBar', '<select id="plwM" class="vins-pick" aria-label="Metric">' + PLW_MGROUPS.map(([g, ks]) => `<optgroup label="${g}">` + ks.map(k => opt(k, wbwMetric(k).t + (wbwMetric(k).kidOnly ? ' (sizes)' : ''), v.m)).join('') + '</optgroup>').join('') + '</select>'
    + `<select id="plwN" class="vins-pick" aria-label="Periods shown">${WBW_NS.map(n => opt(n, 'Show ' + n + ' ' + word, v.n)).join('')}</select>`
    + `<select id="plwT" class="vins-pick" aria-label="Colour threshold">${WBW_TS.map(n => opt(n, 'Colour at ±' + n + '%', v.t)).join('')}</select>`);
  const cmpTxt = { prev: 'previous ' + v.p, yoy: 'the same ' + v.p + ' last year', avg6: 'the average of the 6 weeks before' }[v.c];
  const noDeals = PLR.dealsRead && plwDealsOk() && !Object.keys(D_PLAN).length && !D_HDA.length ? ' <span class="plw-nodeal">No deals came from the Deal Calendar, so no deal badges.</span>' : '';
  plrPut('plwLegend', (cmpTxt ? `<span title="A stronger tint from ${2 * v.t}%. The ads' share (Organic vs Paid) is reversed too."><b class="plw-kup">▲ green</b> / <b class="plw-kdn">▼ red</b> = up/down ≥${v.t}% vs ${cmpTxt} (Ad spend, ACoS, TACoS reversed)</span>` : 'No comparison chosen, so no colours.') + noDeals);
}

/* ==================================================================================================================
 * THE ACCOUNT SUMMARY (the sheet's "WOW Summary") and Account by week (the WOW table)
 * ================================================================================================================== */
const PLW_BIG = ['s', 'sp', 'tacos', 'acos', 'ss', 'cvr'];
function plwStripFmt(f, v) {
  if (v == null) return null;
  if (f === 'money2') return '$' + v.toFixed(2);
  return plrFmt(f, v);
}
// The change chip: Sales Dashboard's (green good, red bad, grey no change); for a cost, up is red
function plwChip(x) {
  if (x.ch == null) return '';
  const flat = Math.abs(x.ch) < 0.0005;
  return `<span class="sdx-delta ${flat ? 'flat' : x.ch > 0 === !x.cost ? 'up' : 'down'}">${flat ? '0.0%' : vinsChg(x.ch)}</span>`;
}
// Are the period's ad figures on their way (Amazon building the monthly reports), not simply missing?
function plwAdsComing(M) {
  const A = typeof VINS !== 'undefined' && VINS.mon && VINS.mon.ad;
  return !!M && /still building/.test(M.adWhy || '') || !!(M && M.adWhy && M.span.src === 'month' && A && (A.state === 'asking' || A.state === 'waiting'));
}
/** M: the model (null: none yet). wait: true while it is being read (skeletons). */
function plrStripDraw(M, wait) {
  const box = $('plIns');
  if (!box) return;
  const ok = !!(M && M.span && M.span.ok);
  if (!ok && !wait) { box.innerHTML = ''; return; }
  const v = PLR.view, c = ok ? M.cmpSpan : null, brands = plrBrandSel();
  const sd = typeof vinsSdOf === 'function' ? vinsSdOf(brands) : null;
  const list = ok ? wbwStrip(plrModelD(), M.now, c && c.ok ? M.was : null, M.span, c, brands, sd, v.t) : WBW_STRIP.map(([k, t, f]) => ({ k, t, f, v: null }));
  PLW.strip = list;
  const coming = ok && plwAdsComing(M), adKeys = ['c', 'sp', 'ao', 'as', 'cpc', 'acos', 'roas', 'cpo', 'aovAds', 'tacos', 'orgOrders', 'orgSales'];
  const sk = x => !ok || (coming && x.v == null && adKeys.includes(x.k));
  const by = plwSparks(), tip = x => plrEsc(sk(x) ? '' : x.v == null ? x.why : x.base != null ? 'Was ' + plwStripFmt(x.f, x.base) : '');
  const big = PLW_BIG.map(k => list.find(x => x.k === k)).map(x => `<div class="sdx-kpi" data-k="${x.k}" title="${tip(x)}"><div class="sdx-kpi-l">${plrEsc(x.t)}</div>`
    + (sk(x) ? '<div class="vins-skel"><i></i></div>' : `<div class="sdx-kpi-v"${x.v == null ? '>—' : ` data-cu="${x.v}" data-f="${x.f}">${plwStripFmt(x.f, x.v)}`}</div><div class="sdx-kpi-s">${plwChip(x)}${x.v != null && x.base != null ? `<span class="muted">was ${plwStripFmt(x.f, x.base)}</span>` : ''}</div>`
      + (by && by[x.k] || '<div class="sdx-spark"><svg viewBox="0 0 200 34" aria-hidden="true"></svg></div>')) + '</div>').join('');
  const figs = list.filter(x => !PLW_BIG.includes(x.k)).map(x => `<div class="plw-st" title="${tip(x)}"><span>${plrEsc(x.t)}</span>` + (sk(x) ? '<em class="pk-skel"></em>' : `<b>${x.v == null ? '—' : plwStripFmt(x.f, x.v)}</b>${plwChip(x)}`) + '</div>').join('');
  plrPut('plIns', '<div class="sdx-card plw-sum"><div class="plw-sum-h"><h3 class="sdx-card-h">Account summary</h3>'
    + `<button type="button" class="sdx-btn" id="plWowBtn" aria-haspopup="dialog" aria-controls="plWow"${ok ? '' : ' disabled'}>Account by week</button></div>`
    + (coming ? '<p class="plw-wait" role="status">Ad figures are loading from Amazon (2–5 min)…</p>' : '')
    + `<div class="sdx-kpis plw-kpis"${ok ? '' : ' aria-busy="true"'}>${big}</div>`
    + `<button type="button" class="sdx-link plw-morebtn" id="plMoreFig" aria-expanded="${PLW.more}" aria-controls="plMoreRow">More figures <i aria-hidden="true">▾</i></button>`
    + `<div class="plw-fold${PLW.more ? ' is-open' : ''}" id="plMoreRow"><div><div class="plw-figs">${figs}</div></div></div></div>`);
  if (!ok) return;
  plwCount(box);
  if (!by) setTimeout(() => { if (PLR.M === M && plrVisible() && plwSparks(true)) plrStripDraw(M); }, 60);   // the lines after the first rows are on screen
  if (PLW.wow) plwWowDraw();
}
// The big figures count from what was on screen (from 0 the first time) to their value, once per value
function plwCount(box) {
  box.querySelectorAll('.sdx-kpi [data-cu]').forEach(el => {
    const k = el.parentNode.dataset.k, to = +el.dataset.cu, was = k in PLW.shown ? PLW.shown[k] : 0;
    PLW.shown[k] = to;
    if (was !== to && plrMoves()) rvCount(el, was, to, x => plwStripFmt(el.dataset.f, x));
  });
}
/** The summary's sparklines { s: html, … } over the periods shown (weeks for Year to date and a custom range), kept until the figures, the
 *  brand or the periods change. make: work them out now (else null when not made yet). */
function plwSparks(make) {
  const v = PLR.view, g = WBW_GRAINS.includes(v.p) ? v.p : 'week', key = [PLR.Dv, g, g === v.p ? v.k : '', v.n, v.b, plrAdWaitKey()].join('#');
  if (PLW.spk.key === key) return PLW.spk.by;
  if (!make) return null;
  const D = plrModelD(), P = wbwPeriods(D, g, g === v.p ? v.k : '', v.n), cube = P.ok ? plwCube(g) : null, by = {};
  if (cube) {
    const rows = wbwWowRows(cube, P, null).rows;
    PLW_BIG.forEach(k => { by[k] = plwSpark(rows.map(r => r.v[k]), 'The last ' + P.n + ' ' + g + 's, to ' + P.long[P.n - 1]); });
  }
  PLW.spk = { key, by };
  return by;
}
// The summary for the kept copy (its numbers as written, not mid-count), and back on screen on the next visit
function plwStripKeep() {
  const box = $('plIns').cloneNode(true);
  box.querySelectorAll('[data-cu]').forEach(el => { el.textContent = plwStripFmt(el.dataset.f, +el.dataset.cu); });
  return box.innerHTML;
}
function plwStripBack(html) {
  const box = $('plIns');
  box.innerHTML = html;
  box.querySelectorAll('.sdx-kpi [data-cu]').forEach(el => { PLW.shown[el.parentNode.dataset.k] = +el.dataset.cu; });
}
/* ---------- a panel on the right sliding in (Account by week, the change log) ---------- */
function plrPanelIn(p) {
  if (!p) return;
  plrxTop();
  if (plrMoves()) rvAnim(p, [{ transform: 'translateX(48px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: RV_MS.open, easing: RV_OUT });
}
function plwWowSet(open) {
  const p = $('plWow');
  if (!p || PLW.wow === open) return;
  PLW.wow = open;
  if (open) {
    if (typeof chlClose === 'function') chlClose();
    plwWowDraw();
    plrPanelIn(p);
    const x = p.querySelector('[data-plw-wow]');
    if (x) x.focus();
  } else { p.hidden = true; if ($('plWowBtn')) $('plWowBtn').focus(); }
}
// The WOW table: the periods of the grid (Week, Month or Quarter; Snapshot's Year to date and Custom range use weeks)
function plwWowDraw() {
  const box = $('plWow'), D = plrModelD();
  if (!box || !D) return;
  box.hidden = !PLW.wow;
  if (!PLW.wow) return;
  const v = PLR.view, g = WBW_GRAINS.includes(v.p) ? v.p : 'week';
  const P = wbwPeriods(D, g, g === v.p ? v.k : '', v.n), cube = P.ok ? plwCube(g) : null;
  const top = (note, xl) => `<div class="chl-h"><div><h2 id="plwWowH">Account by week</h2><p class="muted">${plrEsc(note)}</p></div>${xl ? '<button type="button" class="sdx-btn" id="plWowXl">Export</button>' : ''}`
    + '<button type="button" class="plrx-x" data-plw-wow="close" aria-label="Close (Esc)">✕</button></div>';
  if (!P.ok || !cube) { box.innerHTML = top(P.why || 'Loading…', false); return; }
  const sd = typeof vinsSdOf === 'function' ? vinsSdOf(cube.brands) : null;
  const W = wbwWowRows(cube, P, sd);
  PLW.wowData = { W, P, g };
  const cols = WBW_STRIP;
  const cell = (f, x, cls) => { const t = plwStripFmt(f, x); return `<td class="num${cls ? ' ' + cls : ''}">${t == null ? '<span class="ui-dim">—</span>' : t}</td>`; };
  const gcell = (x, cost) => (x == null ? '<td class="num"><span class="ui-dim">—</span></td>' : `<td class="num plw-c plw-${wbwColour(1 + x, 1, v.t, cost) || 'flat'}">${vinsChg(x)}</td>`);
  const head = `<tr><th scope="col" class="plr-prod">${g === 'week' ? 'Week' : g === 'month' ? 'Month' : 'Quarter'}</th>${cols.map(c => `<th scope="col" class="num">${plrEsc(c[1])}</th>`).join('')}<th scope="col" class="num">Ad sales growth</th><th scope="col" class="num">Total sales growth</th><th scope="col" class="num">Organic sales growth</th></tr>`;
  const row = (label, r, cls, title) => `<tr class="${cls || ''}"${title ? ` title="${plrEsc(title)}"` : ''}><th scope="row" class="plr-prod">${plrEsc(label)}</th>${cols.map(c => cell(c[2], r.v[c[0]])).join('')}${gcell(r.growth.as)}${gcell(r.growth.s)}${gcell(r.growth.orgSales)}</tr>`;
  box.innerHTML = top(cube.brands.map(b => BRAND_NAME[b] || b).join(' + ') + ' · ' + P.n + ' ' + g + 's, newest at the bottom · orders and AOV from Sales Dashboard\'s days', true)
    + `<div class="plw-wowwrap"><table class="plr-t plw-wowt" aria-label="Account by week"><thead>${head}</thead><tbody>${row(W.avg.label, W.avg, 'plw-wavg')}`
    + W.rows.map(r => row(r.label, r, r.missing ? 'plw-wmiss' : '', r.missing ? 'No figures for this period (older than the figures Sellora keeps).' : r.sdWhy)).join('') + '</tbody></table></div>';
}
function plwWowExport() {
  const x = PLW.wowData;
  if (!x) return null;
  const pct = v => (plrOk(v) ? Math.round(v * 10000) / 100 : null), num = v => (plrOk(v) ? v : null);
  const cols = [['Period', 'text', r => r.label]].concat(WBW_STRIP.map(([k, t, f]) => [t + (f === 'pct' ? ' %' : ''), f === 'pct' ? 'pct' : f === 'money' || f === 'money2' ? 'money' : 'num', r => (f === 'pct' ? pct(r.v[k]) : num(r.v[k]))]),
    [['Ad sales growth %', 'pct', r => pct(r.growth.as)], ['Total sales growth %', 'pct', r => pct(r.growth.s)], ['Organic sales growth %', 'pct', r => pct(r.growth.orgSales)]]);
  return { page: 'Parent Performance — account by week', brand: PLR.view.b === 'ALL' ? 'Ridhi + CPC' : BRAND_NAME[PLR.view.b] || PLR.view.b,
    from: x.P.spans[0][0], to: x.P.spans[x.P.n - 1][1], winNote: x.P.n + ' ' + x.g + 's', sheets: [pkSheet('Account by week', cols, [x.W.avg].concat(x.W.rows))],
    note: 'An Avg row first, then one row per period, newest last. "—" on screen is an empty cell here.' };
}
// Export of the grid (the Week by week view's Export button): every parent, its TACoS line and its sizes, the metric chosen
function plwExportSpec() {
  const P = PLW.P, cube = PLW.cube;
  if (!P || !cube) return null;
  const k = PLR.view.m, m = wbwMetric(k), o = plwOpt();
  const val = x => (x == null ? null : m.f === 'pct' || m.f === 'op' ? Math.round(x * 10000) / 100 : x);
  const typ = m.f === 'pct' || m.f === 'op' ? 'pct' : m.f === 'money' ? 'money' : 'num';
  const cols = [['Row', 'text', x => x.lvl], ['Brand', 'text', x => BRAND_NAME[x.b] || x.b || null], ['Parent ASIN', 'text', x => x.parent || null], ['ASIN', 'text', x => x.asin || null],
    ['Name', 'text', x => x.name || null], ['Category', 'text', x => x.cat || null], ['Avg', typ, x => val(x.row.avg.v)]]
    .concat(P.keys.map((key, j) => [P.long[j], typ, x => val(x.row.cells[j].v)]));
  const list = [];
  if (PLW.tot) list.push({ lvl: 'TOTAL · ' + m.t, name: PLW.tot.n + ' parents', row: PLW.tot.row }, { lvl: 'TOTAL · TACoS %', row: PLW.tot.tacos, pctRow: 1 });
  PLW.rows.forEach(x => {
    const d = plwDecor(x.fam, PLR.M);
    list.push({ lvl: 'Parent · ' + m.t, b: x.fam.brand, parent: x.fam.parent, name: d.title, cat: x.fam.cat, row: x.row });
    list.push({ lvl: 'TACoS %', b: x.fam.brand, parent: x.fam.parent, row: wbwRow(cube, { fam: x.fam.j }, P, 'tacos', o), pctRow: 1 });
    x.fam.kids.forEach(c => list.push({ lvl: 'Size · ' + m.t, b: x.fam.brand, parent: x.fam.parent, asin: c.asin, name: [c.size, c.color].filter(z => z && z !== 'Unknown').join(' · '), row: wbwRow(cube, { item: c.item, famJ: x.fam.j }, P, k, o) }));
  });
  // the TACoS lines are percentages whatever the metric
  const sheet = pkSheet('Week by week', cols, list);
  list.forEach((x, i) => { if (x.pctRow) P.keys.forEach((key, j) => { const v = x.row.cells[j].v; sheet.rows[i][7 + j] = v == null ? null : Math.round(v * 10000) / 100; }); if (x.pctRow) sheet.rows[i][6] = x.row.avg.v == null ? null : Math.round(x.row.avg.v * 10000) / 100; });
  return { page: 'Parent Performance — week by week', brand: PLR.view.b === 'ALL' ? 'Ridhi + CPC' : BRAND_NAME[PLR.view.b] || PLR.view.b,
    from: P.spans[0][0], to: P.spans[P.n - 1][1], winNote: m.t + ' · ' + P.n + ' ' + P.g + 's', sheets: [sheet],
    note: 'The TOTAL of the parents shown, then every parent (its TACoS line under it) and every size; percentages as numbers (12.5 = 12.5%). "—" on screen is an empty cell here.' };
}

/* ---------- the controls (wired once, from plrWire) ---------- */
function plwWire() {
  const bar = $('plWbwBar');
  if (bar) {
    bar.addEventListener('change', e => {
      if (e.target.id === 'plwM') plrSetView({ m: e.target.value }, false);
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
  // a cell's tip follows the pointer; the ● and the clock show it on the keyboard's focus
  if (t) {
    t.addEventListener('mousemove', e => { const td = e.target.closest('td.plw-c'); if (td) plwTipAt(td, e.clientX, e.clientY); else plwTipHide(); });
    t.addEventListener('mouseleave', plwTipHide);
    t.addEventListener('focusin', e => { const td = e.target.closest('td.plw-c'); if (td) { const r = td.getBoundingClientRect(); plwTipAt(td, r.left + r.width / 2, r.bottom); } });
    t.addEventListener('focusout', plwTipHide);
    $('plwWrap').addEventListener('scroll', plwTipHide, { passive: true });
  }
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && PLW.wow) { e.stopPropagation(); plwWowSet(false); } }, true);
  document.addEventListener('click', e => {
    if (e.target.closest('#plWowBtn')) { plwWowSet(true); return; }
    if (e.target.closest('[data-plw-wow]')) { plwWowSet(false); return; }
    const more = e.target.closest('#plMoreFig');
    if (more) { PLW.more = !PLW.more; more.setAttribute('aria-expanded', String(PLW.more)); $('plMoreRow').classList.toggle('is-open', PLW.more); $('plIns')._html = ''; return; }
    if (e.target.closest('#plWowXl')) {
      const spec = plwWowExport();
      if (!spec) return;
      try { const book = pkExport(spec); plMsg('Downloaded ' + book.name + '.', false, 8000); } catch (err) { plMsg('Could not write the Excel file: ' + ((err && err.message) || err), true); }
    }
  });
}
