/* ================= SALES · VARIATION INSIGHTS — THE SECTIONS (the command centre, 25 Dec 2026) =================
 * One section is on screen at a time, to the right of the menu (sales/variation-insights.js: the state VS, the bar, the menu, every click).
 * Each function here only writes HTML from the model and the window: VINS_DRAW[section](D, ctx, E) → { h: headline, say: the one sentence, body }.
 *   overview · drilldown · colour · size · launch · inventory  |  compare · matrix · weekly
 * E (vinsEnv): what several sections share, worked out once per draw — the stock forecast, the months side by side, Sales Dashboard's days.
 * Every figure comes from sales/variation-range.js, variation-calc.js and plr-calc.js. A figure nobody has: "—" with the reason (vinsNa).
 * The look is the Sales pages' own (styles.css: .sdx-card, .sdx-delta, .sdx-seg, .sdx-tbl, .sdx-mv) plus this page's .vins-* parts. */

const VINS_TONE = { restock: 'act', cap: 'bad', waste: 'bad', shrink: 'act', dead: 'act', grow: 'good', size: 'info' };
const VINS_ICON = { restock: '📦', cap: '⏸', waste: '💸', shrink: '↘', dead: '🧊', grow: '↗', size: '➕' };
// Where a card's click goes (calc's c.focus.tab)
const VINS_TAB_SEC = { overview: 'overview', colours: 'colour', sizes: 'size', cats: 'drilldown', products: 'drilldown', stock: 'inventory', table: 'matrix' };
const VINS_MONTHS = 8, VINS_ROWS = 50, VINS_STEP = 100;      // months in a heatmap; rows of a table, and how many "Show 100 more" adds

/* ==================================================================================================================
 * SMALL PIECES
 * ================================================================================================================== */
const vinsE = s => pkEsc(s);
const vinsTipAttr = html => ' data-tip="' + pkEsc(html) + '"';
const vinsNa = why => `<span class="ui-dim vins-na" title="${vinsE(why || 'No figure')}">—</span>`;
const vinsBrandWord = b => (b === 'ALL' ? 'Ridhi + CPC' : VINS_BRAND[b] || b);
/** A change, always a coloured chip: ▲ green, ▼ red (a cost: the other way round); why: the reason when there is none. */
function vinsChip(ch, cost, why) {
  if (!vinsOk(ch)) return vinsNa(why);
  return `<span class="sdx-delta ${Math.abs(ch) < 0.0005 ? 'flat' : (ch > 0) === !cost ? 'up' : 'down'}">${vinsMove(ch)}</span>`;
}
const vinsMetCell = (m, v, why) => (v == null || !vinsOk(v) ? vinsNa(why) : vinsMetTxt(m, v));
const vinsDiffCell = (m, d, why) => (vinsOk(d) ? `<span class="${Math.abs(d) < 1e-9 ? '' : (d > 0) === !VINS_IS_COST(m) ? 'vins-up' : 'vins-dn'}">${vinsDiff(m, d)}</span>` : vinsNa(why));
const vinsSwatchHtml = (dim, key) => (dim === 'color' || dim === 'fam' ? `<i class="vins-sw" style="background:${vinsE(dim === 'fam' ? VINS_FAMILY_HEX[key] || '#c4c8d0' : vinsSwatch(key))}"></i>` : '');
// A name, cut with "…" when it is long, the whole of it on hover; o.dot: what stands out about the row
const vinsNm = (dim, key, text, o) => `<span class="vins-nm">${vinsSwatchHtml(dim, key)}<span class="vins-cut" title="${vinsE(text)}">${vinsE(text)}</span>${o && o.dot ? `<i class="vins-odd" role="img" aria-label="${vinsE(o.dot)}" title="${vinsE(o.dot)}"></i>` : ''}</span>`;
const vinsCard = (title, body, o) => `<div class="sdx-card vins-c${o && o.cls ? ' ' + o.cls : ''}">${title ? `<div class="vins-ch-h"><h3 class="sdx-card-h">${title}${o && o.sub ? ` <small>${vinsE(o.sub)}</small>` : ''}</h3>${(o && o.side) || ''}</div>` : ''}${body}</div>`;
const vinsNone = t => pkEmpty(t || 'Nothing sold for this choice.');
// A row of pills. list: [[value, text, tip]]; why(value): greyed with this reason
const vinsSeg = (act, label, list, cur, why) => `<div class="sdx-seg" role="group" aria-label="${vinsE(label)}">${list.map(([k, t, tip]) => {
  const off = why ? why(k) : '';
  return `<button type="button" data-v="${vinsE(act + '|' + k)}" aria-pressed="${String(cur) === String(k)}"${off ? ' aria-disabled="true"' : ''}${off || tip ? ` title="${vinsE(off || tip)}"` : ''}>${vinsE(t)}</button>`;
}).join('')}</div>`;
const vinsPick = (act, label, list, cur) => `<label class="vins-sel">${vinsE(label)} <select class="vins-pick" data-vsel="${act}" aria-label="${vinsE(label)}">${list.map(([k, t]) => `<option value="${vinsE(k)}"${String(k) === String(cur) ? ' selected' : ''}>${vinsE(t)}</option>`).join('')}</select></label>`;
// A number that counts up when it first shows (sales/variation-motion.js vinsMotionCount)
const vinsNum = (m, v, why, cls) => `<div class="sdx-kpi-v vins-kv${cls ? ' ' + cls : ''}"${vinsOk(v) ? ` data-n="${v}" data-m="${m}"` : ''}>${vinsMetCell(m, v, why)}</div>`;

/* What the sections share, worked out when first asked for. */
function vinsEnv(D, ctx) {
  const w = ctx.w, plain = !vinsFiltered(), sd = vinsSdOf(ctx.brands), both = VS.brand === 'ALL' && D.brands.length > 1, kept = {};
  const once = (k, fn) => (k in kept ? kept[k] : (kept[k] = fn()));
  const E = {
    plain, sd, both, m: VS.met, rate: VS.rate,
    name: (dim, key) => vinsKeyName(D, dim, key, both),
    get fc() { return once('fc', () => vinsForecast(D, w.X, ctx.mask, VS.vel)); },
    get cols() { return once('cols', () => vinsMonthCols(D, w.X, 13)); },
    get colsAll() { return once('colsAll', () => vinsMonthCols(D, w.X, 60)); },
    ser: (dim, all) => once('ser' + dim + (all ? 1 : 0), () => vinsSeries(D, all ? E.colsAll : E.cols, ctx.mask, VINS_KEYS[dim])),
    get now() { return once('now', () => vinsTotals(D, w.X, w.span, ctx.mask, ctx.brands, plain ? sd : undefined)); },
    get was() { return once('was', () => (w.none || !w.cmpSpan || !w.cmpSpan.from ? null : w.cmpOk || (plain && w.rate) ? vinsTotals(D, w.X, w.cmpOk ? w.cmpSpan : Object.assign({}, w.cmpSpan, { scaleTo: w.nDays }), ctx.mask, ctx.brands, plain ? sd : undefined) : null)); },
  };
  return E;
}

/* ---------- a table: sortable headings that stay in sight, numbers on the right, 50 rows and then "Show 100 more" ----------
 * cols: [{ k, h, tip, text (left), v(row) → the value it sorts by, html(row) }] · o: { row(r) → data-v of a click, on(r), top (rows), foot, cls } */
function vinsTbl(id, cols, rows, o) {
  o = o || {};
  const st = VS.sort[id], c0 = st && cols.find(c => c.k === st.k), list = rows.slice();
  if (c0) list.sort((a, b) => { const x = c0.v(a), y = c0.v(b), nx = x == null || Number.isNaN(x), ny = y == null || Number.isNaN(y); return nx || ny ? nx - ny : (typeof x === 'string' ? x.localeCompare(y, 'en', { numeric: true }) : x === y ? 0 : x > y ? 1 : -1) * st.dir; });
  const top = (o.top || VINS_ROWS) + (VS.open[id] || 0), show = list.slice(0, top);
  const th = c => `<th class="${c.text ? '' : 'num'}${c.cls ? ' ' + c.cls : ''}" scope="col"${st && st.k === c.k ? ` aria-sort="${st.dir > 0 ? 'ascending' : 'descending'}"` : ''}>${c.v ? `<button type="button" class="vins-th" data-v="${vinsE('sort|' + id + '|' + c.k)}"${c.tip ? ` title="${vinsE(c.tip)}"` : ''}>${vinsE(c.h)}${st && st.k === c.k ? (st.dir > 0 ? ' ▲' : ' ▼') : ''}</button>` : `<span${c.tip ? ` title="${vinsE(c.tip)}"` : ''}>${vinsE(c.h)}</span>`}</th>`;
  const tr = r => { const act = o.row && o.row(r); return `<tr${act ? ` data-v="${vinsE(act)}" tabindex="0"` : ''}${o.on && o.on(r) ? ' class="on"' : ''}>${cols.map(c => (c.cell ? c.cell(r) : `<td class="${c.text ? '' : 'num'}${c.cls ? ' ' + c.cls : ''}">${c.html(r)}</td>`)).join('')}</tr>`; };
  const left = list.length - show.length;
  return `<div class="vins-tscroll${o.cls ? ' ' + o.cls : ''}"><table class="sdx-tbl vins-table" id="vinsT-${id}"><thead><tr>${cols.map(th).join('')}</tr></thead><tbody>${show.map(tr).join('')}${o.foot || ''}</tbody></table></div>`
    + (left > 0 || o.csv ? `<div class="vins-tfoot">${left > 0 ? `<button type="button" class="sdx-btn" data-v="${vinsE('open|' + id)}">Show ${Math.min(VINS_STEP, left)} more</button><span>${vinsCount(show.length)} of ${vinsCount(list.length)}</span>` : ''}${o.csv || ''}</div>` : '');
}

