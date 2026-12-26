/* ================= ADS · TODAY: up to 15 things to do, most money first (23 Dec 2026, step 7 of the Advertising plan) =================
 * Screen: Today (tab 'today', pane paneToday), first in the Advertising menu, with its count beside the name. Whoever has Search
 * Term Analysis sees it (TAB_INHERIT, below): it shows that page's data.
 * WHY: the answer to "what do I do today" was spread over five pages (Overview, Search Term Analysis, N-Gram Analysis, Placement,
 * Inventory Guard). Here it is one headline with the money in it, then one list. The suggestions, their rows and their figures are those
 * pages' own (ads/today-calc.js says which and how the money is added up): nothing is judged anew here.
 *
 * EACH ACTION has these buttons:
 *   Add to bulk file   opens the list of the changes it makes (search-terms.js staQuick, ngram.js ngQuick, placement-decide.js plxItem, a
 *                      whole campaign to pause: page kit), each with a tick, and what the file cannot take, with why. "Add" saves them to
 *                      the shared review list, approved by this person (each move a step in PPC History, as everywhere); "Download
 *                      bulk file" is the review list's own preview and download. An action with nothing for the file has "Open".
 *                      WHAT IS READY (25 Dec 2026): the title counts the changes that window would tick, and a small line says what is left
 *                      out and why (today-calc.js). They are counted by tdyChanges itself, once the list is on the page, a little at a time
 *                      (tdyCount): the page opens as before, and until then says what the kept list had. Nothing ready: "Open", no "Add".
 *   Done               for what somebody changed in Amazon without the file (26 Dec 2026): the same window with nothing ticked. What is ticked is saved to the
 *                      review list as made by that person on the day picked, looked for in Amazon's record, and compared 14 days before and after like a
 *                      change from the file (search-terms.js, DONE BY HAND). It also lists what no file can do: a product ad paused or turned back on.
 *   Postpone, Remove   ads/ads-marks.js: away until the day picked, or for good (back when it has new rows), with a reason if one was given. Under the Postponed chip, with Undo.
 * UNDER THE ACTIONS the biggest keywords stand one by one, each with its own buttons (26 Dec 2026, ads/today-jobs.js): the same changes, not new ones.
 * NOTHING GOES TO AMAZON from here: the file is uploaded by a person, as today.
 *
 * THE DAY'S LIST is kept for everybody (history/adstoday: { when, day, by, data, from, to, na, u: 0 (1: judged by unit costs, by the page of before 24 Dec 2026), s: made with the FBA stock, stake, list }), so the page opens on it at once
 * while the full figures are read, and the menu can say how many things wait. It is written by whoever opens the page with newer
 * figures than the ones it was made from. The server makes one too, every night once it is switched on (ads/night-list.js): the page opens on
 * the newer of the two (tdyKept). READS only what the pages above read (staLoad, staPlcLoad, ADSX.campsIn, ADSH.checksIn), once a visit.
 *
 * The page adds itself to the menu's lists here (TABS, TAB_TITLE, TAB_INHERIT, PK_PAGES): core/ stays as it is.
 * Main functions: ensureToday, renderToday, tdyRead (the rows), tdyChanges (an action's changes), tdyCount (how many are ready), tdyDlgOpen, tdyAdd, tdyMark (done by hand), tdyBadge. */

/* ---------- the page joins the app ---------- */
TABS.push('today');
TAB_TITLE.today = 'Today';
TAB_INHERIT.today = 'st';
PK_PAGES.today = { t: 'Today', q: 'What should I do first?', soon: [],
  how: 'Up to 15 actions, the most money first. Each is a suggestion another page makes, with that page\'s own rows: the Overview\'s Recommendation (ads on products out of stock, ad spend above sales, campaigns above their brand\'s target ACoS, search terms and campaigns with no order, listings out of search, stock running low, campaigns with room to grow, paused ads that were selling), Search Term Analysis\'s Competing Paths and Worth Scaling, N-Gram Analysis\'s Burning Money words, and Placement\'s changes. '
    + 'The money at stake is the Overview\'s "Spend by Opportunity": what the Recommendation\'s waste suggestions name over the last 30 days, each campaign counted once. The search-term, word and placement actions show their own money over 30 days with final figures (every sale in) and are not added in, because they look at the same spend again. '
    + 'An action is titled by the changes that are ready for the bulk file now, and the small line under it says how much of what it found is left out, and why. Its money is always that of everything it found. '
    + 'Add to bulk file shows the changes first; you tick the ones you want, and they wait in the review list, approved, until you download the file. Postpone takes an action off this list until the day you pick. Remove takes it off this list until it has something new; nothing is deleted. Both can keep a short reason, which everybody sees under Postponed. Nothing changes at Amazon until someone uploads the file. '
    + `Done is for what you changed in Amazon yourself: tick it, and Sellora keeps your name and the day, looks for the change in Amazon\'s record (read twice a day) and compares the 14 days before it with the 14 days after, on PPC History. A change that is not in the record ${STA_HAND_DAYS} days later is suggested again. `
    + 'Biggest keywords, one by one: the bids to lower and the pauses of the cards above, one line for each keyword or target, by the money it spent above the target ACoS in 30 days. Small searches is the part of its spend that went to searches with fewer than 3 clicks and no order. Where a click costs more than 1.5 times the bid, look at the placement before you cut the bid.' };
$('tabToday').onclick = e => { navClick(e, () => showTab('today')); };

const TDY_DOC = ['history', 'adstoday'];
const TDY_SAVED_H = 36;        // a day's list older than this is not shown, in the page or in the menu
// brand: the pick; chip: the kind shown ('' all, 'away' the postponed and removed); all: every action listed; st: idle / loading / ready / failed;
// R, H: the rows and what they were read from (null: to be read again); T: the list as last built; N: what is ready in it (tdyCount); saved: the
// day's list as kept
const TDY = { brand: 'ALL', chip: '', all: false, st: 'idle', err: '', p: null, R: null, H: null, T: null, N: null, saved: null, savedP: null, saveT: 0, drawT: 0, dlg: null, wired: false };
const tdyBrands = () => (TDY.brand === 'ALL' ? ['SP', 'CPC'] : [TDY.brand]);
const tdyOpen = () => !!$('paneToday') && !$('paneToday').classList.contains('hide');
const TDY_IC = {
  pause: '<path d="M9 5v14M15 5v14"/>', down: '<path d="M12 5v14M6 13l6 6 6-6"/>', up: '<path d="M12 19V5M6 11l6-6 6 6"/>', play: '<path d="m8 5 11 7-11 7Z"/>',
  join: '<path d="M6 4v4a6 6 0 0 0 6 6v6M18 4v4a6 6 0 0 1-6 6"/>', find: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.3-4.3M8.5 11l1.8 1.8 3.2-3.4"/>',
  word: '<path d="M4 7h16M4 12h9M4 17h5M16 14l5 5M21 14l-5 5"/>', box: '<path d="m12 3 8 4.5v9L12 21l-8-4.5v-9Z"/><path d="m4 7.5 8 4.5 8-4.5M12 12v9"/>',
  fix: '<path d="M4 20h16M14.5 4.5l4 4L9 18H5v-4Z"/>', all: '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>',
};
const tdyIc = k => `<svg viewBox="0 0 24 24" aria-hidden="true">${TDY_IC[k] || TDY_IC.all}</svg>`;

/* ---------- loading ---------- */
function ensureToday() {
  tdyWire();
  adsKit(() => applyBrandPicker('tdyBrand'));
  if (TDY_F) TDY_F.read();
  // the campaign figures and the checks are the Overview's: while it has not been opened, its hidden page is not drawn from them
  if ($('paneTrends').classList.contains('hide')) { adsLeft.on = adsLeft.on || {}; adsLeft.on.trends = true; }
  renderToday();
  tdyLoad();
}
// Everything the list is made of, once a visit; a failure is never kept (the next opening, or "Try again", reads again).
function tdyLoad() {
  if (TDY.p) return TDY.p;
  if (TDY.st === 'ready' && ST.loaded && ST.extra) return Promise.resolve();
  if (TDY.st !== 'ready') TDY.st = 'loading';
  TDY.p = (async () => {
    const early = () => { if (TDY.st === 'loading') renderToday(); };
    Promise.all([tdySavedLoad(), atgLoad()]).then(early);
    if (typeof niteLoad === 'function') { Promise.all([niteLoad('today'), atgLoad()]).then(early); await niteAhead(); }
    await Promise.all([staLoadSure(), staPlcLoad().catch(() => { /* no placement actions */ }), mkLoad()]);
    if (!staHave()) throw new Error(ST.loadErr || 'the search terms could not be read');
    await ADSX.campsIn();
    await ADSH.checksIn();
    // nothing read at all is not "nothing to do"
    const H = ADSH.read(tdyBrands());
    if (H.st !== 'ready' || (H.list.every(f => f.st === 'na' || f.st === 'note') && !staModel('ALL', '30').rows.length)) throw new Error(H.err || (H.list.find(f => f.why) || {}).why || 'the ad figures could not be read');
    TDY.st = 'ready';
    TDY.err = '';
  })().catch(e => { TDY.st = 'failed'; TDY.err = String((e && e.message) || e); }).finally(() => { TDY.p = null; tdyAfterChange(); });
  renderToday();
  return TDY.p;
}
// Newer rows to read (a source landed, the review list or the lists changed): drawn again, once for several at a time.
function tdyAfterChange() {
  TDY.R = null;
  if (!tdyOpen()) return;
  clearTimeout(TDY.drawT);
  TDY.drawT = setTimeout(() => renderToday(), 60);
}
// The Recommendation's sources land one after the other (ads-health.js paint).
function tdyNews() { if (TDY.st === 'ready') tdyAfterChange(); }

