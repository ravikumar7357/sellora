/* ================= CORE · SIDEBAR: the left menu's looks and the top bar's controls (UI 6, 17 Dec 2026) =================
 * Screens: every screen — the sidebar (#sideNav) and the top bar over the page (.main > .topbar).
 * Does, in the sidebar: folds it to icons and back (« / », html.sb-mini; remembered in this browser, localStorage selloraNav);
 * slides a module's screens open and shut under it (navSlide); folded, shows them in a floating panel beside the icon
 * (navFlyPlace) and the module's name in a tooltip on hover (#navTip); glides the dark pill from the screen left to the screen
 * picked; puts the count badges on Sales Alerts and Action Tracker (and on their module while it is shut); keeps the
 * Light / Dark pill at the foot in step with the sun / moon in the top bar.
 * Does, in the top bar: the trail over the page title (module › group); the profile menu (who is signed in, Settings,
 * Access, Guide, Sign out — each button keeps the handler settings.js, nav.js and auth.js give it); the TEST LINK pill of
 * the ERP data preview, moved into the bar.
 * Decides NOTHING about what is open or shown: core/nav.js does (showTab, setGroupOpen; the classes are the state).
 * MOVES NOTHING ITSELF: every move (the slide, the glide, the pill's half, the timings, the ✨ switch) is in the one shared
 * helper, core/reveal.js (rvSlide, rvCascade, rvGlide, rvSlidePseudo, rvOn, RV_MS); this file only says when. With ✨ off, an
 * old browser or an error, everything is simply there at once.
 * The badge counts are the page's own: Sales Alerts' "products to watch" (sales/sales-alerts.js alFor, the number the
 * Dashboard shows) and the bell's "new on your tasks" (sales/tasks.js tkBellUnseen). Nothing is loaded for them.
 * Main functions: sbSetMini, navSlide, navFlyPlace, sbTipShow, sbAfterShow, sbCrumb, sbGlide, sbLdSync, sbProfOpen,
 * sbProfFill, sbBadges, sbEnvMove. */

/* var, not const: nav.js calls navSlide and sbAfterShow while the page is still being set up, before this file has run (they
   are function declarations, so they exist; everything they use does not yet). Until SB_READY both do nothing. */
var SB_READY = false;
const SB_LS = { nav: 'selloraNav' };
const SB = { quiet: false, tip: null, tipFor: null, flyHead: null, wasNarrow: false };
const sbGet = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const sbSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* a private window: not remembered */ } };
const sbName = el => { const l = el && el.querySelector('.navlbl'); return ((l || el || {}).textContent || '').replace(/\s+/g, ' ').trim(); };
const sbGroupOf = t => NAV_GROUPS.find(g => g.tabs.includes(t)) || null;
const sbShown = el => !!(el && el.getClientRects().length);

/* ---------- folded to icons, or with names ---------- */
// The remembered choice; with none, folded on a window under 1280 px wide (the page keeps its room).
function sbMiniSaved() {
  const v = sbGet(SB_LS.nav);
  if (v === 'mini') return true;
  if (v === 'open') return false;
  return (window.innerWidth || 1440) < 1280;
}
function sbMiniBtn(on) {
  const b = $('navMini');
  if (!b) return;
  const words = on ? 'Expand the menu' : 'Collapse the menu';
  b.setAttribute('aria-pressed', String(on));
  b.setAttribute('aria-label', words);
  b.title = words;
}
// Fold (on) or unfold the menu; remember = the person chose it (the « / » button).
function sbSetMini(on, remember) {
  on = !!on;
  if (remember) sbSet(SB_LS.nav, on ? 'mini' : 'open');
  const root = document.documentElement;
  sbMiniBtn(on);
  if (root.classList.contains('sb-mini') === on) return;
  sbTipHide();
  SB.quiet = true;                                       // nothing slides while the menu changes shape
  try {
    NAV_GROUPS.forEach(g => setGroupOpen(g, false));
    root.classList.toggle('sb-mini', on);
    // with names again, the module of the screen on view opens under its name (as showTab leaves it)
    const g = on ? null : sbGroupOf(TAB_NOW);
    if (g && !g.head.classList.contains('hide')) setGroupOpen(g, true);
  } finally { SB.quiet = false; }
  // the pages' own sticky bars and charts measure again once the width has settled
  setTimeout(() => { try { window.dispatchEvent(new Event('resize')); } catch (e) { /* an old browser: they measure on the next scroll */ } }, rvOn() ? RV_MS.fold + 40 : 0);
}