/* ---------- charts ---------- */
// How wide a chart is drawn: the section's width now, less its card's padding; part: the share of a row its card has
function vinsW(part) { const b = $('vinsBody'), w = (b && b.clientWidth) || 900; return Math.max(260, Math.round(part && part < 1 ? (w - 16) * part - 44 : w - 44)); }
// Two cards side by side (.vins-two.on, where there is room): half the width each, else the whole of it
const vinsHalf = () => { const b = $('vinsBody'); return !!b && b.clientWidth >= 800 ? 0.5 : 1; };
/* A line chart. o: { labels, series: [{ name, vals, cls }], tips: [html], marks: [{ j, cls, text }], fmt, part (its share of the row), h, area, label } */
function vinsLine(o) {
  const n = o.labels.length, W = vinsW(o.part), H = o.h || 220, l = 50, r = 16, t = 24, b = 26, iw = W - l - r, ih = H - t - b, all = o.series.flatMap(s => s.vals).filter(vinsOk);
  if (n < 2 || all.length < 2) return vinsNone('Not enough periods to draw a line.');
  const top = o.max || vinsNice(Math.max(...all) * 1.08), x = j => l + j / (n - 1) * iw, y = v => t + ih - Math.max(0, v) / top * ih, p2 = v => v.toFixed(1);
  let svg = '';
  for (let k = 0; k <= 3; k++) { const v = top * k / 3; svg += `<line class="vins-gl" x1="${l}" x2="${W - r}" y1="${p2(y(v))}" y2="${p2(y(v))}"/><text x="${l - 6}" y="${p2(y(v) + 3.5)}" text-anchor="end">${vinsE(o.fmt(v))}</text>`; }
  o.series.forEach(s => {
    let d = '', on = false, first = -1, lastJ = -1;
    s.vals.forEach((v, j) => { if (vinsOk(v)) { d += (on ? 'L' : 'M') + p2(x(j)) + ',' + p2(y(v)); on = true; if (first < 0) first = j; lastJ = j; } else on = false; });
    if (o.area && d && d.split('M').length === 2) svg += `<path class="vins-area" d="${d}L${p2(x(lastJ))},${t + ih}L${p2(x(first))},${t + ih}Z"/>`;
    svg += `<path class="vins-ln ${s.cls || ''}" d="${d}" pathLength="1"/>`;
  });
  const step = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(iw / 68))));
  o.labels.forEach((q, j) => { if ((n - 1 - j) % step === 0) svg += `<text x="${p2(x(j))}" y="${H - 7}" text-anchor="${j === n - 1 ? 'end' : j ? 'middle' : 'start'}">${vinsE(q)}</text>`; });
  (o.marks || []).forEach((m, k) => {
    const v = o.series[0].vals[m.j], near = k > 0 && Math.abs(x(m.j) - x(o.marks[0].j)) < 90;      // two dots side by side: the second label under its dot
    if (!vinsOk(v)) return;
    const end = x(m.j) > W - 90;
    svg += `<circle class="vins-dot ${m.cls}" cx="${p2(x(m.j))}" cy="${p2(y(v))}" r="5"/><text class="vins-mk" x="${p2(x(m.j) + (end ? 4 : 0))}" y="${p2(near ? Math.min(t + ih - 4, y(v) + 20) : Math.max(12, y(v) - 11))}" text-anchor="${end ? 'end' : m.j ? 'middle' : 'start'}">${vinsE(m.text)}</text>`;
  });
  const half = iw / (n - 1) / 2;
  svg += `<line class="vins-xh" x1="0" x2="0" y1="${t}" y2="${t + ih}" visibility="hidden"/>` + o.labels.map((q, j) => `<rect class="vins-hit" x="${p2(x(j) - half)}" y="${t}" width="${p2(half * 2)}" height="${ih}" data-x="${p2(x(j))}"${vinsTipAttr(o.tips[j])}/>`).join('');
  return `<div class="vins-plot"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${vinsE(o.label)}">${svg}</svg></div>`;
}
const vinsNice = v => { if (!(v > 0)) return 1; const e = Math.pow(10, Math.floor(Math.log10(v))), f = v / e; return (f <= 1 ? 1 : f <= 1.5 ? 1.5 : f <= 2 ? 2 : f <= 3 ? 3 : f <= 5 ? 5 : f <= 7.5 ? 7.5 : 10) * e; };
// A sparkline (Sales Dashboard's own drawing, sales-charts.js sdcSparks): its latest move strong. Parent Performance uses it too.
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
// The mini months of a tile: the bars, the comparison's purple, this month's cyan. pts: [{ v, tip, cls }]
function vinsMini(pts) {
  const max = Math.max(...pts.map(p => (vinsOk(p.v) ? p.v : 0)), 0);
  if (!max) return '<div class="vins-mini is-none"></div>';
  return `<div class="vins-mini">${pts.map(p => `<i class="${p.cls}${vinsOk(p.v) ? '' : ' none'}" style="height:${vinsOk(p.v) ? Math.max(6, Math.round(Math.max(0, p.v) / max * 100)) : 100}%"${vinsTipAttr(p.tip)}></i>`).join('')}</div>`;
}
/* "What moved": who gained and who lost, a bar by the size of the move and the change as a chip (Sales Dashboard's .sdx-mv rows). */
function vinsMovedHtml(rows, m, o) {
  const real = rows.filter(r => vinsOk(r.d) && Math.abs(r.d) > 1e-9), n = o.n || 6, max = Math.max(...real.map(r => Math.abs(r.d)), 1e-9), cost = VINS_IS_COST(m);
  const side = up => {
    const list = real.filter(r => (r.d > 0) === up).sort((a, b) => Math.abs(b.d) - Math.abs(a.d)).slice(0, n), good = up === !cost;
    return `<div><p class="sdx-mv-h ${good ? 'up' : 'down'}">${up ? 'Up' : 'Down'}</p>` + (list.length ? list.map(r => { const t = o.name(r.key);
      return `<button type="button" class="sdx-mv vins-mv ${good ? 'up' : 'down'}" data-v="${vinsE('drill|' + o.dim + '|' + r.key)}"${vinsTipAttr(`<b>${vinsE(t)}</b><br>${vinsMetTxt(m, r.v)} against ${vinsMetTxt(m, r.was)}`)}>`
        + `<span class="sdx-mv-n">${vinsSwatchHtml(o.dim, r.key)}${vinsE(t)}</span><span class="sdx-mv-amt">${vinsDiff(m, r.d)} ${vinsChip(r.ch, cost, 'New: nothing before.')}</span><span class="sdx-mv-bar"><i style="width:${Math.max(2, Math.abs(r.d) / max * 100).toFixed(1)}%"></i></span></button>`; }).join('') : '<p class="sdx-none">Nothing.</p>') + '</div>';
  };
  return real.length ? `<div class="sdx-cols2">${side(true)}${side(false)}</div>` : vinsNone(o.none || 'Nothing moved.');
}

/* ==================================================================================================================
 * MONTHS AS A HEATMAP (Colour study, Size study): soft cyan by daily rate, then Change % · Change · Share · Rank move; a click opens the
 * Breakdown beside it.
 * ================================================================================================================== */
// How wide the page's letters are drawn on this computer, against Segoe UI (1): Inter is a little wider, a Linux font up to a third
const VINS_ABC = { c: null, w: 40.5 };
function vinsLetters() {
  const b = $('vinsBody'), c = VINS_ABC.c || (VINS_ABC.c = (() => { try { return document.createElement('canvas').getContext('2d'); } catch (e) { return null; } })());
  if (!b || !c || !c.measureText || typeof getComputedStyle !== 'function') return 1;
  const s = getComputedStyle(b);
  c.font = '600 12.5px ' + (s.fontFamily || 'sans-serif');
  if ('letterSpacing' in c) c.letterSpacing = /px$/.test(s.letterSpacing) ? s.letterSpacing : '0px';
  return Math.max(1, Math.min(2, c.measureText("Nov'26").width / VINS_ABC.w || 1));
}
// How many month columns fit beside the name and the last four columns (8 at most; "Show all months": every one)
function vinsFit(E) {
  const all = !!VS.all[VS.sec], cols = all ? E.colsAll : E.cols, panel = VS.sel[VS.sec] && vinsWide() ? 316 : 0, abc = all ? 1 : vinsLetters();
  const n = all ? cols.length : Math.max(3, Math.min(VINS_MONTHS, Math.floor((vinsW() - panel - Math.max(120, 110 * abc) - (40 + 185 * abc)) / (10 + 40 * abc))));
  return { all, cols, from: Math.max(0, cols.length - n) };
}
const vinsWide = () => { const b = $('vinsBody'); return !!b && b.clientWidth >= 960; };
const vinsMonthsBtn = (E, F) => (F.all || F.from > 0 || E.colsAll.length > F.cols.length ? `<button type="button" class="sdx-btn" data-v="all">${F.all ? 'Show the last ' + VINS_MONTHS + ' months' : 'Show all months'}</button>` : '');
const vinsScale = () => '<span class="vins-scale">Lower <i style="--h:6%"></i><i style="--h:16%"></i><i style="--h:27%"></i><i style="--h:38%"></i> Higher daily rate</span>';
const vinsTint = (v, max) => (vinsOk(v) && v > 0 && max > 0 ? Math.round(4 + 34 * Math.sqrt(Math.min(1, v / max))) : 0);
function vinsHeat(D, ctx, E, dim) {
  const m = E.m, w = ctx.w, F = vinsFit(E), { cols } = F, ser = E.ser(dim, F.all), rows = vinsTab(D, ctx, VINS_KEYS[dim], m), odd = vinsOutliers(rows), cost = VINS_IS_COST(m);
  if (m === 'o') return vinsNone(VINS_NO_ORDERS);
  if (!rows.length) return vinsNone();
  const js = cols.map((c, j) => j).slice(F.from), val = (r, j, rate) => vinsCell(ser.get(r.key), j, cols, m, ctx.brands, rate);
  let max = 0;
  rows.forEach(r => js.forEach(j => { const v = val(r, j, true); if (v > max) max = v; }));
  const table = [{ k: 'name', h: VINS_DIM[dim], text: true, cls: 'vins-first', v: r => E.name(dim, r.key), html: r => vinsNm(dim, r.key, E.name(dim, r.key), { dot: odd.get(r.key) }) }]
    .concat(js.map(j => ({ k: 'm' + cols[j].ym, h: cols[j].short, tip: cols[j].long + (cols[j].sofar ? ' so far (' + cols[j].days + ' days)' : '') + (cols[j].approx ? '. ' + cols[j].approx : ''), v: r => val(r, j, true),
      cell: r => { const d = val(r, j, true), v = val(r, j, E.rate); return `<td class="num vins-hc" style="--h:${vinsTint(d, max)}%"${v == null ? '' : vinsTipAttr(`<b>${vinsE(E.name(dim, r.key))} · ${vinsE(cols[j].long)}</b><br>${vinsE(vinsMetName(m))} ${vinsMetTxt(m, val(r, j, false))}${VINS_IS_RATIO(m) ? '' : ' · ' + vinsMetTxt(m, d) + ' a day'}`)}>${vinsMetCell(m, v, vinsCellWhy(cols[j], m, ctx.brands))}</td>`; } })),
    [{ k: 'ch', h: 'Change %', tip: w.short + ' ' + vinsBasis(w), v: r => r.ch, html: r => vinsChip(r.ch, cost, vinsWhyNo(ctx, m, true)) },
      { k: 'd', h: 'Change', tip: w.short + ' ' + vinsBasis(w), v: r => r.d, html: r => vinsDiffCell(m, r.d, vinsWhyNo(ctx, m, true)) },
      { k: 'share', h: 'Share', tip: 'Of ' + vinsMetName(m).toLowerCase() + ' in ' + w.short, v: r => r.share, html: r => (r.share == null ? vinsNa(VINS_IS_RATIO(m) ? 'A rate has no share.' : vinsWhyNo(ctx, m)) : vinsPc(r.share)) },
      { k: 'move', h: 'Rank', tip: 'Its place now, and the places won or lost against the comparison', v: r => r.rank, html: r => vinsRankHtml(ctx, r) }]);
  return vinsTbl(dim + 'Heat', table, rows, { row: r => 'sel|' + r.key, on: r => VS.sel[VS.sec] === String(r.key), cls: 'vins-heatbox' });
}
const vinsRankHtml = (ctx, r) => `<span class="vins-rk">${r.rank}</span> ` + (r.move == null ? `<span class="ui-dim" title="${vinsE(ctx.was ? 'New: not ranked before.' : 'No comparison.')}">·</span>` : r.move === 0 ? '<span class="ui-dim">–</span>' : `<span class="${r.move > 0 ? 'vins-up' : 'vins-dn'}">${r.move > 0 ? '▲' : '▼'}${Math.abs(r.move)}</span>`);
/* The Breakdown: the row picked, its change, how many products, why, and its top sizes (a colour) or colours (anything else). */
function vinsBreak(D, ctx, E, dim) {
  const key = VS.sel[VS.sec];
  if (!key) return '';
  const hit = it => String(VINS_KEYS[dim](it)) === key, mask = ctx.mask.map((x, i) => (x && hit(D.items[i]) ? 1 : 0)), c2 = Object.assign({}, ctx, { mask }), m = E.m === 'o' ? 's' : E.m, sub = dim === 'color' ? 'size' : 'color';
  const one = vinsTab(D, c2, () => 'x', m)[0];
  if (!one) return '';
  const name = E.name(dim, dim === 'item' ? +key : key), parts = vinsTab(D, c2, VINS_KEYS[sub], m), pars = new Set();
  let n = 0;
  mask.forEach((x, i) => { if (x) { n++; pars.add(D.items[i].par); } });
  const why = vinsOk(one.d) ? vinsReason(D, c2, E.fc, () => true, one.d < 0, i => E.name('item', i)) : [], max = Math.max(...parts.map(r => r.v || 0), 1e-9);
  const say = !ctx.was ? (ctx.w.none ? 'No comparison chosen.' : ctx.w.why) : !vinsOk(one.d) ? vinsWhyNo(ctx, m, true) : why.length ? why.join('; ').replace(/^./, x => x.toUpperCase()) + '.' : 'No single product, size or ad change explains the move.';
  return `<aside class="sdx-card vins-c vins-break${vinsWide() ? '' : ' is-over'}" id="vinsBreak" aria-label="Breakdown"><div class="vins-ch-h"><h3 class="sdx-card-h">Breakdown</h3><button type="button" class="sdx-btn vins-x" data-v="sel|" aria-label="Close the breakdown">✕</button></div>`
    + `<div class="vins-bk-n">${vinsNm(dim, key, name)}</div><div class="vins-bk-v"><b>${vinsMetCell(m, one.v, vinsWhyNo(ctx, m))}</b> ${vinsChip(one.ch, VINS_IS_COST(m), vinsWhyNo(ctx, m, true))}</div><p class="vins-small">${vinsE(vinsMetName(m))} · ${vinsE(ctx.w.short)} ${vinsE(vinsBasis(ctx.w))}</p>`
    + `<p class="vins-small">${vinsCount(n)} ASIN${n === 1 ? '' : 's'} · ${VS.tagged ? vinsCount(pars.size) + ' parent' + (pars.size === 1 ? '' : 's') : 'parents still being read'}</p><p class="vins-bk-say">${vinsE(say)}</p><p class="vins-cap">Top ${sub === 'size' ? 'sizes' : 'colours'}</p>`
    + parts.slice(0, 6).map(r => `<div class="vins-bk-r"><span class="vins-bk-t">${vinsNm(sub, r.key, E.name(sub, r.key))}</span><span class="num">${vinsMetCell(m, r.v, vinsWhyNo(ctx, m))}</span>${vinsChip(r.ch, VINS_IS_COST(m), vinsWhyNo(ctx, m, true))}<span class="vins-bt"><i style="width:${Math.max(1, (r.v || 0) / max * 100).toFixed(1)}%"></i></span></div>`).join('')
    + `<button type="button" class="sdx-link vins-bk-go" data-v="${vinsE('drill|' + dim + '|' + key)}">Open in Drill-down →</button></aside>`;
}
const vinsWithBreak = (D, ctx, E, dim, body) => { const side = vinsBreak(D, ctx, E, dim); return `<div class="vins-duo${side && vinsWide() ? ' open' : ''}">${body}${side}</div>`; };