/* ---------- the day's list, as kept for everybody ---------- */
function tdySavedLoad() {
  if (!TDY.savedP) TDY.savedP = getDoc(doc(db, TDY_DOC[0], TDY_DOC[1])).then(s => {
    const d = s.exists() ? s.data() : null;
    if (d && Array.isArray(d.list) && !(TDY.saved && TDY.saved.when >= (d.when || 0))) TDY.saved = d;
  }).catch(() => { /* no saved list: the page waits for the figures */ });
  return TDY.savedP;
}
// Was the kept list made with the targets saved now? One made before a target was changed (or before pages went by the target) may say raise
// where it no longer holds: only its count is used, until Today has made the list again.
// One judged by unit costs (u; the page made such lists until 24 Dec 2026, and a tab left open on it still may) says things this page does not.
const tdySavedNow = () => tdySavedOk() && TDY.saved.tg === atgKey() && TDY.saved.u === 0;
const tdySavedOk = () => !!TDY.saved && Date.now() - (TDY.saved.when || 0) < TDY_SAVED_H * 3600000;
// May this account read the FBA stock? (as ads-health.js asks before it reads it: the Listing Health or the Inventory Age right) A list made with it (s)
// names products out of stock and running low: one that may not read the stock does not open on it. Its own list has no stock checks (24 Dec 2026).
const tdyStock = () => !!ME && (!!ME.admin || ['health', 'age'].some(t => (ME.tabs || []).includes(t)));
// The list to open on for a brand pick, or null: the one kept above (both brands only) or the night's (night-list.js), whichever is newer. One made
// from the same reports with more checks missing (an account that may not read the stock) does not stand before the fuller one.
// any: whatever targets it was made with (the menu's count).
function tdyKept(pick, any) {
  const own = pick === 'ALL' && (any ? tdySavedOk() : tdySavedNow() && (TDY.saved.s === 0 || tdyStock())) ? TDY.saved : null, night = typeof niteToday === 'function' ? niteToday(pick, any) : null;
  if (!own || !night) return own || night;
  return (own.data === night.data && (own.na || 0) > night.na) || night.when >= own.when ? night : own;
}
// Kept again when what it says has changed. Only the list of both brands, by an account that sees both, with every source in.
function tdyKeep() {
  const T = TDY.T, H = TDY.H;
  if (!T || !tdyCounted(T) || TDY.st !== 'ready' || TDY.brand !== 'ALL' || H.wait || H.gone.length === 2 || ((adsKit(() => adBrands()) || []).length < 2)) return;
  const list = tdyBrief(T), stake = Math.round(T.stake), day = sdToday(), na = H.na.length;
  // on the same day, a list with more checks missing (an account that may not read the stock, a read that failed) never replaces a fuller one
  if (TDY.saved && TDY.saved.day === day && (TDY.saved.na || 0) < na) return;
  if (typeof STS !== 'undefined' && STS.where !== 'fs') return;      // the saved targets could not be read: this list may be judged by the wrong ones
  const sig = x => JSON.stringify([x.day, x.data, x.stake, x.tg || '', x.u || 0, x.s == null ? '' : x.s, x.list]);
  const next = { when: Date.now(), day, by: mkWho(), data: H.at || '', tg: atgKey(), from: H.win ? H.win.from : '', to: H.win ? H.win.to : '', na, u: 0, s: ADSH.stockReady(), stake, list };
  if (TDY.saved && sig(TDY.saved) === sig(next)) return;
  clearTimeout(TDY.saveT);
  TDY.saveT = setTimeout(() => {
    TDY.saved = next;
    setDoc(doc(db, TDY_DOC[0], TDY_DOC[1]), JSON.parse(JSON.stringify(next))).catch(() => { /* not kept: the next visit tries again */ });
    tdyBadge();
  }, 2500);
}
// The count beside Today in the menu: the list on screen, else the kept one less what was put away since.
function tdyBadge() {
  const el = $('tabToday');
  if (!el || typeof sbBadge !== 'function') return;
  const bs = adsKit(() => adBrands()) || [], mine = bs.length === 1 ? bs[0] : 'ALL', live = TDY.T && TDY.st === 'ready' && (TDY.brand === 'ALL' || TDY.brand === mine);
  const kept = live ? null : tdyKept(mine, true) || (tdySavedOk() ? TDY.saved : null);
  const n = live ? TDY.T.list.length : kept ? tdyBriefLeft(kept.list, kept.when, mkOf).length : 0;
  const when = live ? 'now' : kept ? mkDay(kept.when) + ', ' + new Date(kept.when).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '';
  sbBadge(el, n, `${n} thing${n === 1 ? '' : 's'} to do in the ads (${when})`);
}
// Once after sign-in, when the screen that opened has its own figures: the menu's count. Three small reads, never waited for.
(() => {
  if (typeof window === 'undefined' || typeof setInterval !== 'function') return;
  let n = 0;
  const t = setInterval(() => {
    let ok = false;
    try { ok = TAB_OK('today'); } catch (e) { ok = false; }
    if (!ok && ++n < 400) return;
    clearInterval(t);
    if (!ok) return;
    adsSettled().then(() => new Promise(r => setTimeout(r, 1500))).then(() => Promise.all([tdySavedLoad(), mkLoad(), typeof niteSoon === 'function' ? niteSoon('today', tdyBadge) : null])).then(tdyBadge, () => { /* no count */ });
  }, 1500);
  if (t && typeof t.unref === 'function') t.unref();
})();

// Would this take a search or keyword over its brand's own target? A bid goes up only from three quarters of it (atgOverOwn); one to add as its
// own keyword (scaleKind exact, asinT) only when it is not above it already.
const tdyOverTgt = r => (/^(exact|asinT)$/.test(r.scaleKind || '') ? atgOf(r.brand).set && atgIs(r.acos, atgOf(r.brand)) === 'high' : atgOverOwn(r.acos, r.brand));
/* ---------- the rows: every page's own suggestions, in one shape (today-calc.js) ---------- */
// What the rows were judged by, Lists & settings as they stand: a target changed elsewhere, on another Advertising page or in Settings, while
// this list was kept makes it out of date.
const tdyLists = () => (typeof STS !== 'undefined' ? `${STS.stamp || 0}|${atgKey()}` : '');
function tdyRead() {
  const lists = tdyLists();
  if (TDY.R && TDY.R.brand === TDY.brand && TDY.R.lists === lists) return TDY.R;
  const bs = tdyBrands(), H = ADSH.read(bs), R = tdyRowsOf(H.list), M = staModel('ALL', '30'), mine = x => bs.includes(x.brand);
  R.combine = M.groups.filter(mine).map(g => {
    const parts = g.paths.filter(r => r.role === 'other' && r.next).map(r => ({ v: r.excess || 0, r, at: [['st', r.key + '|down']] }));
    return { k: g.key, b: g.brand, v: parts.reduce((t, p) => t + p.v, 0), n: g.term, d: g, prov: g.provisional, parts };
  }).filter(r => r.parts.length);
  // Today never says raise above a brand's own target. Your own brand name's searches are held to a looser limit on Search Term Analysis
  // (STA.BRAND_TGT), so there one can be "worth scaling" above the target: it stays on that page.
  R.scale = M.rows.filter(r => mine(r) && r.cat === 'scale' && r.act && !tdyOverTgt(r)).map(r => ({ k: r.key, b: r.brand, v: r.s, n: r.term, d: r, at: [['st', r.key + '|up']] }));
  adsKit(() => {
    if (!TDY.V || TDY.V.M !== M) TDY.V = { M, sig: '', f: null, on: false, byKey: new Map(), rows: M.rows, tgRows: M.tgRows, tgAll: M.tgAll, words: M.words, gx: M.grams || {} };
    R.words = ngBuild(M, TDY.V).views[1].filter(g => mine(g) && !g.protect && ngCls(g, NG.MIN_CLICKS) === 'waste')
      .map(g => ({ k: g.key, b: g.brand, v: g.sp, n: g.term, d: g, at: [['st', g.key + '|down']] }));
  });
  adsKit(() => {
    const P = plxModel({ brand: TDY.brand }).rowsAll.filter(r => r.can);
    const row = (r, v) => ({ k: r.key, b: r.brand, v, n: `${r.cn} · ${r.name}`, d: r });
    // the part above break-even; all of its spend when it had no order (or no break-even is known)
    R.plcDown = P.filter(r => r.dec === 'lower').map(r => row(r, r.s > 0 && r.camp.be != null ? Math.max(0, r.sp - r.s * r.camp.be / 100) : r.sp));
    R.plcUp = P.filter(r => r.dec === 'raise').map(r => row(r, r.s));
  });
  R.brand = TDY.brand;
  R.lists = lists;
  // brands with no campaign figures in last night's run: said on the page
  H.gone = H.st === 'ready' ? bs.filter(b => !(((H.c.ag || {})[b] || {}).rows || []).length) : [];
  H.wait = H.st !== 'ready' || H.list.some(f => f.st === 'wait');
  // the checks that could not run (a source this account may not read, or that failed), each reason once: said on the page
  H.na = H.list.filter(f => f.st === 'na');
  TDY.H = H;
  return (TDY.R = R);
}
// The ACoS range the rows of some brands were judged by, in words (atgWords); each: "Ridhi 16%, Cotton Print Club 20%", '' without a target.
const tdyWords = bs => Object.assign(atgWords(bs), { each: bs.length === 1 && atgOf(bs[0]).set ? atgOf(bs[0]).high + '%' : atgEach(bs) });
// An action's line under its title, where its tags are not shown: also says when units in FC transfer are not known (today-calc.js).
const tdySub = a => a.K.s + ((a.tags || []).some(t => t[0] === TDY_NOFC) ? ', FC transfer not known' : '');
const tdyMake = () => tdyCountsOn(Object.assign(tdyBuild(tdyRead(), { words: tdyWords, mark: mkOf, hash: mkHash, money: { words: rows => ngDistinct(rows.map(r => r.d)).sp } }), { lists: tdyLists() }));
// The list of this visit for another page (the Overview's Actions at a Glance), worked out again when the lists changed since; null: none yet.
function tdyListOf(pick) {
  if (!TDY.T || TDY.st !== 'ready' || TDY.brand !== pick) return null;
  if (TDY.T.lists !== tdyLists()) { TDY.T = tdyMake(); tdyBadge(); }
  return TDY.T;
}

