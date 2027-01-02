/* ================= ADS · ACCOUNT TRENDS: the Ad Console's data store and its nightly fill =================
 * Screens: Ad Console (tab 'trends', pane paneTrends; tMsg is its message line). The screen itself — ensureTrends,
 * the Refresh that scans the Orders sheets and asks Amazon for ad history, renderTrends, the granularity buttons
 * and the CSV export — lives in ads/placement.js; this file holds what it works on. ads/deal-calendar.js also
 * reads TREND, for its effect columns.
 * Does: TREND is the whole-account snapshot — one row per day per brand, [sales, units, orders, impressions,
 * clicks, spend, adOrders, adSales] (T_I names the slots) — cached in Firestore audit/trends (loadTrends,
 * saveTrends) together with the window of days the ad figures really cover (adFrom/adTo, widened by
 * tWidenAdWindow) and the ad reports still queued at Amazon (pending, adDone). tNightly folds last night's run
 * (the backend's daily and ads caches) and the last five days read live into that snapshot when the tab opens,
 * so nobody has to press Refresh. The Overview never draws figures older than that merge first: tFresh says whether what
 * is held reaches yesterday, and tCopySave / tCopyLoad keep this browser's own copy of the last full merge.
 * Main functions: tMsg, loadTrends, saveTrends, tFresh, tCopySave, tCopyLoad, tWidenAdWindow, tNightly. */

/* ================= ACCOUNT TRENDS =================
 * Whole-account, one row per DAY, stored per brand. Deliberately without the ASIN dimension: this
 * answers "how is the account doing", and dropping ASINs makes a year of days small enough to hold
 * in one document and roll up into weeks, months or quarters in the browser — no round trip when
 * the granularity changes.
 *
 * Per day, per brand: [sales, units, orders, impressions, clicks, spend, adOrders, adSales]
 */
// Slot of each figure in a day's array, and the array's length.
const T_I = { sales: 0, units: 1, orders: 2, impr: 3, clicks: 4, spend: 5, adOrders: 6, adSales: 7 };
const T_LEN = 8;
const T_DAYS = 400;            // how far back the Orders scan looks
const T_ADS_LOOKBACK = 95;     // Amazon keeps Sponsored Products data about this long
// adFrom/adTo record WHICH DAYS the ad figures actually cover. Without them a day with no ad data
// is indistinguishable from a day with genuinely zero spend, and the table then reports TACOS 0%
// and Organic 100% for months Amazon will never have data for — a confident, wrong answer.
// The snapshot: d = per brand { day → array }, at / adAt = when sales / ad figures were last written,
// pending = ad reports still queued at Amazon, adDone = ad windows already fetched (see tSliceKey).
let TREND = { d: { SP: {}, CPC: {} }, at: '', adAt: '', adFrom: '', adTo: '', pending: [], adDone: {} };

/**
 * Days after which a day's ad figures stop moving.
 *
 * NOT zero, which is the tempting assumption. Amazon books an ad sale against the CLICK, and the
 * `sales30d` column keeps collecting orders for thirty days after it — so a week pulled today and
 * the same week pulled next month are genuinely different numbers, and the newer one is right.
 * Everything older than this really is settled, and re-fetching it is pure waiting.
 */
const T_AD_SETTLE_DAYS = 32;                    // 30 + a couple of days of slack
// Key of one fetched ad window in TREND.adDone (and WEEKLY.adDone): brand, first day, last day.
const tSliceKey = (brand, s, e) => `${brand}|${s}|${e}`;
// T_GRAN: the roll-up on screen (day / week / month / quarter). T_BUSY: a Refresh is running. T_STOP: Stop pressed.
let T_GRAN = 'week', T_BUSY = false, T_STOP = false;

// Write the Ad Console's message line; bad = true shows it in red (class err), otherwise muted.
// again: something could not be read, so "Try again" stands after the words.
function tMsg(t, bad, again) {
  const m = $('tMsg');
  m.textContent = t || '';
  m.className = bad ? 'err' : 'muted';
  if (again) adsKit(() => m.insertAdjacentHTML('beforeend', ' ' + pkRetryBtn('trends', tAgain)));
}
// "Try again" on the Overview: the stored figures when they could not be read, then last night's, without the wait of ten minutes between two reads.
async function tAgain() {
  if (T_BUSY) return;
  if (T_STORE_ERR) await loadTrends();
  if (STS.where === 'local') await staSetFresh().catch(() => { /* the line about the targets says so */ });      // the brands' targets, when they were lost with the rest
  adsKit(() => ADSX.again());
  await tNightlyShow();
}