/* ---------- a module's screens: sliding open and shut, or the floating panel ---------- */
/* Called by core/nav.js setGroupOpen each time a group opens or shuts (the classes are already set). With names (and in the
   phone drawer): the section slides (core/reveal.js rvSlide). Folded: the floating panel is placed beside its icon, and its
   labels and screens come in the same way (rvCascade). */
function navSlide(g, open) {
  if (!SB_READY || !g || !g.sec) return;
  const sec = g.sec;
  try {
    if (navFly()) {
      rvSlideStop(sec);
      if (open) { navFlyPlace(g); if (!SB.quiet) rvCascade(sec); } else if (SB.flyHead === g.head) SB.flyHead = null;
      return;
    }
    if (SB.quiet || NARROW() && !sbShown($('sideNav'))) { rvSlideStop(sec); return; }
    if (open) sbTipHide();
    rvSlide(sec, open);                                  // from where a slide in progress was (it stops that one itself)
  } catch (e) {
    sec.classList.remove('is-sliding', 'is-closing');
  }
}
// The floating panel (folded menu): beside the module's icon, kept inside the window; its title is the module's name.
function navFlyPlace(g) {
  try {
    const sec = g.sec, r = g.head.getBoundingClientRect();
    sec.dataset.title = sbName(g.head);
    sec.style.setProperty('--fly-top', '8px');
    const h = sec.offsetHeight, vh = window.innerHeight || 800;
    const top = Math.max(8, Math.min(r.top - 8, vh - h - 8));
    sec.style.setProperty('--fly-top', Math.round(top) + 'px');
    SB.flyHead = g.head;
    sbTipHide();
  } catch (e) { /* it opens where styles.css puts it */ }
}
const sbFlyClose = () => { if (navFly() && NAV_GROUPS.some(g => g.sec.classList.contains('open'))) NAV_GROUPS.forEach(g => setGroupOpen(g, false)); };

/* ---------- the tooltip beside an icon (folded menu) ---------- */
function sbTipEl() {
  if (SB.tip && SB.tip.isConnected) return SB.tip;
  const t = document.createElement('div');
  t.id = 'navTip';
  t.className = 'navtip';
  t.setAttribute('role', 'tooltip');
  t.setAttribute('aria-hidden', 'true');
  document.body.appendChild(t);
  SB.tip = t;
  return t;
}
function sbTipShow(el) {
  if (!navFly() || !el || el.classList.contains('open')) return;
  const n = Number(el.dataset.n || 0);
  const t = sbTipEl();
  t.textContent = sbName(el) + (el.dataset.nw ? ' · ' + el.dataset.nw : n ? ' · ' + n : '');
  const r = el.getBoundingClientRect();
  t.style.left = Math.round(r.right + 12) + 'px';
  t.style.top = Math.round(r.top + r.height / 2 - t.offsetHeight / 2) + 'px';
  t.classList.add('on');
  SB.tipFor = el;
}
function sbTipHide() {
  if (SB.tip) SB.tip.classList.remove('on');
  SB.tipFor = null;
}