/* ---------- what is ready ----------
 * TDY.N: { R, sig: the rows, the review list and the marks it was counted with, by: Map(action → { c, by: one for each brand } or null: it could
 * not be counted), p: being counted, tries }. Each action with c (tdyCountOf), and was: what the kept list said, until then. */
const tdyCountSig = () => [ST_RL.stamp, MK.m.size, [...MK.m.values()].reduce((t, x) => Math.max(t, x[1] || 0), 0), sdToday()].join('|');
const tdyCounted = T => T.list.every(a => !a.K.file || a.c !== undefined);
function tdyCountsOn(T) {
  const sig = tdyCountSig();
  if (!TDY.N || TDY.N.R !== TDY.R || TDY.N.sig !== sig) TDY.N = { R: TDY.R, sig, by: new Map(), p: null, tries: 0 };
  T.list.forEach(a => {
    const x = TDY.N.by.get(a.id);
    a.c = x && x.c;
    if (a.by) a.by.forEach((y, i) => { y.c = x && x.by[i]; });
  });
  return T;
}
/* Counts what is not counted yet, by the window's own code. on: () => is it still wanted? It then works a few milliseconds at a time, so that the page
 * stays free, and stops as soon as it is not; without it (the server, a test) in one go. told(a): after each action. → true when all is counted. */
const TDY_STOP = {};
async function tdyCount(T, on, told) {
  const N = TDY.N, M = staModel('ALL', '30');
  let t = 0;
  const rest = !on ? null : async () => {
    if (performance.now() - t < 10 && t) return;
    await new Promise(r => setTimeout(r, 0));
    if (!on() || STM !== M) throw TDY_STOP;        // (another page asked for other figures meanwhile)
    t = performance.now();
  };
  for (const a of T.list) {
    if (!a.K.file || N.by.has(a.id)) continue;
    let x = null;
    try {
      const C = await tdyChanges(Object.assign({}, a, { rest }));
      // (jobs: the bids and pauses themselves, for the lines of the biggest keywords, today-jobs.js)
      x = { c: tdyCountOf(a, C), by: a.by ? a.by.map(y => tdyCountOf(a, C, y.b)) : null, jobs: C.go.map(y => y.it).filter(it => it.kind === 'bid' || it.kind === 'pause') };
    } catch (e) {
      if (e === TDY_STOP) return false;
      console.warn('[today] not counted:', a.id, e);
    }
    if (on && !on()) return false;
    N.by.set(a.id, x);
    if (told) told(a.id);
  }
  tdyCountsOn(T);
  return true;
}
// After the list is on the page: each card says what is ready as soon as it is counted, where it stands (nothing is drawn anew under a finger).
function tdyCountSoon() {
  const N = TDY.N;
  if (!TDY.T || N.p || tdyCounted(TDY.T)) return;
  N.p = new Promise(r => setTimeout(r, 0)).then(() => (TDY.N === N && tdyOpen() ? tdyCount(TDY.T, () => TDY.N === N && tdyOpen(), tdyCountPaint) : false)).catch(() => false).then(all => {
    N.p = null;
    if (!tdyOpen()) return;                        // (the next opening goes on with it)
    if (TDY.N === N && all) { tdyCountsOn(TDY.T); tdyKeep(); tdyJobsOn(); return; }
    // stopped on the way, the page still open: again; after a few times what is not counted stays as it was before there was a count
    if (TDY.N.tries++ < 5) { tdyCountSoon(); return; }
    TDY.T.list.filter(a => a.K.file && !TDY.N.by.has(a.id)).forEach(a => { TDY.N.by.set(a.id, null); tdyCountPaint(a.id); });
    tdyJobsOn();
  });
}
// The biggest keywords, under the actions, once these are counted (today-jobs.js).
const tdyJobsOn = () => { if (typeof tdjPaint === 'function') adsKit(() => tdjPaint()); };
function tdyCountPaint(id) {
  tdyCountsOn(TDY.T);
  const a = TDY.T.list.find(x => x.id === id), el = $('tdyMain').querySelector(`[data-tdy="${id}"]`);
  if (!a || !el) return;
  const say = (s, t) => { const x = el.querySelector(s); if (x && x.textContent !== t) x.textContent = t; };
  say('.tdy-name', tdyHead(a.K, a.n, tdyReadyOf(a)));
  say('.tdy-left', tdyLeftTxt(a));
  say('.tdy-l', tdyMoneyL(a.K, a.n, tdyReadyOf(a)));
  const hand = el.querySelector('[data-tdyhand]');
  if (hand) hand.classList.toggle('hide', !tdyCanHand(a));
  const go = el.querySelector('.tdy-go'), add = go && go.dataset.tdyadd && a.K.file;
  if (!go || !!add === tdyCanAdd(a)) return;
  const had = document.activeElement === go;
  go.outerHTML = tdyGoBtn(a, true);
  if (had) el.querySelector('.tdy-go').focus({ preventScroll: true });
}
const tdyReadyOf = a => a.c || (a.c === undefined ? a.was : null) || null;
const tdyCanAdd = a => { const c = tdyReadyOf(a); return !!a.K.file && !(c && !c.n); };
// The small line of an action: what is left out; before it is counted, that it is being counted.
const tdyLeftTxt = a => (!a.K.file ? '' : tdyReadyOf(a) ? tdyLeftOut(a.K, tdyReadyOf(a)) : a.c === undefined ? 'Counting what is ready…' : '');

