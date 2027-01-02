/* ================= SALES · PARENT PERFORMANCE: one row per parent, its sizes under it — sales, advertising and stock for any period =================
 * REDESIGNED by Vansh (21 Dec 2026): a deliberate change of New Sellora's own page, not a translation of the old one (frontend/README.md).
 * Screens: Parent Performance (ensurePlaudit runs when the tab opens — core/nav.js), the side panel and the parent card.
 * THE TABLE: column groups PRODUCT · SALES · ADVERTISING · STOCK (PLR_COLS), a TOTAL row on top, the Product column pinned; each parent
 * shows its photo, name, "N sizes ▸" (its sizes open under it, with every column) and its parent ASIN (a link to Amazon). Sort by any
 * column (Sales ↓ first); a column picker (groups and columns, kept per person); Export (Excel) writes every column and every size.
 * THE LOOK (23 Dec 2026): the Sales Dashboard's (.sdx-*: the sticky bar and its pills, the headline and its one line, the wave background,
 * the cards) and Variation Insights' ("Jump to", the pill lists, the skeletons, the hover tip). The address is #parents; #plaudit, the
 * old one, still opens the page (core/nav.js TAB_ADDR).
 * THE BAR, two rows: the view (Snapshot · Week by week), the brand, the period (Week · Month · Quarter · YTD · Custom), which one (the latest
 * complete by default), the comparison (vs previous · vs last year · vs 6-wk avg · none), Change log · Export · Refresh stock & ranks;
 * then the filters (and the grid's metric, periods and threshold). The choice is in the address (#parents?p=month&k=2026-11&c=yoy: links
 * and Back / Forward work) and the last one is kept per person; each view keeps its own comparison (both start on vs previous).
 * JUMP TO: Needs attention · Restock · Fix the page · Traffic drop · Overstocked · Healthy, with counts: a click shows only those parents (in
 * both views), a second click shows all again.
 * THE FIGURES: Variation Insights' own loaders and maths (sales/variation-data.js vinsLoad / vinsLoadMonths, sales/variation-calc.js
 * vinsBuild) and two nightly caches (dailyAsin, adsAsinDay) for a Custom range inside their 45 days; the sums are sales/plr-calc.js
 * (plrModel). Parents and sizes: Listing Health (HEALTH); names: parentName; photos: the Deal Calendar's (D_IMG); launch dates
 * (LAUNCH) for New / Old; ranks (BSR) for "Ranking worse". A figure a source does not hold is "—" with the reason on hover, never 0.
 * FAST: the first rows come from the last visit's copy (kept per person in this browser) while the figures load; then 25 parent rows
 * at once, the next two pages in the background, the rest as they are scrolled to (as the big tables of #38); sizes are built only when
 * a parent is opened; a toggle or the column picker works from the figures already loaded.
 * TWO VIEWS (21 Dec 2026, the manager's sheet "Ridhi Dashboard"): "Snapshot" (this file) and "Week by week" (sales/plr-wbw.js: one column
 * per period, a metric switch, colours against the period before); the account summary on top of both (plr-wbw.js plrStripDraw, the
 * sheet's "WOW Summary"); the change log (sales/plr-chlog.js). The view (v), metric (m), periods (n) and threshold (t) are in the
 * address too. The filters Listings, Category, the search and Jump to are shared by both views; the column picker is Snapshot's.
 * Main functions: plAction, ensurePlaudit, renderPlaudit, plrExportSpec, plCardOpen; the plRefresh handler. The side panel:
 * sales/plr-insights.js. Tests: tests/plr-calc-test.js, tests/plr-test.js, tests/plr-wbw-test.js, tests/sellora-plr-chrome-test.js. */

const PL_NEW_DAYS = 120;                 // a listing counts as "New" for this long after it goes live

/**
 * Weeks that are not normal weeks, and so have no business in an average (the 6-week average leaves them out and reaches one week
 * further back). Add a row here for the next one — Black Friday, next year's Prime Day — and nothing else changes.
 */
const PL_EXCLUDE = [
  { from: '2026-06-23', to: '2026-06-26', why: 'Prime Day' },
];
/** Does the Sun–Sat week starting `wk` touch any of the excluded ranges? */
function plExcludedWeek(wk) {
  const end = sdShift(wk, 6);
  return PL_EXCLUDE.find(range => wk <= range.to && end >= range.from) || null;
}

/* Thresholds behind the suggested action (per WEEK; a longer period scales them by its weeks). */
const PL_LOW_COVER = 1;        // months of stock under which restocking is the only thing that matters
const PL_HIGH_COVER = 6;       // months over which stock is money sitting still
const PL_TRAFFIC_DROP = 0.6;   // sessions as a share of the comparison's
const PL_CVR_POOR = 0.01;      // 1% — these listings normally run 2–3%
const PL_MIN_SESS = 300;       // sessions a week needed before a conversion rate means anything at all
const PL_TINY_SPEND = 5;       // dollars a week below which "is it advertised" is really "no"

// Red is money leaving or a listing that cannot ship; amber is worth a look; green is an opportunity. "Steady" and "New" are colourless.
const PL_ACT_TAG = {
  'Restock — out':  '<span class="ui-badge is-bad">Restock — out</span>',
  'Restock — low':  '<span class="ui-badge is-warn">Restock — low</span>',
  'Traffic drop':   '<span class="ui-badge is-warn">Traffic drop</span>',
  'Fix the page':   '<span class="ui-badge is-bad">Fix the page</span>',
  'Cut spend':      '<span class="ui-badge is-bad">Cut spend</span>',
  'Spend too high': '<span class="ui-badge is-bad">Spend too high</span>',
  'Add budget':     '<span class="ui-badge is-ok">Add budget</span>',
  'Overstocked':    '<span class="ui-badge is-warn">Overstocked</span>',
  'New — watch':    '<span class="ui-badge">New — watch</span>',
  'Steady':         '<span class="ui-badge">Steady</span>',
};

/* "JUMP TO": the chips under the summary: key, name, the actions it shows. One way to filter by action (the old list is gone). */
const PL_JUMPS = [
  ['todo', 'Needs attention', a => a !== 'Steady' && a !== 'New — watch'],
  ['restock', 'Restock', a => a === 'Restock — out' || a === 'Restock — low'],
  ['page', 'Fix the page', a => a === 'Fix the page'],
  ['traffic', 'Traffic drop', a => a === 'Traffic drop'],
  ['over', 'Overstocked', a => a === 'Overstocked'],
  ['ok', 'Healthy', a => a === 'Steady'],
];

/**
 * What to do about this parent, from stock, traffic and ad spend — in that order of priority (the old page's rules, for the period
 * chosen: the per-week thresholds scale with its weeks). Every branch refuses to speak about a figure it does not have.
 * row: { u, s, sp (null = no ad figures), ss, ssC (the comparison's sessions), q (stock), dos (days of stock), ch, type, ageDays }
 * ctx: { weeks: the period in weeks, pw: 'in Dec 13–19', cw: 'the 6-week average' } → { a: the action (a key of PL_ACT_TAG), why }
 */
function plAction(row, ctx) {
  const c = ctx || {}, weeks = c.weeks > 0 ? c.weeks : 1, pw = c.pw || 'in the period', cw = c.cw || 'the comparison';
  const sold = row.u > 0 || row.s > 0;
  const spendKnown = row.sp != null;
  const advertised = spendKnown && row.sp > PL_TINY_SPEND * weeks;
  const cvr = row.ss > 0 ? row.u / row.ss : null;
  const months = row.dos == null || row.dos === Infinity ? null : row.dos / 30.4;
  const money = v => '$' + Math.round(v).toLocaleString('en-US');

  /* --- stock first: nothing else is actionable if it cannot ship --- */
  if (row.q === 0 && sold) {
    return { a: 'Restock — out', why: 'Sold ' + pw + ' and there is no FBA stock left.' + (advertised ? ` Ads are still spending (${money(row.sp)} ${pw}).` : '') };
  }
  if (months != null && months < PL_LOW_COVER) {
    return { a: 'Restock — low', why: `About ${Math.round(row.dos)} days of cover at the rate ${pw}.` };
  }
  /* --- then traffic (a comparison with no session figure says nothing about traffic) --- */
  if (row.ssC > 0 && row.ss != null && row.ss < row.ssC * PL_TRAFFIC_DROP) {
    return { a: 'Traffic drop', why: `Sessions down ${Math.round((1 - row.ss / row.ssC) * 100)}% on ${cw}. Check rank and impression share before touching price.` };
  }
  if (cvr != null && row.ss >= PL_MIN_SESS * weeks && cvr < PL_CVR_POOR) {
    return { a: 'Fix the page', why: `${Math.round(row.ss).toLocaleString('en-US')} sessions converted at ${(cvr * 100).toFixed(1)}%. The traffic is arriving and not buying — images, price and reviews, not budget.` };
  }
  /* --- then the money --- */
  if (advertised && !sold) return { a: 'Cut spend', why: `${money(row.sp)} spent ${pw} and nothing sold.` };
  if (advertised && row.s > 0 && row.sp / row.s > 0.5) {
    return { a: 'Spend too high', why: `Ad spend is ${Math.round(row.sp / row.s * 100)}% of this parent's sales. Pull bids back before adding anything else.` };
  }
  if (spendKnown && !advertised && sold && months != null && months > PL_HIGH_COVER) {
    return { a: 'Add budget', why: `Selling with no ad spend and ${months.toFixed(1)} months of stock sitting there. This is the cheapest place to put money.` };
  }
  if (months != null && months > PL_HIGH_COVER && row.ch != null && row.ch < 0) {
    return { a: 'Overstocked', why: `${months.toFixed(1)} months of cover and sales falling against ${cw}. Deal, price or budget — something has to move it.` };
  }
  if (row.type === 'New') return { a: 'New — watch', why: `Live ${row.ageDays} days. Too early to judge; leave it running.` };
  return { a: 'Steady', why: 'Nothing in stock, traffic or spend stands out ' + pw + '.' };
}