// Read the cached snapshot from Firestore audit/trends into TREND; nothing stored leaves TREND as it is.
let T_STORE_ERR = '';           // why the stored figures could not be read, in words, else ''
async function loadTrends() {
  try {
    const s = await getDoc(doc(db, 'audit', 'trends'));
    if (s.exists()) {
      const d = s.data();
      TREND = {
        d: { SP: d.SP || {}, CPC: d.CPC || {} },
        at: d.at || '',
        adAt: d.adAt || '',
        adFrom: d.adFrom || '',
        adTo: d.adTo || '',
        pending: d.pending || [],
        adDone: d.adDone || {} };
    }
    T_STORE_ERR = '';
  } catch (e) { T_STORE_ERR = typeof pkUnreadWhy === 'function' ? pkUnreadWhy(e) : ''; }     // ('' for a person who may not read it: nothing is said, as before)
}
// Write the whole of TREND to Firestore audit/trends, stamped with who saved it and when.
async function saveTrends() {
  // New Sellora's backend (17 Dec 2026): nothing is saved to the shared store old Sellora reads (audit/trends). The tab still
  // reads it, and folds last night's caches and the live figures in on every visit, in this browser only.
  if (typeof onNewBackend === 'function' && onNewBackend('cache=*')) return;
  await setDoc(doc(db, 'audit', 'trends'), {
    SP: TREND.d.SP,
    CPC: TREND.d.CPC,
    at: TREND.at,
    adAt: TREND.adAt,
    adFrom: TREND.adFrom,
    adTo: TREND.adTo,
    pending: TREND.pending,
    adDone: TREND.adDone,
    by: ME.email,
    saved: serverTimestamp(),
  });
}
/* NO OLD FIGURES FIRST (22 Dec 2026). On new Sellora nothing is saved to audit/trends, so every visit started from an old copy
 * of it: the Overview showed sales of days ago, with no ad spend, for 6 to 12 seconds, and then changed. Now it waits for
 * last night's figures, unless what it holds is FRESH: read today and reaching yesterday, sales and ads, for every brand.
 * TODAY IS PART OF IT: a merge made late yesterday also holds a figure for that day, but only a part of the day.
 * So that a second visit on the same day need not wait, this browser keeps its own copy of the last full merge. It has a name
 * of its own on purpose: audit/trends is also read by Numbers Check (sales/sales-check.js), and is left exactly as it is. */
const tPtDay = t => { const d = new Date(t); return isNaN(d) ? '' : new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(d); };
// Is a store (TREND, or the browser's copy) made today, Amazon's day, and does it reach yesterday for all of this account's brands?
function tFresh(T) {
  T = T || TREND;
  const y = sdShift(sdToday(), -1);
  return !!T.at && tPtDay(String(T.at).replace(' ', 'T') + 'Z') === sdToday() && !!T.adTo && T.adTo >= y
    && tBrands().every(b => (((T.d || {})[b] || {})[y] || [])[T_I.sales] > 0);
}
// TREND holds the browser's copy and tonight's merge has not run over it yet: its ad figures are all three types (it is saved
// only when matchAds was in), which T_MATCH cannot say until that merge has read it again.
let T_COPY = false;
const tCopyKey = () => 'sellora.adsOverview.days.' + String((ME && ME.email) || '').toLowerCase();
// Keep the store in this browser, only this account's brands. Called after a merge that read everything (tNightly_).
function tCopySave() {
  try {
    const d = {};
    tBrands().forEach(b => { d[b] = TREND.d[b] || {}; });
    localStorage.setItem(tCopyKey(), JSON.stringify(Object.assign({}, TREND, { d })));
  } catch (e) { /* no room, or private mode: the next visit waits for the figures */ }
}
// Take the browser's copy into TREND when it is fresh; false (TREND untouched) when there is none or it is old.
function tCopyLoad() {
  try {
    const c = JSON.parse(localStorage.getItem(tCopyKey()) || 'null');
    if (!c || !tFresh(c)) return false;
    TREND = { d: { SP: c.d.SP || {}, CPC: c.d.CPC || {} }, at: c.at, adAt: c.adAt || '', adFrom: c.adFrom || '', adTo: c.adTo,
      pending: c.pending || [], adDone: c.adDone || {} };
    T_STORE_ERR = '';              // (this copy was made with the stored figures in it)
    T_COPY = true;
    return true;
  } catch (e) { return false; }
}
/**
 * Extend the "ad figures are known for these days" window over what the nightly run delivered.
 *
 * Only over a CONTIGUOUS run ending at the newest day it holds. A phase that half finished leaves
 * holes, and a window stretched across a hole reports a confident $0 spend for a day nobody ever
 * fetched — which is the one thing the dash is there to prevent.
 *
 * The old window is merged in only if the two actually meet. If they do not, the nightly range wins
 * on its own: showing a dash for figures we happen to hold is merely cautious, while showing a zero
 * for figures we do not hold is wrong.
 */