/* ---------- drawing ---------- */
function tdyScreen() {
  staLoadScreen('today');
}
function renderToday() {
  if (!tdyOpen()) return;
  TDY.brand = $('tdyBrand').value || 'ALL';
  if (TDY_F) TDY_F.write();
  adsAsOfPaint('tdyAsOf', tdyBrands(), TDY.brand);
  tdyFileBtn();
  const main = $('tdyMain');
  const kept = TDY.st === 'loading' && atgReady() ? tdyKept(TDY.brand) : null;
  if (TDY.st === 'failed') {
    adsLoadOff('today');
    main.innerHTML = pkError({ title: 'Could not make today\'s list', why: TDY.err.replace(/\.?$/, '.'), retry: 'data-tdyretry="1"' });
    return;
  }
  if (TDY.st !== 'ready' && !kept) { main.innerHTML = ''; tdyScreen(); return; }
  let T, list;
  if (kept) {
    // the day's list as it was kept, while the figures behind it are read: to look at, its buttons come a moment later
    list = tdyBriefLeft(kept.list, kept.when, mkOf).map(x => ({ id: x.i, K: TDY_KINDS[x.i], g: TDY_KINDS[x.i].g, n: x.n, v: x.v, brands: String(x.b || '').split(','), title: TDY_KINDS[x.i].t(x.n), was: tdyCountIn(x.c),
      tags: x.t ? String(x.t).split('|').map(t => t.split('~')) : [], rows: [] }));
    // soon: the money is left out until the figures are in (something that adds to it was put away since), and the list will have some: its place is
    // kept in the headline, so that on a phone, where it stands on a line of its own, no row moves when it comes
    const stake = tdyStakeLeft(kept, mkOf);
    T = { list, away: [], stake, soon: !(stake >= 1) && kept.stake >= 1 && list.some(a => a.K.stake && a.v >= 1) };
  } else {
    const last = TDY.T ? TDY.T.list : [];
    T = TDY.T = tdyMake();
    list = T.list;
    // until they are counted (again): what the page last said of the same action, else what the kept list says of the same figures, so that no row
    // moves under a finger
    const old = tdyCounted(T) ? null : tdyKept(TDY.brand);
    if (old && old.data === (TDY.H.at || '')) tdyBriefLeft(old.list, old.when, mkOf).forEach(x => { const a = list.find(y => y.id === x.i && y.n === x.n); if (a) a.was = tdyCountIn(x.c); });
    last.forEach(x => { const a = tdyReadyOf(x) && list.find(y => y.id === x.id && y.n === x.n && y.brands.join() === x.brands.join()); if (a) a.was = tdyReadyOf(x); });
  }
  adsLoadOff('today');
  if (typeof niteHold === 'function') niteHold(main);
  main.innerHTML = tdyHtml(T, !kept, kept ? `Reading last night's figures… This is the list of ${mkDay(kept.when)}, ${new Date(kept.when).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}.` : '');
  tdyBadge();
  if (kept) return;
  tdyKeep();
  tdyJobsOn();
  tdyCountSoon();
}
// The whole page under its bar. live: the figures are in, so the buttons work. said: until then, of when the list is; it stands where the target
// line comes after it, so that no row moves under a finger.
function tdyHtml(T, live, said) {
  const n = T.list.length, count = g => T.list.filter(a => a.g === g).length;
  if (TDY.chip && TDY.chip !== 'away' && !count(TDY.chip)) TDY.chip = '';
  const why = pkWhyI('tdy-stake', tdyStakeWhy, 'How this money is added up');
  const money = n && T.stake >= 1 ? `<span class="tdy-st"> <i aria-hidden="true">·</i> <b>${staMoney0(T.stake)}</b> at stake</span>`
    : n && T.soon ? '<span class="tdy-st tdy-soon" title="The money at stake comes with the figures"> <i aria-hidden="true">·</i> <b aria-hidden="true">…</b> at stake</span>' : '';
  const head = `<div class="tdy-head"><h2 class="tdy-big">${n ? `<span data-tdyn="${n}">${tdyN(n, 'thing')}</span> to do` : 'Nothing to do'}${money}</h2>${n && T.stake >= 1 ? why : ''}</div>`;
  const chip = (k, t, c, ic) => `<button type="button" class="tdy-chip${TDY.chip === k ? ' on' : ''}" data-tdychip="${k}" aria-pressed="${TDY.chip === k}"${c || TDY.chip === k || k === 'away' || !k ? '' : ' disabled'}><span class="tdy-hex">${tdyIc(ic)}</span>${t}<b>${staInt(c)}</b></button>`;
  const chips = `<div class="tdy-chips" role="group" aria-label="Show">${chip('', 'All', n, 'all')}${TDY_GROUPS.map(([g, t]) => chip(g, t, count(g), { down: 'down', up: 'up', join: 'join' }[g])).join('')}${chip('away', 'Postponed', T.away.length, 'pause')}</div>`;
  const H = TDY.H, gone = live && H && H.gone.length ? H.gone : [];
  // no figures at all is not "nothing to do"
  if (!n && !T.away.length && gone.length === tdyBrands().length) return pkEmpty({ title: 'No ad figures to go by', why: `Last night's run has none for ${gone.map(staBrandName).join(' and ')}. The list comes back with the next run.` });
  const note = gone.length ? `<div class="sta-tgtwarn tdy-note" role="note"><b>${gone.map(staBrandName).join(' and ')}</b>: no ad figures in last night's run, so most of ${gone.length === 1 ? 'its' : 'their'} suggestions are missing here.</div>` : '';
  const na = live && H && !gone.length ? [...new Set(H.na.map(f => f.why))] : [];
  const foot = na.length ? `<p class="tdy-na">${tdyN(H.na.length, 'check')} could not run, so something may be missing here: ${na.map(staEsc).join('; ')}.</p>` : '';
  const tgt = live ? `<p class="atg-line">${atgLine(tdyBrands())}</p>` : `<p class="atg-line tdy-wait" role="status">${staEsc(said)}</p>`, wait = live ? '' : tgt;
  if (TDY.chip === 'away') return head + wait + chips + note + tdyAwayHtml(T);
  const list = TDY.chip ? T.list.filter(a => a.g === TDY.chip) : T.list;
  if (!list.length) {
    return head + wait + chips + note + pkEmpty({ title: T.away.length ? 'Everything is postponed or removed' : 'Nothing to do today', why: T.away.length ? 'Look under Postponed to bring something back.' : 'No page of Advertising has a suggestion for these brands right now.' }) + foot;
  }
  const show = TDY.all ? list.length : TDY_SHOW, cards = list.slice(0, TDY_FIRST), rows = list.slice(TDY_FIRST, Math.max(show, TDY_FIRST));
  const seen = cards.length + rows.length, left = list.length - seen;
  return head + tgt + chips + note + `<div class="tdy-sec"><h3>Fix these first</h3><small>30 days, most money first</small></div>${list.some(a => a.K.file) ? tdyLock() : ''}`
    + `<div class="tdy-cards">${cards.map(a => tdyCard(a, live)).join('')}</div>`
    + (list.length > TDY_FIRST ? `<div class="card tdy-rows">${rows.map(a => tdyRow(a, live)).join('')}<div class="tdy-more"><span>${staInt(seen)} of ${staInt(list.length)}</span>`
      + (left ? `<button type="button" class="tdy-link" data-tdyall="1">Show ${staInt(left)} more</button>` : list.length > TDY_SHOW ? '<button type="button" class="tdy-link" data-tdyall="0">Show fewer</button>' : '') + '</div></div>' : '')
    + (live && (!TDY.chip || TDY.chip === 'down') ? '<div id="tdyJobs"></div>' : '') + foot;
}
const tdyMoney = a => (a.v >= 0.5 ? staMoney0(a.v) : '');
// The locked "Apply to Amazon" of a list, once over it (each line has its own Add to bulk file).
const tdyLock = () => `<div class="tdy-lock">${adsKit(() => pkLockSet('Use Add to bulk file for now.', ' sm'))}</div>`;
const tdyInFile = id => ST_RL.items.filter(x => x.tdy === id && x.status === 'approved').length;
// The buttons of an action: its main one (Add to bulk file, or Open when it has none or none is ready), Done, Postpone, Remove.
function tdyBtns(a, live) {
  const d = live ? '' : ' disabled', nm = staEsc(a.title);
  return `<div class="tdy-btns">${tdyGoBtn(a, live)}${tdyHandable(a) ? `<button type="button" class="tdy-soft${tdyCanHand(a) ? '' : ' hide'}" data-tdyhand="${a.id}"${d} title="Changed it in Amazon yourself? Tick what you did, and Sellora follows it" aria-label="Done: tick what you changed in Amazon yourself. ${nm}">Done</button>` : ''}`
    + `<button type="button" class="tdy-soft" data-tdyoff="snooze" data-id="${a.id}"${d} title="Leaves this list until the day you pick" aria-label="Postpone this suggestion: ${nm}">Postpone</button>`
    + `<button type="button" class="tdy-soft" data-tdyoff="dismiss" data-id="${a.id}"${d} title="Only leaves this list, until it has something new. Nothing is deleted at Amazon" aria-label="Remove this suggestion: ${nm}">Remove</button></div>`;
}
// (named by what was found, as Postpone and Remove are: those stand for all of it)
function tdyGoBtn(a, live) {
  const d = live ? '' : ' disabled', nm = staEsc(a.title);
  const [tab, q] = a.K.go(TDY.brand === 'ALL' ? '' : TDY.brand), can = adsKit(() => TAB_OK(tab));
  return tdyCanAdd(a) ? `<button type="button" class="tdy-go" data-tdyadd="${a.id}"${d} aria-label="Add to bulk file: ${nm}">Add to bulk file</button>`
    : can ? `<a class="tdy-go" href="${staEsc(pkHref(tab, q))}" data-tdygo="${a.id}" aria-label="Open: ${nm}">Open</a>` : `<button type="button" class="tdy-go" data-tdyadd="${a.id}"${d} aria-label="See: ${nm}">See them</button>`;
}
const tdyHandable = a => !!(a.K.file || a.K.hand);
const tdyCanHand = a => { const c = tdyReadyOf(a); return !!a.K.hand || (!!a.K.file && !(c && !c.n && !c.h)); };
// Ticked as done by hand and not in Amazon's record yet.
const tdyHandN = id => ST_RL.items.filter(x => x.tdy === id && x.hand && x.status === 'exported').length;
const tdyHandTag = a => { const n = tdyHandN(a.id); return n ? `<span class="tdy-tag is-ok" title="Sellora looks for ${n === 1 ? 'it' : 'them'} in Amazon's record, which it reads every day">${staInt(n)} done by hand</span>` : ''; };
const tdyFileTag = a => { const n = tdyInFile(a.id); return n ? `<button type="button" class="tdy-tag is-ok" data-tdyfile="1" title="Open the bulk file">${staInt(n)} in the bulk file</button>` : ''; };
const tdyOnWay = a => tdyFileTag(a) + tdyHandTag(a);
const tdyTags = a => a.tags.map(([t, k]) => `<span class="tdy-tag${k ? ' is-' + staEsc(k) : ''}">${staEsc(t)}</span>`).join('') + tdyOnWay(a);
const tdyTitle = (a, live) => (live ? `<button type="button" class="tdy-name" data-tdyadd="${a.id}" title="See what is behind it">${staEsc(tdyHead(a.K, a.n, tdyReadyOf(a)))}</button>` : `<span class="tdy-name">${staEsc(tdyHead(a.K, a.n, tdyReadyOf(a)))}</span>`);
const tdyLeftHtml = a => (a.K.file ? `<p class="tdy-left">${staEsc(tdyLeftTxt(a))}</p>` : '');
const tdyMoneyHtml = a => `<small class="tdy-l">${staEsc(tdyMoneyL(a.K, a.n, tdyReadyOf(a)))}</small>`;
function tdyCard(a, live) {
  const m = tdyMoney(a), edge = a.K.hot ? ' is-hot' : a.g === 'up' ? ' is-up' : a.g === 'join' ? ' is-join' : '';
  return `<article class="card tdy-card${edge}" data-tdy="${a.id}"><div class="tdy-w"><span class="tdy-hex">${tdyIc(a.K.ic)}</span><b>${staEsc(a.K.w)}</b></div>`
    + `<h4>${tdyTitle(a, live)}</h4><div class="tdy-v is-${a.K.kind}">${m ? `<b>${m}</b> ${tdyMoneyHtml(a)}` : `<small>${staEsc(a.K.s)}</small>`}</div>`
    + tdyLeftHtml(a) + `<div class="tdy-tags">${tdyTags(a)}</div>${tdyBtns(a, live)}</article>`;
}
function tdyRow(a, live) {
  const m = tdyMoney(a);
  return `<div class="tdy-row" data-tdy="${a.id}"><span class="tdy-hex">${tdyIc(a.K.ic)}</span><div class="tdy-rt">${tdyTitle(a, live)}<small>${staEsc(tdySub(a))}</small>${tdyOnWay(a)}</div>${tdyLeftHtml(a)}`
    + `<div class="tdy-rv is-${a.K.kind}">${m ? `<b>${m}</b>${tdyMoneyHtml(a)}` : ''}</div>${tdyBtns(a, live)}</div>`;
}
// The Postponed chip: the actions put away, by brand, each with Undo.
function tdyAwayHtml(T) {
  if (!T.away.length) return pkEmpty({ title: 'Nothing is postponed or removed', why: 'An action you postpone or remove waits here, with an Undo.' });
  return `<div class="tdy-sec"><h3>Postponed and removed</h3><small>Postponed ones come back by themselves</small></div><div class="card tdy-rows">`
    + T.away.map(y => `<div class="tdy-row is-away"><span class="tdy-hex">${tdyIc(y.K.ic)}</span><div class="tdy-rt"><span class="tdy-name">${staEsc(y.title)}</span><small>${staEsc(staBrandName(y.b))} · ${staEsc(mkTxtWhy(y.x))}</small></div>`
      + `<div class="tdy-btns"><button type="button" class="tdy-soft" data-tdyundo="${staEsc(mkId('today', y.b + '|' + y.id))}">Undo</button></div></div>`).join('') + '</div>';
}
function tdyStakeWhy() {
  const T = TDY.T;
  if (!T) return '<p>The figures are still being read.</p>';
  const inn = T.list.filter(a => a.K.stake), out = T.list.filter(a => !a.K.stake && a.K.kind === 'waste');
  return pkWhyHtml(inn.map(a => [a.title, staMoney0(a.v), staEsc(a.K.l)]),
    `Together <b>${staMoney0(T.stake)}</b>, not their sum: a campaign that is in several of them is counted once, with its largest figure. It is the Overview's “Spend by Opportunity”${T.away.length ? ', less what you postponed or removed' : ''}.`
    + (out.length ? ` Not added in, because they look at the same spend again over other days: ${out.map(a => staEsc(a.title)).join(', ')}.` : ''));
}

