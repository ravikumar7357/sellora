/* ================= CORE · NAV: the tab list, the sidebar menu and switching screens =================
 * Screens: the sidebar (tab buttons in collapsible groups, the hamburger button, the guide button) and
 * the page title; every screen is opened through showTab.
 * Does: names every tab (TABS, TAB_TITLE, HIDDEN_TABS, TAB_INHERIT); reads the menu groups off the markup
 * (NAV_GROUPS) and opens and closes them; shows and hides the sidebar (setNavOpen); and switches screens
 * (showTab), which also calls each screen's ensure… loader so a screen loads when first opened.
 * THE SIDEBAR (UI 6, 17 Dec 2026): the menu is a column down the left again. A module's screens open UNDER it, one module
 * at a time, and the module of the screen on view opens by itself; folded to icons (html.sb-mini, core/sidebar.js) its
 * screens open in a floating panel beside it instead, which closes on a pick, a click elsewhere or Escape (navFly).
 * navTopH() is the height of the pinned top bar: every page's own sticky bar sits under it.
 * Main functions: capId, setGroupOpen, syncNavGroups, setNavOpen, navFly, navTopH, showTab. */

/* ---------- tabs ---------- */
// Every tab by key. Button id = 'tab' + capId(key), pane id = 'pane' + capId(key). The order matters only
// for which tab opens first: the first one the account is allowed.
// 'hov' (2 Jan 2027): Dashboard › Overview (sales/hov.js), every parent's month; with Live vs Last Year's rights (TAB_INHERIT).
// 'dash' (20 Nov 2026) is the Dashboard (core/dashboard.js): first, so it is the screen that opens after sign-in.
// 'reimb' (24 Nov 2026): Reimbursement › Overview (reimb/reimb-overview.js), its own menu group and its own right;
// 'rbclaim': Reimbursement › To Claim (reimb/reimb-claim.js), with the same right (TAB_INHERIT).
// 'reimbShip' (1 Dec 2026): Reimbursement › Shipments (reimb/reimb-ship.js), with the same right (TAB_INHERIT).
// 'camp' (17 Dec 2026): Advertising › Campaigns (ads/campaigns.js), read only, with Search Term Analysis's right (TAB_INHERIT).
// 'budgets' (23 Dec 2026): Advertising › Budgets (ads/budgets.js), with the same right (TAB_INHERIT).
const TABS = ['dash', 'hov', 'link', 'new', 'pr', 'sales', 'vins', 'yoy', 'profit', 'sa', 'plaudit', 'ncheck', 'salert', 'fcast', 'atrack', 'kw', 'ba', 'age', 'reimb', 'rbclaim', 'reimbShip', 'health',
  'lrules', 'audit', 'bsr', 'weekly', 'ppcn', 'trends', 'st', 'camp', 'ngram', 'plc', 'daypart', 'budgets', 'ppch', 'deals', 'invguard', 'tiktok', 'carousel', 'opt', 'img',
  'lerr', 'basket', 'lhist', 'fam', 'aplus', 'ipg', 'create'];
// 'health' → 'Health': a tab key as it appears inside element ids.
const capId = t => t[0].toUpperCase() + t.slice(1);
/* A screen whose address is not its tab key (23 Dec 2026): Parent Performance opens on #parents; its old address #plaudit (links,
 * bookmarks) still opens it. The key stays 'plaudit': the menu groups and people's saved rights use it. */
