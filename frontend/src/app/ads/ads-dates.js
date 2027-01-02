/* ================= ADS · THE DATES IN WORDS, AND WHAT THE DATA DOT SAYS (22 Dec 2026, PR 17) =================
 * Screens: every page of the Advertising menu. Two small things each of them shows the same way:
 *   THE DATES IN WORDS   beside the date buttons (runtime/ppc-layout.js, 10.): the exact days on screen, then what they are
 *                        compared with ("1 to 20 Dec compared with 1 to 20 Nov") or whether their sales are all in ("14 Nov to 13
 *                        Dec, final figures"; "15 to 21 Dec, still coming in"). adsWhen writes them, in the page's own place for them
 *                        (tWhen, stWhen, ngWhen, plcWhen, campsWhen, yoyWhen, ppchWhen in index.html; the layout moves it into the row of
 *                        dates). Product Performance writes its own, over its boxes (ppc-new.js pxWhen); Dayparting's are its picked button's.
 *   THE DATA DOT         beside the page's title: adsFresh says how far the sales and the ad figures reach and whether newer ones
 *                        are on their way; the layout draws it (runtime/ppc-layout.js, 4.). Green: sales reach yesterday or today, ads
 *                        at most 2 days old. Orange: sales one day late. Red: over 2 days old, or missing. Grey: still checking.
 *
 * NEVER GREEN OVER OLD FIGURES. A page opens from the copy this browser kept (sales/brand-analytics.js baCache: up to 36 hours
 * old) while the backend is asked again behind it. Until those answers are in, the figures on screen may be yesterday's: the dot
 * waits, grey (adsAsking). When an answer differs, it waits until the page has drawn it. A page that does not draw it by itself
 * ("Newer data · Show it") is orange until it does. Nothing here asks the backend for anything a page does not already read, but for
 * the two reads of the "Data as of" bar on the three pages that have none (adsFreshAsk), once the page has its own figures.
 * Only reads what others hold; saves nothing.
 * Main functions: adsDaysTxt, adsWhen, adsFinalTxt, adsFresh, adsAsking, adsFreshAsk. */

/* ---------- the dates in words ---------- */
// The page kit's list of ranges (core/page-kit.js PK_RANGES, used by the Advertising pages only) calls it "Last full week": here it is "Last
// week" (Vishesh, 23 Dec 2026: everyday words), with its days, a Sunday to a Saturday, on the button.
if (typeof PK_RANGES !== 'undefined') PK_RANGES.filter(r => r[0] === 'lw').forEach(r => { r[1] = 'Last week'; });
// "1 to 20 Dec", "23 Nov to 21 Dec", "Sun 20 Dec" (one day, with its weekday), "28 Dec '25 to 3 Jan" (another year is named).
function adsDaysTxt(from, to) {
  if (!from) return '';
  const yr = sdToday().slice(0, 4);
  const day = d => tDayTxt(d) + (d.slice(0, 4) === yr ? '' : " '" + d.slice(2, 4));
  if (!to || from === to) return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(from + 'T00:00:00Z').getUTCDay()] + ' ' + day(from);
  return (from.slice(0, 7) === to.slice(0, 7) ? String(Number(from.slice(8))) : day(from)) + ' to ' + day(to);
}
// Write the words into their place (id). was: the days it is compared with { from, to }; note: a few words after the days. No from: empty.
function adsWhen(id, from, to, o) {
  const el = $(id);
  if (!el) return;
  const x = o || {}, was = x.was && x.was.from ? adsDaysTxt(x.was.from, x.was.to) : '';
  const h = !from ? '' : `<b>${adsEsc(adsDaysTxt(from, to))}</b>${was ? ' compared with ' + adsEsc(was) : ''}${x.note ? ', ' + adsEsc(x.note) : ''}`;
  if (el.adsWhen === h) return;
  el.adsWhen = h;
  el.innerHTML = h;
}
/* Are the sales of these days all in? Amazon adds a sale to the day of its click for about a week: a range that ends 8 or more
 * days ago is final; one that lies wholly in the last 8 days is still coming in; a longer one up to yesterday has only its newest
 * days still coming in. */
function adsFinalTxt(from, to) {
  const n = adsAge(to), m = adsAge(from);
  return !to || n == null ? '' : n >= 8 ? 'final figures' : m <= 8 ? 'still coming in' : 'newest days still coming in';
}

/* ---------- are newer figures on their way? ---------- */
// The caches each page draws from (the names baCall is asked by). Live vs Last Year and the Deal Calendar keep no such copy.
const ADS_USES = {
  trends: ['ads', 'matchBiz', 'matchAds', 'adGroup', 'sessions'], ppcn: ['weekly', 'adsAsin', 'sessions', 'dailyAsin', 'adsAsinDay', 'v2_weekly', 'v2_dailyAsin', 'v2_adsAsin', 'v2_adsAsinDay', 'matchBiz', 'matchAds'],
  today: ['srchTerm', 'targeting', 'adGroup', 'adEntities', 'stSettled', 'stRecent', 'tgtSettled', 'tgtRecent', 'plcSettled', 'plcRecent'],
  invguard: ['adGroup', 'adEntities', 'dailyAsin', 'adsAsinDay'], daypart: ['adEntities'], budgets: ['ads', 'matchAds', 'adEntities', 'adBudgets', 'tgtRecent'], ppch: ['adEntities', 'adCampDays', 'adChanges'], yoy: [], deals: [],
};
const ADS_STA = ['srchTerm', 'targeting', 'adGroup', 'adEntities', 'stSettled', 'stRecent', 'tgtSettled', 'tgtRecent'];
// (the 14- and 60-day reports count only while one of those windows is picked)
const adsUses = tab => ADS_USES[tab] || (['st', 'ngram', 'plc', 'camp', 'cbuild'].includes(tab)
  ? ADS_STA.concat(tab === 'plc' ? ['plcSettled', 'plcRecent', 'placement'] : tab === 'camp' ? 'adPortfolios' : [], (tab === 'camp' ? typeof CAMPS !== 'undefined' && /^(14|60)$/.test(CAMPS.win) : tab === 'cbuild' ? /^(14|60)$/.test(CB.win) : staMoreWin()) ? STA_WIN_MORE : []) : []);