/* ==================================================================================================================
 * 1 · OVERVIEW
 * ================================================================================================================== */
function vinsOverview(D, ctx, E) {
  const w = ctx.w, cards = VS.cardsNow = vinsCards(D, vinsState()), head = vinsHeadline(Object.assign({}, ctx, { mask: vinsMask(D, { brand: VS.brand }) }), E.sd);
  const rows = vinsTab(D, ctx, it => it.color, 's'), mv = vinsSay(D, ctx, rows, { word: 'colour', dim: 'color', m: 's', fc: E.fc }), ch = E.was ? vinsChange(E.now.s, E.was.s) : null;
  const say = (vinsOk(ch) ? 'Total sales are ' + (Math.abs(ch) < 0.0005 ? 'level' : (ch > 0 ? 'up ' : 'down ') + vinsPc(Math.abs(ch))) + ' vs ' + w.prevShort + ' on ' + (w.rate ? 'daily rate' : 'total') + '. ' : '') + mv.text.replace(' vs ' + w.prevShort + ' on ' + (w.rate ? 'daily rate' : 'total'), '');
  const by = VS.by.moved, moved = vinsTab(D, ctx, VINS_KEYS[by], E.m);
  return { h: 'What to do now.', say, body: vinsCardsHtml(cards) + vinsInsightsHtml(D, ctx, head, cards) + vinsKpis(D, ctx, E)
    + `<div class="vins-two${vinsHalf() < 1 ? ' on' : ''}">${vinsRiskHtml(D, ctx, E)}${vinsDailyHtml(D, ctx, E)}</div>`
    + vinsCard('What moved', E.m === 'o' ? vinsNone(VINS_NO_ORDERS) : vinsMovedHtml(moved, E.m, { dim: by, name: k => E.name(by, k), none: ctx.was ? 'Nothing moved.' : w.none ? 'No comparison chosen.' : w.why }),
      { sub: vinsMetName(E.m) + ' · ' + w.short + ' ' + vinsBasis(w), side: vinsPick('by.moved', 'Group by', ['sub', 'cat', 'par', 'color', 'size'].map(k => [k, VINS_DIM[k]]), by) }) };
}
/* the action cards: at most six, most urgent first; a click opens its section, filtered to it; again: everything back */
function vinsCardsHtml(cards) {
  if (!cards.length) return '<div class="vins-cards-none sdx-card vins-c"><b>Nothing needs action for this choice.</b> <span>No product is short of stock, no colour wastes ad money and none moved 20% or more.</span></div>';
  const shown = cards.slice(0, VINS_CFG.cardsMax);
  let html = `<div class="vins-cards" style="--vins-cn:${shown.length > 4 ? 3 : shown.length}" role="group" aria-label="What to do">` + shown.map(c => {
    const n = c.items.length, on = VS.card === c.kind;
    return `<div class="vins-card vins-${VINS_TONE[c.kind]}${on ? ' on' : ''}"><button type="button" class="vins-card-main" data-v="card|${c.kind}" aria-pressed="${on}" title="${vinsE(c.text)}">`
      + `<span class="vins-card-l"><span aria-hidden="true">${VINS_ICON[c.kind]}</span> ${vinsE(c.label)}</span><b class="vins-card-h">${vinsE(c.head)}</b><span class="vins-card-n">${vinsE(c.num)}</span></button>`
      + (n > 1 ? `<button type="button" class="vins-card-more" data-v="more|${c.kind}" aria-expanded="${VS.more === c.kind}">+${n - 1} more</button>` : '') + '</div>';
  }).join('') + '</div>';
  if (cards.length > shown.length) html += `<p class="vins-also">Also: ${cards.slice(shown.length).map(c => `<button type="button" class="sdx-link vins-link" data-v="card|${c.kind}" title="${vinsE(c.text)}">${vinsE(c.label)} · ${vinsE(c.head)}</button>`).join(' · ')}</p>`;
  const open = cards.find(c => c.kind === VS.more);
  if (open) html += `<div class="sdx-card vins-c vins-more"><div class="vins-ch-h"><h3 class="sdx-card-h">${vinsE(open.label)} <small>${open.items.length}</small></h3><span><button type="button" class="sdx-btn" data-v="card|${open.kind}">Show them</button> <button type="button" class="sdx-btn vins-x" data-v="more|" aria-label="Close">✕</button></span></div><ol>`
    + open.items.slice(0, 40).map(x => `<li><b>${vinsE(x.name)}</b> <span class="vins-mute">${vinsE(x.text)}</span></li>`).join('') + (open.items.length > 40 ? `<li class="vins-mute">…and ${open.items.length - 40} more (Download Excel lists them all)</li>` : '') + '</ol></div>';
  return html;
}
/* ---------- ✨ Insights: Sellora's own points always; Claude's on a click (the price first) ---------- */
function vinsMix(D, ctx) {
  const all = Object.assign({}, ctx, { mask: vinsMask(D, { brand: VS.brand }) }), tot = vinsRows(D, all, () => 'ALL')[0], lines = [];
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
  const got = VS.ai[key], on = typeof aiOn === 'function' && aiOn(), showAi = got && got.ok && !VS.aiOwn, pts = showAi ? got.points : own;
  let foot = '';
  if (got && got.ok) {
    foot = `<span>${showAi ? 'Written by Claude from the findings on this screen' : 'Sellora\'s own points'}${got.cached ? ' · asked before: free' : got.costUsd != null ? ' · cost $' + (+got.costUsd < 0.01 ? (+got.costUsd).toFixed(3) : (+got.costUsd).toFixed(2)) : ''}</span>`
      + `<button type="button" class="sdx-link vins-link" data-v="aiswap">${showAi ? 'Show Sellora\'s own points' : 'Show Claude\'s points'}</button>`;
  } else if (got && got.error) foot = `<span class="vins-bad">${vinsE(got.error)}</span> <span>Sellora's own points are shown.</span>`;
  else foot = `<span>Sellora's own points, from the cards and the headline.${on ? '' : ' AI is not set up on this backend: these work without it.'}</span>`;
  const used = typeof aiUsedLine === 'function' ? aiUsedLine() : '', cost = on ? vinsCostTxt(vinsAiCost(facts, typeof AI !== 'undefined' ? AI.price : null)) : '';
  const btn = on && !(got && got.ok) ? `<button type="button" class="sdx-btn vins-ai-btn" data-v="ai"${VS.aiBusy === key ? ' disabled' : ''} title="Sends only the findings listed here (never product data). Claude writes 3–6 points; a number not on screen is refused.">`
    + (VS.aiBusy === key ? 'Asking Claude…' : `✨ Ask AI · ${vinsE(cost)}`) + '</button>' : '';
  return vinsCard('✨ Insights', `<ul class="vins-pts">${pts.map(p => `<li>${vinsE(p)}</li>`).join('')}</ul><div class="vins-ins-f">${foot}${used ? `<span>${vinsE(used)}</span>` : ''}</div>`, { cls: 'vins-ins', sub: ctx.w.short + ' ' + vinsCmpWord(ctx.w), side: btn });
}
/* ---------- the eight tiles: the number, its change, its last 12 months ---------- */
const VINS_TILES = [['s', 'Total sales'], ['o', 'Orders'], ['as', 'Ad sales'], ['sp', 'Ad spend'], ['org', 'Organic sales'], ['ao', 'Ad units'], ['acos', 'ACoS'], ['tacos', 'TACoS']];
function vinsKpis(D, ctx, E) {
  const w = ctx.w, now = E.now, was = E.was, cols = E.cols.slice(-12), all = E.cols, g = E.ser('all'), sdM = E.plain && E.sd ? (x => (x.some(y => y.full) ? x : null))(vinsSdMonths(E.sd, ctx.brands, w.X.yest, 12)) : null, off = all.length - cols.length;
  const inCmp = (a, b) => w.prevDays && b >= w.prevDays[0] && a <= w.prevDays[1], mark = (ym, sofar) => (vinsMonthEnd(ym) >= w.days[0] && ym + '-01' <= w.days[1] ? 'now' : inCmp(ym + '-01', vinsMonthEnd(ym)) ? 'cmp' : '');
  const bars = m => ((m === 's' || m === 'o') && sdM ? sdM.map(x => ({ v: x.full ? x[m] / (E.rate ? x.days : 1) : null, ym: x.ym, long: x.long, why: 'Sales Dashboard has not every day of it.' }))
    : cols.map((c, j) => ({ v: m === 'ao' ? (vinsKnownIn(c.sum.ad, ctx.brands) ? ((g.get('all') || [])[j + off] || [0, 0, 0, 0, 0, 0])[5] / (E.rate ? c.days : 1) : null) : vinsCell(g.get('all'), j + off, all, m, ctx.brands, E.rate), ym: c.ym, long: c.long, why: vinsCellWhy(c, m === 'ao' ? 'sp' : m, ctx.brands) })))
    .map(p => ({ v: p.v, cls: mark(p.ym), tip: `<b>${vinsE(p.long)}</b><br>${p.v == null ? vinsE(p.why) : vinsMetTxt(m === 'ao' ? 'u' : m, p.v) + (E.rate && !VINS_IS_RATIO(m) ? ' a day' : '')}` }));
  const tile = ([m, label]) => {
    const f = m === 'ao' ? 'u' : m, v = now[m], p = was ? was[m] : null, why = m === 'ao' ? now.why.ad : vinsTotWhy(now, m), cwhy = !was ? (w.none ? 'No comparison chosen.' : w.why) : m === 'ao' ? was.why.ad : vinsTotWhy(was, m);
    const src = m === 's' || m === 'o' ? (now.src === 'sd' ? 'Sales Dashboard\'s own figure for the same brand and days.' : m === 's' ? 'The products on view added up.' : '') : m === 'org' ? 'Total sales less the sales Amazon credits to ads.' : m === 'ao' ? 'Orders Amazon credits to Sponsored Products ads.' : 'Sponsored Products.';
    return `<div class="sdx-card vins-c vins-kpi" data-k="${m}"><div class="sdx-kpi-l" title="${vinsE(src)}">${label}</div>${vinsNum(f, v, why)}<div class="sdx-kpi-s">${vinsChip(vinsChange(v, p), VINS_IS_COST(m), cwhy)} <span>${vinsE(w.none ? '' : 'vs ' + (vinsOk(p) ? vinsMetTxt(f, p) : w.prevShort || '—'))}</span></div>${vinsMini(bars(m))}</div>`;
  };
  return `<div class="vins-kpis" aria-label="The eight numbers, ${vinsE(w.short + ' ' + vinsBasis(w))}">${VINS_TILES.map(tile).join('')}</div><p class="vins-basis">${vinsE(w.short + ' ' + vinsBasis(w))}. The small bars are the last 12 months${E.rate ? ', per day' : ''}: <i class="vins-k now"></i>this period <i class="vins-k cmp"></i>compared with.</p>`;
}
function vinsRiskHtml(D, ctx, E) {
  const fc = E.fc, t = fc.tot;
  if (!fc.rows.length) return vinsCard('Sales at risk', vinsNone(fc.why || 'No stock record for this choice.'), { sub: 'next 30 days', cls: 'vins-risk' });
  const cats = vinsFcGroup(fc.rows, it => it.cat).filter(c => c.lost >= 0.5).slice(0, 5), max = Math.max(...cats.map(c => c.lostS), 1);
  return vinsCard('Sales at risk', `<div class="vins-risk-v">${vinsNum('s', t.lostS)}</div><p class="vins-small">${vinsCount(t.lost)} units demand will want and stock cannot serve · <b>${vinsCount(t.st.out)} ASIN${t.st.out === 1 ? '' : 's'} out</b></p>`
    + (cats.length ? '<p class="vins-cap">Biggest stock gaps</p>' + cats.map(c => `<button type="button" class="vins-gap" data-v="${vinsE('gap|' + c.key)}"><span class="vins-cut" title="${vinsE(c.key)}">${vinsE(c.key)}</span><span class="vins-bt bad"><i style="width:${Math.max(2, c.lostS / max * 100).toFixed(1)}%"></i></span><span class="num">${vinsUsd(c.lostS)}</span><span class="vins-mute">${c.out} out</span></button>`).join('') : '<p class="sdx-none">No gap at this pace.</p>'), { sub: 'next 30 days', cls: 'vins-risk' });
}
function vinsDailyHtml(D, ctx, E) {
  const m = E.m, w = ctx.w, title = VINS_IS_RATIO(m) ? vinsMetName(m) + ' per month' : 'Average daily ' + vinsMetName(m).toLowerCase(), sdM = (m === 's' || m === 'o' || m === 'u') && E.plain && E.sd ? vinsSdMonths(E.sd, ctx.brands, w.X.yest, 13).filter(x => x.full) : null, g = E.ser('all').get('all');
  if (m === 'o' && !sdM) return vinsCard(title, vinsNone(VINS_NO_ORDERS));
  const pts = sdM && sdM.length > 1 ? sdM.map(x => ({ ym: x.ym, l: x.short, long: x.long + (x.sofar ? ' so far' : ''), v: x[m] / x.days })) : E.cols.map((c, j) => ({ ym: c.ym, l: c.short, long: c.long + (c.sofar ? ' so far' : ''), v: vinsCell(g, j, E.cols, m, ctx.brands, true) }));
  const at = d => (d ? pts.findIndex(p => p.ym === d.slice(0, 7)) : -1), jn = at(w.days[1]), jc = w.prevDays ? at(w.prevDays[1]) : -1, marks = [];
  if (jn >= 0) marks.push({ j: jn, cls: 'now', text: vinsMetTxt(m, pts[jn].v) });
  if (jc >= 0 && jc !== jn) marks.push({ j: jc, cls: 'cmp', text: vinsMetTxt(m, pts[jc].v) });
  return vinsCard(title, vinsLine({ part: vinsHalf(), labels: pts.map(p => p.l), series: [{ name: title, vals: pts.map(p => p.v) }], area: true, fmt: v => vinsMetTxt(m, v), marks, label: title + ' per month',
    tips: pts.map(p => `<b>${vinsE(p.long)}</b><br>${vinsMetTxt(m, p.v)}${VINS_IS_RATIO(m) ? '' : ' a day'}`) }), { sub: 'by month' });
}