/* ---------- an action's changes for the bulk file ----------
 * { go: [{ it: the review item, on }], no: [[why, how many]], per: Map(row → true: a change is ready for it, else why not), by: the items that only a
 * person can make in Amazon (a product ad to turn on, or one to pause whose Ad ID is not known: Done lists them), seen: tdyLately at that moment } — each made by the
 * page whose suggestion it is, with all of that page's checks (already waiting, changed lately, protected, the day's limit of negatives).
 * a.rest: waited for before each row (tdyCount). */
// The same change, whoever made its item: one bid or pause for each keyword, else its kind and place.
const tdyItemKey = it => (it.kind === 'bid' || it.kind === 'pause' ? 'p|' + it.pathKey : [it.kind, it.key || it.wkey, it.cid, it.ag, it.term].join('|'));
const TDY_AWAY = 'Its keyword was postponed or removed';
async function tdyChanges(a) {
  if (/^(scale|combine|burn)$/.test(a.id)) await staSellsIn();      // new keywords among them: each goes to a campaign that sells what it names
  if (/^(pause|oosSpend)$/.test(a.id)) await staPfWait();           // whole campaigns among them: each keeps its portfolio and end date
  const M = staModel('ALL', '30'), go = [], by = [], no = new Map(), have = new Set(), used = {}, seen = tdyLately();
  const per = new Map(), out = new Map();
  let at = null;           // the row at hand
  const skip = (w, n) => { if (!w) return; no.set(w, (no.get(w) || 0) + (n || 1)); if (at && !per.has(at)) per.set(at, w); };
  // the keyword of a bid or a pause, when it was postponed or removed (Search Term Analysis, or its line of the biggest keywords)
  const away = it => (it.kind === 'bid' || it.kind === 'pause') && !!staMarkOf(M.byKey.get('g' + String(it.pathKey || '').slice(1)));
  const put = items => items.filter(it => {
    const k = tdyItemKey(it);
    // (two rows with one change between them: ready for both, or for neither)
    if (away(it)) { skip(TDY_AWAY); return false; }
    if (have.has(k)) { if (at && per.get(at) !== true) per.set(at, out.get(k) || true); return false; }
    have.add(k);
    const b = staRlBulk(it);
    if (b.skip) { skip(b.skip); out.set(k, b.skip); if (b.hand) by.push(it); return false; }      // (hand: a whole campaign that the file can't take now, search-terms.js staCampRow)
    if (at) per.set(at, true);
    return go.push({ it, on: true });
  }).length > 0;
  const add = q => {
    if (!q || q.skip) return skip(({ 'no change': 'No change Sellora is sure of' })[(q || {}).skip] || (q || {}).skip || 'No change Sellora is sure of');
    const neg = q.items.find(it => it.kind === 'neg');
    if (neg) {
      if (staDayCount(neg.brand) + (used[neg.brand] || 0) >= STA.DAY_MAX) return skip(`Over the day's limit of ${STA.DAY_MAX} negatives for ${staBrandName(neg.brand)}: add them tomorrow`);
      used[neg.brand] = (used[neg.brand] || 0) + 1;
    }
    return put(q.items);
  };
  const cut = g => g.next === 'reduce' || g.next === 'pause';
  // the keywords and targets of some campaigns or products that Search Term Analysis would lower, pause or raise
  const each = async (rows, f) => { for (const r of rows) { if (a.rest) await a.rest(); at = r; f(r); } at = null; };
  const targets = (rows, inIt, want) => each(rows, r => {
    const mine = M.tgRows.filter(g => g.brand === r.b && want(g) && inIt(g, r) && !staMarkOf(g));
    // (one of its keywords has a change on its way: that is why, not that none is too expensive)
    const way = mine.length ? null : M.tgRows.find(g => g.brand === r.b && g.rl && inIt(g, r));
    if (way) skip(staRlWhy(way.rl));
    // (or the ones that are too expensive were put away)
    else if (!mine.length && M.tgRows.some(g => g.brand === r.b && want(g) && inIt(g, r))) skip(TDY_AWAY);
    else if (!mine.length) skip(staNoTgtBrands([r.b]).length ? `No target ACoS for ${staBrandName(r.b)}, so no bid can be judged: set it in Search Term Analysis, Lists and settings` : want === cut ? 'No keyword there is judged too expensive yet' : 'No bid there can go up yet');
    mine.forEach(g => add(staQuick(g, M)));
  });
  const inCamp = (g, r) => String(g.cid) === String(r.d.cid);
  if (a.id === 'lower') await targets(a.rows, inCamp, cut);
  else if (a.id === 'raise') await targets(a.rows, inCamp, g => g.next === 'raise' && !tdyOverTgt(g));
  else if (a.id === 'tacos') await targets(a.rows, (g, r) => ((g.ai && g.ai.asins) || []).some(x => String(x).toUpperCase() === String(r.d.a).toUpperCase()), cut);
  else if (a.id === 'burn') {
    await each(a.rows, r => {
      const x = M.byKey.get(r.k);
      if (!x) skip('Not in the 30 days with final figures that Search Term Analysis goes by');
      else if (!/^(neg|reduce|pause|iso)$/.test(x.next || '')) skip(x.rl || x.status === 'In review' ? staRlWhy(x.rl) : x.negated ? 'already negated' : 'Protected, or not sure yet: Search Term Analysis says why');
      else add(staQuick(x, M));
    });
  } else if (a.id === 'combine') await each(a.rows, r => r.parts.forEach(p => add(staQuick(p.r, M))));
  else if (a.id === 'scale') await each(a.rows, r => add(staQuick(r.d, M)));
  else if (a.id === 'words') await each(a.rows, r => { const q = ngQuick(r.d, used, NG.MIN_CLICKS); if (q.items) put(q.items); else skip(q.skip === 'no change' ? 'It sells somewhere: nothing to block' : q.skip); });
  else if (a.id === 'plcDown' || a.id === 'plcUp') await each(a.rows, r => put([plxItem(r.d)]));
  else if (a.id === 'pause') {
    await each(a.rows, r => {
      const open = staRlOpenWhy(x => x.key === 'stk:pause-cp:' + r.d.cid), cp = ((staEnt(r.b) || {}).cp || {})[r.d.cid];
      if (open) skip(open);
      // (this page's own list is the night's; Amazon's record is read twice a day)
      else if (cp && cp[1] && !/ENABLED/i.test(cp[1])) skip('Paused at Amazon since');
      else put([pkStateItem(r.b, { cid: r.d.cid, cn: r.n }, 'pause-cp', { reason: 'overview', why: `No order in 30 days on ${staInt(r.d.cl)} clicks, ${staMoney0(r.d.sp)} spent` })]);
    });
  } else if (a.id === 'oosSpend') await tdyOos(a, put, skip, per, by);
  else if (a.id === 'resume') {
    a.rows.forEach(r => skip(tdyAdItem(by, r.b, r.d, r.d, 'enable-ad', 'overview', `${(CP_STATE[r.d.st] || CP_STATE.a).t}. It sold at ${staPct(r.d.sp / r.d.s * 100)} ACoS, and there is stock`)));
  }
  return { go, no: [...no].sort((p, q) => q[1] - p[1]), per, by, seen };
}
// A product ad to pause or turn on in Amazon, by a person: into by. p: its product (sku, a), x: where (cid, ag, names, st: why it does not run). → why not, when a change of it is on its way.
function tdyAdItem(by, b, p, x, act, reason, why) {
  const E = staEnt(b) || {}, cid = String(x.cid || ''), ag = String(x.ag || ''), sku = p.sku || '';
  if (!cid || !ag) return 'Its ad group is not known';
  const open = staRlOpenWhy(y => y.brand === b && y.ag === ag && (y.stock || {}).act === act && (y.stock.sku || '') === sku);
  if (open) return open;
  const it = pkStateItem(b, { cid, ag, sku, asin: String(p.a || '').toUpperCase(), cn: x.cn || ((E.cp || {})[cid] || [cid])[0], agn: x.agn || ((E.ag || {})[ag] || [])[1] || '' }, act, { reason, card: act === 'pause-ad' ? 'oos' : 'back', why });
  // (what is paused can be the ad group or the campaign that it is in: that is what to turn on)
  if (act === 'enable-ad' && /^[gc]$/.test(x.st || '')) it.what = `Turn on the ${x.st === 'g' ? 'ad group' : 'campaign'} it is in${sku ? ' · ' + sku : ''}`;
  by.push(it);
  return '';
}
/* Products out of stock: a whole campaign in which every running ad is for a product with no stock — by Inventory Guard's own rules (inv-guard.js,
 * Campaign safety): the stock read in the last IG_STALE_H hours, its units in FC transfer known and none on the way back, never a launch campaign.
 * In a campaign that has other products too, only the ads of that product, one by one and by the same rules (26 Dec 2026). Amazon's file takes such an ad by
 * its Ad ID (ads/ad-ids.js); while Sellora has no list of them, those ads are left to a person, as before. (per: of each ad.) */