/* ---------- after every screen change (core/nav.js showTab) ---------- */
function sbAfterShow(which, prev) {
  if (!SB_READY) return;
  try { sbCrumb(which); } catch (e) { /* the title is there */ }
  try { sbGlide(which, prev); } catch (e) { /* the pill is there */ }
  try { sbBadges(); } catch (e) { /* the counts come on the next round */ }
  if (typeof revealScan === 'function') { try { revealScan(); } catch (e) { /* everything shows */ } }
}
// The trail over the title: "Sales › Overview" (the module, then the group label without its number); "Home" on the Dashboard.
function sbCrumb(which) {
  const box = $('pageCrumb');
  if (!box) return;
  const parts = [];
  const g = sbGroupOf(which), b = $('tab' + capId(which));
  if (which === 'dash') parts.push('Home');
  else if (g) {
    parts.push(sbName(g.head));
    const col = b && b.closest('.navcol'), h = col && col.querySelector('.navcol-h');
    // the label without its number ("2 · Check" → "Check"; Sales and Advertising number theirs in CSS, Listing in the text)
    const label = h ? h.textContent.replace(/\s+/g, ' ').trim().replace(/^\d+\s*·\s*/, '') : '';
    if (label) parts.push(label);
  }
  sbCrumbSet(parts);
}
function sbCrumbSet(parts) {
  const box = $('pageCrumb');
  if (!box) return;
  const key = parts.join('|');
  if (box.dataset.k === key) return;
  box.dataset.k = key;
  box.textContent = '';
  parts.forEach((p, i) => {
    if (i) { const s = document.createElement('i'); s.className = 'crumb-sep'; s.setAttribute('aria-hidden', 'true'); s.textContent = ' › '; box.appendChild(s); }
    const s = document.createElement('span');
    s.textContent = p;
    box.appendChild(s);
  });
}
// The dark pill glides from the screen left to the screen picked (in the same open module, the menu with names; core/reveal.js
// rvGlide moves it, with ✨ on).
function sbGlide(which, prev) {
  if (!prev || prev === which || !rvOn() || navFly() || NARROW()) return;
  const a = $('tab' + capId(prev)), b = $('tab' + capId(which));
  const sec = b && b.closest('.navsec');
  if (!a || !sec || sec !== a.closest('.navsec') || !sec.classList.contains('open') || sec.__rvAnim) return;
  rvGlide(sec, a, b);
}
// Settings and Access are pages of the profile menu (settings.js openSetPage): no module is "here" then; the trail says Account.
function sbSetPageSync() {
  const set = $('settingsCard'), acc = $('accessCard');
  const onSet = (set && !set.classList.contains('hide')) || (acc && !acc.classList.contains('hide'));
  if (!onSet) return;
  NAV_GROUPS.forEach(g => g.head.classList.remove('here'));
  sbCrumbSet(['Account']);
}

/* ---------- the Light / Dark pill: the same switch as the sun / moon (#themeBtn, core/theme.js) ---------- */
function sbLdSync() {
  const pill = $('ldPill'), tb = $('themeBtn');
  if (!pill || !tb) return;
  const dark = tb.getAttribute('aria-pressed') === 'true';
  const want = dark ? 'dark' : 'light';
  pill.querySelectorAll('.ldbtn').forEach(b => b.setAttribute('aria-pressed', String((b.dataset.ld === 'dark') === dark)));
  if (pill.dataset.on === want) return;
  // the raised half slides across even while theme.js holds every transition still for the colour swap (core/reveal.js)
  let before = '';
  try { before = getComputedStyle(pill, '::before').transform; } catch (e) { before = ''; }
  const first = !pill.dataset.on;
  pill.dataset.on = want;
  if (first) return;
  try { rvSlidePseudo(pill, '::before', before, getComputedStyle(pill, '::before').transform); } catch (e) { /* it is simply there */ }
}

/* ---------- the profile menu ---------- */
function sbProfOpen(on) {
  const b = $('profBtn'), m = $('profMenu');
  if (!b || !m) return;
  if (on) sbProfFill();
  m.hidden = !on;
  b.setAttribute('aria-expanded', String(!!on));
}
const sbProfItems = () => [...($('profMenu') || document).querySelectorAll('#profMenu > button')].filter(x => !x.hidden && sbShown(x));
// Who is signed in: the name the Dashboard greets (dashWho), the e-mail, and the first letter on the round avatar.
function sbProfFill() {
  const user = typeof auth !== 'undefined' && auth && auth.currentUser;
  const mail = String((typeof ME !== 'undefined' && ME && ME.email) || (user && user.email) || '');
  const name = typeof dashWho === 'function' ? dashWho() : '';
  const letter = (name || mail || '·').charAt(0).toUpperCase();
  document.querySelectorAll('#profBtn .prof-av, #profWho .prof-av').forEach(el => { if (el.textContent !== letter) el.textContent = letter; });
  if ($('profName')) $('profName').textContent = name;
  if ($('profMail')) $('profMail').textContent = mail;
  const b = $('profBtn');
  if (b) b.setAttribute('aria-label', 'Account' + (name || mail ? ': ' + (name || mail) : '') + ' — Settings, Guide, Sign out');
  // Access, as in the old Settings menu: only for an admin or an Access viewer (anyone else's Settings button opened Settings)
  if ($('openAccess') && typeof ME !== 'undefined' && ME) $('openAccess').hidden = !(ME.admin || ME.accessView);
}

