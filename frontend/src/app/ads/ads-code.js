/* ================= ADS · CODE: the Advertising pages bring part of their code when the first one opens (24 Dec 2026) =================
 * Screens: every page of the Advertising menu, and the pages of another menu that its heading names in data-ads (Inventory Guard,
 * under Inventory since 2 Jan 2027), on the first opening after the app has loaded. No other page.
 * WHY: all of Sellora is one page, and every screen's code came with it, so somebody who only works in Sales or Listing still
 * waited for Advertising's. Now the files named in src/app/LATER are not in the page: the build puts them in one file beside it
 * (public/sellora-later-<fingerprint>.js, scripts/later.js), and this file fetches and runs it the first time an Advertising
 * page is opened. After that everything is as before: nothing is fetched again while the tab stays open.
 *
 * HOW A PAGE WAITS: showTab (core/nav.js) marks the page and its menu as always, then asks adsCodeWait before it calls the
 * page's loader. UNTIL ITS CODE IS IN, AN ADVERTISING PAGE IS NOT OPEN: its pane is hidden again (the class every file asks
 * when it wants to know whether a page is on screen), and in its place stands the loading card with the page's own words
 * (ads/ads-loading.js adlCard). So nothing on the page can be pressed, no file that stays draws into it, and the layout
 * (runtime/ppc-layout.js) builds its bar when the page really opens. adsPageTurn (ads/ads-leave.js) opens nothing for it
 * and empties nothing of it. When the code is in, showTab runs once more for the page on screen: "the same screen drawn
 * again", which shows the pane and calls the loaders exactly as a first opening does.
 * The background work of a sign-in (adsSettled, ads/ads-loading.js) counts a page that waits for its code as busy.
 *
 * WHEN IT FAILS, the page says so and offers one button:
 *   - no answer from the server: "Try again" (nothing was run, so it is safe to ask again);
 *   - the file is another version's (a newer Sellora went live while this tab was open; the file's first line is its
 *     fingerprint): "Update now", the same words and the same reload as the bar of core/version-check.js;
 *   - the code stopped while it ran: "Reload Sellora". It is never run a second time in the same tab.
 *
 * With nothing in src/app/LATER the build adds no sxLater: adsCodeWait is always false and nothing here is ever fetched.
 * What showTab calls is made of function declarations only (no const they need): showTab runs once while the page is still
 * being set up (core/nav.js), before this file's own lines.
 * Reads one file of this site. Saves nothing.
 * Main functions: adsCodeWait (called by showTab), adsCodeWaits, adsCodeIn, adsCodeLoad. */

// What is known so far: st 'out' | 'loading' | 'in' | 'broken'; p: the one fetch; want: the page that waits; why: 'net' | 'old' | 'run';
// shown, el, failed: the page whose place this file's card has taken, the card, and whether it is the card that says why.
function adsCodeState() {
  return adsCodeState.s || (adsCodeState.s = { st: 'out', p: null, want: '', why: '', shown: '', el: null, failed: false });
}
// Is it an Advertising page? The menu's own list (core/nav.js NAV_GROUPS, read off the markup): a new page is in it by being in the menu.
// A page that stands in another menu but runs on Advertising's code is named on that menu's heading (data-ads="invguard").
function adsCodeTab(tab) {
  const named = g => ((g.head && g.head.dataset && g.head.dataset.ads) || '').split(',').includes(tab);
  try { return !!tab && NAV_GROUPS.some(g => (g.key === 'ads' ? g.tabs.includes(tab) : named(g))); } catch (e) { return false; }
}
// Is the code that comes later in the page? Also true when the build left nothing for later.
function adsCodeIn() {
  return typeof sxLater !== 'function' || adsCodeState().st === 'in';
}
// Does this page still wait for its code? (Asks only: nothing is started.)
function adsCodeWaits(tab) {
  return !adsCodeIn() && adsCodeTab(tab);
}

/** Fetch the later file and run it, once. The promise is kept when the code is in; it fails with the reason in adsCodeState().why. */
function adsCodeLoad() {
  const S = adsCodeState();
  if (adsCodeIn()) return Promise.resolve();
  if (S.p) return S.p;
  const L = sxLater();
  S.st = 'loading';
  S.why = '';
  S.p = Promise.resolve().then(() => fetch(L.file))
    .then(r => {
      if (r.status === 404) S.why = 'old';        // this version's file is gone: another version is live
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.text();
    })
    .then(code => {
      // The first line is the fingerprint of what is in the file. A server that answers every unknown address with the page
      // itself (ours does), or another version's file, never gets as far as being run.
      if (!String(code).startsWith(L.mark)) { S.why = 'old'; throw new Error('not this version\'s file'); }
      S.why = 'run';
      return sxLaterRun(code);
    })
    .then(() => { S.st = 'in'; S.why = ''; }, e => {
      if (S.why === 'run') S.st = 'broken';       // it ran part of the way: the promise stays failed, it is never run again
      else { S.st = 'out'; S.p = null; S.why = S.why || 'net'; }
      console.warn('[ads] the Advertising pages\' code did not load:', e);
      throw e;
    });
  return S.p;
}

