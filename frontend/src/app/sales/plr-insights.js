/* ================= SALES · PARENT LISTING REVIEW — THE STORY, THE CARDS, THE SIDE PANEL (28 Nov 2026; for any period since 21 Dec 2026) =================
 * Screen: Sales → Analyse → Parent Listing Review. The figures, the table and the bar are sales/parent-listing-review.js (on
 * sales/plr-calc.js). This file draws, for the period and comparison chosen:
 *   · a STORY LINE from the plAction counts ("Dec 13–19, 2026: 8 parents need stock, 5 lost traffic, 3 spend too much on ads; 120 are
 *     healthy. Biggest worry: Stripe Tablecloth (−38% against the 6-week average, 9 days of stock).");
 *   · a KPI STRIP: Sales and Ad spend against the comparison, parents with under 30 days of stock, parents ranking worse (the BSR
 *     snapshots: the newest week against the one before, bsr-audit.js bsrMove);
 *   · ACTION CARDS — the plAction names grouped: 📦 Restock · 👀 Low traffic · 💸 Ad spend high · 📉 Sales down · ✅ Healthy; each with
 *     its count and top 3 parents by money at stake; a click filters the table, again = all;
 *   · a row click opens a SIDE PANEL: photo, name, the action + "+ Task", the parent's weeks (sales bars, ad spend line, the period's
 *     weeks highlighted), stock and days of cover (the Forecast's when it is loaded), the rank as Amazon writes it, its sizes for the
 *     period, links to Listing Health · BSR Audit · Sales Alerts, and the parent card ("All figures").
 * The insights read every parent of the brand and listing type for the period (before the action / card / search filters). READ-ONLY.
 * ECharts via the Sales Dashboard's loader (sdcLoadCharts), a plain bar list without it; ✨ off = no animation. Names plrx / PLRX.
 * Tests: tests/plr-test.js. */