// name → when the backend last answered for that cache (every answer the browser notes, read by nobody else); seen: is it noted at all?
const ADS_NET = { at: {}, seen: false, newer: 0 };
if (typeof window !== 'undefined' && typeof PerformanceObserver === 'function') {
  try {
    new PerformanceObserver(list => list.getEntries().forEach(e => {
      const m = /[?&]cache=([\w-]+)(?:&|$)/.exec(e.name || '');
      if (m) ADS_NET.at[m[1]] = performance.timeOrigin + e.responseEnd;
    })).observe({ type: 'resource', buffered: true });
    ADS_NET.seen = true;
  } catch (e) { /* not known here: nothing waits for it */ }
  // an answer that differs from the copy on screen: the page draws it a moment later (each page's own listener)
  window.addEventListener('sellora-cache', e => { if (e.detail && adsUses(TAB_NOW).includes(e.detail.name)) ADS_NET.newer = Date.now(); });
}
const ADS_ASK_MS = 60000;      // an answer that has not come after this long is not waited for: the page says what it could not read
// Is the backend still being asked for something this page shows? (BA_MEM: when each cache was asked for. An answer that differed is
// put back with its own time, a little after it came: hence the 5 seconds.)
function adsAsking(tab) {
  if (!ADS_NET.seen || typeof BA_MEM === 'undefined') return false;
  const now = Date.now();
  return adsUses(tab).some(n => { const m = BA_MEM.get(n); return !!m && now - m.t < ADS_ASK_MS && !(ADS_NET.at[n] >= m.t - 5000); });
}

/* ---------- how far the figures reach ---------- */
// The brands on the page: the ones its "Data as of" bar is for, or its own brand picker's, among those this account may see.
const ADS_BARS = { today: 'tdyAsOf', trends: 'tAsOf', ppcn: 'pxAsOf', st: 'stAsOf', camp: 'campsAsOf', cbuild: 'cbAsOf', ngram: 'ngAsOf', plc: 'plcAsOf', daypart: 'dpAsOf', budgets: 'budAsOf', ppch: 'ppchAsOf' };
function adsFreshBrands(tab) {
  const bar = ADS_ASOF.bars.get(ADS_BARS[tab]);
  if (bar && bar.brands.length) return bar.brands;
  const one = tab === 'invguard' ? IG.brand : tab === 'yoy' ? YOY_BRAND : tab === 'deals' && $('dBrand') ? $('dBrand').value : 'ALL';
  const may = adsKit(() => adBrands()) || [];
  return one === 'SP' || one === 'CPC' ? [one] : may.length ? may : ['SP', 'CPC'];
}
/* What the dot says for a page: { wait: newer figures are on their way, st: 'ready' | 'failed' | 'wait', sales, ads: the last day with
 * figures of EVERY brand in view ('' when one has none), newer: they are in but not drawn, today, old: the limit in days }.
 * The Overview draws its own store, whose newest days come from Amazon and not from last night's run (tAmzEnd); when that stops earlier
 * than either, its own last day is said. */
function adsFresh(tab) {
  const A = ADS_ASOF, brands = adsFreshBrands(tab), out = { wait: false, st: A.at && A.st !== 'failed' ? 'ready' : A.st === 'failed' ? 'failed' : 'wait', sales: '', ads: '', newer: false, today: sdToday(), old: ADS_ASOF_OLD };
  const least = k => brands.map(b => (A.d[b] || {})[k] || '').sort()[0] || '';
  out.sales = least('sales');
  out.ads = least('ads');
  if (tab === 'trends' && A.at) {
    out.sales = brands.map(b => [(A.d[b] || {}).sales || '', tAmzEnd(b)].sort()[1]).sort()[0] || '';
    const own = tSalesEnd(brands);
    if (own && own < out.sales) out.sales = own;
  }
  out.wait = Date.now() - ADS_NET.newer < 1500 || adsAsking(tab);
  out.newer = !!(document.getElementById('baNewer') && adsUses(tab).length);
  return out;
}
// The pages without a "Data as of" bar (Live vs Last Year, Inventory Guard, Deal Calendar): how far the figures reach, asked for once
// the page has its own (adsPageTurn, ads/ads-leave.js). The same two reads as the bar's, at most every ten minutes.
function adsFreshAsk(tab) {
  if (!['yoy', 'invguard', 'deals'].includes(tab)) return;
  adsSettled().then(() => { if (TAB_NOW === tab) adsAsOfLoad(); });
}