async function tdyOos(a, put, skip, per, by) {
  for (const b of a.brands) {
    const rows = a.rows.filter(r => r.b === b);
    let d = null;
    try { const s = await stockSnap(b); d = s.exists() ? s.data() : null; } catch (e) { d = null; }
    const at = d && d.at && d.at.toDate ? d.at.toDate() : null, m = (d && d.m) || {}, rsv = d && d.rsv;
    const old = !at || (Date.now() - at.getTime()) / 3600000 > IG_STALE_H;
    const cids = new Set(rows.flatMap(r => (r.d.ads || []).map(x => String(x.cid))).filter(Boolean)), whole = new Map();
    const empty = sku => sku in m && !(Number(m[sku]) > 0) && !((rsv[sku] || [])[0] > 0), E = staEnt(b);
    if (!old && rsv) cids.forEach(cid => {
      const ads = (((TDY.H.c.ag || {})[b] || {}).rows || []).filter(x => String(x.cid) === cid && x.st === 'E'), cp = E && E.cp ? E.cp[cid] : null;
      if (!ads.length || !ads.every(x => x.sku && empty(x.sku)) || !cp || !/ENABLED/i.test(cp[1] || '') || STA_LAUNCH.test(cp[0] || '')) return;
      const open = staRlOpenWhy(x => x.key === 'stk:pause-cp:' + cid);
      if (open) { skip(open); whole.set(cid, open); }
      else {
        const it = pkStateItem(b, { cid, cn: cp[0] }, 'pause-cp', { reason: 'stock', card: 'camp', why: 'Every product it advertises is out of stock' });
        whole.set(cid, put([it]) || staRlBulk(it).skip || '');
      }
    });
    const ads = rows.flatMap(r => r.d.ads || []), rest = ads.filter(x => !whole.has(String(x.cid))).length;
    if (rest && !old && rsv) await aidLoad();
    const one = rest && !old && rsv && aidPack(b);
    const why = old ? `The stock of ${staBrandName(b)} was read over ${IG_STALE_H} hours ago: refresh Listing Health first` : !rsv ? `The units in FC transfer of ${staBrandName(b)} are not known: check them first`
      : 'The campaign has other products in stock: pause only these ads, in Campaign Manager (Amazon\'s file needs an Ad ID for that, which Sellora does not have yet)';
    if (rest && !one) skip(why, rest);
    ads.forEach(x => per.set(x, whole.has(String(x.cid)) ? whole.get(String(x.cid)) || '' : why));
    // the other ads, one by one: into the file with their Ad ID, else paused by hand
    for (const r of rows) {
      for (const x of r.d.ads || []) {
        if (whole.has(String(x.cid))) continue;
        if (a.rest) await a.rest();
        const l = [], said = tdyAdItem(l, b, r.d, x, 'pause-ad', 'stock', 'Out of stock, and its ads still spend'), it = l[0];
        if (one) {
          const cp = E && E.cp ? E.cp[it ? it.cid : ''] : null, sku = r.d.sku;
          const no = said || staRlOpenWhy(y => y.key === 'stk:pause-cp:' + x.cid) || (!(sku in m) ? 'The stock of this SKU is not known' : !empty(sku) ? 'It has stock again, or units on their way back' : !cp ? 'Its campaign is not in Amazon\'s record'
            : !/ENABLED/i.test(cp[1] || '') ? 'Paused at Amazon since' : STA_LAUNCH.test(cp[0] || '') ? AID_LAUNCH : aidPut(it, true).stock.noId || '');
          if (no) skip(no);
          else if (put([it])) { per.set(x, true); continue; }
          per.set(x, no);
        }
        if (it) by.push(it);
      }
    }
  }
}

