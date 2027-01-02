/* ================= DASHBOARD › OVERVIEW: every parent's month, and new launches against old (2 Jan 2027) =================
 * Screen: Dashboard › Overview (tab 'hov', pane paneHov, address #hov; core/nav.js calls ensureHov). It comes with the rights
 * Live vs Last Year comes with (TAB_INHERIT: weekly or sales). NOT Advertising › Overview (tab 'trends').
 *
 * THE PAGE: a brand (Ridhi · CPC; inside CPC: CPC · My Whimsical Corner) and a month. Three cards (all products, new launches,
 * old products), each with the month, the month before and the change at the same daily pace; then every parent with its
 * children, like Product Performance but by calendar month.
 * IT CHANGES NOTHING, at Amazon or in Sellora: it only reads.
 *
 * WHERE THE FIGURES COME FROM (the sums: sales/hov-calc.js; the backend's part: backend/src/modules/sales/overview.ts)
 *   one answer per brand and month   GET ?route=hov:months&brand=&month= (new Sellora's backend only; kept 5 minutes here)
 *   sales, units, orders             Sellora's own orders per month, from January 2025
 *   ad sales, ad spend               Sponsored Products per product, as Sellora reads them from Amazon every night (kept by day
 *                                    for 45 days: the months wholly inside that), or the Ads console's "Advertised product"
 *                                    reports uploaded for the month. A MONTH WITH NEITHER SHOWS "—" AND SAYS SO: never 0
 *   new or old                       the month of the first sale (hov-calc.js says the whole rule)
 * Main functions: ensureHov, hovLoad, renderHov, hovCard, hovTable. */

// The page's state: brand ('SP' | 'CPC'), grp (inside CPC: 'cpc' | 'mwc'), month ('' = the month running), open: the parents
// unfolded, sort, and the answers read (key brand|month → { at, A }); err: why the last read failed.
const HOV = { brand: 'SP', grp: 'cpc', month: '', open: new Set(), sort: { k: 's', d: -1 }, got: {}, busy: '', err: '', ready: false };
const HOV_KEEP_MS = 5 * 60000;
const HOV_BRAND = { SP: 'Ridhi', CPC: 'CPC' };
const HOV_GRP = { cpc: 'CPC', mwc: 'My Whimsical Corner' };
const hovEsc = s => pkEsc(s);

if (typeof PK_PAGES !== 'undefined') {
  PK_PAGES.hov = { t: 'Overview', q: 'How did every parent do this month, and how are the new launches doing against the old products?',
    how: 'Sales, units and orders are Sellora\'s own orders for the month, by Amazon\'s day (Pacific time), from January 2025. Cancelled orders and orders sent for other channels are left out; refunds are not taken off. '
      + 'Ad sales and ad spend are Sponsored Products per product, as Sellora reads them from Amazon every night; they are kept by day for 45 days, and every finished month is added up and kept for good while it lies wholly inside those days. A month from before that has them once its Advertised product report from the Ads console is uploaded. A month with neither shows a dash, never 0. '
      + 'Ad sales count the orders of the 30 days after a click. Sponsored Brands and Display are not in a product\'s figures, so a parent\'s ad spend is a little under the account\'s. ACoS is ad spend divided by ad sales; TACoS is ad spend divided by all sales. '
      + 'A product\'s launch month is the month of its first sale; a parent\'s is the earliest of its children. New means launched in the 6 months that end with the month on view. Everything else is old. '
      + 'The orders start in January 2025, so a product first seen then counts as old. '
      + 'Where a list of new products is kept for the brand, the list decides instead: the listed parents are new, a named group such as Pillow Inserts has a card of its own, and everything else is old; the page then says "kept list" on the New card. '
      + 'The change against the month before is at the same daily pace: each month divided by its days, and the month still running by its days so far. '
      + 'A parent\'s orders are its children\'s orders added up, so an order with two sizes of one parent counts twice there; the total of a whole brand counts each order once. '
      + 'My Whimsical Corner holds the parents of CPC\'s account whose listings carry that brand or name. '
      + 'Listings the catalog no longer has are together in one row, and stay in every total.',
    soon: [] };
}