// Widen TREND.adFrom/adTo over the unbroken run of days ending at the newest day given.
function tWidenAdWindow(days) {
  if (!days.length) return;
  // --- the unbroken run of days ending at the newest ---
  const uniq = [...new Set(days)].sort();
  const to = uniq[uniq.length - 1];
  let from = to;
  for (let i = uniq.length - 2; i >= 0; i--) {
    if (uniq[i] !== sdShift(uniq[i + 1], -1)) break;
    from = uniq[i];
  }
  // --- merge with the old window only if the two meet ---
  const meets = TREND.adFrom && TREND.adTo && TREND.adFrom <= sdShift(to, 1) && TREND.adTo >= sdShift(from, -1);
  TREND.adFrom = meets && TREND.adFrom < from ? TREND.adFrom : from;
  TREND.adTo = meets && TREND.adTo > to ? TREND.adTo : to;
}

/**
 * AMAZON'S OWN DAY TOTALS (Pricing-API/AmazonMatch.gs, 16 Nov 2026) — laid over the snapshot so the Ad Console says what
 * Seller Central and the Ads console say.
 *
 * The backend's matchBiz cache is Business Reports → By Date (per day: [Ordered Product Sales, Units Ordered, Total Order
 * Items, Sessions, …]); matchAds is the campaign reports per type (per day: { sp, sb, sd }, each [impressions, clicks, cost,
 * sales, orders, …] — Sponsored Products on 7-day sales, as the console counts). Before this the screen took sales from the
 * Orders workbooks and ads from Sponsored Products alone on 30-day sales, so spend left Brands and Display out and ACOS read low.
 *
 * WHAT IT REPLACES, per day it holds: Sales, Units and Order items (matchBiz — Seller Central's Total Order Items, which is
 * why the row is titled "Order items" and no longer "Orders"); Impressions, Clicks, Ad Spend, Ad Sales and Ad Orders
 * (matchAds, the three types added up). Days neither cache holds: the newest day or two (Amazon publishes late) take Amazon's
 * Sales API (tLiveSales, below; there the count is still distinct orders), and ad days older than Amazon keeps stay as they were.
 *
 * ONE COPY FOR EVERY SCREEN (16 Nov): T_MATCH is the page's only copy of the two caches. The Ad Console lays it over TREND
 * here; the Sales Dashboard reads the same days through tMatchBizDays (sales/sales-dashboard.js, sdDays). tMatchEnsure is
 * the shared, throttled way to have them loaded.
 *
 * Applied LAST by tNightly, and again after anything else writes those slots (Refresh's Orders scan, a collected ad report),
 * so the older sources can never put their figures back over Amazon's.
 */