/* ---------- the count badges: Sales Alerts and Action Tracker; their module carries the sum while it is shut ---------- */
function sbBadge(el, n, words) {
  if (!el) return;
  const v = n > 0 ? (n > 99 ? '99+' : String(n)) : '';
  if ((el.dataset.n || '') !== v) { if (v) el.dataset.n = v; else delete el.dataset.n; }
  if ((el.dataset.nw || '') !== (n > 0 ? words : '')) { if (n > 0) el.dataset.nw = words; else delete el.dataset.nw; }
  // the words in the button's tip (a button that has a tip of its own keeps it)
  if (el.__sbOwnTip == null) el.__sbOwnTip = el.getAttribute('title') || '';
  if (!el.__sbOwnTip) { if (n > 0) el.title = words; else el.removeAttribute('title'); }
}
function sbBadges() {
  const may = b => !!b && !b.classList.contains('hide');
  let al = 0, tk = 0;
  const ta = $('tabSalert'), tt = $('tabAtrack');
  try {
    if (may(ta) && typeof AL !== 'undefined' && AL && AL.data && typeof alFor === 'function') {
      const r = alFor('ALL');
      if (r && r.ok && Array.isArray(r.alerts)) al = r.alerts.length;
    }
  } catch (e) { al = 0; }
  try { if (may(tt) && typeof tkBellOn === 'function' && tkBellOn() && typeof tkBellUnseen === 'function') tk = tkBellUnseen().length; } catch (e) { tk = 0; }
  sbBadge(ta, al, `${al} product${al === 1 ? '' : 's'} to watch (Ridhi + CPC)`);
  sbBadge(tt, tk, `${tk} new on your tasks`);
  NAV_GROUPS.forEach(g => {
    const parts = g.tabs.map(t => $('tab' + capId(t))).filter(b => may(b) && b.dataset.n);
    const n = parts.reduce((s, b) => s + (Number(b.dataset.n) || 100), 0);   // "99+" counts as 100: the sum shows 99+ too
    sbBadge(g.head, may(g.head) ? n : 0, parts.map(b => b.dataset.nw).join(' · '));
  });
}

/* ---------- the TEST LINK pill (vendor/erp-data/layer.js, the ERP data preview only): into the top bar ---------- */
function sbEnvMove() {
  const slot = $('envSlot');
  if (!slot || slot.querySelector('.env-pill')) return true;
  const pill = [...document.body.children].find(el => el.tagName === 'DIV' && /^TEST LINK · /.test(el.textContent || ''));
  if (!pill) return false;
  pill.removeAttribute('style');
  pill.classList.add('env-pill');
  pill.title = pill.textContent;
  slot.appendChild(pill);
  return true;
}

