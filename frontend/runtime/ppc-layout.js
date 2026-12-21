/* SELLORA'S PPC LAYOUT (frontend/runtime/ppc-layout.js + ppc-layout.css), joined into the page by scripts/assemble.js — the
 * Sellora build only: `assemble.js --plain` leaves it out.
 *
 * WHY A LAYER AND NOT AN EDIT OF src/: since 16 Dec 2026 src/ may be edited in this repo too (CLAUDE.md rule 2), but this
 * stays a layer on purpose. The page's code and its tests (which check the very words hidden here) stay as they are, so
 * every number on screen is plainly still the page's own, and one browser can switch the layout off (below). So, like the
 * backend switch and the ERP data step, the build lays this over the finished page. It MOVES the page's own controls (every
 * id, handler and saved view keeps working), shows COPIES of its notes, legends and data dates in pop-ups (a click on a copy
 * is passed to the original), and hides clutter with CSS. No figure, filter, verdict or next step is worked out here.
 *
 * On the Advertising pages (the Ads menu, without the retired PPC & Organic view):
 *   1. one slim bar (about 56 px, pinned) in place of the big filter card: brand, dates, search, Filters, saved views, the
 *      page's main actions and a ⋯ menu (Export, Excel, settings). Every other filter goes in a side drawer; the active
 *      filters stay under the bar as chips, each with its ✕.
 *   2. only the page scrolls: tables lose their inner scroll box, and their column headers stay pinned under the bar.
 *   3. the developer setting (below) is a row in the page's own profile menu at the top right (src/index.html #profMenu,
 *      since UI 6 the sidebar look: Settings, Access, Guide and Sign out live there; core/sidebar.js opens it).
 *   4. one dot beside the page title for data freshness (green fresh, amber getting stale, red out of date), the details in
 *      its pop-up; the "Data as of" strips, "Up to date" lines, "Also read" row and the date notes on cards are hidden.
 *   5. the no-target banners become one line, "Set target ACoS for N brands · N term rows not judged [Set]"; in tables, a
 *      "Not judged" chip with the full sentence in its tip.
 *   6. one ⓘ per page: a help drawer with How Sellora decides, the report notes and the colour legends; the second page
 *      title is hidden.
 *   7. test leftovers (the TEST LINK pill, "Coming", greyed "coming soon" dates, test-site notes, Demo data) show only with
 *      the developer setting (profile menu; off by default). The TEST LINK pill sits in the top bar (#envSlot) since UI 6.
 *   8. skeletons in place of "—" and "$0" while a page loads; the dot never says "out of date" before loading has finished.
 *   9. keyboard shortcuts: "/" the page's search, "f" the Filters drawer, "?" the list of shortcuts, Esc closes what is open.
 *  10. the same controls on every page (UI review, 21 Dec 2026): ONE brand picker (a drop-down, "Both brands / Ridhi /
 *      Cotton Print Club", the same width, first in the bar) and ONE date button with its pop-up (second in the bar). A page
 *      whose brand is a row of buttons (Live vs Last Year, Product Performance) gets a drop-down that presses the page's own
 *      button (brandProxy); the page's row stays in place, hidden, with its handler. The cards' one look is in the CSS (12.).
 *
 * Off switch: localStorage 'sellora.layout' = 'classic', then reload: the page exactly as before.
 * The page's own values are read (never written) through window.__sxApp, which the build adds at the end of the app's module. */