const TAB_ADDR = { plaudit: 'parents' };
const tabAddr = t => TAB_ADDR[t] || t;                                                            // 'plaudit' → 'parents'
const tabOfAddr = a => Object.keys(TAB_ADDR).find(t => TAB_ADDR[t] === a) || a;                   // 'parents' → 'plaudit'; anything else as it is
// The title shown at the top of the page for each tab.
const TAB_TITLE = { dash: 'Dashboard', hov: 'Overview', link: 'By Amazon Link', new: 'New Product', pr: 'Product Research', kw: 'Keywords', ba: 'Analytics',
  age: 'Inventory Age', reimb: 'Reimbursement · Overview', rbclaim: 'Reimbursement · To Claim', reimbShip: 'Reimbursement · Shipments', health: 'Listing Health', lrules: 'Listing Rules', audit: 'Listing Audit', bsr: 'BSR Audit',
  weekly: 'PPC & Organic (old view)', ppcn: 'Product Performance',
  trends: 'Overview', st: 'Search Term Analysis', camp: 'Campaigns', ngram: 'N-Gram Analysis', plc: 'Placement', daypart: 'Dayparting', budgets: 'Budgets', invguard: 'Inventory Guard', ppch: 'PPC History', deals: 'Deal Calendar', sales: 'Sales Dashboard', vins: 'Variation Insights', yoy: 'Live vs Last Year',
  profit: 'Profit & Margin', sa: 'Sales Analysis', plaudit: 'Parent Performance', ncheck: 'Numbers Check', salert: 'Sales Alerts', fcast: 'Forecast', atrack: 'Action Tracker',
  tiktok: 'TikTok Toolkit', carousel: 'Carousel Builder', opt: 'Listing Optimiser',
  img: 'Image Manager', lerr: 'Listing Errors', basket: 'Bought Together', lhist: 'Listing History',
  fam: 'Family & Category Check', aplus: 'A+ Content', ipg: 'IP & Trademark Guard', create: 'Create Listing' };

// Tabs hidden from the sidebar. Everything (panes, JS, backend) stays wired up — take a name out of
// this list and that tab is back, no other change needed.
/* 'weekly' (12 Nov): the old PPC & Organic screen is retired from the menu — Product Performance ('ppcn') replaces
 * it. Its KEY stays: it is the permission everybody holds (perms/{email}.tabs, the Firestore rules on the weekly
 * store, TAB_INHERIT below), and its code still runs so Product Performance's "Old view" link can open it during
 * the change-over. */
const HIDDEN_TABS = ['link', 'kw', 'ba', 'weekly'];
/* NO SHOPIFY (19 Dec 2026, Vansh — a deliberate change): we sell only on Amazon (Ridhi and CPC). Sellora's own Shopify Orders
 * and Adjustments tabs ('shop', 'adj': hidden since their code moved to the Replenishment app, 1 Oct 2026) are gone from TABS.
 * A person's record may still hold the two keys (the Replenishment app has its own Shopify Orders and Adjustments): the Access
 * form keeps them on saving (core/admin-access.js ACCESS_KEEP_TABS), so nobody loses a right in the other app. */
const RETIRED_TABS = ['shop', 'adj'];
HIDDEN_TABS.forEach(t => $('tab' + capId(t)).classList.add('hide'));

// Tabs nobody is granted on their own: they come with another tab. Product Performance reads exactly
// the documents PPC & Organic reads, and the Firestore rules gate those on `weekly` — so granting the
// new tab by itself would only ever open an empty screen. Kept out of the Access form for that reason.
const TAB_INHERIT = { ppcn: 'weekly', yoy: ['weekly', 'sales'], hov: ['weekly', 'sales'], lhist: 'health', fam: 'health', aplus: 'health', ipg: 'health', create: 'health', ppch: 'st', camp: 'st', ngram: 'st', daypart: 'st', budgets: 'st', invguard: 'st', vins: 'sales', ncheck: 'sales', salert: 'sales', fcast: 'sales', atrack: 'sales', rbclaim: 'reimb', reimbShip: 'reimb' };   // Listing History: with Listing Health (Image Manager, Listing Errors, Listing Rules: listing/listing-history.js); Family & Category Check: with Listing Health (listing/family-check.js); A+ Content: with Listing Health (listing/aplus-audit.js); PPC History, N-Gram Analysis and Campaigns: with Search Term Analysis (ads/ppc-history.js, ads/ngram.js, ads/campaigns.js); Numbers Check, Sales Alerts, Forecast and Action Tracker: with the Sales Dashboard (sales/sales-check.js, sales/sales-alerts.js, sales/forecast.js, sales/tasks.js); Reimbursement › To Claim and Shipments: with Reimbursement › Overview (reimb/reimb-claim.js, reimb/reimb-ship.js)