/* ---------- reading ---------- */
const hovMayBrands = () => (typeof adBrands === 'function' ? adBrands() : ['SP', 'CPC']);
const hovKey = () => HOV.brand + '|' + HOV.month;
const hovHave = () => { const g = HOV.got[hovKey()]; return g && Date.now() - g.at < HOV_KEEP_MS ? g.A : null; };
async function hovLoad(again) {
  const key = hovKey();
  if (!again && hovHave()) return;
  if (HOV.busy === key) return;
  if (typeof onNewBackend === 'function' && !onNewBackend('hov:months')) { HOV.err = 'This page needs new Sellora\'s backend, and this copy still asks the old one.'; return; }
  HOV.busy = key; HOV.err = '';
  try {
    const A = await baCall({ route: 'hov:months', brand: HOV.brand, month: HOV.month });
    HOV.got[key] = { at: Date.now(), A };
    if (!HOV.month && A && A.month) HOV.got[HOV.brand + '|' + A.month] = HOV.got[key];
  } catch (e) { if (hovKey() === key) HOV.err = String((e && e.message) || e); }
  finally { if (HOV.busy === key) HOV.busy = ''; }
}

/* ---------- the address: #hov?brand=CPC&grp=mwc&month=2026-11 ---------- */
const hovQuery = () => ({ brand: HOV.brand !== hovMayBrands()[0] ? HOV.brand : '', grp: HOV.brand === 'CPC' && HOV.grp !== 'cpc' ? HOV.grp : '', month: HOV.month });
function hovFromHash() {
  let h = {};
  try { h = pkHashGet('hov') || {}; } catch (e) { h = {}; }
  const may = hovMayBrands();
  HOV.brand = may.includes(h.brand) ? h.brand : may.includes(HOV.brand) ? HOV.brand : may[0] || 'SP';
  if (h.grp === 'mwc' || h.grp === 'cpc') HOV.grp = h.grp;
  if ('month' in h) HOV.month = hovYmOk(h.month) ? h.month : '';
}
const hovHashSet = () => { try { pkHashSet('hov', hovQuery()); } catch (e) { /* the page works without its address */ } };

/* ---------- opening the page ---------- */
async function ensureHov() {
  hovFromHash();
  HOV.ready = true;
  renderHov();
  if (hovHave()) return;
  await hovLoad();
  if (typeof TAB_NOW === 'undefined' || TAB_NOW === 'hov') renderHov();
}
async function hovPick(change) {
  change();
  HOV.open.clear();
  hovHashSet();
  renderHov();
  if (!hovHave()) { await hovLoad(); renderHov(); }
}

/* ---------- drawing ---------- */
// Money in whole dollars (the cents are in the sums, not on the page).
const hovMoney = v => (v == null ? PK_NA : (v < 0 ? '−' : '') + '$' + Math.round(Math.abs(v)).toLocaleString('en-US'));
const hovPct = v => (v == null ? PK_NA : pkPct(v));
const hovInt = v => (v == null ? PK_NA : pkInt(v));
// A change: green when it is good news. good = 'up' (sales) or 'down' (spend, ACoS).
function hovMove(txt, n, good) {
  if (n == null || !txt) return `<span class="hov-mv">${PK_NA}</span>`;
  const up = n > 0, flat = Math.abs(n) < 0.05, ok = flat ? '' : (up === (good !== 'down') ? ' is-good' : ' is-bad');
  return `<span class="hov-mv${ok}">${flat ? '' : up ? '▲ ' : '▼ '}${hovEsc(txt)}</span>`;
}
const hovSigned = (n, f) => (n == null ? '' : (n > 0 ? '+' : n < 0 ? '−' : '') + f(Math.abs(n)));
const hovNoAd = ym => `<span class="hov-na" title="No ad figures per product for ${hovEsc(hovYmName(ym))} yet">${PK_NA}</span>`;
const hovAdCell = (v, ym, f) => (v == null ? hovNoAd(ym) : f(v));