/* ==================================================================================================================
 * 2 · DRILL-DOWN: Category → Sub-category → Parent → Child ASIN
 * ================================================================================================================== */
const VINS_LEVELS = ['cat', 'sub', 'par', 'item'];
function vinsDrill(D, ctx, E) {
  const w = ctx.w, m = E.m, path = VS.path, dim = VINS_LEVELS[Math.min(path.length, 3)], next = VINS_LEVELS[path.length + 1];
  const c2 = Object.assign({}, ctx, { mask: ctx.mask.map((x, i) => (x && path.every((v, j) => D.items[i][VINS_LEVELS[j]] === v) ? 1 : 0)) }), rows = vinsTab(D, c2, VINS_KEYS[dim], m, { withStock: true }), odd = vinsOutliers(rows), cost = VINS_IS_COST(m);
  const say = vinsSay(D, c2, rows, { word: VINS_DIM[dim].toLowerCase(), dim, m, fc: E.fc }), ser = vinsSeries(D, E.cols, c2.mask, VINS_KEYS[dim]), name = r => E.name(dim, r.key);
  const crumb = `<nav class="vins-crumb" aria-label="Where you are"><button type="button" class="sdx-link" data-v="path|0"${path.length ? '' : ' aria-current="page"'}>All categories</button>${path.map((v, j) => `<span aria-hidden="true">›</span><button type="button" class="sdx-link" data-v="path|${j + 1}"${j === path.length - 1 ? ' aria-current="page"' : ''}>${vinsE(E.name(VINS_LEVELS[j], v))}</button>`).join('')}</nav>`;
  const cwhy = r => (r.was === 0 ? 'Nothing in ' + w.prevShort + ': new.' : vinsWhyNo(ctx, m, true)), ad = k => () => vinsWhyNo(ctx, k), it = r => D.items[r.key];
  const cols = [{ k: 'name', h: VINS_DIM[dim], text: true, cls: 'vins-first wide', v: name, html: r => vinsNm(dim, r.key, name(r), { dot: odd.get(r.key) }) + (dim === 'item' ? `<small class="vins-sku">${vinsE(it(r).noAsin ? 'no ASIN' : it(r).asin)}${it(r).sku ? ' · ' + vinsE(it(r).sku) : ''}</small>` : '') },
    { k: 'v', h: w.short, tip: vinsMetName(m) + ' in ' + w.label, v: r => r.v, html: r => vinsMetCell(m, r.v, vinsWhyNo(ctx, m)) }, { k: 'was', h: w.prevShort || 'Before', tip: vinsBasis(w) + (w.rate && w.cmpOk && !VINS_IS_RATIO(m) ? ', for ' + w.nDays + ' days' : ''), v: r => r.was, html: r => vinsMetCell(m, r.was, vinsWhyNo(ctx, m, true)) },
    { k: 'd', h: 'Change', tip: vinsBasis(w), v: r => r.d, html: r => vinsDiffCell(m, r.d, vinsWhyNo(ctx, m, true)) }, { k: 'ch', h: 'Change %', tip: vinsBasis(w), v: r => r.ch, html: r => vinsChip(r.ch, cost, cwhy(r)) },
    { k: 'share', h: 'Share', v: r => r.share, html: r => (r.share == null ? vinsNa(VINS_IS_RATIO(m) ? 'A rate has no share.' : vinsWhyNo(ctx, m)) : vinsPc(r.share)) },
    { k: 'o', h: 'Orders', tip: VINS_NO_ORDERS, html: () => vinsNa(VINS_NO_ORDERS) },
    { k: 'acos', h: 'ACoS', v: r => r.acos, html: r => vinsMetCell('acos', r.acos, vinsWhyNo(ctx, 'acos')) }, { k: 'tacos', h: 'TACoS', v: r => r.tacos, html: r => vinsMetCell('tacos', r.tacos, ad('tacos')()) },
    { k: 'q', h: 'Inventory', v: r => r.q, html: r => (r.q == null ? vinsNa(D.hasStock ? 'Not in the saved stock.' : 'The saved stock was not read.') : vinsCount(r.q)) },
    { k: 'spark', h: 'Trend', tip: 'Per day, month by month', html: r => vinsSpark(E.cols.map((c, j) => vinsCell(ser.get(r.key), j, E.cols, m === 'o' ? 's' : m, ctx.brands, true)), 'Per day, the last ' + E.cols.length + ' months') }];
  const T = rows.total, tot = rows.length > 1 && !VINS_IS_RATIO(m) && m !== 'o' ? `<tr class="tot"><td class="vins-first wide">All</td><td class="num">${vinsMetTxt(m, T.v)}</td><td class="num">${vinsMetCell(m, T.was, vinsWhyNo(ctx, m, true))}</td><td class="num">${vinsDiffCell(m, T.was == null ? null : T.v - T.was, vinsWhyNo(ctx, m, true))}</td><td class="num">${vinsChip(vinsChange(T.v, T.was), cost, vinsWhyNo(ctx, m, true))}</td><td class="num">100.0%</td><td class="num">${!path.length && E.now.o != null ? vinsCount(E.now.o) : vinsNa(path.length ? VINS_NO_ORDERS : E.now.why.o)}</td><td colspan="4"></td></tr>` : '';
  return { h: 'Drill-down.', say: say.text, body: vinsCard('', crumb + (rows.length ? vinsTbl('drill' + path.length, cols, rows, { row: r => (next ? 'step|' + r.key : ''), foot: tot }) : vinsNone()) + `<p class="vins-basis">${vinsE(vinsMetName(m) + ', ' + w.short + ' ' + vinsBasis(w))}. ${next ? 'Click a row to go one level deeper.' : 'The deepest level: one row per child ASIN.'}</p>`) };
}