/* ---------- sidebar: collapsible groups + the 3-line menu button ---------- */
// Read straight off the markup, so adding a group is an HTML edit and nothing here changes.
// (That note is about NAV_GROUPS below.) The guide button opens the guide in a new tab, at the screen on view.
$('guideBtn').onclick = () => window.open('/guide/' + (TAB_NOW ? '#' + TAB_NOW : ''), '_blank');

// The menu groups: one entry per .navgrp heading button in the sidebar, with its section of tab buttons.
const NAV_GROUPS = [...document.querySelectorAll('.navgrp')].map(heading => ({
  key: heading.dataset.grp,                          // 'research', 'sales', 'listing', …
  head: heading,                                     // the heading button
  sec: $('sec' + capId(heading.dataset.grp)),        // the section under it, holding the tab buttons
  tabs: heading.dataset.tabs.split(',') }));         // the tab keys inside the group

// Open or close one menu group (the heading and its section together). core/sidebar.js slides it (navSlide) or, with the menu
// folded to icons, places it beside its button (navFlyPlace); both are only looks: the classes below are the state.
function setGroupOpen(g, open) {
  const was = g.sec.classList.contains('open');
  g.head.classList.toggle('open', open);
  g.head.setAttribute('aria-expanded', String(open));
  g.sec.classList.toggle('open', open);
  if (was !== !!open && typeof navSlide === 'function') navSlide(g, !!open);
}
// Empty on purpose: the open groups were once remembered across visits and are not any more. Nothing calls it.
function saveGroups() { /* a menu is not a shape to remember */ }
/* ONE MODULE OPEN AT A TIME (UI 6). Its screens open under it and stay open while you work (they hang over nothing); the
 * module of the screen on view opens by itself (showTab). Folded to icons, the screens are a floating panel over the page:
 * it closes as soon as something is picked, the page is clicked, or Escape is pressed. */
// Click a heading: open its group (closing the others), or close it when it was the open one.
NAV_GROUPS.forEach(g => g.head.onclick = e => {
  e.stopPropagation();
  const opening = !g.head.classList.contains('open');
  NAV_GROUPS.forEach(grp => setGroupOpen(grp, grp === g ? opening : false));
});
// The floating panel (folded menu only) closes on a click anywhere else on the page …
document.addEventListener('click', e => {
  if (!navFly() || e.target.closest('.navgrp') || e.target.closest('.navsec')) return;
  NAV_GROUPS.forEach(grp => setGroupOpen(grp, false));
});
// … and on the Escape key.
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && navFly()) NAV_GROUPS.forEach(grp => setGroupOpen(grp, false));
});
// Nothing open before the first screen is shown: showTab then opens the module of that screen.
NAV_GROUPS.forEach(g => setGroupOpen(g, false));

// Drop a heading and its section once nothing inside them can be reached. Called with no argument
// for the HIDDEN_TABS pass, and again from applyPerms once the account's tabs are known.
function syncNavGroups(allowed) {
  NAV_GROUPS.forEach(g => {
    const dead = !g.tabs.some(t => !HIDDEN_TABS.includes(t) && (!allowed || allowed(t)));
    g.head.classList.toggle('hide', dead);
    g.sec.classList.toggle('hide', dead);
  });
}
syncNavGroups(null);

