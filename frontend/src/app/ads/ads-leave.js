/* ================= ADS · LEAVING A PAGE: an Advertising page is emptied when another screen opens =================
 * (22 Dec 2026, Speed) Every screen of Sellora is in the one page, hidden while another shows. An Advertising page left behind
 * kept all it had drawn: thousands of table cells, the charts and the Tabulator grids, for as long as the tab stayed open, so
 * the whole app got slower with every page visited. Now showTab (core/nav.js) says which screen was left, and the heavy parts
 * of an Advertising page (ADS_PARTS) are emptied.
 *
 * WHAT STAYS: everything read (the figures are in memory, so coming back reads nothing again), the filters, the sort, the page
 * of each table, ticks and the review list. Coming back draws the page again from them: each page's ensure… function draws on
 * every opening, as before. The lists with "Show more" start short again (Product Performance, Campaign performance and the
 * suggestions of the Overview); the suggestions that were open are open again.
 *
 * A LOAD STILL RUNNING when the page is left goes on and its answers are kept, but nothing is drawn until the page is open
 * again (adsLeft): a hidden page is never filled.
 *
 * Main functions: adsPageTurn (called by showTab), adsLeft (in ads/ads-numbers.js). */

/* ---------- the parts emptied, per page (each is drawn whole by its page's own code) ---------- */
const ADS_PARTS = {
  trends: ['tKpis', 'tBoxes', 'tHealth', 'tCharts', 'tBars', 'tCamp', 'tChart', 'tSide'],
  ppcn: [],                                        // the whole page is one drawing: its own pane is emptied (pxLeave)
  st: ['stParts', 'stSum', 'stBoxes', 'stTable'],
  today: ['tdyMain'],
  camp: ['campsSum', 'campsTable'],
  cbuild: ['cbBoxes', 'cbBody'],
  ngram: ['ngBoxes', 'ngTable'],
  plc: ['plxKpis', 'plxTable', 'plcKpis', 'plcChart', 'plcTable', 'plcWorst'],
  daypart: ['dpMain', 'dpCal'],
  budgets: ['budBoxes', 'budTable'],
  invguard: ['igMain'],
  ppch: ['ppchSum', 'ppchTable'],
  deals: ['dKpis', 'dPlanTable', 'dEventsTable', 'dDoneKpis', 'dDoneTable', 'dHdaKpis', 'dHdaTable'],
  yoy: ['yoyHours', 'yoyAmzTbl', 'yoyCum', 'yoyTable', 'yoyDays', 'yoyRangeTable', 'yoyTrendChart', 'yoyTrendTable', 'yoyProd'],
};

// Another screen opens: prev ('' when the same one is drawn again) is emptied, now may draw.
function adsPageTurn(prev, now) {
  const on = adsLeft.on = adsLeft.on || {};
  delete on[now];
  // While the Advertising pages' code is still on its way (ads/ads-code.js) none of them has opened or drawn anything. The page that
  // comes opens nothing yet: showTab comes here again for it once the code is in. The page that is left has nothing to empty.
  if (typeof adsCodeWaits === 'function') { if (adsCodeWaits(now)) return; if (adsCodeWaits(prev)) prev = ''; }
  // Postpone and Remove: what was put away, for the three pages that show it (ads/ads-marks.js); Today is opened from here
  // (ads/today.js), once showTab is done with the menu and the title
  if (['today', 'st', 'invguard'].includes(now)) adsKit(() => mkLoad());
  if (now === 'today') Promise.resolve().then(() => ensureToday());
  if (now === 'cbuild') Promise.resolve().then(() => ensureBuilder());   // the Campaign builder, the same way (ads/builder.js)
  adsKit(() => adsFreshAsk(now));   // the data dot's last days, for the pages whose own figures do not say them (ads/ads-dates.js)
  // the brands' target ACoS, kept current behind the pages (ads/ads-numbers.js atgTouch). The very first screen opens before these files have run:
  // nothing was read then that could be out of date
  try { if (ADS_PARTS[now]) atgTouch(); } catch (e) { if (!e || e.name !== 'ReferenceError') throw e; }
  if (!prev || prev === now || !ADS_PARTS[prev]) return;
  on[prev] = true;
  // what a page keeps of its look before it is emptied
  adsKit(() => { if (prev === 'trends') { ADSX.leave(); ADSH.leave(); } });
  adsKit(() => { if (prev === 'ppcn') pxLeave(); });
  ADS_PARTS[prev].forEach(id => {
    const el = $(id);
    if (!el) return;
    // its grids first (core/grid.js): their watchers and Tabulator's own copies of the rows go too
    adsKit(() => Object.keys(PKG.grids).forEach(k => { const t = PKG.grids[k].t; if (t === el || (el.contains && el.contains(t))) pkgDrop(k); }));
    el.innerHTML = '';
  });
}
// The tab is looked at again (it stood behind another, or the computer slept): the targets may have been changed meanwhile.
if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && typeof TAB_NOW === 'string' && ADS_PARTS[TAB_NOW]) atgTouch(); });
}