/* ---------- set up once ---------- */
(() => {
  try {
    // (✨, the one motion switch, is wired in core/reveal.js, which runs just before this file)
    // « / »
    if ($('navMini')) $('navMini').addEventListener('click', e => {
      e.stopPropagation();
      sbSetMini(!document.documentElement.classList.contains('sb-mini'), true);
    });
    SB.quiet = true;
    try { sbSetMini(sbMiniSaved(), false); } finally { SB.quiet = false; }
    SB.wasNarrow = NARROW();

    const side = $('sideNav');
    if (side) {
      // the tooltip, folded: hover or keyboard focus on a module's icon
      const tipOf = el => el && el.closest && el.closest('#sideNav :is(.navgrp, .navdash)');
      side.addEventListener('mouseover', e => { const el = tipOf(e.target); if (el && el !== SB.tipFor) sbTipShow(el); });
      side.addEventListener('mouseout', e => { const el = tipOf(e.target); if (el && !el.contains(e.relatedTarget)) sbTipHide(); });
      side.addEventListener('focusin', e => { const el = tipOf(e.target); if (el && el === e.target) sbTipShow(el); });
      side.addEventListener('focusout', sbTipHide);
      side.addEventListener('click', sbTipHide);
      // the floating panel stays by its icon: a scroll of the menu or a new window size closes it
      side.addEventListener('scroll', () => { sbTipHide(); sbFlyClose(); }, { passive: true });
    }
    // Escape in the floating panel: back to the module's icon (core/nav.js closes the panel)
    document.addEventListener('keydown', e => {
      if (e.key !== 'Escape') return;
      const h = SB.flyHead;
      if (h && document.activeElement && h.parentElement && h.parentElement.contains(document.activeElement)) setTimeout(() => h.focus(), 0);
    });
    let rz = 0;
    window.addEventListener('resize', () => {
      sbTipHide();
      cancelAnimationFrame(rz);
      rz = requestAnimationFrame(() => {
        const narrow = NARROW();
        // into the phone layout: the drawer starts shut (nav.js opens it only on ☰); out of it: the folded panel closes
        if (narrow && !SB.wasNarrow) setNavOpen(false, false);
        SB.wasNarrow = narrow;
        sbFlyClose();
      });
    });

    // the Light / Dark pill
    const pill = $('ldPill'), tb = $('themeBtn');
    if (pill && tb) {
      pill.addEventListener('click', e => {
        const b = e.target.closest('.ldbtn');
        if (!b) return;
        const wantDark = b.dataset.ld === 'dark';
        if ((tb.getAttribute('aria-pressed') === 'true') !== wantDark) tb.click();
        sbLdSync();
      });
      if (typeof MutationObserver === 'function') new MutationObserver(sbLdSync).observe(tb, { attributes: true, attributeFilter: ['aria-pressed'] });
      sbLdSync();
    }

    // the profile menu: the avatar opens it; a click outside, Escape or a choice closes it; ↑ ↓ move between its items
    const pb = $('profBtn'), pm = $('profMenu');
    if (pb && pm) {
      pb.addEventListener('click', e => {
        e.stopPropagation();
        const on = pm.hidden;
        sbProfOpen(on);
        if (on && e.detail === 0) { const f = sbProfItems()[0]; if (f) f.focus(); }   // opened from the keyboard: on its first item
      });
      document.addEventListener('click', e => { if (!pm.hidden && !e.target.closest('#profMenu, #profBtn')) sbProfOpen(false); });
      document.addEventListener('keydown', e => {
        if (pm.hidden) return;
        if (e.key === 'Escape') { sbProfOpen(false); pb.focus(); return; }
        if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
        const items = sbProfItems();
        if (!items.length) return;
        e.preventDefault();
        const i = items.indexOf(document.activeElement);
        items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length].focus();
      });
      // a choice closes it (the Developer setting is a switch: it stays open to show the new state)
      pm.addEventListener('click', e => { if (e.target.closest('#openSettings, #openAccess, #guideBtn, #logoutBtn')) sbProfOpen(false); });
      sbProfFill();
      try {
        onAuthStateChanged(auth, async user => {
          sbProfOpen(false);
          if (!user) { sbProfFill(); return; }
          const email = String(user.email || '').toLowerCase();
          for (let i = 0; i < 200 && !(ME && ME.email === email); i++) await new Promise(r => setTimeout(r, 25));
          sbProfFill();
          sbBadges();
        });
      } catch (e) { /* filled on every opening */ }
    }

    // Settings / Access opened from the profile menu: the trail says Account, no module is marked
    const title = $('pageTitle');
    if (title && typeof MutationObserver === 'function') new MutationObserver(sbSetPageSync).observe(title, { childList: true, characterData: true, subtree: true });

    // the badges: now, every 3 s while the page is in view, and whenever the bell redraws (tasks seen, a new task)
    sbBadges();
    setInterval(() => { if (document.visibilityState !== 'hidden') { try { sbBadges(); } catch (e) { /* next round */ } } }, 3000);
    const bell = $('fsBell');
    if (bell && typeof MutationObserver === 'function') new MutationObserver(() => { try { sbBadges(); } catch (e) { /* next round */ } }).observe(bell, { attributes: true, attributeFilter: ['class', 'title', 'hidden'] });

    // the TEST LINK pill appears when the page has loaded (layer.js, on DOMContentLoaded)
    if (!sbEnvMove()) {
      const tryMove = () => { sbEnvMove(); };
      document.addEventListener('DOMContentLoaded', () => setTimeout(tryMove, 0));
      window.addEventListener('load', tryMove);
    }
  } catch (e) {
    // a look only: the menu, the buttons and every page work without any of it
    if (typeof console !== 'undefined') console.warn('[sidebar] set-up skipped:', (e && e.message) || e);
  }
  SB_READY = true;
  try { sbCrumb(TAB_NOW); } catch (e) { /* the title is there */ }
})();