// The hamburger slides the sidebar over the page on a narrow screen (on a wide one it is not shown: the sidebar is always
// there, and « / » folds it to icons — core/sidebar.js). navshut changes nothing on a wide screen (styles.css).
// Is this the narrow (phone) layout, where the sidebar slides over the page?
const NARROW = () => window.matchMedia('(max-width:860px)').matches;
// Show or hide the sidebar. On a wide screen the choice is remembered (localStorage navShut) unless remember is false.
function setNavOpen(open, remember) {
  $('appView').classList.toggle('navshut', !open);
  $('hambBtn').setAttribute('aria-expanded', String(open));
  if (remember !== false && !NARROW()) {
    try { localStorage.setItem('navShut', open ? '0' : '1'); } catch (e) {}
  }
}
// The hamburger toggles the sidebar; the close button and the scrim (the shade over the page on a phone) close it.
$('hambBtn').onclick = () => setNavOpen($('appView').classList.contains('navshut'));
$('navClose').onclick = () => setNavOpen(false);
$('navScrim').onclick = () => setNavOpen(false);
// On load: closed on a phone; on a wide screen, as it was left (open unless navShut was saved as '1').
(() => {
  let shut = null;
  try { shut = localStorage.getItem('navShut'); } catch (e) {}
  setNavOpen(NARROW() ? false : shut !== '1', false);
})();

/* ---------- switching screens ---------- */
const FIRST_TAB = TABS.find(t => !HIDDEN_TABS.includes(t)) || 'new';
showTab(FIRST_TAB);                       // open on the first tab that's actually visible

// Settings is a PANE of its own, not a card wedged above the content — so nothing ever shifts or
// overlaps when it opens.
/* var, not let: showTab runs while the page is still being set up, before a let would exist. */
var TAB_NOW = '';
/* THE ADDRESS KEEPS THE SCREEN (#img). 'off' until the account's tabs are known (core/access.js applyPerms), so the load-time showTab
 * above and the sign-in screen never overwrite a deep link; 'replace' while applyPerms opens the first screen; then 'push' — every
 * screen opened is one Back / Forward step. TAB_OK(t): may this account open t from the address (set by applyPerms). */
var TAB_HASH = 'off';
var TAB_OK = () => false;
// The screen is the part before "?": a page keeps its filters after it (#st?brand=SP&win=7 — page-kit's pkHashSet).
// A page may name its open section after a slash (#vins/colour, 25 Dec 2026: core/page-kit.js pkHashPart reads it): still that screen.
function navTabOfHash(h) {
  const t = tabOfAddr(h.split('/')[0]);
  return TABS.includes(t) ? t : tabOfAddr(h);
}
const tabFromHash = () => { try { return navTabOfHash(decodeURIComponent(String(location.hash || '').slice(1).split('?')[0])); } catch (e) { return ''; } };
// Back / Forward (or a typed #tab): open that screen when this account may see it.
window.addEventListener('hashchange', () => {
  const t = tabFromHash();
  if (TAB_HASH === 'push' && t !== TAB_NOW && TAB_OK(t)) showTab(t);
});
// Open one tab: mark its button, show its pane and hide every other pane and panel, set the page title,
// mark the menu group it sits in, and call its ensure… loader (each screen's own file) so it fills itself.
// The address points at a place inside the page (#someId that is not a screen, and is on the page): leave the scroll to it.
// A function, not a const: showTab runs once while the page is still being set up (above).
function navAnchorHash() {
  let h = '';
  try { h = decodeURIComponent(String(location.hash || '').slice(1).split('?')[0]); } catch (e) { h = ''; }
  return !!h && !TABS.includes(navTabOfHash(h)) && !!document.getElementById(h);
}
// Is the menu folded to icons on a wide screen? Then a module's screens open in a floating panel (styles.css, html.sb-mini).
function navFly() {
  try { return !!document.documentElement && document.documentElement.classList.contains('sb-mini') && !NARROW(); } catch (e) { return false; }
}
/* THE PINNED TOP BAR'S HEIGHT (UI 6): a page's own sticky bar (a toolbar, a side panel, a table's header) starts under it.
 * Every page asks this one function (it used to measure the menu bar across the top, .side, itself). 0 when the bar is not
 * pinned, or there is no app on the page (a test page). */