/* ==================================================================================================================
 * 3 · COLOUR STUDY   4 · SIZE STUDY
 * ================================================================================================================== */
function vinsColour(D, ctx, E) {
  const tab = VS.ctab, dim = tab === 'fam' ? 'fam' : tab === 'cat' ? 'cat' : 'color', w = ctx.w, rows = vinsTab(D, ctx, VINS_KEYS[tab === 'fam' ? 'fam' : 'color'], E.m);
  const say = vinsSay(D, ctx, rows, { word: tab === 'fam' ? 'colour family' : 'colour', dim: tab === 'fam' ? 'fam' : 'color', m: E.m, fc: E.fc });
  const tabs = vinsSeg('ctab', 'Colour study', [['month', 'Colour × month'], ['fam', 'Colour families'], ['cat', 'Category × Colour']], tab);
  const body = tab === 'cat' ? vinsCatColour(D, ctx, E) : vinsHeat(D, ctx, E, dim), F = tab === 'cat' ? null : vinsFit(E);
  return { h: 'Colour study.', say: say.text, body: vinsWithBreak(D, ctx, E, dim, vinsCard('', `<div class="vins-tools">${tabs}${tab === 'cat' ? '' : vinsScale() + vinsMonthsBtn(E, F)}</div>${body}<p class="vins-basis">${tab === 'cat' ? vinsE(vinsMetName(E.m) + ' in ' + w.short + '. The 10 biggest colours; tinted along each row.') : vinsE(vinsHeatNote(E, w))}</p>`)) };
}
const vinsHeatNote = (E, w) => 'Months: ' + vinsMetName(E.m).toLowerCase() + (VINS_IS_RATIO(E.m) ? '' : E.rate ? ' a day' : ', the month\'s total') + '. Change: ' + w.short + ' ' + vinsBasis(w) + '. Click a row for its breakdown.' + (E.cols.some(c => c.approx) ? ' Older months are put together from whole weeks until the monthly orders are read.' : '');
function vinsCatColour(D, ctx, E) {
  const m = E.m, cats = vinsTab(D, ctx, it => it.cat, m), colours = vinsTab(D, ctx, it => it.color, m).filter(r => r.key !== 'Unknown' && r.s > 0).slice(0, Math.max(4, Math.min(10, Math.floor((vinsW() - 210) / 74)))), at = new Map();
  if (m === 'o') return vinsNone(VINS_NO_ORDERS);
  if (!cats.length || !colours.length) return vinsNone();
  vinsRows(D, ctx, it => it.cat + '\u0001' + it.color).forEach(r => at.set(r.key, vinsMetOf(r.c, m, ctx.adOk, ctx.ssOk)));
  const val = (r, c) => { const v = at.get(r.key + '\u0001' + c.key); return v === undefined ? null : v; }, max = r => Math.max(...colours.map(c => val(r, c) || 0), 1e-9);
  return vinsTbl('catcol', [{ k: 'name', h: 'Category', text: true, cls: 'vins-first', v: r => String(r.key), html: r => vinsNm('cat', r.key, String(r.key)) }].concat(colours.map((c, j) => ({ k: 'c' + j, h: c.key, tip: c.key, cls: 'vins-cc', v: r => val(r, c),
    cell: r => { const v = val(r, c); return `<td class="num vins-hc" style="--h:${vinsTint(v, max(r))}%"${v == null ? '' : vinsTipAttr(`<b>${vinsE(r.key)} · ${vinsE(c.key)}</b><br>${vinsE(vinsMetName(m))} ${vinsMetTxt(m, v)}`)}>${vinsMetCell(m, v, v === undefined || !at.has(r.key + '\u0001' + c.key) ? 'No product in this colour.' : vinsWhyNo(ctx, m))}</td>`; } })),
  [{ k: 'v', h: 'All colours', v: r => r.v, html: r => vinsMetCell(m, r.v, vinsWhyNo(ctx, m)) }]), cats, { row: r => 'sel|' + r.key, on: r => VS.sel.colour === String(r.key), cls: 'vins-heatbox' });
}
function vinsSizes(D, ctx, E) {
  const w = ctx.w, rows = vinsTab(D, ctx, it => it.size, E.m), say = vinsSay(D, ctx, rows, { word: 'size', dim: 'size', m: E.m, fc: E.fc }), grid = VS.stab === 'grid', F = vinsFit(E);
  const tabs = vinsSeg('stab', 'Size study', [['month', 'Size × month'], ['grid', 'Colour × size']], VS.stab);
  return { h: 'Size study.', say: say.text, body: (VS.cat ? '' : '<p class="vins-hint">Sizes mean different things across products — pick a category for like-for-like.</p>')
    + vinsWithBreak(D, ctx, E, 'size', vinsCard('', `<div class="vins-tools">${tabs}${grid ? '' : vinsScale() + vinsMonthsBtn(E, F)}</div>${grid ? vinsSizeGrid(D, ctx, E) : vinsHeat(D, ctx, E, 'size') + `<p class="vins-basis">${vinsE(vinsHeatNote(E, w))}</p>`}`)) };
}
/* Colour × size in one category: sales per cell; a size the catalogue lacks in that colour is marked, the ones the Add-a-size card picks say "+ add". */
function vinsSizeGrid(D, ctx, E) {
  const cat = VS.cat || (vinsRows(D, ctx, it => it.cat).filter(r => r.key !== 'Unknown' && r.s > 0)[0] || {}).key;
  if (!cat) return vinsNone();
  const cell = new Map(), colT = new Map(), sizeT = new Map(), add = (M, k, v) => M.set(k, (M.get(k) || 0) + v);
  ctx.now.by.forEach((c, i) => { const it = D.items[i]; if (!ctx.mask[i] || it.cat !== cat || !c[1]) return; add(cell, it.color + '\u0001' + it.size, c[1]); add(colT, it.color, c[1]); add(sizeT, it.size, c[1]); });
  const big = (M, n) => [...M].sort((a, b) => b[1] - a[1]).slice(0, n).map(x => x[0]), cs = big(colT, 12), zs = big(sizeT, 8);
  if (!cs.length) return vinsNone('Nothing sold in ' + cat + ' in these days.');
  const inCat = new Set(), adds = new Set(), max = Math.max(...cell.values());
  D.has.forEach(k => { const [b, c, color, size] = k.split('|'); if (ctx.brands.includes(b) && c === cat) inCat.add(color + '\u0001' + size); });
  vinsSizeGaps(D, vinsState()).forEach(g => { if (g.cat === cat) adds.add(g.color + '\u0001' + g.size); });
  const td = (c, s) => { const k = c + '\u0001' + s, v = cell.get(k) || 0; return v > 0 ? `<td class="num vins-hc" style="--h:${vinsTint(v, max)}%"${vinsTipAttr(`<b>${vinsE(c)} · ${vinsE(s)}</b><br>Sales ${vinsUsd(v)} · ${vinsPc(v / colT.get(c))} of ${vinsE(c)}`)}>${vinsUsd(v)}</td>`
    : adds.has(k) ? '<td class="num vins-addz" title="Not in the catalogue: the Add a size card suggests it">+ add</td>' : inCat.has(k) ? `<td class="num ui-dim" title="In the catalogue, no sale in these days">$0</td>` : '<td class="num ui-dim" title="Not in the catalogue">·</td>'; };
  return `<div class="vins-tscroll vins-heatbox"><table class="sdx-tbl vins-table" id="vinsT-grid"><thead><tr><th class="vins-first">${vinsE(cat)}</th>${zs.map(s => `<th class="num vins-cc" title="${vinsE(s)}">${vinsE(s)}</th>`).join('')}</tr></thead><tbody>${cs.map(c => `<tr><td class="vins-first">${vinsNm('color', c, c)}</td>${zs.map(s => td(c, s)).join('')}</tr>`).join('')}</tbody></table></div>`
    + `<p class="vins-basis">Total sales in ${vinsE(ctx.w.short)}, the biggest category${VS.cat ? ' chosen' : ' (pick another at the top)'}. · = not in the catalogue. + add = worth adding: a strong size this colour lacks.</p>`;
}

/* ==================================================================================================================
 * 5 · LAUNCH   6 · INVENTORY & FORECAST
 * ================================================================================================================== */
