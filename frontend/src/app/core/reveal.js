/* ================= CORE · REVEAL: cards rising into view as the page scrolls (UI 6, 17 Dec 2026) =================
 * Screens: every screen but the Dashboard, the Sales Dashboard and Variation Insights (those move by their own code).
 * Does: one helper for every page. A card that is BELOW the fold when it appears rises and settles once, the moment it scrolls
 * into view (styles.css .rv-in). What is already on screen never moves, and nothing is ever hidden or faded: the animation
 * moves the card only (its text keeps full contrast throughout) and says only where it comes FROM, so if this file fails,
 * or never runs, every card is simply in place. With ✨ off
 * or reduced motion nothing moves (html.sb-still, core/sidebar.js; and the computer's own setting in styles.css).
 * Kept cheap for big pages: one IntersectionObserver for the whole app, at most 400 elements looked at per scan, no tables,
 * no rows, nothing taller than one and a half screens, and the scan runs when the browser is idle.
 * Called by core/sidebar.js after every screen change, and when the page's content changes (a MutationObserver, throttled).
 * Main functions: revealScan. */

// var, not const: sidebar.js may call revealScan while the page is still being set up, before this file has run.
var RV_READY = false;
const RV = { io: null, seen: new WeakSet(), queued: false, batch: 0 };
const RV_SKIP = ['paneDash', 'paneSales', 'paneVins'];
const RV_SEL = '.card, .pk-card, .px-card, .sd-card, .fa-card, .im-card, .cw-card, .ai-card, .sta-tcard, .yoy-evcard';
const RV_MAX = 400;
const rvMotion = () => !document.documentElement.classList.contains('sb-still') && !sbReduce();
// The screen on view: its pane (or the Settings / Access card).
function rvPane() {
  const t = typeof TAB_NOW === 'string' ? TAB_NOW : '';
  const p = t ? $('pane' + capId(t)) : null;
  if (p && !p.classList.contains('hide')) return RV_SKIP.includes(p.id) ? null : p;
  return null;
}
function rvIn(el, i) {
  el.style.setProperty('--rv-d', Math.min(i, 4) * 60 + 'ms');
  el.classList.add('rv-in');
  const off = () => { clearTimeout(t); el.classList.remove('rv-in'); el.style.removeProperty('--rv-d'); el.removeEventListener('animationend', end); };
  const end = e => { if (e.target === el) off(); };
  const t = setTimeout(off, 1400);
  el.addEventListener('animationend', end);
}
function rvObserver() {
  if (RV.io) return RV.io;
  if (typeof IntersectionObserver !== 'function') return null;
  RV.io = new IntersectionObserver(list => {
    let i = 0;
    list.forEach(en => {
      if (!en.isIntersecting) return;
      RV.io.unobserve(en.target);
      if (rvMotion() && en.target.isConnected) rvIn(en.target, i++);
    });
  }, { rootMargin: '0px 0px -6% 0px', threshold: 0 });
  return RV.io;
}
// Look over the screen on view for cards not seen yet; watch those below the fold.
function revealScan() {
  if (!RV_READY) return;
  try {
    if (!rvMotion()) return;
    const pane = rvPane(), io = rvObserver();
    if (!pane || !io) return;
    const vh = window.innerHeight || 800;
    const all = pane.querySelectorAll(RV_SEL);
    const n = Math.min(all.length, RV_MAX);
    for (let k = 0; k < n; k++) {
      const el = all[k];
      if (RV.seen.has(el)) continue;
      RV.seen.add(el);
      // the outermost card only, never inside a table or a dialog
      const up = el.parentElement;
      if (!up || up.closest(RV_SEL + ', table, dialog, [role="dialog"], .sx-drawer')) continue;
      const r = el.getBoundingClientRect();
      if (!r.height || r.top < vh || r.height > vh * 1.5) continue;    // on screen already, hidden, or too tall to rise
      const cs = getComputedStyle(el);
      if (cs.position === 'fixed' || cs.position === 'sticky' || cs.position === 'absolute') continue;
      if (cs.transform !== 'none' || (cs.animationName && cs.animationName !== 'none')) continue;   // it moves by its own code
      io.observe(el);
    }
  } catch (e) { /* everything simply shows */ }
}
function rvQueue() {
  if (RV.queued) return;
  RV.queued = true;
  const run = () => { RV.queued = false; revealScan(); };
  if (typeof requestIdleCallback === 'function') requestIdleCallback(run, { timeout: 600 }); else setTimeout(run, 200);
}
(() => {
  try {
    const main = document.querySelector('#appView .main');
    if (main && typeof MutationObserver === 'function') new MutationObserver(() => { if (rvMotion()) rvQueue(); }).observe(main, { childList: true, subtree: true });
  } catch (e) { /* cards simply show */ }
  RV_READY = true;
})();
