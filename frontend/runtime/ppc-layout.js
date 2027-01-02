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
 * On EVERY page: the left menu's groups as drop-downs, in every module (18.; its colours are in the CSS, 18. "THE MENU"), and 3.
 * On the Advertising pages (the Ads menu, without the retired PPC & Organic view):
 *   1. one slim bar (pinned) in place of the big filter card: brand, search, Filters, saved views, the page's main actions and
 *      a ⋯ menu (Export, Excel, settings); under them, in the same bar, the page's dates as a row of buttons (10.). Every other filter goes in a side drawer; the active
 *      filters stay under the bar as chips, each with its ✕.
 *   2. only the page scrolls: tables lose their inner scroll box, and their column headers stay pinned under the bar.
 *   3. the developer setting (below) is a row in the page's own profile menu at the top right (src/index.html #profMenu,
 *      since UI 6 the sidebar look: Settings, Access, Guide and Sign out live there; core/sidebar.js opens it).
 *   4. one dot beside the page title on EVERY Advertising page for data freshness: green fresh, orange getting old, red old, grey
 *      while newer figures are on their way (never green over a kept old copy), with its words and the last day of the sales and
 *      of the ads beside it, the details in its pop-up; the "Data as of" strips, "Up to date" lines, "Also read" row and the
 *      date notes on cards are hidden. What it says comes from window.__sxApp.fresh (ads/ads-dates.js adsFresh).
 *   5. the no-target banners become one line, "Set target ACoS for N brands · N term rows not judged [Set]"; in tables, a
 *      "Not judged" chip with the full sentence in its tip.
 *   6. one ⓘ per page: a help drawer with How Sellora decides, the report notes and the colour legends; the second page
 *      title is hidden. Since 22 Dec 2026 (11., "cleaner pages") every note on a page is in it: a page opens on its title, its
 *      bar and its figures.
 *   7. test leftovers (the TEST LINK pill, "Coming", greyed "coming soon" dates, test-site notes, Demo data) show only with
 *      the developer setting (profile menu; off by default). The TEST LINK pill sits in the top bar (#envSlot) since UI 6.
 *   8. skeletons in place of "—" and "$0" while a page loads; the dot never says "old" before loading has finished.
 *   9. keyboard shortcuts: "/" the page's search, "f" the Filters drawer, "?" the list of shortcuts, Esc closes what is open.
 *  10. the same controls on every page (UI review, 21 Dec 2026): ONE brand switch (23 Dec 2026: "Both | Ridhi | CPC" in one pill, as on
 *      the Sales pages, first in the bar; the drop-down it was before stays behind it, out of sight) and THE DATES AS BUTTONS (22 Dec 2026): a row of its own with the
 *      ranges used most (Yesterday, 7, 14 and 30 days, This month), the one picked in solid blue, the others under More, and beside
 *      them the exact days on screen and what they are compared with, in words. A page
 *      whose brand is a row of buttons (Live vs Last Year, Product Performance) gets a drop-down that presses the page's own
 *      button (brandProxy); the page's row stays in place, hidden, with its handler. The cards' one look is in the CSS (12.).
 *      AMAZON'S CLOCK (23 Dec 2026) on the Overview and Today, beside the ⓘ: Amazon's day follows US Pacific time, so "yesterday"
 *      is often not India's; its pop-up says both times, and when Amazon's next day starts.
 *  11. CLEANER PAGES (22 Dec 2026, step 6 of the Advertising plan):
 *      a. the notes (how a figure is worked out, data dates, why two reports differ, source tags) are behind the ⓘ, each under the
 *         name of its card. What changes how the figures read RIGHT NOW comes first there ("Good to know now"), and the ⓘ wears a
 *         small amber dot while there is any. An error, or a page that is still loading, always stays on the page itself.
 *      b. one filter row: saved views, the review list and Data notes are in the ⋯ menu (the ⋯ shows how many changes wait).
 *      c. a locked "Apply to Amazon" button shows wherever a page offers a change, with its lock and why in a few words (hidden until
 *         26 Dec 2026); what it waits for, step by step, is behind the ⓘ. The lock is the page's own (ads/search-terms.js staApplySteps).
 *
 * INVENTORY'S TWO PAGES WEAR IT TOO (2 Jan 2027): a menu heading in src/index.html names the pages of its own that get this layout. data-ads:
 * pages that run on Advertising's code (Inventory Guard). data-look: pages with a code of their own (Inventory Age; its look: the CSS, 21.).
 *
 * Off switch: localStorage 'sellora.layout' = 'classic', then reload: the page exactly as before.
 * The page's own values are read (never written) through window.__sxApp, which the build adds at the end of the app's module. */
/* global document, localStorage, Event, MutationObserver, requestAnimationFrame, getComputedStyle, setTimeout, setInterval, console, module */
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
  const LEVEL_WORDS = { none: 'No data dates on this page', green: 'Data is fresh', wait: 'Checking', amber: 'Data is getting old', red: 'Data is old' };
  // "2026-12-21" → "21 Dec"
  const dayTxt = d => (/^\d{4}-\d{2}-\d{2}$/.test(d || '') ? `${Number(d.slice(8))} ${MON[Number(d.slice(5, 7)) - 1]}` : '');
  /* What the dot says: { level, words, days }. F: how far the page's sales and ad figures reach (ads/ads-dates.js adsFresh: { wait, st,
   * sales, ads, newer, today, old }); own: the level of what the page reads besides them (its stock, its hourly upload), ownWords: that,
   * in words; busy: the page is still loading. GREY FIRST: while anything newer is on its way the figures on screen may be the kept
   * copy's, so the dot is never green then. */
  function dotState(F, own, ownWords, busy) {
    const none = !F && (own === 'none' || !own);
    if (busy || own === 'wait' || (F && (F.wait || F.st === 'wait'))) return none ? { level: 'none', words: LEVEL_WORDS.none, days: '' } : { level: 'wait', words: LEVEL_WORDS.wait, days: '' };
    if (none) return { level: 'none', words: LEVEL_WORDS.none, days: '' };
    if (F && F.st === 'failed') return { level: 'red', words: 'Could not check the data', days: '' };
    const days = F ? [F.sales ? 'sales to ' + dayTxt(F.sales) : 'no sales yet', F.ads ? 'ads to ' + dayTxt(F.ads) : 'no ad figures yet'].join(', ') : '';
    const base = F ? brandLevel(F.sales, F.ads, F.today, F.old) : 'none', level = worst([base, own || 'none', F && F.newer ? 'amber' : 'none']);
    const words = level === base ? LEVEL_WORDS[level] : level === own ? ownWords || LEVEL_WORDS[level] : 'Newer data is in';
    return { level, words, days };
  }
  /* The same for a page whose figures are one stock report a brand (PAGES' stock). S: [{ name, day, at, old, lost }] of the brands on screen, null while they are
   * read. Never "sales to …, ads to …": it names the stock's own day. Orange: one is over a week old, or missing; red: one could not be read (lost). */
  function stockState(S, busy) {
    if (busy || !S) return { level: 'wait', words: 'Checking', days: '' };
    if (S.some(x => x.lost)) return { level: 'red', words: 'A stock report could not be read', days: S.map(x => `${x.name} ${x.lost ? 'not read' : x.day || 'none'}`).join(', ') };
    if (!S.some(x => x.at)) return { level: 'amber', words: 'No stock report yet', days: '' };
    const old = S.some(x => x.old), miss = S.some(x => !x.at);
    return { level: old || miss ? 'amber' : 'green', words: old ? 'Stock report is old' : miss ? 'A stock report is missing' : 'Stock report is fresh', days: S.map(x => `${x.name} ${x.day || 'none'}`).join(', ') };
  }
  // "1,234 term rows not judged: no target." → 1234
  const numIn = t => { const m = /(\d[\d,]*)/.exec(String(t || '')); return m ? Number(m[1].replace(/,/g, '')) : 0; };
  const nOf = (n, one, many) => `${Number(n).toLocaleString('en-US')} ${n === 1 ? one : many}`;
  // The one line in place of the no-target banners. rows: null when the page does not count them (N-Gram, Placement).
  const tgtLineText = (brands, rows) => `Set target ACoS for ${nOf(brands, 'brand', 'brands')}` + (rows == null ? '' : ` · ${nOf(rows, 'term row', 'term rows')} not judged`);
  // The full sentences a table row says when no target ACoS judges it: search-terms.js r.hold (as the verdict's reason, and
  // as the next step "Hold · …"), and STA_NOTGT, with what follows it, on N-Gram and Placement.
  const NOT_JUDGED = [/^No target ACoS: profit not judged$/, /^Hold · No target ACoS: profit not judged$/, /^Has orders · not judged \(no target\)/];
  const isNotJudged = t => NOT_JUDGED.some(re => re.test(String(t || '').replace(/\s+/g, ' ').trim()));
  // The Overview's freshness message ("Up to date — nightly run of …"): the dot says it. Its other messages stay on the page.
  const isNightlyMsg = t => /^(Up to date — nightly run of |Brought in nightly run of |Nothing new from last night's run)/.test(String(t || '').trim());
  // A sentence under a figure cut to a few words: all of it when it is short, else its first clause that says something in a
  // few words ("$190 spend in 8 search terms, each counted once · …" → "$190 spend in 8 search terms"), else nothing.
  const SHORT_MAX = 36, HALF = /^(then|and|or|but|so|with|of|all|each|as|to)\b/i;   // HALF: the start of half a sentence
  function shortLine(t) {
    const all = String(t || '').replace(/\s+/g, ' ').trim().replace(/\.$/, '');
    if (all.length <= SHORT_MAX) return all;
    return all.split(/ · |, | — |: |\. /).map(x => x.trim().replace(/\.$/, '')).find(x => x.length <= SHORT_MAX && / /.test(x) && !HALF.test(x)) || '';
  }
  // Inventory Guard's "Next 14 days": the products and the money at risk, without where the inbound figure comes from.
  const firstParts = (t, n) => String(t || '').replace(/\s+/g, ' ').trim().split(' · ').slice(0, n).join(' · ');
  // "Last 7 days, 14–20 Dec: sales still coming in." → "Sales still coming in" (the chip in place of the window's note)
  const winChip = t => { const m = /:\s*([^:]+?)\.?\s*$/.exec(String(t || '').replace(/\s+/g, ' ').trim()); const w = m ? m[1].trim() : ''; return w ? w.charAt(0).toUpperCase() + w.slice(1) : 'Good to know'; };
  // A message that must stay on the page: something could not be read or done, or stops the page's suggestions.
  const isBadMsg = t => /^\W*(Could not|No decisions yet|Nothing to export|Pick a From date)/i.test(String(t || '').trim());
  const isBusyMsg = t => /^(Loading|Reading|Asking Amazon|Bringing in last night|Checking \d+ ad report)/i.test(String(t || '').trim());

  /* ---------------------------------------------------------------- the pages (every selector is the page's own) */
  // brand / inline / actions / menu / under / drawer: the page's elements moved into the bar, its ⋯ menu, under it, or the
  // (views and review, the saved views and the review list's button, are the first things in the ⋯ menu: 11b.)
  // filters drawer (an element inside a labelled field moves with its field). dates: the page's own date controls, moved into the
  // bar's row of dates as they are; a drop-down of ranges among them (chips) is shown as a row of buttons that press it
  // (selChips). A brand that is a row of buttons gets a drop-down in front
  // of it (brandProxy) and the row is hidden: still the page's, pressed by the drop-down. when: the page's own words for the days
  // on screen, put beside the buttons; span: its drop-down of every other stretch, put under More (10.). old: what the dot says
  // when what the page reads besides sales and ads is old. Anything else left
  // in the old card goes in the drawer too, so no filter is lost. hide: the page's own buttons this layout replaces (they
  // still work, off screen). notes / legends: shown in the help drawer (copies), hidden on the page. now: the same, for what
  // changes how the figures read right now (first in the drawer). msgs: a page's message lines, in the drawer too while they
  // hold no error and nothing is loading. brief: a long line under a figure, cut to a few words (all of it in the drawer), or
  // [selector, n]: the first n parts of a line of parts ("Last 30 days · Sponsored Products · …" → "Last 30 days").
  const PAGES = {
    // Today (step 7, 23 Dec 2026: ads/today.js): brand, the bulk file; no dates (its suggestions have their own 30 days).
    today: { card: '#paneToday > .pk-controls', brand: ['#tdyBrand'], actions: ['#tdyDl'], review: '#tdyRlBtn', apply: true, busy: ['#tdyMain .tdy-wait'] },
    trends: {
      card: '#paneTrends > .pk-controls', brand: ['#tBrand'],
      dates: ['#tRangeSeg^', '#tCustom'], when: '#tWhen', span: '#tSpan',
      // (the new look, 18.: one row. By day, week, month or quarter is for the charts further down: in the ⋯ menu, with Refresh)
      apply: true, menu: ['#tGranDay^', '#tRefresh', '#tExport', '#tXl'], under: ['#tMsg'],
      now: ['#tHealth .adh-notes', '#paneTrends .adx-cmiss'],
      brief: [['#paneTrends .adx-ch-sub', 1], ['#paneTrends .adx-camp-head .ui-note', 1], ['#tHealth .adh-tt > small', 1]],
      notes: ['#tBoxes .adx-meta', '#paneTrends .adx-cfoot > span', '#tHealth .adh-foot > .adh-rest', '#tHealth .adh-foot > .adh-srcs'],
      legends: ['#paneTrends .adx-clegend', '#paneTrends .adx-legend', '#tChart + .muted'],
      busy: ['#tMsg'], values: ['#tKpis .metric .v'],
    },
    yoy: {
      card: '#paneYoy > .pk-controls', brand: ['#yoyBrand'],
      dates: ['#yoyPeriod', '#yoyPick', '#yoyDayBox'], when: '#yoyWhen',
      inline: ['#yoyMode'], menu: ['#yoyRefresh', '#yoyXl'], under: ['#yoyMsg'],
      // no channel toggle, so no filters drawer (no Shopify: 19 Dec 2026, Vansh — a deliberate change)
      notes: ['#yoyCmp', '#yoyPnote', '#yoyAdsNote', '#paneYoy .sd-panel > .yoy-note'], msgs: ['#paneYoy .yoy-sec-sub'], legends: ['#paneYoy .yoy-legend'],
      busy: ['#yoyRefresh', '#yoyMsg'], values: ['#paneYoy .sd-card .val', '#paneYoy .sd-card .sub'],
    },
    st: {
      card: '#paneSt > .pk-controls', brand: ['#stBrand'], dates: ['#stWin'], when: '#stWhen',
      search: '#stFilter', views: '#stViews', actions: ['#stPlanBtn'], review: '#stRlBtn', menu: ['#stCsv', '#stXl', '#stSetBtn'],
      under: ['#stChips', '#stTgtWarn', '#stWinNote', '#stMsg'], drawer: ['#stPf', '#stMinSpend', '#stMore'],
      apply: true, chips: '#stChips', clear: ['#stChips [data-fx="all"]', '#stFClear'], hide: ['#stMoreBtn', '#stLegendBtn', '#stFClear'],
      now: ['#stWinNote'], msgs: ['#stMsg'], brief: ['#stBoxes .sta-q', '#stBoxes .sta-big > span', '#stFoot > span:not(.sta-added):not(.sta-pages)'],
      notes: ['#paneSt .sta-h small', '#paneSt .sta-thead .tt > small', '#stSum .sta-bline > .sta-dash:not(.sta-bad)'], busy: ['#stMsg'], values: ['#stParts b', '#stSum b', '#stBoxes b'],
    },
    // Campaigns (UI 5, 17 Dec 2026: ads/campaigns.js): brand, the 7 / 30-day window, the search, Excel; from 30 Dec 2026 the review list too
    // (a campaign is switched on or paused at the campaign level: ads/campaigns-edit.js).
    camp: {
      card: '#paneCamp > .pk-controls', brand: ['#campsBrand'], dates: ['#campsWin'], when: '#campsWhen', search: '#campsFilter', review: '#campsRlBtn',
      menu: ['#campsXl'], under: ['#campsMsg'], busy: ['#campsMsg'], values: ['#campsSum b'],
      msgs: ['#campsMsg'], notes: ['#campsSub', '#campsFoot .camps-split'],
    },
    // Campaign builder (PR 20, 23 Dec 2026: ads/builder.js): brand, the dates; its search and product stand over its own table.
    cbuild: {
      card: '#paneCbuild > .pk-controls', brand: ['#cbBrand'], dates: ['#cbWin'], when: '#cbWhen', review: '#cbRlBtn', menu: ['#cbXl'],
      apply: true, under: ['#cbMsg'], values: ['#cbBoxes .adx-v > b'],
    },
    ngram: {
      card: '#paneNgram > .pk-controls', brand: ['#ngBrand'], dates: ['#ngWin'], when: '#ngWhen',
      inline: ['#ngSize'], search: '#ngFilter', views: '#ngViews', review: '#ngRlBtn', menu: ['#ngCsv', '#ngXl', '#ngXlsx'],
      under: ['#ngChips', '#ngTgtWarn', '#ngWinNote', '#ngMsg'], drawer: ['#ngPf', '#ngMin', '#ngMinI', '#ngAcosLo'],
      apply: true, chips: '#ngChips', clear: ['#ngChips [data-fx="all"]'], hide: ['#ngLegendBtn'],
      now: ['#ngWinNote'], msgs: ['#ngMsg'], brief: ['#ngBoxes .sta-q', '#ngFoot > span:not(.sta-added):not(.sta-pages)'],
      notes: ['#paneNgram .sta-h small', '#paneNgram .sta-thead .tt > small'], busy: ['#ngMsg'], values: ['#ngBoxes b'],
    },
    plc: {
      card: '#panePlc > .pk-controls', brand: ['#plcBrand'], dates: ['#plcWinSeg'], when: '#plcWhen',
      search: '#plxFilter', views: '#plcViews', review: '#plxRlBtn', menu: ['#plcCsv', '#plcXl'],
      under: ['#plcChips', '#plcTgtWarn', '#plcWinNote', '#plcMsg'], drawer: ['#plcPf', '#plxPlace', '#plxState'],
      apply: true, chips: '#plcChips', clear: ['#plcChips [data-fx="all"]'], hide: ['#plxLegendBtn'],
      now: ['#plcWinNote', '#plcMsg .sta-warnline'], msgs: ['#plcMsg'], notes: ['#panePlc .sta-thead .tt > small'],
      busy: ['#plcMsg'], values: ['#plxKpis b'],
    },
    daypart: {
      card: '#paneDaypart > .pk-controls', brand: ['#dpBrand'], dates: ['#dpPeriod'], inline: ['#dpModeSeg'],
      apply: true, views: '#dpViews', actions: ['#dpUpBtn', '#dpDemoBtn'], review: '#dpRlBtn', menu: ['#dpCsv', '#dpXl'], hide: ['#dpLegendBtn'],
      notes: ['#paneDaypart .dp-both', '#paneDaypart .dp-only > .dp-why', '#paneDaypart .dp-empty > :is(p, ol)', '#paneDaypart .sta-thead .tt > small'], brief: ['#paneDaypart .sta-q'],
      old: 'Hourly data is old',
      legends: ['#paneDaypart .dp-legend', '#paneDaypart .dsc-legend'],
    },
    // Budgets (PR 8, 23 Dec 2026: ads/budgets.js): always this month, so no row of dates (each box says its own days).
    budgets: {
      card: '#paneBudgets > .pk-controls', brand: ['#budBrand'], inline: ['#budShow'], search: '#budQ', actions: ['#budPlanBtn'], menu: ['#budXl'],
      under: ['#budMsg'], values: ['#budBoxes .adx-v > b'],
    },
    invguard: {
      card: '#paneInvguard > .pk-controls', brand: ['#igBrand'], search: '#igQ', views: '#igViews',
      apply: true, actions: ['#igBulkBtn', '#igDemoBtn'], review: '#igRlBtn', menu: ['#igCsv', '#igXl'], drawer: ['#igFilters'], hide: ['#igLegendBtn'],
      notes: ['#igMain .ig-both', '#igMain .ig-lost', '#igMain .dp-empty > p + p', '#igMain .ig-chead .tt > small', '#igMain .sta-tcard:not(.ig-fc) .sta-thead .tt > small'], brief: [['#igMain .ig-fc .sta-thead .tt > small', 3]],
      old: 'Stock data is old',
    },
    // Inventory Age (2 Jan 2027: inventory/inventory-age.js), a page of the Inventory menu. stock: its figures are one report of the stock, not
    // sales and ads, so the dot names each brand's own report (stockState).
    age: {
      card: '#paneAge > .ag-toolbar', brand: ['#ageBrandView'], inline: ['#ageViewParent^'], search: '#ageFilter', views: '#ageViews', actions: ['#ageGo'], menu: ['#ageCsv', '#ageXl'],
      under: ['#ageMsg'], busy: ['#ageMsg'], stock: true,
      help: { q: 'How long has the stock been at Amazon?', how: 'Every figure comes from Amazon\'s FBA inventory age report, one for each brand. Stock counts as aged from 181 days, and as over a year old from 366 days. '
        + 'The storage cost is Amazon\'s own estimate for next month, for all of a product\'s stock. Refresh both brands asks Amazon for a new report; until then the page shows the last one, with its time.' },
    },
    ppch: {
      card: '#panePpch > .pk-controls', brand: ['#ppchBrand'], dates: ['#ppchRange'], when: '#ppchWhen', chips: ['#ppchRange'], search: '#ppchFilter',
      menu: ['#ppchCsv', '#ppchXl'], under: ['#ppchMsg'], drawer: ['#ppchMore'], clear: ['#ppchFClear'], hide: ['#ppchMoreBtn', '#ppchFClear'],
      count: () => { const n = document.getElementById('ppchMoreN'); return n && !n.classList.contains('hide') ? numIn(n.textContent) : 0; },
      busy: ['#ppchMsg'], values: ['#ppchSum b'], msgs: ['#ppchMsg'], notes: ['#ppchSub'],
    },
    deals: {
      // the weeks: Planner's (#dWeeks) or Completed's (#dDoneWeeks), whichever the mode shows; Events and HDA have none, so
      // the row of dates steps aside there (barFill)
      card: '#paneDeals > .pk-controls', brand: ['#dBrand'], dates: ['#dWeeks', '#dDoneWeeks'], chips: ['#dWeeks', '#dDoneWeeks'],
      inline: ['#dModePlan^'],
      search: '#dFilter', actions: ['#dHdaAdd'], menu: ['#dImport', '#dHdaImp', '#dImgs', '#dExport', '#dXl'], under: ['#dMsg'],
      drawer: ['#dPlanFilter', '#dHdaMin'], busy: ['#dMsg'], values: ['#dKpis .metric .v'],
    },
    // Product Performance draws its whole page again on every click (ppc-new.js), so nothing of it is moved: its own bar is
    // made slim with CSS, and the few pieces added to it are put back after every drawing (ppcnFit).
    ppcn: { own: true, apply: true, notes: ['#panePpcn .px-note'], brief: [['#panePpcn .px-recdd .adh-tt > small', 1]], values: ['#panePpcn .px-strip6 b'] },
  };

  if (typeof module === 'object' && module && module.exports) {
    module.exports = { isPlaceholder, ageDays, dayFromTxt, brandLevel, worst, dotState, stockState, dayTxt, numIn, tgtLineText, isNotJudged, isNightlyMsg, isBusyMsg, isBadMsg, shortLine, firstParts, winChip, PAGES };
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

  /* ---------------------------------------------------------------- 12. five to seven columns a table (the new look, 23 Dec 2026)
   * What each table leaves out the first time it is opened in this browser. It is the page kit's own column choice (core/page-kit.js,
   * sellora.cols.<page>), written before the page reads it, and only where nobody chose yet: the Columns menu shows any of them again
   * ("Show every column" too), and the Excel and CSV files always hold them all. */
  const COLS0 = {
    st: ['Clicks', 'CVR', 'CPC', 'Impr.', 'Path', 'Path · campaign and target', 'Campaign · ad group', 'Campaigns', 'ROAS', 'Judged from'],
    'st-paths': ['CPC', 'Orders'],
    ngram: ['Search terms', 'Clicks', 'No-order spend', 'CVR', 'Campaigns', 'Converting terms'],
    plc: ['Clickshare', 'Clicks', 'Orders', 'CPC', 'CVR'],
    invguard: ['FC transfer', 'Inbound', 'Campaigns', 'ACoS 7 d'],
    ppch: ['By · device', 'Campaign · ad group', 'Device', 'Brand'],
    'deals-done': ['Days', 'Brand'],
    'deals-hda': ['Days', 'Brand', 'Where from', 'Run by', 'Note'],
  };
  Object.keys(COLS0).forEach(p => { if (store('sellora.cols.' + p) == null) store('sellora.cols.' + p, JSON.stringify(COLS0[p])); });

  /* ---------------------------------------------------------------- small tools */
  // A phone: the bar keeps the brand, ONE date button and ⋯ in its first row (18.; the CSS's 620 px).
  const phone = () => { try { return window.matchMedia('(max-width:620px)').matches; } catch { return false; } };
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

  /* ---------------------------------------------------------------- 10. the dates as buttons (22 Dec 2026)
   * The page's own date buttons in one row under the bar's filters. On view: the ranges used most; UNDER MORE: the ones the page
   * marks with data-more (its number is the order there; Product Performance: PX_MORE), "Your own dates" and the page's drop-down of
   * other stretches. The buttons stay the page's: More holds copies that press them. The one picked is solid blue; when it is one of
   * More's, More is, and says its name. BESIDE THE BUTTONS: the days on screen in words, written by the page (when in PAGES), or else
   * the picked button's own days. A button's days are in its tip and in More's list. */
  const DATE_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true" data-sx><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>';
  function dateRow() {
    const row = mk('div', 'sx-dates', DATE_ICON);
    row.setAttribute('role', 'group');
    row.setAttribute('aria-label', 'Dates');
    return row;
  }
  // A button's days, shorter: "calendar 15 Dec–21 Dec" → "15–21 Dec" ("settled" goes too: the words beside the buttons say "final
  // figures"). The button's tip has them whole: "Final figures, 16 Nov–15 Dec".
  function dayWords(row) {
    qa('.segbtn small', row).forEach(s => {
      const b = s.closest('.segbtn'), t = words(s);
      const d = t.replace(/^(calendar|settled)\s+/i, '').replace(/(^|\s)(\d{1,2}) ([A-Z][a-z]{2})–(\d{1,2}) \3$/, '$1$2–$4 $3');
      if (d === t) return;
      if (!b.title) b.title = t.replace(/^calendar\s+/i, '').replace(/^settled\s+/i, 'Final figures, ');
      setText(s, d);
    });
  }
  // Product Performance's ranges that go under More, in order (its own keys, ppc-new.js PX_DATES); "pop-date" opens its own dates.
  const PX_MORE = ['lwk', 'w4', 'lmonth', 'w13', 'today', 'pop-date'];
  const moreRank = b => (b.dataset.more ? Number(b.dataset.more) : b.dataset.pxdk || b.dataset.px === 'pop-date' ? PX_MORE.indexOf(b.dataset.pxdk || 'pop-date') + 1 : 0);
  const BTNS = '.segbtn, .sd-toggle button, .px-dchip';
  const isOn = b => b.classList.contains('on') || b.getAttribute('aria-pressed') === 'true';
  // A button's name and its days ("Last month", "1–30 Nov"): its second line, or (Product Performance) data-pxdays.
  function btnWords(b) {
    const sm = q('small', b), days = b.dataset.pxdays || words(sm);
    const name = [...b.childNodes].filter(n => n !== sm).map(n => n.textContent).join('').replace(/\s+/g, ' ').replace(/\s*▾\s*$/, '').trim();
    return { name, days };
  }
  // The list of dates inside the window, also where its button stands at the right edge, and when the window changes while it is open (a phone turned).
  function popInside(pop) {
    pop.style.left = '0px';
    if (!pop.hidden) pop.style.left = Math.min(0, document.documentElement.clientWidth - 8 - pop.getBoundingClientRect().right) + 'px';
  }
  /* More: made once per row, filled on every pass (the page draws its buttons anew; Product Performance its whole row). span: the
   * page's drop-down of other stretches; own: what "Your own dates" does. Nothing to put in it: no button. */
  function moreMake(row, span) {
    const wrap = mk('div', 'sx-dmore hide');
    const b = btn('sx-dmore-btn', '<span data-sx>More</span><i data-sx aria-hidden="true">▾</i>');
    b.setAttribute('aria-haspopup', 'menu');
    b.setAttribute('aria-expanded', 'false');
    const pop = mk('div', 'sx-pop sx-dmore-pop');
    pop.setAttribute('role', 'menu');
    pop.setAttribute('aria-label', 'More dates');
    pop.hidden = true;
    const list = mk('div', 'sx-dmore-list');
    pop.appendChild(list);
    list.addEventListener('click', e => {
      const it = e.target.closest('button');
      if (!it || it.disabled) return;
      popClose();
      if (it.dataset.own) {
        // (the page's two date boxes come with it)
        if (span.value !== 'custom') { span.value = 'custom'; span.dispatchEvent(new Event('change', { bubbles: true })); }
        const f = q('input[type="date"]', row), cal = q('.acal-btn[aria-expanded="false"]', row);
        if (cal) cal.click(); else if (f) f.focus({ preventScroll: true });   // the sales calendar opens with it (ads/ads-cal.js)
      } else { const src = moreSrc(row)[Number(it.dataset.i)]; if (src) src.click(); }
      schedule();
    });
    if (span) {
      const f = mk('label', 'sx-dmore-span', '<span data-sx>Other range</span>');
      f.appendChild(span);
      span.addEventListener('change', () => setTimeout(popClose, 0));
      pop.appendChild(f);
    }
    b.addEventListener('click', e => {
      e.stopPropagation();
      popOpen(pop, b);
      popInside(pop);
    });
    wrap.append(b, pop);
    wrap.__sxSpan = span || null;
    return wrap;
  }
  // (on a phone every range is under the one button: the row's own first, then More's)
  const moreSrc = row => qa(BTNS, row).filter(b => !b.closest('.sx-dmore, .hide') && (moreRank(b) > 0 || phone()) && (!b.classList.contains('sx-soon') || devOn())).sort((a, b) => moreRank(a) - moreRank(b));
  function moreFill(row) {
    const wrap = q('.sx-dmore', row);
    if (!wrap) return;
    const span = wrap.__sxSpan, src = moreSrc(row), all = qa(BTNS, row).filter(b => !b.closest('.sx-dmore'));
    all.forEach(b => toggle(b, 'sx-inmore', src.includes(b)));
    toggle(wrap, 'hide', !src.length && !span);
    if (!src.length && !span) return;
    const on = all.find(isOn), picked = on && src.includes(on) ? (on.dataset.px ? 'Your own dates' : btnWords(on).name) : '';
    const o = span && !on ? span.options[span.selectedIndex] : null, mine = !!o && span.value === 'custom';
    const name = picked || (mine ? 'Your own dates' : o ? words(o) : ''), b = q('.sx-dmore-btn', wrap);
    setText(b.firstChild, name || (phone() ? 'Dates' : 'More'));
    toggle(b, 'on', !!name);
    setAttr(b, 'aria-label', name ? `More dates: ${name} is picked` : 'More dates');
    setHtml(q('.sx-dmore-list', wrap), src.map((x, i) => {
      const w = btnWords(x);
      return `<button type="button" role="menuitemradio" data-sx data-i="${i}" aria-checked="${isOn(x)}"${x.disabled ? ' disabled' : ''} title="${esc(x.title)}"><span data-sx>${esc(x.dataset.px ? 'Your own dates' : w.name)}</span><small data-sx>${esc(x.dataset.px && !isOn(x) ? '' : w.days)}</small></button>`;
    }).join('') + (span ? `<button type="button" role="menuitemradio" data-sx data-own="1" aria-checked="${mine}"><span data-sx>Your own dates</span><small data-sx>pick two days</small></button>` : ''));
  }
  // The days in words beside the buttons: the page's own (moved into the row once), else the days of the button picked.
  function whenFill(row) {
    const el = q('.sx-when', row);
    if (!el) return;
    if (el.hasAttribute('data-sx')) {
      const on = qa(BTNS, row).find(b => !b.closest('.sx-dmore') && isOn(b) && !b.closest('.hide')), d = on ? btnWords(on).days : '';
      setHtml(el, d ? `<b data-sx>${esc(d)}</b>` : '');
    }
    toggle(el, 'is-empty', !words(el));
  }
  /* The page draws its date buttons anew after each read. Until the next pass (a frame later at best) More's buttons and the greyed
   * ones would stand in the row, wrap it to a second line and move the whole page down and up again: put right at once, before the
   * browser draws anything (the observer runs as soon as the page's own code is done). */
  function datesNow(list) {
    const rows = new Set();
    list.forEach(m => { const r = m.type === 'childList' && m.target.closest ? m.target.closest('.sx-dates') : null; if (r) rows.add(r); });
    rows.forEach(row => { soonMarks(row); dayWords(row); moreFill(row); whenFill(row); });
  }
  /* A drop-down of ranges (PPC History's, the Deal Calendar's weeks) as a row of buttons: each sets the page's own drop-down and
   * tells the page, which does the rest; the button follows the drop-down. The drop-down stays in the bar, out of sight. */
  function selChips(sel) {
    const seg = mk('div', 'seg sx-selchips');
    seg.setAttribute('role', 'group');
    seg.setAttribute('aria-label', sel.getAttribute('aria-label') || sel.title || 'Dates');
    seg.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b || sel.value === b.dataset.v) return;
      sel.value = b.dataset.v;
      sel.dispatchEvent(new Event('change', { bubbles: true }));
      schedule();
    });
    seg.__sxSel = sel;
    return seg;
  }
  const selHidden = s => s.hidden || s.classList.contains('hide');
  function selSync(seg) {
    const s = seg.__sxSel;
    toggle(seg, 'hide', selHidden(s));
    setHtml(seg, [...s.options].filter(o => !o.hidden && !o.disabled).map(o => {
      const t = words(o), [a, b] = t.replace(/^(Finished in last|Last) /, '').split(' · ');
      return `<button type="button" class="segbtn" data-sx data-v="${esc(o.value)}"${/^(39|52|78) weeks$/.test(a) ? ` data-more="${a.slice(0, 2)}"` : ''} title="${esc(t)}">${esc(a)}${b ? `<small data-sx>${esc(b)}</small>` : ''}</button>`;
    }).join(''));
    qa('button', seg).forEach(b => { const on = b.dataset.v === s.value; toggle(b, 'on', on); setAttr(b, 'aria-pressed', on ? 'true' : 'false'); });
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

  /* THE SWITCH ITSELF (23 Dec 2026, step 9 of the plan): "Both | Ridhi | CPC" in one pill. It sets the drop-down behind it (the page's own, or
   * brandProxy's) and tells the page, as if it was picked there; it follows the drop-down on every pass. One brand allowed: that one
   * alone, not to be pressed. The whole name is in each button's tip. */
  const BRAND_PILL = { ALL: 'Both', SP: 'Ridhi', CPC: 'CPC' };
  function pillMake(sel, cls) {
    const p = mk('div', 'sx-bpill' + (cls ? ' ' + cls : ''));
    p.setAttribute('role', 'group');
    p.setAttribute('aria-label', 'Brand');
    p.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b || b.disabled || sel.value === b.dataset.b) return;
      sel.value = b.dataset.b;
      sel.dispatchEvent(new Event('change', { bubbles: true }));
      schedule();
    });
    p.__sxSel = sel;
    setAttr(sel, 'aria-hidden', 'true');
    setAttr(sel, 'tabindex', '-1');
    return p;
  }
  function pillSync(p) {
    const s = p.__sxSel;
    setHtml(p, [...s.options].map(o => `<button type="button" data-sx data-b="${esc(o.value)}" title="${esc(words(o))}">${esc(BRAND_PILL[o.value] || words(o))}</button>`).join(''));
    qa('button', p).forEach(b => {
      const on = b.dataset.b === s.value;
      toggle(b, 'on', on);
      setAttr(b, 'aria-pressed', on ? 'true' : 'false');
      setAttr(b, 'disabled', s.disabled ? '' : null);
    });
    toggle(p, 'hide', s.hidden || s.classList.contains('hide'));
  }

  /* ---------------------------------------------------------------- which page is on screen */
  let ADS = null;
  function adsTabs() {
    if (ADS) return ADS;
    const g = $('grpAds');
    if (!g) return [];
    // …and the pages of another menu that its heading names (data-ads, data-look): Inventory Guard and Inventory Age (2 Jan 2027)
    ADS = [g.dataset.tabs].concat(qa('.navgrp[data-ads], .navgrp[data-look]').flatMap(h => [h.dataset.ads || '', h.dataset.look || ''])).join(',').split(',').map(s => s.trim()).filter(t => t && t !== 'weekly');
    return ADS;
  }
  const paneOf = t => (t ? $('pane' + cap(t)) : null);
  const curTab = () => adsTabs().find(x => { const p = paneOf(x); return p && !p.classList.contains('hide'); }) || '';

  /* ---------------------------------------------------------------- 18. the menu's groups as drop-downs, in every module (the new look, 23 Dec 2026)
   * On every page of Sellora, not only Advertising: a module's groups open one at a time. A module opens on the group of the page on view,
   * else on its first group with a page this account may open. A shut group wears the count of its pages (Today's, on Results; Sales Alerts'
   * and Action Tracker's, on Check & alerts). What an account may open stays core/access.js's: a group with no page to open does not show.
   * WHICH PAGE IS IN WHICH GROUP: Sales, Listing and Advertising have theirs in src/index.html; those of the other modules, and Analytics'
   * place in Sales, are the list below, the one place to change a name. A page added to a module and to no group joins its last one. */
  const MENU = {
    secResearch: [['Products', ['link', 'new', 'pr']], ['Keywords', ['kw']]],
    secSales: [['Analyse', ['ba']]],
    secInv: [['Stock', ['age', 'invguard']]],
    secReimb: [['Results', ['reimb']], ['Claims', ['rbclaim', 'reimbShip']]],
    secSocial: [['TikTok', ['tiktok']], ['Posts', ['carousel']]],
  };
  const GRP = {};                           // 'secSales' → { open: the group open (-2: all shut by hand), on: the page on view in it }
  const grpName = h => words(h).replace(/^\d+\s*·\s*/, '');
  const grpHas = c => !!(c && q('.nav:not(.hide)', c));
  // The page's own links are moved (id, address, right and click stay with them), so nothing in core/ knows of it.
  function groupsBuild() {
    Object.keys(MENU).forEach(id => {
      const sec = $(id);
      if (!sec) return;
      MENU[id].forEach(([name, tabs]) => {
        const links = tabs.map(t => $('tab' + cap(t))).filter(a => a && sec.contains(a));
        let col = qa('.navcol', sec).find(c => grpName(q('.navcol-h', c)) === name);
        if (!col && links.length) col = sec.appendChild(mk('div', 'navcol', `<div class="navcol-h" data-sx>${esc(name)}</div>`));
        links.forEach(a => col.appendChild(a));
      });
      const cols = qa('.navcol', sec);
      if (cols.length) qa(':scope > .nav', sec).forEach(a => cols[cols.length - 1].appendChild(a));
    });
    // Listing's labels hold their number ("1 · Fix & improve"): out of sight, as the others' (the trail over the title takes it off itself)
    qa('#sideNav .navcol-h').forEach(h => {
      const m = /^(\s*\d+\s*·\s*)(.+)$/.exec(h.textContent);
      if (m) h.innerHTML = `<span class="sx-gnum" data-sx>${esc(m[1])}</span>${esc(m[2])}`;
    });
  }
  function groupsMark() {
    qa('#sideNav .navsec').forEach(sec => {
      const G = qa('.navcol', sec), S = GRP[sec.id] || (GRP[sec.id] = { open: -1, on: '' }), was = S.open;
      const on = q('.nav.on', sec), id = on ? on.id : '';
      const shut = !sec.classList.contains('open') && !sec.classList.contains('is-closing');
      if (shut || (id && id !== S.on)) S.open = on ? G.indexOf(on.closest('.navcol')) : -1;
      S.on = id;
      if (S.open !== -2 && !grpHas(G[S.open])) S.open = G.findIndex(grpHas);
      G.forEach((c, i) => {
        const h = q('.navcol-h', c), open = i === S.open, name = grpName(h);
        toggle(c, 'sx-shut', !open);
        setAttr(h, 'role', 'button');
        setAttr(h, 'tabindex', '0');
        setAttr(h, 'aria-expanded', String(open));
        const wait = open ? [] : qa('.nav[data-n]:not(.hide)', c), n = wait.reduce((t, x) => t + (numIn(x.dataset.n) || 0), 0);
        setAttr(h, 'data-n', n ? (n > 99 ? '99+' : n) : null);
        setAttr(h, 'aria-label', n ? `${name}, ${n} waiting` : null);
      });
      // a page opened by a link, in another group than the one its module opens on: the module is sliding open to the height it had measured
      if (was !== S.open && sec.classList.contains('open') && sec.classList.contains('is-sliding')) {
        try {
          const move = sec.getAnimations()[0].effect, k = move.getKeyframes();
          k[k.length - 1].height = sec.scrollHeight + 'px';
          move.setKeyframes(k);
        } catch { /* it takes its own height when the slide ends */ }
      }
    });
  }
  function groupPress(h) {
    const sec = h.closest('.navsec'), S = GRP[sec.id], i = qa('.navcol', sec).indexOf(h.parentElement);
    S.open = S.open === i ? -2 : i;
    groupsMark();
    // the menu folded to icons: its floating panel grew, so it moves up until all of it is in the window
    const r = sec.getBoundingClientRect(), over = r.bottom - (window.innerHeight - 8);
    if (getComputedStyle(sec).position === 'fixed' && over > 0) sec.style.setProperty('--fly-top', Math.max(8, Math.round(r.top - over)) + 'px');
  }
  const groupHead = e => (e.target.closest ? e.target.closest('.navcol-h[role="button"]') : null);
  function groupsWire() {
    const side = $('sideNav');
    if (!side) return;
    groupsBuild();
    qa('.navsec', side).forEach(sec => {
      sec.addEventListener('click', e => { const h = groupHead(e); if (h) { e.stopPropagation(); groupPress(h); } });
      sec.addEventListener('keydown', e => { const h = e.key === 'Enter' || e.key === ' ' ? groupHead(e) : null; if (h) { e.preventDefault(); groupPress(h); } });
    });
    groupsMark();
    // another page, a module opened or shut, the rights, a count: marked at once, before anything is drawn
    new MutationObserver(() => { try { groupsMark(); } catch { /* the menu stays as it was */ } }).observe(side, { subtree: true, attributes: true, attributeFilter: ['class', 'data-n'] });
  }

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
    c.classList.remove('hide', 'sx-tohelp', 'sx-brief', 'sx-whole', 'sx-stay', 'sx-onlyact');
    c.removeAttribute('data-sx-brief');
    c.__sxFrom = el;
    c.__sxSel = sel || '';
    c.__sxI = i || 0;
    return c;
  }
  // Where an element sits inside another (the place of each step among its brothers), and the element at such a place.
  function pathOf(el, root) { const p = []; for (let n = el; n && n !== root; n = n.parentElement) p.unshift([...n.parentElement.children].indexOf(n)); return p; }
  function nodeAt(root, path) { let n = root; for (const i of path) n = n && n.children[i]; return n || null; }
  function relay(e) {
    const hit = e.target.closest && e.target.closest('button, a[href], [role="button"], [data-adsfig]');
    if (!hit || !hit.closest('.sx-copy')) return;
    const root = hit.closest('.sx-copy > *');
    if (!root || !root.__sxFrom) return;
    const path = pathOf(hit, root);
    let orig = root.__sxFrom;
    if (!orig.isConnected && root.__sxSel) orig = qa(root.__sxSel).filter(x => !x.closest('.sx-drawer, .sx-pop'))[root.__sxI] || null;
    orig = orig && nodeAt(orig, path);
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
    const sep = sepLine();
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
    const dot = btn('sx-dot-btn hide', '<i class="sx-dot" data-sx></i><span class="sx-dot-txt" data-sx></span><span class="sx-dot-days" data-sx></span>', 'Data freshness');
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
    help.addEventListener('click', () => helpOpen(help));
    // Amazon's clock (10.)
    const clk = btn('sx-clk hide', '<svg viewBox="0 0 24 24" aria-hidden="true" data-sx><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg><span class="sx-clk-l" data-sx>Amazon time</span><b class="sx-clk-d" data-sx></b><b class="sx-clk-t" data-sx></b>', 'Amazon time');
    clk.setAttribute('aria-haspopup', 'dialog');
    clk.setAttribute('aria-expanded', 'false');
    const cp = mk('div', 'sx-pop sx-clk-pop');
    cp.setAttribute('role', 'dialog');
    cp.setAttribute('aria-label', 'Amazon time');
    cp.hidden = true;
    clk.addEventListener('click', e => { e.stopPropagation(); popOpen(cp, clk); clockFill(); });
    h.append(dot, pop, help, clk, cp);
    title.after(h);
  }
  // Which day is "yesterday"? Amazon's day follows US Pacific time: said on the two pages that open on it (ads/cards-calc.js crdClock).
  const CLOCK_ON = ['trends', 'today'];
  let clockTick = 0;
  function clockFill() {
    const b = q('.sx-clk'), pop = q('.sx-clk-pop');
    if (!b || !pop) return;
    const C = CLOCK_ON.includes(curTab()) ? app('clock') : null;
    toggle(b, 'hide', !C);
    if (!C) return;
    if (!clockTick) clockTick = setInterval(() => { if (!document.hidden) clockFill(); }, 10000);
    setText(q('.sx-clk-d', b), C.day + ',');
    setText(q('.sx-clk-t', b), C.time);
    setAttr(b, 'aria-label', `Amazon time: ${C.day}, ${C.time}`);
    setAttr(b, 'title', `Amazon's day follows US Pacific time. "Yesterday" on these pages is ${C.yday}.`);
    if (pop.hidden) return;
    const row = (k, v) => `<div data-sx><dt data-sx>${k}</dt><dd data-sx>${esc(v)}</dd></div>`;
    setHtml(pop, '<b data-sx>Amazon\'s day follows US Pacific time</b><dl data-sx>' + row('Amazon now', `${C.day}, ${C.time}`) + row('India now', `${C.inDay}, ${C.inTime}`)
      + row('"Yesterday" on these pages', C.yday) + row('Amazon\'s next day starts, in India', `${C.nextDay}, ${C.next}`) + '</dl>');
  }

  // The page's freshness pieces, read where the page draws them (hidden on screen: the dot says them).
  const FRESH_SEL = '.ads-asofs, .pk-dline, .adt-asof, .dp-dataline, .px-fresh.px-stale';
  // The level of what the page reads BESIDES the sales and ad figures every page shares (those: ads/ads-dates.js adsFresh).
  function ownState(t, pane, F) {
    const lv = [], A = app('asof'), bars = (F && A && A.bars) || {};
    qa('.ads-asofs', pane).forEach(strip => {
      if (!strip.innerHTML.trim() || (strip.id && bars[strip.id])) return;   // the shared "Data as of" bar: adsFresh's
      if (/reading last night/.test(words(strip))) lv.push('wait');
      else lv.push(q('.is-late, .is-old, .adt-late, .sta-bad', strip) ? 'red' : 'green');
    });
    qa('.pk-dline', pane).forEach(d => lv.push(d.classList.contains('has-old') || q('.pk-dsrc.is-old', d) ? 'red' : q('.pk-dsrc:not(.is-none)', d) ? 'green' : 'none'));
    qa('.adt-asof', pane).forEach(d => lv.push(q('.adt-late', d) ? 'red' : 'green'));
    qa('.dp-dataline', pane).forEach(d => { if (d.innerHTML.trim()) lv.push(q('.is-late, .is-old', d) ? 'red' : 'green'); });
    if (q('.px-fresh.px-stale', pane)) lv.push('amber');
    const m = t === 'trends' ? $('tMsg') : null;
    if (m && isNightlyMsg(m.textContent)) lv.push(/may be stuck/.test(m.textContent) ? 'red' : 'green');
    return worst(lv);
  }
  // 8. never "old" while the page is still loading, and never green over an old copy: grey until both are over (dotState).
  function freshState(t, pane) {
    if ((PAGES[t] || {}).stock) return stockState(app('stock', t), pageBusy(t, pane));
    const F = app('fresh', t), own = ownState(t, pane, F);
    const w = (PAGES[t] || {}).old || (t === 'ppcn' ? 'Sessions are behind' : t === 'trends' ? 'The nightly run may be stuck' : 'Part of the data is old');
    return dotState(F, own, w, pageBusy(t, pane));
  }
  let freshSoon = 0;
  function freshFill(force) {
    const D = q('.sx-fresh-pop'), dot = q('.sx-dot-btn');
    const t = curTab(), pane = paneOf(t);
    if (!D || !dot || !pane) return;
    const { level, words: say, days } = freshState(t, pane);
    // an answer with nothing new changes nothing on the page, so nothing would wake this up again: looked at each second meanwhile
    if (level === 'wait' && !freshSoon) freshSoon = setTimeout(() => { freshSoon = 0; freshFill(false); }, 1000);
    toggle(dot, 'hide', level === 'none');
    ['green', 'wait', 'amber', 'red'].forEach(l => toggle(dot, 'is-' + l, level === l));
    const all1 = say + (days ? ': ' + days : '');
    setAttr(dot, 'aria-label', all1 + ': details');
    setAttr(dot, 'title', level === 'wait' ? 'Checking for newer figures: the ones on screen may be from an earlier visit' : all1);
    setText(q('.sx-dot-txt', dot), say);
    setText(q('.sx-dot-days', dot), days);
    if (D.hidden && !force) return;
    // the details: the page's own lines, as it last drew them (test-site notes only with the developer setting)
    const all = qa(FRESH_SEL, pane).filter(el => !el.closest('.sx-drawer, .sx-pop')), parts = all.filter(el => el.innerHTML.trim());
    const m = t === 'trends' ? $('tMsg') : null;
    const sig = level + say + days + '|' + parts.map(p => p.innerHTML).join('|') + '|' + (m ? m.textContent : '') + '|' + devOn();
    if (!force && D.__sxSig === sig) return;
    D.__sxSig = sig;
    D.innerHTML = '';
    D.appendChild(mk('div', 'sx-fresh-h', `<i class="sx-dot is-${level}" data-sx></i><b data-sx>${esc(say)}</b><span data-sx>${esc(days)}</span>`));
    const box = mk('div', 'sx-copy');
    parts.forEach(p => box.appendChild(copyOf(p, '#' + pane.id + ' :is(' + FRESH_SEL + ')', all.indexOf(p))));
    if (m && isNightlyMsg(m.textContent)) box.appendChild(mk('p', 'sx-fresh-msg', esc(m.textContent)));
    if (!devOn()) [...box.querySelectorAll('*')].filter(x => !x.children.length && /test site/i.test(x.textContent)).forEach(x => x.remove());
    const S = (PAGES[t] || {}).stock ? app('stock', t) || [] : null;
    if (S) S.forEach(x => box.appendChild(mk('p', 'sx-fresh-msg', `<b data-sx>${esc(x.name)}</b>: ${x.at ? 'Amazon\'s report of ' + esc(x.at) : x.lost ? 'the last report could not be read' : 'no report yet'}${x.old ? ', over a week old' : ''}`)));
    if (!box.childNodes.length) box.appendChild(mk('p', 'sx-fresh-msg', 'This page names no data dates.'));
    D.appendChild(box);
    D.appendChild(mk('p', 'sx-fresh-key', S ? 'Green: every stock report is at most 7 days old. Orange: one is older, or missing. Red: one could not be read. Grey: they are being read.' : 'Green: sales reach yesterday, ads are at most 2 days old. Orange: sales are one day late, or newer figures are in but not shown yet. Red: over 2 days old, or missing. Grey: newer figures are on their way.'));
  }

  /* ---------------------------------------------------------------- 6 + 11a. the help drawer: every note of the page */
  const pageOwn = el => !el.closest('.sx-drawer, .sx-pop, .sx-alarm');
  const mine = (s, pane) => qa(s).filter(el => pane.contains(el) && pageOwn(el));
  // Behind the ⓘ now: marked by toHelp on the page, and not empty or hidden by the page itself.
  const told = el => el.classList.contains('sx-tohelp') && !el.classList.contains('hide') && !el.hidden && !!words(el);
  // The name of the card a note belongs to: its heading, without the small things beside it (dates, counts, ⓘ).
  function noteTitle(el) {
    const box = el.closest('.sta-box, .adh-f');
    if (el.closest('.sta-bline')) return 'Branded and non-branded';
    const HEADS = 'h3, .ui-card-title, .adh-tt > b, .sta-thead .tt > b, .sd-h2', prev = el.previousElementSibling, card = el.closest('.card, .sd-panel, .yoy-sec');
    const h = box ? q('.adx-l > span:last-child, .adh-ft > b', box)
      : prev && prev.matches(HEADS) ? prev
        : q(':scope > b, :scope > .yoy-sec-tag', el.parentElement) || (el.parentElement.matches('h3, h4') ? el.parentElement : null) || (card && card !== el ? q(HEADS, card) : null);
    if (!h || el.contains(h)) return '';
    const c = h.cloneNode(true);
    c.querySelectorAll('small, button, .plx-win, .rb-count, .pk-scope, .pk-why, .adx-i').forEach(x => x.remove());
    return words(c);
  }
  // Copies of some notes, each under its card's name; the same note on both brands' cards shows once.
  function noteCopies(sels, pane, now) {
    const groups = new Map(), seen = new Set();
    (sels || []).forEach(s => mine(s, pane).forEach((el, i) => {
      if (!told(el)) return;
      const t = noteTitle(el), key = t + '|' + words(el);
      if (seen.has(key)) return;
      seen.add(key);
      const c = copyOf(el, s, i);
      // a warning inside a message line is told first, on its own: not a second time here
      if (now) now.forEach(n => { if (!el.matches(n)) qa(n, el).forEach(x => { const y = nodeAt(c, pathOf(x, el)); if (y) y.style.display = 'none'; }); });
      // a status line that opens a panel (staStatus): its words, and the whole panel under them
      const st = q('button.sta-stat', c);
      if (st) { st.replaceWith(mk('p', 'sx-note-sum', q('.sta-stat-t', st).innerHTML)); qa('.sta-stat-p', c).forEach(x => x.classList.remove('hide')); }
      if (!groups.has(t)) groups.set(t, []);
      groups.get(t).push(c);
    }));
    const out = [];
    groups.forEach((list, t) => {
      const g = mk('div', 'sx-note-g', t ? `<b class="sx-note-t" data-sx>${esc(t)}</b>` : '');
      const box = mk('div', 'sx-copy');
      list.forEach(c => box.appendChild(c));
      g.appendChild(box);
      out.push(g);
    });
    return out;
  }
  function helpOpen(opener) {
    const t = curTab(), id = t + ':help';
    if (!t) return;
    if (drOpen === id) { drawerClose(); return; }
    const D = drawerFor(t, 'help', 'Help');
    if (!D.__sxRelay) { D.__sxRelay = true; D.body.addEventListener('click', relay, true); }
    helpFill(t, D);
    drawerOpen(id, opener);
  }
  function helpFill(t, D) {
    const pane = paneOf(t), C = PAGES[t] || {}, P = app('page', t) || C.help || {};
    setText(D.title, words($('pageTitle')) || P.t || 'Help');
    setText(D.sub, P.q || words(q('.pk-q', pane)) || '');
    const B = D.body;
    B.innerHTML = '';
    const sec = (h, cls) => { const s = mk('section', 'sx-help-sec' + (cls ? ' ' + cls : '')); s.appendChild(mk('h4', '', esc(h))); B.appendChild(s); return s; };
    // first what changes how the figures read right now (sales still coming in, figures missing from last night's run)
    const now = noteCopies(nowSels(t), pane);
    if (now.length) { const s = sec('Good to know now', 'sx-help-now'); now.forEach(g => s.appendChild(g)); }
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
    // the report notes, each under its card's name, and the colour legends, as the page last drew them
    const notes = noteCopies([...(C.msgs || []), ...(C.notes || []), ...(C.brief || []).map(selOf)], pane, nowSels(t));
    if (notes.length) { const s = sec('About this report'); notes.forEach(g => s.appendChild(g)); }
    // 11c. why the page's "Apply to Amazon" buttons are locked, what they wait for, and what to use until they open
    const wait = lockedApply(t, pane);
    if (wait) {
      const s = sec('Changes at Amazon');
      s.appendChild(mk('p', '', wait.length === 1 && wait[0] === 'your Apply right'
        ? 'The "Apply to Amazon" buttons are locked for your account. An admin can allow it on the Access page.'
        : 'Sellora cannot change ads at Amazon by itself yet, so the "Apply to Amazon" buttons are locked.'
          + (wait.length ? ' They wait for: ' + esc(wait.join(', ')) + '.' : '')));
      s.appendChild(mk('p', '', 'Until then: send a change to the review list, approve it there, and upload the bulk file in the Amazon Ads console.'));
    }
    const legends = mk('div', 'sx-copy');
    (C.legends || []).forEach(s => mine(s, pane).forEach((el, i) => { if (el.innerHTML.trim()) legends.appendChild(copyOf(el, s, i)); }));
    if (legends.childNodes.length) sec('Colour legends').appendChild(legends);
    // "Coming": what is on the way for the page (page-kit.js) — a test leftover, with the developer setting only
    if (devOn() && Array.isArray(P.soon)) {
      sec('Coming (developer setting)').appendChild(mk('ul', '', P.soon.length ? P.soon.map(x => `<li data-sx>${esc(x)}</li>`).join('') : '<li data-sx>Nothing on the way for this page.</li>'));
    }
    D.__sxTold = helpTold(t, pane);
  }
  // The drawer is open and the page draws its notes anew (its read just came in, another brand): filled again, at the same place.
  const helpTold = (t, pane) => { const C = PAGES[t] || {}; return [...(C.now || []), ...(C.msgs || []), ...(C.notes || []), ...(C.brief || []).map(selOf), ...(C.legends || [])]
    .flatMap(s => mine(s, pane).filter(told).map(words)).join('|'); };
  function helpAgain(t, pane) {
    const D = drOpen === t + ':help' ? DR[drOpen] : null;
    if (!D || helpTold(t, pane) === D.__sxTold) return;
    const y = D.body.scrollTop, had = D.body.contains(document.activeElement);
    helpFill(t, D);
    D.body.scrollTop = y;
    if (had) D.x.focus({ preventScroll: true });
  }
  /* The notes, messages and legends that live in the help drawer are hidden on the page (marked again after every redraw).
   * Three things never leave the page: an error, a message while the page loads, and a button inside a note (a card's "Plan a
   * deal →" stays where it was, without the sentence before it). */
  const BAD = '.sta-bad, .err';
  const SAID = /^No target ACoS[^.:]*: see the warning at the top\.$/;   // the target line under the bar says it (5.)
  const selOf = x => (Array.isArray(x) ? x[0] : x);
  const nowSels = t => (PAGES[t] || {}).now || [];
  const stays = el => el.matches('.err') || isBusyMsg(words(el)) || isBadMsg(words(el)) || !!q('.sta-stat.is-bad, [data-staretry]', el);
  /* The same, as a style sheet made from the lists above, so a note is off the page from its first drawing: the marks below come with
   * the next pass, up to a quarter of a second later while a page redraws a lot, and the table under a note would jump by its height
   * when it goes (a pinned column header, placed in between, then stood in the wrong place). */
  function noteStyles() {
    if ($('sxNotes')) return;
    const at = 'html.sx-on body.sx-ads ', own = ':not(.sx-drawer *):not(.sx-pop *)', rules = [];
    Object.values(PAGES).forEach(C => {
      [...(C.now || []), ...(C.notes || []), ...(C.legends || [])].forEach(s => rules.push(`${at}${s}:not(.sta-bad):not(.err):not(small:has(button, a[href]))${own}{display:none !important}`));
      (C.msgs || []).forEach(s => rules.push(`${at}${s}:not(.err):not(.sx-stay)${own}{display:none !important}`));
      // a line to be cut to a few words takes one line already
      (C.brief || []).map(selOf).forEach(s => rules.push(`${at}${s}:not(.sx-brief):not(.sx-whole)${own}{max-height:1.5em;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}`));
      // …but in a row of boxes as much room as the tallest line had before the page drew them again (toHelp keeps it), so the row does not jump
      if ((C.brief || []).some(x => / \.sta-q$/.test(selOf(x)))) rules.push(`${at}.sta-boxes .sta-q:not(.sx-brief):not(.sx-whole)${own}{min-height:var(--sx-q,0)}`);
    });
    const st = mk('style');
    st.id = 'sxNotes';
    st.textContent = rules.join('\n');
    document.head.appendChild(st);
  }
  function toHelp(t, pane) {
    const C = PAGES[t] || {};
    [...(C.now || []), ...(C.notes || []), ...(C.legends || [])].forEach(s => mine(s, pane).forEach(el => {
      const act = el.matches('small') && !!q('button, a[href]', el), twice = SAID.test(words(el));
      toggle(el, 'sx-off', twice);
      toggle(el, 'sx-tohelp', !twice && !el.matches(BAD));
      toggle(el, 'sx-onlyact', act);
    }));
    // a message line: hidden while all is well; what it could not read is said on the page, in its own words, one line each
    const alarms = [];
    (C.msgs || []).forEach(s => mine(s, pane).forEach(el => {
      const stay = stays(el);
      toggle(el, 'sx-tohelp', !stay);
      toggle(el, 'sx-stay', stay);
      if (!stay) qa(BAD, el).forEach(b => { if (words(b) && !b.closest('.sta-stat-p')) alarms.push(b.parentElement !== el && b.parentElement.matches('span') ? b.parentElement : b); });
    }));
    const under = (BUILT[t] || {}).under;
    if (under) {
      let box = q(':scope > .sx-alarm', under);
      if (!box && alarms.length) { box = mk('div', 'sx-alarm sx-copy'); box.setAttribute('role', 'status'); box.addEventListener('click', relay, true); under.appendChild(box); }
      if (box) {
        const sig = alarms.map(b => b.outerHTML).join('|');
        if (box.__sxSig !== sig) { box.__sxSig = sig; box.textContent = ''; alarms.forEach(b => box.appendChild(copyOf(b))); }
        alarms.forEach((b, i) => { box.children[i].__sxFrom = b; });   // the page may have drawn the same words anew
        toggle(box, 'hide', !alarms.length);
      }
    }
    // a long line under a figure: a few words of it (the CSS draws them), all of it in the drawer and in the box's tip
    (C.brief || []).forEach(x => mine(selOf(x), pane).forEach(el => {
      const full = words(el), cut = Array.isArray(x) ? firstParts(full, x[1]) : el.closest('.sta-more') ? (/^Showing /.test(full) ? firstParts(full, 1) : full)
        : el.closest('.sta-big') ? full.replace(/ \([^)]*\)$/, '') : shortLine(full), on = !!full && !q('button, a[href]', el) && !isBusyMsg(full) && !isBadMsg(full) && cut !== full.replace(/\.$/, '');
      toggle(el, 'sx-tohelp', on);
      toggle(el, 'sx-brief', on);
      toggle(el, 'sx-whole', !on);
      setAttr(el, 'data-sx-brief', on ? cut : null);
    }));
    qa('.sta-boxes', pane).filter(shown).forEach(b => { const h = Math.max(0, ...qa('.sta-q', b).map(x => x.getBoundingClientRect().height)); if (h) setVar(b, '--sx-q', h.toFixed(1) + 'px'); });
    // the "not connected yet" cards (Dayparting; Inventory Guard without stock) keep their name and their buttons; the rest is in
    // the drawer, one click away
    qa('.dp-empty > h3', pane).forEach(h => {
      if (!q(':scope > p.sx-tohelp', h.parentElement) || q(':scope > .sx-readmore', h.parentElement)) return;
      const b = btn('sx-readmore', 'Read more');
      b.addEventListener('click', () => helpOpen(q('.sx-help-btn')));
      const text = qa(':scope > :is(p, ol)', h.parentElement);
      text[text.length - 1].after(b);
    });
    // the window's note ("sales still coming in") as a chip under the bar, and the amber dot on the ⓘ: both open the drawer
    if (under) {
      const note = (C.now || []).map(s => q(s)).find(el => el && el.matches('.sta-winnote') && told(el));
      let chip = q(':scope > .sx-nowchip', under);
      if (!chip && note) {
        chip = btn('sx-nowchip', '<svg viewBox="0 0 24 24" aria-hidden="true" data-sx><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg><span data-sx></span>');
        chip.addEventListener('click', () => helpOpen(q('.sx-help-btn')));
        under.appendChild(chip);
      }
      if (chip) {
        toggle(chip, 'hide', !note);
        if (note) { setText(q('span', chip), winChip(words(q('b', note)))); setAttr(chip, 'title', words(q('div', note) || note)); }
      }
    }
    const news = (C.now || []).some(s => mine(s, pane).some(told)) || (C.msgs || []).some(s => mine(s, pane).some(el => told(el) && !!q('.sta-stat-p .sta-bad', el))), help = q('.sx-help-btn');
    toggle(help, 'has-news', news);
    setAttr(help, 'aria-label', news ? 'Help for this page: something to know now' : 'Help for this page');
  }

  /* ---------------------------------------------------------------- 11c. "Apply to Amazon", while it is locked
   * The page draws its Apply buttons disabled, with what they wait for, until every step of the lock is done (search-terms.js
   * staApplySteps). They show so, with their lock (the CSS only sets their look); here: is one locked, and what it waits for. */
  const LOCKED = '.is-locked';
  function lockedApply(t, pane) {
    if (!(PAGES[t] || {}).apply) return null;
    const steps = app('locked');
    if (Array.isArray(steps)) return steps.length ? steps : null;
    return q(LOCKED, pane) ? [] : null;
  }

  /* ---------------------------------------------------------------- 1. the slim bar, the ⋯ menu, the filters drawer */
  const BUILT = {};
  const sepLine = () => { const s = mk('div', 'sx-sep'); s.setAttribute('role', 'separator'); return s; };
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
      if (sel) {
        sel.classList.add('sx-brandsel');
        if (f !== sel) f.classList.add('sx-src');
        L.insertBefore(B.pill = pillMake(sel), f);
        return;
      }
      B.brandSel = brandProxy('', () => f);
      B.brandSrc = f;
      f.classList.add('sx-src');
      setAttr(f, 'aria-hidden', 'true');
      qa('button', f).forEach(b => setAttr(b, 'tabindex', '-1'));
      L.insertBefore(B.brandSel, f);
      L.insertBefore(B.pill = pillMake(B.brandSel), B.brandSel);
    });
    // the dates: the page's own buttons, in the bar's second row (10.)
    if (C.dates) {
      B.dates = dateRow();
      const when = (C.when && pick(C.when)) || mk('span');   // (before the row is filled: what is in it is off the page until the end)
      C.dates.forEach(s => {
        const el = pick(s);
        if (!el) return;
        if ((C.chips || []).includes(s)) {
          B.dates.appendChild(selChips(el));
          el.classList.add('sx-src');
          setAttr(el, 'aria-hidden', 'true');
          setAttr(el, 'tabindex', '-1');
        }
        moveTo(B.dates, el, card);
      });
      // More right after the page's first control, the days in words at the end of the row
      when.classList.add('sx-when');
      B.dates.insertBefore(moreMake(B.dates, C.span ? pick(C.span) : null), B.dates.children[2] || null);
      B.dates.appendChild(when);
    }
    (C.inline || []).forEach(s => { const f = moveTo(L, pick(s), card); if (f) f.classList.add('sx-inl'); });
    if (C.search) { const f = moveTo(L, pick(C.search), card); if (f) f.classList.add('sx-search'); }
    // the actions and the ⋯ menu: saved views and the review list first (11b.), then export, Excel, settings; an admin's Data
    // notes last (dataNotes). The ⋯ wears the number of changes waiting in the review list (barFill).
    const views = C.views && pick(C.views) ? fieldOf(pick(C.views), card) : null;
    (C.actions || []).forEach(s => { const f = moveTo(R, pick(s), card); if (f) f.classList.add('sx-act'); });
    if ((C.menu && C.menu.length) || C.review) {
      const wrap = mk('div', 'sx-more');
      const b = btn('sx-more-btn', '<span data-sx aria-hidden="true">⋯</span><b class="sx-n hide" data-sx></b>', 'More');
      b.setAttribute('aria-haspopup', 'menu');
      b.setAttribute('aria-expanded', 'false');
      const menu = mk('div', 'sx-pop sx-menu');
      menu.setAttribute('role', 'menu');
      menu.hidden = true;
      if (views) { views.classList.add('sx-views'); menu.appendChild(views); }
      [C.review, ...(C.menu || [])].forEach(s => {
        const el = s && pick(s);
        if (!el) return;
        if (el.matches('button')) el.setAttribute('role', 'menuitem'); else el.classList.add('sx-menuset');
        menu.appendChild(el);
        if (s === C.review) { B.review = el; if ((C.menu || []).length) menu.appendChild(sepLine()); }
      });
      b.addEventListener('click', e => { e.stopPropagation(); popOpen(menu, b); });
      menu.addEventListener('click', e => { if (e.target.closest('button')) setTimeout(popClose, 0); });
      menu.addEventListener('change', () => setTimeout(popClose, 0));   // a saved view picked
      wrap.append(b, menu);
      R.appendChild(wrap);
      B.more = b;
    }
    (C.hide || []).forEach(s => { const el = pick(s); if (el) { el.classList.add('sx-off'); const f = fieldOf(el, card); if (f !== el) f.classList.add('sx-off'); } });
    // the filters drawer: the listed filters, then anything else left in the card (only "under" stays out)
    const keep = new Set([...(C.under || []).map(s => pick(s))].filter(Boolean));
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
    bar.append(L, R);
    if (B.dates) { bar.classList.add('has-dates'); bar.appendChild(B.dates); }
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
  // The chip of the date window: the row of dates shows the one picked, so it counts as no filter (and alone, needs no row).
  const isWinChip = x => !!q('[data-fx="win"]', x);
  // How many filters are on: the page's own chips (each with its ✕), else its own count, else the drawer's fields that differ
  // from how the page first drew them.
  function filterCount(t) {
    const C = PAGES[t] || {}, D = DR[t + ':filters'];
    if (C.chips) { const c = q(C.chips); return c && !c.classList.contains('hide') ? qa('.sta-fchip', c).filter(x => !isWinChip(x)).length : 0; }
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
    if (B.dates) {
      qa('.sx-selchips', B.dates).forEach(selSync);
      dayWords(B.dates);
      moreFill(B.dates);
      whenFill(B.dates);
      // no date control on view in this mode (Deal Calendar's Events and HDA): no row either
      const any = C.dates.some(s => { const el = pick(s); return !!el && !selHidden(el); });
      toggle(B.dates, 'hide', !any);
      toggle(B.bar, 'has-dates', any);
    }
    if (B.brandSel) {
      brandSync(B.brandSel, B.brandSrc);
      // the page hides its own row (Live vs Last Year's By product): the drop-down goes with it
      toggle(B.brandSel, 'hide', B.brandSrc.hidden || B.brandSrc.classList.contains('hide') || getComputedStyle(B.brandSrc).display === 'none');
    }
    if (B.pill) pillSync(B.pill);
    if (B.fbtn) {
      const live = drawerLive(DR[t + ':filters']);
      toggle(B.fbtn, 'hide', !live);
      if (!live && drOpen === t + ':filters') drawerClose(true);
      const n = live ? filterCount(t) : 0, nb = B.fbtn.querySelector('.sx-n');
      setText(nb, n ? String(n) : '');
      toggle(nb, 'hide', !n);
      setAttr(B.fbtn, 'aria-label', n ? `Filters, ${n} on` : 'Filters');
    }
    if (C.chips && typeof C.chips === 'string') { const c = q(C.chips), all = qa('.sta-fchip', c); toggle(c, 'sx-winonly', all.length > 0 && all.every(isWinChip)); }
    if (B.more) {
      const n = B.review ? numIn(words(B.review)) : 0, nb = q('.sx-n', B.more);
      setText(nb, n ? String(n) : '');
      toggle(nb, 'hide', !n);
      setAttr(B.more, 'aria-label', 'More: ' + (C.views ? 'saved views, ' : '') + (B.review ? `review list${n ? ` (${n} waiting)` : ''}, ` : '') + 'export, Excel, settings');
    }
    // 18. a second row only where the page has a search, filters or a switch of its own in the bar
    toggle(B.bar, 'has-two', [...B.bar.firstChild.children].some(x => !x.matches('.sx-bpill, .sx-brand, .sx-src, .sx-brandsel, .hide') && !x.hidden && getComputedStyle(x).display !== 'none'));
    if (B.under) toggle(B.under, 'is-empty', ![...B.under.children].some(x => holds(x) && !x.classList.contains('sx-tohelp') && !x.classList.contains('sx-winonly')));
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
      tb.insertBefore(pillMake(bs, 'sx-pxpill'), bs);
    }
    brandSync(bs, pxBrandSrc(pane));
    const pill = q('.sx-pxpill', tb);
    pillSync(pill);
    if (pxBrandFocus) { pxBrandFocus = false; const b = q('button.on', pill); if (b) b.focus({ preventScroll: true }); }
    // 10. the dates in the bar's second row, as on every page: the page's own date buttons and their "Custom" pop-up (it draws
    // them over its table, on every click; moved here after each drawing, their handlers listen on the whole page). The dates in
    // words ("1 to 21 Dec compared with 1 to 21 Nov") head the six boxes right under the bar, and stand again under the table: the bar
    // stays slim.
    // "Columns by date" keeps its column set-up over the table: that is what the table shows, not one range for the page.
    const bar = q('.px-toolbar', pane), hb = q('.px-tcard > .px-hbar', pane), chips = hb && q('.px-dchips', hb);
    let row = q('.sx-dates', bar);
    if (chips && !row) {
      row = dateRow();
      row.append(chips, moreMake(row, null), ...qa('.px-dpop', hb));
      bar.classList.add('has-dates');   // its two rows (ppc-layout.css); the page draws a new bar each time, so it never stays behind
      bar.appendChild(row);
    }
    if (row) moreFill(row);
    if (!q('.sx-px', tb)) {
      const tools = mk('span', 'sx-px');
      const f = btn('sx-fbtn sx-pxf', '<svg viewBox="0 0 24 24" aria-hidden="true" data-sx><path d="M3 5h18M6 12h12M10 19h4"/></svg><span data-sx>Filters</span><b class="sx-n hide" data-sx></b>', 'Filters: how the table is shown, one parent, quick filters');
      f.addEventListener('click', e => {
        e.stopPropagation();
        popClose();
        pane.classList.toggle('sx-pxf-open');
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
    // 11b. one row: how the table is shown (Range report / Columns by date) and the one parent picked move into the Filters
    // pop-up, over the quick filters, after every drawing (their handlers listen on the whole page)
    const row2 = q('.px-toolbar > .px-row2', pane), par = q('#pxPar', pane);
    if (row2 && !q('.sx-pxset', row2)) {
      const set = mk('div', 'sx-pxset');
      [['Show as', q(':scope > .px-view', tb)], ['Parent', par && par.parentElement === tb ? par : null]].forEach(([name, el]) => {
        if (!el) return;
        const f = mk('div', 'sx-pxfld', `<span data-sx>${name}</span>`);
        f.appendChild(el);
        set.appendChild(f);
      });
      row2.insertBefore(set, row2.firstChild);
    }
    const f = q('.sx-pxf', tb);
    const n = qa('[data-pxchip][aria-pressed="true"]:not([data-pxchip="all"]), [data-pxset][aria-pressed="true"]:not([data-pxset="main"])', pane).length;   // (the filters and columns the page opens on count as none)
    const nb = f.querySelector('.sx-n');
    const on = n + (par && par.selectedIndex > 0 ? 1 : 0);   // the one parent picked counts too
    setText(nb, on ? String(on) : '');
    toggle(nb, 'hide', !on);
    setAttr(f, 'aria-expanded', pane.classList.contains('sx-pxf-open') ? 'true' : 'false');
    // one row while it fits; when even the shrunk row does not fit it wraps, as on a narrow window (UI 6, 18 Dec 2026: beside
    // the sidebar the page column is narrower than the window, and a row past it scrolled the whole page sideways). Written
    // only when it changes; the width it needed is kept, so it goes back to one row once there is room for it.
    if (tb.classList.contains('sx-pxwrap') && tb.clientWidth >= (tb.sxNeed || 0)) tb.classList.remove('sx-pxwrap');
    if (!tb.classList.contains('sx-pxwrap') && tb.scrollWidth > tb.clientWidth + 1) { tb.sxNeed = tb.scrollWidth; tb.classList.add('sx-pxwrap'); }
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

  /* ---------------------------------------------------------------- 18. the Overview's Potential Budget Recovery on one line
   * The reasons stand in the order of their money (ads/ads-health.js); as many as fit show, the button after them says how many more. */
  function stakeFit() {
    const el = $('tStake'), b = q('.adt-sk-more', el);
    if (!b || !shown(el)) return;
    const all = qa('.adt-sk-cl > .adt-sk-chip', el), top = all.length ? all[0].offsetTop : 0;
    const out = el.classList.contains('is-open') ? 0 : all.filter(c => c.offsetTop > top + 4).length;
    setText(b, out ? `+${out} more` : '');
    toggle(b, 'is-none', !out);
  }

  // 18b. a phone: the page's own small tables as cards, each figure under its column's name (the CSS lays them out)
  const CARDS = '#campsTable, #budTable, #plcTable, #plcWorst';
  function phoneCards(pane) {
    const on = phone();
    qa(CARDS, pane).forEach(t => {
      toggle(t, 'sx-cards', on);
      if (!on || !t.tHead) return;
      const names = qa('thead tr:last-child > th', t).map(h => words(h).replace(/\s*[▲▼↑↓]\s*/g, ' ').replace(/ good: .*$/, '').trim());
      qa('tbody > tr, tfoot > tr', t).forEach(r => { if (toggle(r, 'sx-one', r.cells.length === 1), r.cells.length === names.length) [...r.cells].forEach((c, i) => { if (i && !c.dataset.l) c.dataset.l = names[i]; }); });
    });
  }

  /* ---------------------------------------------------------------- 7. test leftovers */
  const soonMarks = root => qa('.pk-roff, .segbtn[disabled]', root).forEach(b => {
    const sm = words(q('small', b));
    toggle(b, 'sx-soon', b.classList.contains('pk-roff') ? !/no figures yet|from tomorrow/i.test(sm) : /^coming soon$/i.test(sm));
  });
  function devMarks(pane) {
    // the ERP data preview's TEST LINK pill: on the page itself, or in the top bar's slot (UI 6, core/sidebar.js moves it there)
    const envSlot = $('envSlot');
    [...document.body.children, ...(envSlot ? envSlot.children : [])].forEach(el => {
      if (el.tagName === 'DIV' && !el.hasAttribute('data-sx') && /^TEST LINK · /.test(el.textContent || '')) toggle(el, 'sx-devonly', true);
    });
    // the greyed date chips that cannot be used: the page kit's ranges that are not on this page (pk-roff: their days, "not
    // on this page" or "coming soon") and a page's own chips greyed as "coming soon" (Search Terms' 14 and 60 days). A chip
    // greyed only until figures come in ("no figures yet", the Overview; This month on the 1st) is not a leftover: it stays.
    if (!pane) return;
    soonMarks(pane);
    // the test site's own notes (Inventory Guard's "This is the test site (no backend calls): …" on a copy run locally)
    qa('small:not(tbody small)', pane).forEach(s => toggle(s, 'sx-devonly', /\btest site\b/i.test(s.textContent)));
    dataNotes(curTab(), pane);
  }

  /* ---------------------------------------------------------------- 7b. Data notes: for an admin only (UI review, 21 Dec 2026)
   * The notes meant for whoever runs Sellora (Campaigns' "Portfolios are not read yet (the backend's adPortfolios)" and "from
   * a side run", Search Term Analysis's small-terms paragraph) are hidden on the page for everyone (ppc-layout.css), and so is
   * the Demo data button in the bar (while it is off). An admin gets one "Data notes" item in the ⋯ menu: its pop-up shows
   * copies of those notes and of the page's Demo data button (a click on the copy is passed to the page's own button). Admin is
   * ME.admin, asked through window.__sxAdmin (ads/ads-numbers.js; ME lives in the app's module) on every pass, so an admin
   * who signs in after the page has drawn still gets the button. */
  const DEV_NOTES = '#campsMsg .camps-note, #campsMsg .sta-dash[title*="side run"], .sta-smallline';
  const DEMO_BTN = { daypart: '#dpDemoBtn', invguard: '#igDemoBtn' };
  const isAdmin = () => { try { return typeof window.__sxAdmin === 'function' && window.__sxAdmin() === true; } catch { return false; } };
  function dataNotes(t, pane) {
    const admin = isAdmin();
    toggle(ROOT, 'sx-admin', admin);
    const more = q('.sx-bar .sx-more', pane), menu = q('.sx-menu', more), open = q('.sx-more-btn', more);
    if (!more || !menu) return;
    let b = q('.sx-notes-btn', menu), pop = q('.sx-notes-pop', more);
    if (!b && !admin) return;
    if (!b) {
      b = btn('sx-notes sx-notes-btn', 'Data notes', 'Data notes: developer notes and demo data (admins only)');
      b.setAttribute('role', 'menuitem');
      pop = mk('div', 'sx-pop sx-notes sx-notes-pop');
      pop.setAttribute('role', 'dialog');
      pop.setAttribute('aria-label', 'Data notes');
      pop.hidden = true;
      pop.appendChild(mk('div', 'sx-copy'));
      pop.addEventListener('click', relay, true);
      // the menu closes and the notes open in its place (the click stays here: the menu's own would close them again)
      b.addEventListener('click', e => { e.stopPropagation(); popClose(); popOpen(pop, open); });
      menu.appendChild(b);
      more.appendChild(pop);
    }
    // last in the menu, whichever came first: the tables' "Rows" item (core/grid.js) joins it when a table is drawn, before this one or after it (26 Dec 2026)
    else if (menu.lastElementChild !== b && !b.contains(document.activeElement)) menu.appendChild(b);
    const box = q(':scope > .sx-copy', pop);
    const notes = admin ? qa(DEV_NOTES, pane).filter(el => !el.closest('.sx-copy, .sx-drawer') && words(el)) : [];
    const demo = admin && DEMO_BTN[t] ? q(DEMO_BTN[t], pane) : null;
    const sig = notes.map(words).join('|') + '|' + (demo ? words(demo) + demo.getAttribute('aria-pressed') : '');
    if (box && box.__sxSig !== sig) {
      box.__sxSig = sig;
      box.textContent = '';
      notes.forEach((el, i) => { const c = copyOf(el, DEV_NOTES, i); c.classList.add('sx-note'); box.appendChild(c); });
      if (demo) box.appendChild(copyOf(demo, DEMO_BTN[t], 0));
    }
    setAttr(b, 'hidden', notes.length || demo ? null : '');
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
  }
  /* The Tabulator tables (.pkg) pin their own header and totals, on a scroll and after a draw (core/grid.js pkGridPin). What stands
   * above a table can also change its height with neither: a message goes, a box gets a second line, the top bar gets compact. The
   * header then stood that much too high or too low until the next scroll. So: when a table stands elsewhere on the screen than the
   * last time, the grid is asked to place them again. */
  let gridsAt = '';
  function gridPins(pane) {
    const at = qa('.pkg', pane).filter(shown).map(g => Math.round(g.getBoundingClientRect().top)).join() + '|' + Math.round(pinLine(pane));
    if (at === gridsAt) return;
    gridsAt = at;
    app('pin');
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
      clockFill();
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
      if (t === 'trends') stakeFit();
      phoneCards(pane);
      toHelp(t, pane);
      helpAgain(t, pane);
      skeletons(t, pane);
      freshFill(false);
      pins();
      gridPins(pane);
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
    const pane = paneOf(curTab());
    if (pane) gridPins(pane);
    schedule();
  }
  /* The page drew itself anew: its lines that are cut or kept whole (toHelp) are marked at once, before anything is laid out, not with
   * the next pass. Until they are marked each takes one line, so the table under them went up a line and down again. The same for the
   * row of date buttons (datesNow). */
  function changed(list) {
    try { datesNow(list); } catch { /* the next pass does it */ }
    try {
      const t = curTab(), C = PAGES[t] || {}, pane = C.brief ? paneOf(t) : null;
      if (pane && q(C.brief.map(x => `${selOf(x)}:not(.sx-brief):not(.sx-whole):not(:is(.sx-drawer,.sx-pop,.sx-alarm) *)`).join(), pane)) { toHelp(t, pane); pins(); gridPins(pane); }
    } catch { /* the pass says it */ }
    schedule();
  }
  let pinPending = false;
  const pinSoon = () => { if (!pinPending) { pinPending = true; requestAnimationFrame(() => { pinPending = false; scrolledMark(); pins(); }); } };

  function start() {
    noteStyles();
    try { groupsWire(); } catch (e) { console.warn('Sellora layout, the menu:', e); }   // the page's own menu stays
    pass();
    new MutationObserver(changed).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'hidden', 'aria-pressed', 'disabled'] });
    window.addEventListener('scroll', pinSoon, { passive: true });
    window.addEventListener('resize', () => { if (openPop && openPop.pop.matches('.sx-dmore-pop')) popInside(openPop.pop); pinSoon(); schedule(); });
    window.addEventListener('hashchange', schedule);
    // pop-ups close on a click elsewhere or on Escape; Product Performance's quick filters too
    document.addEventListener('click', e => {
      if (openPop && !openPop.pop.contains(e.target) && !openPop.btn.contains(e.target)) popClose();
      const pp = $('panePpcn');
      if (pp && pp.classList.contains('sx-pxf-open') && !(e.target.closest && e.target.closest('.px-row2, .sx-pxf, .px-pop'))) {
        pp.classList.remove('sx-pxf-open');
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
      if (pp && pp.classList.contains('sx-pxf-open')) { pp.classList.remove('sx-pxf-open'); schedule(); }
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