const PLRX_M = { lowDays: 30 };
// The cards: the existing plAction names, grouped (no new rule).
const PLRX_CARDS = [
  { k: 'stock', e: '📦', t: 'Restock', acts: ['Restock — out', 'Restock — low'], say: n => `${n} parent${n === 1 ? '' : 's'} need${n === 1 ? 's' : ''} stock` },
  { k: 'traffic', e: '👀', t: 'Low traffic', acts: ['Traffic drop', 'Fix the page'], say: n => `${n} lost traffic` },
  { k: 'spend', e: '💸', t: 'Ad spend high', acts: ['Cut spend', 'Spend too high'], say: n => `${n} spend too much on ads` },
  { k: 'down', e: '📉', t: 'Sales down', acts: ['Overstocked'], say: n => `${n} ${n === 1 ? 'has' : 'have'} sales down` },
  { k: 'ok', e: '✅', t: 'Healthy', acts: ['Steady', 'New — watch', 'Add budget'], say: n => `${n} ${n === 1 ? 'is' : 'are'} healthy` },
];
// The Action Tracker quick pick (TK_PICKS) a "+ Task" starts on, per action.
const PLRX_PICK = { 'Restock — out': 'stock', 'Restock — low': 'stock', 'Traffic drop': 'ads', 'Fix the page': 'listing', 'Cut spend': 'ads', 'Spend too high': 'ads', 'Add budget': 'ads', Overstocked: 'price' };
const PLRX = { card: '', panel: '', chart: null, shell: false, info: null };
const plrxEsc = s => String(s == null ? '' : s).replace(/[<>&"]/g, ch => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[ch]));
const PLRX_NUM = new Intl.NumberFormat('en-US');
const plrxMoney = v => (v == null ? '—' : (v < 0 ? '−' : '') + '$' + PLRX_NUM.format(Math.round(Math.abs(v))));
const plrxEl = id => (typeof document !== 'undefined' && document.getElementById ? document.getElementById(id) : null);
/** A parent's card: its action's card — but a parent Sales Alerts confirms as a drop in the period (row.al, plrxMark) is 📉 Sales down,
 *  never ✅ Healthy. (A stock / traffic / spend problem keeps its own card: one card per parent, as plAction asks stock first.) */
function plrxCardOf(row) {
  const c = PLRX_CARDS.find(x => x.acts.includes(row.action)) || PLRX_CARDS[4];
  return c.k === 'ok' && row.al ? PLRX_CARDS[3] : c;
}
/** Money at stake for a parent, for its card's top 3: the comparison's sales for stock, a lost period (comparison − now) for traffic
 *  and sales down (Sales Alerts' $ at risk when it is a confirmed drop), the ad spend for spend, the sales for healthy. */
function plrxStake(row) {
  const k = plrxCardOf(row).k;
  if (k === 'stock') return row.sC || row.s || 0;
  if (k === 'spend') return row.sp || 0;
  if (k === 'down' && row.al && row.al.atRisk > 0) return row.al.atRisk;
  if (k === 'traffic' || k === 'down') return Math.max(0, (row.sC || 0) - (row.s || 0));
  return row.s || 0;
}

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
/** The insights of a set of rows (every parent for the brand, type and period): { cards: [{ k, n, top3 }], kpi, story }. Pure.
 *  ctx: { label (the period), cmpWord ('the 6-week average'), cmpOk, worse } */
function plrxModel(rows, ctx) {
  const c = ctx || {};
  const cards = PLRX_CARDS.map(card => {
    const list = rows.filter(r => plrxCardOf(r).k === card.k);
    return Object.assign({}, card, { n: list.length, top3: list.slice().sort((a, b) => plrxStake(b) - plrxStake(a)).slice(0, 3).map(r => ({ key: r.brand + '|' + r.parent, title: r.title || r.parent, stake: plrxStake(r), action: r.action, why: r.why, al: r.al || null })) });
  });
  const sum = k => rows.reduce((t, r) => t + (r[k] || 0), 0), any = k => rows.some(r => r[k] != null);
  const kpi = { s: sum('s'), sC: c.cmpOk ? sum('sC') : null, sp: any('sp') ? sum('sp') : null, spC: c.cmpOk && any('spC') ? sum('spC') : null,
    low: rows.filter(r => { const d = plrxDays(r); return d != null && d < PLRX_M.lowDays && (r.u > 0 || (r.q === 0 && r.s > 0)); }).length,
    worse: c.worse == null ? null : c.worse, n: rows.length };
  // the story: the counts, then the biggest worry (the problem parent with the most money at stake)
  const by = k => cards.find(x => x.k === k).n;
  const parts = ['stock', 'traffic', 'spend', 'down'].filter(k => by(k)).map(k => PLRX_CARDS.find(x => x.k === k).say(by(k)));
  const okN = by('ok');
  const head = c.label ? `${c.label}:` : 'This period:';
  let story = !rows.length ? `${head} no parent to look at.` : parts.length ? `${head} ${parts.join(', ')}${okN ? `; ${PLRX_CARDS[4].say(okN)}` : ''}.` : `${head} all ${okN} parents are healthy.`;
  const worry = rows.filter(r => plrxCardOf(r).k !== 'ok').sort((a, b) => plrxStake(b) - plrxStake(a))[0];
  if (worry) {
    const bits = [];
    if (worry.ch != null) bits.push(`${worry.ch < 0 ? '−' : '+'}${Math.round(Math.abs(worry.ch) * 100)}% against ${c.cmpWord || 'the comparison'}`);
    if (worry.al) bits.push(`Sales Alerts ${plrxAlTxt(worry.al)}`);
    const d = plrxDays(worry);
    if (d != null) bits.push(`${Math.round(d)} day${Math.round(d) === 1 ? '' : 's'} of stock`);
    story += ` Biggest worry: ${worry.title || worry.parent}${bits.length ? ` (${bits.join(', ')})` : ''}.`;
  }
  return { cards, kpi, story };
}
/** The card filter, on the table's rows (never while searching — a search looks through every parent). */
function plrxFilter(rows) {
  if (!PLRX.card) return rows;
  return PLRX_CARDS.some(c => c.k === PLRX.card) ? rows.filter(r => plrxCardOf(r).k === PLRX.card) : rows;
}

/* ----- drawing ----- */
const plrxFx = () => {
  let on = typeof sdcFxSaved === 'function' ? sdcFxSaved() : true;
  try { if (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches) on = false; } catch (e) { /* as saved */ }
  return on;
};
/** The frame above the table (skeletons until the rows are worked out). */
function plrxShell() {
  const el = plrxEl('plIns');
  if (!el || PLRX.shell) return;
  PLRX.shell = true;
  el.innerHTML = '<p class="plrx-story" id="plrxStory"><span class="plrx-sk plrx-sk-line"></span></p><div class="plrx-kpis" id="plrxKpis"><i class="plrx-sk"></i><i class="plrx-sk"></i><i class="plrx-sk"></i><i class="plrx-sk"></i></div>'
    + '<div class="plrx-cards" id="plrxCards" role="group" aria-label="What to do — click a card to show only its parents"><i class="plrx-sk"></i><i class="plrx-sk"></i><i class="plrx-sk"></i><i class="plrx-sk"></i><i class="plrx-sk"></i></div>';
}
/** Called by renderPlaudit after the table: the story, the KPIs, the cards, the card / search note, the panel. */
function plrxAfter(info) {
  if (!plrxEl('plrxStory')) { PLRX.shell = false; }
  plrxShell();
  if (!PLRX.topped) { PLRX.topped = true; if (typeof requestAnimationFrame === 'function') requestAnimationFrame(plrxTop); }
  PLRX.info = info || null;
  const all = (info && info.every) || [];
  PLRX.lastAll = all;
  const span = info && info.span, c = info && info.cmpSpan;
  const cmpOk = !!(c && c.ok), cmpWord = cmpOk ? (c.avg ? 'the 6-week average' : c.label) : '';
  const m = plrxModel(all, { label: span && span.ok ? span.label : '', cmpWord, cmpOk, worse: plrxWorse(all) });
  PLRX.model = m;
  const story = plrxEl('plrxStory');
  if (story) story.textContent = span && span.ok ? m.story : (span && span.why) || '';
  const k = m.kpi;
  const ch = (a, b, ad) => (a == null || !(b > 0) ? '' : `<span class="plrx-d is-${a >= b ? (ad ? 'amber' : 'up') : 'down'}">${a >= b ? '▲' : '▼'} ${Math.round(Math.abs(a - b) / b * 100)}%</span>`);
  const vs = (a, b, ad) => (!c || c.none ? 'no comparison chosen' : !cmpOk ? 'no comparison: ' + c.why : b == null ? 'no figure for ' + c.label : `${ch(a, b, ad)} vs ${plrxMoney(b)} (${plrxEsc(c.avg ? '6-week average' : c.label)})`);
  const kp = plrxEl('plrxKpis');
  const lbl = span && span.ok ? span.label : 'this period';
  if (kp) kp.innerHTML = `<div class="plrx-kpi"><span>Sales · ${plrxEsc(lbl)}</span><b>${plrxMoney(k.s)}</b><small>${vs(k.s, k.sC)}</small></div>`
    + `<div class="plrx-kpi"><span>Ad spend · ${plrxEsc(lbl)}</span><b>${plrxMoney(k.sp)}</b><small>${k.sp == null ? plrxEsc((info && info.model && info.model.adWhy) || 'no ad figures for this period') : vs(k.sp, k.spC, true)}</small></div>`
    + `<div class="plrx-kpi${k.low ? ' is-bad' : ''}"><span>Under ${PLRX_M.lowDays} days of stock</span><b>${PLRX_NUM.format(k.low)}</b><small>parents (at the period's rate)</small></div>`
    + `<div class="plrx-kpi"><span>Ranking worse</span><b>${k.worse == null ? '—' : PLRX_NUM.format(k.worse)}</b><small>${k.worse == null ? 'one rank snapshot only' : 'parents (BSR snapshots, week on week)'}</small></div>`;
  const cards = plrxEl('plrxCards');
  const covers = cd => cd.acts.join(' · ') + (cd.k !== 'down' ? '' : PLRX.alState === 'ok' ? ' · Sales Alerts drops' : PLRX.alState === 'loading' ? ' · Sales Alerts loading…' : ' · Sales Alerts not checked yet');
  if (cards) cards.innerHTML = m.cards.map(cd => `<button type="button" class="plrx-card is-${cd.k}${PLRX.card === cd.k ? ' is-on' : ''}" data-plrx-card="${cd.k}" aria-pressed="${PLRX.card === cd.k}" title="${plrxEsc(covers(cd))}"${cd.n ? '' : ' disabled'}>`
    + `<span class="plrx-ct">${cd.e} ${plrxEsc(cd.t)}</span><b>${PLRX_NUM.format(cd.n)}</b><small class="muted">${plrxEsc(covers(cd))}</small>`
    + (cd.top3.length ? `<ol>${cd.top3.map(x => `<li><span>${plrxEsc(x.title)}</span><em>${plrxMoney(x.stake)}</em>${cd.k === 'down' && x.al ? `<i class="plrx-al" title="Sales Alerts: ${plrxEsc(x.al.from)} → ${plrxEsc(x.al.to)}">${plrxEsc(plrxAlTxt(x.al))}</i>` : ''}</li>`).join('')}</ol>` : '') + '</button>').join('');
  // under the table: which card is filtering, or that a search sets the filters aside
  const more = plrxEl('plMore');
  if (more) {
    const card = PLRX.card && PLRX_CARDS.find(x => x.k === PLRX.card);
    const q = plrxEl('plFilter') ? String(plrxEl('plFilter').value || '').trim() : '';
    const act = plrxEl('plAct') ? plrxEl('plAct').value : 'ALL';
    more.innerHTML = q ? (card || act !== 'ALL' ? '<span class="muted">Searching every parent — the Action filter and the card are set aside while you search</span>' : '')
      : card ? `<span class="muted">Showing the ${card.e} ${plrxEsc(card.t)} parents</span><button type="button" class="ghost plrx-btn" data-plrx="clear">Show all ✕</button>` : '';
  }
  if (PLRX.panel) plrxPanelDraw();
}
// Parents ranking worse: the newest rank snapshot against the stored week before it (bsr-audit.js bsrMove, the noise rule included).
function plrxWorse(rows) {
  if (typeof BSR === 'undefined' || typeof bsrMove !== 'function' || typeof allWeeks !== 'function') return null;
  const weeks = allWeeks();
  if (weeks.length < 2) return null;
  const a = weeks[weeks.length - 1], b = weeks[weeks.length - 2];
  let n = 0, any = false;
  rows.forEach(r => {
    const ea = ((BSR[r.brand] || {})[a] || {})[r.parent], eb = ((BSR[r.brand] || {})[b] || {})[r.parent];
    if (!ea || !eb) return;
    any = true;
    const sub = ea.sub > 0 && eb.sub > 0;
    if (bsrMove(sub ? ea.sub : ea.rank, sub ? eb.sub : eb.rank, sub ? 'sub' : 'main') === 'worse') n++;
  });
  return any ? n : null;
}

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
  const card = plrxCardOf(row);
  const task = typeof tkBtnHtml === 'function' ? tkBtnHtml({ src: 'plr', brand: row.brand, key: row.key, parent: row.parent, name: row.title || row.parent, problem: `${row.action}: ${row.why || ''}`, kind: 'plr', ref: 'plr|' + row.brand + '|' + row.parent, pick: PLRX_PICK[row.action] || 'other' }, 'plrx-btn', '+ Task') : '';
  box.innerHTML = `<header class="plrx-ph">${row.img ? `<img src="${plrxEsc(typeof plThumb === 'function' ? plThumb(row.img) : row.img)}" alt="" class="plrx-img">` : '<div class="plrx-img plrx-noimg">no photo</div>'}`
    + `<div class="plrx-ph-t"><h2>${plrxEsc(row.title || row.parent)}</h2><p>${plrxEsc(typeof BRAND_NAME !== 'undefined' ? BRAND_NAME[row.brand] || row.brand : row.brand)} · ${plrxEsc(row.parent)}</p></div>`
    + `<button type="button" class="plrx-x" data-plrx="close" aria-label="Close (Esc)">✕</button></header>`
    + `<div class="plrx-pb"><p class="plrx-act">${typeof PL_ACT_TAG !== 'undefined' && PL_ACT_TAG[row.action] ? PL_ACT_TAG[row.action] : plrxEsc(row.action)} ${card ? `<span class="muted">${card.e}</span>` : ''} ${plrxEsc(row.why || '')}</p>` + (row.al ? `<p class="plrx-act plrx-alline">📉 Sales Alerts: <b>${plrxEsc(plrxAlTxt(row.al))}</b> — sales down ${Math.round(row.al.drop)}% from ${plrxEsc(row.al.from)} to ${plrxEsc(row.al.to)}</p>` : '')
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
    const b = on('[data-plrx], [data-plrx-card], [data-plrx-go]');
    if (!b || on('[data-tk-new]')) return;
    const d = b.dataset;
    if (d.plrx === 'clear') { PLRX.card = ''; return renderPlaudit(); }
    if (d.plrx === 'close') return plrxPanelClose();
    if (d.plrx === 'card') { const row = plrxRowOf(PLRX.panel); if (row && typeof plCardOpen === 'function') plCardOpen(row.parent); return undefined; }
    if (d.plrxCard) { PLRX.card = PLRX.card === d.plrxCard ? '' : d.plrxCard; return renderPlaudit(); }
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