// The small note hanging from the bar: loading, an error (red), what was downloaded; blank text takes it away. ms: gone by itself after.
function plMsg(text, bad, ms) {
  const msg = $('plMsg');
  if (!msg) return;
  msg.textContent = text || '';
  msg.className = bad ? 'err' : 'muted';
  clearTimeout(PLR.msgT);
  if (text && ms) PLR.msgT = setTimeout(() => { if (msg.textContent === text) msg.textContent = ''; }, ms);
}
/** The same Amazon media URL at a size this table can use (160 px: sharp on a retina screen), rather than the 500 px original. */
function plThumb(url) {
  const str = String(url || '');
  const match = str.match(/^(https?:\/\/[^?#]*\/images\/[A-Za-z]\/[^./]+)(\._[A-Za-z0-9,_-]+_)?(\.(?:jpg|jpeg|png|gif|webp))(\?[^#]*)?$/i);
  return match ? `${match[1]}._SL160_${match[3]}${match[4] || ''}` : str;
}
/**
 * When a parent's listing went live: the date typed into the launch dialog wins; else Amazon's open date off the listings report (the
 * earliest of its children). Neither → unknown, never quietly "Old".
 */
function plLaunchOf(brand, parent, kids) {
  const manual = LAUNCH[brand] && LAUNCH[brand][parent] && LAUNCH[brand][parent].launch;
  if (manual) return { date: manual, sure: true };
  let earliest = '';
  kids.forEach(row => {
    const opened = (row.opened || '').slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(opened) && (!earliest || opened < earliest)) earliest = opened;
  });
  return { date: earliest, sure: false };
}

/* ==================================================================================================================
 * THE COLUMNS: group, key, heading, format, shown by default, the reason family for "—" (ad · sess · cmp · stock), the tooltip.
 * ================================================================================================================== */
const PLR_GROUPS = [['product', 'Product'], ['sales', 'Sales'], ['ads', 'Advertising'], ['stock', 'Stock']];
const PLR_COLS = [
  { k: 'product', g: 'product', t: 'Product', fixed: 1, def: 1 },
  { k: 's', g: 'sales', t: 'Sales', f: 'money', def: 1, tip: 'Sales in the period (Variation Insights\' figures: the nightly weekly cache, or the monthly orders for Month, Quarter and Year to date).' },
  { k: 'share', g: 'sales', t: 'Share of sales', f: 'pct', bar: 1, def: 1, tip: '% of all sales of the brand choice.' },
  { k: 'ch', g: 'sales', t: 'Change', f: 'chg', def: 1, why: 'cmp', tip: 'Sales against the comparison: % and $.' },
  { k: 'u', g: 'sales', t: 'Units', f: 'int', def: 1 },
  { k: 'ss', g: 'sales', t: 'Sessions', f: 'int', def: 1, why: 'sess', tip: 'Amazon\'s sessions (weekly figures: a period needs whole weeks).' },
  { k: 'cvr', g: 'sales', t: 'Conversion', f: 'pct', def: 1, why: 'sess', tip: 'Units ÷ sessions.' },
  { k: 'sp', g: 'ads', t: 'Ad spend', f: 'money', def: 1, why: 'ad', tip: 'Sponsored Products spend on the parent\'s ASINs.' },
  { k: 'spShare', g: 'ads', t: 'Share of total ad spend', f: 'pct', bar: 1, def: 1, why: 'ad', tip: '% of ALL ad spend of the brand choice.' },
  { k: 'spPar', g: 'ads', t: 'Share of parent\'s ad spend', f: 'pct', why: 'ad', kidOnly: 1, tip: 'A size\'s % of its parent\'s ad spend (size rows only).' },
  { k: 'spCh', g: 'ads', t: 'Ad spend change', f: 'chgAd', why: 'cmpAd', tip: 'Ad spend against the comparison: % and $ (up is amber: more money going out).' },
  { k: 'as', g: 'ads', t: 'Ad sales', f: 'money', why: 'ad', tip: 'Sales Amazon credits to the ads.' },
  { k: 'adShare', g: 'ads', t: 'Ad share of sales', f: 'pct', why: 'ad', tip: 'Ad sales ÷ sales.' },
  { k: 'acos', g: 'ads', t: 'ACoS', f: 'pct', def: 1, why: 'ad', tip: 'Ad spend ÷ ad sales.' },
  { k: 'tacos', g: 'ads', t: 'TACoS', f: 'pct', def: 1, why: 'ad', tip: 'Ad spend ÷ total sales.' },
  { k: 'roas', g: 'ads', t: 'ROAS', f: 'x', why: 'ad', tip: 'Ad sales ÷ ad spend.' },
  { k: 'im', g: 'ads', t: 'Impressions', f: 'int', why: 'ad' },
  { k: 'c', g: 'ads', t: 'Clicks', f: 'int', why: 'ad' },
  { k: 'ctr', g: 'ads', t: 'CTR', f: 'pct', why: 'ad', tip: 'Clicks ÷ impressions.' },
  { k: 'cpc', g: 'ads', t: 'CPC', f: 'money2', why: 'ad', tip: 'Ad spend ÷ clicks.' },
  { k: 'ao', g: 'ads', t: 'Ad orders', f: 'int', why: 'ad' },
  { k: 'adCvr', g: 'ads', t: 'Ad conversion', f: 'pct', why: 'ad', tip: 'Ad orders ÷ clicks.' },
  { k: 'q', g: 'stock', t: 'Stock', f: 'int', def: 1, why: 'stock', tip: 'The saved FBA stock (Listing Health / Inventory Age; Refresh stock & ranks pulls it again).' },
  { k: 'dos', g: 'stock', t: 'Days of stock', f: 'days', def: 1, why: 'stock', tip: 'Stock ÷ the period\'s average units a day.' },
];
const PLR_TEXT_SORT = { product: 1 };
const PLR_PAGE = 25;                     // parent rows per page (the first at once, two more in the background, the rest when reached)

// The screen's state
const PLR = {
  view: { b: '', p: 'week', k: '', c: 'prev', from: '', to: '', v: 'table', m: 's', n: 12, t: 10 },
  cv: {}, act: '', dens: '', bg: {}, msgT: 0,          // each view's own comparison · the Jump to chip on · the density · the background's dots
  sort: { k: 's', dir: -1 }, open: new Set(), cols: null,
  D: null, Dv: '', M: null, Mv: '', adsDay: null, info: null,
  rows: [], total: null, max: {}, drawn: 0, gen: 0, io: null,
  ready: false, loading: null, wired: false, snap: false, snapAt: 0, t0: 0, firstMs: 0,
};

/* ---------- small helpers ---------- */
const plrEsc = s => String(s == null ? '' : s).replace(/[<>&"]/g, ch => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[ch]));
const plrMe = () => String((typeof ME !== 'undefined' && ME && ME.email) || 'someone').toLowerCase();
const plrStoreGet = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return v == null ? d : v; } catch (e) { return d; } };
const plrStoreSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode or full: this visit only */ } };
const PLR_KEY = { view: () => 'sellora.plr.view.' + plrMe(), cols: () => 'sellora.plr.cols.' + plrMe(), snap: () => 'sellora.plr.snap.' + plrMe(), dens: () => 'sellora.plr.density.' + plrMe() };
const plrVisible = () => { const p = $('panePlaudit'); return !!p && !p.classList.contains('hide'); };
const plrBrands = () => (typeof adBrands === 'function' ? adBrands() : ['SP', 'CPC']);
const plrBrandSel = () => { const b = PLR.view.b, all = plrBrands(); return b === 'SP' || b === 'CPC' ? (all.includes(b) ? [b] : all) : all; };
const plrViewKey = () => [PLR.view.b, PLR.view.p, PLR.view.k, PLR.view.c, PLR.view.from, PLR.view.to].join('|');
// the whole choice: the figures' view and the Week by week settings (a metric, the periods, the threshold redraw without new sums)
const plrViewKeyAll = () => plrViewKey() + '|' + [PLR.view.v, PLR.view.m, PLR.view.n, PLR.view.t].join('|');
const PLR_GRAINS = ['week', 'month', 'quarter'];
// ✨ on and no "reduce motion" on the computer: this page moves
const plrMoves = () => typeof rvOn === 'function' && rvOn() && !(typeof sdcReduce === 'function' && sdcReduce());
const plrIco = d => `<svg class="plr-ico" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
/** Write a piece of the page only when it changed (an open list stays open), and give the focus back to the control that had it. */
function plrPut(id, html) {
  const box = $(id);
  if (!box || box._html === html) return;
  const a = typeof document !== 'undefined' ? document.activeElement : null;
  let back = '';
  if (a && box.contains && box.contains(a)) {
    const d = a.getAttributeNames().find(n => n.startsWith('data-pl'));
    back = a.id ? '#' + a.id : d ? `[${d}="${CSS.escape(a.getAttribute(d))}"]` : '';
  }
  box.innerHTML = html;
  box._html = html;
  const to = back && box.querySelector(back);
  if (to) to.focus({ preventScroll: true });
}

/* ==================================================================================================================
 * THE VIEW: from the address, else the person's last choice, else the latest Week against the week before, in both views (Snapshot started on
 * the 6-week average, the old page's baseline, until 23 Dec 2026).
 * ================================================================================================================== */
const PLR_KIND_OK = k => PLR_KINDS.some(x => x[0] === k);
const PLR_CMP_OK = c => PLR_CMPS.some(x => x[0] === c);
// The comparisons a kind of period can have at all (the data may still refuse one: plrCmp says why)
function plrCmpWhy(p, c) {
  if (c === 'avg6' && p !== 'week') return 'The 6-week average is a weekly baseline: pick Week to compare with it.';   // this page's own rule
  return plrCmpRule(p, c);
}
function plrViewFix(v) {
  const o = Object.assign({ b: '', p: 'week', k: '', c: '', from: '', to: '', v: 'table', m: '', n: 0, t: 0 }, v || {});
  if (!PLR_KIND_OK(o.p)) o.p = 'week';
  // Week by week: a metric of the switch, 6 / 12 / 24 / 52 periods, ±5 / 10 / 15 / 20 %; Week, Month or Quarter only
  o.v = o.v === 'wbw' ? 'wbw' : 'table';
  o.m = WBW_METRICS.some(x => x.k === o.m) ? o.m : WBW_DEF.m;
  o.n = WBW_NS.includes(+o.n) ? +o.n : WBW_DEF.n;
  o.t = WBW_TS.includes(+o.t) ? +o.t : WBW_DEF.t;
  if (o.v === 'wbw' && !PLR_GRAINS.includes(o.p)) { o.p = 'week'; o.k = ''; }
  if (!PLR_CMP_OK(o.c)) o.c = o.p === 'ytd' ? 'yoy' : 'prev';
  if (plrCmpWhy(o.p, o.c)) o.c = o.p === 'ytd' ? 'yoy' : 'prev';
  if (o.b !== 'SP' && o.b !== 'CPC') o.b = plrBrands().length > 1 ? 'ALL' : plrBrands()[0] || 'SP';
  if (o.p !== 'week' && o.p !== 'month' && o.p !== 'quarter') o.k = '';
  if (o.p !== 'custom') { o.from = ''; o.to = ''; }
  return o;
}
function plrViewRead() {
  const h = typeof pkHashGet === 'function' ? pkHashGet('plaudit') : {};
  if (h.p) return plrViewFix(h);
  const saved = plrStoreGet(PLR_KEY.view(), null) || {}, cv = Object.assign({}, saved.cv);
  // kept before both views started on "vs previous" (dv 2): a 6-week average was that view's start, so the new start is used once
  if (saved.dv !== 2) {
    if (saved.c === 'avg6' && !(saved.v === 'wbw' && saved.cv)) saved.c = '';
    if (cv.table === 'avg6') delete cv.table;
  }
  PLR.cv = cv;
  return plrViewFix(saved);
}
// Write the view into the address (push: a Back step; replace: no step) and keep the person's choice (not the week itself: a week
// later the latest week is the one wanted).
function plrViewWrite(push) {
  const v = PLR.view;
  PLR.cv[v.v] = v.c;
  plrStoreSet(PLR_KEY.view(), { b: v.b, p: v.p, c: v.c, from: v.from, to: v.to, v: v.v, m: v.m, n: v.n, t: v.t, cv: PLR.cv, dv: 2 });
  if (typeof TAB_NOW !== 'undefined' && TAB_NOW !== 'plaudit') return;
  try {
    // the Week by week settings only when not the default (a plain link stays short)
    const want = pkHref('plaudit', { b: v.b, p: v.p, k: v.k, c: v.c, from: v.from, to: v.to, v: v.v === 'wbw' ? 'wbw' : '',
      m: v.m !== WBW_DEF.m ? v.m : '', n: v.n !== WBW_DEF.n ? v.n : '', t: v.t !== WBW_DEF.t ? v.t : '' });
    if (location.hash === want) return;
    const how = push && (typeof TAB_HASH === 'undefined' || TAB_HASH === 'push') ? 'pushState' : 'replaceState';
    history[how](history.state, '', location.pathname + location.search + want);
  } catch (e) { /* no address to write */ }
}
function plrColsRead() {
  const saved = plrStoreGet(PLR_KEY.cols(), null);
  const keys = Array.isArray(saved) ? saved.filter(k => PLR_COLS.some(c => c.k === k)) : PLR_COLS.filter(c => c.def).map(c => c.k);
  return new Set(['product', ...keys]);
}
const plrColsShown = () => PLR_COLS.filter(c => c.fixed || PLR.cols.has(c.k));

/* ==================================================================================================================
 * THE FIGURES: Variation Insights' model (one shared loader), rebuilt only when what was read changes.
 * ================================================================================================================== */
function plrDataVer() {
  const L = typeof VINS !== 'undefined' ? VINS.L : null;
  if (!L) return '';
  const M = VINS.mon, ads = M && M.adMState ? Object.values(M.adMState).map(x => Object.values(x).join('')).join('/') : '';
  return [L.at, M ? (M.done ? 'd' + M.at : M.err ? 'e' : 'l') : '-', ads, JSON.stringify(L.stockAt || {}), Object.values(L.c || {}).map(c => (c && c.at) || '').join(',')].join('|');
}
function plrModelD() {
  const v = plrDataVer();
  if (!v) return null;
  if (PLR.D && PLR.Dv === v) return PLR.D;
  PLR.D = vinsBuild(vinsRawOf(VINS.L, VINS.mon));
  PLR.Dv = v;
  PLR.M = null;
  return PLR.D;
}
// The extras plr-calc.js takes: the daily caches (a Custom range), whether the monthly orders are still being read, the ad months pending
function plrExtras() {
  const L = VINS.L, today = L.today, daily = L.c.dailyAsin && L.c.dailyAsin.d;
  const M = VINS.mon, adWait = {};
  if (M && M.ad && M.ad.jobs) M.ad.jobs.forEach(j => { if (!j.done) (adWait[j.b] || (adWait[j.b] = {}))[j.m] = true; });
  const A = PLR.adsDay;
  return { today, yest: vinsAdd(today, -1), daily: daily && daily.d, dailyFrom: (daily && daily.from) || vinsAdd(today, -45),
    adsDay: A && A.d, adsDayFrom: A && A.from, adsDayTo: A && A.to, adsDayState: A ? '' : 'reading', monLoading: !!(M && !M.done && !M.err), adWait };
}
// A child ASIN's parent, from Listing Health (an ASIN with no parent recorded is its own parent)
function plrParentMap() {
  const src = [HEALTH.SP && HEALTH.SP.rows, HEALTH.CPC && HEALTH.CPC.rows];
  if (PLR.pm && PLR.pmSrc && PLR.pmSrc[0] === src[0] && PLR.pmSrc[1] === src[1]) return PLR.pm;
  const m = {};
  ['SP', 'CPC'].forEach(b => ((HEALTH[b] && HEALTH[b].rows) || []).forEach(r => {
    const a = String(r.asin || '').trim().toUpperCase(), p = String(r.parent || '').trim().toUpperCase();
    if (!a) return;
    const k = b + '|' + a;
    if (p && (!m[k] || m[k] === a)) m[k] = p;
    else if (!m[k]) m[k] = a;
  }));
  PLR.pm = m; PLR.pmSrc = src;
  return m;
}
// the monthly ad reports Amazon is still building: the reason shown for missing ad figures changes with them
function plrAdWaitKey() {
  const A = typeof VINS !== 'undefined' && VINS.mon && VINS.mon.ad;
  return A ? A.state + ':' + A.jobs.filter(j => !j.done).map(j => j.b + j.m).join(',') : '';
}
function plrModelNow() {
  const D = plrModelD();
  if (!D) return null;
  const key = PLR.Dv + '#' + plrViewKey() + '#' + (PLR.adsDay ? PLR.adsDay.at : '') + '#' + (H_LOADED ? 'h' : '') + '#' + plrAdWaitKey();
  if (PLR.M && PLR.Mv === key) return PLR.M;
  const pm = plrParentMap(), v = PLR.view;
  const health = {};
  ['SP', 'CPC'].forEach(b => { health[b] = (HEALTH[b] && HEALTH[b].rows) || []; });
  PLR.M = plrModel({ D, X: plrExtras(), kind: v.p, key: v.k, from: v.from, to: v.to, cmp: v.c, brands: plrBrandSel(),
    parentOf: (b, a) => pm[b + '|' + a] || a, health });
  PLR.M.byKey = new Map(PLR.M.rows.map(r => [r.key, r]));
  PLR.Mv = key;
  PLR.dec = '';
  return PLR.M;
}
// A parent's category: the commonest of its sizes' (Variation Insights' catalogue)
function plrCatOf(r) {
  const D = PLR.D, n = {};
  if (!D) return '';
  (r.kids || []).forEach(k => { const c = k.item >= 0 && D.items[k.item] ? D.items[k.item].cat : ''; if (c) n[c] = (n[c] || 0) + 1; });
  return Object.keys(n).sort((a, b) => n[b] - n[a])[0] || '';
}
// Each parent's name, photo, launch age and suggested action (the names, photos and launch dates may land after the figures)
function plrDecorate(M) {
  const key = PLR.Mv + '#' + (PNAME_LOADED ? 1 : 0) + Object.keys(D_IMG).length + '#' + Object.keys(LAUNCH.SP || {}).length + Object.keys(LAUNCH.CPC || {}).length;
  if (PLR.dec === key) return;
  PLR.dec = key;
  const today = sdToday(), span = M.span, c = M.cmpSpan;
  const ctx = { weeks: span.nDays / 7, pw: 'in ' + span.label, cw: c && c.ok ? (c.avg ? 'the 6-week average' : c.label) : 'the comparison' };
  const kidsOf = {};
  ['SP', 'CPC'].forEach(b => ((HEALTH[b] && HEALTH[b].rows) || []).forEach(r => {
    const p = String(r.parent || r.asin || r.sku || '').trim().toUpperCase();
    if (p) (kidsOf[b + '|' + p] || (kidsOf[b + '|' + p] = [])).push(r);
  }));
  M.rows.forEach(r => {
    const kids = kidsOf[r.key] || [];
    r.title = parentName(r.brand, r.parent, (kids[0] && kids[0].title) || '') || r.parent;
    r.img = D_IMG[r.parent] || '';
    const L = plLaunchOf(r.brand, r.parent, kids);
    r.launch = L.date; r.launchSure = L.sure;
    r.ageDays = L.date ? Math.floor((Date.parse(today + 'T00:00:00Z') - Date.parse(L.date + 'T00:00:00Z')) / 86400000) : null;
    r.type = r.ageDays == null ? '?' : r.ageDays < PL_NEW_DAYS ? 'New' : 'Old';
    const act = plAction(r, ctx);
    r.action = act.a; r.why = act.why;
    // the category (the commonest of its sizes'), shown and filtered on in both views
    r.cat = plrCatOf(r);
    // the names the side panel and the parent card read (plr-insights.js)
    r.stock = r.q; r.lwSales = r.s; r.lwUnits = r.u; r.lwSpend = r.sp; r.lwSess = r.ss; r.avgSales = r.sC; r.avgSess = r.ssC; r.diff = r.ch;
  });
  if (typeof plrxMark === 'function') plrxMark(M.rows, span.from, span.to);
}

/* ==================================================================================================================
 * OPENING THE TAB: the last visit's copy at once (or skeletons), every source read at the same time, the table as soon as the figures
 * and Listing Health are in; names, photos, launch dates, ranks and the daily ad figures redraw it as they land.
 * ================================================================================================================== */
async function ensurePlaudit() {
  PLR.t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  if (!PLR.wired) plrWire();
  const before = plrViewKey();
  PLR.view = plrViewRead();
  if (!PLR.cols) PLR.cols = plrColsRead();
  if (!PLR.dens) plrDensity(plrStoreGet(PLR_KEY.dens(), 'cosy'));
  plrBarDraw();
  plrStage();
  if (PLR.ready) { if (before !== plrViewKey()) PLR.open.clear(); if (typeof PLW !== 'undefined') PLW.scrolled = ''; renderPlaudit(); plrViewWrite(false); return; }
  if (!plrSnapPaint()) { plrSkeleton(); if (typeof plrStripDraw === 'function') plrStripDraw(null, true); }
  plrViewWrite(false);
  if (!PLR.loading) PLR.loading = plrLoadAll().finally(() => { PLR.loading = null; });
  return PLR.loading;
}
async function plrLoadAll() {
  plMsg('Loading the figures…');
  const side = [];
  // the figures (Variation Insights' loader: catalogue, weekly caches, stock, Sales Dashboard's days)
  const vins = vinsLoad(false).then(() => { if (VINS.err && !VINS.L) throw new Error(VINS.err); });
  const health = H_LOADED ? Promise.resolve() : loadHealthCache();
  side.push(PNAME_LOADED ? null : loadParentNames().catch(() => {}));
  side.push(loadLaunch().catch(() => {}));
  side.push(BSR_LOADED ? null : loadBsrCache().catch(() => {}));
  // the Deal Calendar (photos, and the deals for the badges: read only)
  side.push(Object.keys(D_IMG).length && typeof D_PLAN !== 'undefined' && (Object.keys(D_PLAN).length || D_HDA.length) ? null : loadDeals().catch(() => {}).then(() => { PLR.dealsRead = true; }));
  if (typeof chlLoad === 'function' && CHL.state === 'idle') chlLoad();
  side.push(plrAdsDayLoad());
  side.filter(Boolean).forEach(p => p.then(() => { if (PLR.ready && plrVisible()) plrSoon(); }));
  try {
    await Promise.all([vins, health]);
  } catch (e) {
    plMsg('The figures could not be read: ' + ((e && e.message) || e) + '. Press Refresh stock & ranks or open the tab again.', true);
    plrEmptyState('error', 'The figures could not be read', (e && e.message) || String(e));
    return;
  }
  PLR.ready = true;
  if (plrNeedsMonths()) vinsLoadMonths();
  plMsg('');
  renderPlaudit();
  plrArrive();
}
// The ad figures per day (the nightly adsAsinDay cache, shared with Sales Alerts through baCall): only a Custom range uses them
async function plrAdsDayLoad() {
  try {
    const r = await baCall({ cache: 'adsAsinDay' });
    const data = (r && r.data) || {}, d = data.d || {};
    let to = '';
    Object.values(d).forEach(byA => Object.values(byA || {}).forEach(byDay => Object.keys(byDay || {}).forEach(k => { if (k > to) to = k; })));
    PLR.adsDay = { d, from: data.from || '', to, at: data.at || 'read' };
  } catch (e) { PLR.adsDay = { d: null, from: '', to: '', at: 'failed' }; }
}
const plrNeedsMonths = () => PLR.view.p === 'month' || PLR.view.p === 'quarter' || PLR.view.p === 'ytd' || (PLR.view.p === 'custom' && PLR.view.from && PLR.view.from < vinsAdd(sdToday(), -45));
// One redraw for several things landing in the same moment
function plrSoon() {
  if (PLR.soon) return;
  PLR.soon = true;
  const go = () => { PLR.soon = false; if (plrVisible()) renderPlaudit(); };
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(go); else setTimeout(go, 0);
}

/* ==================================================================================================================
 * THE STAGE (the Sales Dashboard's look): the background's lines and dots, the place of the sticky bar, the grid's fade-in, the density.
 * ================================================================================================================== */
function plrStage() {
  const pane = $('panePlaudit');
  if (!pane || !pane.style || typeof sdcEdgesOf !== 'function') return;
  plrPlace();
  const svg = pane.querySelector('.sdx-lines');
  if (svg && !svg.firstChild) svg.innerHTML = sdcLinePaths(sdcSeeded(7));
  const still = !plrMoves() || sdcPhone();
  pane.classList.toggle('sdx-still', still);
  if (still) return;
  const colour = () => { if (!PLR.bg.c || ++PLR.bg.n % 60 === 0) { PLR.bg.n = PLR.bg.n || 0; PLR.bg.c = getComputedStyle(pane).getPropertyValue('--sx-dot').trim(); } return PLR.bg.c; };
  sdcDotsRun({ cv: $('plrDots'), st: PLR.bg, alive: () => plrVisible() && plrMoves() && !sdcPhone(), colour });
}
// Where things stick: under the app's top bar, and the table's height under this page's own bar
function plrPlace() {
  const pane = $('panePlaudit'), bar = $('plBar');
  if (!pane || !bar || !plrVisible()) return;
  const set = (k, v) => { if (pane.style.getPropertyValue(k) !== v) pane.style.setProperty(k, v); };
  set('--sdx-top', (typeof navTopH === 'function' ? navTopH() : 0) + 'px');
  set('--plr-bar', bar.offsetHeight + 'px');
  sdcEdgesOf(pane);
}
// The figures arriving: the table (or the grid) fades in
function plrArrive() {
  const el = $(PLR.view.v === 'wbw' ? 'plwWrap' : 'plWrap');
  if (plrMoves()) rvAnim(el, [{ opacity: 0.25 }, { opacity: 1 }], { duration: RV_MS.card, easing: 'ease-out' });
}
function plrDensity(d) {
  PLR.dens = d === 'compact' ? 'compact' : 'cosy';
  const pane = $('panePlaudit');
  if (pane && pane.dataset) pane.dataset.density = PLR.dens;
  plrPut('plDens', plrSeg('Row height', [['cosy', 'Comfortable'], ['compact', 'Compact']], PLR.dens, 'data-plr-d'));
}

/* ==================================================================================================================
 * THE BAR: the view, the brand, the period, which one, the comparison — drawn from the figures loaded (a kind with no figures yet still
 * shows, and loads them). A choice a period cannot have is greyed, with the reason on hover.
 * ================================================================================================================== */
function plrSeg(name, list, cur, attr, why) {
  return `<div class="sdx-seg" role="group" aria-label="${name}">` + list.map(([k, t]) => {
    const no = why ? why(k) : '';
    return `<button type="button" ${attr}="${k}" aria-pressed="${k === cur}"${no ? ` aria-disabled="true" title="${plrEsc(no)}"` : /^vs /.test(t) ? ` title="Compare: ${plrEsc(t)}"` : ''}>${plrEsc(t).replace(/^vs /, '<span class="plr-vs">vs </span>')}</button>`;
  }).join('') + '</div>';
}
function plrBarDraw() {
  if (!$('plPeriod')) return;
  const v = PLR.view, D = PLR.ready ? plrModelD() : null, all = plrBrands();
  let pick = '';
  if (v.p === 'week' || v.p === 'month' || v.p === 'quarter') {
    const keys = D ? plrKeys(D, v.p) : [];
    pick = `<select id="plPick" class="vins-pick" aria-label="${v.v === 'wbw' ? 'The newest ' + v.p + ' shown' : 'Which ' + v.p}"${keys.length ? '' : ' disabled'}>`
      + (keys.length ? '<optgroup label="Latest">' + keys.map((x, i) => `<option value="${i ? x.key : ''}"${(v.k ? x.key === v.k : !i) ? ' selected' : ''}>${plrEsc(x.label)}</option>`).join('').replace('</option>', '</option></optgroup><optgroup label="Earlier">') + '</optgroup>'
        : `<option>${v.p === 'week' || !D ? 'Loading…' : 'Reading the monthly orders…'}</option>`) + '</select>';
  } else if (v.p === 'custom') {
    const yest = vinsAdd(sdToday(), -1);
    pick = `<span class="plr-range"><input type="date" id="plFrom" aria-label="First day" value="${plrEsc(v.from)}" max="${yest}"><span aria-hidden="true">–</span>`
      + `<input type="date" id="plTo" aria-label="Last day" value="${plrEsc(v.to)}" max="${yest}"></span>`;
  }
  if ($('panePlaudit') && $('panePlaudit').classList) $('panePlaudit').classList.toggle('is-range', v.p === 'custom');
  plrPut('plViewSeg', plrSeg('View', [['table', 'Snapshot'], ['wbw', 'Week by week']], v.v, 'data-plr-v'));
  plrPut('plBrandSeg', plrSeg('Brand', all.length > 1 ? [['ALL', 'Ridhi + CPC'], ['SP', 'Ridhi'], ['CPC', 'CPC']] : all.map(b => [b, BRAND_NAME[b] || b]), v.b, 'data-plr-b'));
  plrPut('plPeriod', plrSeg('Period', v.v === 'wbw' ? PLR_KINDS.filter(x => PLR_GRAINS.includes(x[0])) : PLR_KINDS, v.p, 'data-plr-p') + pick);
  plrPut('plCmpSeg', plrSeg('Compare with', PLR_CMPS, v.c, 'data-plr-c', c => plrCmpWhy(v.p, c)));
  plrViewShow();
  plrSubDraw(PLR.ready ? PLR.M : null);
}
/** The one line under the headline, the only place that says the dates: "Ridhi + CPC · Dec 13–19, 2026 · against the week before". */
function plrSubTxt(M) {
  const v = PLR.view, who = v.b === 'ALL' ? 'Ridhi + CPC' : BRAND_NAME[v.b] || v.b;
  if (!M || !M.span) return who;
  if (!M.span.ok) return who + ' · ' + (M.span.label || (PLR_KINDS.find(x => x[0] === v.p) || ['', ''])[1]);
  const c = M.cmpSpan || {}, word = { week: 'week', month: 'month', quarter: 'quarter' }[v.p];
  const vs = c.none ? 'no comparison' : !c.ok ? 'no comparison: ' + c.why : 'against ' + (c.avg ? 'the 6-week average'
    : v.c === 'yoy' ? 'the same ' + (word || (v.p === 'ytd' ? 'months' : 'days')) + ' last year' : word ? 'the ' + word + ' before' : 'the ' + M.span.nDays + ' days before');
  return who + ' · ' + M.span.label + ' · ' + vs;
}
function plrSubDraw(M) {
  const el = $('plSub');
  if (!el || (PLR.snap && !M)) return;
  const txt = plrSubTxt(M), c = (M && M.cmpSpan) || {};
  if (el.textContent !== txt) el.textContent = txt;
  // the exact days, on hover
  el.title = M && M.span && M.span.ok ? M.span.from + ' to ' + M.span.to + ' (' + M.span.nDays + ' days)' + (c.ok && !c.none ? ' · against ' + c.label : '') + (M.span.src === 'day' ? ' · from the daily caches (last 45 days)' : '') : '';
}
// Which view is on screen: Snapshot's parts or the Week by week grid's (the summary, the bar, the filters and Jump to are shared)
function plrViewShow() {
  const w = PLR.view.v === 'wbw', hide = (id, h) => { const el = $(id); if (el) el.hidden = h; };
  hide('plWrap', w); hide('plwWrap', !w); hide('plWbwBar', !w); hide('plwLegend', !w);
  const pane = $('panePlaudit');
  if (pane && pane.classList && pane.classList.toggle) pane.classList.toggle('is-wbw', w);
  const cb = $('plCols') && $('plCols').parentNode;
  if (cb) cb.hidden = w;
  if (w && $('plColsPop') && !$('plColsPop').hidden) plrColsOpen(false);
  if (w && typeof plwBarDraw === 'function') plwBarDraw();
}
/* ---------- Jump to: the chips, and what they let through ---------- */
// The parents left after Listings and Category (the chips count these)
function plrPreFilter(rows) {
  const type = $('plType').value, cat = $('plCat') ? $('plCat').value : 'ALL';
  return rows.filter(r => (type === 'ALL' || r.type === type) && (cat === 'ALL' || r.cat === cat));
}
// A search looks at every parent: the chip is set aside while there is one
const plrSearch = () => $('plFilter').value.trim().toLowerCase();
const plrActOk = action => { const j = PL_JUMPS.find(x => x[0] === PLR.act); return !j || (!!action && j[2](action)); };
function plrJumpDraw(M) {
  const rows = plrPreFilter(M.rows);
  plrPut('plJump', '<span class="vins-jump-l">Jump to</span>' + PL_JUMPS.map(([k, t, fn]) => {
    const n = rows.filter(r => fn(r.action)).length, on = PLR.act === k;
    return `<button type="button" data-pl-jump="${k}" aria-pressed="${on}"${!n && !on ? ' disabled' : ''} title="${on ? 'Show every parent again' : 'Show only these parents'}">${plrEsc(t)}<b>${n.toLocaleString('en-US')}</b></button>`;
  }).join(''));
}
function plrSetView(patch, push) {
  const was = plrViewKey(), wasAll = plrViewKeyAll();
  // the other view: with its own comparison (its last one, else its default)
  if (patch.v && patch.v !== PLR.view.v && patch.c == null) patch = Object.assign({ c: PLR.cv[patch.v] || '' }, patch);
  const turned = patch.v && patch.v !== PLR.view.v;
  PLR.view = plrViewFix(Object.assign({}, PLR.view, patch));
  if (plrViewKeyAll() === wasAll) return;
  if (plrViewKey() !== was) { PLR.open.clear(); if (typeof PLW !== 'undefined') PLW.open.clear(); }
  if (turned) PLW.scrolled = '';                       // a hidden grid loses its place: it opens on the newest period again
  plrViewWrite(push !== false);
  plrBarDraw();
  if (PLR.ready && plrNeedsMonths()) vinsLoadMonths();
  renderPlaudit();
  if (turned) plrArrive();
}

/* ==================================================================================================================
 * DRAWING: the head (groups, columns, TOTAL), the first page of rows, the rest in the background; the message line; the insights.
 * ================================================================================================================== */
const PLR_NA = '<span class="ui-dim">—</span>';
const plrNa = why => `<span class="ui-dim plr-na" title="${plrEsc(why || 'No figure')}">—</span>`;
function plrFmt(f, v) {
  if (v == null || (typeof v === 'number' && !isFinite(v) && v !== Infinity)) return null;
  switch (f) {
    case 'money': return vinsMoney(v);
    case 'money2': return '$' + v.toFixed(2);
    case 'pct': return vinsPct(v);
    case 'int': return vinsInt(v);
    case 'x': return v.toFixed(2) + '×';
    case 'days': return vinsDaysTxt(v);
    default: return String(v);
  }
}
// Why a cell is "—": the column's family, the row, the model
function plrWhy(col, r, M) {
  const cmp = M.cmpSpan || {};
  if (col.k === 'spPar') return r.child ? (r.sp == null ? M.adWhy : 'The parent spent nothing on ads in this period.') : 'Shown on the size rows: each size\'s % of its parent\'s ad spend.';
  if (col.why === 'ad') {
    if (r.sp == null) return M.adWhy || 'No ad figures for this period.';
    if (col.k === 'acos' || col.k === 'roas') return 'No ad ' + (col.k === 'acos' ? 'sales' : 'spend') + ' in this period: it cannot be worked out.';
    if (col.k === 'ctr') return 'No impressions in this period.';
    if (col.k === 'cpc' || col.k === 'adCvr') return 'No clicks in this period.';
    if (col.k === 'tacos' || col.k === 'adShare') return 'No sales in this period.';
    if (col.k === 'spShare') return 'The brand choice spent nothing on ads in this period.';
    return M.adWhy;
  }
  if (col.why === 'sess') return r.ss == null ? (M.sessWhy || 'No sessions for this period.') : 'No sessions in this period: conversion cannot be worked out.';
  if (col.why === 'cmp') return cmp.none ? 'No comparison chosen.' : !cmp.ok ? cmp.why : 'Nothing sold in ' + cmp.label + ': no change to work out.';
  if (col.why === 'cmpAd') return cmp.none ? 'No comparison chosen.' : !cmp.ok ? cmp.why : r.sp == null ? M.adWhy : r.spC == null ? (M.cmpAdWhy || 'No ad figures for ' + cmp.label + '.') : 'No ad spend in ' + cmp.label + ': no change to work out.';
  if (col.why === 'stock') return r.q == null ? 'No saved stock for ' + (r.child ? 'this size' : 'these sizes') + ' (merchant-fulfilled, or not in the stock report).' : 'No stock and no sales.';
  if (col.k === 'share') return 'No sales in this period.';
  return 'No figure';
}
// One change cell: % and $ (Change: green up, red down; Ad spend change: amber up, red down)
function plrChg(pct, d, ad) {
  if (pct == null && d == null) return null;
  const up = (d || 0) >= 0, cls = up ? (ad ? 'is-amber' : 'is-up') : 'is-down';
  const money = d == null ? '' : (d >= 0 ? '+' : '−') + vinsMoney(Math.abs(d));
  return `<span class="plr-chg ${cls}">${pct == null ? '' : `<b>${vinsChg(pct)}</b>`}${money ? `<small>${pct == null ? money : '(' + money + ')'}</small>` : ''}</span>`;
}
const plrWaste = r => r.spShare != null && r.share != null && r.spShare >= VINS_CFG.wasteRatio * r.share && r.spShare - r.share >= VINS_CFG.wastePts;
function plrCell(col, r, M) {
  if (col.kidOnly && !r.child) return `<td class="num plr-c-${col.k}">${plrNa(plrWhy(col, r, M))}</td>`;
  let html = null;
  if (col.f === 'chg') html = r.ch == null && r.d == null ? null : plrChg(r.ch, r.d, false);
  else if (col.f === 'chgAd') html = r.spCh == null && r.spD == null ? null : plrChg(r.spCh, r.spD, true);
  else html = plrFmt(col.f, r[col.k]);
  if (html == null) return `<td class="num plr-c-${col.k}">${plrNa(plrWhy(col, r, M))}</td>`;
  if (col.bar) {
    const max = PLR.max[col.k] || 0, w = max > 0 ? Math.max(2, Math.min(100, r[col.k] / max * 100)) : 0;
    const dot = col.k === 'spShare' && plrWaste(r)
      ? `<i class="plr-dot" role="img" aria-label="Spending more than it earns" title="${plrEsc(vinsPct(r.spShare) + ' of the ad spend for ' + vinsPct(r.share) + ' of sales: spending more than it earns.')}"></i>` : '';
    html = `<span class="plr-barcell">${dot}<span class="plr-bar" aria-hidden="true"><i style="--w:${w.toFixed(1)}%"></i></span><span class="plr-bv">${html}</span></span>`;
  }
  return `<td class="num plr-c-${col.k}">${html}</td>`;
}
const PLR_CLOCK = '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>';
/** The product cell of both views: the photo · the name · "B0… · Ridhi · Pillow Cover" · the sizes chip, the action, the clock.
 *  x: { key, brand, parent, title, img, n, cat, action, why, extras }; attr: the chip's data attribute; open: are its sizes open. */
function plrProdHtml(x, attr, open) {
  const both = PLR.view.b === 'ALL' && plrBrands().length > 1;
  const pic = x.img ? `<img class="plr-pic" src="${plrEsc(plThumb(x.img))}" alt="" loading="lazy" decoding="async">` : `<span class="plr-pic plr-nopic" aria-hidden="true">${plrEsc(String(x.title || x.parent).replace(/^~\s*/, '').charAt(0).toUpperCase())}</span>`;
  const chip = x.n > 0 ? `<button type="button" class="plr-chip" ${attr}="${plrEsc(x.key)}" aria-expanded="${open}" title="${open ? 'Hide' : 'Show'} its sizes">${x.n} size${x.n === 1 ? '' : 's'} <span class="plr-caret" aria-hidden="true">▸</span></button>` : '';
  const act = PL_ACT_TAG[x.action] ? `<span class="plr-act" title="${plrEsc(x.why || '')}">${PL_ACT_TAG[x.action]}</span>` : '';
  const ids = [/^SKU:/.test(x.parent) ? `<span class="plr-asin">${plrEsc(x.parent.slice(4))}</span>` : plrAsin(x.parent),
    both ? `<span class="plr-brand">${plrEsc(BRAND_NAME[x.brand] || x.brand)}</span>` : '', x.cat ? `<span class="plw-cat">${plrEsc(x.cat)}</span>` : ''].filter(Boolean).join(' · ');
  return `<th scope="row" class="plr-prod"><div class="plr-pbox">${pic}<span class="plr-pm"><span class="plr-name" title="${plrEsc(x.title)}">${plrEsc(x.title)}</span>`
    + `<span class="plr-ids">${ids}</span><span class="plr-chips">${chip}${act}${x.extras || ''}</span></span></div></th>`;
}
const plrAsin = a => `<a class="plr-asin" href="https://www.amazon.com/dp/${encodeURIComponent(a)}" target="_blank" rel="noopener" title="Open on Amazon (new tab)">${plrEsc(a)}</a>`;
const plrProductCell = r => plrProdHtml(Object.assign({}, r, { extras: typeof plwProdExtras === 'function' ? plwProdExtras(r) : '' }), 'data-plr-open', PLR.open.has(r.key));
// A size's cell, of both views: { size, color, sku, asin }
function plrKidCell(k) {
  const what = [k.size && k.size !== 'Unknown' ? k.size : '', k.color && k.color !== 'Unknown' ? k.color : ''].filter(Boolean).join(' · ') || k.sku || k.asin;
  return `<th scope="row" class="plr-prod plr-kidp"><div class="plr-pbox"><i class="plr-sw" style="background:${plrEsc(vinsSwatch(k.color))}" aria-hidden="true"></i><span class="plr-pm"><span class="plr-name">${plrEsc(what)}</span>`
    + `<span class="plr-ids">${plrAsin(k.asin)}${k.sku ? ` · <span class="plr-sku">${plrEsc(k.sku)}</span>` : ''}</span></span></div></th>`;
}
function plrRowHtml(r, cols, M) {
  return `<tr class="plr-row${PLR.open.has(r.key) ? ' is-open' : ''}" data-pl-row="${plrEsc(r.key)}" tabindex="-1">${plrProductCell(r)}${cols.slice(1).map(c => plrCell(c, r, M)).join('')}</tr>`;
}
function plrKidsHtml(r, cols, M) {
  const s = PLR.sort, col = PLR_COLS.find(c => c.k === s.k);
  const kids = r.kids.slice().sort((a, b) => plrCmpVal(a, b, col, s.dir) || b.s - a.s);
  return kids.map(k => `<tr class="plr-kid" data-kid-of="${plrEsc(r.key)}">${plrKidCell(k)}${cols.slice(1).map(c => plrCell(c, k, M)).join('')}</tr>`).join('');
}
// Sort two rows on a column: numbers numerically, unknowns ("—") always last
function plrCmpVal(a, b, col, dir) {
  if (!col) return 0;
  if (col.k === 'product') return String(a.title || a.size || a.asin || '').localeCompare(String(b.title || b.size || b.asin || '')) * dir;
  const key = col.f === 'chg' ? 'ch' : col.f === 'chgAd' ? 'spCh' : col.k;
  const x = a[key], y = b[key], nx = x == null || Number.isNaN(x), ny = y == null || Number.isNaN(y);
  if (nx || ny) return nx && ny ? 0 : nx ? 1 : -1;
  return (x === y ? 0 : x > y ? 1 : -1) * dir;
}
function plrHeadHtml(cols, t, M) {
  const groups = [];
  cols.forEach(c => { const g = groups[groups.length - 1]; if (g && g.g === c.g) g.n++; else groups.push({ g: c.g, n: 1 }); });
  const gname = g => (PLR_GROUPS.find(x => x[0] === g) || [g, g])[1];
  const s = PLR.sort;
  const th = c => {
    const on = s.k === c.k, aria = on ? (s.dir > 0 ? 'ascending' : 'descending') : 'none';
    return `<th scope="col" class="${c.fixed ? 'plr-prod' : 'num'} plr-g-${c.g} plr-c-${c.k}" aria-sort="${aria}"><button type="button" class="plr-th" data-pl-sort="${c.k}"${c.tip ? ` title="${plrEsc(c.tip)}"` : ''}>${plrEsc(c.t)}<span class="plr-arrow" aria-hidden="true">${on ? (s.dir > 0 ? '↑' : '↓') : ''}</span></button></th>`;
  };
  const tot = `<th scope="row" class="plr-prod plr-totl">TOTAL <small>${t.n.toLocaleString('en-US')} parent${t.n === 1 ? '' : 's'}</small></th>` + cols.slice(1).map(c => plrCell(c, t, M)).join('');
  return '<thead>'
    + `<tr class="plr-grp">${groups.map(g => `<th scope="colgroup" colspan="${g.n}" class="plr-g-${g.g}${g.g === 'product' ? ' plr-prod' : ''}">${plrEsc(gname(g.g))}</th>`).join('')}</tr>`
    + `<tr class="plr-hd">${cols.map(th).join('')}</tr>`
    + `<tr class="plr-tot">${tot}</tr></thead>`;
}
function plrSkeleton() {
  if (PLR.view.v === 'wbw' && typeof plwSkeleton === 'function') { plwSkeleton(); return; }
  const t = $('plTable');
  if (!t) return;
  const cols = plrColsShown();
  t.setAttribute('aria-busy', 'true');
  t.innerHTML = `<thead><tr class="plr-hd">${cols.map(c => `<th class="${c.fixed ? 'plr-prod' : 'num'}">${plrEsc(c.t)}</th>`).join('')}</tr></thead><tbody>`
    + Array.from({ length: 10 }, () => `<tr class="plr-sk">${cols.map((c, i) => `<td${i ? '' : ' class="plr-prod"'}><span class="pk-skel"></span></td>`).join('')}</tr>`).join('') + '</tbody>';
}
function plrEmptyState(kind, head, text) {
  if (PLR.view.v === 'wbw' && typeof plwEmpty === 'function') { plwEmpty(kind, head, text); return; }
  const t = $('plTable');
  if (!t) return;
  t.removeAttribute('aria-busy');
  t.innerHTML = `<tbody><tr><td class="plr-state is-${kind}"><b>${plrEsc(head)}</b>${text ? `<span>${plrEsc(text)}</span>` : ''}</td></tr></tbody>`;
}

/** Draw everything from the figures already loaded (no download: a period that needs the monthly orders starts them once). */
function renderPlaudit() {
  if (!PLR.ready) return;
  const M = plrModelNow();
  plrBarDraw();
  if (!M) return;
  PLR.snap = false;
  const t = $('plTable');
  plrSubDraw(M);
  if (!M.span.ok) {
    PLR.rows = []; PLR.total = null; PLR.info = { every: [], model: M, span: M.span, cmpSpan: null };
    if (M.loading) { plrSkeleton(); plMsg(M.why + (typeof vinsMonTxt === 'function' && VINS.mon ? ' ' + vinsMonTxt(VINS.mon) : '')); }
    else { plrEmptyState('empty', 'Nothing to show for this period', M.why); plMsg(''); }
    if (typeof plrStripDraw === 'function') plrStripDraw(null, !!M.loading);
    plrPut('plJump', '');
    if (typeof plrxAfter === 'function') plrxAfter(PLR.info);
    return;
  }
  plrDecorate(M);
  plrCatsDraw(M);
  plrJumpDraw(M);
  plrBannerDraw(M);
  plMsg(M.span.src !== 'week' && VINS.mon && !VINS.mon.done && typeof vinsMonTxt === 'function' ? vinsMonTxt(VINS.mon) : '');
  if (typeof plrStripDraw === 'function') plrStripDraw(M);
  // --- Week by week: its own grid, from the same figures (sales/plr-wbw.js) ---
  if (PLR.view.v === 'wbw' && typeof plwRender === 'function') {
    PLR.info = { every: M.rows, model: M, span: M.span, cmpSpan: M.cmpSpan, shown: M.rows };
    plwRender(M);
    if (typeof plrxAfter === 'function') plrxAfter(PLR.info);
    return;
  }
  // --- the filters: Listings and Category, then the search, or (with no search) the Jump to chip ---
  const q = plrSearch(), every = plrPreFilter(M.rows);
  let rows = every;
  if (q) rows = rows.filter(r => (r.parent + ' ' + r.title + ' ' + r.kids.map(k => k.asin + ' ' + k.sku).join(' ')).toLowerCase().includes(q));
  else rows = rows.filter(r => plrActOk(r.action));
  // --- the sort (Sales ↓ first) ---
  const col = PLR_COLS.find(c => c.k === PLR.sort.k) || PLR_COLS[1];
  rows = rows.slice().sort((a, b) => plrCmpVal(a, b, col, PLR.sort.dir) || b.s - a.s);
  PLR.rows = rows;
  PLR.total = plrTotal(rows, M.T, { n: M.span.nDays });
  PLR.max = { share: Math.max(0, ...rows.map(r => r.share || 0)), spShare: Math.max(0, ...rows.map(r => r.spShare || 0)) };
  PLR.info = { every, model: M, span: M.span, cmpSpan: M.cmpSpan, shown: rows };
  // --- the table: the head, the first page now, the next two in the background, the rest when reached ---
  const cols = plrColsShown();
  PLR.gen++;
  const gen = PLR.gen;
  t.removeAttribute('aria-busy');
  PLR.drawn = Math.min(rows.length, PLR_PAGE);
  t.innerHTML = plrHeadHtml(cols, PLR.total, M) + '<tbody>'
    + (rows.length ? rows.slice(0, PLR.drawn).map(r => plrRowHtml(r, cols, M) + (PLR.open.has(r.key) ? plrKidsHtml(r, cols, M) : '')).join('') + plrSentinel(cols)
      : `<tr><td colspan="${cols.length}" class="plr-state is-empty"><b>Nothing matches</b><span>${q ? 'No parent, size or SKU contains “' + plrEsc(q) + '”.' : 'No parent is left after the filters: press the Jump to button again to see all, or pick another category.'}</span></td></tr>`)
    + '</tbody>';
  plrPinHead();
  if (!PLR.firstMs) PLR.firstMs = Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - PLR.t0);
  [1, 2].forEach(n => setTimeout(() => { if (PLR.gen === gen) plrMore(); }, 30 * n));
  if (typeof plrxAfter === 'function') plrxAfter(PLR.info);
  plrSnapSave();
}
// The nightly cross-check's held weeks, when the period has one
function plrBannerDraw(M) {
  const banner = $('plCheckBanner');
  if (!banner) return;
  const held = (VINS.L.held || []).filter(h => M.span.src === 'week' && M.span.pos.some(p => M.span.G.keys[p] === h.wk));
  banner.classList.toggle('hide', !held.length);
  banner.textContent = held.length ? 'The nightly cross-check held back ' + held.map(h => (BRAND_NAME[h.b] || h.b) + ' ' + vinsLabel('week', h.wk)).join(', ')
    + ': its weekly figures did not match the account\'s daily total. They are shown, but check them on Sales Check.' : '';
}
// The Category filter: the categories of the parents in the model (the choice kept while it still exists)
function plrCatsDraw(M) {
  const sel = $('plCat');
  if (!sel) return;
  const cats = [...new Set(M.rows.map(r => r.cat).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const key = cats.join('|');
  if (sel.dataset.k === key) return;
  const cur = sel.value;
  sel.innerHTML = '<option value="ALL">Every category</option>' + cats.map(c => `<option${c === cur ? ' selected' : ''}>${plrEsc(c)}</option>`).join('');
  sel.dataset.k = key;
  if (cur !== 'ALL' && !cats.includes(cur)) sel.value = 'ALL';
}
const plrSentinel = cols => (PLR.drawn < PLR.rows.length ? `<tr class="plr-more"><td colspan="${cols.length}"><span class="pk-skel"></span> ${(PLR.rows.length - PLR.drawn).toLocaleString('en-US')} more parents…</td></tr>` : '');
// The next page of parent rows (and the sizes of any open parent among them)
function plrMore() {
  const t = $('plTable'), M = PLR.M;
  if (!t || !M || !t.tBodies[0] || PLR.drawn >= PLR.rows.length) return;
  const cols = plrColsShown(), tb = t.tBodies[0], from = PLR.drawn, to = Math.min(PLR.rows.length, from + PLR_PAGE);
  const old = tb.querySelector('tr.plr-more');
  if (old) old.remove();
  PLR.drawn = to;
  tb.insertAdjacentHTML('beforeend', PLR.rows.slice(from, to).map(r => plrRowHtml(r, cols, M) + (PLR.open.has(r.key) ? plrKidsHtml(r, cols, M) : '')).join('') + plrSentinel(cols));
  plrWatch();
}
// The rest when scrolled to: the "more parents" row coming into view draws the next page
function plrWatch() {
  const row = document.querySelector('#plTable tr.plr-more');
  if (!row) return;
  if (typeof IntersectionObserver !== 'function') { plrMore(); return; }
  if (!PLR.io) PLR.io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) plrMore(); }, { root: $('plWrap'), rootMargin: '300px' });
  PLR.io.disconnect();
  PLR.io.observe(row);
}
// The TOTAL row sits under the two heading rows (measured once the table is in: reading a height earlier would lay it out twice)
function plrPinHead() {
  const go = () => {
    const t = $('plTable');
    if (!t) return;
    const g = t.querySelector('tr.plr-grp'), h = t.querySelector('tr.plr-hd');
    const gh = g ? Math.round(g.getBoundingClientRect().height) : 0, hh = h ? Math.round(h.getBoundingClientRect().height) : 0;
    t.style.setProperty('--plr-h1', gh + 'px');
    t.style.setProperty('--plr-h2', gh + hh + 'px');
  };
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(go); else go();
}
// Size rows sliding in under their parent, and fading out (✨ off or "reduce motion": at once)
function plrKidsIn(rows) {
  if (!plrMoves()) return;
  rows.slice(0, 40).forEach((r, i) => rvAnim(r, [{ opacity: 0, transform: 'translateY(-8px)' }, { opacity: 1, transform: 'none' }],
    { duration: RV_MS.open, delay: Math.min(i, RV_STAGGER_MAX) * RV_MS.stagger, easing: RV_OUT, fill: 'backwards' }));
}
function plrKidsOut(rows) {
  if (!plrMoves()) { rows.forEach(r => r.remove()); return; }
  rows.forEach(r => { r.classList.add('is-leaving'); rvAnim(r, [{ opacity: 1 }, { opacity: 0 }], { duration: RV_MS.shut, easing: 'ease-out', fill: 'forwards' }); });
  setTimeout(() => rows.forEach(r => r.remove()), RV_MS.shut);
}
// Open or close a parent's sizes, in place (built only now)
function plrToggle(key) {
  const t = $('plTable'), r = PLR.rows.find(x => x.key === key);
  if (!t || !r) return;
  const tr = t.querySelector(`tr[data-pl-row="${CSS.escape(key)}"]`), btn = tr && tr.querySelector('[data-plr-open]');
  const kids = () => [...t.querySelectorAll(`tr[data-kid-of="${CSS.escape(key)}"]:not(.is-leaving)`)];
  if (PLR.open.has(key)) {
    PLR.open.delete(key);
    plrKidsOut(kids());
  } else {
    PLR.open.add(key);
    if (tr) tr.insertAdjacentHTML('afterend', plrKidsHtml(r, plrColsShown(), PLR.M));
    plrKidsIn(kids());
  }
  if (tr) tr.classList.toggle('is-open', PLR.open.has(key));
  if (btn) { btn.setAttribute('aria-expanded', String(PLR.open.has(key))); btn.title = (PLR.open.has(key) ? 'Hide' : 'Show') + ' its sizes'; }
}

/* ---------- the last visit's first page, kept per person in this browser: on screen at once while the figures load ---------- */
function plrSnapSave() {
  if (PLR.view.v === 'wbw') return;
  const now = Date.now();
  if (now - PLR.snapAt < 3000) return;
  PLR.snapAt = now;
  try {
    const t = $('plTable'), head = t.tHead ? t.tHead.outerHTML : '', rows = [...(t.tBodies[0] || { rows: [] }).rows].filter(r => r.classList.contains('plr-row')).slice(0, PLR_PAGE).map(r => r.outerHTML).join('');
    const snap = { v: 2, view: plrViewKey(), cols: [...PLR.cols].join(','), at: now, head, rows, sub: $('plSub').textContent, ins: typeof plwStripKeep === 'function' ? plwStripKeep() : '', jump: $('plJump').innerHTML };
    if (PLR.act || plrSearch()) return;               // only the whole list is kept
    if (JSON.stringify(snap).length < 600000) plrStoreSet(PLR_KEY.snap(), snap);
  } catch (e) { /* no copy kept: the skeletons show next time */ }
}
function plrSnapPaint() {
  const s = plrStoreGet(PLR_KEY.snap(), null), t = $('plTable');
  if (PLR.view.v === 'wbw') return false;
  if (!s || s.v !== 2 || s.view !== plrViewKey() || s.cols !== [...PLR.cols].join(',') || !t || Date.now() - s.at > 7 * 864e5) return false;
  t.innerHTML = s.head + '<tbody>' + s.rows.replace(/ aria-expanded="true"/g, ' aria-expanded="false"').replace(/ is-open/g, '') + '</tbody>';
  t.setAttribute('aria-busy', 'true');
  if (s.ins && typeof plwStripBack === 'function') plwStripBack(s.ins);
  if ($('plJump')) $('plJump').innerHTML = s.jump || '';
  $('plSub').textContent = s.sub || '';
  plMsg('Your last visit\'s figures · updating…');
  PLR.snap = true;
  if (!PLR.firstMs) PLR.firstMs = Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - PLR.t0);
  plrPinHead();
  return true;
}

/* ==================================================================================================================
 * THE COLUMN PICKER: groups and columns, kept per person; Reset to the default set.
 * ================================================================================================================== */
function plrColsDraw() {
  const box = $('plColsPop');
  if (!box) return;
  const on = PLR.cols;
  box.innerHTML = '<div class="plr-pop-h"><b id="plColsH">Columns</b><button type="button" class="ghost plr-pop-x" data-plr-cols="close" aria-label="Close (Esc)">✕</button></div>'
    + PLR_GROUPS.filter(g => g[0] !== 'product').map(([g, name]) => {
      const list = PLR_COLS.filter(c => c.g === g), n = list.filter(c => on.has(c.k)).length;
      return `<fieldset class="plr-fs"><legend><label><input type="checkbox" data-plr-grp="${g}"${n === list.length ? ' checked' : ''}${n && n < list.length ? ' data-mixed="1"' : ''}> ${plrEsc(name)}</label></legend>`
        + list.map(c => `<label class="plr-ck"><input type="checkbox" data-plr-col="${c.k}"${on.has(c.k) ? ' checked' : ''}> ${plrEsc(c.t)}</label>`).join('') + '</fieldset>';
    }).join('')
    + '<div class="plr-pop-f"><button type="button" class="ghost" data-plr-cols="reset">Reset to default</button><span class="muted">Kept for you on this browser. Export has every column.</span></div>';
  box.querySelectorAll('input[data-mixed]').forEach(i => { i.indeterminate = true; });
}
function plrColsOpen(open) {
  const box = $('plColsPop'), btn = $('plCols');
  if (!box || !btn) return;
  const show = open == null ? box.hidden : open;
  if (show) plrColsDraw();
  box.hidden = !show;
  btn.setAttribute('aria-expanded', String(show));
  if (show) { const f = box.querySelector('input'); if (f) f.focus(); } else if (open === false) btn.focus();
}
function plrColsSet(keys) {
  PLR.cols = new Set(['product', ...keys]);
  plrStoreSet(PLR_KEY.cols(), [...PLR.cols].filter(k => k !== 'product'));
  plrColsDraw();
  if (PLR.ready) renderPlaudit(); else plrSkeleton();
}

/* ==================================================================================================================
 * EXPORT (Excel): every column (whatever the picker hides) and every size under its parent; the TOTAL first.
 * ================================================================================================================== */
function plrExportSpec() {
  if (PLR.view.v === 'wbw' && typeof plwExportSpec === 'function') return plwExportSpec();
  const M = PLR.M;
  if (!M || !M.span.ok) return null;
  const pct = v => (plrOk(v) ? Math.round(v * 10000) / 100 : null), num = v => (plrOk(v) ? v : null);
  const cols = [['Row', 'text', x => x.lvl], ['Brand', 'text', x => (x.r.brand ? BRAND_NAME[x.r.brand] || x.r.brand : null)], ['Parent ASIN', 'text', x => x.r.parent || null],
    ['ASIN', 'text', x => x.r.asin || null], ['SKU', 'text', x => x.r.sku || null], ['Name', 'text', x => (x.r.child ? null : x.r.title || null)],
    ['Category', 'text', x => (x.r.child ? null : x.r.cat || null)], ['Size', 'text', x => (x.r.child && x.r.size !== 'Unknown' ? x.r.size : null)], ['Colour', 'text', x => (x.r.child && x.r.color !== 'Unknown' ? x.r.color : null)],
    ['Action', 'text', x => (x.r.child ? null : x.r.action || null)]];
  PLR_COLS.slice(1).forEach(c => {
    if (c.f === 'chg') { cols.push(['Change %', 'pct', x => pct(x.r.ch)], ['Change $', 'money', x => num(x.r.d)]); return; }
    if (c.f === 'chgAd') { cols.push(['Ad spend change %', 'pct', x => pct(x.r.spCh)], ['Ad spend change $', 'money', x => num(x.r.spD)]); return; }
    const t = c.f === 'pct' ? 'pct' : c.f === 'money' || c.f === 'money2' ? 'money' : c.f === 'int' ? 'int' : 'num';
    cols.push([c.t + (c.f === 'pct' ? ' %' : ''), t, x => { const v = x.r[c.k]; return c.f === 'pct' ? pct(v) : v === Infinity ? null : num(v); }]);
  });
  cols.push(['Sales in the comparison', 'money', x => num(x.r.sC)], ['Ad spend in the comparison', 'money', x => num(x.r.spC)]);
  const list = [{ lvl: 'TOTAL', r: Object.assign({ title: PLR.total.n + ' parents' }, PLR.total) }];
  PLR.rows.forEach(r => { list.push({ lvl: 'Parent', r }); r.kids.slice().sort((a, b) => b.s - a.s).forEach(k => list.push({ lvl: 'Size', r: k })); });
  const L = VINS.L, c = M.cmpSpan;
  return { page: 'Parent Performance', brand: PLR.view.b === 'ALL' ? 'Ridhi + CPC' : BRAND_NAME[PLR.view.b] || PLR.view.b, from: M.span.from, to: M.span.to,
    winNote: c.none ? 'no comparison' : c.ok ? 'compared with ' + c.label : 'no comparison: ' + c.why,
    sources: VINS_CACHES.map(([n, l]) => [l, ((L.c || {})[n] || {}).at || '']).concat([['Ad figures per day', (PLR.adsDay && PLR.adsDay.at) || ''], ['Stock', Object.values(L.stockAt || {}).join(' · ')]]),
    filters: [['Listings', $('plType').value === 'ALL' ? '' : $('plType').selectedOptions[0].textContent], ['Action', plrSearch() || !PLR.act ? '' : PL_JUMPS.find(x => x[0] === PLR.act)[1]],
      ['Category', $('plCat') && $('plCat').value !== 'ALL' ? $('plCat').value : ''], ['Search', $('plFilter').value.trim()]],
    totals: [['Sales', PLR.total.s, 'money'], ['Ad spend', PLR.total.sp, 'money']].filter(x => x[1] != null),
    sheets: [pkSheet('Parent Performance', cols, list)],
    note: 'Every column and every size, whatever the column picker shows. "—" on screen is an empty cell here: the source holds no such figure.' };
}

/* ==================================================================================================================
 * THE CONTROLS (wired once)
 * ================================================================================================================== */
// The grid's columns are fitted to its width (plr-wbw.js plwFit): again when that changes
function plrRefit() {
  const w = $('plwWrap') && !$('plwWrap').hidden ? $('plwWrap').clientWidth : 0;
  if (!w || w === PLR.gridW) return;
  PLR.gridW = w;
  if (typeof plwPinHead === 'function') plwPinHead();
}
// The search box waits a quarter of a second after the last key (as Sales Analysis'): one redraw for one name, not one a letter.
let PLR_TYPE_T = 0;
const plrDraw = () => { clearTimeout(PLR_TYPE_T); if (PLR.ready) renderPlaudit(); };
const plrTyped = () => { clearTimeout(PLR_TYPE_T); PLR_TYPE_T = setTimeout(plrDraw, 250); };
function plrWire() {
  PLR.wired = true;
  ['plType', 'plCat'].forEach(id => { if ($(id)) $(id).addEventListener('input', plrDraw); });
  if ($('plFilter')) $('plFilter').addEventListener('input', plrTyped);
  if (typeof plwWire === 'function') plwWire();
  // the pills: the view, the brand, the period, the comparison (plrPut gives the focus back)
  $('plBar').addEventListener('click', e => {
    const b = e.target.closest('[data-plr-v], [data-plr-b], [data-plr-p], [data-plr-c]');
    if (!b || b.getAttribute('aria-disabled') === 'true') return;
    const d = b.dataset;
    if (d.plrV) plrSetView({ v: d.plrV }, true);
    else if (d.plrB) plrSetView({ b: d.plrB }, true);
    else if (d.plrC) plrSetView({ c: d.plrC }, true);
    else {
      const patch = { p: d.plrP, k: '' };
      if (patch.p === 'custom' && !PLR.view.from) {   // a first custom range: the last complete week, as a start
        const D = PLR.ready ? plrModelD() : null, w = D ? (plrKeys(D, 'week')[0] || {}).key : '';
        if (w) { patch.from = w; patch.to = vinsAdd(w, 6); }
      }
      plrSetView(patch, true);
    }
  });
  $('plPeriod').addEventListener('change', e => {
    if (e.target.id === 'plPick') plrSetView({ k: e.target.value }, true);
    if (e.target.id === 'plFrom' || e.target.id === 'plTo') plrSetView({ from: $('plFrom').value, to: $('plTo').value }, true);
  });
  // Jump to: only these parents; the same chip again: all
  $('plJump').addEventListener('click', e => {
    const b = e.target.closest('[data-pl-jump]');
    if (!b || !PLR.ready) return;
    PLR.act = PLR.act === b.dataset.plJump ? '' : b.dataset.plJump;
    renderPlaudit();
  });
  $('plDens').addEventListener('click', e => {
    const b = e.target.closest('[data-plr-d]');
    if (!b) return;
    plrDensity(b.dataset.plrD);
    plrStoreSet(PLR_KEY.dens(), PLR.dens);
    plrPinHead();
    if (typeof plwPinHead === 'function') plwPinHead();
  });
  $('plMsg').addEventListener('click', () => plMsg(''));
  // the pinned column's shadow while something is scrolled under it
  ['plWrap', 'plwWrap'].forEach(id => $(id).addEventListener('scroll', e => { const w = e.currentTarget; w.classList.toggle('is-side', w.scrollLeft > 2); }, { passive: true }));
  if (typeof ResizeObserver === 'function') { const ro = new ResizeObserver(() => { plrPlace(); plrRefit(); }); ro.observe($('plBar')); ro.observe($('panePlaudit')); }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && plrVisible()) plrStage(); });
  document.addEventListener('click', e => { if (e.target.closest && e.target.closest('#fxBtn') && plrVisible()) setTimeout(plrStage, 0); });
  // the table: sort, open a parent's sizes, a row opens the side panel (plr-insights.js)
  $('plTable').addEventListener('click', e => {
    if (PLR.snap) return;
    const s = e.target.closest('[data-pl-sort]');
    if (s) {
      const k = s.dataset.plSort;
      PLR.sort = { k, dir: PLR.sort.k === k ? -PLR.sort.dir : PLR_TEXT_SORT[k] ? 1 : -1 };
      renderPlaudit();
      const again = $('plTable').querySelector(`[data-pl-sort="${CSS.escape(k)}"]`);
      if (again) again.focus();
      return;
    }
    const o = e.target.closest('[data-plr-open]');
    if (o) { plrToggle(o.dataset.plrOpen); return; }
    if (e.target.closest('a, button')) return;
    const tr = e.target.closest('tr[data-pl-row]');
    if (tr && typeof plrxPanelOpen === 'function') plrxPanelOpen(tr.dataset.plRow);
  });
  // the column picker
  $('plCols').addEventListener('click', () => plrColsOpen());
  $('plColsPop').addEventListener('change', e => {
    const i = e.target;
    if (i.dataset.plrCol) plrColsSet(PLR_COLS.filter(c => !c.fixed && (c.k === i.dataset.plrCol ? i.checked : PLR.cols.has(c.k))).map(c => c.k));
    if (i.dataset.plrGrp) plrColsSet(PLR_COLS.filter(c => !c.fixed && (c.g === i.dataset.plrGrp ? i.checked : PLR.cols.has(c.k))).map(c => c.k));
  });
  $('plColsPop').addEventListener('click', e => {
    const b = e.target.closest('[data-plr-cols]');
    if (!b) return;
    if (b.dataset.plrCols === 'reset') plrColsSet(PLR_COLS.filter(c => c.def && !c.fixed).map(c => c.k));
    else plrColsOpen(false);
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('plColsPop') && !$('plColsPop').hidden) { e.stopPropagation(); plrColsOpen(false); } }, true);
  document.addEventListener('click', e => { const p = $('plColsPop'); if (p && !p.hidden && !e.target.closest('#plColsPop, #plCols')) plrColsOpen(false); });
  // Export (Excel)
  $('plExport').addEventListener('click', () => {
    const spec = plrExportSpec();
    if (!spec) return plMsg('Nothing to export yet: the figures are still loading.', true);
    try { const book = pkExport(spec); plMsg('Downloaded ' + book.name + ' (' + (spec.sheets[0].rows.length - 1).toLocaleString('en-US') + ' rows: parents and their sizes).', false, 8000); }
    catch (err) { plMsg('Could not write the Excel file: ' + ((err && err.message) || err), true); }
    return undefined;
  });
  // Back / Forward between choices (the address holds the view)
  window.addEventListener('hashchange', () => {
    if (typeof TAB_NOW !== 'undefined' && TAB_NOW !== 'plaudit') return;
    const h = typeof pkHashGet === 'function' ? pkHashGet('plaudit') : {};
    if (!h.p) { plrViewWrite(false); return; }   // a bare #parents (a link to the page): the view on screen goes back into the address
    const v = plrViewFix(h), was = plrViewKey(), wasAll = plrViewKeyAll();
    PLR.view = v;
    if (plrViewKeyAll() === wasAll) return;
    if (plrViewKey() !== was) { PLR.open.clear(); if (typeof PLW !== 'undefined') PLW.open.clear(); }
    plrBarDraw();
    if (PLR.ready && plrNeedsMonths()) vinsLoadMonths();
    renderPlaudit();
  });
  // Variation Insights' loader says something new arrived (variation-data.js vinsTell): the monthly orders, the ad months, the stock
  window.addEventListener('sellora-vins', e => {
    const what = e && e.detail && e.detail.what;
    if (!PLR.ready || !plrVisible()) return;
    if (what === 'mon' && VINS.mon && !VINS.mon.done && !VINS.mon.err) { if (PLR.view.p !== 'week' && !(PLR.M && PLR.M.span.ok)) plMsg(vinsMonTxt(VINS.mon)); return; }
    plrSoon();
  });
}

/* ==================================================================================================================
 * ONE PARENT, every figure in one place (the side panel's "All figures"): the period against the comparison, per metric.
 * ================================================================================================================== */
function plCardOpen(parent) {
  const row = (PLR.rows || []).find(each => each.parent === parent) || (PLR.M && PLR.M.rows.find(each => each.parent === parent));
  if (!row || !PLR.M) return;
  const M = PLR.M, c = M.cmpSpan;
  const f = (k, v) => { const col = PLR_COLS.find(x => x.k === k); const h = plrFmt(col ? col.f : 'int', v); return h == null ? plrNa(plrWhy(col || {}, row, M)) : h; };
  const cmpRow = (label, now, was, fmt) => {
    const ch = was > 0 && now != null ? (now - was) / was : null;
    return `<tr><td>${label}</td><td class="num">${plrFmt(fmt, now) || PLR_NA}</td><td class="num">${c.ok ? plrFmt(fmt, was) || PLR_NA : PLR_NA}</td>`
      + `<td class="num ${ch == null ? 'muted' : ch >= 0 ? 'pl-up' : 'pl-dn'}">${ch == null ? PLR_NA : vinsChg(ch)}</td></tr>`;
  };
  const tile = (label, val, tip) => `<div class="pl-tile"${tip ? ` title="${plrEsc(tip)}"` : ''}><div class="pl-tv">${val}</div><div class="pl-tl">${plrEsc(label)}</div></div>`;
  const launch = row.launch ? (row.launchSure ? 'Launched ' : 'Amazon open date ') + row.launch + ' · ' + row.ageDays + ' days ago' : 'No launch date recorded';
  $('plCardBody').innerHTML =
    `<div class="pl-head">${row.img ? `<img src="${plrEsc(plThumb(row.img))}" alt="" class="pl-img">` : '<div class="pl-img pl-noimg">no photo</div>'}
       <div class="sa-shrink"><div class="pl-title">${plrEsc(row.title) || '<span class="muted">no title</span>'}</div>
         <div class="pl-ids">${plrEsc(row.parent)} · ${row.n} size${row.n === 1 ? '' : 's'} · ${plrEsc(M.span.label)}</div>
         <div class="sa-tags mt-8 gap-8">${PL_ACT_TAG[row.action] || plrEsc(row.action || '')}
           <span class="ui-note" title="${plrEsc(launch)}">${plrEsc(row.type === 'New' ? 'New listing' : row.type === 'Old' ? 'Old listing' : 'Listing age unknown')}</span></div>
         ${row.why ? `<div class="pl-why">${plrEsc(row.why)}</div>` : ''}</div></div>
     <div class="pl-tiles">${tile('Sales', f('s', row.s))}${tile('Share of sales', f('share', row.share))}${tile('Ad spend', f('sp', row.sp), M.adWhy)}
       ${tile('ACoS', f('acos', row.acos))}${tile('Stock', f('q', row.q))}${tile('Days of stock', f('dos', row.dos), 'Stock ÷ the period\'s average units a day.')}</div>
     <div class="pl-sec">${plrEsc(M.span.label)} against ${plrEsc(c.none ? 'nothing (no comparison chosen)' : c.ok ? c.label : 'nothing: ' + c.why)}</div>
     <table class="pl-cmp"><thead><tr><th></th><th class="num">This period</th><th class="num">Comparison</th><th class="num">Change</th></tr></thead><tbody>
       ${cmpRow('Sales', row.s, row.sC, 'money')}${cmpRow('Units', row.u, row.uC, 'int')}${cmpRow('Sessions', row.ss, row.ssC, 'int')}${cmpRow('Ad spend', row.sp, row.spC, 'money')}
     </tbody></table><div class="pl-note">${plrEsc(launch)}</div>`;
  $('plCardModal').classList.remove('hide');
  $('plCardClose').focus();
}
// Close the card: its Close button, a click on the backdrop, or Escape.
$('plCardClose').onclick = () => $('plCardModal').classList.add('hide');
$('plCardModal').onclick = e => { if (e.target === $('plCardModal')) $('plCardModal').classList.add('hide'); };
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('plCardModal').classList.contains('hide')) $('plCardModal').classList.add('hide'); });

/**
 * Refresh stock & ranks: the FBA stock report per brand (written back to the shared stock/{brand} document, so every tab — and this
 * table's Stock and Days of stock — sees the new quantities), then the latest rank snapshot re-read (a NEW snapshot is BSR Audit's).
 */
$('plRefresh').onclick = async () => {
  const btn = $('plRefresh');
  btn.disabled = true;
  btn.classList.add('is-busy');
  const failed = [], usedCol = new Set();
  let updated = 0;
  // myBrands(), not adBrands(): this refreshes FBA STOCK, which is not advertising data
  for (const brand of myBrands()) {
    try {
      plMsg(`${BRAND_NAME[brand]}: asking Amazon for the stock report…`);
      const report = await pollReport({ age: 'create', brand }, { age: 'poll', brand }, progress => plMsg(`${BRAND_NAME[brand]}: stock report building… ${progress}`));
      const map = {};
      (report.rows || []).forEach(row => { if (row.sku) map[row.sku] = row.available || 0; });
      if (report.availCol) usedCol.add(report.availCol);
      await saveStockDoc(brand, map, stockInMap(report.rows), report.askedAt);
      // straight into what this tab reads: Listing Health's rows and Variation Insights' stock (a SKU missing from the report is left alone)
      ((HEALTH[brand] || {}).rows || []).forEach(row => {
        if (row.sku && Object.prototype.hasOwnProperty.call(map, row.sku)) { row.qty = map[row.sku]; updated++; }
      });
      if (typeof VINS !== 'undefined' && VINS.L) {
        VINS.L.stock[brand] = Object.assign({}, VINS.L.stock[brand] || {}, map);
        VINS.L.stockAt[brand] = (stockAskedAt(report.askedAt) || new Date()).toISOString();
        VINS.L.stockOk = true;
      }
    } catch (e) {
      failed.push(`${BRAND_NAME[brand]} stock: ${e.message || e}`);
    }
  }
  try {
    BSR_LOADED = false;
    await loadBsrCache();
    BSR_LOADED = true;
  } catch (e) {
    failed.push(`ranks: ${e.message || e}`);
  }
  renderPlaudit();
  if (failed.length) {
    const quota = failed.some(failure => /429|QuotaExceeded/i.test(failure));
    plMsg(quota ? 'Amazon’s report quota is used up (about one report a minute). Wait ~10 minutes and try again — the stock below is the last successful pull.'
      : failed.join('  ·  '), true);
  } else {
    const col = [...usedCol].join(', ');
    plMsg(`Stock updated for ${updated.toLocaleString('en-US')} SKUs · ranks re-read.`
      + (col ? ` · quantities read from “${col}”` + (/fulfillable|sellable/i.test(col) ? ' — what Amazon can pick today, which is what MCF may use.'
        : ' — WARNING: this is not the fulfillable column, so it may count stock MCF cannot ship.') : '')
      + ' Take a new snapshot on BSR Audit if the ranks look stale.');
  }
  btn.disabled = false;
  btn.classList.remove('is-busy');
};