// One card: all products, the new launches or the old products.
function hovCard(kind, title, c, V, A) {
  const mn = hovYmName(V.month) + (V.partial ? ' so far' : ''), pn = hovYmName(V.prev), a = c.now, b = c.was;
  const pace = (x, y) => hovPace(x, y, V.days, V.daysPrev);
  const line = (label, x, y, f, good, isRatio) => {
    const ch = isRatio ? hovPts(x, y) : (pace(x, y) || {}).diff;
    const txt = ch == null ? '' : isRatio ? hovSigned(ch, n => n.toFixed(1) + ' pts') : hovSigned(ch, n => f(n));
    return `<tr><th scope="row">${label}</th><td class="num">${x == null ? hovNoAd(V.month) : f(x)}</td><td class="num hov-was">${y == null ? hovNoAd(V.prev) : f(y)}</td>`
      + `<td class="num">${hovMove(txt, ch, good)}</td></tr>`;
  };
  const top = Math.max(1, ...V.bars.map(x => (kind === 'neu' ? x.neu : kind === 'old' ? x.old : kind === 'grp' ? (x.x || {})[c.name] || 0 : x.neu + x.old + Object.keys(x.x || {}).reduce((s, n) => s + x.x[n], 0))));
  const sumX = x => Object.keys(x.x || {}).reduce((s, n) => s + x.x[n], 0);
  const bars = V.bars.map(x => {
    const v = kind === 'neu' ? x.neu : kind === 'old' ? x.old : kind === 'grp' ? (x.x || {})[c.name] || 0 : x.neu + x.old + sumX(x);
    return `<i class="hov-bar${x.ym === V.month ? ' on' : ''}" style="height:${Math.max(2, Math.round((v / top) * 100))}%" title="${hovEsc(hovYmName(x.ym))}: ${hovEsc(hovMoney(v))} a day"></i>`;
  }).join('');
  const count = kind === 'all' ? `${hovInt(V.rows.filter(r => !r.gone).length)} parents with a sale or an ad`
    : `<b>${hovInt(c.kids)}</b> listings · <b>${hovInt(c.parents)}</b> parents`;
  const sell = kind === 'all' ? `${hovInt(a.kids)} listings sold in ${hovEsc(mn)}` : `${hovInt(a.kids)} listings of ${hovInt(c.selling)} parents sold in ${hovEsc(mn)}`;
  const p = c.pace, share = kind === 'all' || c.share == null ? '' : ` · ${c.share.toFixed(1)}% of sales`;
  const orders = ym => { const o = ((A && A.orders) || {})[ym]; return kind === 'all' && !V.grp && o != null ? o : null; };
  const oNow = orders(V.month), oWas = orders(V.prev);
  return `<section class="card hov-card hov-${kind}" aria-label="${hovEsc(title)}"><header class="hov-card-h"><span class="hov-tag">${hovEsc(title)}</span></header>`
    + `<p class="hov-count">${count}<small>${sell}</small></p>`
    + `<b class="hov-big">${pkShort(a.s)}</b>`
    + `<p class="hov-pace">${hovMove(p && p.pct != null ? Math.abs(p.pct).toFixed(1) + '%' : '', p ? p.pct : null, 'up')} <small>vs ${hovEsc(pn)} · daily rate${share}</small></p>`
    + `<table class="hov-mini"><thead><tr><th></th><th class="num">${hovEsc(mn)}</th><th class="num">${hovEsc(pn)}</th><th class="num">Change (pace)</th></tr></thead><tbody>`
    + line('Sales', a.s, b.s, hovMoney, 'up') + line('Ad sales', a.as, b.as, hovMoney, 'up') + line('Ad spend', a.sp, b.sp, hovMoney, 'down')
    + line('ACoS', a.acos, b.acos, hovPct, 'down', true) + line('TACoS', a.tacos, b.tacos, hovPct, 'down', true)
    + line('Orders', oNow == null ? a.o : oNow, oWas == null ? b.o : oWas, hovInt, 'up') + `</tbody></table>`
    + `<div class="hov-bars" role="img" aria-label="Sales a day, the last ${V.bars.length} months">${bars}</div></section>`;
}