// The two caches as last read this session (null until tMatchLoad has them).
let T_MATCH = { biz: null, ads: null };
let T_MATCH_AT = 0;                             // when tMatchLoad last ran in this session
// Have the two caches loaded, at most one round trip every ten minutes whichever screen asks.
async function tMatchEnsure() {
  if ((T_MATCH.biz || T_MATCH.ads) && Date.now() - T_MATCH_AT < 600000) return;
  await tMatchLoad();
}
// One brand's Business Report days that can be shown: { day: [sales, units, orderItems, sessions, pageViews, …] }. A day
// in the last three that reads all zero is left out — that is "Amazon has not published it yet", not a day without sales.
function tMatchBizDays(b) {
  const d = T_MATCH.biz && T_MATCH.biz.d && T_MATCH.biz.d[b];
  if (!d) return {};
  const fresh = sdShift(sdToday(), -3), out = {};
  Object.entries(d).forEach(([day, v]) => {
    if (v && !(day >= fresh && !v[0] && !v[1])) out[day] = v;
  });
  return out;
}
/* THE NEWEST DAYS ARE AMAZON'S TOO (2 Jan 2027, Vishesh: "data matches Amazon always, for the last day, the last 30 days"). Business Reports
 * come a day or two late, and until they did those days were added up from the order sheets. A sheet whose own read of Amazon had stopped
 * has no such day at all: on 1 Jan 2027 Ridhi's had none for 31 Dec. Amazon's Sales API has every day within minutes: Sellora-Backend reads
 * the last days of it every 10 minutes (the figures of Live vs Last Year, and of the "Data as of" bar's live line: ADS_LIVE in
 * ads/ads-numbers.js). In December 2026 it gave the Business Report's own sales to within 0.1% for both brands.
 *
 * tLiveSales: one brand's last T_LIVE_DAYS finished days of it, and today so far: { ok, d: { day: [sales, units, orders] } }. ok is false when
 * its last read of Amazon failed: its newest day may then be a part of a day. Its third figure is orders, as the sheets count them, not order
 * items. Older days are left to the Business Report: what the live store holds from before 13 Nov 2026 was copied from the sheets.
 * tAmzDays: the days to show for a brand, the last of these winning: own (the sheets' days), the live days, the Business Report's. */