/* ---------- the dialog: what an action would change, and what is behind it ---------- */
const TDY_LIST = 400;     // changes listed one by one (more are said, and stay ticked)
// hand: opened to tick what was changed in Amazon (H: its own ticks, none at first; day: the one picked, of days (staHandDays); ids: what was saved).
// one: a line of the biggest keywords (today-jobs.js): its change alone, and nothing to work out.
async function tdyDlgOpen(id, from, hand, one) {
  const a = (TDY.T && TDY.T.list.find(x => x.id === id)) || (one && TDY_KINDS[id] ? { id, K: TDY_KINDS[id], n: 1, v: 0, rows: [], tags: [], brands: [one.g.brand], title: '' } : null);
  if (!a) return;
  const D = TDY.dlg = { a, one: one || null, from, c: tdyReadyOf(a), C: null, busy: false, done: '', hand: !!hand, own: !!hand, H: null, days: [], day: '', ids: [] };
  tdyDlgDraw();
  $('tdyDlg').classList.remove('hide');
  if (!a.K.file && !D.hand) { D.C = { go: [], no: [] }; tdyDlgDraw(); return; }
  await new Promise(r => setTimeout(r, 0));   // the dialog first, then the work
  let C;
  try { C = one ? { go: [{ it: tdjItem(one), on: true }], no: [], by: [] } : await tdyChanges(a); } catch (e) { C = { go: [], no: [], err: String((e && e.message) || e) }; }
  if (TDY.dlg !== D) return;
  D.C = C;
  D.H = C.go.map(x => x.it).concat(C.by || []).map((it, i, l) => ({ it, on: l.length === 1 }));
  D.days = staHandDays(D.H.map(x => x.it));
  if (C.per && a.K.file) D.c = tdyCountOf(a, C);
  tdyDlgDraw();
}
function tdyDlgClose() {
  const D = TDY.dlg;
  TDY.dlg = null;
  $('tdyDlg').classList.add('hide');
  if (D.one && tdjFocus(D.one.k, 'done')) return;
  const at = `#tdyMain [data-tdy="${D.a.id}"] `, b = D.from && D.from.isConnected ? D.from : document.querySelector(`#tdyMain [data-tdy${D.own ? 'hand' : 'add'}="${D.a.id}"]`);
  // (its button can be gone or hidden now: then the action's first one)
  try { (b && !b.classList.contains('hide') ? b : document.querySelector(at + 'button:not(.hide)')).focus(); } catch (e) { /* it left the list */ }
}
function tdyDlgDraw() {
  const D = TDY.dlg;
  if (!D) return;
  // drawn anew: the button in use keeps the focus, else the window does (✕), so the keyboard never falls out of it
  const el = $('tdyDlg'), act = document.activeElement, had = act && el.contains(act) ? [...(act.attributes || [])].find(x => /^data-tdy/.test(x.name)) : null;
  setTimeout(() => { try { if (!el.contains(document.activeElement)) ((had && el.querySelector(`[${had.name}="${had.value}"]:not([disabled])`)) || el.querySelector('.sta-x')).focus({ preventScroll: true }); } catch (e) { /* no focus in a test */ } }, 0);
  const a = D.a, C = D.C, all = C ? tdyTicks(D) : [], on = all.filter(x => x.on).length, rows = a.rows.slice(0, 300);
  const [tab, q] = a.K.go(TDY.brand === 'ALL' ? '' : TDY.brand), page = adsKit(() => TAB_OK(tab)) ? tab : '';
  const openBtn = page ? `<a class="ghost tdy-openp" href="${staEsc(pkHref(tab, q))}">Open ${staEsc(TAB_TITLE[tab].replace(/^Advertising · /, ''))}</a>` : '';
  const day = D.hand ? tdyDay(D) : null;      // (one before Amazon's record was read: a bid there is the new one)
  const line = (x, i) => `<tr><td class="rbq-ck"><input type="checkbox" class="sta-cb" data-tdytick="${i}"${x.on ? ' checked' : ''} aria-label="${staEsc(staKindName(x.it) + ' ' + (x.it.term || x.it.target || ''))}"></td>`
    + `<td><b>${staEsc(staKindName(x.it))}</b><small class="sta-s">${staEsc((day && (staHandSaid(x.it, day) || {}).what) || x.it.what || '')}</small></td><td>${staEsc(x.it.term || x.it.target || x.it.cn || '')}<small class="sta-s">${staEsc(staBrandName(x.it.brand) + ' · ' + ((x.it.dest && x.it.dest.cn) || x.it.cn || ''))}</small></td><td><small>${staEsc(x.it.why || '')}</small></td></tr>`;
  const table = t => `<h4 class="tdy-dh">${t} <span>${staInt(on)} of ${staInt(all.length)} ticked</span><button type="button" class="sta-linkbtn" data-tdytickall="1">${on === all.length ? 'Untick all' : 'Tick all'}</button></h4>`
    + `<div class="tdy-tw"><table class="xl tdy-tbl"><thead><tr><th class="rbq-ck"></th><th>Change</th><th>Where</th><th>Why</th></tr></thead><tbody>${all.slice(0, TDY_LIST).map(line).join('')}</tbody></table></div>`;
  const left = !C || !C.no.length ? '' : `<h4 class="tdy-dh">Left out</h4><ul class="tdy-no">${C.no.map(([w, n]) => `<li><b>${staInt(n)}</b> ${staEsc(w.charAt(0).toUpperCase() + w.slice(1))}</li>`).join('')}</ul>`;
  const file = !a.K.file && !D.hand ? '' : !C ? `<div class="tdy-wait">${pkLoading('Working out the changes…', 3)}</div>`
    : C.err ? `<p class="sta-bad">The changes could not be worked out: ${staEsc(C.err)}</p>`
    : D.hand ? (all.length ? tdyHandHead(D) + table('Changed in Amazon') + (all.length > TDY_LIST ? `<p class="sta-dash">${staInt(all.length - TDY_LIST)} more are not listed: mark these first.</p>` : '')
      : `<p class="tdy-none"><b>Nothing here to mark as done right now.</b></p>${left}`)
    : (all.length ? table('For the bulk file') + (all.length > TDY_LIST ? `<p class="sta-dash">${staInt(all.length - TDY_LIST)} more, ticked too: see them in the review list.</p>` : '')
      : '<p class="tdy-none"><b>Nothing here can go in the bulk file right now.</b></p>')
      + (D.H.length ? '<p class="tdy-swap">Changed some of these in Amazon yourself? <button type="button" class="sta-linkbtn" data-tdyswap="1"' + (D.busy ? ' disabled' : '') + '>Mark them as done</button></p>' : '') + left;
  const what = `<details class="tdy-behind"${a.K.file ? '' : ' open'}><summary>What is behind it: ${staEsc(a.title.charAt(0).toLowerCase() + a.title.slice(1))}</summary><div class="tdy-tw"><table class="xl tdy-tbl"><tbody>`
    + rows.map(r => `<tr><td>${staEsc(r.n || '')}<small class="sta-s">${staEsc(staBrandName(r.b))}</small></td><td class="num">${r.v >= 0.5 ? staMoney0(r.v) : r.days ? tdyN(r.days, 'day') + ' left' : ''}</td></tr>`).join('') + '</tbody></table></div>'
    + (a.rows.length > rows.length ? `<p class="sta-dash">${staInt(a.rows.length - rows.length)} more, smaller.</p>` : '') + '</details>';
  $('tdyDlg').innerHTML = '<div class="modalbox"><div class="sta-mh"><div>'
    + `<b id="tdyDlgT">${D.hand && !D.done ? 'What did you change in Amazon?' : staEsc(D.one ? tdjName(D.one.g) : tdyHead(a.K, a.n, D.c))}</b><small>${D.one ? staEsc(`${tdjName(D.one.g)} · ${staBrandName(D.one.g.brand)} · ${D.one.g.cn}`) : `${D.hand && !D.done ? staEsc(a.title) + ' · ' : ''}${staEsc(tdySub(a))}${tdyMoney(a) ? ' · ' + tdyMoney(a) + ' ' + staEsc(tdyMoneyL(a.K, a.n, D.c)) : ''}`}</small></div><button type="button" class="sta-x" data-tdyx="1" title="Close" aria-label="Close">✕</button></div>`
    + `<div class="sta-mb">${D.done ? `<p class="tdy-done" role="status">${D.done}</p>` : D.hand ? file : file + what}</div>`
    + `<div class="sta-mf"><small id="tdyDlgNote" role="status">${D.busy ? 'Saving…' : D.done ? '' : D.hand ? 'This changes nothing at Amazon.' : a.K.file ? 'Nothing changes at Amazon until you upload the file.' + adsKit(() => pkLockNew(pkLockNote(pkLockHere(), C && !all.length ? '' : 'Use Add to bulk file for now.'))) : ''}</small><div class="btns">${D.done && D.hand
      ? `${D.ids.length ? '<button type="button" class="ghost" data-tdyunmark="1">Undo</button>' : ''}<button type="button" class="ghost" data-tdyhist="1">See PPC History</button><button type="button" data-tdyx="1">Close</button>`
      : D.done ? `<button type="button" class="ghost" data-tdysnz="1">Postpone it for ${MK_DAYS} days</button><button type="button" data-tdyfile="1">See the bulk file</button>`
      : D.hand ? `<button type="button" class="ghost" ${D.own ? 'data-tdyx="1">Close' : `data-tdyswap="1"${D.busy ? ' disabled' : ''}>Back`}</button><button type="button" id="tdyDlgOk" data-tdymark="1"${on && !D.busy ? '' : ' disabled'}>Mark ${on ? staInt(on) + ' ' : ''}as done</button>`
      : `${openBtn}<button type="button" class="ghost" data-tdyx="1">Close</button>${a.K.file ? `${adsKit(() => pkLockNew(pkLockBtn()))}<button type="button" id="tdyDlgOk" data-tdyok="1"${on && !D.busy ? '' : ' disabled'}>Add ${staInt(on)} to bulk file</button>` : ''}`}</div></div></div>`;
}
// The changes on show: those for the file, or what was done by hand (at most as many as are listed: nobody ticks what they cannot see).
const tdyTicks = D => (D.hand ? (D.H || []).slice(0, TDY_LIST) : D.C.go);
const tdyDay = D => D.days.find(x => x.v === D.day) || D.days[0];
function tdyHandHead(D) {
  const at = tdyDay(D), days = D.days.map(x => `<option value="${x.v}"${x === at ? ' selected' : ''}>${staEsc(x.t)}</option>`);
  return `<p class="tdy-hand">Tick only what you changed in Amazon yourself. Sellora keeps your name and the day, then looks for each change in Amazon's record, which it reads every day.${D.H.some(x => /^(bid|plc)$/.test(x.it.kind)) ? ' A different amount from Sellora\'s is fine: the one Amazon shows is kept.' : ''}</p>`
    + `<label class="tdy-day">Changed on <select data-tdyday="1">${days.join('')}</select></label>${D.days.some(x => /b$/.test(x.v)) ? '<small class="tdy-dayn">The time is when Sellora last read Amazon\'s record.</small>' : ''}`;
}
// The bids, pauses and placements changed in the last STA.COOLDOWN days: the ids of their items.
const tdyLately = () => {
  const since = Date.now() - STA.COOLDOWN * 86400000, t = x => x.doneAt || x.appliedAt || x.exportedAt || 0;
  return new Set(ST_RL.items.filter(x => /^(bid|pause|plc)$/.test(x.kind) && /^(done|applied)$/.test(x.status) && t(x) > since).map(x => x.id));
};
// Of some changes, those that nobody put on the list, or ticked, since they were worked out: the others are left to them. (One ticked for a day before Amazon's
// record was read is done at once, so those of tdyLately count too, but for the ones that were there when the changes were worked out: seen.)
function tdyFree(items, seen) {
  const late = tdyLately(), taken = new Set(ST_RL.items.filter(x => STA_OPEN_ST.includes(x.status) || (late.has(x.id) && !(seen && seen.has(x.id)))).map(tdyItemKey));
  return items.filter(it => !taken.has(tdyItemKey(it)));
}
// What is said of the changes that tdyFree left out. (all: none is left)
const tdyLate = (n, all, nothing) => (!n ? '' : ` ${all ? nothing + ': ' : ''}${staInt(n)} ${n === 1 ? 'was' : 'were'} put on the review list, or marked as done, by somebody meanwhile.`);
/* The ticked changes, saved as made in Amazon by this person on the day picked (search-terms.js, DONE BY HAND). */
async function tdyMark() {
  const D = TDY.dlg, on = D && D.H ? tdyTicks(D).filter(x => x.on).map(x => x.it) : [];
  if (!on.length || D.busy) return;
  D.busy = true;
  tdyDlgDraw();
  try {
    await ppchNeedPerson();
    const free = tdyFree(on, D.C.seen), late = on.length - free.length;
    const h = staHandMake(tdyDay(D)), items = free.map(it => Object.assign({}, it, h.patch(it), { tdy: D.a.id, trail: (it.trail || []).concat([ppchEvent('by-hand')]) })), n = items.length, by = mkWho();
    for (let i = 0; i < n; i += 150) await staRlSaveMany(items.slice(i, i + 150));
    const said = items.filter(it => it.said).length, not = tdyLate(late, !n, 'Nothing was marked');
    D.ids = items.map(it => it.id);
    D.done = !n ? not.trim() : `<b>${staInt(n)} change${n === 1 ? '' : 's'} marked as done${by ? ' by ' + staEsc(by) : ''}, ${mkDay(h.at)}.</b> `
      + (said < n ? `Sellora now looks for ${n === 1 ? 'it' : 'them'} in Amazon's record, which it reads every day. If ${n === 1 ? 'it is' : 'one is'} not there after ${STA_HAND_DAYS} days, it is suggested again. ` : '')
      + `The result, 14 days before against 14 days after, comes on PPC History about three weeks after the change.${not}`;
  } catch (e) { pkMsg('Could not mark them: ' + saveErrWhy(e), true); }
  D.busy = false;
  STM = null;
  staRlBadge();
  tdyAfterChange();
  if (TDY.dlg === D) tdyDlgDraw();
}
async function tdyUnmark() {
  const D = TDY.dlg, ids = D ? D.ids : [];
  if (!ids.length || D.busy) return;
  D.busy = true;
  D.ids = [];
  tdyDlgDraw();
  const n = await staHandUndo(ids);
  D.busy = false;
  D.done = n ? `<b>Taken back: ${staInt(n)} change${n === 1 ? '' : 's'}.</b> ${n === 1 ? 'It is' : 'They are'} suggested again.` : 'Nothing was taken back: it was changed meanwhile.';
  tdyAfterChange();
  if (TDY.dlg === D) tdyDlgDraw();
}
/* Changes of an action, into the shared review list as approved by this person — the two steps every change has (added, approved). One
 * that clashes with a change already waiting there goes in unapproved, for a person to pick (the review list says why). → how many clash. (Who is at the page is asked first by the caller, then what somebody else did meanwhile: tdyFree.) */
