/* ================= CORE · MOTION: the one motion switch, the timings, and every move of the menu, the top bar and the cards (UI 6, 17–18 Dec 2026) =================
 * Screens: every screen — the sidebar, the top bar, and the cards of every page but the Dashboard, the Sales Dashboard and
 * Variation Insights (those move by their own code).
 * THE ONE SWITCH is ✨ in the top bar (localStorage selloraDashFx, kept by core/dashboard.js). ✨ on: everything here moves,
 * every time. ✨ off: nothing here moves — html.sb-still turns off every transition and animation of the menu, the top bar
 * and the cards, and everything is simply there at once. The computer's own "reduced motion" setting (Windows: "Animation
 * effects") is NOT read here, on purpose (18 Dec 2026): a web app, the same look on every PC.
 * THE TIMINGS (RV_MS) are here and only here. The moves below use them, and they are written on <html> as CSS variables
 * (--mv-hover, --mv-chevron, --mv-fold…) that styles.css uses for the hovers, the chevrons, the fold and the pop-ups, each with
 * the same number as its fall-back, so the look is the same if this file never runs. Fast and snappy: nothing makes a person
 * wait to click, and nothing here ever blocks a click (no pointer-events, no waiting for an animation to end).
 * THE MOVES (core/sidebar.js decides when, this file moves): rvSlide (a module's screens sliding open and shut), rvCascade (the
 * group labels fade in first, then the screens one after another, 28 ms apart), rvGlide (the dark pill gliding to the screen
 * picked), rvSlidePseudo (the Light / Dark pill's raised half), rvIn / revealScan (a card below the fold rising once as it
 * scrolls into view).
 * SAFE: every move is only a look on top of what core/nav.js and core/sidebar.js already set (the classes are the state). A
 * move only says where it comes FROM and has a time limit: if it fails, stalls or never runs, everything is simply in place.
 * Kept cheap for big pages: one IntersectionObserver for the whole app, at most 400 elements looked at per scan, no tables,
 * no rows, nothing taller than one and a half screens, and the scan runs when the browser is idle.
 * Main functions: rvOn, rvSync, rvSlide, rvSlideStop, rvCascade, rvGlide, rvGlideStop, rvSlidePseudo, revealScan. */

/* var, not const: sidebar.js may call revealScan, and nav.js the menu's moves (through sidebar.js), while the page is still
   being set up, before this file has run. Until RV_READY the cards are left alone. */
var RV_READY = false;
// How long each move takes, in ms. styles.css uses the same numbers through --mv-<name> (see above).
const RV_MS = {
  hover: 120,     // a hover tint, a colour change, an icon lifting, the dark pill moving to the screen picked
  chevron: 150,   // a module's chevron turning, the « / » arrow, the profile ▾
  fold: 190,      // the menu folding to icons and back; the phone drawer sliding in
  pop: 140,       // the floating panel (folded menu), the profile menu, the name tooltip
  open: 200,      // a module's screens: the section opening…
  shut: 150,      // …and shutting
  label: 120,     // a group label fading in (first)
  item: 170,      // one screen sliding in
  stagger: 28,    // between one screen and the next
  ld: 180,        // the Light / Dark pill's raised half
  ring: 420,      // the bell's ring on hover
  card: 380,      // a card rising into view
  // Home → Dashboard (core/dashboard.js), the same switch: the page arriving, its numbers, its ring, its background
  cascade: 60,    // one Briefing point after the next as the page arrives
  count: 800,     // a number counting to its value (ease-out)
  draw: 1000,     // the Pulse ring drawing to its share (and re-drawing for another brand)
  flash: 700,     // a figure that changed when the fresh figures came: its short highlight
  pulse: 5200,    // the ring's soft glow: one slow breath every …
  drift: 26000,   // the background's wave lines: one slow drift and back
};
const RV_STAGGER_MAX = 8;                                // from the 9th screen on they come together: a long list never waits
const RV = { io: null, seen: new WeakSet(), queued: false, glide: null };
const RV_SKIP = ['paneDash', 'paneSales', 'paneVins', 'panePlaudit'];
const RV_SEL = '.card, .pk-card, .px-card, .sd-card, .fa-card, .im-card, .cw-card, .ai-card, .sta-tcard, .yoy-evcard';
const RV_MAX = 400;
// Quick out, soft landing: every move. The spring (a touch past the mark, settled) opens a module, where the browser has linear().
const RV_OUT = 'cubic-bezier(.2,.8,.2,1)';
const RV_EASE = (() => {
  const spring = 'linear(0, 0.06 3%, 0.24 8%, 0.5 15%, 0.76 24%, 0.92 33%, 1.01 43%, 1.025 52%, 1.015 62%, 1.004 76%, 1)';
  try { return window.CSS && CSS.supports && CSS.supports('animation-timing-function', spring) ? spring : RV_OUT; } catch (e) { return RV_OUT; }
})();