const T_LIVE_DAYS = 10;
function tLiveSales(b) {
  const pd = typeof ADS_LIVE !== 'undefined' && ADS_LIVE ? ADS_LIVE.pd : null, out = { ok: true, d: {} };
  if (!pd || !pd.day) return out;
  const run = (pd.runs || {})['amazon_sales:' + b], from = sdShift(pd.day, -T_LIVE_DAYS);
  out.ok = !(run && run.ok === false);
  const num = v => [Math.round((Number(v[0]) || 0) * 100) / 100, Number(v[1]) || 0, Number(v[2]) || 0];
  Object.entries((((pd.daily || {})[b] || {}).amazon) || {}).forEach(([day, v]) => {
    if (v && day >= from && day < pd.day && (v[0] || v[1])) out.d[day] = num(v);
  });
  // today: its hours so far, [hour, orders, units, sales] each (an answer from before midnight Pacific is not today's any more)
  if (pd.day === sdToday()) {
    const t = ((((pd.hours || {})[b] || {}).amazon || {}).now || []).reduce((a, h) => [a[0] + (Number(h[3]) || 0), a[1] + (Number(h[2]) || 0), a[2] + (Number(h[1]) || 0)], [0, 0, 0]);
    if (t[0] || t[1]) out.d[pd.day] = num(t);
  }
  return out;
}
function tAmzDays(b, own) {
  const out = Object.assign({}, own), live = tLiveSales(b);
  // (after a failed read, the live day wins only where it holds more units: the sheets may have the whole day)
  Object.entries(live.d).forEach(([day, v]) => { if (live.ok || !out[day] || v[1] > (Number(out[day][1]) || 0)) out[day] = v; });
  return Object.assign(out, tMatchBizDays(b));
}
// The last day a brand has Amazon's own sales for (today so far counts, as it does in last night's run), '' when none is here.
const tAmzEnd = b => Object.keys(tAmzDays(b, {})).sort().pop() || '';
// When the live figures on hand were read (ms), 0 while there are none: a screen that keeps what it worked out works it out again when it moves.
const tLiveAt = () => (typeof ADS_LIVE !== 'undefined' && ADS_LIVE && ADS_LIVE.pd ? ADS_LIVE.at || 1 : 0);
// The live figures, waited for at most T_LIVE_WAIT: a page never stands still for them (they are asked for again with the next read). Only
// through Sellora's own backend, as the person signed in: the sales pages never fall back on the public address in public/live-data.js.
const T_LIVE_WAIT = 6000;
function tLiveWait() {
  if (typeof adsLiveGet !== 'function' || !(typeof onNewBackend === 'function' && onNewBackend('live:page'))) return null;
  const got = Promise.resolve().then(adsLiveGet).catch(() => null);
  if (typeof setTimeout !== 'function') return got;
  let t = 0;
  return Promise.race([got, new Promise(res => { t = setTimeout(res, T_LIVE_WAIT); })]).finally(() => clearTimeout(t));
}
// Read matchBiz and matchAds from the backend, and the live figures beside them. Either may be missing (AmazonMatch not installed, or still
// filling). → what could not be read: [error]. (Not written yet is none: the snapshot stays as it is. Nor are live figures that did not come.)
async function tMatchLoad() {
  T_MATCH_AT = Date.now();
  const bad = [];
  const read = (name, put) => baCall({ cache: name }).then(r => { if (r && r.data && r.data.d) put(r.data); }, e => { if (!/nothing cached/i.test(String((e && e.message) || e))) bad.push(e); });
  await Promise.all([read('matchBiz', d => { T_MATCH.biz = d; }), read('matchAds', d => { T_MATCH.ads = d; }), tLiveWait()]);   // at the same time
  return bad;
}
// LABELS SAY WHAT THEY COUNT (16 Nov 2026). The Ad Console's ad figures are Sponsored Products, Brands and Display added
// up wherever matchAds holds the day, and Sponsored Products alone where it does not (before matchAds, or before the
// first day Amazon still kept Brands / Display for). tAdTag is what the ad measures' names carry; tAllTypesFrom is the
// first day the three types are in for every brand in view that has any Brands / Display at all.
const tAdTag = () => (T_COPY || (T_MATCH.ads && T_MATCH.ads.d) ? ' · all types' : ' · SP only');
function tAllTypesFrom(bs) {
  if (!T_MATCH.ads || !T_MATCH.ads.d) return '';
  let from = '';
  bs.forEach(b => {
    const d = T_MATCH.ads.d[b] || {};
    const first = Object.keys(d).filter(k => d[k] && (d[k].sb || d[k].sd)).sort()[0];
    if (first && first > from) from = first;
  });
  return from;
}
// Lay the two caches over TREND for this account's brands; returns how many day-cells were written.
function tMatchApply() {
  const brands = tBrands();
  const r2 = x => Math.round((Number(x) || 0) * 100) / 100;
  let n = 0;
  // the days the Business Report does not hold yet, from Amazon's Sales API (tLiveSales), then the Business Report's own
  brands.forEach(b => {
    const live = tLiveSales(b);
    Object.entries(live.d).forEach(([day, v]) => {
      const c = tCell(b, day);
      if (!live.ok && !(v[1] > (Number(c[T_I.units]) || 0))) return;
      c[T_I.sales] = v[0];
      c[T_I.units] = v[1];
      c[T_I.orders] = v[2];
      n++;
    });
  });
  if (T_MATCH.biz) {
    brands.forEach(b => Object.entries(tMatchBizDays(b)).forEach(([day, v]) => {
      const c = tCell(b, day);
      c[T_I.sales] = r2(v[0]);
      c[T_I.units] = Number(v[1]) || 0;
      c[T_I.orders] = Number(v[2]) || 0;         // Total Order Items, as Seller Central counts
      n++;
    }));
  }
  if (T_MATCH.ads) {
    const days = [];
    brands.forEach(b => Object.entries(T_MATCH.ads.d[b] || {}).forEach(([day, k]) => {
      if (!k || !k.sp) return;                    // Sponsored Products is the bulk: without it the day is not known
      const kinds = [k.sp, k.sb, k.sd].filter(Boolean);
      const sum = i => kinds.reduce((t, a) => t + (Number(a[i]) || 0), 0);
      const c = tCell(b, day);
      c[T_I.impr] = sum(0);
      c[T_I.clicks] = sum(1);
      c[T_I.spend] = r2(sum(2));
      c[T_I.adSales] = r2(sum(3));
      c[T_I.adOrders] = sum(4);
      days.push(day);
      n++;
    }));
    tWidenAdWindow(days);
  }
  return n;
}