const HOV_COLS = [
  { k: 't', t: 'Product' }, { k: 'f', t: 'First sale' }, { k: 's', t: 'Sales', num: 1 }, { k: 'pace', t: 'vs month before', num: 1 }, { k: 'u', t: 'Units', num: 1 },
  { k: 'o', t: 'Orders', num: 1 }, { k: 'as', t: 'Ad sales', num: 1 }, { k: 'sp', t: 'Ad spend', num: 1 }, { k: 'acos', t: 'ACoS', num: 1 }, { k: 'tacos', t: 'TACoS', num: 1 },
];
// The figures of one row (a parent or a child), in the columns' order after the product.
function hovCells(r, V, paceOf) {
  const a = r.now, p = paceOf(r);
  const mark = r.isNew ? ' <span class="hov-new">New</span>' : r.lg ? ` <span class="hov-new hov-lg">${hovEsc(r.lg)}</span>` : '';
  return `<td class="hov-first">${r.f ? hovEsc(hovYmName(r.f)) + mark : mark || PK_NA}</td>`
    + `<td class="num"><b>${hovMoney(a.s)}</b></td><td class="num">${hovMove(p && p.pct != null ? Math.abs(p.pct).toFixed(0) + '%' : '', p ? p.pct : null, 'up')}</td>`
    + `<td class="num">${hovInt(a.u)}</td><td class="num">${hovInt(a.o)}</td><td class="num">${hovAdCell(a.as, V.month, hovMoney)}</td><td class="num">${hovAdCell(a.sp, V.month, hovMoney)}</td>`
    + `<td class="num">${a.as == null ? hovNoAd(V.month) : hovPct(a.acos)}</td><td class="num">${a.sp == null ? hovNoAd(V.month) : hovPct(a.tacos)}</td>`;
}
function hovTable(V, A) {
  const rows = hovSort(V.rows, HOV.sort.k, HOV.sort.d);
  if (!rows.length) return pkEmpty('No product of ' + (HOV.brand === 'CPC' ? HOV_GRP[HOV.grp] : HOV_BRAND[HOV.brand]) + ' had a sale or an ad in ' + hovYmName(V.month) + ' or the month before.');
  const head = HOV_COLS.map(c => `<th scope="col" data-hovsort="${c.k}" class="${c.num ? 'num' : ''}${HOV.sort.k === c.k ? ' is-sorted' : ''}" aria-sort="${HOV.sort.k === c.k ? (HOV.sort.d > 0 ? 'ascending' : 'descending') : 'none'}" tabindex="0">`
    + `${hovEsc(c.t)}${HOV.sort.k === c.k ? `<span class="hov-arw" aria-hidden="true">${HOV.sort.d > 0 ? '▲' : '▼'}</span>` : ''}</th>`).join('');
  const body = rows.map(r => {
    const open = HOV.open.has(r.k), kids = open ? hovKids(A, V.month, r.i, V.byList ? r.isNew : null) : [];
    const name = r.gone ? 'Not in the catalog (deleted listings)' : r.t || r.k;
    const sub = r.gone ? 'their sales stay in every total' : `${hovEsc(r.k)}${r.solo ? ' · no variations' : ` · ${hovInt(r.n)} listings`}`;
    return `<tr class="hov-prow${open ? ' is-open' : ''}" data-hovrow="${hovEsc(r.k)}" tabindex="0" aria-expanded="${open}">`
      + `<td class="hov-prod"><span class="hov-caret" aria-hidden="true">▸</span><span class="hov-name"><b>${hovEsc(name)}</b><small>${sub}</small></span></td>${hovCells(r, V, x => x.pace)}</tr>`
      + kids.map(k => `<tr class="hov-kid"><td class="hov-prod"><span class="hov-name"><b>${hovEsc(k.a)}</b><small>${hovEsc(k.t)}</small></span></td>`
        + hovCells(k, V, x => hovPace(x.now.s, x.was ? x.was.s : 0, V.days, V.daysPrev)) + '</tr>').join('');
  }).join('');
  const t = V.total, tp = V.totalPace;
  const foot = `<tr><td class="hov-prod"><b>Total</b> <small>${hovInt(rows.length)} rows</small></td><td></td><td class="num"><b>${hovMoney(t.s)}</b></td>`
    + `<td class="num">${hovMove(tp && tp.pct != null ? Math.abs(tp.pct).toFixed(0) + '%' : '', tp ? tp.pct : null, 'up')}</td><td class="num">${hovInt(t.u)}</td><td class="num">${hovInt(t.o)}</td>`
    + `<td class="num">${hovAdCell(t.as, V.month, hovMoney)}</td><td class="num">${hovAdCell(t.sp, V.month, hovMoney)}</td><td class="num">${t.as == null ? hovNoAd(V.month) : hovPct(t.acos)}</td><td class="num">${t.sp == null ? hovNoAd(V.month) : hovPct(t.tacos)}</td></tr>`;
  return `<div class="hov-wrap"><table class="xl hov-tbl"><thead><tr>${head}</tr></thead><tbody>${body}</tbody><tfoot>${foot}</tfoot></table></div>`;
}