/* ---------- the switch ---------- */
// ✨ on unless it was switched off ('0'); nothing chosen yet = on. Nothing else is read: not the computer's reduced-motion setting.
const rvOn = () => { try { return localStorage.getItem('selloraDashFx') !== '0'; } catch (e) { return true; } };
const rvSync = () => document.documentElement.classList.toggle('sb-still', !rvOn());
const rvShown = el => !!(el && el.getClientRects().length);
// One Web Animation, or nothing: ✨ off, a browser without them, or any error → null (the element is simply as it is).
function rvAnim(el, frames, opts) {
  if (!el || !rvOn() || typeof el.animate !== 'function') return null;
  try { return el.animate(frames, opts); } catch (e) { return null; }
}

/* A number counting to its value (RV_MS.count, ease-out) and ENDING ON THE TEXT IT ALREADY HAD, whatever happens to the frames. For a page
 * without a counter of its own (Parent Performance); fmt(v) writes a value on the way. The page asks for reduced motion itself. */
function rvCount(el, from, to, fmt) {
  if (!el || !rvOn() || !isFinite(from) || !isFinite(to) || from === to || typeof requestAnimationFrame !== 'function') return;
  const end = el.textContent, t0 = performance.now(), run = el.__rvCount = {};
  const stop = () => { if (el.__rvCount === run) { el.__rvCount = null; el.textContent = end; } };
  const step = t => {
    if (el.__rvCount !== run) return;
    const p = Math.max(0, (t - t0) / RV_MS.count);
    if (p >= 1 || !el.isConnected) { stop(); return; }
    el.textContent = fmt(from + (to - from) * (1 - Math.pow(1 - p, 3)));
    requestAnimationFrame(step);
  };
  el.textContent = fmt(from);
  requestAnimationFrame(step);
  setTimeout(stop, RV_MS.count + 600);
}

/* ---------- a module's screens: sliding open and shut ---------- */
// Stop a slide where it is; its height then (-1 when nothing was sliding), so the next slide starts from there.
function rvSlideStop(sec) {
  if (!sec) return -1;
  (sec.__rvKids || []).forEach(k => { try { k.cancel(); } catch (e) { /* over */ } });
  sec.__rvKids = null;
  const a = sec.__rvAnim;
  if (!a) return -1;
  const h = sec.getBoundingClientRect().height;
  sec.__rvAnim = null;
  clearTimeout(sec.__rvT);
  try { a.cancel(); } catch (e) { /* already over */ }
  sec.classList.remove('is-sliding', 'is-closing');
  return h;
}
// Opening: the group labels fade in first, then the screens slide in one after another (RV_MS.stagger apart).
function rvCascade(sec) {
  if (!sec || !rvOn()) return;
  const kids = [];
  try {
    sec.querySelectorAll('.navcol-h').forEach(h => { if (rvShown(h)) kids.push(rvAnim(h, [{ opacity: 0 }, { opacity: 1 }], { duration: RV_MS.label, easing: 'ease-out', fill: 'backwards' })); });
    [...sec.querySelectorAll('.nav:not(.hide)')].filter(rvShown).forEach((k, i) => kids.push(rvAnim(k,
      [{ opacity: 0, transform: 'translateX(-8px)' }, { opacity: 1, transform: 'none' }],
      { duration: RV_MS.item, delay: Math.round(RV_MS.label / 3) + Math.min(i, RV_STAGGER_MAX) * RV_MS.stagger, easing: RV_OUT, fill: 'backwards' })));
  } catch (e) { /* the screens are simply there */ }
  sec.__rvKids = kids.filter(Boolean);
}
/* The section's height, from where it is to its own (open) or to nothing (shut); then back to the page's own sizes. Returns
   true when it moves. While it moves it keeps its classes is-sliding (and is-closing: still on screen while it shuts). */
function rvSlide(sec, open) {
  // shut while still opening: nav.js has already taken "open" off, so keep it on screen to read the height it had reached
  if (!open && sec && sec.__rvAnim) sec.classList.add('is-closing');
  const from = rvSlideStop(sec);
  if (!sec || !rvOn() || typeof sec.animate !== 'function') return false;
  try {
    const cs = getComputedStyle(sec);
    const mt = cs.marginTop, mb = cs.marginBottom;
    if (!open) sec.classList.add('is-closing');          // keeps it on screen while it shuts (styles.css)
    sec.classList.add('is-sliding');
    const full = sec.scrollHeight;
    const shut = { height: '0px', marginTop: '0px', marginBottom: '0px', opacity: 0 };
    const whole = { height: full + 'px', marginTop: mt, marginBottom: mb, opacity: 1 };
    const start = from >= 0 ? { height: from + 'px', marginTop: mt, marginBottom: mb, opacity: 1 } : open ? shut : whole;
    const ms = open ? RV_MS.open : RV_MS.shut;
    const anim = sec.animate([start, open ? whole : shut], { duration: ms, easing: open ? RV_EASE : RV_OUT });
    sec.__rvAnim = anim;
    if (open) rvCascade(sec);
    const done = () => {
      if (sec.__rvAnim !== anim) return;
      sec.__rvAnim = null;
      sec.__rvKids = null;
      clearTimeout(sec.__rvT);
      sec.classList.remove('is-sliding', 'is-closing');
    };
    anim.onfinish = done;
    anim.oncancel = done;
    sec.__rvT = setTimeout(() => { try { anim.cancel(); } catch (e) { /* over */ } done(); }, ms + 400);   // a frozen tab never leaves it half-open
    return true;
  } catch (e) {
    sec.classList.remove('is-sliding', 'is-closing');
    return false;
  }
}