/**
 * Fill this tab from last night's run, so opening it is enough.
 *
 * The nightly pipeline cannot write Firestore — Apps Script has no service account — so it leaves
 * its results in cache sheets instead. This reads those and folds them into the very same snapshot
 * a manual Refresh builds. That is what makes yesterday complete without anybody pressing anything;
 * Refresh is now only for re-pulling ad history sooner than the next night.
 *
 * REPLACES, never adds. Both caches are a complete statement of every day they cover, so adding
 * them to days a Refresh had already collected would double each one.
 *
 * Only this account's brands are merged, which also means the nightly run's third channel, Shopify,
 * is left where it is: it belongs to the Sales Dashboard, and folding it in here would inflate Sales
 * against Amazon-only ad spend and quietly bend TACOS, ACOS and organic share.
 */
let T_NIGHT_RUN = 0;                            // when this last ran in this session
// What could not be read on the last run, in plain words ('daily sales: …'), and the same as [{ what, why }] for the message line (tNightlyWords).
let T_NIGHT_ERR = [], T_NIGHT_BAD = [];
// The run under way, so a second opening of the tab joins it instead of starting another.
let T_NIGHT_P = null;
/* ONE MERGE, NOTHING AWAITED IN IT (30 Nov audit: the Overview's top cards read $3,629,940 / $668,906 / 31.7% while its bar
 * chart read $3,623,915 / $654,762 / 30.9% for the same 13 weeks, and "Bringing in last night's figures…" never went away).
 * tNightly used to write each cache into TREND as it arrived, awaiting the backend between them. While it waited — for ever,
 * when a call hung — TREND was half merged: the nightly's Sponsored-Products-only, 30-day ad figures and the workbooks' sales
 * written, Amazon's own all-types, 7-day totals and Seller Central's sales not yet laid back over them. The cards kept the last
 * full draw; the bar chart redraws itself from TREND whenever its width changes, and so showed the half-merged store. Now every
 * call is made first (at the same time), then everything is written in one go with nothing awaited in between, so no screen
 * can ever draw a half-merged store. */