// The notes under the controls: what the month lacks, and how our total sits against Amazon's.
function hovNotes(V, A) {
  const out = [];
  const types = (A.ads || {})[V.month] || [];
  if (!V.adNow) out.push(`<span class="hov-note is-miss"><b>No ad figures per product for ${hovEsc(hovYmName(V.month))} yet.</b> Ad sales, ad spend, ACoS and TACoS stay blank: the month is older than the 45 days Sellora keeps by day, and no Advertised product report was uploaded for it.</span>`);
  else if (types.includes('kept')) out.push(`<span class="hov-note">Ad figures: Sponsored Products, as Sellora read them from Amazon and kept for the month. Sponsored Brands and Display are not in them.</span>`);
  else if (types.includes('auto')) out.push(`<span class="hov-note">Ad figures: Sponsored Products, as Sellora read them from Amazon${A.adTo ? ', to ' + hovEsc(A.adTo) : ''}. Sponsored Brands and Display are not in them.</span>`);
  else out.push(`<span class="hov-note">Ad figures: the ${hovEsc(types.map(t => ({ sp: 'Sponsored Products', sd: 'Sponsored Display', sb: 'Sponsored Brands' }[t] || t)).join(' and '))} report${types.length > 1 ? 's' : ''} uploaded for ${hovEsc(hovYmName(V.month))}.</span>`);
  if (V.check && V.check.pct != null) out.push(`<span class="hov-note">${hovEsc(HOV_BRAND[HOV.brand])}'s whole account: Sellora ${hovMoney(V.check.ours)}, Amazon's Business Reports ${hovMoney(V.check.amazon)} (${hovSigned(V.check.pct, n => n.toFixed(1) + '%') || '0.0%'}).</span>`);
  else out.push(`<span class="hov-note">Amazon's own total for ${hovEsc(hovYmName(V.month))} is not complete in Sellora yet, so the two are not compared.</span>`);
  if (V.partial) out.push(`<span class="hov-note">${hovEsc(hovYmName(V.month))} is still running: ${V.days} day${V.days === 1 ? '' : 's'} so far.</span>`);
  return `<div class="hov-notes" role="status">${out.join('')}</div>`;
}

