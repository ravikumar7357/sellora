/* ================= SALES · PARENT LISTING REVIEW — THE SIDE PANEL (28 Nov 2026; for any period since 21 Dec 2026) =================
 * Screen: Sales → Analyse → Parent Listing Review. The figures, the table and the bar are sales/parent-listing-review.js (on
 * sales/plr-calc.js); the summary strip and Week by week are sales/plr-wbw.js. This file draws:
 *   · a row click opens a SIDE PANEL: photo, name, the action + "+ Task", the parent's weeks (sales bars, ad spend line, the period's
 *     weeks highlighted), stock and days of cover (the Forecast's when it is loaded), the rank as Amazon writes it, its sizes for the
 *     period, links to Listing Health · BSR Audit · Sales Alerts, and the parent card ("All figures");
 *   · the Sales Alerts drop of each parent in the period (plrxMark), shown in the panel.
 * (21 Dec 2026, Vansh: the story line, the KPI strip and the five action cards above the table are gone: the summary strip of
 * sales/plr-wbw.js takes their place. Each row's action badge stays.) READ-ONLY.
 * ECharts via the Sales Dashboard's loader (sdcLoadCharts), a plain bar list without it; ✨ off = no animation. Names plrx / PLRX.
 * Tests: tests/plr-test.js. */