async function tdySave(items, id) {
  const me = String(ME.email || ''), at = Date.now();
  let clash = 0;
  items.forEach(it => { it.tdy = id; it.status = 'approved'; it.approvedBy = me; it.approvedAt = at; });
  const was = ST_RL.items;
  try {
    ST_RL.items = items.concat(was);
    const map = staRlClashMap(STA_RL_CLASH_OPEN);
    items.forEach(it => { if ((map.get(it) || []).length) { it.status = 'review'; delete it.approvedBy; delete it.approvedAt; clash++; } });
  } finally { ST_RL.items = was; }
  items.forEach(it => { if (it.status === 'approved') it.trail = (it.trail || []).concat([ppchEvent('approved')]); });
  for (let i = 0; i < items.length; i += 150) await staRlSaveMany(items.slice(i, i + 150));
  return clash;
}
// The ticked ones of the window.
async function tdyAdd() {
  const D = TDY.dlg, on = D && D.C ? D.C.go.filter(x => x.on).map(x => x.it) : [];
  if (!on.length || D.busy) return;
  D.busy = true;
  tdyDlgDraw();
  try {
    await ppchNeedPerson();
    const items = tdyFree(on, D.C.seen), not = tdyLate(on.length - items.length, !items.length, 'Nothing was added');
    const clash = await tdySave(items, D.a.id), ok = items.length - clash;
    D.done = !items.length ? not.trim() : `<b>${staInt(ok)} change${ok === 1 ? '' : 's'} added to the bulk file.</b> ${ok ? 'Download it when you are ready, then upload it in Amazon\'s Campaign Manager.' : ''}`
      + (clash ? ` ${staInt(clash)} clash${clash === 1 ? 'es' : ''} with a change already waiting: ${clash === 1 ? 'it is' : 'they are'} in the review list for you to pick.` : '') + not;
  } catch (e) { D.C.err = ''; pkMsg('Could not add them: ' + saveErrWhy(e), true); }
  D.busy = false;
  STM = null;
  staRlBadge();
  tdyAfterChange();
  if (TDY.dlg === D) tdyDlgDraw();
}

/* ---------- the bulk file ---------- */
const tdyReady = () => ST_RL.items.filter(x => x && x.status === 'approved' && !staRlBulk(x).skip).length;
function tdyFileBtn() {
  const n = ST_RL.where ? tdyReady() : 0, b = $('tdyDl'), all = staRlCounts().all;
  $('tdyDlN').textContent = n;
  $('tdyDlN').classList.toggle('hide', !n);
  b.title = n ? `${n} approved change${n === 1 ? '' : 's'}, from every Advertising page: you see them before the file downloads` : 'Nothing in it yet: use “Add to bulk file” on an action';
  $('tdyRlN').textContent = all;
  $('tdyRlN').classList.toggle('hide', !all);
}
// The review list's own preview of the file: every approved change, one file per brand; Download is there.
async function tdyFile() {
  if (TDY.dlg) tdyDlgClose();
  await staRlOpen('all');
  ST_RL.preview = true;
  staRlDraw();
}

/* ---------- the buttons ---------- */
// Postpone or remove an action, once the day and the reason are given. from: the button pressed; none: for MK_DAYS days, at once.
function tdyOff(id, act, from) {
  const a = TDY.T && TDY.T.list.find(x => x.id === id);
  if (!a) return;
  const list = a.brands.map(b => {
    const mine = a.rows.filter(r => r.b === b);
    return { page: 'today', key: b + '|' + id, brand: b, label: a.K.t(mine.length), say: a.title, rows: act === 'dismiss' ? mine.map(r => mkHash(r.k)).join(',') : '' };
  });
  if (from) mkAsk(act, list, { from, note: 'It leaves this list until it has something new. Nothing is deleted at Amazon.' }); else mkPut(act, list);
}
const TDY_F = (typeof pkFilters === 'function') ? pkFilters('today', {
  form: { brand: 'tdyBrand' }, get: () => ({ show: TDY.chip }),
  set: o => { if (o.show === 'away' || TDY_GROUPS.some(g => g[0] === o.show)) TDY.chip = o.show; },
  def: { brand: 'ALL' }, redraw: () => renderToday(),
}) : null;
function tdyWire() {
  if (TDY.wired) return;
  TDY.wired = true;
  mkOn(() => { if (tdyOpen()) renderToday(); else tdyBadge(); });
  $('tdyBrand').addEventListener('change', () => { TDY.all = false; tdyAfterChange(); });
  $('tdyDl').addEventListener('click', tdyFile);
  $('tdyRlBtn').addEventListener('click', () => staRlOpen('all'));
  $('tdyMain').addEventListener('click', e => {
    const at = s => e.target.closest(s);
    let b;
    if ((b = at('[data-tdj]'))) tdjPress(b);
    else if ((b = at('[data-tdyoff]'))) tdyOff(b.dataset.id, b.dataset.tdyoff, b);
    else if ((b = at('[data-tdyhand]'))) tdyDlgOpen(b.dataset.tdyhand, b, true);
    else if ((b = at('[data-tdyadd]'))) tdyDlgOpen(b.dataset.tdyadd, b);
    else if ((b = at('[data-tdychip]'))) { TDY.chip = TDY.chip === b.dataset.tdychip ? '' : b.dataset.tdychip; TDY.all = false; renderToday(); tdyFocus(`[data-tdychip="${b.dataset.tdychip}"]`); }
    else if ((b = at('[data-tdyall]'))) { TDY.all = b.dataset.tdyall === '1'; renderToday(); tdyFocus('[data-tdyall]'); }
    else if ((b = at('[data-tdyundo]'))) mkUndo([b.dataset.tdyundo]);
    else if (at('[data-tdyfile]')) tdyFile();
    else if (at('[data-tdyretry]')) { TDY.st = 'idle'; tdyLoad(); }
  });
  const dlg = $('tdyDlg');
  dlg.addEventListener('click', e => {
    const at = s => e.target.closest(s);
    if (e.target === dlg || at('[data-tdyx]')) tdyDlgClose();
    else if (at('[data-tdyok]')) tdyAdd();
    else if (at('[data-tdymark]')) tdyMark();
    else if (at('[data-tdyunmark]')) tdyUnmark();
    else if (at('[data-tdyswap]') && !TDY.dlg.busy) { TDY.dlg.hand = !TDY.dlg.hand; tdyDlgDraw(); }
    else if (at('[data-tdyhist]')) { tdyDlgClose(); showTab('ppch'); }
    else if (at('[data-tdyfile]')) tdyFile();
    else if (at('[data-tdysnz]')) { const id = TDY.dlg.a.id; tdyDlgClose(); if (!TDY.T.list.some(a => a.id === id)) return; tdyOff(id, 'snooze'); }
    else if (at('[data-tdytickall]')) { const go = tdyTicks(TDY.dlg), on = !go.every(x => x.on); go.forEach(x => { x.on = on; }); tdyDlgDraw(); }
  });
  dlg.addEventListener('change', e => {
    const t = e.target.closest('[data-tdytick]'), d = t ? null : e.target.closest('[data-tdyday]');
    if (d) { TDY.dlg.day = d.value; tdyDlgDraw(); }
    if (!t) return;
    const go = tdyTicks(TDY.dlg), i = t.dataset.tdytick, sc = dlg.querySelector('.tdy-tw').scrollTop;
    go[i].on = t.checked;
    tdyDlgDraw();
    dlg.querySelector('.tdy-tw').scrollTop = sc;
    try { dlg.querySelector(`[data-tdytick="${i}"]`).focus({ preventScroll: true }); } catch (x) { /* no focus in a test */ }
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && TDY.dlg) tdyDlgClose(); });
}
// The page is drawn anew on every change: the button just used keeps the focus.
const tdyFocus = s => { try { $('tdyMain').querySelector(s).focus({ preventScroll: true }); } catch (e) { /* it is gone */ } };
adsKit(() => pkLayoutPaint($('paneToday')));   // its header and footer: the page kit filled the others' before this page had joined