function renderHov() {
  const root = $('hovRoot');
  if (!root) return;
  const may = hovMayBrands(), A = hovHave(), month = HOV.month || (A && A.month) || '';
  const seg = (attr, list, on) => `<div class="seg hov-seg" role="group">${list.map(([k, t]) => `<button type="button" class="segbtn${k === on ? ' on' : ''}" ${attr}="${k}" aria-pressed="${k === on}">${hovEsc(t)}</button>`).join('')}</div>`;
  const months = A ? A.months.slice().reverse() : [];
  if (A && A.cur && !months.includes(A.cur)) months.unshift(A.cur);
  const opts = months.map(ym => `<option value="${ym}"${ym === month ? ' selected' : ''}>${hovEsc(hovYmName(ym))}${A && ym === A.cur ? ' (so far)' : ''}</option>`).join('');
  const bar = `<div class="card hov-controls">`
    + (may.length > 1 ? seg('data-hovbrand', may.map(b => [b, HOV_BRAND[b]]), HOV.brand) : `<b class="hov-only">${hovEsc(HOV_BRAND[HOV.brand])}</b>`)
    + (HOV.brand === 'CPC' ? seg('data-hovgrp', Object.entries(HOV_GRP), HOV.grp) : '')
    + `<label class="hov-month">Month <select id="hovMonth" aria-label="Month"${opts ? '' : ' disabled'}>${opts || '<option>…</option>'}</select></label>`
    + (A ? `<span class="hov-asof" title="Sellora's orders were last added up then">Orders to ${hovEsc(A.day || '')}</span>` : '') + `</div>`;
  let main;
  if (HOV.err && !A) main = pkError(HOV.err, 'data-hovretry="1"');
  else if (!A) main = pkLoading('Adding up every parent\'s month…', 4);
  else if (!A.months.length) main = pkEmpty('The month by month figures have not been built yet. They are made once a day.');
  else {
    const V = hovView(A, { month, grp: HOV.brand === 'CPC' ? HOV.grp : '' });
    V.grp = HOV.brand === 'CPC' ? HOV.grp : '';
    const who = HOV.brand === 'CPC' ? HOV_GRP[HOV.grp] : HOV_BRAND[HOV.brand];
    main = hovNotes(V, A)
      + `<div class="hov-cards">${hovCard('all', 'All of ' + who, { now: V.total, was: V.totalWas, pace: V.totalPace }, V, A)}${hovCard('neu', V.byList ? 'New: kept list' : 'New: launched in the last 6 months', V.cards.neu, V, A)}${V.extra.map(x => hovCard('grp', x.name, x, V, A)).join('')}${hovCard('old', 'Old', V.cards.old, V, A)}</div>`
      + `<section class="card hov-tcard"><h3 class="hov-h">By parent · ${hovEsc(hovYmName(month))}${V.partial ? ' so far' : ''}</h3>${hovTable(V, A)}</section>`
      + (HOV.err ? pkError(HOV.err, 'data-hovretry="1"') : '');
  }
  root.innerHTML = `<div class="hov-head">${pkHeader('hov')}</div>${bar}${main}`;
}

/* ---------- clicks and keys (one listener on the pane) ---------- */
function hovClick(e) {
  const t = e.target, el = s => (t.closest ? t.closest(s) : null);
  let b;
  if ((b = el('[data-hovbrand]'))) return void hovPick(() => { HOV.brand = b.dataset.hovbrand; });
  if ((b = el('[data-hovgrp]'))) return void hovPick(() => { HOV.grp = b.dataset.hovgrp; });
  if ((b = el('[data-hovretry]'))) return void hovLoad(true).then(renderHov);
  if ((b = el('[data-hovsort]'))) {
    const k = b.dataset.hovsort;
    HOV.sort = HOV.sort.k === k ? { k, d: -HOV.sort.d } : { k, d: k === 't' || k === 'f' ? 1 : -1 };
    return void renderHov();
  }
  if ((b = el('[data-hovrow]'))) {
    const k = b.dataset.hovrow;
    if (HOV.open.has(k)) HOV.open.delete(k); else HOV.open.add(k);
    renderHov();
  }
}
if (typeof document !== 'undefined' && $('paneHov')) {
  $('paneHov').addEventListener('click', hovClick);
  $('paneHov').addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('[data-hovrow], [data-hovsort]')) { e.preventDefault(); hovClick(e); } });
  $('paneHov').addEventListener('change', e => { if (e.target && e.target.id === 'hovMonth') hovPick(() => { HOV.month = e.target.value; }); });
}