// The Action Tracker quick pick (TK_PICKS) a "+ Task" starts on, per action.
const PLRX_PICK = { 'Restock — out': 'stock', 'Restock — low': 'stock', 'Traffic drop': 'ads', 'Fix the page': 'listing', 'Cut spend': 'ads', 'Spend too high': 'ads', 'Add budget': 'ads', Overstocked: 'price' };
const PLRX = { panel: '', chart: null, info: null };
const plrxEsc = s => String(s == null ? '' : s).replace(/[<>&"]/g, ch => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[ch]));
const PLRX_NUM = new Intl.NumberFormat('en-US');
const plrxMoney = v => (v == null ? '—' : (v < 0 ? '−' : '') + '$' + PLRX_NUM.format(Math.round(Math.abs(v))));
const plrxEl = id => (typeof document !== 'undefined' && document.getElementById ? document.getElementById(id) : null);

/* ----- Sales Alerts: its confirmed drops, from its ONE result (alFor, sales-alerts.js). Read-only: when it is not loaded yet, its own
 *   loader (alLoad) is started once. ----- */
const PLRX_AL_SEV = { critical: '🔴 Critical', important: '🟠 Important', watch: '🟡 Watch' };
/** Mark each row with the Sales Alerts drop of its parent whose days touch the period from..to (row.al = { sev, drop, atRisk, from, to },
 *  else null) and say how Sales Alerts stands: PLRX.alState 'ok' | 'loading' | 'none' (not loaded / not allowed / failed). */
function plrxMark(rows, from, to) {
  rows.forEach(r => { r.al = null; });
  PLRX.alState = 'none';
  if (typeof AL === 'undefined' || typeof alFor !== 'function') return;
  if (!AL.data || typeof VI === 'undefined' || !VI.data) {
    if (!PLRX.alAsked && typeof alLoad === 'function' && (typeof alMay !== 'function' || alMay('salert'))) {
      PLRX.alAsked = true;
      PLRX.alBusy = true;
      let job;
      try { job = alLoad(); } catch (e) { job = null; }
      Promise.resolve(job).catch(() => null).then(() => {
        PLRX.alBusy = false;
        const pane = plrxEl('panePlaudit');
        if (typeof PLR !== 'undefined') PLR.dec = '';
        if (typeof renderPlaudit === 'function' && (!pane || !pane.classList || !pane.classList.contains('hide'))) renderPlaudit();
      });
    }
    if (PLRX.alBusy) PLRX.alState = 'loading';
    return;
  }
  if (!from) return;
  const end = to || from;
  const by = {};
  [...new Set(rows.map(r => r.brand))].forEach(b => {
    let res = null;
    try { res = alFor(b); } catch (e) { res = null; }
    if (!res || !res.ok) return;
    PLRX.alState = 'ok';
    res.alerts.forEach(a => { if (PLRX_AL_SEV[a.sev] && a.from <= end && a.to >= from && !by[a.key]) by[a.key] = a; });
  });
  rows.forEach(r => { const a = by[r.brand + '|' + r.parent]; if (a) r.al = { sev: a.sev, drop: a.drop, atRisk: a.atRisk, from: a.from, to: a.to }; });
}
const plrxAlTxt = al => `${PLRX_AL_SEV[al.sev]} −${Math.round(al.drop)}%`;
// Days of stock for the cards: 0 when out of stock, else the row's (stock ÷ the period's units a day); unknown or "no sales" → null
const plrxDays = row => (row.q === 0 ? 0 : row.dos == null || row.dos === Infinity ? null : row.dos);
/** Called by renderPlaudit after the table: keeps the period for the panel, the search note under the table, the open panel. */
function plrxAfter(info) {
  if (!PLRX.topped) { PLRX.topped = true; if (typeof requestAnimationFrame === 'function') requestAnimationFrame(plrxTop); }
  PLRX.info = info || null;
  PLRX.lastAll = (info && info.every) || [];
  // under the table: a search sets the Action filter aside
  const more = plrxEl('plMore');
  if (more) {
    const q = plrxEl('plFilter') ? String(plrxEl('plFilter').value || '').trim() : '';
    const act = plrxEl('plAct') ? plrxEl('plAct').value : 'ALL';
    more.innerHTML = q && act !== 'ALL' ? '<span class="muted">Searching every parent — the Action filter is set aside while you search</span>' : '';
  }
  if (PLRX.panel) plrxPanelDraw();
}
// ✨ on and no reduced motion: the panel's chart animates
const plrxFx = () => {
  let on = typeof sdcFxSaved === 'function' ? sdcFxSaved() : true;
  try { if (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches) on = false; } catch (e) { /* as saved */ }
  return on;
};

/* ----- one parent: the side panel ----- */
const plrxRowOf = key => ((typeof PLR !== 'undefined' && PLR.M && PLR.M.rows) || []).find(r => r.key === key) || ((PLRX.lastAll || []).find(r => r.key === key)) || null;
// The menu bar's height: the sticky toolbar and the panel start under it.
function plrxTop() {
  try {
    const top = (typeof navTopH === 'function' ? navTopH() : 0);
    const pane = plrxEl('panePlaudit');
    if (pane && pane.style) pane.style.setProperty('--plrx-top', top + 'px');
  } catch (e) { /* no layout */ }
}
function plrxPanelOpen(key) {
  PLRX.panel = key;
  plrxTop();
  document.querySelectorAll('#plTable tr.is-picked').forEach(tr => tr.classList.remove('is-picked'));
  document.querySelectorAll(`#plTable tr[data-pl-row="${CSS.escape(key)}"]`).forEach(tr => tr.classList.add('is-picked'));
  plrxPanelDraw();
  const x = plrxEl('plrxPanel') && plrxEl('plrxPanel').querySelector && plrxEl('plrxPanel').querySelector('[data-plrx="close"]');
  if (x && x.focus) x.focus();
}
function plrxPanelClose() {
  const was = PLRX.panel;
  PLRX.panel = '';
  if (PLRX.chart) { try { PLRX.chart.dispose(); } catch (e) { /* gone */ } PLRX.chart = null; }
  const box = plrxEl('plrxPanel');
  if (box) { box.hidden = true; box.innerHTML = ''; }
  document.querySelectorAll('#plTable tr.is-picked').forEach(tr => tr.classList.remove('is-picked'));
  const tr = was && document.querySelector(`#plTable tr[data-pl-row="${CSS.escape(was)}"]`);
  if (tr && tr.focus) tr.focus();
}
// The rank as Amazon writes it, with its move since the stored week before: "#3,100 in Tablecloths ▲".
function plrxRank(brand, parent) {
  if (typeof BSR === 'undefined' || typeof allWeeks !== 'function') return '';
  const weeks = allWeeks();
  const a = weeks[weeks.length - 1], b = weeks[weeks.length - 2];
  const ea = ((BSR[brand] || {})[a] || {})[parent], eb = b ? ((BSR[brand] || {})[b] || {})[parent] : null;
  if (!ea) return '<span class="muted">No rank in the latest snapshot</span>';
  const sub = ea.sub > 0;
  const now = sub ? ea.sub : ea.rank, was = eb ? (sub ? eb.sub : eb.rank) : 0;
  const mv = was > 0 && typeof bsrMove === 'function' ? bsrMove(now, was, sub ? 'sub' : 'main') : null;
  const arrow = mv === 'better' ? '<span class="plrx-d is-up" title="Lower rank number = better on Amazon">▲</span>' : mv === 'worse' ? '<span class="plrx-d is-down" title="Lower rank number = better on Amazon">▼</span>' : '';
  return `<b>#${PLRX_NUM.format(now)}</b> in ${plrxEsc((sub ? ea.subCat : ea.cat) || 'its category')} ${arrow}`
    + (sub && ea.rank ? `<small class="muted">#${PLRX_NUM.format(ea.rank)} in ${plrxEsc(ea.cat || '')}</small>` : '');
}
/** The parent's last 8 complete weeks up to the period's end (Variation Insights' weekly figures): [{ w, label, sales, spend, on }]. */
function plrxChartData(row) {
  const D = typeof PLR !== 'undefined' ? PLR.D : null, span = PLRX.info && PLRX.info.span;
  const G = D && D.grans && D.grans.week;
  if (!G || !row) return [];
  const end = span && span.ok ? span.to : '9999';
  const ps = [];
  for (let p = G.keys.length - 1; p >= 0 && ps.length < 8; p--) if (!G.thin[p] && G.keys[p] <= end) ps.unshift(p);
  const items = new Set(row.kids.map(k => k.item).filter(i => i >= 0)), at = new Map(ps.map((p, j) => [p, j]));
  const pts = ps.map(p => ({ w: G.keys[p], label: vinsLabel('week', G.keys[p]), sales: 0, spend: (G.adBy[row.brand] || [])[p] ? 0 : null, on: !!(span && span.ok && G.keys[p] >= span.from && vinsAdd(G.keys[p], 6) <= span.to) }));
  const f = G.f;
  for (let r = 0; r < f.n; r++) {
    if (!items.has(f.i[r]) || !at.has(f.p[r])) continue;
    const pt = pts[at.get(f.p[r])];
    pt.sales += f.s[r];
    if (pt.spend != null) pt.spend += f.sp[r];
  }
  return pts;
}
function plrxPanelDraw() {
  const box = plrxEl('plrxPanel');
  const row = plrxRowOf(PLRX.panel);
  if (!box || !row) return;
  const span = PLRX.info && PLRX.info.span, label = span && span.ok ? span.label : '';
  const kidRows = row.kids.slice().sort((a, b) => b.s - a.s).map(k => `<tr><td><span class="plrx-fn">${plrxEsc([k.size !== 'Unknown' ? k.size : '', k.color !== 'Unknown' ? k.color : ''].filter(Boolean).join(' · ') || k.sku || k.asin)}</span><small>${plrxEsc(k.sku || k.asin)}</small></td>`
    + `<td class="num">${plrxMoney(k.s || 0)}</td><td class="num">${k.q == null ? '<span class="muted">—</span>' : PLRX_NUM.format(k.q)}</td><td class="num">${k.sp == null ? '<span class="muted">—</span>' : plrxMoney(k.sp)}</td></tr>`).join('');
  // stock and days of cover: the Forecast's when it is loaded, else this page's (the period's rate)
  let cover = '';
  try {
    const f = typeof FO !== 'undefined' && FO.data && typeof foFor === 'function' ? foFor(row.brand) : null;
    const fam = f && f.ok ? (f.fams || []).find(x => x.parent === row.parent) : null;
    if (fam && fam.cover && fam.cover.likely != null) cover = `about ${PLRX_NUM.format(fam.cover.likely)} days of cover (Forecast)`;
  } catch (e) { cover = ''; }
  if (!cover) { const d = plrxDays(row); cover = d == null ? 'days of cover not known (no sales in the period)' : `about ${Math.round(d)} days of cover at the period's rate`; }
  const task = typeof tkBtnHtml === 'function' ? tkBtnHtml({ src: 'plr', brand: row.brand, key: row.key, parent: row.parent, name: row.title || row.parent, problem: `${row.action}: ${row.why || ''}`, kind: 'plr', ref: 'plr|' + row.brand + '|' + row.parent, pick: PLRX_PICK[row.action] || 'other' }, 'plrx-btn', '+ Task') : '';
  box.innerHTML = `<header class="plrx-ph">${row.img ? `<img src="${plrxEsc(typeof plThumb === 'function' ? plThumb(row.img) : row.img)}" alt="" class="plrx-img">` : '<div class="plrx-img plrx-noimg">no photo</div>'}`
    + `<div class="plrx-ph-t"><h2>${plrxEsc(row.title || row.parent)}</h2><p>${plrxEsc(typeof BRAND_NAME !== 'undefined' ? BRAND_NAME[row.brand] || row.brand : row.brand)} · ${plrxEsc(row.parent)}</p></div>`
    + `<button type="button" class="plrx-x" data-plrx="close" aria-label="Close (Esc)">✕</button></header>`
    + `<div class="plrx-pb"><p class="plrx-act">${typeof PL_ACT_TAG !== 'undefined' && PL_ACT_TAG[row.action] ? PL_ACT_TAG[row.action] : plrxEsc(row.action)} ${plrxEsc(row.why || '')}</p>` + (row.al ? `<p class="plrx-act plrx-alline">📉 Sales Alerts: <b>${plrxEsc(plrxAlTxt(row.al))}</b> — sales down ${Math.round(row.al.drop)}% from ${plrxEsc(row.al.from)} to ${plrxEsc(row.al.to)}</p>` : '')
    + `<div class="plrx-btns">${task}<button type="button" class="ghost plrx-btn" data-plrx="card">All figures</button></div>`
    + `<h3 class="plrx-h3">Week by week</h3><div class="plrx-chart" id="plrxChart" role="img" aria-label="Weekly sales (bars) and ad spend (line), the period's weeks highlighted"></div>`
    + `<div class="plrx-grid"><div><h3 class="plrx-h3">Stock</h3><p><b>${row.q == null ? '—' : PLRX_NUM.format(row.q)}</b> at Amazon · ${plrxEsc(cover)}</p></div>`
    + `<div><h3 class="plrx-h3">Rank</h3><p class="plrx-rank">${plrxRank(row.brand, row.parent)}</p></div></div>`
    + `<h3 class="plrx-h3">Sizes — ${plrxEsc(label)}</h3>${row.kids.length ? `<div class="plrx-tw"><table class="plrx-kids"><thead><tr><th scope="col">Size / SKU</th><th scope="col" class="num">Sales</th><th scope="col" class="num">Stock</th><th scope="col" class="num">Ad spend</th></tr></thead><tbody>${kidRows}</tbody></table></div>` : '<p class="muted">No sizes known.</p>'}`
    + `<div class="plrx-btns"><button type="button" class="ghost plrx-btn" data-plrx-go="health">Open in Listing Health</button><button type="button" class="ghost plrx-btn" data-plrx-go="bsr">BSR Audit</button><button type="button" class="ghost plrx-btn" data-plrx-go="salert">Sales Alerts</button></div></div>`;
  box.hidden = false;
  plrxChart(row);
}
function plrxChart(row) {
  const el = plrxEl('plrxChart');
  if (!el) return;
  const pts = plrxChartData(row);
  const plain = () => {
    const max = Math.max(1, ...pts.map(p => p.sales));
    el.innerHTML = pts.length ? `<ol class="plrx-plain">${pts.map(p => `<li class="${p.on ? 'is-last' : ''}"><span>${plrxEsc(p.label)}</span><i style="width:${Math.round(p.sales / max * 100)}%"></i><b>${plrxMoney(p.sales)}</b></li>`).join('')}</ol>` : '<p class="muted">No weekly figures.</p>';
  };
  const load = typeof sdcLoadCharts === 'function' ? sdcLoadCharts() : Promise.resolve(!!(typeof window !== 'undefined' && window.echarts));
  Promise.resolve(load).then(ok => {
    if (!ok || !pts.length || typeof window === 'undefined' || !window.echarts || !el.isConnected || PLRX.panel !== row.key) { if (el.isConnected !== false && !el.firstChild) plain(); return; }
    const css = n => getComputedStyle(plrxEl('plrxPanel') || document.documentElement).getPropertyValue(n).trim();
    const c = { ink: css('--ink'), muted: css('--muted'), line: css('--card-line'), card: css('--card'), brand: css('--brand'), warn: css('--warn') };   // tokens: styles.css, light and dark
    try {
      if (PLRX.chart) { try { PLRX.chart.dispose(); } catch (e) { /* gone */ } }
      el.innerHTML = '';
      const ch = PLRX.chart = window.echarts.init(el, null, { renderer: 'svg' });
      ch.setOption({
        animation: plrxFx(), grid: { left: 8, right: 8, top: 28, bottom: 4, containLabel: true },
        legend: { top: 0, data: ['Sales', 'Ad spend'], textStyle: { color: c.muted, fontSize: 11 }, itemWidth: 12, itemHeight: 8 },
        tooltip: { trigger: 'axis', backgroundColor: c.card, borderColor: c.line, textStyle: { color: c.ink, fontSize: 12 }, valueFormatter: v => (v == null ? '—' : plrxMoney(v)) },
        xAxis: { type: 'category', data: pts.map(p => p.label), axisLabel: { color: c.muted, fontSize: 10 }, axisLine: { lineStyle: { color: c.line } }, axisTick: { show: false } },
        yAxis: { type: 'value', axisLabel: { color: c.muted, fontSize: 10, formatter: v => plrxMoney(v) }, splitLine: { lineStyle: { color: c.line } } },
        series: [
          { type: 'bar', name: 'Sales', data: pts.map(p => ({ value: p.sales, itemStyle: { color: c.brand, opacity: p.on ? 1 : 0.38, borderRadius: [4, 4, 0, 0] } })), barMaxWidth: 26 },
          { type: 'line', name: 'Ad spend', data: pts.map(p => p.spend), connectNulls: false, symbolSize: 6, lineStyle: { color: c.warn, width: 2 }, itemStyle: { color: c.warn } },
        ],
      });
    } catch (e) { plain(); }
  });
}
if (typeof document !== 'undefined' && document.addEventListener) {
  document.addEventListener('click', e => {
    const on = s => (e.target && e.target.closest ? e.target.closest(s) : null);
    const panel = plrxEl('plrxPanel');
    if (PLRX.panel && panel && !panel.hidden && !on('#plrxPanel') && !on('#plTable tr[data-pl-row]') && !on('#tkF, .tk-dlg, [data-tk-new], #plCardModal')) plrxPanelClose();
    if (!on('#panePlaudit')) return;
    const b = on('[data-plrx], [data-plrx-go]');
    if (!b || on('[data-tk-new]')) return;
    const d = b.dataset;
    if (d.plrx === 'close') return plrxPanelClose();
    if (d.plrx === 'card') { const row = plrxRowOf(PLRX.panel); if (row && typeof plCardOpen === 'function') plCardOpen(row.parent); return undefined; }
    if (d.plrxGo) {
      const row = plrxRowOf(PLRX.panel);
      if (!row) return undefined;
      if (d.plrxGo === 'salert') { if (typeof AL !== 'undefined') AL.brand = row.brand; if (typeof showTab === 'function') showTab('salert'); return undefined; }
      if (d.plrxGo === 'bsr') { if (typeof BSX !== 'undefined') BSX.q = row.title || row.parent; if (typeof showTab === 'function') showTab('bsr'); return undefined; }
      if (typeof showTab === 'function') showTab('health');
      setTimeout(() => { if (typeof hFocusOpen === 'function') hFocusOpen(row.brand, row.parent); }, 300);
    }
    return undefined;
  });
  // Esc closes the panel — unless the parent card or a task form is open over it (that closes first). Capture: before their handlers.
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || !PLRX.panel) return;
    const card = plrxEl('plCardModal');
    if (card && !card.classList.contains('hide')) return;
    if (typeof TK !== 'undefined' && TK.form) return;
    plrxPanelClose();
  }, true);
  if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('resize', () => { if (PLRX.chart) { try { PLRX.chart.resize(); } catch (e) { /* gone */ } } });
  // light / dark: the open panel's chart is drawn again in the new colours
  if (typeof MutationObserver === 'function') new MutationObserver(() => { if (PLRX.panel && PLRX.chart) setTimeout(plrxPanelDraw, 30); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
}