function navTopH() {
  try {
    if (typeof document === 'undefined' || !document.querySelector || typeof getComputedStyle !== 'function') return 0;
    const bar = document.querySelector('#appView .main > .topbar');
    if (!bar || getComputedStyle(bar).position !== 'sticky') return 0;
    return Math.round(bar.getBoundingClientRect().height);
  } catch (e) { return 0; }
}
function showTab(which) {
  // A new screen opens at the top (22 Nov review: it opened at the old screen's scroll); the same screen drawn again keeps
  // its place, and so does an address pointing inside the page.
  const changed = TAB_NOW !== which;
  const prev = TAB_NOW;
  TAB_NOW = which;
  if (changed && !navAnchorHash() && typeof window.scrollTo === 'function') window.scrollTo(0, 0);
  // (TAB_HASH is still undefined during the load-time showTab above: only 'replace' / 'push' write the address)
  if ((TAB_HASH === 'replace' || TAB_HASH === 'push') && tabFromHash() !== which) history[TAB_HASH === 'push' ? 'pushState' : 'replaceState'](null, '', '#' + tabAddr(which));
  // --- buttons and panes ---
  TABS.forEach(t => {
    $('tab' + capId(t)).classList.toggle('on', which === t);
    $('pane' + capId(t)).classList.toggle('hide', which !== t);
  });
  if (typeof adsPageTurn === 'function') adsPageTurn(changed ? prev : '', which);   // an Advertising page left: emptied (ads/ads-leave.js)
  $('settingsCard').classList.add('hide');
  $('accessCard').classList.add('hide');
  $('noAccess').classList.add('hide');
  $('toggleSettings').classList.remove('on');
  if ($('setMenu')) $('setMenu').classList.remove('open');
  $('pageTitle').textContent = TAB_TITLE[which] || '';
  // the browser tab's name: the screen on view, once somebody is signed in (Settings: core/settings.js)
  if (TAB_HASH === 'replace' || TAB_HASH === 'push') document.title = (TAB_TITLE[which] ? TAB_TITLE[which] + ' · ' : '') + 'Sellora';
  // --- the menu ---
  /* The module that holds this screen is MARKED (.here, the filled pill) and, in the sidebar, OPENED under its heading, the
   * others shut (UI 6: the screens under it hang over nothing). Folded to icons, every floating panel closes instead: a panel
   * would sit over the screen somebody has just asked for. The same screen drawn again leaves the menu as it is. On a phone,
   * get the drawer out of the way now that a choice has been made. */
  const grp = NAV_GROUPS.find(g => g.tabs.includes(which));
  NAV_GROUPS.forEach(g => {
    if (navFly()) setGroupOpen(g, false);
    else if (changed) setGroupOpen(g, g === grp);
    g.head.classList.toggle('here', g === grp);
  });
  if (NARROW()) setNavOpen(false, false);
  // the trail over the title, the pill gliding to the screen picked, the cards rising into view (core/sidebar.js, core/reveal.js)
  if (typeof sbAfterShow === 'function') sbAfterShow(which, prev);
  // An Advertising page whose code is still on its way: its loader runs when the code is in (ads/ads-code.js; 24 Dec 2026)
  if (typeof adsCodeWait === 'function' && adsCodeWait(which)) return;
  // --- the screen's own loader: each ensure… lives in that screen's file and loads it on the first visit ---
  if (which === 'dash') ensureDash();     // the Dashboard: what the other screens already hold, no Amazon call
  if (which === 'hov') ensureHov();       // Dashboard › Overview (sales/hov.js): every parent's month, one backend answer
  if (which === 'kw') loadNiches();       // lazy-load the niche list the first time
  if (which === 'age') ensureAge();       // show the cached snapshot without hitting Amazon
  if (which === 'reimb') ensureReimb();   // Reimbursement › Overview: the backend caches, else the uploaded reports (the sample only with ?sample=1)
  if (which === 'reimbShip') ensureReimbShip();   // Reimbursement › Shipments: shipped vs received per SKU, the same data and case records
  if (which === 'rbclaim') ensureRbclaim();   // Reimbursement › To Claim: the same data and case records as Overview
  if (which === 'health') ensureHealth();
  if (which === 'lrules') ensureLrules();
  if (which === 'audit') ensureAudit();
  if (which === 'bsr') ensureBsr();
  if (which === 'weekly') ensureWeekly();
  if (which === 'ppcn') ensurePpcn();
  if (which === 'trends') ensureTrends();
  if (which === 'st') ensureSt();
  if (which === 'camp') ensureCamps();   // Advertising › Campaigns (ads/campaigns.js): read only, Search Term Analysis's loaded data
  if (which === 'ngram') ensureNgram();
  if (which === 'plc') ensurePlc();
  if (which === 'daypart') ensureDaypart();
  if (which === 'invguard') ensureInvGuard();   // Inventory › Inventory Guard (ads/inv-guard.js): ad actions from stock, with Search Term Analysis's right   // Dayparting (ads/daypart.js): the uploaded hourly report, the schedule, Apply to Amazon
  if (which === 'budgets') ensureBudgets();   // Advertising › Budgets (ads/budgets.js): ad spend against the monthly plan, with Search Term Analysis's right
  if (which === 'ppch') ensurePpch();
  if (which === 'deals') ensureDeals();
  if (which === 'sales') ensureSales();
  if (which === 'vins') ensureVins();     // Variation Insights (sales/variation-insights.js): reads only, nothing saved
  if (which === 'yoy') ensureYoy();
  if (which === 'profit') ensureProfit();
  if (which === 'sa') ensureSa();
  if (which === 'plaudit') ensurePlaudit();
  if (which === 'ncheck') ensureNcheck();   // Numbers Check (sales/sales-check.js): only what is already loaded or cached, read-only
  if (which === 'salert') ensureSalert();   // Sales Alerts (sales/sales-alerts.js): cache reads only; writes only Dismiss / Snooze / settings
  if (which === 'fcast') ensureFcast();     // Forecast (sales/forecast.js): cache reads only; writes only the lead-time settings
  if (which === 'atrack') ensureAtrack();   // Action Tracker (sales/tasks.js): writes only task records, the names list and seen marks
  if (which === 'opt') ensureOpt();
  if (which === 'img') ensureImg();
  if (which === 'lerr') ensureLerr();
  if (which === 'basket') ensureBasket();
  if (which === 'tiktok') ensureTiktok();
  if (which === 'carousel') ensureCarousel();
}
/* BOUND FROM THE TAB LIST, not one line per tab.
 *
 * These were fifteen hand-written lines, and adding a tab meant remembering to add a sixteenth. The
 * Adjustments tab shipped without one: the button was there, styled and permitted, and did nothing
 * at all — which reads as a broken app rather than a missing line. Driving it off TABS makes a new
 * tab clickable by existing. */
/* REAL LINKS (UI 4, 17 Dec 2026). Every menu item is <a class="nav" href="#st">. A plain click opens the screen here exactly as
 * the button did — showTab writes the address once, so it is one Back step and the browser's own jump to the hash is stopped (no
 * second history entry); Ctrl / Cmd / Shift click, and a middle click (auxclick, never a click), are left to the browser, which
 * opens the address in a new tab — that page opens on it as any deep link does (core/access.js applyPerms). A hidden or
 * not-allowed tab stays hidden: applyPerms still sets .hide on the same element. */
// Is this a plain left click (open here), not one asking for a new tab or window?
function navPlainClick(e) {
  return !(e && (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || (e.button != null && e.button !== 0)));
}
// A click on a link to another screen: open it in place (go() does what the old button did) unless a new tab was asked for.
// (A link's address with the page's filters: page-kit.js pkHref.)
function navClick(e, go) {
  if (!navPlainClick(e)) return false;
  if (e && e.preventDefault) e.preventDefault();
  go();
  return true;
}
TABS.forEach(t => { $('tab' + capId(t)).onclick = e => { navClick(e, () => showTab(t)); }; });