// Merge the nightly caches (daily sales, ads) and the last five live days into TREND, save, and return the
// nightly run's stamp ('' when nothing changed).
function tNightly() {
  if (!T_NIGHT_P) T_NIGHT_P = tNightly_().finally(() => { T_NIGHT_P = null; });
  return T_NIGHT_P;
}
async function tNightly_() {
  const brands = tBrands();
  const today = sdToday();                      // the marketplace's day, never the viewer's
  let changed = false, stamp = '';
  const errs = [], unread = [];
  // A cache the backend has not written yet is not an error ("nothing cached"): what is on screen stays.
  const get = async (p, what) => {
    try { return await baCall(p); } catch (e) {
      const m = String((e && e.message) || e);
      if (!/nothing cached/i.test(m)) { errs.push(`${what}: ${m}`); unread.push({ what: what.replace(/^(?!the )/, 'the '), why: readErrWhy(e) }); }
      return null;
    }
  };
  // --- every call first, at the same time ---
  const [rDaily, rAds, rLive, pdLive] = await Promise.all([
    get({ cache: 'daily' }, 'daily sales'), get({ cache: 'ads' }, 'ad figures'), get({ daily: 'recent', days: 5 }, 'the last five days'),
    // the live ad figures every Advertising page shares (ads/ads-numbers.js adsLiveLoad: one read, at most every 10 minutes)
    typeof adsLiveLoad === 'function' ? adsLiveLoad().catch(() => null) : null,
    tMatchLoad().catch(e => [e]).then(bad => { if (bad.length) { errs.push('Amazon\'s own totals: ' + String((bad[0] && bad[0].message) || bad[0])); unread.push({ what: 'Amazon\'s own totals', why: readErrWhy(bad[0]) }); } })]);
  // The same two caches are what the "Data as of" bar reads (ads/ads-numbers.js): handed over, not read twice.
  if (rDaily || rAds) adsAsOfTake(rDaily, rAds);

  // --- then the merge, in one go: nothing below awaits until the save ---
  T_COPY = false;
  // Sales, units and orders, for every finished day the run covers. Today is deliberately skipped: the nightly figure for
  // it is whatever had arrived by 05:00, and the live top-up below is the honest version of it.
  if (rDaily) {
    const d = (rDaily.data && rDaily.data.d) || {};
    stamp = (rDaily.data && rDaily.data.at) || '';
    brands.forEach(b => Object.entries(d[b] || {}).forEach(([day, v]) => {
      if (day >= today) return;
      const c = tCell(b, day);
      c[T_I.sales] = v[0] || 0;
      c[T_I.units] = v[1] || 0;
      c[T_I.orders] = v[2] || 0;
      changed = true;
    }));
  }
  // Ad figures, and the window they can be trusted over.
  if (rAds) {
    const d = (rAds.data && rAds.data.d) || {};
    const days = [];
    brands.forEach(b => Object.entries(d[b] || {}).forEach(([day, v]) => {
      const c = tCell(b, day);
      c[T_I.impr] = v[0] || 0;
      c[T_I.clicks] = v[1] || 0;
      c[T_I.spend] = Math.round((v[2] || 0) * 100) / 100;
      c[T_I.adOrders] = v[3] || 0;
      c[T_I.adSales] = Math.round((v[4] || 0) * 100) / 100;
      days.push(day);
      changed = true;
    }));
    tWidenAdWindow(days);
  }
  // Today and the days around it, live from the tail of the Orders sheets — the same call and the same reasoning as the
  // Sales Dashboard: a day is only settled once it is over, so the last few are re-read rather than trusted from 05:00.
  if (rLive) {
    Object.entries(rLive.d || {}).forEach(([ch, byDay]) => {
      if (!brands.includes(ch)) return;         // skips 'shopError' and Shopify in one test
      Object.entries(byDay).forEach(([day, v]) => {
        const c = tCell(ch, day);
        c[T_I.sales] = v[0] || 0;
        c[T_I.units] = v[1] || 0;
        c[T_I.orders] = v[2] || 0;
        changed = true;
      });
    });
  }
  // Amazon's own day totals, last, so they win on every day they hold.
  try { if (tMatchApply()) changed = true; } catch (e) { errs.push('Amazon\'s own totals: ' + String((e && e.message) || e)); }
  // The last days' ad figures as Sellora-Backend reads them from Amazon every 10 minutes (all ad types, the same as Amazon's
  // own totals above), laid over them: the nightly caches stop at the last run, these are minutes old (17 Dec 2026).
  if (pdLive && typeof LiveData !== 'undefined') {
    const days = [];
    brands.forEach(b => {
      let y = null;
      try { y = LiveData.brandYoy(pdLive, b); } catch (e) { y = null; }
      Object.entries((y && y.ads && y.ads.days) || {}).forEach(([day, x]) => {
        const c = tCell(b, day);
        c[T_I.impr] = Number(x.impressions) || 0;
        c[T_I.clicks] = Number(x.clicks) || 0;
        c[T_I.spend] = Math.round((Number(x.spend) || 0) * 100) / 100;
        c[T_I.adOrders] = Number(x.orders) || 0;
        c[T_I.adSales] = Math.round((Number(x.sales) || 0) * 100) / 100;
        days.push(day);
        changed = true;
      });
    });
    if (days.length) tWidenAdWindow(days);
  }
  T_NIGHT_ERR = errs;
  T_NIGHT_BAD = unread;

  // --- save and report ---
  if (changed) {
    TREND.at = new Date().toISOString().slice(0, 16).replace('T', ' ');
    // Shared, so the next person to open the tab gets it without the round trip. An account that may
    // read but not write is not an error here — the merge is already on screen either way.
    try { await saveTrends(); } catch (e) { /* read-only account */ }
    // This browser's own copy, only when every source was read: a part merge is never shown first.
    if (!errs.length && !T_STORE_ERR && T_MATCH.biz && T_MATCH.ads) tCopySave();
  }
  T_NIGHT_RUN = Date.now();
  return changed ? (stamp || 'last night') : '';
}