/* global document, localStorage, MutationObserver, requestAnimationFrame, getComputedStyle, setTimeout, console, module */
(function () {
  'use strict';

  /* ---------------------------------------------------------------- pure helpers (tests load these without a page) */
  // A value the page shows before its figures are in: "—", "-", "$0", "0", "0%", "— / —", "— · —".
  const PLACEHOLDER = /^\s*(?:[—–-]|\$\s?0(?:\.0+)?|0(?:\.0+)?%?|[—–-]\s*\/\s*[—–-]|[—–-]\s*·\s*[—–-])\s*$/;
  const isPlaceholder = t => PLACEHOLDER.test(String(t == null ? '' : t));
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  // Days from a yyyy-mm-dd day to today, counted as ads-numbers.js adsAge counts them; null without a day.
  const ageDays = (d, today) => (d && today ? Math.round((Date.parse(today + 'T00:00:00Z') - Date.parse(d + 'T00:00:00Z')) / 864e5) : null);
  // "14 Dec" (the strip's words) → the latest such day on or before today, yyyy-mm-dd; '' when it is not a day.
  function dayFromTxt(t, today) {
    const m = /^\s*(\d{1,2})\s+([A-Z][a-z]{2})\s*$/.exec(String(t || ''));
    if (!m || !/^\d{4}-\d{2}-\d{2}$/.test(today || '') || MON.indexOf(m[2]) < 0) return '';
    const day = y => `${y}-${String(MON.indexOf(m[2]) + 1).padStart(2, '0')}-${String(Number(m[1])).padStart(2, '0')}`;
    const y = Number(today.slice(0, 4));
    return day(y) > today ? day(y - 1) : day(y);
  }
  /* One brand's freshness, from the last day of its SALES and of its AD figures in last night's run (ads-numbers.js
   * ADS_ASOF), with the page's own limit (ADS_ASOF_OLD, 2 days): over it — or no day at all — is RED (the old strip's red,
   * "the nightly job may be stuck"). AMBER, getting stale: sales a day older than usual (they normally end yesterday) but not
   * over the limit yet. Ad figures run a day behind sales, so at the limit they are as usual: green. */
  function brandLevel(sales, ads, today, old) {
    const s = ageDays(sales, today), a = ageDays(ads, today);
    if (s == null || a == null || s > old || a > old) return 'red';
    return s === old ? 'amber' : 'green';
  }
  const RANK = { none: 0, green: 1, wait: 2, amber: 3, red: 4 };
  const worst = list => list.reduce((w, l) => (RANK[l] > RANK[w] ? l : w), 'none');
  const LEVEL_WORDS = { none: 'No data dates on this page', green: 'Data is fresh', wait: 'Checking how fresh the data is…', amber: 'Data is getting stale', red: 'Data is out of date' };
  // "1,234 term rows not judged: no target." → 1234
  const numIn = t => { const m = /(\d[\d,]*)/.exec(String(t || '')); return m ? Number(m[1].replace(/,/g, '')) : 0; };
  const nOf = (n, one, many) => `${Number(n).toLocaleString('en-US')} ${n === 1 ? one : many}`;
  // The one line in place of the no-target banners. rows: null when the page does not count them (N-Gram, Placement).
  const tgtLineText = (brands, rows) => `Set target ACoS for ${nOf(brands, 'brand', 'brands')}` + (rows == null ? '' : ` · ${nOf(rows, 'term row', 'term rows')} not judged`);
  // The full sentences a table row says when no target ACoS judges it: search-terms.js r.hold (as the verdict's reason, and
  // as the next step "Hold · …"), and STA_NOTGT, with what follows it, on N-Gram and Placement.
  const NOT_JUDGED = [/^No unit cost: profit not judged$/, /^Hold · No unit cost: profit not judged$/, /^Has orders · not judged \(no target\)/];
  const isNotJudged = t => NOT_JUDGED.some(re => re.test(String(t || '').replace(/\s+/g, ' ').trim()));
  // The Overview's freshness message ("Up to date — nightly run of …"): the dot says it. Its other messages stay on the page.
  const isNightlyMsg = t => /^(Up to date — nightly run of |Brought in nightly run of |Nothing new from last night's run)/.test(String(t || '').trim());
  const isBusyMsg = t => /^(Loading|Reading|Asking Amazon|Bringing in last night|Checking \d+ ad report)/i.test(String(t || '').trim());

  /* ---------------------------------------------------------------- the pages (every selector is the page's own) */
  // brand / inline / actions / menu / under / drawer: the page's elements moved into the bar, its ⋯ menu, under it, or the
  // filters drawer (an element inside a labelled field moves with its field). date: pop = elements shown in the date pop-up,
  // with label() as the button's words (every page with dates since 21 Dec 2026: one button, one pop-up); inline = a small
  // date control left in the bar as it is (no page uses it now). A brand that is a row of buttons gets a drop-down in front
  // of it (brandProxy) and the row is hidden: still the page's, pressed by the drop-down. Anything else left
  // in the old card goes in the drawer too, so no filter is lost. hide: the page's own buttons this layout replaces (they
  // still work, off screen). notes / legends: shown in the help drawer (copies), hidden on the page.
  const segLabel = sel => () => {
    const seg = document.querySelector(sel);
    const on = seg && seg.querySelector('.segbtn.on, [aria-pressed="true"]');
    return on ? chipWords(on) : '';
  };
  const PAGES = {
    trends: {
      card: '#paneTrends > .pk-controls', brand: ['#tBrand'],
      date: { pop: ['#tRangeSeg^', '#tSpan', '#tCustom'], label: () => trendsLabel() },
      inline: ['#tGranDay^'], actions: ['#tRefresh'], menu: ['#tExport', '#tXl'], under: ['#tMsg'],
      legends: ['#paneTrends .adx-clegend', '#paneTrends .adx-legend', '#tChart + .muted'],
      busy: ['#tMsg'], values: ['#tKpis .metric .v'],
    },
    yoy: {
      card: '#paneYoy > .pk-controls', brand: ['#yoyBrand'],
      date: { pop: ['#yoyPeriod', '#yoyPick', '#yoyDay'], label: () => yoyLabel() },
      inline: ['#yoyMode'], actions: ['#yoyRefresh'], menu: ['#yoyXl'], under: ['#yoyMsg'],
      // no channel toggle, so no filters drawer (no Shopify: 19 Dec 2026, Vansh — a deliberate change)
      notes: ['#yoyPnote', '#yoyAdsNote'], legends: ['#paneYoy .yoy-legend'],
      busy: ['#yoyRefresh', '#yoyMsg'], values: ['#paneYoy .sd-card .val', '#paneYoy .sd-card .sub'],
    },
    st: {
      card: '#paneSt > .pk-controls', brand: ['#stBrand'], date: { pop: ['#stWin'], label: segLabel('#stWin') },
      search: '#stFilter', views: '#stViews', actions: ['#stPlanBtn', '#stRlBtn'], menu: ['#stCsv', '#stXl', '#stSetBtn'],
      under: ['#stChips', '#stTgtWarn', '#stWinNote', '#stMsg'], drawer: ['#stPf', '#stMinSpend', '#stMore'],
      chips: '#stChips', clear: ['#stChips [data-fx="all"]', '#stFClear'], hide: ['#stMoreBtn', '#stLegendBtn', '#stFClear'],
      notes: ['#paneSt .sta-h small'], busy: ['#stMsg'], values: ['#stSum b', '#stBoxes b'],
    },
    // Campaigns (UI 5, 17 Dec 2026: ads/campaigns.js): read only — brand, the 7 / 30-day window (in the date pop-up, as on
    // every page since 21 Dec 2026), the search, Excel.
    camp: {
      card: '#paneCamp > .pk-controls', brand: ['#campsBrand'], date: { pop: ['#campsWin'], label: segLabel('#campsWin') }, search: '#campsFilter',
      menu: ['#campsXl'], under: ['#campsMsg'], busy: ['#campsMsg'], values: ['#campsSum b'],
    },
    ngram: {
      card: '#paneNgram > .pk-controls', brand: ['#ngBrand'], date: { pop: ['#ngWin'], label: segLabel('#ngWin') },
      inline: ['#ngSize'], search: '#ngFilter', views: '#ngViews', actions: ['#ngRlBtn'], menu: ['#ngCsv', '#ngXl', '#ngXlsx'],
      under: ['#ngChips', '#ngTgtWarn', '#ngWinNote', '#ngMsg'], drawer: ['#ngPf', '#ngMin', '#ngMinI', '#ngAcosLo'],
      chips: '#ngChips', clear: ['#ngChips [data-fx="all"]'], hide: ['#ngLegendBtn'],
      notes: ['#paneNgram .sta-h small'], busy: ['#ngMsg'], values: ['#ngBoxes b'],
    },
    plc: {
      card: '#panePlc > .pk-controls', brand: ['#plcBrand'], date: { pop: ['#plcWinSeg'], label: segLabel('#plcWinSeg') },
      search: '#plxFilter', views: '#plcViews', actions: ['#plxRlBtn'], menu: ['#plcCsv', '#plcXl'],
      under: ['#plcChips', '#plcTgtWarn', '#plcWinNote', '#plcMsg'], drawer: ['#plcPf', '#plxPlace', '#plxState'],
      chips: '#plcChips', clear: ['#plcChips [data-fx="all"]'], hide: ['#plxLegendBtn'],
      busy: ['#plcMsg'], values: ['#plxKpis b'],
    },
    daypart: {
      card: '#paneDaypart > .pk-controls', brand: ['#dpBrand'], date: { pop: ['#dpPeriod'], label: segLabel('#dpPeriod') }, inline: ['#dpModeSeg'],
      views: '#dpViews', actions: ['#dpUpBtn', '#dpRlBtn', '#dpDemoBtn'], menu: ['#dpCsv', '#dpXl'], hide: ['#dpLegendBtn'],
      legends: ['#paneDaypart .dp-legend', '#paneDaypart .dsc-legend'],
    },
    invguard: {
      card: '#paneInvguard > .pk-controls', brand: ['#igBrand'], search: '#igQ', views: '#igViews',
      actions: ['#igBulkBtn', '#igRlBtn', '#igDemoBtn'], menu: ['#igCsv', '#igXl'], drawer: ['#igFilters'], hide: ['#igLegendBtn'],
    },
    ppch: {
      card: '#panePpch > .pk-controls', brand: ['#ppchBrand'], date: { pop: ['#ppchRange'], label: () => optWords($('ppchRange')) }, search: '#ppchFilter',
      menu: ['#ppchCsv', '#ppchXl'], under: ['#ppchMsg'], drawer: ['#ppchMore'], clear: ['#ppchFClear'], hide: ['#ppchMoreBtn', '#ppchFClear'],
      count: () => { const n = document.getElementById('ppchMoreN'); return n && !n.classList.contains('hide') ? numIn(n.textContent) : 0; },
      busy: ['#ppchMsg'], values: ['#ppchSum b'],
    },
    deals: {
      // the weeks: Planner's (#dWeeks) or Completed's (#dDoneWeeks), whichever the mode shows; Events and HDA have none, so
      // the date button steps aside there (barFill)
      card: '#paneDeals > .pk-controls', brand: ['#dBrand'], date: { pop: ['#dWeeks', '#dDoneWeeks'], label: () => shownOpt(['dWeeks', 'dDoneWeeks']) },
      inline: ['#dModePlan^'],
      search: '#dFilter', actions: ['#dHdaAdd'], menu: ['#dImport', '#dHdaImp', '#dImgs', '#dExport', '#dXl'], under: ['#dMsg'],
      drawer: ['#dPlanFilter', '#dHdaMin'], busy: ['#dMsg'], values: ['#dKpis .metric .v'],
    },
    // Product Performance draws its whole page again on every click (ppc-new.js), so nothing of it is moved: its own bar is
    // made slim with CSS, and the few pieces added to it are put back after every drawing (ppcnFit).
    ppcn: { own: true, notes: ['#panePpcn .px-note'], values: ['#panePpcn .px-pc-big', '#panePpcn .px-pc-l b', '#panePpcn .px-strip6 b'] },
  };

  if (typeof module === 'object' && module && module.exports) {
    module.exports = { isPlaceholder, ageDays, dayFromTxt, brandLevel, worst, numIn, tgtLineText, isNotJudged, isNightlyMsg, isBusyMsg, PAGES };
    return;
  }
  if (typeof document === 'undefined' || !document.documentElement) return;

  /* ---------------------------------------------------------------- switched on? */
  const ROOT = document.documentElement;
  const store = (k, v) => {
    try {
      if (v === undefined) return localStorage.getItem(k);
      if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v);
    } catch { /* private mode: this visit only */ }
    return null;
  };
  if (store('sellora.layout') === 'classic') return;
  ROOT.classList.add('sx-on');
  const DEV_KEY = 'sellora.dev';
  const devOn = () => store(DEV_KEY) === '1';
  ROOT.classList.toggle('sx-dev', devOn());

  /* ---------------------------------------------------------------- small tools */
  const $ = id => document.getElementById(id);
  const q = (s, r) => { try { return (r || document).querySelector(s); } catch { return null; } };
  const qa = (s, r) => { try { return [...(r || document).querySelectorAll(s)]; } catch { return []; } };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const words = el => (el ? el.textContent.replace(/\s+/g, ' ').trim() : '');
  const cap = t => t.charAt(0).toUpperCase() + t.slice(1);
  // Every element this layer makes carries data-sx (the page's own elements never do).
  function mk(tag, cls, html) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    e.setAttribute('data-sx', '');
    return e;
  }
  function btn(cls, html, label) {
    const b = mk('button', cls, html);
    b.type = 'button';
    if (label) b.setAttribute('aria-label', label);
    return b;
  }
  // Writes only what changed, so a pass with nothing to do changes nothing (and wakes nothing up again).
  const setText = (el, t) => { if (el && el.textContent !== t) el.textContent = t; };
  const setHtml = (el, h) => { if (el && el.__sxHtml !== h) { el.__sxHtml = h; el.innerHTML = h; } };
  const setAttr = (el, k, v) => {
    if (!el) return;
    if (v == null || v === false) { if (el.hasAttribute(k)) el.removeAttribute(k); } else if (el.getAttribute(k) !== String(v)) el.setAttribute(k, String(v));
  };
  const toggle = (el, c, on) => { if (el && el.classList.contains(c) !== !!on) el.classList.toggle(c, !!on); };
  const setVar = (el, k, v) => { if (el && el.style.getPropertyValue(k) !== v) el.style.setProperty(k, v); };
  const shown = el => !!(el && el.getClientRects().length);
  // Does an element hold anything to show (it is not hidden by the page, and has words or a control)?
  const holds = el => !!el && !el.hidden && !el.classList.contains('hide') && (!!words(el) || !!el.querySelector('button, input, select'));
  // The page's own values, read through the build's hook (window.__sxApp); null when it is not there.
  const app = (f, ...a) => { try { const A = window.__sxApp; return A && typeof A[f] === 'function' ? A[f](...a) : null; } catch { return null; } };
  // A selector, or "selector^" for the element's parent.
  const pick = s => { const up = s.endsWith('^'), el = q(up ? s.slice(0, -1) : s); return el ? (up ? el.parentElement : el) : null; };
  // An element in a labelled field (the page's .sta-fld) moves with its field and label.
  const fieldOf = (el, card) => { const f = el.closest('.sta-fld'); return f && card && card.contains(f) ? f : el; };
  // A chip's words: its name, then the days under it ("30 days · settled 25 Oct–23 Nov").
  function chipWords(b) {
    const c = b.cloneNode(true);
    const small = [...c.querySelectorAll('small')].map(words).filter(Boolean);
    c.querySelectorAll('small').forEach(s => s.remove());
    return [words(c), ...small].filter(Boolean).join(' · ');
  }
  const optWords = s => (s && s.options && s.selectedIndex >= 0 ? words(s.options[s.selectedIndex]) : '');
  const dm = d => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d || ''); return m ? `${Number(m[3])} ${MON[Number(m[2]) - 1]}` : d || ''; };
  function trendsLabel() {
    const on = q('#tRangeSeg .segbtn.on, #tRangeSeg [aria-pressed="true"]');
    if (on) return chipWords(on);
    const s = $('tSpan');
    if (s && s.value === 'custom') { const f = ($('tFrom') || {}).value, t = ($('tTo') || {}).value; return f && t ? `${dm(f)} – ${dm(t)}` : 'Custom dates'; }
    return optWords(s) || 'Dates';
  }
  function yoyLabel() {
    const on = q('#yoyPeriod button.on'), p = on ? on.dataset.p : 'day', pk = $('yoyPick');
    const t = on ? words(on) : 'Today';
    if (pk && !pk.hidden && (p === 'month' || p === 'quarter')) return `${t} · ${optWords(pk)}`;
    if (p === 'day' || p === 'yesterday') { const d = ($('yoyDay') || {}).value; return d ? `${t} · ${dm(d)}` : t; }
    return t;
  }
  // The picked words of the first of these drop-downs the page shows (Deal Calendar: Planner's weeks or Completed's).
  const shownOpt = ids => optWords(ids.map($).find(s => s && !s.hidden && !s.classList.contains('hide')));
  /* The date button's words in one style on every page: what is picked, then (after the first " · ") the days, quieter —
   * "30 days · settled 13 Nov–12 Dec", "Today · 21 Dec", "Last 90 days". The words are the page's own label, unchanged. */
  const DATE_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true" data-sx><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>';
  function dateHtml(l) {
    const i = l.indexOf(' · '), main = i > 0 ? l.slice(0, i) : l, rest = i > 0 ? l.slice(i) : '';
    return DATE_ICON + `<span class="sx-dl" data-sx><span class="sx-dl-m" data-sx>${esc(main)}</span>`
      + (rest ? `<span class="sx-dl-s" data-sx>${esc(rest)}</span>` : '') + '</span><i class="sx-caret" data-sx aria-hidden="true">▾</i>';
  }

  /* ---------------------------------------------------------------- 10. one brand picker on every page
   * Most pages pick the brand with a drop-down (the page kit's "Both brands / Ridhi / Cotton Print Club"); Live vs Last Year
   * (#yoyBrand: Ridhi + CPC / Ridhi / CPC) and Product Performance (data-pxbrand: Both / Ridhi / CPC) with a row of buttons.
   * Those two get the same drop-down, in the same words: a change presses the page's own button (its handler, its saved
   * choice), and the drop-down follows the button that is on. With one brand allowed, the page shows that brand alone
   * (Product Performance's .px-lock): the drop-down holds it alone, locked, as access.js locks the others. */
  const BRAND_WORDS = { ALL: 'Both brands', SP: 'Ridhi', CPC: 'Cotton Print Club' };
  const brandKey = b => (b && (b.dataset.ch || b.dataset.pxbrand)) || '';
  function brandProxy(cls, src) {
    const s = mk('select', 'sx-brandsel' + (cls ? ' ' + cls : ''));
    s.setAttribute('aria-label', 'Brand');
    s.addEventListener('change', () => {
      const b = qa('button', src()).find(x => brandKey(x) === s.value);
      if (b) b.click();
    });
    return s;
  }
  function brandSync(sel, src) {
    const btns = src ? qa('button', src).filter(x => brandKey(x) && !x.hidden && !x.classList.contains('hide')) : [];   // a brand the page hides: not offered
    const list = btns.map(b => [brandKey(b), BRAND_WORDS[brandKey(b)] || words(b), b.classList.contains('on') || b.getAttribute('aria-pressed') === 'true']);
    if (!list.length && src && words(src)) list.push(['', words(src), true]);
    const sig = list.map(x => x[0] + ':' + x[1]).join('|');
    if (sel.__sxSig !== sig) {
      sel.__sxSig = sig;
      sel.innerHTML = list.map(([k, w]) => `<option value="${esc(k)}" data-sx>${esc(w)}</option>`).join('');
    }
    const on = list.find(x => x[2]);
    if (on && sel.value !== on[0]) sel.value = on[0];
    setAttr(sel, 'disabled', list.length < 2 ? '' : null);
  }

  /* ---------------------------------------------------------------- which page is on screen */
  let ADS = null;
  function adsTabs() {
    if (ADS) return ADS;
    const g = $('grpAds');
    if (!g) return [];
    ADS = (g.dataset.tabs || '').split(',').map(s => s.trim()).filter(t => t && t !== 'weekly');
    return ADS;
  }
  const paneOf = t => (t ? $('pane' + cap(t)) : null);
  const curTab = () => adsTabs().find(x => { const p = paneOf(x); return p && !p.classList.contains('hide'); }) || '';

  /* ---------------------------------------------------------------- pop-ups and drawers */
  let openPop = null;                       // { pop, btn }
  function popClose() {
    if (!openPop) return;
    openPop.pop.hidden = true;
    setAttr(openPop.btn, 'aria-expanded', 'false');
    openPop = null;
  }
  function popOpen(pop, b) {
    if (openPop && openPop.pop === pop) { popClose(); return; }
    popClose();
    pop.hidden = false;
    setAttr(b, 'aria-expanded', 'true');
    openPop = { pop, btn: b };
  }
  /* The drawers live INSIDE their page (each page has its own filters drawer and help drawer), so the page's own styles
   * (#paneYoy …, .sta-scope …) still dress the filters moved into them. Fixed on the right; a page that is hidden hides its
   * drawers with it. */
  const DR = {};                            // 't:key' → { el, title, sub, body, foot, x }
  let drOpen = '';
  function drawerFor(t, key, label) {
    const id = t + ':' + key;
    if (DR[id]) return DR[id];
    const pane = paneOf(t);
    if (!pane) return null;
    if (!$('sxScrim')) {
      const s = mk('div', 'sx-scrim');
      s.id = 'sxScrim';
      s.addEventListener('click', () => drawerClose());
      document.body.appendChild(s);
    }
    const el = mk('aside', 'sx-drawer sx-dr-' + key);
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', label);
    el.hidden = true;
    el.innerHTML = '<div class="sx-dr-h" data-sx><div class="sx-dr-t" data-sx><b data-sx></b><small data-sx></small></div></div><div class="sx-dr-b" data-sx></div><div class="sx-dr-f" data-sx></div>';
    const x = btn('sx-x', '✕', 'Close');
    x.addEventListener('click', () => drawerClose());
    el.firstChild.appendChild(x);
    pane.appendChild(el);
    DR[id] = { el, title: el.querySelector('.sx-dr-t b'), sub: el.querySelector('.sx-dr-t small'), body: el.querySelector('.sx-dr-b'), foot: el.querySelector('.sx-dr-f'), x };
    return DR[id];
  }
  function drawerOpen(id, opener) {
    const D = DR[id];
    if (!D) return;
    popClose();
    if (drOpen && drOpen !== id) drawerClose(true);
    D.el.hidden = false;
    D.opener = opener || null;
    drOpen = id;
    ROOT.classList.add('sx-dr-open');
    if (opener) setAttr(opener, 'aria-expanded', 'true');
    const f = qa('input:not([type=hidden]), select, button:not([disabled]), [tabindex]:not([tabindex="-1"])', D.body).find(shown);
    (f || D.x).focus({ preventScroll: true });
  }
  function drawerClose(keepFocus) {
    if (!drOpen) return;
    const D = DR[drOpen];
    drOpen = '';
    ROOT.classList.remove('sx-dr-open');
    if (!D) return;
    D.el.hidden = true;
    if (D.opener) { setAttr(D.opener, 'aria-expanded', 'false'); if (!keepFocus && shown(D.opener)) D.opener.focus({ preventScroll: true }); }
  }
  /* A copy of some of the page's content (the freshness details, notes, legends) whose buttons still work: a click on a
   * copied button is passed to the same button on the page. Copies keep no id. sel / i: how to find the original again
   * when the page has drawn it anew since (Product Performance draws its whole page on every click). */
  function copyOf(el, sel, i) {
    const c = el.cloneNode(true);
    c.removeAttribute('id');
    c.querySelectorAll('[id]').forEach(x => x.removeAttribute('id'));
    c.classList.remove('hide', 'sx-tohelp');
    c.__sxFrom = el;
    c.__sxSel = sel || '';
    c.__sxI = i || 0;
    return c;
  }
  function relay(e) {
    const hit = e.target.closest && e.target.closest('button, a[href], [role="button"], [data-adsfig]');
    if (!hit || !hit.closest('.sx-copy')) return;
    const root = hit.closest('.sx-copy > *');
    if (!root || !root.__sxFrom) return;
    const path = [];
    for (let n = hit; n && n !== root; n = n.parentElement) path.unshift([...n.parentElement.children].indexOf(n));
    let orig = root.__sxFrom;
    if (!orig.isConnected && root.__sxSel) orig = qa(root.__sxSel).filter(x => !x.closest('.sx-drawer, .sx-pop'))[root.__sxI] || null;
    for (const i of path) orig = orig && orig.children[i];
    if (!orig) return;
    e.preventDefault();
    e.stopPropagation();
    popClose();
    if (drOpen) drawerClose(true);
    orig.click();
  }

  /* ---------------------------------------------------------------- 3. the developer setting, in the profile menu (every page)
   * UI 6 (17 Dec 2026): the page has its own profile menu at the top right (src/index.html #profMenu: who, Settings, Access,
   * Guide, Sign out; core/sidebar.js opens and closes it). This layer no longer builds an account menu of its own: it only
   * adds its Developer setting row there, just above Sign out, with a line under it. The setting itself is unchanged. */
  function account() {
    const menu = $('profMenu'), out = $('logoutBtn');
    if (!menu || q('.sx-acct-dev', menu)) return;
    const dev = btn('sx-acct-dev', '<span data-sx>Developer setting</span><small data-sx>Shows Demo data, "Coming", test notes</small>');
    dev.setAttribute('role', 'menuitemcheckbox');
    dev.addEventListener('click', () => {
      const on = !devOn();
      store(DEV_KEY, on ? '1' : null);
      ROOT.classList.toggle('sx-dev', on);
      accountFill();
      schedule();
    });
    const sep = mk('div', 'sx-sep');
    sep.setAttribute('role', 'separator');
    if (out && out.parentElement === menu) { menu.insertBefore(dev, out); menu.insertBefore(sep, out); } else menu.append(dev, sep);
  }
  function accountFill() {
    setAttr(q('#profMenu .sx-acct-dev'), 'aria-checked', devOn() ? 'true' : 'false');
  }

  /* ---------------------------------------------------------------- 4 + 6. the header: freshness dot and ⓘ */
  function header() {
    const bar = q('main .topbar'), title = $('pageTitle');
    if (!bar || !title || q('.sx-hdr', bar)) return;
    const h = mk('div', 'sx-hdr');
    // the dot says its level in words beside it too (UI review, item 9: hovering was the only way to learn what it meant)
    const dot = btn('sx-dot-btn hide', '<i class="sx-dot" data-sx></i><span class="sx-dot-txt" data-sx></span>', 'Data freshness');
    dot.setAttribute('aria-haspopup', 'dialog');
    dot.setAttribute('aria-expanded', 'false');
    const pop = mk('div', 'sx-pop sx-fresh-pop');
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', 'Data freshness');
    pop.hidden = true;
    pop.addEventListener('click', relay, true);
    dot.addEventListener('click', e => { e.stopPropagation(); popOpen(pop, dot); freshFill(true); });
    const help = btn('sx-help-btn', '<span data-sx aria-hidden="true">i</span>', 'Help for this page');
    help.setAttribute('aria-haspopup', 'dialog');
    help.setAttribute('aria-expanded', 'false');
    help.addEventListener('click', () => {
      const t = curTab(), id = t + ':help';
      if (!t) return;
      if (drOpen === id) { drawerClose(); return; }
      const D = drawerFor(t, 'help', 'Help');
      if (!D.__sxRelay) { D.__sxRelay = true; D.body.addEventListener('click', relay, true); }
      helpFill(t, D);
      drawerOpen(id, help);
    });
    h.append(dot, pop, help);
    title.after(h);
  }

  // The page's freshness pieces, read where the page draws them (hidden on screen: the dot says them).
  const FRESH_SEL = '.ads-asofs, .pk-dline, .adt-asof, .dp-dataline, .px-fresh.px-stale';
  function freshState(t, pane) {
    const lv = [];
    const A = app('asof');
    qa('.ads-asofs', pane).forEach(strip => {
      if (!strip.innerHTML.trim()) return;
      const bars = A && A.bars ? A.bars : null;
      if (A && bars && strip.id && bars[strip.id]) {
        if (A.st === 'idle' || A.st === 'loading') lv.push('wait');
        else if (A.st === 'failed') lv.push('red');
        else bars[strip.id].forEach(b => { const d = A.d[b] || {}; lv.push(brandLevel(d.sales, d.ads, A.today, A.old)); });
      } else if (/reading last night/.test(words(strip))) lv.push('wait');
      else lv.push(q('.is-late, .is-old, .adt-late, .sta-bad', strip) ? 'red' : 'green');
    });
    qa('.pk-dline', pane).forEach(d => lv.push(d.classList.contains('has-old') || q('.pk-dsrc.is-old', d) ? 'red' : q('.pk-dsrc:not(.is-none)', d) ? 'green' : 'none'));
    qa('.adt-asof', pane).forEach(d => lv.push(q('.adt-late', d) ? 'red' : 'green'));
    qa('.dp-dataline', pane).forEach(d => { if (d.innerHTML.trim()) lv.push(q('.is-late, .is-old', d) ? 'red' : 'green'); });
    if (q('.px-fresh.px-stale', pane)) lv.push('amber');
    const m = t === 'trends' ? $('tMsg') : null;
    if (m && isNightlyMsg(m.textContent)) lv.push(/may be stuck/.test(m.textContent) ? 'red' : 'green');
    const level = worst(lv);
    // 8. never "out of date" while the page is still loading: the dot waits until loading has finished
    return pageBusy(t, pane) && level !== 'none' ? 'wait' : level;
  }
  function freshFill(force) {
    const D = q('.sx-fresh-pop'), dot = q('.sx-dot-btn');
    const t = curTab(), pane = paneOf(t);
    if (!D || !dot || !pane) return;
    const level = freshState(t, pane);
    toggle(dot, 'hide', level === 'none');
    ['green', 'wait', 'amber', 'red'].forEach(l => toggle(dot, 'is-' + l, level === l));
    setAttr(dot, 'aria-label', LEVEL_WORDS[level] + ': details');
    setAttr(dot, 'title', LEVEL_WORDS[level]);
    setText(q('.sx-dot-txt', dot), LEVEL_WORDS[level]);
    if (D.hidden && !force) return;
    // the details: the page's own lines, as it last drew them (test-site notes only with the developer setting)
    const all = qa(FRESH_SEL, pane).filter(el => !el.closest('.sx-drawer, .sx-pop')), parts = all.filter(el => el.innerHTML.trim());
    const m = t === 'trends' ? $('tMsg') : null;
    const sig = level + '|' + parts.map(p => p.innerHTML).join('|') + '|' + (m ? m.textContent : '') + '|' + devOn();
    if (!force && D.__sxSig === sig) return;
    D.__sxSig = sig;
    D.innerHTML = '';
    D.appendChild(mk('div', 'sx-fresh-h', `<i class="sx-dot is-${level}" data-sx></i><b data-sx>${esc(LEVEL_WORDS[level])}</b>`));
    const box = mk('div', 'sx-copy');
    parts.forEach(p => box.appendChild(copyOf(p, '#' + pane.id + ' :is(' + FRESH_SEL + ')', all.indexOf(p))));
    if (m && isNightlyMsg(m.textContent)) box.appendChild(mk('p', 'sx-fresh-msg', esc(m.textContent)));
    if (!devOn()) [...box.querySelectorAll('*')].filter(x => !x.children.length && /test site/i.test(x.textContent)).forEach(x => x.remove());
    if (!box.childNodes.length) box.appendChild(mk('p', 'sx-fresh-msg', 'This page names no data dates.'));
    D.appendChild(box);
    D.appendChild(mk('p', 'sx-fresh-key', 'Green: fresh. Amber: sales end a day earlier than usual. Red: over the 2-day limit, or not read.'));
  }

  /* ---------------------------------------------------------------- 6. the help drawer */
  function helpFill(t, D) {
    const pane = paneOf(t), C = PAGES[t] || {}, P = app('page', t) || {};
    setText(D.title, words($('pageTitle')) || P.t || 'Help');
    setText(D.sub, P.q || words(q('.pk-q', pane)) || '');
    const B = D.body;
    B.innerHTML = '';
    const sec = h => { const s = mk('section', 'sx-help-sec'); s.appendChild(mk('h4', '', esc(h))); B.appendChild(s); return s; };
    // How Sellora decides: the page's own explainer (its dialog), else the page kit's words for the page
    const how = sec('How Sellora decides');
    const legendBtn = P.how && !/\s/.test(P.how) ? $(P.how) : null;
    if (legendBtn) {
      how.appendChild(mk('p', '', 'Every rule this page uses, with its numbers, and what each badge means.'));
      const b = btn('sx-btn', 'Open How Sellora decides');
      b.addEventListener('click', () => { drawerClose(true); legendBtn.click(); });
      how.appendChild(b);
    } else if (P.how) {
      how.appendChild(mk('p', '', esc(P.how)));
    } else {
      const b = btn('sx-btn', 'How Sellora decides');
      b.setAttribute('data-pkhow', t);
      how.appendChild(b);
    }
    // the report notes and the colour legends, as the page last drew them
    const copies = (list, title) => {
      const box = mk('div', 'sx-copy');
      (list || []).forEach(s => {
        const mine = qa(s).filter(el => pane.contains(el) && !el.closest('.sx-drawer, .sx-pop'));
        mine.forEach((el, i) => { if (el.innerHTML.trim()) box.appendChild(copyOf(el, s, i)); });
      });
      if (box.childNodes.length) sec(title).appendChild(box);
    };
    copies(C.notes, 'About this report');
    copies(C.legends, 'Colour legends');
    // "Coming": what is on the way for the page (page-kit.js) — a test leftover, with the developer setting only
    if (devOn() && Array.isArray(P.soon)) {
      sec('Coming (developer setting)').appendChild(mk('ul', '', P.soon.length ? P.soon.map(x => `<li data-sx>${esc(x)}</li>`).join('') : '<li data-sx>Nothing on the way for this page.</li>'));
    }
  }
  // The notes and legends that live in the help drawer are hidden on the page (marked again after every redraw).
  function toHelp(t, pane) {
    const C = PAGES[t] || {};
    [...(C.notes || []), ...(C.legends || [])].forEach(s => qa(s).forEach(el => { if (pane.contains(el) && !el.closest('.sx-drawer')) toggle(el, 'sx-tohelp', true); }));
  }

  /* ---------------------------------------------------------------- 1. the slim bar, the ⋯ menu, the filters drawer */
  const BUILT = {};
  function moveTo(parent, el, card) {
    if (!el) return null;
    const f = fieldOf(el, card);
    parent.appendChild(f);
    return f;
  }
  function build(t) {
    const C = PAGES[t];
    if (!C || C.own || BUILT[t]) return;
    const card = q(C.card);
    if (!card) return;
    const B = (BUILT[t] = { card });
    const bar = mk('div', 'sx-bar');
    bar.setAttribute('role', 'toolbar');
    bar.setAttribute('aria-label', 'Filters and actions');
    const L = mk('div', 'sx-bar-l'), R = mk('div', 'sx-bar-r');
    // the brand first: the page's drop-down as it is, or (a row of buttons) a drop-down that presses them, the row hidden
    (C.brand || []).forEach(s => {
      const f = moveTo(L, pick(s), card);
      if (!f) return;
      f.classList.add('sx-brand');
      const sel = f.matches('select') ? f : q('select', f);
      if (sel) { sel.classList.add('sx-brandsel'); return; }
      B.brandSel = brandProxy('', () => f);
      B.brandSrc = f;
      f.classList.add('sx-src');
      setAttr(f, 'aria-hidden', 'true');
      qa('button', f).forEach(b => setAttr(b, 'tabindex', '-1'));
      L.insertBefore(B.brandSel, f);
    });
    // the dates: the page's small control as it is, or a button with the dates in words and the page's chips in a pop-up
    if (C.date && C.date.inline) C.date.inline.forEach(s => { const f = moveTo(L, pick(s), card); if (f) f.classList.add('sx-dateinl'); });
    if (C.date && C.date.pop) {
      const wrap = mk('div', 'sx-date');
      const b = btn('sx-date-btn', '', 'Dates');
      b.setAttribute('aria-haspopup', 'dialog');
      b.setAttribute('aria-expanded', 'false');
      const pop = mk('div', 'sx-pop sx-date-pop');
      pop.setAttribute('role', 'dialog');
      pop.setAttribute('aria-label', 'Dates');
      pop.hidden = true;
      C.date.pop.forEach(s => { const el = pick(s); if (el) { const row = mk('div', 'sx-pop-row'); moveTo(row, el, card); pop.appendChild(row); } });
      b.addEventListener('click', e => {
        e.stopPropagation();
        popOpen(pop, b);
        // opened from the keyboard (Enter / Space: no pointer, e.detail 0): straight into the page's first date control
        if (!e.detail && !pop.hidden) { const f = qa('select, input, button:not([disabled])', pop).find(shown); if (f) f.focus({ preventScroll: true }); }
      });
      wrap.append(b, pop);
      L.appendChild(wrap);
      B.date = b;
      B.dateWrap = wrap;
    }
    (C.inline || []).forEach(s => { const f = moveTo(L, pick(s), card); if (f) f.classList.add('sx-inl'); });
    if (C.search) { const f = moveTo(L, pick(C.search), card); if (f) f.classList.add('sx-search'); }
    // the actions and the ⋯ menu
    (C.actions || []).forEach(s => { const f = moveTo(R, pick(s), card); if (f) f.classList.add('sx-act'); });
    if (C.menu && C.menu.length) {
      const wrap = mk('div', 'sx-more');
      const b = btn('sx-more-btn', '<span data-sx aria-hidden="true">⋯</span>', 'More: export, Excel, settings');
      b.setAttribute('aria-haspopup', 'menu');
      b.setAttribute('aria-expanded', 'false');
      const menu = mk('div', 'sx-pop sx-menu');
      menu.setAttribute('role', 'menu');
      menu.hidden = true;
      C.menu.forEach(s => { const el = pick(s); if (el) { el.setAttribute('role', 'menuitem'); menu.appendChild(el); } });
      b.addEventListener('click', e => { e.stopPropagation(); popOpen(menu, b); });
      menu.addEventListener('click', e => { if (e.target.closest('button')) setTimeout(popClose, 0); });
      wrap.append(b, menu);
      R.appendChild(wrap);
    }
    (C.hide || []).forEach(s => { const el = pick(s); if (el) { el.classList.add('sx-off'); const f = fieldOf(el, card); if (f !== el) f.classList.add('sx-off'); } });
    // the filters drawer: the listed filters, then anything else left in the card (only "under" and the views stay out)
    const views = C.views && pick(C.views) ? fieldOf(pick(C.views), card) : null;
    const keep = new Set([views, ...(C.under || []).map(s => pick(s))].filter(Boolean));
    const D = drawerFor(t, 'filters', 'Filters');
    const sec = D.body;
    (C.drawer || []).forEach(s => moveTo(sec, pick(s), card));
    const rest = el => [...el.children].forEach(c => {
      if (keep.has(c)) return;
      if (c !== card && (c.classList.contains('toolbar') || c.classList.contains('sta-acts'))) { rest(c); return; }
      if (c.matches('input[type=file]') || c.querySelector('input, select, textarea, button') || words(c)) sec.appendChild(c);
    });
    rest(card);
    // the Filters button is there whenever something was moved into the drawer, and shown while the drawer holds a filter
    // the page shows (Inventory Guard draws its filters only once its stock is in; barFill decides)
    if (sec.children.length) {
      const fb = btn('sx-fbtn hide', '<svg viewBox="0 0 24 24" aria-hidden="true" data-sx><path d="M3 5h18M6 12h12M10 19h4"/></svg><span data-sx>Filters</span><b class="sx-n hide" data-sx></b>', 'Filters');
      fb.setAttribute('aria-haspopup', 'dialog');
      fb.setAttribute('aria-expanded', 'false');
      fb.addEventListener('click', () => (drOpen === t + ':filters' ? drawerClose() : drawerOpen(t + ':filters', fb)));
      L.appendChild(fb);
      B.fbtn = fb;
      setText(D.title, 'Filters');
      const clear = btn('sx-btn sx-ghost', 'Clear all filters');
      clear.addEventListener('click', () => { const c = (C.clear || []).map(s => q(s)).find(x => x && !x.disabled); if (c) c.click(); });
      if ((C.clear || []).length) D.foot.appendChild(clear);
      const done = btn('sx-btn', 'Done');
      done.addEventListener('click', () => drawerClose());
      D.foot.appendChild(done);
    }
    if (views) { L.appendChild(views); views.classList.add('sx-views'); }
    bar.append(L, R);
    card.parentNode.insertBefore(bar, card);
    const under = mk('div', 'sx-under');
    (C.under || []).forEach(s => moveTo(under, pick(s), card));
    bar.after(under);
    B.bar = bar;
    B.under = under;
    card.classList.add('sx-gone');
  }
  // Is a control in the drawer one the page shows (not hidden by the page, not one this layout replaced, not a file input)?
  // The two "more filters" boxes count as shown: in the drawer they are always open.
  function liveIn(x, root) {
    if (x.type === 'file') return false;
    for (let n = x; n && n !== root; n = n.parentElement) {
      if (n.hidden || n.classList.contains('sx-off')) return false;
      if (n.classList.contains('hide') && n.id !== 'stMore' && n.id !== 'ppchMore') return false;
    }
    return true;
  }
  const drawerLive = D => !!D && qa('input, select, textarea, button', D.body).some(x => liveIn(x, D.body));
  // How many filters are on: the page's own chips (each with its ✕), else its own count, else the drawer's fields that differ
  // from how the page first drew them.
  function filterCount(t) {
    const C = PAGES[t] || {}, D = DR[t + ':filters'];
    if (C.chips) { const c = q(C.chips); return c && !c.classList.contains('hide') ? qa('.sta-fchip', c).length : 0; }
    if (C.count) return C.count() || 0;
    if (!D) return 0;
    let n = 0;
    qa('select', D.body).forEach(s => { const d = [...s.options].find(o => o.defaultSelected) || s.options[0]; if (d && s.value !== d.value && !s.closest('.hide')) n++; });
    qa('input', D.body).forEach(i => { if (i.type === 'checkbox' ? i.checked !== i.defaultChecked : i.type !== 'file' && i.value !== i.defaultValue) n++; });
    return n;
  }
  function barFill(t) {
    const B = BUILT[t], C = PAGES[t];
    if (!B) return;
    if (B.date) {
      const l = (C.date.label && C.date.label()) || 'Dates';
      setHtml(B.date, dateHtml(l));
      setAttr(B.date, 'title', 'Dates: ' + l);
      setAttr(B.date, 'aria-label', 'Dates: ' + l);
      // no date control on view in this mode (Deal Calendar's Events and HDA): no date button either
      const any = C.date.pop.some(s => { const el = pick(s); return !!el && !el.hidden && !el.classList.contains('hide'); });
      toggle(B.dateWrap, 'hide', !any);
      if (!any && openPop && openPop.btn === B.date) popClose();
    }
    if (B.brandSel) {
      brandSync(B.brandSel, B.brandSrc);
      // the page hides its own row (Live vs Last Year's By product): the drop-down goes with it
      toggle(B.brandSel, 'hide', B.brandSrc.hidden || B.brandSrc.classList.contains('hide') || getComputedStyle(B.brandSrc).display === 'none');
    }
    if (B.fbtn) {
      const live = drawerLive(DR[t + ':filters']);
      toggle(B.fbtn, 'hide', !live);
      if (!live && drOpen === t + ':filters') drawerClose(true);
      const n = live ? filterCount(t) : 0, nb = B.fbtn.querySelector('.sx-n');
      setText(nb, n ? String(n) : '');
      toggle(nb, 'hide', !n);
      setAttr(B.fbtn, 'aria-label', n ? `Filters, ${n} on` : 'Filters');
    }
    if (B.under) toggle(B.under, 'is-empty', ![...B.under.children].some(holds));
    // Dayparting's mode note goes into the mode's tip (the bar has no room for a sentence)
    if (t === 'daypart') { const n = $('dpModeNote'), s = $('dpModeSeg'); if (n && s) setAttr(s, 'title', words(n) || null); }
  }

  /* ---------------------------------------------------------------- Product Performance: its own bar, made slim (no moves) */
  // The page's own brand row (or, with one brand allowed, its locked name), found again after every drawing.
  const pxBrandSrc = pane => q('.px-toolbar > .px-tb > :is(.px-seg[aria-label="Brand"], .px-lock)', pane);
  let pxBrandFocus = false;
  function ppcnFit(pane) {
    const tb = q('.px-toolbar > .px-tb', pane);
    if (!tb) return;
    // 10. the brand first, as on every page: the drop-down presses the page's own button (the page then draws itself again,
    // so the drop-down comes back here, and the focus with it when it had it)
    let bs = q('.sx-pxbrand', tb);
    if (!bs) {
      bs = brandProxy('sx-pxbrand', () => pxBrandSrc(pane));
      bs.addEventListener('change', () => { pxBrandFocus = true; }, true);
      tb.insertBefore(bs, tb.firstChild);
      if (pxBrandFocus) { pxBrandFocus = false; bs.focus({ preventScroll: true }); }
    }
    brandSync(bs, pxBrandSrc(pane));
    if (!q('.sx-pxd', tb)) {
      const d = btn('sx-date-btn sx-pxd', '', 'Dates');
      d.addEventListener('click', e => {
        e.stopPropagation();
        popClose();
        pane.classList.toggle('sx-pxd-open');
        pane.classList.remove('sx-pxf-open');
        pxPlace(pane);
        schedule();
      });
      bs.after(d);   // the dates second, as on every page
    }
    if (!q('.sx-px', tb)) {
      const tools = mk('span', 'sx-px');
      const f = btn('sx-fbtn sx-pxf', '<svg viewBox="0 0 24 24" aria-hidden="true" data-sx><path d="M3 5h18M6 12h12M10 19h4"/></svg><span data-sx>Filters</span><b class="sx-n hide" data-sx></b>', 'Quick filters');
      f.addEventListener('click', e => {
        e.stopPropagation();
        popClose();
        pane.classList.toggle('sx-pxf-open');
        pane.classList.remove('sx-pxd-open');
        schedule();
      });
      const more = mk('span', 'sx-more');
      const mb = btn('sx-more-btn', '<span data-sx aria-hidden="true">⋯</span>', 'More: download, Excel');
      mb.setAttribute('aria-haspopup', 'menu');
      mb.setAttribute('aria-expanded', 'false');
      const menu = mk('div', 'sx-pop sx-menu');
      menu.setAttribute('role', 'menu');
      menu.hidden = true;
      // the page's own buttons are hidden (and drawn again on every click): these press them. "Old view" is the link of the
      // note now in the help drawer; the page's empty message still sends people "to the top right" for it.
      [['[data-px="csv"]', 'Download'], ['#pxXl', 'Download Excel'], ['[data-px="old"]', 'Old view (PPC & Organic)']].forEach(([sel, label]) => {
        const it = btn('sx-mi', esc(label));
        it.setAttribute('role', 'menuitem');
        it.addEventListener('click', () => { popClose(); const b = q('#panePpcn ' + sel); if (b) b.click(); });
        menu.appendChild(it);
      });
      mb.addEventListener('click', e => { e.stopPropagation(); popOpen(menu, mb); });
      more.append(mb, menu);
      tools.append(f, more);
      tb.appendChild(tools);
    }
    const d = q('.sx-pxd', tb), f = q('.sx-pxf', tb);
    const rl = q('.px-hbar .px-rlabel', pane), cs = q('.px-hbar > .px-colsum', pane);
    const l = rl ? words(rl) : cs ? words(cs) : 'Dates';
    setHtml(d, dateHtml(l));
    setAttr(d, 'aria-label', 'Dates: ' + l);
    setAttr(d, 'title', 'Dates: ' + l);
    setAttr(d, 'aria-expanded', pane.classList.contains('sx-pxd-open') ? 'true' : 'false');
    const n = qa('[data-pxchip][aria-pressed="true"]:not([data-pxchip="all"]), [data-pxset][aria-pressed="true"]:not([data-pxset="all"])', pane).length;
    const nb = f.querySelector('.sx-n');
    setText(nb, n ? String(n) : '');
    toggle(nb, 'hide', !n);
    setAttr(f, 'aria-expanded', pane.classList.contains('sx-pxf-open') ? 'true' : 'false');
    // one row while it fits; when even the shrunk row does not fit it wraps, as on a narrow window (UI 6, 18 Dec 2026: beside
    // the sidebar the page column is narrower than the window, and a row past it scrolled the whole page sideways). Written
    // only when it changes; the width it needed is kept, so it goes back to one row once there is room for it.
    if (tb.classList.contains('sx-pxwrap') && tb.clientWidth >= (tb.sxNeed || 0)) tb.classList.remove('sx-pxwrap');
    if (!tb.classList.contains('sx-pxwrap') && tb.scrollWidth > tb.clientWidth + 1) { tb.sxNeed = tb.scrollWidth; tb.classList.add('sx-pxwrap'); }
    pxPlace(pane);
  }
  function pxPlace(pane) {
    const d = q('.sx-pxd', pane);
    if (!d || !pane.classList.contains('sx-pxd-open')) return;
    const r = d.getBoundingClientRect();
    setVar(pane, '--sx-pxd-top', Math.round(r.bottom + 6) + 'px');
    setVar(pane, '--sx-pxd-left', Math.round(Math.max(12, Math.min(r.left, ROOT.clientWidth - 760))) + 'px');
  }

  /* ---------------------------------------------------------------- 5. the target ACoS line and the "Not judged" chips */
  function targetLine(pane) {
    qa('.sta-tgtwarns', pane).forEach(box => {
      let line = box.nextElementSibling && box.nextElementSibling.classList.contains('sx-tgt') ? box.nextElementSibling : null;
      if (!line) { line = mk('div', 'sx-tgt hide'); line.setAttribute('role', 'note'); box.after(line); }
      const warns = box.classList.contains('hide') ? [] : qa('.sta-tgtwarn', box);
      toggle(line, 'hide', !warns.length);
      if (!warns.length) return;
      const counted = qa('.sta-tgtwarn-n', box);
      const rows = counted.length ? counted.reduce((s, b) => s + numIn(b.textContent), 0) : null;
      const first = q('[data-settgt]', box);
      const sig = tgtLineText(warns.length, rows) + '|' + (first ? first.dataset.settgt : '');
      if (line.__sxSig !== sig) {
        line.__sxSig = sig;
        line.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" data-sx><path d="M12 3l9 16H3z"/><path d="M12 10v4"/><path d="M12 17h.01"/></svg>'
          + `<span data-sx>${esc(tgtLineText(warns.length, rows))}</span>`
          + (first ? `<button type="button" class="sx-btn sx-sm" data-sx data-settgt="${esc(first.dataset.settgt)}">Set</button>` : '');
      }
      setAttr(line, 'title', warns.map(words).join('\n'));
    });
  }
  function notJudged(pane) {
    qa('table tbody .sta-hold, table tbody .sta-why, table tbody .ui-badge', pane).forEach(el => {
      if (el.__sxNj === el.textContent) return;
      el.__sxNj = el.textContent;
      const on = isNotJudged(el.textContent);
      toggle(el, 'sx-nj', on);
      if (on) setAttr(el, 'title', words(el));
    });
  }

  /* ---------------------------------------------------------------- 4. the date notes on cards: into the card's tip */
  function scopes(pane) {
    qa('.pk-scope', pane).forEach(s => {
      const host = s.parentElement, t = words(s).replace(/^·\s*/, '');
      if (!host || !t || host.__sxScope === t) return;
      host.__sxScope = t;
      const base = host.getAttribute('title') || '';
      if (!base.includes(t)) host.setAttribute('title', (base ? base + '\n' : '') + 'Dates: ' + t);
    });
  }

  /* ---------------------------------------------------------------- 7. test leftovers */
  function devMarks(pane) {
    // the ERP data preview's TEST LINK pill: on the page itself, or in the top bar's slot (UI 6, core/sidebar.js moves it there)
    const envSlot = $('envSlot');
    [...document.body.children, ...(envSlot ? envSlot.children : [])].forEach(el => {
      if (el.tagName === 'DIV' && !el.hasAttribute('data-sx') && /^TEST LINK · /.test(el.textContent || '')) toggle(el, 'sx-devonly', true);
    });
    // the greyed date chips that cannot be used: the page kit's ranges that are not on this page (pk-roff: their days, "not
    // on this page" or "coming soon") and a page's own chips greyed as "coming soon" (Search Terms' 14 and 60 days). A chip
    // greyed only until figures come in ("no figures yet", the Overview) is not a leftover: it stays.
    if (!pane) return;
    qa('.pk-roff, .segbtn[disabled]', pane).forEach(b => {
      const sm = words(q('small', b));
      toggle(b, 'sx-soon', b.classList.contains('pk-roff') ? !/no figures yet/i.test(sm) : /^coming soon$/i.test(sm));
    });
    // the test site's own notes (Inventory Guard's "This is the test site (no backend calls): …" on a copy run locally)
    qa('small:not(tbody small)', pane).forEach(s => toggle(s, 'sx-devonly', /\btest site\b/i.test(s.textContent)));
    dataNotes(curTab(), pane);
  }

  /* ---------------------------------------------------------------- 7b. Data notes: for an admin only (UI review, 21 Dec 2026)
   * The notes meant for whoever runs Sellora (Campaigns' "Portfolios are not read yet (the backend's adPortfolios)" and "from
   * a side run", Search Term Analysis's small-terms paragraph) are hidden on the page for everyone (ppc-layout.css), and so is
   * the Demo data button in the bar (while it is off). An admin gets one "Data notes" button in the bar: its pop-up shows
   * copies of those notes and of the page's Demo data button (a click on the copy is passed to the page's own button). Admin is
   * ME.admin, asked through window.__sxAdmin (ads/ads-numbers.js; ME lives in the app's module) on every pass, so an admin
   * who signs in after the page has drawn still gets the button. */
  const DEV_NOTES = '#campsMsg .camps-note, #campsMsg .sta-dash[title*="side run"], .sta-smallline';
  const DEMO_BTN = { daypart: '#dpDemoBtn', invguard: '#igDemoBtn' };
  const isAdmin = () => { try { return typeof window.__sxAdmin === 'function' && window.__sxAdmin() === true; } catch { return false; } };
  function dataNotes(t, pane) {
    const admin = isAdmin();
    toggle(ROOT, 'sx-admin', admin);
    const bar = q('.sx-bar-r', pane);
    if (!bar) return;
    let wrap = q('.sx-notes', bar);
    if (!wrap && !admin) return;
    if (!wrap) {
      wrap = mk('div', 'sx-notes');
      const b = btn('ghost sx-notes-btn', 'Data notes', 'Data notes: developer notes and demo data (admins only)');
      b.setAttribute('aria-haspopup', 'dialog');
      b.setAttribute('aria-expanded', 'false');
      const pop = mk('div', 'sx-pop sx-notes-pop');
      pop.setAttribute('role', 'dialog');
      pop.setAttribute('aria-label', 'Data notes');
      pop.hidden = true;
      pop.appendChild(mk('div', 'sx-copy'));
      pop.addEventListener('click', relay, true);
      b.addEventListener('click', e => { e.stopPropagation(); popOpen(pop, b); });
      wrap.append(b, pop);
      bar.insertBefore(wrap, q('.sx-more', bar));
    }
    const box = q('.sx-notes-pop > .sx-copy', wrap);
    const notes = admin ? qa(DEV_NOTES, pane).filter(el => !el.closest('.sx-copy, .sx-drawer') && words(el)) : [];
    const demo = admin && DEMO_BTN[t] ? q(DEMO_BTN[t], pane) : null;
    const sig = notes.map(words).join('|') + '|' + (demo ? words(demo) + demo.getAttribute('aria-pressed') : '');
    if (box && box.__sxSig !== sig) {
      box.__sxSig = sig;
      box.textContent = '';
      notes.forEach((el, i) => { const c = copyOf(el, DEV_NOTES, i); c.classList.add('sx-note'); box.appendChild(c); });
      if (demo) box.appendChild(copyOf(demo, DEMO_BTN[t], 0));
    }
    setAttr(wrap, 'hidden', notes.length || demo ? null : '');
  }

  /* ---------------------------------------------------------------- 8. skeletons while a page loads */
  function pageBusy(t, pane) {
    const B = app('busy') || {};
    if (t === 'ppcn' && B.px) return true;
    if ((t === 'st' || t === 'ngram' || t === 'plc') && B.sta) return true;
    if (q('[aria-busy="true"], .pk-loading, .px-busy', pane)) return true;
    if (t === 'ppcn' && /^Loading/.test(words(q('.px-empty', pane)))) return true;
    return ((PAGES[t] || {}).busy || []).some(s => { const el = q(s); return !!el && isBusyMsg(el.textContent); });
  }
  function skeletons(t, pane) {
    const busy = pageBusy(t, pane);
    const now = new Set();
    if (busy) ((PAGES[t] || {}).values || []).forEach(s => qa(s, pane).forEach(el => { if (isPlaceholder(el.textContent)) now.add(el); }));
    qa('.sx-skel', pane).forEach(el => { if (!now.has(el)) el.classList.remove('sx-skel'); });
    now.forEach(el => toggle(el, 'sx-skel', true));
    toggle(pane, 'sx-busy', busy);
  }

  /* ---------------------------------------------------------------- 2. pinned column headers (only the page scrolls) */
  const WRAPS = '.sta-wrap, .xlwrap, .px-tw, .ag-wrap';
  // UI 6: the app's top bar (page title + the controls on the right) is pinned at the top of the page (main > .topbar,
  // sticky); the sidebar sits on the left and takes no height. Measured as core/nav.js navTopH measures it.
  function topBar() {
    const bar = q('#appView .main > .topbar');
    return bar && getComputedStyle(bar).position === 'sticky' ? bar : null;
  }
  function stickTops() {
    // the bars stick under the top bar: its height, as page-kit.js pkStickTop and ppc-new.js pxStick measure it
    const bar = topBar();
    const top = bar ? Math.round(bar.getBoundingClientRect().height) : 0;
    setVar(ROOT, '--pk-top', top + 'px');
    const pp = $('panePpcn');
    if (pp) setVar(pp, '--px-top', top + 'px');
  }
  function pinLine(pane) {
    const top = topBar();
    let line = top ? Math.max(0, top.getBoundingClientRect().bottom) : 0;
    const bar = q('.sx-bar', pane) || q('.px-toolbar', pane);
    if (bar && getComputedStyle(bar).position === 'sticky') line = Math.max(line, bar.getBoundingClientRect().bottom);
    return line;
  }
  function pins() {
    const t = curTab(), pane = paneOf(t);
    if (!pane) return;
    const line = pinLine(pane);
    const list = qa('table', pane).filter(tb => tb.tHead && tb.parentElement && tb.parentElement.matches(WRAPS) && shown(tb));
    // all the measuring first, then all the writing
    const moves = list.map(tb => {
      const r = tb.getBoundingClientRect(), hh = tb.tHead.getBoundingClientRect().height;
      const off = r.top < line && r.bottom - hh > line ? Math.min(line - r.top, r.height - hh) : 0;
      return [tb, Math.max(0, Math.round(off))];
    });
    moves.forEach(([tb, off]) => { setVar(tb, '--sx-ty', off + 'px'); toggle(tb, 'sx-pinned', off > 0); });
    if (t === 'ppcn') pxPlace(pane);
  }

  /* ---------------------------------------------------------------- 9. keyboard shortcuts (UI 1, 17 Dec 2026)
   * On the Advertising pages: "/" puts the cursor in the page's search, "f" opens the Filters drawer, "?" shows the list of
   * shortcuts, Esc closes what is open (the existing Escape handler, and this list). Never while typing in a field, never
   * with Ctrl, Cmd or Alt, and not while one of the page's own dialogs is open. */
  const KEY_LIST = [['/', 'Search this page'], ['f', 'Open the filters'], ['?', 'Show these shortcuts'], ['Esc', 'Close what is open']];
  let keysPop = null;
  const keysOpen = () => !!(keysPop && !keysPop.hidden);
  function keysClose() {
    if (!keysOpen()) return;
    keysPop.hidden = true;
    if (keysPop.__from && keysPop.__from.isConnected) keysPop.__from.focus({ preventScroll: true });
  }
  function keysShow() {
    if (!keysPop) {
      keysPop = mk('div', 'sx-keys', '<div class="sx-keys-h" data-sx><b data-sx>Keyboard shortcuts</b></div><ul data-sx>'
        + KEY_LIST.map(([k, t]) => `<li data-sx><kbd data-sx>${esc(k)}</kbd><span data-sx>${esc(t)}</span></li>`).join('') + '</ul>');
      keysPop.setAttribute('role', 'dialog');
      keysPop.setAttribute('aria-label', 'Keyboard shortcuts');
      keysPop.tabIndex = -1;
      keysPop.hidden = true;
      const x = btn('sx-x', '✕', 'Close');
      x.addEventListener('click', keysClose);
      keysPop.firstChild.appendChild(x);
      document.body.appendChild(keysPop);
    }
    if (keysOpen()) { keysClose(); return; }
    keysPop.__from = document.activeElement;
    keysPop.hidden = false;
    keysPop.focus({ preventScroll: true });
  }
  const typing = el => !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
  function keys(e) {
    if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented || typing(e.target)) return;
    if (!document.body.classList.contains('sx-ads') || q('.modal:not(.hide)')) return;
    const t = curTab(), C = PAGES[t] || {};
    if (e.key === '?') { e.preventDefault(); popClose(); keysShow(); return; }
    if (e.key === '/') {
      const f = C.search ? q(C.search) : null;
      if (f && shown(f)) { e.preventDefault(); keysClose(); popClose(); if (drOpen) drawerClose(true); f.focus(); if (f.select) f.select(); }
      return;
    }
    if (e.key === 'f' || e.key === 'F') {
      const B = BUILT[t], fb = B && B.fbtn;
      if (fb && shown(fb)) { e.preventDefault(); keysClose(); if (drOpen !== t + ':filters') drawerOpen(t + ':filters', fb); }
    }
  }

  /* ---------------------------------------------------------------- the pass: everything above, for the page on screen */
  let lastTab = null, pending = false, burst = 0, burstAt = 0, warned = false;
  function pass() {
    pending = false;
    try {
      account();
      accountFill();
      header();
      stickTops();
      const t = curTab(), pane = paneOf(t);
      // a page that drew itself anew (Product Performance, on every click) dropped its drawers: back in, open or shut as they were
      Object.keys(DR).forEach(id => { const D = DR[id], p = paneOf(id.split(':')[0]); if (p && !D.el.isConnected) p.appendChild(D.el); });
      toggle(document.body, 'sx-ads', !!pane);
      if (document.body.dataset.sxTab !== t) document.body.dataset.sxTab = t;
      if (t !== lastTab) { popClose(); drawerClose(true); lastTab = t; }
      devMarks(pane);
      if (!pane) return;
      if (PAGES[t] && PAGES[t].own) ppcnFit(pane); else build(t);
      barFill(t);
      // the Overview's "Up to date — nightly run of …" line goes to the dot; the same line with a read error (class err) stays
      const tm = t === 'trends' ? $('tMsg') : null;
      if (tm) toggle(tm, 'sx-quiet', isNightlyMsg(tm.textContent) && !tm.classList.contains('err'));
      targetLine(pane);
      notJudged(pane);
      scopes(pane);
      toHelp(t, pane);
      skeletons(t, pane);
      freshFill(false);
      pins();
    } catch (e) {
      if (!warned) { warned = true; console.warn('Sellora layout:', e); }   // the page itself is untouched by a failure here
    }
  }
  function schedule() {
    if (pending) return;
    const now = Date.now();
    if (now - burstAt > 1000) { burstAt = now; burst = 0; }
    pending = true;
    if (++burst > 40) setTimeout(pass, 250);   // a page redrawing without a pause: a pass every 250 ms is enough
    else requestAnimationFrame(pass);
  }
  // The compact header once the page is scrolled (UI review, item 3): html.sx-scrolled past 48 px, off again above 8 px (the
  // gap keeps it from flickering when the shorter top bar moves the page). The bars stick under the top bar: measured again.
  function scrolledMark() {
    const y = window.scrollY || 0, on = ROOT.classList.contains('sx-scrolled');
    if (on ? y > 8 : y <= 48) return;
    ROOT.classList.toggle('sx-scrolled', !on);
    stickTops();
    schedule();
  }
  let pinPending = false;
  const pinSoon = () => { if (!pinPending) { pinPending = true; requestAnimationFrame(() => { pinPending = false; scrolledMark(); pins(); }); } };

  function start() {
    pass();
    new MutationObserver(schedule).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'hidden', 'aria-pressed', 'disabled'] });
    window.addEventListener('scroll', pinSoon, { passive: true });
    window.addEventListener('resize', () => { pinSoon(); schedule(); });
    window.addEventListener('hashchange', schedule);
    // pop-ups close on a click elsewhere or on Escape; Product Performance's dates and quick filters too
    document.addEventListener('click', e => {
      if (openPop && !openPop.pop.contains(e.target) && !openPop.btn.contains(e.target)) popClose();
      const pp = $('panePpcn');
      if (pp && (pp.classList.contains('sx-pxd-open') || pp.classList.contains('sx-pxf-open'))
        && !(e.target.closest && e.target.closest('.px-hbar, .px-row2, .sx-pxd, .sx-pxf, .px-pop, .px-dpop'))) {
        pp.classList.remove('sx-pxd-open', 'sx-pxf-open');
        schedule();
      }
    }, true);
    document.addEventListener('keydown', keys);
    document.addEventListener('keydown', e => {
      if (e.key !== 'Escape') return;
      if (keysOpen()) { keysClose(); return; }
      if (openPop) { const b = openPop.btn; popClose(); if (b) b.focus({ preventScroll: true }); return; }
      if (drOpen && !q('.modal:not(.hide)')) { drawerClose(); return; }
      const pp = $('panePpcn');
      if (pp && (pp.classList.contains('sx-pxd-open') || pp.classList.contains('sx-pxf-open'))) { pp.classList.remove('sx-pxd-open', 'sx-pxf-open'); schedule(); }
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