const VINS_LAUNCH_CLS = { Old: 'l1', New: 'l2', Unknown: 'l3' };
function vinsLaunchSec(D, ctx, E) {
  const w = ctx.w, m = E.m === 'o' ? 's' : E.m;
  if (!VS.tagged) return { h: 'Launch.', say: 'Reading when each listing went live…', body: vinsSkeleton('cards') };
  const rows = vinsTab(D, ctx, it => it.launch, m), say = vinsSay(D, ctx, rows, { word: 'launch type', dim: 'launch', m, fc: E.fc }), order = ['Old', 'New', 'Unknown'].filter(k => rows.some(r => r.key === k)), by = new Map(rows.map(r => [r.key, r]));
  const word = { Old: 'Live over ' + PL_NEW_DAYS + ' days', New: 'Live ' + PL_NEW_DAYS + ' days or less', Unknown: 'No launch date known' };
  const line = (r, k, l) => { const v = vinsMetOf(r.c, k, ctx.adOk, ctx.ssOk), p = r.k ? vinsMetOf(r.k, k, ctx.adPOk, ctx.ssPOk) : null; return `<tr><td>${l}</td><td class="num">${k === 'o' ? vinsNa(VINS_NO_ORDERS) : vinsMetCell(k, v, vinsWhyNo(ctx, k))}</td><td class="num vins-mute">${k === 'o' ? vinsNa(VINS_NO_ORDERS) : vinsMetCell(k, p, vinsWhyNo(ctx, k, true))}</td><td class="num">${vinsChip(k === 'o' ? null : vinsChange(v, p), VINS_IS_COST(k), vinsWhyNo(ctx, k, k !== 'o'))}</td></tr>`; };
  const card = k => { const r = by.get(k); return vinsCard(`<i class="vins-k ${VINS_LAUNCH_CLS[k]}"></i>${k === 'Unknown' ? 'Others' : k}`, `<table class="sdx-tbl vins-mini-t"><thead><tr><th></th><th class="num">${vinsE(w.short)}</th><th class="num">${vinsE(w.prevShort || 'Before')}</th><th class="num">Change</th></tr></thead><tbody>${[['s', 'Sales'], ['as', 'Ad sales'], ['sp', 'Ad spend'], ['acos', 'ACoS'], ['tacos', 'TACoS'], ['o', 'Orders']].map(([a, b]) => line(r, a, b)).join('')}</tbody></table><p class="vins-small">${vinsCount(r.n)} ASIN${r.n === 1 ? '' : 's'}</p>`, { sub: word[k], cls: 'vins-lcard' }); };
  const ser = E.ser('launch'), cols = E.cols, v = (k, j) => vinsCell(ser.get(k), j, cols, 's', ctx.brands, true) || 0, tot = j => order.reduce((a, k) => a + v(k, j), 0), legend = `<div class="vins-legend">${order.map(k => `<span><i class="vins-k ${VINS_LAUNCH_CLS[k]}"></i>${k === 'Unknown' ? 'Others' : k}</span>`).join('')}</div>`;
  const max = Math.max(...cols.map((c, j) => tot(j)), 1), every = Math.max(1, Math.ceil(cols.length * 48 / vinsW(vinsHalf()))), lab = (j, t) => ((cols.length - 1 - j) % every ? '&nbsp;' : t);
  const stack = `<div class="vins-stack">${cols.map((c, j) => `<div${vinsTipAttr(`<b>${vinsE(c.long)}</b><br>` + order.map(k => `${k === 'Unknown' ? 'Others' : k} ${vinsUsd(v(k, j))} a day`).join('<br>'))}><span class="vins-st-v">${lab(j, vinsUsd(tot(j)))}</span><span class="vins-st-b" style="height:${(tot(j) / max * 100).toFixed(1)}%">${order.slice().reverse().map(k => `<i class="${VINS_LAUNCH_CLS[k]}" style="flex-grow:${v(k, j).toFixed(2)}"></i>`).join('')}</span><small>${lab(j, vinsE(c.short))}</small></div>`).join('')}</div>`;
  const share = (k, j) => (tot(j) ? v(k, j) / tot(j) : null);
  return { h: 'Launch.', say: order.length === 1 && order[0] === 'Unknown' ? 'No launch date is known for these products, so they are all under Others.' : say.text.replace(/^(Old|New) is /, '$1 listings are '), body: `<div class="vins-three">${order.map(card).join('')}</div><p class="vins-basis">${vinsE(w.short + ' ' + vinsBasis(w))}. The launch date is the one typed in Listing Audit, else the earliest date Amazon opened one of the parent's listings.</p><div class="vins-two${vinsHalf() < 1 ? ' on' : ''}">`
    + vinsCard('Average daily total sales by launch type', legend + (cols.length ? stack : vinsNone())) + vinsCard('Share of total sales', legend + vinsLine({ part: vinsHalf(), h: 210, max: 1, labels: cols.map(c => c.short), series: order.map(k => ({ name: k, cls: VINS_LAUNCH_CLS[k], vals: cols.map((c, j) => share(k, j)) })), fmt: vinsPc, label: 'Share of total sales by launch type',
      tips: cols.map((c, j) => `<b>${vinsE(c.long)}</b><br>` + order.map(k => `${k === 'Unknown' ? 'Others' : k} ${vinsPc(share(k, j))}`).join('<br>')) })) + '</div>' };
}
const VINS_FC_COLS = (D, E, dim) => {
  const one = dim === 'item', it = r => D.items[r.key], stat = Object.fromEntries(VINS_STOCKS.map(x => [x[0], x])), w90 = E.fc.P[90];
  return [{ k: 'name', h: one ? 'Product' : VINS_DIM[dim], text: true, cls: 'vins-first wide', v: r => E.name(dim, r.key), html: r => vinsNm(dim, r.key, E.name(dim, r.key)) + (one ? `<small class="vins-sku">${vinsE(it(r).sku || it(r).asin)}</small>` : `<small class="vins-sku">${vinsCount(r.n)} ASIN${r.n === 1 ? '' : 's'}${r.out ? ' · ' + r.out + ' out' : ''}</small>`), x: r => E.name(dim, r.key), xt: 'text' },
    { k: 'st', h: 'Status', text: true, v: r => VINS_STOCKS.findIndex(x => x[0] === r.st), html: r => `<span class="vins-stat s-${r.st}" title="${vinsE(stat[r.st][2])}">${vinsE(stat[r.st][1])}</span>`, x: r => stat[r.st][1], xt: 'text' },
    { k: 'q', h: 'Inventory', v: r => r.q, html: r => vinsCount(r.q) }, { k: 'l7', h: 'L7', tip: 'Units, the last 7 days', v: r => r.l7, html: r => vinsMetCell('u', r.l7, E.fc.P[7].why) }, { k: 'l14', h: 'L14', tip: 'Units, the last 14 days', v: r => r.l14, html: r => vinsMetCell('u', r.l14, E.fc.P[14].why) },
    { k: 'l30', h: 'L30', tip: 'Units, the last 30 days', v: r => r.l30, html: r => vinsMetCell('u', r.l30, E.fc.P[30].why) }, { k: 'l90', h: 'L90', tip: w90.ok ? 'Units, the last 90 days (' + vinsDates(w90.from, w90.to) + ')' : '', v: r => r.l90, html: r => vinsMetCell('u', r.l90, w90.why) },
    { k: 'rate', h: 'Units/day', v: r => r.rate, html: r => (r.old ? `<span title="Out of stock with no sale in the last 30 days: its 90-day pace">${r.rate.toFixed(1)}*</span>` : r.rate.toFixed(1)) },
    { k: 'cover', h: 'Days cover', v: r => (r.cover === Infinity ? 1e9 : r.cover), html: r => (r.cover === Infinity ? '<span class="ui-dim" title="No sale in these days">no sales</span>' : r.cover == null ? vinsNa('None in stock and not selling.') : vinsCount(Math.round(r.cover))), x: r => (r.cover === Infinity ? null : r.cover) },
    { k: 'need', h: 'Next 30d', tip: 'Units the next 30 days will want at this pace', v: r => r.need, html: r => vinsCount(Math.round(r.need)) }, { k: 'lost', h: 'Lost units', tip: 'Wanted, and not in stock', v: r => r.lost, html: r => vinsCount(Math.round(r.lost)) },
    { k: 'proj', h: 'Projected', tip: 'Sales in the next 30 days with the stock there is', v: r => r.proj, html: r => vinsUsd(r.proj) }, { k: 'lostS', h: 'Lost sales', v: r => r.lostS, html: r => (r.lostS >= 1 ? `<b class="vins-dn">${vinsUsd(r.lostS)}</b>` : '$0') }];
};
// The rows of "Where sales will be lost": the status picked, grouped as chosen
function vinsFcRows(E) {
  const rows = E.fc.rows.filter(r => !VS.stf || r.st === VS.stf), dim = VS.group;
  return dim === 'item' ? rows.slice().sort((a, b) => b.lostS - a.lostS || b.need - a.need) : vinsFcGroup(rows, VINS_KEYS[dim]);
}
const VINS_ST_DAYS = { crit: '&lt; 15 days', low: '&lt; 30 days', over: '&gt; 120 days' };
function vinsStockSec(D, ctx, E) {
  const fc = E.fc, t = fc.tot, F = VINS.fresh, tools = `<div class="vins-tools">${vinsSeg('vel', 'Velocity from', VINS_VELS, VS.vel, k => { const P = fc.P; const n = k === 'mix' ? 30 : +k; return P[n].ok ? '' : P[n].why; })}<span class="vins-grow"></span>`
    + `<button type="button" class="sdx-btn" data-v="fresh"${F && F.busy ? ' disabled' : ''} title="Asks Amazon for the FBA inventory report now (a few minutes); kept only while this page is open">${F && F.busy ? 'Asking Amazon…' : 'Fresh stock from Amazon'}</button></div>`;
  if (!fc.ok || !fc.rows.length) return { h: 'Inventory & forecast.', say: vinsSayStock(D, fc), body: tools + vinsCard('', vinsNone(fc.why || 'No stock record for this choice.')) };
  const stockAt = Object.entries(D.stockAt || {}).map(([b, at]) => VINS_BRAND[b] + ' ' + (pkWhen(at) || 'time unknown')).join(' · ');
  const tile = (l, html, s, cls) => `<div class="sdx-card vins-c vins-kpi${cls || ''}"><div class="sdx-kpi-l">${l}</div>${html}<div class="sdx-kpi-s">${s || ''}</div></div>`, n1 = (v, m) => vinsNum(m || 'u', v);
  const tiles = `<div class="vins-kpis">${tile('Inventory live', n1(t.q), vinsCount(t.n) + ' ASINs')}${tile('Units a day', n1(t.rate), vinsE((VINS_VELS.find(x => x[0] === VS.vel) || [])[1]))}${tile('Next 30 days\' demand', n1(t.need), 'units at this pace')}`
    + tile('Days of cover', t.cover == null || t.cover === Infinity ? `<div class="sdx-kpi-v vins-kv">${vinsNa('No sale in these days.')}</div>` : n1(Math.round(t.cover)), 'all products together') + tile('Projected sales', n1(t.proj, 's'), 'next 30 days, with this stock')
    + tile('Lost units', n1(Math.round(t.lost)), t.short ? `<span class="sdx-delta down">${vinsCount(t.short)} ASIN${t.short === 1 ? '' : 's'} short</span>` : 'none short') + tile('Lost sales', n1(t.lostS, 's'), 'next 30 days') + tile('Out of stock', n1(t.st.out), 'selling ASINs with none') + '</div>';
  const pace = [7, 14, 30, 90].map(n => { const P = fc.P[n]; if (!P.ok) return { n, why: P.why }; let u = 0, s = 0; fc.rows.forEach(r => { const c = P.by.get(r.i); if (c) { u += c[0]; s += c[1]; } }); return { n, u, s, rate: u / n, cover: vinsCover(t.q, u / n), need: u / n * 30 }; });
  const pt = `<div class="vins-tscroll"><table class="sdx-tbl vins-table"><thead><tr><th>Window</th>${['Units', 'Units/day', 'Sales/day', 'Days cover', 'Next 30d', 'Left after'].map(h => `<th class="num">${h}</th>`).join('')}</tr></thead><tbody>${pace.map(p => `<tr><td>Last ${p.n} days</td>${p.why ? `<td class="num" colspan="6">${vinsNa(p.why)}</td>` : `<td class="num">${vinsCount(p.u)}</td><td class="num">${vinsCount(p.rate)}</td><td class="num">${vinsUsd(p.s / p.n)}</td><td class="num">${vinsOk(p.cover) ? vinsCount(Math.round(p.cover)) : vinsNa('No sale in these days.')}</td><td class="num">${vinsCount(Math.round(p.need))}</td><td class="num">${vinsCount(Math.max(0, Math.round(t.q - p.need)))}</td>`}</tr>`).join('')}</tbody></table></div>`;
  const bar = `<div class="vins-sbar" role="img" aria-label="Stock status">${VINS_STOCKS.map(([k, l]) => (t.st[k] ? `<i class="s-${k}" style="flex-grow:${t.st[k]}" title="${l}: ${t.st[k]}"></i>` : '')).join('')}</div><div class="vins-sleg">${VINS_STOCKS.map(([k, l, tip]) => `<button type="button" data-v="stf|${k}" aria-pressed="${VS.stf === k}" title="${vinsE(tip)}. Click: only these in the table."><i class="vins-k s-${k}"></i>${l}${VINS_ST_DAYS[k] ? ' <small>' + VINS_ST_DAYS[k] + '</small>' : ''} <b>${vinsCount(t.st[k])}</b> <span>${vinsPc(t.st[k] / (t.n || 1))}</span></button>`).join('')}</div>`;
  const rows = vinsFcRows(E), csv = '<button type="button" class="sdx-btn" data-v="csv">Download CSV</button>';
  return { h: 'Inventory & forecast.', say: vinsSayStock(D, fc, i => E.name('item', i)), body: tools + tiles + `<div class="vins-two${vinsHalf() < 1 ? ' on' : ''}">${vinsCard('Sales pace by window vs inventory', pt)}${vinsCard('Stock status', bar)}</div>`
    + vinsCard('Where sales will be lost', rows.length ? vinsTbl('lost', VINS_FC_COLS(D, E, VS.group), rows, { csv }) : vinsNone('No product with this status.'), { sub: 'next 30 days', side: vinsPick('group', 'Group by', [['item', 'Child ASIN'], ['par', 'Parent'], ['color', 'Colour'], ['size', 'Size']], VS.group) })
    + `<p class="vins-basis">Stock as of ${vinsE(stockAt || '—')}. At today's pace, with no new stock arriving: Sellora does not count shipments on the way here.${fc.unknown ? ' ' + vinsCount(fc.unknown) + ' selling product' + (fc.unknown === 1 ? ' has' : 's have') + ' no stock record and ' + (fc.unknown === 1 ? 'is' : 'are') + ' left out.' : ''} * = the 90-day pace.</p>` };
}