/* ---------- the dark pill gliding from the screen left (a) to the screen picked (b), inside one module's section ---------- */
function rvGlide(sec, a, b) {
  if (!sec || !a || !b || !rvOn() || typeof sec.animate !== 'function') return false;
  const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect(), rs = sec.getBoundingClientRect();
  if (!ra.height || !rb.height) return false;
  rvGlideStop();
  const gh = document.createElement('div');
  gh.className = 'nav-ghost';
  gh.setAttribute('aria-hidden', 'true');
  gh.style.cssText = `left:${rb.left - rs.left - sec.clientLeft}px;top:${rb.top - rs.top - sec.clientTop + sec.scrollTop}px;width:${rb.width}px;height:${rb.height}px`;
  sec.appendChild(gh);
  b.classList.add('nav-glide');
  let anim = null;
  try {
    anim = gh.animate([{ transform: `translate(${ra.left - rb.left}px,${ra.top - rb.top}px)`, width: ra.width + 'px', height: ra.height + 'px' },
      { transform: 'none', width: rb.width + 'px', height: rb.height + 'px' }], { duration: RV_MS.hover, easing: RV_OUT });
  } catch (e) { anim = null; }
  const done = () => { if (RV.glide && RV.glide.gh === gh) rvGlideStop(); };
  RV.glide = { gh, b, anim, t: setTimeout(done, RV_MS.hover + 400) };
  if (anim) anim.onfinish = done; else done();
  return !!anim;
}
function rvGlideStop() {
  const g = RV.glide;
  if (!g) return;
  RV.glide = null;
  clearTimeout(g.t);
  try { if (g.anim) g.anim.cancel(); } catch (e) { /* over */ }
  g.gh.remove();
  g.b.classList.remove('nav-glide');
}

/* ---------- a pseudo-element sliding between two transforms (the Light / Dark pill's raised half). A Web Animation, so it
   moves even while core/theme.js holds every transition still for the colour swap. ---------- */
function rvSlidePseudo(el, pseudo, from, to) {
  if (!from || !to || from === to) return null;
  return rvAnim(el, [{ transform: from }, { transform: to }], { duration: RV_MS.ld, easing: RV_OUT, pseudoElement: pseudo });
}

/* ---------- cards rising into view (styles.css .rv-in) ---------- */
// The screen on view: its pane (or nothing for the screens that move by their own code).
function rvPane() {
  const t = typeof TAB_NOW === 'string' ? TAB_NOW : '';
  const p = t ? $('pane' + capId(t)) : null;
  if (p && !p.classList.contains('hide')) return RV_SKIP.includes(p.id) ? null : p;
  return null;
}
function rvIn(el, i) {
  el.style.setProperty('--rv-d', Math.min(i, 4) * 40 + 'ms');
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
      if (rvOn() && en.target.isConnected) rvIn(en.target, i++);
    });
  }, { rootMargin: '0px 0px -6% 0px', threshold: 0 });
  return RV.io;
}
// Look over the screen on view for cards not seen yet; watch those below the fold.
function revealScan() {
  if (!RV_READY) return;
  try {
    if (!rvOn()) return;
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

/* ---------- set up once ---------- */
(() => {
  try {
    const root = document.documentElement;
    Object.keys(RV_MS).forEach(k => root.style.setProperty('--mv-' + k, RV_MS[k] + 'ms'));
    rvSync();
    // ✨ pressed (core/dashboard.js saves the choice first), or changed in another tab of this browser
    const fx = $('fxBtn');
    if (fx) fx.addEventListener('click', () => setTimeout(rvSync, 0));
    window.addEventListener('storage', e => { if (e.key === 'selloraDashFx') rvSync(); });
    const main = document.querySelector('#appView .main');
    if (main && typeof MutationObserver === 'function') new MutationObserver(() => { if (rvOn()) rvQueue(); }).observe(main, { childList: true, subtree: true });
  } catch (e) { /* every card and menu simply shows */ }
  RV_READY = true;
})();