/* ---------- what stands in the page's place meanwhile ---------- */
const ADC_FAIL = {
  net: ['Could not open this page.', 'Sellora could not load the Advertising pages. Check your connection, then try again.', 'Try again', 'again'],
  old: ['A new version of Sellora is ready.', 'This tab still has the older one. Update to open the Advertising pages.', 'Update now', 'reload'],
  run: ['Could not open this page.', 'The Advertising pages did not start. Reload Sellora to try again.', 'Reload Sellora', 'reload'],
};
// Whose code did not come, in words. A page that stands in another menu (data-ads on the menu's heading: Inventory Guard, in Inventory) is called by its
// own name: nobody there has an Advertising page open.
function adsCodeWords(tab, text) {
  let own = '';
  try { own = [...document.querySelectorAll('.navgrp[data-ads]')].some(h => h.dataset.ads.split(',').includes(tab)) ? TAB_TITLE[tab] || '' : ''; } catch (e) { own = ''; }
  return own ? text.replace(/the Advertising pages/i, own) : text;
}
// A page with no loading words of its own (ads/ads-loading.js ADL_TXT): these.
const ADC_WORDS = ['Opening this page', 'One moment, the Advertising pages are on their way', 'table'];
function adsCodePane(tab) { return tab ? $('pane' + capId(tab)) : null; }
// Take away the card this file put on screen. (The page's own pane is shown by showTab, when the page really opens.)
function adsCodeClear() {
  const S = adsCodeState();
  if (S.el) S.el.remove();
  S.el = null;
  S.shown = '';
  S.failed = false;
}
// The page is not open yet: its pane hidden again, and `el` in its place (right after it, where the page would be).
function adsCodePut(tab, el, failed) {
  const S = adsCodeState(), pane = adsCodePane(tab);
  adsCodeClear();
  if (!pane) return;
  pane.classList.add('hide');
  if (el) pane.after(el);
  S.el = el || null;
  S.shown = tab;
  S.failed = !!failed;
}
// The loading card with the page's own words, its bar going to and fro (nothing to count yet).
function adsCodeBusy(tab) {
  const S = adsCodeState(), pane = adsCodePane(tab);
  if (S.shown === tab && !S.failed) { if (pane) pane.classList.add('hide'); return; }   // showTab has just shown the pane again
  let el = null;
  try {
    el = adlCard(ADL_TXT[tab] || ADC_WORDS);
    el.classList.add('adc-wait');
    const bar = el.querySelector('.adl-bar');
    bar.classList.add('is-any');
    bar.style.setProperty('--p', '1');
  } catch (e) { el = null; }   // no card (a page opened before the loading screen's own lines have run): the pane is hidden all the same
  adsCodePut(tab, el, false);
}
// The reason and the one button, in the same place.
function adsCodeFailed(tab) {
  const S = adsCodeState();
  if (!tab || TAB_NOW !== tab) { adsCodeClear(); return; }
  const T = ADC_FAIL[S.why] || ADC_FAIL.net;
  const el = document.createElement('section');
  el.className = 'adl adc-fail';
  el.innerHTML = pkError({ title: T[0], why: adsCodeWords(tab, T[1]), acts: [[T[2], `data-adc="${T[3]}"`]] });
  adsCodePut(tab, el, true);
}

/**
 * showTab asks, for every page, just before its loader: must it wait for its code? True: the fetch is started (once), the
 * page is closed again with the loading card in its place, and showTab is called again for the page on screen when the code
 * is in. False (any page once the code is in, and every page that is not Advertising's): a card left by a page that waited goes.
 */
function adsCodeWait(tab) {
  if (!adsCodeWaits(tab)) { adsCodeClear(); return false; }
  const S = adsCodeState();
  S.want = tab;
  adsCodeBusy(tab);
  adsCodeLoad().then(adsCodeOpen, () => adsCodeFailed(S.want));
  return true;
}
// The code is in: the page that waits is opened the way showTab opens any page. Its loader shows its own loading card
// next; .adc-swap (runtime/ppc-layout.css, 8b.) keeps that card from fading in a second time.
function adsCodeOpen() {
  const S = adsCodeState(), tab = S.want;
  S.want = '';
  adsCodeClear();
  if (!tab || TAB_NOW !== tab || !(auth && auth.currentUser)) return;
  const pane = adsCodePane(tab);
  if (pane) { pane.classList.add('adc-swap'); setTimeout(() => pane.classList.remove('adc-swap'), 800); }
  showTab(tab);
}

// The failure card's one button.
if (typeof document !== 'undefined' && document.addEventListener) {
  document.addEventListener('click', e => {
    const b = e.target && e.target.closest ? e.target.closest('[data-adc]') : null;
    if (!b) return;
    if (b.dataset.adc === 'reload') { location.reload(); return; }
    if (adsCodeTab(TAB_NOW)) { if (!adsCodeWait(TAB_NOW)) showTab(TAB_NOW); }
  });
}