/* ==================================================================================================================
 * TOOLS: 7 · COMPARE   8 · MATRIX   9 · WEEKLY
 * ================================================================================================================== */
// The periods A and B can be: the bar's two, the quick picks, the last months → [key, words]; vinsPeriodOf(key) → its days
function vinsPeriods(ctx) {
  const w = ctx.w, last = w.X.yest, out = [['now', 'This period · ' + w.short]];
  if (w.prevDays) out.push(['cmp', 'Compared with · ' + w.prevShort]);
  PLR_PICKS.filter(x => x[0] !== 'custom').forEach(([k, t]) => { if (!plrPick(k, w.X.today, last).why) out.push([k, t]); });
  for (let j = 1, ym = last.slice(0, 7); j <= 24; j++) { ym = vinsMonthShift(ym, -1); out.push(['m' + ym, vinsLabel('month', ym)]); }
  return out;
}
function vinsPeriodOf(ctx, k) {
  const w = ctx.w;
  if (k === 'cmp' && w.prevDays) return w.prevDays;
  if (/^m\d{4}-\d{2}$/.test(k)) return [k.slice(1) + '-01', vinsMonthEnd(k.slice(1))];
  const p = PLR_PICKS.some(x => x[0] === k && k !== 'custom') ? plrPick(k, w.X.today, w.X.yest) : null;
  return p && !p.why ? [p.from, p.to] : w.days;
}
const VINS_H2H = [['s', 'Total sales'], ['o', 'Orders'], ['as', 'Ad sales'], ['sp', 'Ad spend'], ['acos', 'ACoS'], ['tacos', 'TACoS'], ['orgSh', 'Organic share'], ['aov', 'Average order value']];
function vinsCompare(D, ctx, E) {
  const w = ctx.w, item = VS.cmode === 'item', dim = VS.cdim, sd = E.plain && !item ? E.sd : undefined;
  let A, B, nA, nB, pick, slope = '', say;
  if (item) {
    const rows = vinsTab(D, ctx, VINS_KEYS[dim], 's').filter(r => r.key !== 'Unknown'), keys = rows.map(r => String(r.key)), list = rows.slice(0, 300).map(r => [String(r.key), E.name(dim, r.key)]);
    const a = keys.includes(VS.ia) ? VS.ia : keys[0], b = keys.includes(VS.ib) && VS.ib !== a ? VS.ib : keys.find(k => k !== a), tot = k => vinsTotals(D, w.X, w.span, ctx.mask.map((x, i) => (x && String(VINS_KEYS[dim](D.items[i])) === k ? 1 : 0)), ctx.brands);
    VS.iaNow = a; VS.ibNow = b;
    if (a == null || b == null) return { h: 'Compare.', say: 'Two items are needed, and this choice has ' + keys.length + '.', body: vinsCmpBar(vinsPick('cdim', 'Compare', ['color', 'fam', 'size', 'sub', 'cat', 'par'].map(k => [k, VINS_DIM[k]]), dim)) + vinsCard('', vinsNone()) };
    A = tot(a); B = tot(b); nA = E.name(dim, a); nB = E.name(dim, b);
    pick = vinsPick('cdim', 'Compare', ['color', 'fam', 'size', 'sub', 'cat', 'par'].map(k => [k, VINS_DIM[k]]), dim) + vinsPick('ia', 'A', list, a) + vinsSwap() + vinsPick('ib', 'B', list, b);
  } else {
    const list = vinsPeriods(ctx), a = list.some(x => x[0] === VS.pa) ? VS.pa : 'now', b = list.some(x => x[0] === VS.pb) ? VS.pb : w.prevDays ? 'cmp' : 'lm', da = vinsPeriodOf(ctx, a), db = vinsPeriodOf(ctx, b), span = d => plrRange(D, w.X, d[0], d[1], { snap: true, scaleTo: plrDays(d[0], d[1]) });
    VS.paNow = a; VS.pbNow = b;
    const sa = span(da), sb = span(db);
    A = vinsTotals(D, w.X, sa, ctx.mask, ctx.brands, sd); B = vinsTotals(D, w.X, sb, ctx.mask, ctx.brands, sd); nA = plrShort(da[0], da[1]); nB = plrShort(db[0], db[1]);
    pick = vinsPick('pa', 'A', list, a) + vinsSwap() + vinsPick('pb', 'B', list, b);
    slope = vinsCard('Rank shift — top 10 colours', sa.ok && sb.ok ? vinsSlope(D, ctx, E, sa, sb, nA, nB) : vinsNone((sa.ok ? sb : sa).why), { sub: 'by daily sales' });
  }
  const per = (t, m) => (t[m] == null || !vinsOk(t[m]) ? null : VINS_IS_RATIO(m) ? t[m] : t[m] / (t.days || 1)), diff = vinsChange(per(A, 's'), per(B, 's'));
  say = vinsOk(diff) ? nA + (item ? ' sells ' + vinsPc(Math.abs(diff)) + (diff < 0 ? ' less' : ' more') + ' a day than ' : ' is ' + (diff < 0 ? 'down ' : 'up ') + vinsPc(Math.abs(diff)) + ' vs ') + nB + ' on daily rate: ' + vinsUsd(per(A, 's')) + ' against ' + vinsUsd(per(B, 's')) + ' a day.' : A.s == null ? nA + ': ' + A.why.s : nB + ': ' + (B.s == null ? B.why.s : 'nothing sold.');
  const row = ([m, l]) => { const a = per(A, m), b = per(B, m), max = Math.max(a || 0, b || 0, 1e-9), one = (v, t, c) => `<div class="vins-hh-b"><span class="vins-bt ${c}"><i style="width:${v == null ? 0 : Math.max(1, Math.max(0, v) / max * 100).toFixed(1)}%"></i></span><b class="num">${vinsMetCell(m, v, vinsTotWhy(t, m === 'orgSh' ? 'org' : m))}</b></div>`;
    return `<div class="vins-hh"><span>${l}${VINS_IS_RATIO(m) ? '' : ' <small>a day</small>'}</span><div>${one(a, A, 'now')}${one(b, B, 'cmp')}</div>${vinsChip(vinsChange(a, b), VINS_IS_COST(m), vinsTotWhy(a == null ? A : B, m === 'orgSh' ? 'org' : m))}</div>`; };
  return { h: 'Compare.', say, body: vinsCmpBar(pick) + vinsCard('Head to head', `<div class="vins-legend"><span><i class="vins-k now"></i>A · ${vinsE(nA)}</span><span><i class="vins-k cmp"></i>B · ${vinsE(nB)}</span></div>${VINS_H2H.map(row).join('')}`, { sub: 'per day' }) + slope };
}
const vinsSwap = () => '<button type="button" class="sdx-btn" data-v="swap" aria-label="Swap A and B" title="Swap A and B">⇄</button>';
const vinsCmpBar = pick => `<div class="vins-tools">${vinsSeg('cmode', 'Compare', [['period', 'Period vs period'], ['item', 'Item vs item']], VS.cmode)}${pick}</div>`;
function vinsSlope(D, ctx, E, sa, sb, nA, nB) {
  const sum = span => { const m = new Map(); vinsSumOf(D, ctx.w.X, span).by.forEach((c, i) => { if (!ctx.mask[i] || !c[1]) return; const k = D.items[i].color; if (k !== 'Unknown') m.set(k, (m.get(k) || 0) + c[1]); }); return new Map([...m].sort((x, y) => y[1] - x[1]).map(([k, v], j) => [k, { r: j + 1, v: v / (span.scaleTo || span.nDays) }])); };
  const a = sum(sa), b = sum(sb), top = [...a].slice(0, 10);
  if (!top.length) return vinsNone();
  const rows = top.some(([k]) => !b.get(k) || b.get(k).r > 10) ? 11 : Math.max(top.length, ...top.map(([k]) => b.get(k).r)), W = vinsW(), H = 32 + 26 * rows, l = Math.min(230, W * 0.32), y = r => 44 + (Math.min(r, 11) - 1) * 26, cut = s => (s.length > 24 ? s.slice(0, 23) + '…' : s);
  let svg = `<text x="${l - 12}" y="18" text-anchor="end" class="vins-mk">${vinsE(nB)}</text><text x="${W - l + 12}" y="18" class="vins-mk">${vinsE(nA)}</text>`;
  const low = [];
  top.forEach(([k, x]) => {
    const p = b.get(k), from = p ? p.r : 11, cls = !p || x.r === p.r ? 'flat' : x.r < p.r ? 'up' : 'dn', tip = vinsTipAttr(`<b>${vinsE(k)}</b><br>${vinsE(nB)}: ${p ? '#' + p.r + ', ' + vinsUsd(p.v) + ' a day' : 'no sale'}<br>${vinsE(nA)}: #${x.r}, ${vinsUsd(x.v)} a day`);
    if (from > 10) low.push(p ? '#' + p.r + ' ' + cut(k) : cut(k) + ' (new)');
    svg += `<g class="vins-sl ${cls}"${tip}><line x1="${l}" x2="${W - l}" y1="${y(from)}" y2="${y(x.r)}"/><circle cx="${l}" cy="${y(from)}" r="4"/><circle cx="${W - l}" cy="${y(x.r)}" r="4"/>${from <= 10 ? `<text x="${l - 12}" y="${y(from) + 4}" text-anchor="end">${vinsE(cut(k))} ${from}</text>` : ''}<text x="${W - l + 12}" y="${y(x.r) + 4}">${x.r} ${vinsE(cut(k))}</text></g>`;
  });
  return `<div class="vins-plot"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="The top 10 colours' places in the two periods">${svg}${low.length ? `<text x="${l - 12}" y="${y(11) + 4}" text-anchor="end">below 10</text>` : ''}</svg></div>${low.length ? `<p class="vins-small">Below the top 10 before: ${vinsE(low.join(' · '))}.</p>` : ''}`;
}
const VINS_VIEWS = [['grow', 'Growth %', 'Each month against the month before, at a daily rate'], ['total', 'Total sales', 'The month\'s total'], ['share', 'Share', 'Of all in view'], ['yoy', 'vs last year', 'Each month against the same month a year earlier, at a daily rate']];
function vinsMatrix(D, ctx, E) {
  const dim = VS.mdim, view = VS.mview, w = ctx.w, m = E.m === 'o' ? 's' : E.m, ratio = VINS_IS_RATIO(m), cost = VINS_IS_COST(m), cols = E.colsAll, ser = E.ser(dim, true), rows = vinsTab(D, ctx, VINS_KEYS[dim], m), F = VS.all.matrix ? cols.length : Math.max(3, Math.min(VINS_MONTHS, Math.floor((vinsW() - (VS.sel.matrix && vinsWide() ? 316 : 0) - 130 - 296) / 58)));
  const say = vinsSay(D, ctx, rows, { word: VINS_DIM[dim].toLowerCase(), dim, m, fc: E.fc }), js = cols.map((c, j) => j).slice(-F), at = (r, j, rate) => (j < 0 ? null : vinsCell(ser.get(r.key), j, cols, m, ctx.brands, rate)), tot = js.reduce((o, j) => { o[j] = rows.reduce((a, r) => a + (at(r, j, false) || 0), 0); return o; }, {});
  const back = view === 'yoy' ? 12 : 1, cell = (r, j) => (view === 'total' ? at(r, j, false) : view === 'share' ? (ratio || !tot[j] ? null : at(r, j, false) / tot[j]) : vinsChange(at(r, j, true), at(r, j - back, true))), total = r => (ratio ? null : js.reduce((a, j) => { const v = at(r, j, false); return v == null ? a : (a || 0) + v; }, null));
  let max = 0;
  if (view === 'total' || view === 'share') rows.forEach(r => js.forEach(j => { const v = view === 'share' ? cell(r, j) : at(r, j, true); if (v > max) max = v; }));
  const td = (r, j) => {
    const v = cell(r, j), c = cols[j], move = view === 'grow' || view === 'yoy', why = view === 'share' && ratio ? 'A rate has no share.' : at(r, j, true) == null ? vinsCellWhy(c, m, ctx.brands) : j - back < 0 ? 'No figures for the ' + (view === 'yoy' ? 'same month last year' : 'month before') + (D.grans.month ? '.' : ' until the monthly orders are read.') : 'Nothing ' + (view === 'yoy' ? 'a year before.' : 'the month before.');
    const st = v == null ? '' : move ? (Math.abs(v) < 0.0005 ? '' : ` style="--h:${Math.round(6 + 26 * Math.min(1, Math.abs(v) / 0.6))}%"`) : ` style="--h:${vinsTint(view === 'share' ? v : at(r, j, true), max)}%"`;
    return `<td class="num vins-hc${move && v != null && Math.abs(v) >= 0.0005 ? ((v > 0) === !cost ? ' up' : ' dn') : ''}"${st}${v == null ? '' : vinsTipAttr(`<b>${vinsE(E.name(dim, r.key))} · ${vinsE(c.long)}</b><br>${vinsE(vinsMetName(m))} ${vinsMetTxt(m, at(r, j, false))}${move ? '<br>' + vinsMove(v) + (view === 'yoy' ? ' vs a year before' : ' vs the month before') : ''}`)}>${v == null ? vinsNa(why) : move ? (Math.abs(v) < 0.0005 ? '' : v > 0 ? '+' : '−') + (Math.abs(v) > 9.99 ? '>999%' : vinsPc(Math.abs(v))) : view === 'share' ? vinsPc(v) : vinsMetTxt(m, v)}</td>`;
  };
  const table = [{ k: 'name', h: VINS_DIM[dim], text: true, cls: 'vins-first', v: r => E.name(dim, r.key), html: r => vinsNm(dim, r.key, E.name(dim, r.key)) }].concat(js.map(j => ({ k: 'm' + cols[j].ym, h: cols[j].short, tip: cols[j].long + (cols[j].sofar ? ' so far' : '') + (cols[j].approx ? '. ' + cols[j].approx : ''), v: r => cell(r, j), cell: r => td(r, j) })),
    [{ k: 'tot', h: 'Total', tip: 'The months shown, added up', v: total, html: r => vinsMetCell(m, total(r), ratio ? 'Rates are not added up.' : vinsWhyNo(ctx, m)) }, { k: 'v', h: 'Current', tip: w.label, v: r => r.v, html: r => vinsMetCell(m, r.v, vinsWhyNo(ctx, m)) },
      { k: 'ch', h: 'Change', tip: w.short + ' ' + vinsBasis(w), v: r => r.ch, html: r => vinsChip(r.ch, cost, vinsWhyNo(ctx, m, true)) }, { k: 'spark', h: 'Trend', html: r => vinsSpark(js.map(j => at(r, j, true)), 'Per day, month by month') }]);
  const more = VS.all.matrix || cols.length > js.length ? `<button type="button" class="sdx-btn" data-v="all">${VS.all.matrix ? 'Show the last ' + VINS_MONTHS + ' months' : 'Show all months'}</button>` : '';
  return { h: 'Matrix.', say: say.text, body: `<div class="vins-tools">${vinsSeg('mdim', 'Rows', ['color', 'fam', 'size', 'sub', 'cat', 'par'].map(k => [k, VINS_DIM[k]]), dim)}</div>` + vinsWithBreak(D, ctx, E, dim, vinsCard('', `<div class="vins-tools">${vinsSeg('mview', 'View', VINS_VIEWS.map(x => (x[0] === 'total' ? ['total', vinsMetName(m), x[2]] : x)), view)}${view === 'grow' || view === 'yoy' ? '<span class="vins-scale"><i class="dn" style="--h:26%"></i> shrank <i class="up" style="--h:26%"></i> grew</span>' : vinsScale()}${more}</div>`
    + (rows.length ? vinsTbl('matrix', table, rows, { row: r => 'sel|' + r.key, on: r => VS.sel.matrix === String(r.key), cls: 'vins-heatbox' }) : vinsNone()) + `<p class="vins-basis">${vinsE((VINS_VIEWS.find(x => x[0] === view) || [])[2])}. Change: ${vinsE(w.short + ' ' + vinsBasis(w))}. Click a row for its breakdown.</p>`)) };
}
function vinsWeekly(D, ctx, E) {
  const keys = plrKeys(D, 'week');
  if (!keys.length) return { h: 'Weekly.', say: 'No complete week yet.', body: vinsCard('', vinsNone('No weekly figures came back from the backend.')) };
  const wk = keys.some(k => k.key === VS.week) ? VS.week : keys[0].key, X = ctx.w.X, yoy = VS.wcmp === 'yoy', prev = yoy ? vinsAdd(wk, -364) : vinsAdd(wk, -7), span = plrRange(D, X, wk, vinsAdd(wk, 6)), cs = plrRange(D, X, prev, vinsAdd(prev, 6)), sd = E.plain ? E.sd : undefined, by = VS.by.weekly;
  const sp = span.ok ? span : plrGridSpan(D, 'week', [wk], { kind: 'week', key: wk, from: wk, to: vinsAdd(wk, 6), label: vinsLabel('week', wk, true) }), A = vinsTotals(D, X, sp, ctx.mask, ctx.brands, sd), B = vinsTotals(D, X, cs, ctx.mask, ctx.brands, sd), short = vinsLabel('week', wk), pshort = vinsLabel('week', prev) + (yoy ? ' ' + prev.slice(0, 4) : '');
  const all = by2 => ctx.brands.every(b => by2[b]), now = vinsSumOf(D, X, sp), was = cs.ok ? vinsSumOf(D, X, cs) : null;
  const c2 = Object.assign({}, ctx, { now, was, adOk: all(now.ad), ssOk: all(now.sess), adPOk: !!was && all(was.ad), ssPOk: !!was && all(was.sess), adWhy: now.adWhy, ssWhy: now.sessWhy, w: Object.assign({}, ctx.w, { short, prevShort: pshort, label: sp.label, nDays: 7, days: [wk, vinsAdd(wk, 6)], prevDays: [prev, vinsAdd(prev, 6)], cmpOk: !!was, none: false, rate: false, why: was ? '' : 'Per product, Sellora keeps 26 weeks: a week a year ago has none (the totals above come from Sales Dashboard).' }) });
  const m = E.m === 'o' ? 's' : E.m, rows = vinsTab(D, c2, VINS_KEYS[by], m), say = vinsSay(D, c2, rows, { word: VINS_DIM[by].toLowerCase(), dim: by, m, fc: E.fc }), ch = vinsChange(A.s, B.s);
  const tile = ([k, l]) => `<div class="sdx-card vins-c vins-kpi"><div class="sdx-kpi-l">${l}</div>${vinsNum(k, A[k], vinsTotWhy(A, k))}<div class="sdx-kpi-s">${vinsChip(vinsChange(A[k], B[k]), VINS_IS_COST(k), vinsTotWhy(B, k))} <span>vs ${vinsOk(B[k]) ? vinsMetTxt(k, B[k]) : vinsE(pshort)}</span></div></div>`;
  const G = D.grans.week, g = vinsGroup(D, G, ctx.mask, () => 'x').get('x'), ps = G.keys.map((k, p) => p).filter(p => !G.thin[p]), K = vinsKnown(G, ctx.brands), mL = ['org', 'o'].includes(m) ? 's' : m, vals = ps.map(p => vinsVal(g, mL, p, K)), jp = p => ps.findIndex(q => G.keys[q] === p), marks = [{ j: jp(wk), cls: 'now', text: vinsMetTxt(mL, vals[jp(wk)]) }];
  if (jp(prev) >= 0) marks.push({ j: jp(prev), cls: 'cmp', text: vinsMetTxt(mL, vals[jp(prev)]) });
  const tools = `<div class="vins-tools">${vinsPick('week', 'Week', keys.map(k => [k.key, k.label]), wk)}${vinsSeg('wcmp', 'Compare with', [['prev', 'Previous week'], ['yoy', 'Same week last year', 'Totals only: per product, 26 weeks are kept']], VS.wcmp)}</div>`;
  return { h: 'Weekly.', say: (vinsOk(ch) ? 'Sales in ' + short + ' are ' + (Math.abs(ch) < 0.0005 ? 'level' : (ch < 0 ? 'down ' : 'up ') + vinsPc(Math.abs(ch))) + ' vs ' + pshort + '. ' : '') + (was ? say.text : ''), body: tools + `<div class="vins-kpis">${[['s', 'Sales'], ['o', 'Orders'], ['ss', 'Sessions'], ['cvr', 'Conversion'], ['aov', 'Average order value'], ['sp', 'Ad spend'], ['acos', 'ACoS'], ['tacos', 'TACoS']].map(tile).join('')}</div>`
    + `<p class="vins-basis">${vinsE(short + ' vs ' + pshort + ' · whole weeks, Sunday to Saturday')}.</p>` + vinsCard('Weekly ' + (mL === 's' ? 'sales' : vinsMetName(mL)), g ? vinsLine({ labels: ps.map(p => vinsShort('week', G.keys[p])), series: [{ name: mL, vals }], area: true, marks, fmt: v => vinsMetTxt(mL, v), label: 'Weekly ' + vinsMetName(mL), tips: ps.map((p, j) => `<b>${vinsE(vinsLabel('week', G.keys[p], true))}</b><br>${vinsE(vinsMetName(mL))} ${vinsMetTxt(mL, vals[j])}`) }) : vinsNone(), { sub: 'the products added up' })
    + vinsCard('What moved week on week', vinsMovedHtml(rows, m, { dim: by, name: k => E.name(by, k), none: c2.w.why || 'Nothing moved.' }), { sub: vinsMetName(m) + ' · vs ' + pshort + ' · total', side: vinsPick('by.weekly', 'Group by', ['color', 'size', 'sub', 'cat', 'par'].map(k => [k, VINS_DIM[k]]), by) }) };
}

/* ---------- reading, nothing to show, what is missing ---------- */
function vinsSkeleton(kind) {
  return `<div class="vins-skel" aria-busy="true" aria-label="Reading the figures">${kind === 'table' ? '' : '<div class="vins-skel-row"><i></i><i></i><i></i><i></i></div>'}<div class="vins-skel-big"></div></div>`;
}
const VINS_DRAW = { overview: vinsOverview, drilldown: vinsDrill, colour: vinsColour, size: vinsSizes, launch: vinsLaunchSec, inventory: vinsStockSec, compare: vinsCompare, matrix: vinsMatrix, weekly: vinsWeekly };
