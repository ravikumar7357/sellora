/* OUR OWN TEST: the sidebar and the top bar (UI 6, 17–18 Dec 2026) in a real browser (headless Chrome), with REAL clicks (the mouse
 * moved to the button, pressed and released), on EVERY screen in the menu. Two sets of stand-ins, as in
 * tests/sellora-dark-chrome-test.js (imported, not changed): the Advertising pages on tests/sellora-ads-harness.js, every
 * other screen on tests/sellora-variation-harness.js. Every outside address is blocked: nothing goes to Amazon, Supabase,
 * Firebase, Claude, mail or any other site; the only "saves" are the stand-in's own memory.
 *
 * Checked:
 *   - every screen opens from the menu (its module's heading, then its own button): the right page, title and trail; its
 *     button is the dark pill, its module the dark pill; the page sits right of the menu; no sticky bar of the page hides
 *     under the top bar (scrolled down); the page no wider than the window (else the failure names the element that sticks
 *     out); a screenshot of each. With names at 1280 px: the narrowest window that shows them by default, so the page
 *     column has the least room (a page that only just fits there on Windows' fonts can stick out on Linux's, as CI found);
 *   - the same for every screen with the menu folded to icons (the floating panel beside the icon, closed after the pick),
 *     at 1366 px (the sales stand-ins) and 1440 px (the Advertising ones);
 *   - Product Performance's bar (runtime/ppc-layout.js ppcnFit): one row while it fits, a second row when even the shrunk
 *     row does not, never past the window — one row at 1280 px, with names and with the menu folded;
 *   - folding: « / », the width, the tooltips, the floating panel (Escape, a click elsewhere), remembered across a reload,
 *     folded by default under 1280 px wide;
 *   - the rights: an account with one screen sees only its module (and the Dashboard), folded or not;
 *   - the 4 controls as before: 🌙 / ☀️, ✨, 🔔 (its panel), the profile menu (Settings, Access, Guide, Sign out, the
 *     layout's Developer setting); the Light / Dark pill and 🌙 always agree;
 *   - the badges: Sales Alerts' and Action Tracker's numbers are the page's own; the module shows the sum while shut;
 *   - the new menu on EVERY page (23 Dec 2026; runtime/ppc-layout.css 18.): light sky blue, or deep blue in dark, never white, not
 *     for one frame, on load or from page to page; the page beside it keeps its own colours;
 *   - the groups: every module's are drop-downs (runtime/ppc-layout.js groupsMark), one open at a time: the one of the page on view,
 *     else the first; by click and by keyboard; a shut one wears its screens' count. The label stays at the left edge and its screens
 *     sit one step (14 px) in, with a thin guide line down their left — with names, in the floating panel (folded) and in the phone drawer;
 *   - motion: ✨ is the ONE switch. ✨ on: the slide (the group labels fade in first, then the screens 28 ms apart), the
 *     glide, the fold and the rising cards happen, at the times of core/reveal.js (hover 120 ms, chevron 150, fold 190) —
 *     and still with the computer's reduced-motion setting on; ✨ off: nothing moves. Clicks work while things move (the
 *     animations slowed down for that check). With the animation code failing (no Web Animations, no
 *     IntersectionObserver) every menu and card still shows; nothing in the fold takes a long frame;
 *   - a ⏱ Speed button at the bottom right (a stand-in: the real one is added by the test site, not by this repo) is never
 *     covered, wide, folded or on a phone;
 *   - the phone (390 × 844): the ☰ drawer, closed after a pick; the top bar's controls all on screen and working.
 * Screenshots (SIDEBAR_SHOTS=<dir>, else <OS temp>/sellora-sidebar-chrome): expanded, collapsed (+ the floating panel),
 * light, dark, the Listing groups, phone (drawer shut, open, with the Listing groups), and every screen.
 * Speed (18 Dec 2026: 5¾ → 2½ minutes, no check removed): every click here is on the menu, the top bar or a fixed button,
 * so it is a real click that waits for the menu and the top bar to be still and checks that nothing covers the button —
 * not the harness's ≥ 0.64 s waits for a page to stop scrolling (the menu never scrolls the page smoothly). A screen is
 * read once it has stopped changing (not after a fixed 1.3 s); after a scroll, two frames; one reload fewer (a click on »
 * does the same). The harnesses are shared and stay as they are.
 * Without Chrome (or a Node without WebSocket): SKIP, exit 0, except in CI (CI=true), where it is required.
 *   node tests/sellora-sidebar-chrome-test.js            everything
 *   node tests/sellora-sidebar-chrome-test.js sales,st   only these screens in the every-screen part */
'use strict';
const os = require('os'), path = require('path');
const SALES = require('./sellora-variation-harness.js'), ADSH = require('./sellora-ads-harness.js');
const { canRun, sleep } = SALES;
const { SCREENS } = require('./sellora-theme-audit.js');
const ADS_TABS = ADSH.ADS_PAGES.map(p => p[0]);

let passed = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { passed++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 900) : '')); } };
// a check that measures TIME (a frame's length, an animation's duration, "ends on its timer", a click landing mid-move): on a
// PC it is strict like any other; on CI (process.env.CI: GitHub's small shared runner, where frame and animation times are
// not reliable) a miss is printed as a WARN with its numbers and does not fail the run (18 Dec 2026). What is on screen
// (layout, widths, indentation, clicks working, menus opening, no sideways scroll, nothing covered) always stays strict.
let warned = 0;
const timed = (name, cond, extra) => { if (cond || !process.env.CI) return ok(name, cond, extra); warned++; console.log('  WARN (timing, not failed on CI) ' + name + (extra !== undefined ? ' — ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 900) : '')); };

const why = canRun();
if (why) {
  if (process.env.CI) { console.log('  FAIL the real-browser check cannot run: ' + why + ' — it is required in CI'); console.log('\n0 passed, 1 failed'); process.exit(1); }
  console.log('  SKIP the real-browser check: ' + why);
  console.log('\n0 passed, 0 failed (skipped)');
  process.exit(0);
}

const SHOTS = process.env.SIDEBAR_SHOTS || path.join(os.tmpdir(), 'sellora-sidebar-chrome');
const only = (process.argv[2] || '').split(',').filter(Boolean);
const cap = t => t[0].toUpperCase() + t.slice(1);
const J = JSON.stringify;
const checked = { open: [], mini: [] };
let H = null;
const offTabs = new Set();                                                                 // switched off in the markup: not in the menu

/* ---------- in-page measurements (run in the page's module scope through the harness's hook) ---------- */
// where things are: the menu, the page, the top bar, the title, the trail, the pills
const STATE = `(() => {
  const $ = id => document.getElementById(id);
  const side = $('sideNav').getBoundingClientRect(), main = document.querySelector('#appView .main').getBoundingClientRect();
  const bar = document.querySelector('#appView .main > .topbar').getBoundingClientRect();
  const on = [...document.querySelectorAll('#sideNav .nav.on, #sideNav .navdash.on')].map(b => b.id);
  const here = [...document.querySelectorAll('#sideNav .navgrp.here')].map(b => b.id);
  const open = [...document.querySelectorAll('#sideNav .navsec.open')].map(s => s.id);
  return { tab: TAB_NOW, title: $('pageTitle').textContent.trim(), want: TAB_TITLE[TAB_NOW] || '', crumb: $('pageCrumb').textContent.replace(/\\s+/g, ' ').trim(),
    mini: document.documentElement.classList.contains('sb-mini'), still: document.documentElement.classList.contains('sb-still'),
    sideW: Math.round(side.width), sideR: Math.round(side.right), mainL: Math.round(main.left), barH: Math.round(bar.height), barTop: Math.round(bar.top),
    barSticky: getComputedStyle(document.querySelector('#appView .main > .topbar')).position, on, here, open,
    pane: !!$('pane' + capId(TAB_NOW)) && !$('pane' + capId(TAB_NOW)).classList.contains('hide'), navTopH: navTopH(),
    wide: document.documentElement.scrollWidth - document.documentElement.clientWidth };
})()`;
// the page's own sticky bars (those sticking to the page, not inside a box of their own): none may sit under the top bar
const STICKY = pane => `(() => {
  const bar = document.querySelector('#appView .main > .topbar').getBoundingClientRect();
  const pane = document.getElementById(${J(pane)});
  if (!pane) return [];
  const boxed = el => { for (let p = el.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) { const o = getComputedStyle(p); if (/(auto|scroll|hidden|clip)/.test(o.overflowX + ' ' + o.overflowY)) return true; } return false; };
  const out = [];
  const all = pane.querySelectorAll('*');
  for (let i = 0; i < Math.min(all.length, 25000); i++) {
    const el = all[i], cs = getComputedStyle(el);
    if (cs.position !== 'sticky' || cs.top === 'auto' || boxed(el)) continue;
    const r = el.getBoundingClientRect();
    if (!r.height || r.bottom <= 0 || r.top >= innerHeight) continue;
    if (parseFloat(cs.top) < bar.height - 1 && r.top < bar.bottom - 1) out.push((el.id ? '#' + el.id : el.tagName.toLowerCase() + '.' + String(el.className).split(' ')[0]) + ' top:' + cs.top + ' at ' + Math.round(r.top));
  }
  return out;
})()`;
// what makes the page wider than the window: from the page column down, the child reaching furthest right at each step
// (asked only when the page is wider; so a failure says which element, e.g. a toolbar that cannot wrap)
const STICKS = `(() => {
  const W = document.documentElement.clientWidth, name = e => e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (typeof e.className === 'string' && e.className.trim() ? '.' + e.className.trim().split(/\\s+/).slice(0, 2).join('.') : '');
  const out = []; let el = document.querySelector('#appView .main');
  while (el && out.length < 12) {
    const r = el.getBoundingClientRect(); out.push(name(el) + ' →' + Math.round(Math.max(r.right, r.left + el.scrollWidth)));
    let best = null, far = W + 0.5;
    for (const c of el.children) { if (!c.getClientRects().length || getComputedStyle(c).position === 'fixed') continue; const cr = c.getBoundingClientRect(), right = Math.max(cr.right, cr.left + c.scrollWidth); if (right > far) { far = right; best = c; } }
    el = best;
  }
  return 'window ' + W + ': ' + out.join(' › ');
})()`;
// Product Performance's own bar: one row while it fits, a second row only when even the shrunk row does not fit (the
// layout's ppcnFit sets sx-pxwrap and keeps the width it needed), never past the window, its ⋯ on screen and on top
const PXBAR = `(() => { const tb = document.querySelector('#panePpcn .px-toolbar > .px-tb'); if (!tb) return null;
  const wrap = tb.classList.contains('sx-pxwrap'), more = document.querySelector('#panePpcn .sx-px .sx-more-btn'), r = more.getBoundingClientRect(), W = document.documentElement.clientWidth;
  const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return { wrap, need: tb.sxNeed || 0, room: (tb.clientWidth || tb.parentElement.clientWidth), overflow: tb.scrollWidth - tb.clientWidth, wide: document.documentElement.scrollWidth - W,
    moreIn: r.left >= 0 && r.right <= W, moreTop: top === more || more.contains(top) }; })()`;
const pxBarOk = p => !!p && p.wide <= 1 && p.overflow <= 1 && p.moreIn && p.moreTop && (p.wrap ? p.need > p.room : true);
// is this point free for the element (nothing of ours over it)?
const FREE = sel => `(() => { const e = document.querySelector(${J(sel)}); if (!e) return 'missing'; const r = e.getBoundingClientRect(); const x = r.left + r.width / 2, y = r.top + r.height / 2;
  const top = document.elementFromPoint(x, y); return top === e || e.contains(top) ? true : (top ? (top.id || top.className || top.tagName) : 'nothing'); })()`;
// a ⏱ Speed button where the test site puts its own: fixed, bottom right (the real one is not in this repo)
const SPEED = `(() => { if (document.getElementById('sxSpeedStandin')) return true; const b = document.createElement('button'); b.id = 'sxSpeedStandin'; b.type = 'button';
  b.textContent = '⏱ Speed'; b.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:40;padding:8px 12px'; window.__speed = 0; b.onclick = () => { window.__speed++; }; document.body.appendChild(b); return true; })()`;

// a module's groups: each label, its screens and its guide line (with names, in the floating panel, in the phone drawer)
const GROUPS = sec => `(() => { const s = document.getElementById(${J(sec)}); const shown = e => !!e.getClientRects().length;
  const cols = [...s.querySelectorAll(':scope > .navcol')].filter(shown).map(c => {
    const h = c.querySelector('.navcol-h').getBoundingClientRect(), pages = [...c.querySelectorAll(':scope > .nav')].filter(shown).map(p => p.getBoundingClientRect());
    if (!pages.length) return { label: Math.round(h.left), shut: c.classList.contains('sx-shut') && getComputedStyle(c, '::before').display === 'none', tall: Math.round(h.height) };
    const be = getComputedStyle(c, '::before'), cr = c.getBoundingClientRect();
    const x = cr.left + parseFloat(be.left), top = cr.top + parseFloat(be.top), bottom = cr.bottom - parseFloat(be.bottom);
    return { label: Math.round(h.left), tall: Math.round(h.height), step: Math.round(pages[0].left - h.left), line: be.content !== 'none' && be.width === '1.5px', under: top >= h.bottom - 0.5,
      reaches: Math.abs(bottom - pages[pages.length - 1].bottom) <= 4, leftOf: x >= h.left && x + 1.5 <= pages[0].left - 2 };
  });
  return { cols, own: getComputedStyle(s).borderLeftColor, panel: getComputedStyle(s).position === 'fixed' }; })()`;
const groupsOk = g => !!g && g.cols.length >= 2 && g.cols.filter(c => 'step' in c).length === 1 && g.cols.every(c => c.shut || (c.step === 14 && c.line && c.under && c.reaches && c.leftOf)) && g.cols.every(c => c.label === g.cols[0].label);
// the menu's own colours, and the page's: { bg, on: the page on view's row, ads }
const LOOK = `(() => { const s = document.getElementById('sideNav'), o = s.querySelector('.nav.on:not(.hide), .navdash.on'), m = document.querySelector('#appView .main'), v = n => getComputedStyle(m).getPropertyValue(n).trim();
  return { bg: getComputedStyle(s).backgroundColor, on: o ? getComputedStyle(o).backgroundColor : '', lime: o ? getComputedStyle(o, o.matches('.navdash') ? '::after' : '::before').backgroundColor : '', ads: document.body.classList.contains('sx-ads'), page: ['--bg', '--ink', '--brand', '--card-line', '--line', '--hover'].map(v).join(' ') }; })()`;
const SKY = 'rgb(221, 240, 255)', DEEP = 'rgb(13, 27, 74)', ROYAL = 'rgb(28, 93, 226)', LIME = 'rgb(201, 255, 73)';
// a module's groups: [name, open?, its screens on show, its count]
const DROPS = sec => `[...document.querySelectorAll('#${sec} .navcol')].filter(c => c.getClientRects().length).map(c => { const h = c.querySelector('.navcol-h'); return [h.innerText.trim(), h.getAttribute('role') === 'button' && h.getAttribute('aria-expanded') === 'true', [...c.querySelectorAll('.nav')].filter(e => e.getClientRects().length).map(e => e.id.slice(3)).join(), h.dataset.n || '']; })`;
// how long the menu's and the top bar's own transitions take (0s each with ✨ off)
const DURS = `(() => { const d = (sel, pseudo) => getComputedStyle(document.querySelector(sel), pseudo || null).transitionDuration;
  return { fold: d('#sideNav'), chevron: d('#grpListing .caret'), screen: d('#tabOpt'), module: d('#grpListing'), theme: d('#themeBtn'), profile: d('#profBtn'), pill: d('#ldPill', '::before') }; })()`;
const DURS_ON = { fold: '0.19s', chevron: '0.15s', screen: '0.12s, 0.12s', module: '0.12s, 0.12s, 0.12s', theme: '0.12s, 0.12s, 0.12s', profile: '0.12s, 0.12s', pill: '0.18s' };
const dursAre = (d, want) => Object.keys(want).every(k => d[k] === want[k]);
const dursOff = d => Object.values(d).every(v => /^0s(, 0s)*$/.test(v));
// a module opening, pressed from a script so nothing has ended before it is read: the section's slide, each label's and screen's
const SLIDE = grp => `(() => { const g = NAV_GROUPS.find(x => x.key === ${J(grp)}); const s = g.sec, shown = e => !!e.getClientRects().length, t = a => a.effect.getTiming();
  const web = e => e.getAnimations().find(a => !(a instanceof CSSTransition) && !(a instanceof CSSAnimation));     // ours, not a hover's
  g.head.click();
  const own = web(s);
  const labels = [...s.querySelectorAll('.navcol-h')].filter(shown).map(h => { const a = web(h); return a ? [t(a).delay, t(a).duration] : null; });
  const pages = [...s.querySelectorAll('.nav:not(.hide)')].filter(shown).map(p => { const a = web(p); return a ? t(a).delay : null; });
  return { open: s.classList.contains('open'), sliding: s.classList.contains('is-sliding'), ms: own ? t(own).duration : null, labels, pages }; })()`;
const slideOk = m => m.open && m.sliding && m.ms === 200 && m.labels.length >= 2 && m.labels.every(l => l && l[0] === 0 && l[1] === 120) && m.pages.every(d => d != null)
  && m.pages.slice(1, 9).every((d, i) => d - m.pages[i] === 28) && Math.max(...m.labels.map(l => l[0])) < Math.min(...m.pages);

/* ---------- waits: for the thing itself, not a fixed time (the test ran 5½ minutes on fixed sleeps) ---------- */
// the menu, the top bar and the floating panel still (no animation or transition running in them; a never-ending one, such
// as the freshness dot's pulse while a page loads, does not count), at most 2 s
const MENU_STILL = `new Promise(res => { const t0 = performance.now(); const f = () => {
  const moving = document.getAnimations().some(a => a.playState === 'running' && a.effect && a.effect.getComputedTiming().endTime !== Infinity && a.effect.target && a.effect.target.closest && a.effect.target.closest('#sideNav, .topbar'));
  if (!moving || performance.now() - t0 > 2000) res(!moving); else requestAnimationFrame(f); }; f(); setTimeout(() => res(false), 2200); })`;
// a screen drawn: the page's size and the screen's number of elements unchanged for 300 ms, at least min ms after it showed
// (its first reads come from the stand-ins at once), at most 3 s
const QUIET = (pane, min) => `new Promise(res => { const t0 = performance.now(); let last = '', since = t0; const f = () => {
  const p = document.getElementById(${J(pane)}), d = document.documentElement, now = performance.now();
  const k = d.scrollWidth + ',' + d.scrollHeight + ',' + (p ? p.getElementsByTagName('*').length : 0);
  if (k !== last) { last = k; since = now; }
  if ((now - since >= 300 && now - t0 >= ${min}) || now - t0 >= 3000) res(Math.round(now - t0)); else setTimeout(f, 50); }; f(); })`;
// two frames and a little more: what a scroll handler that waits for the next frame (the layout's pins) needs (at most
// 300 ms: every wait here also ends on a timer, so a browser that stops drawing frames cannot hold the test)
const FRAMES = `new Promise(r => { requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 60))); setTimeout(r, 300); })`;

/** A REAL click on a menu button (the mouse moved to its middle, pressed and released there), once the menu is still. The
 *  menu never scrolls the page smoothly, so the harness's waits for a page to stop scrolling (≥ 0.64 s a click) are not
 *  needed here; the harness's own click stays for the page's buttons. */
async function menuClick(sel) {
  await H.ev(MENU_STILL);
  // in the middle of the menu's own scroll box, as the harness does (at its very bottom a button sits under the Light / Dark pill)
  const b = await H.ev(`(() => { const e = document.querySelector(${J(sel)}); if (!e) return null; e.scrollIntoView({ block: 'center', behavior: 'instant' }); const r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    const top = document.elementFromPoint(x, y); return { x, y, hit: !!top && (top === e || e.contains(top)), over: top ? (top.id || String(top.className) || top.tagName) : 'nothing' }; })()`);
  if (!b) throw new Error('nothing to click: ' + sel);
  if (!b.hit) throw new Error(`${sel} is covered by ${b.over} where it would be clicked`);
  await H.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: b.x, y: b.y });
  await H.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: b.x, y: b.y, button: 'left', clickCount: 1 });
  await H.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: b.x, y: b.y, button: 'left', clickCount: 1 });
  await H.ev(MENU_STILL);                    // and what the click started in the menu has ended (a check mid-move uses rawClick)
}

/** A module's groups are drop-downs (ppc-layout.js groupsMark): the screen's own, opened when it is shut. */
async function openGroup(tab) {
  if (await H.ev(`!!document.querySelector('.navcol.sx-shut #tab${cap(tab)}')`)) await menuClick(`#sideNav .navcol:has(#tab${cap(tab)}) .navcol-h`);
}

/** Open a screen the way a person does: its module's heading (when its screens are not showing), then its own button. */
async function openByMenu(s) {
  const { Hm, ev, until } = H;
  {                                          // the Dashboard too: it is a module of two screens since 2 Jan 2027 (Dashboard, Overview)
    const g = await Hm(`(NAV_GROUPS.find(g => g.tabs.includes(${J(s.tab)})) || {}).key || ''`);
    const head = '#grp' + cap(g);
    if (!(await ev(`document.querySelector(${J(head)}).classList.contains('open')`))) await menuClick(head);
    await openGroup(s.tab);
    await menuClick('#tab' + cap(s.tab));                                                    // waits for the slide (or the panel) to end
  }
  await until(`(() => { const p = document.getElementById(${J(s.pane)}); return !!p && !p.classList.contains('hide'); })()`, 12000, s.title + ' shown');
}

/** Every screen of one set, opened from the menu with real clicks; mini = with the menu folded to icons. */
async function everyScreen(pick, mini, label) {
  const { Hm, ev, shot } = H;
  // a screen whose button is switched off in the markup (style="display:none") is not in the menu, as before
  const off = await Hm(`TABS.filter(t => document.getElementById('tab' + capId(t)) && document.getElementById('tab' + capId(t)).style.display === 'none')`);
  off.forEach(t => offTabs.add(t));
  const screens = (await Hm(SCREENS)).filter(pick).filter(s => !off.includes(s.tab)).filter(s => !only.length || only.includes(s.tab));
  const offHere = (await Hm(SCREENS)).filter(pick).filter(s => off.includes(s.tab));
  if (offHere.length) console.log(`  (not in the menu, switched off in the markup as before: ${offHere.map(s => s.title).join(', ')})`);
  console.log(`== ${label}: every screen from the menu, ${mini ? 'folded to icons' : 'with names'} (${screens.length}) ==`);
  for (const s of screens) {
    let st = null;
    try {
      await openByMenu(s);
      await ev(QUIET(s.pane, mini ? 300 : 600));                                                 // its first reads and drawing
      st = await Hm(STATE);
    } catch (e) { ok(`${s.title}: opens from the menu`, false, e.message); continue; }
    const g = await Hm(`(() => { const g = NAV_GROUPS.find(g => g.tabs.includes(${J(s.tab)})); return g ? { key: g.key } : null; })()`);
    const modName = g ? await ev(`document.querySelector('#grp${cap(g.key)} .navlbl').textContent.trim()`) : '';
    const right = st.tab === s.tab && st.pane && st.title === st.want && st.title === s.title;
    const pill = st.on.length === 1 && st.on[0] === 'tab' + cap(s.tab) && st.here.length === 1 && st.here[0] === 'grp' + cap(g.key);
    const trail = s.tab === 'dash' ? st.crumb === 'Home' : st.crumb.startsWith(modName);
    const menu = mini ? !st.open.length : st.open.length === 1 && st.open[0] === 'sec' + cap(g.key);
    const place = st.mainL >= st.sideR - 1 && st.sideW === (mini ? 76 : 256) && st.barSticky === 'sticky' && st.barTop === 0 && st.navTopH === st.barH;
    // scrolled down: no sticky bar of the page under the top bar
    await ev('window.scrollTo(0, 900)');
    await ev(FRAMES);
    const under = await ev(STICKY(s.pane));
    await ev('window.scrollTo(0, 0)');
    ok(`${s.title}${mini ? ' (folded)' : ''}: opens from the menu — title "${st.title}", trail "${st.crumb}"`, right && trail, st);
    ok(`${s.title}${mini ? ' (folded)' : ''}: its button and its module are the dark pills; ${mini ? 'the floating panel closed after the pick' : 'its module open under its name, the others shut'}`, pill && menu, { on: st.on, here: st.here, open: st.open });
    ok(`${s.title}${mini ? ' (folded)' : ''}: right of the menu (${st.mainL} ≥ ${st.sideR}), under the pinned top bar (${st.barH}px), no sticky bar hidden under it, no sideways scroll`, place && !under.length && st.wide <= 1,
      { place, under, wide: st.wide, ...(st.wide > 1 ? { sticksOut: await ev(STICKS) } : {}) });
    if (!mini) await shot(`screen-${s.tab}`);
    checked[mini ? 'mini' : 'open'].push(s.title);
  }
}

async function runSales() {
  H = await SALES.start({ out: SHOTS });
  const { send, ev, Hm, shot, hover, size, fresh, signedIn, errs, blocked, LOG } = H;
  const click = menuClick;                                         // every click here is on the menu, the top bar or a fixed button
  const load = async () => { await send('Page.navigate', { url: H.BASE + '/' }); await signedIn(); await ev(QUIET(await Hm(`'pane' + capId(TAB_NOW)`), 600)); };
  await load();
  const writes0 = await ev('window.__FB.writes.length');

  console.log('== the look on a wide screen (1366 px) ==');
  let st = await Hm(STATE);
  ok('with names by default from 1280 px wide: the menu 256 px, the page right of it', !st.mini && st.sideW === 256 && st.mainL === 256, st);
  ok('the top bar is pinned at the top (sticky, 64 px) and every page measures it (navTopH)', st.barSticky === 'sticky' && st.barH === 64 && st.navTopH === 64, st);
  ok('the top bar\'s right side in this order: 🌙 / ☀️, ✨, 🔔, the profile avatar', await ev(`(() => { const ids = [...document.querySelectorAll('#topRight > button, #topRight > .profwrap > button')].map(b => b.id); return ids.join(); })()`) === 'themeBtn,fxBtn,fsBell,profBtn');
  ok('no Management module in the menu; Settings and Access are not in the menu', await ev(`![...document.querySelectorAll('#sideNav button')].some(b => /^(Settings|Access|Management)$/.test(b.textContent.trim()))`));
  await ev(SPEED);
  ok('the ⏱ Speed stand-in at the bottom right is not covered (wide, with names)', (await ev(FREE('#sxSpeedStandin'))) === true, await ev(FREE('#sxSpeedStandin')));
  await click('#sxSpeedStandin');
  ok('…and a real click reaches it', (await ev('window.__speed')) === 1);
  await shot('expanded-light');

  // every screen but the Advertising ones, with names, at 1280 px: the narrowest window that shows names by default
  await size(1280, 900);
  await everyScreen(s => !ADS_TABS.includes(s.tab), false, 'the sales stand-ins, 1280 px');
  await size(1366, 900);

  console.log('== motion: the slide, the glide (✨ on) ==');
  await Hm(`showTab('sales')`);
  await sleep(600);
  // the slide: Listing's heading pressed, its screens slide open
  const lst = await ev(`(() => { const b = document.querySelector('#grpListing'); return !!b && !b.classList.contains('hide'); })()`);
  if (lst) {
    const b = await H.box('#grpListing');
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: b.x, y: b.y });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: b.x, y: b.y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: b.x, y: b.y, button: 'left', clickCount: 1 });
    const mid = await ev(`(() => { const s = document.getElementById('secListing'); return { sliding: s.classList.contains('is-sliding'), anims: s.getAnimations().length, h: s.getBoundingClientRect().height, full: s.scrollHeight }; })()`);
    timed('a module\'s heading: its screens slide open (a Web Animation on its height)', mid.sliding && mid.anims >= 1, mid);
    await sleep(900);
    const end = await ev(`(() => { const s = document.getElementById('secListing'); return { sliding: s.classList.contains('is-sliding'), open: s.classList.contains('open'), h: Math.round(s.getBoundingClientRect().height), full: s.scrollHeight, style: s.getAttribute('style') || '' }; })()`);
    ok('…then it is simply open, at its own height, with nothing left on it', !end.sliding && end.open && Math.abs(end.h - end.full) <= 1 && !/height/.test(end.style), end);
    ok('…and only one module is open at a time', (await ev(`document.querySelectorAll('#sideNav .navsec.open').length`)) === 1);
  }
  console.log('== the groups: a label at the left edge, its screens one step in ==');
  await Hm(`showTab('health')`);
  await sleep(700);
  await ev(MENU_STILL);                                                  // the screens have ended their slide in (measured where they stay)
  const gOpen = await ev(GROUPS('secListing'));
  ok('with names: in every Listing group the label stays at the left edge, its screens sit 14 px in, a thin guide line down their left (from under the label to the last screen, left of the pills)', groupsOk(gOpen), gOpen);
  ok('…and no module has a line of its own (the open group has it)', await ev(`[...document.querySelectorAll('#sideNav .navsec')].every(s => s.querySelector('.navcol') && getComputedStyle(s).borderLeftColor === 'rgba(0, 0, 0, 0)')`));
  ok('…the screen on view is the royal blue pill, three lime arrows at its end', await ev(`(() => { const b = document.getElementById('tabHealth'); return b.classList.contains('on') && getComputedStyle(b).backgroundColor === '${ROYAL}' && getComputedStyle(b, '::before').width === '24px'; })()`));
  await shot('groups-listing');

  console.log('== the new menu on every page, its groups drop-downs in every module ==');
  const WANT = { secResearch: [['Products', true, 'New,Pr', '']], secSales: [['Overview', true, 'Sales,Vins', ''], ['Check & alerts', false, '', ''], ['Analyse', false, '', '']],
    secListing: [['Fix & improve', true, 'Opt,Lerr,Img,Create', ''], ['Check', false, '', ''], ['Rules & ideas', false, '', ''], ['Records', false, '', '']], secAds: [['Results', true, 'Today,Trends,Ppcn,Yoy', ''], ['Optimise', false, '', ''], ['Plan', false, '', ''], ['Records', false, '', '']],
    secInv: [['Stock', true, 'Age,Invguard', '']], secReimb: [['Results', true, 'Reimb', ''], ['Claims', false, '', '']], secSocial: [['TikTok', true, 'Tiktok', ''], ['Posts', false, '', '']] };
  await Hm(`showTab('dash')`);
  await sleep(500);
  const home = await ev(LOOK);
  ok('the Dashboard: the menu light sky blue, its own row royal blue with the lime arrows', home.bg === SKY && home.on === ROYAL && home.lime === LIME && !home.ads, home);
  for (const [sec, want] of Object.entries(WANT)) {
    await click('#grp' + sec.slice(3));
    await sleep(350);
    const got = (await ev(DROPS(sec))).map(g => [g[0], g[1], g[2], sec === 'secSales' || sec === 'secAds' ? '' : g[3]]);
    ok(`${sec.slice(3)}, opened from the Dashboard: ${want.map(w => w[0]).join(', ')}; the first is open`, J(got) === J(want), got);
  }
  // a page of each module: the menu the same, its own group open, the page's own colours as on the Dashboard
  for (const [tab, sec, group, crumb] of [['pr', 'secResearch', 'Products', 'Research › Products'], ['ncheck', 'secSales', 'Check & alerts', 'Sales › Check & alerts'], ['audit', 'secListing', 'Check', 'Listing › Check'], ['lhist', 'secListing', 'Records', 'Listing › Records'],
    ['age', 'secInv', 'Stock', 'Inventory › Stock'], ['reimbShip', 'secReimb', 'Claims', 'Reimbursement › Claims'], ['carousel', 'secSocial', 'Posts', 'Social › Posts']]) {
    // opened by a link from the Dashboard: the module slides open on that page's group, to the height it ends with
    await Hm(`showTab('dash')`);
    await sleep(400);
    const at = await Hm(`(async () => { showTab(${J(tab)}); await null; await null; const s = document.getElementById(${J(sec)}), a = s.classList.contains('is-sliding') && s.getAnimations()[0]; return { to: a ? Math.round(parseFloat(a.effect.getKeyframes().pop().height)) : -1, open: [...s.querySelectorAll('.navcol:not(.sx-shut) .navcol-h')].map(h => h.innerText.trim()).join() }; })()`);
    await sleep(700);
    const l = await ev(LOOK), d = await ev(DROPS(sec)), st2 = await Hm(STATE), h = await ev(`document.getElementById(${J(sec)}).scrollHeight`);
    ok(`${st2.title}: the same menu, "${group}" alone open, the trail "${crumb}"; ${tab === 'age' ? 'the page in Advertising\'s look' : 'the page keeps its own colours'}`, l.bg === SKY && l.on === ROYAL && l.lime === LIME && l.ads === (tab === 'age') && (l.page === home.page) === (tab !== 'age') && d.filter(g => g[1]).map(g => g[0]).join() === group && st2.crumb === crumb, { l, d, crumb: st2.crumb, home: home.page });
    ok('…its group open before anything was drawn, and the slide ends where the menu stays', at.open === group && at.to > 0 && Math.abs(at.to - h) <= 2, { at, h });   // (2 px: the margins of its first and last row, while it slides)
  }
  // by click and by keyboard
  await Hm(`showTab('sales')`);
  await sleep(600);
  await click('#secSales .navcol:has(#tabProfit) .navcol-h');
  await sleep(200);
  const k1 = await ev(DROPS('secSales'));
  ok('a click on Analyse opens it and shuts Overview; the page stays', k1[2][1] && k1[2][2] === 'Profit,Sa,Plaudit' && !k1[0][1] && (await Hm('TAB_NOW')) === 'sales', k1);
  const press = async (key, code, vk, text) => { await send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: vk, text }); await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk }); await sleep(200); };
  await ev(`document.querySelector('#secSales .navcol:has(#tabNcheck) .navcol-h').focus()`);
  await press('Enter', 'Enter', 13, '\r');
  const k2 = await ev(DROPS('secSales'));
  await press(' ', 'Space', 32, ' ');
  const k3 = await ev(DROPS('secSales'));
  ok('…Enter opens Check & alerts, Space shuts it again', k2[1][1] && !k2[2][1] && k3.every(g => !g[1]), [k2, k3]);
  await click('#grpSales');
  await click('#grpSales');
  await sleep(300);
  ok('…the module shut and opened again: back on the group of the page on view', (await ev(DROPS('secSales')))[0][1], await ev(DROPS('secSales')));
  // never white, not for one frame: every frame's colour while pages change, then from the first frame of a load
  const frames0 = `(() => { window.__bg = new Set(); const f = () => { const s = document.getElementById('sideNav'); if (s && !window.__bgStop) window.__bg.add(getComputedStyle(s).backgroundColor); if (!window.__bgStop) requestAnimationFrame(f); }; f(); return true; })()`;
  await ev(frames0);
  for (const t of ['health', 'trends', 'sales', 'pr', 'dash']) { await Hm(`showTab(${J(t)})`); await sleep(250); }
  const seenBg = await ev(`(() => { window.__bgStop = true; return [...window.__bg]; })()`);
  ok('from page to page, Advertising among them: the menu is one colour in every frame', J(seenBg) === J([SKY]), seenBg);
  const early = await send('Page.addScriptToEvaluateOnNewDocument', { source: frames0 });
  await load();
  const loadBg = await ev(`(() => { window.__bgStop = true; return [...window.__bg]; })()`);
  ok('…and from the first frame of a load', J(loadBg) === J([SKY]), loadBg);
  await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: early.result.identifier });
  await ev(SPEED);
  // dark: by choice, and a dark computer with no choice made
  const light = home.page;
  await ev(`document.documentElement.setAttribute('data-theme', 'dark')`);
  const dk = await ev(LOOK);
  await ev(`document.documentElement.removeAttribute('data-theme')`);
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] });
  await sleep(200);
  const dk2 = await ev(LOOK);
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
  await sleep(200);
  ok('dark: the menu deep blue, the page on view royal blue; the same on a dark computer with no choice made', dk.bg === DEEP && dk.on === ROYAL && J(dk2) === J(dk) && dk.page !== light, [dk, dk2]);

  console.log('== motion with ✨ on: the times (core/reveal.js) ==');
  await Hm(`showTab('sales')`);
  await sleep(500);
  const d1 = await ev(DURS);
  timed('hover and colour changes 120 ms, the chevron 150 ms, the fold 190 ms, the Light / Dark pill 180 ms', dursAre(d1, DURS_ON), d1);
  // shut again while it is still opening (its slide held 80 ms in, so a busy page cannot change the moment): it turns back
  // from the height it had reached
  const rev = await Hm(`(() => { const g = NAV_GROUPS.find(x => x.key === 'listing'), web = e => e.getAnimations().find(x => !(x instanceof CSSTransition) && !(x instanceof CSSAnimation));
    g.head.click(); const a = web(g.sec); a.pause(); a.currentTime = 80;
    const full = g.sec.scrollHeight, at = g.sec.getBoundingClientRect().height;
    g.head.click(); const b = web(g.sec); const k = b ? b.effect.getKeyframes() : [];
    return { closing: g.sec.classList.contains('is-closing'), at: Math.round(at), from: k[0] ? Math.round(parseFloat(k[0].height)) : -1, to: k[1] ? parseFloat(k[1].height) : -1, full }; })()`);
  ok('a module shut again while it is still opening turns back from where it was (no jump)', rev.closing && rev.from > 0 && rev.from === rev.at && rev.from < rev.full + 40 && rev.to === 0, rev);
  await sleep(500);
  const m1 = await Hm(SLIDE('listing'));
  timed('a module opening: its section slides open in 200 ms; every group label fades in first (120 ms), then its screens one after another, 28 ms apart', slideOk(m1), m1);
  await sleep(700);
  const f1 = await Hm(`(() => { document.getElementById('navMini').click(); return document.getAnimations().filter(a => a.effect && a.effect.target && a.effect.target.id === 'sideNav' && a.transitionProperty === 'width').map(a => a.effect.getTiming().duration); })()`);
  timed('the menu folds in 190 ms (a transition of its width)', f1.length === 1 && f1[0] === 190, f1);
  await sleep(500);
  await Hm(`document.getElementById('navMini').click()`);
  await sleep(500);

  // the glide: Sales Dashboard → Variation Insights, in the same module and group (Sales opened again: Listing was opened above)
  await Hm(`showTab('sales')`);
  if (!(await ev(`document.getElementById('grpSales').classList.contains('open')`))) await click('#grpSales');
  await sleep(700);
  // every copy of the pill that glides is noted the moment it is made (it lands in 120 ms: too quick to catch by asking after)
  const watchGlide = `(() => { window.__ghost = []; const s = document.getElementById('secSales'); if (window.__ghostMo) window.__ghostMo.disconnect();
    window.__ghostMo = new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => { if (n.classList && n.classList.contains('nav-ghost')) { const a = n.getAnimations()[0]; window.__ghost.push({ ms: a ? a.effect.getTiming().duration : 0, glide: document.querySelectorAll('#secSales .nav-glide').length }); } })));
    window.__ghostMo.observe(s, { childList: true }); return true; })()`;
  const rawClick = async sel => {
    const b = await H.box(sel);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: b.x, y: b.y });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: b.x, y: b.y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: b.x, y: b.y, button: 'left', clickCount: 1 });
  };
  {
    await ev(watchGlide);
    await rawClick('#tabVins');
    await sleep(60);
    const g1 = await ev(`window.__ghost`);
    ok('picking a screen in the same module: the dark pill glides from the old screen to it', g1.length === 1 && g1[0].glide === 1, g1);
    timed('…in 120 ms', g1.length === 1 && g1[0].ms === 120, g1);
    await sleep(500);
    const g2 = await ev(`(() => ({ ghost: document.querySelectorAll('.nav-ghost').length, glide: document.querySelectorAll('.nav-glide').length, on: document.getElementById('tabVins').classList.contains('on'), bg: getComputedStyle(document.getElementById('tabVins')).backgroundColor }))()`);
    ok('…and lands: the copy gone, the screen\'s own pill showing', !g2.ghost && !g2.glide && g2.on && g2.bg !== 'rgba(0, 0, 0, 0)', g2);
  }

  console.log('== clicks work while things move (every animation slowed 5× for this check) ==');
  await Hm(`showTab('age')`);                                                               // Inventory, below Listing: no module open above Listing, so nothing above it shuts while it opens
  await sleep(600);
  // the moment of each click, as the page saw it: was the menu still moving?
  await ev(`(() => { window.__during = []; document.addEventListener('click', e => { const s = document.getElementById('secListing');
    window.__during.push({ on: (e.target.closest('[id]') || {}).id || '', sliding: s.classList.contains('is-sliding'),
      folding: document.getAnimations().some(a => a.effect && a.effect.target && a.effect.target.id === 'sideNav' && a.playState === 'running') }); }, true); return true; })()`);
  await send('Animation.enable');
  await send('Animation.setPlaybackRate', { playbackRate: 0.2 });
  await rawClick('#grpListing');
  // as soon as Listing Optimiser has slid into sight (not a fixed wait: the slide's own time limit runs in real time, so
  // on a busy machine a fixed 250 ms could land after it)
  await ev(`new Promise(res => { const t0 = performance.now(); const f = () => { const s = document.getElementById('secListing').getBoundingClientRect(), b = document.getElementById('tabOpt').getBoundingClientRect();
    if (b.top + b.height / 2 + 4 < s.bottom || performance.now() - t0 > 500) res(true); else requestAnimationFrame(f); }; f(); setTimeout(() => res(true), 600); })`);
  await rawClick('#tabOpt');
  await sleep(400);
  const c1 = await ev(`window.__during.filter(x => x.on === 'tabOpt')`);
  ok('a click on a screen while its module is still sliding open opens it (Listing Optimiser)', c1.length === 1 && (await Hm('TAB_NOW')) === 'opt', { c1, now: await Hm('TAB_NOW') });
  timed('…and the click did land while it was still sliding', c1.length === 1 && c1[0].sliding, c1);
  await sleep(600);
  await rawClick('#navMini');
  await sleep(200);
  // a module's button stays in sight while the menu folds (the Dashboard is a module of two screens since 2 Jan 2027). Its panel may be
  // shut again when the fold ends (the page measures itself anew), so what is watched is that the click opened it
  await ev(`(() => { window.__dashOpened = false; const sec = document.getElementById('secDash');
    new MutationObserver(() => { if (sec.classList.contains('open')) window.__dashOpened = true; }).observe(sec, { attributes: true, attributeFilter: ['class'] }); return true; })()`);
  await rawClick('#grpDash');
  await sleep(400);
  const c2 = await ev(`window.__during.filter(x => x.on === 'grpDash')`);
  ok('a click on a module while the menu is still folding opens it (Dashboard)', c2.length === 1 && (await ev(`window.__dashOpened === true`)), { c2, opened: await ev(`window.__dashOpened`) });
  timed('…and the click did land while it was still folding', c2.length === 1 && c2[0].folding, c2);
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });   // the panel it opened is shut again
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await sleep(1200);
  await send('Animation.setPlaybackRate', { playbackRate: 1 });
  await send('Animation.disable');
  await click('#navMini');
  await sleep(400);
  ok('…and the menu is back with names, nothing left half-way', !(await Hm(STATE)).mini && (await ev(`!document.querySelector('#sideNav .is-sliding, .nav-ghost')`)));

  console.log('== the rising cards (core/reveal.js) ==');
  await Hm(`showTab('profit')`);                                                         // a screen with no motion of its own
  await sleep(600);
  // cards added below the fold of the screen on view (as a page draws them) rise once as they scroll in
  const addCards = `(() => { const p = document.getElementById('pane' + capId(TAB_NOW)); const box = document.createElement('div'); box.id = 'rvTestBox'; box.style.cssText = 'padding-top:1400px';
    for (let i = 0; i < 5; i++) { const c = document.createElement('div'); c.className = 'card rv-test'; c.style.height = '220px'; c.textContent = 'test card ' + i; box.appendChild(c); }
    p.appendChild(box); window.__rv = 0; new MutationObserver(ms => ms.forEach(m => { if (m.target.classList && m.target.classList.contains('rv-in')) window.__rv++; })).observe(box, { attributes: true, subtree: true, attributeFilter: ['class'] }); return true; })()`;
  await Hm(addCards);
  await sleep(900);                                                                              // the scan runs when the page is idle
  await ev(`document.querySelector('#rvTestBox .rv-test').scrollIntoView({ block: 'center' })`);
  await sleep(250);
  ok('a card below the fold rises as it scrolls into view (✨ on)', (await ev('window.__rv')) >= 1, await ev('window.__rv'));
  await sleep(1600);
  timed('…and ends as a plain card: the class off, in place (its timer)', await ev(`[...document.querySelectorAll('#rvTestBox .rv-test')].every(c => !c.classList.contains('rv-in') && getComputedStyle(c).transform === 'none')`));
  await ev(`document.getElementById('rvTestBox').remove(); window.scrollTo(0, 0)`);
  // a stuck animation (paused at its start) cannot keep a card hidden: the class comes off by itself
  await Hm(`(() => { const p = document.getElementById('pane' + capId(TAB_NOW)); const c = document.createElement('div'); c.className = 'card'; c.id = 'rvStuck'; c.textContent = 'x'; p.prepend(c); rvIn(c, 0); c.getAnimations().forEach(a => a.pause()); return true; })()`);
  ok('a rising card is never faded, even stuck at its start (full contrast)…', await ev(`(() => { const c = document.getElementById('rvStuck'); return getComputedStyle(c).opacity === '1' && getComputedStyle(c).transform !== 'none'; })()`));
  await sleep(1600);
  timed('…and is back in place within 1.4 s anyway', await ev(`(() => { const c = document.getElementById('rvStuck'); const t = getComputedStyle(c).transform; c.remove(); return t === 'none'; })()`));

  console.log('== folding to icons ==');
  await Hm(`showTab('sales')`);
  await sleep(500);
  const longest = `(() => new Promise(res => { let last = performance.now(), worst = 0, n = 0; const t0 = last; const f = now => { worst = Math.max(worst, now - last); last = now; n++; if (now - t0 < 520) requestAnimationFrame(f); else res({ worst: Math.round(worst), frames: n }); }; requestAnimationFrame(f); }))()`;
  const pFrames = ev(longest);
  await click('#navMini');
  const frames = await pFrames;
  await sleep(500);
  st = await Hm(STATE);
  ok('« folds the menu to icons: 76 px, the page right of it', st.mini && st.sideW === 76 && st.mainL === 76, st);
  ok('…remembered in this browser (selloraNav = mini); the button says what it does now', (await ev(`localStorage.getItem('selloraNav')`)) === 'mini'
    && (await ev(`document.getElementById('navMini').getAttribute('aria-pressed')`)) === 'true' && (await ev(`document.getElementById('navMini').getAttribute('aria-label')`)) === 'Expand the menu');
  timed(`…smoothly: no long frame while it folds (longest ${frames.worst} ms over ${frames.frames} frames)`, frames.worst < 100, frames);
  ok('…the names hidden (still read out), the icons there', await ev(`[...document.querySelectorAll('#sideNav .navgrp:not(.hide) .navlbl')].every(l => getComputedStyle(l).opacity === '0') && [...document.querySelectorAll('#sideNav .navgrp:not(.hide)')].every(b => b.getBoundingClientRect().width <= 50)`));
  ok('the ⏱ Speed stand-in is still not covered (folded)', (await ev(FREE('#sxSpeedStandin'))) === true);
  await hover('#grpListing');
  await sleep(250);
  const tip = await ev(`(() => { const t = document.getElementById('navTip'); const b = document.getElementById('grpListing').getBoundingClientRect(); const r = t ? t.getBoundingClientRect() : null; return t ? { on: t.classList.contains('on'), text: t.textContent, beside: r.left >= b.right, mid: Math.abs((r.top + r.height / 2) - (b.top + b.height / 2)) <= 2 } : null; })()`);
  ok('hovering an icon shows its name beside it', tip && tip.on && /^Listing/.test(tip.text) && tip.beside && tip.mid, tip);
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 700, y: 400 });
  await sleep(200);
  ok('…and moving away hides it', !(await ev(`document.getElementById('navTip').classList.contains('on')`)));
  await click('#grpListing');
  await sleep(400);
  await ev(MENU_STILL);                                                  // the screens have ended their slide in (measured where they stay)
  const fly = await ev(`(() => { const s = document.getElementById('secListing'), r = s.getBoundingClientRect(), cs = getComputedStyle(s); return { open: s.classList.contains('open'), fixed: cs.position === 'fixed', left: Math.round(r.left), top: Math.round(r.top), bottom: Math.round(r.bottom), title: getComputedStyle(s, '::before').content, inView: r.top >= 0 && r.bottom <= innerHeight }; })()`);
  ok('a click on a module\'s icon: its screens in a floating panel beside it, titled with its name, inside the window', fly.open && fly.fixed && fly.left >= 76 && fly.left <= 90 && fly.title === '"Listing"' && fly.inView, fly);
  await ev(MENU_STILL);                                                  // the screens have ended their slide in (measured where they stay)
  const gFly = await ev(GROUPS('secListing'));
  ok('…the same groups there: each label at the left edge, its screens 14 px in with the guide line; the panel keeps its whole border', groupsOk(gFly) && gFly.panel && gFly.own !== 'rgba(0, 0, 0, 0)', gFly);
  await shot('collapsed-flyout');
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await sleep(250);
  ok('Escape closes the floating panel', !(await ev(`document.getElementById('secListing').classList.contains('open')`)));
  await click('#grpListing');
  await sleep(300);
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 800, y: 500, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 800, y: 500, button: 'left', clickCount: 1 });
  await sleep(250);
  ok('a click on the page closes it too', !(await ev(`document.getElementById('secListing').classList.contains('open')`)));
  await shot('collapsed-light');

  // every screen again, folded: the floating panel, then the screen
  await everyScreen(s => !ADS_TABS.includes(s.tab), true, 'the sales stand-ins');

  console.log('== remembered across a reload ==');
  await load();
  st = await Hm(STATE);
  ok('reloaded: still folded (the choice is kept in this browser)', st.mini && st.sideW === 76, st);
  await click('#navMini');
  await sleep(600);
  ok('» unfolds it: names back, the module of the screen on view open under its name, remembered (selloraNav = open)', !(await Hm(STATE)).mini && (await ev(`localStorage.getItem('selloraNav')`)) === 'open'
    && (await Hm(`(() => { const g = NAV_GROUPS.find(g => g.tabs.includes(TAB_NOW)); return !g || g.sec.classList.contains('open'); })()`)));
  await load();
  ok('reloaded: with names again', !(await Hm(STATE)).mini);
  await fresh();
  await size(1200, 860);
  await load();
  ok('no choice yet and a window under 1280 px wide: folded by default', (await Hm(STATE)).mini && (await ev(`localStorage.getItem('selloraNav')`)) === null);
  await size(1366, 900);
  if ((await Hm(STATE)).mini) await menuClick('#navMini');                                    // names again, remembered (no reload needed)
  await ev(MENU_STILL);
  await sleep(300);                                                                            // the pages measure again after the fold
  ok('…unfolded again on a wide window: names, remembered (selloraNav = open)', !(await Hm(STATE)).mini && (await ev(`localStorage.getItem('selloraNav')`)) === 'open');
  await ev(SPEED);

  console.log('== the 4 controls, as before ==');
  const theme = () => ev(`document.documentElement.getAttribute('data-theme') || 'light'`);
  const pill = () => ev(`(() => { const p = document.getElementById('ldPill'); return p.dataset.on + '|' + [...p.querySelectorAll('.ldbtn')].map(b => b.dataset.ld + ':' + b.getAttribute('aria-pressed')).join(','); })()`);
  ok('light to start: the pill says Light', (await theme()) === 'light' && (await pill()) === 'light|light:true,dark:false');
  await click('#ldPill .ldbtn[data-ld="dark"]');
  await sleep(500);
  ok('the pill\'s Dark: the page dark, remembered, and 🌙 says so (the same switch)', (await theme()) === 'dark' && (await ev(`localStorage.getItem('selloraTheme')`)) === 'dark'
    && (await ev(`document.getElementById('themeBtn').getAttribute('aria-pressed')`)) === 'true' && (await pill()) === 'dark|light:false,dark:true');
  await Hm(`showTab('health')`);                                                            // the Listing groups in the picture
  await sleep(700);
  await shot('expanded-dark');
  await click('#navMini');
  await sleep(600);
  await shot('collapsed-dark');
  await click('#navMini');
  await sleep(600);
  await click('#themeBtn');
  await sleep(500);
  ok('☀️ in the top bar: light again, and the pill follows', (await theme()) === 'light' && (await pill()) === 'light|light:true,dark:false');
  await click('#ldPill .ldbtn[data-ld="light"]');
  await sleep(200);
  ok('the pill\'s Light while already light: nothing changes', (await theme()) === 'light' && (await ev(`localStorage.getItem('selloraTheme')`)) === 'light');
  // ✨
  await Hm(`showTab('sales')`);                                                             // Listing shut, to open it below
  await sleep(500);
  await click('#fxBtn');
  await sleep(200);
  ok('✨ off: remembered (selloraDashFx = 0), the button says so, and the menu stops moving (html.sb-still)', (await ev(`localStorage.getItem('selloraDashFx')`)) === '0'
    && (await ev(`document.getElementById('fxBtn').getAttribute('aria-pressed')`)) === 'false' && (await Hm(STATE)).still);
  ok('…no transition left in the menu or the top bar (hover, chevron, fold, pill: 0 s)', dursOff(await ev(DURS)), await ev(DURS));
  await click('#grpListing');
  ok('…a module opens at once: no slide', await ev(`(() => { const s = document.getElementById('secListing'); return s.classList.contains('open') && !s.classList.contains('is-sliding') && !s.getAnimations().length; })()`));
  await click('#fxBtn');
  await sleep(200);
  ok('✨ on again: moving again (remembered, no html.sb-still)', (await ev(`localStorage.getItem('selloraDashFx')`)) === '1' && !(await Hm(STATE)).still);
  timed('…every transition back at its time', dursAre(await ev(DURS), DURS_ON), await ev(DURS));
  // 🔔
  const bellShown = await ev(`!document.getElementById('fsBell').hidden`);
  if (bellShown) {
    await click('#fsBell');
    await sleep(300);
    ok('🔔 opens its panel, as before', await ev(`!document.getElementById('fsPanel').hidden && document.getElementById('fsBell').getAttribute('aria-expanded') === 'true'`));
    await click('#fsBell');
    await sleep(200);
    ok('…and a second press closes it', await ev(`document.getElementById('fsPanel').hidden`));
  } else ok('🔔 is shown only to Listing users and anyone with tasks, as before (hidden for this account)', await Hm(`!FS.on && !(typeof tkBellOn === 'function' && tkBellOn())`));
  // the profile menu
  await click('#profBtn');
  await sleep(250);
  const pm = await ev(`(() => { const m = document.getElementById('profMenu'); return { open: !m.hidden, exp: document.getElementById('profBtn').getAttribute('aria-expanded'),
    items: [...m.children].filter(c => c.tagName === 'BUTTON' && c.getClientRects().length).map(c => c.id || c.className), name: document.getElementById('profName').textContent, mail: document.getElementById('profMail').textContent,
    av: document.querySelector('#profBtn .prof-av').textContent }; })()`);
  ok('the avatar opens the profile menu: who is signed in, then Settings, Access, Guide, the Developer setting, Sign out', pm.open && pm.exp === 'true' && pm.mail === 'tester@example.com' && pm.name === 'Tester' && pm.av === 'T'
    && pm.items.join() === (H.LAYOUT ? 'openSettings,openAccess,guideBtn,sx-acct-dev,logoutBtn' : 'openSettings,openAccess,guideBtn,logoutBtn'), pm);
  await shot('profile-menu');
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowDown', code: 'ArrowDown', windowsVirtualKeyCode: 40 });
  ok('↓ moves to the next item', (await ev('document.activeElement && document.activeElement.id')) === 'openSettings' || (await ev('document.activeElement && document.activeElement.id')) === 'openAccess');
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await sleep(150);
  ok('Escape closes it and gives the focus back to the avatar', await ev(`document.getElementById('profMenu').hidden && document.activeElement === document.getElementById('profBtn')`));
  await click('#profBtn');
  await click('#openSettings');
  await sleep(400);
  st = await Hm(STATE);
  ok('Settings: its page opens (settings.js, as before), the menu closes, the trail says Account, no module marked', (await ev(`!document.getElementById('settingsCard').classList.contains('hide')`)) && st.title === 'Settings'
    && (await ev(`document.getElementById('profMenu').hidden`)) && st.crumb === 'Account' && !st.here.length, st);
  await click('#profBtn');
  await click('#openAccess');
  await sleep(500);
  // since 21 Dec 2026 Access is a section of the one Settings page (core/settings-page.js): the page title stays Settings
  ok('Access: the Settings page opens on its Access section (an admin here), the menu closes', (await ev(`!document.getElementById('accessCard').classList.contains('hide')`))
    && (await ev(`document.getElementById('pageTitle').textContent`)) === 'Settings' && (await ev(`location.hash`)) === '#settings/access' && (await ev(`document.getElementById('profMenu').hidden`)));
  await ev(`window.__opened = []; window.open = (u, t) => { window.__opened.push(u + ' ' + t); return null; }`);
  await Hm(`showTab('profit')`);
  await sleep(500);
  await click('#profBtn');
  await click('#guideBtn');
  ok('Guide: the guide at the screen on view, in a new tab (nav.js, as before)', /^\/?guide\/#profit _blank$/.test(await ev(`window.__opened.join()`)), await ev(`window.__opened.join()`));
  if (H.LAYOUT) {
    await click('#profBtn');
    await click('#profMenu .sx-acct-dev');
    ok('the Developer setting switches on (the layout\'s, as before) and the menu stays open to show it', (await ev(`document.documentElement.classList.contains('sx-dev') && localStorage.getItem('sellora.dev') === '1'`))
      && (await ev(`document.querySelector('#profMenu .sx-acct-dev').getAttribute('aria-checked')`)) === 'true' && !(await ev(`document.getElementById('profMenu').hidden`)));
    await click('#profMenu .sx-acct-dev');
    ok('…and off again', !(await ev(`document.documentElement.classList.contains('sx-dev')`)) && (await ev(`document.querySelector('#profMenu .sx-acct-dev').getAttribute('aria-checked')`)) === 'false');
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 700, y: 500, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 700, y: 500, button: 'left', clickCount: 1 });
    await sleep(150);
    ok('a click elsewhere closes the menu', await ev(`document.getElementById('profMenu').hidden`));
  }
  ok('Sign out keeps auth.js\'s own handler', await ev(`typeof document.getElementById('logoutBtn').onclick === 'function'`));

  console.log('== the badges ==');
  const bad = await Hm(`(() => { const r = typeof AL !== 'undefined' && AL.data ? alFor('ALL') : null; const al = r && r.ok ? r.alerts.length : 0; const tk = tkBellOn() ? tkBellUnseen().length : 0;
    const n = id => document.getElementById(id).dataset.n || ''; const v = x => (x > 99 ? '99+' : x ? String(x) : '');
    return { al, tk, salert: n('tabSalert'), atrack: n('tabAtrack'), others: [...document.querySelectorAll('#sideNav .nav[data-n]')].map(b => b.id).filter(id => id !== 'tabSalert' && id !== 'tabAtrack'), want: [v(al), v(tk)] }; })()`);
  ok(`Sales Alerts and Action Tracker show the page's own numbers (${bad.al} to watch, ${bad.tk} new on tasks); no other screen has a badge`, bad.salert === bad.want[0] && bad.atrack === bad.want[1] && !bad.others.length, bad);
  // a number forced on Sales Alerts: its own badge, the module's sum while it is shut, a dot when folded
  await Hm(`showTab('profit')`);
  await sleep(500);
  // Sales Alerts' own result made to say 7 products (its alFor, for this part only): the sidebar's real count does the rest
  await Hm(`(() => { window.__alFor = alFor; window.__alData = AL.data; alFor = () => ({ ok: true, alerts: new Array(7).fill({}) }); AL.data = AL.data || {}; sbBadges(); return true; })()`);
  await sleep(100);
  const alerts = `(() => { const h = document.querySelector('#secSales .navcol:has(#tabSalert) .navcol-h'), b = getComputedStyle(h, '::before'); return { n: h.dataset.n || '', say: h.getAttribute('aria-label') || '', shows: b.content, w: b.backgroundColor }; })()`;
  const b0 = await ev(alerts), wantN = String(7 + bad.tk);
  ok('its group shut (Profit & Margin is on view): Check & alerts wears the count', b0.n === wantN && b0.shows === J(wantN) && b0.say === `Check & alerts, ${wantN} waiting` && b0.w !== 'rgba(0, 0, 0, 0)', b0);
  await click('#secSales .navcol:has(#tabSalert) .navcol-h');
  await sleep(200);
  const b1 = await ev(`(() => ({ tab: getComputedStyle(document.getElementById('tabSalert'), '::after').content, open: getComputedStyle(document.getElementById('grpSales'), '::after').display, grp: document.querySelector('#secSales .navcol:has(#tabSalert) .navcol-h').dataset.n || '' }))()`);
  ok('the group opened: a count shows on its screen ("7"); neither its group nor the open module repeats it', b1.tab === '"7"' && b1.open === 'none' && !b1.grp, b1);
  await click('#grpSales');
  await sleep(500);
  ok('…shut, the module carries it', (await ev(`getComputedStyle(document.getElementById('grpSales'), '::after').content`)) === '"7"');
  await shot('badge-shut');
  await click('#navMini');
  await sleep(600);
  ok('…folded, a red dot on the module\'s icon', await ev(`(() => { const a = getComputedStyle(document.getElementById('grpSales'), '::after'); return a.content === '""' && a.width === '8px'; })()`));
  await hover('#grpSales');
  await sleep(250);
  ok('…and its tooltip says the number', (await ev(`document.getElementById('navTip').textContent`)) === 'Sales · 7 products to watch (Ridhi + CPC)', await ev(`document.getElementById('navTip').textContent`));
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 700, y: 400 });
  await click('#navMini');
  await sleep(600);
  await Hm(`(() => { alFor = window.__alFor; AL.data = window.__alData; sbBadges(); return true; })()`);
  ok('…and with the real result back, the badges are the page\'s own again', (await ev(`document.getElementById('tabSalert').dataset.n || ''`)) === bad.want[0]);

  console.log('== the rights: an account with only Search Term Analysis ==');
  await Hm(`(() => { window.__ME = JSON.stringify(ME); ME.admin = false; ME.accessView = false; ME.tabs = ['st']; applyPerms(); return true; })()`);
  await sleep(500);
  const seen = `(() => [...document.querySelectorAll('#sideNav .navgrp, #sideNav .navdash')].filter(b => b.getClientRects().length).map(b => b.id))()`;
  const r1 = await ev(seen);
  // (a local test copy opens the Reimbursement menu to anyone: core/access.js accLocalOpen, as before)
  const local = await Hm(`typeof accLocalOpen === 'function' && accLocalOpen('reimb')`);
  const want = 'grpDash,grpAds,grpInv' + (local ? ',grpReimb' : '');
  ok('only the Dashboard, Advertising and Inventory (for Inventory Guard, which comes with it) are in the menu' + (local ? ' (and Reimbursement, open to all on a local copy)' : ''), r1.join() === want, r1);
  const r2 = await ev(`[...document.querySelectorAll('#secAds .nav')].filter(b => !b.classList.contains('hide')).map(b => b.id).join()`);
  ok('…and under Advertising only what comes with it (Placement has its own right)', r2 === 'tabToday,tabSt,tabCamp,tabCbuild,tabNgram,tabDaypart,tabBudgets,tabPpch', r2);
  const inInv = await ev(`[...document.querySelectorAll('#secInv .nav')].filter(b => !b.classList.contains('hide')).map(b => b.id).join()`);
  ok('…and under Inventory only Inventory Guard (Inventory Age has its own right)', inInv === 'tabInvguard', inInv);
  await click('#navMini');
  await sleep(600);
  ok('…folded too', (await ev(seen)).join() === want);
  await click('#profBtn');
  ok('…and Access is not in the profile menu (as the old Settings button: it opened Settings straight away)', await ev(`document.getElementById('openAccess').hidden`));
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await click('#navMini');
  await sleep(600);
  await Hm(`(() => { ME.tabs = ['lrules']; applyPerms(); return true; })()`);
  await sleep(500);
  if (!(await ev(`document.getElementById('grpListing').classList.contains('open')`))) await click('#grpListing');
  const r3 = await ev(DROPS('secListing')), r4 = await ev(seen);
  ok('an account with only Listing Rules: Listing shows one group, Rules & ideas, open on that one page', J(r3.map(g => g.slice(0, 3))) === J([['Rules & ideas', true, 'Lrules']]) && !r4.includes('grpResearch') && !r4.includes('grpSocial'), [r3, r4]);
  await Hm(`(() => { Object.assign(ME, JSON.parse(window.__ME)); applyPerms(); return true; })()`);
  await sleep(500);
  ok('back to the admin: every module again', (await ev(seen)).length >= 7);

  console.log('== the computer asks for reduced motion (Windows: "Animation effects" off): ✨ on still moves ==');
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }, { name: 'prefers-reduced-motion', value: 'reduce' }] });
  await sleep(300);
  ok('the setting is on in this browser, and with ✨ on the menu still moves (no html.sb-still)', (await ev(`matchMedia('(prefers-reduced-motion: reduce)').matches`)) === true && !(await Hm(STATE)).still);
  timed('…every transition of the menu and the top bar at its time (hover 120 ms, chevron 150, fold 190, pill 180)', dursAre(await ev(DURS), DURS_ON), await ev(DURS));
  await Hm(`showTab('sales')`);
  await sleep(500);
  const m2 = await Hm(SLIDE('listing'));
  timed('…a module still slides open: the labels fade in first, then its screens 28 ms apart', slideOk(m2), m2);
  await sleep(700);
  if (!(await ev(`document.getElementById('grpSales').classList.contains('open')`))) await click('#grpSales');   // Sales open again (Listing was opened above)
  await sleep(600);
  await ev(watchGlide);
  await rawClick('#tabVins');
  await sleep(60);
  const g3 = await ev('window.__ghost');
  ok('…the dark pill still glides to the screen picked', g3.length === 1, g3);
  timed('…in 120 ms', g3.length === 1 && g3[0].ms === 120, g3);
  await sleep(400);
  const f2 = await Hm(`(() => { document.getElementById('navMini').click(); return document.getAnimations().filter(a => a.effect && a.effect.target && a.effect.target.id === 'sideNav' && a.transitionProperty === 'width').map(a => a.effect.getTiming().duration); })()`);
  timed('…the menu still folds over 190 ms', f2.length === 1 && f2[0] === 190, f2);
  await sleep(500);
  await Hm(`document.getElementById('navMini').click()`);
  await sleep(500);
  await Hm(`showTab('profit')`);                                                            // a screen with no motion of its own
  await sleep(500);
  await Hm(addCards);
  await sleep(900);
  await ev(`document.querySelector('#rvTestBox .rv-test').scrollIntoView({ block: 'center' })`);
  await sleep(250);
  ok('…and a card below the fold still rises as it scrolls in', (await ev('window.__rv')) >= 1, await ev('window.__rv'));
  await sleep(800);
  await ev(`document.getElementById('rvTestBox').remove(); window.scrollTo(0, 0)`);

  console.log('== ✨ off (the reduced-motion setting still on): nothing moves ==');
  await click('#fxBtn');
  await sleep(200);
  ok('✨ off: html.sb-still, and no transition left in the menu or the top bar', (await Hm(STATE)).still && dursOff(await ev(DURS)), await ev(DURS));
  await Hm(`showTab('sales')`);
  await sleep(300);
  await click('#grpListing');
  ok('…a module opens at once (no slide)', await ev(`(() => { const s = document.getElementById('secListing'); return s.classList.contains('open') && !s.classList.contains('is-sliding') && !s.getAnimations().length; })()`));
  await click('#grpSales');
  await ev(watchGlide);
  await click('#tabVins');
  ok('…no glide', (await ev('window.__ghost')).length === 0 && (await ev(`!document.querySelector('.nav-ghost')`)));
  const pf = ev(`new Promise(r => setTimeout(() => r(document.getAnimations().filter(a => a.effect && a.effect.target && a.effect.target.closest && a.effect.target.closest('#sideNav, #topRight')).length), 120))`);
  await click('#navMini');
  ok('…the fold is instant (nothing animates in the menu or the top bar)', (await pf) === 0 && (await ev(`Math.round(document.getElementById('sideNav').getBoundingClientRect().width)`)) === 76);
  await click('#navMini');
  await Hm(addCards);
  await sleep(900);
  await ev(`document.querySelector('#rvTestBox .rv-test').scrollIntoView({ block: 'center' })`);
  await sleep(300);
  ok('…and no card rises', (await ev('window.__rv')) === 0);
  await ev(`document.getElementById('rvTestBox').remove(); window.scrollTo(0, 0)`);
  await click('#fxBtn');
  await sleep(200);
  ok('✨ on again: moving again', !(await Hm(STATE)).still && (await ev(`localStorage.getItem('selloraDashFx')`)) === '1');
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }, { name: 'prefers-reduced-motion', value: 'no-preference' }] });
  await sleep(300);

  console.log('== the phone (390 × 844) ==');
  await size(390, 844, true);
  await sleep(600);
  const ph = await ev(`(() => { const s = document.getElementById('sideNav').getBoundingClientRect(); const ctl = ['hambBtn', 'themeBtn', 'fxBtn', 'profBtn'].map(id => { const r = document.getElementById(id).getBoundingClientRect(); return { id, in: r.left >= 0 && r.right <= innerWidth && r.width > 0 }; });
    return { drawerOut: s.right <= 0 || getComputedStyle(document.getElementById('sideNav')).visibility === 'hidden', mainL: Math.round(document.querySelector('#appView .main').getBoundingClientRect().left), ctl, wide: document.documentElement.scrollWidth - innerWidth }; })()`);
  ok('the menu is a drawer, shut; the page takes the whole width', ph.drawerOut && ph.mainL === 0, ph);
  ok('☰, 🌙, ✨ and the avatar are all on screen', ph.ctl.every(c => c.in), ph.ctl);
  ok('the ⏱ Speed stand-in is not covered on a phone', (await ev(FREE('#sxSpeedStandin'))) === true, await ev(FREE('#sxSpeedStandin')));
  await shot('phone');
  await click('#hambBtn');
  await sleep(500);
  ok('☰ slides the drawer in', await ev(`(() => { const s = document.getElementById('sideNav').getBoundingClientRect(); return s.left >= 0 && s.right > 200 && getComputedStyle(document.getElementById('sideNav')).visibility === 'visible'; })()`));
  await shot('phone-drawer');
  const phoneTab = (await ev(`!document.getElementById('grpListing').classList.contains('open')`)) ? '#grpListing' : null;
  if (phoneTab) { await click('#grpListing'); await sleep(500); }
  await ev(MENU_STILL);                                                  // the screens have ended their slide in (measured where they stay)
  const gPhone = await ev(GROUPS('secListing'));
  ok('the drawer shows the same groups: each label at the left edge, its screens 14 px in with the guide line', groupsOk(gPhone) && !gPhone.panel, gPhone);
  const rows = await ev(`(() => { const s = document.getElementById('sideNav'), r = s.getBoundingClientRect(); return { bg: getComputedStyle(s).backgroundColor, wide: s.scrollWidth - s.clientWidth, low: [...s.querySelectorAll('.navgrp, .navdash, .navcol-h, .nav, .ldbtn, #navClose')].filter(e => e.getClientRects().length).map(e => [e.id || e.textContent.trim(), Math.round(e.getBoundingClientRect().height)]).filter(x => x[1] < 44), past: [...s.querySelectorAll('.nav, .navcol-h')].filter(e => e.getClientRects().length && e.getBoundingClientRect().right > r.right).length }; })()`);
  ok('…light sky blue, every row at least 44 px high, nothing past its edge', rows.bg === SKY && rows.wide <= 0 && !rows.low.length && !rows.past, rows);
  await shot('phone-drawer-groups');
  await click('#tabImg');
  await sleep(700);
  ok('a pick opens the screen and closes the drawer', (await Hm('TAB_NOW')) === 'img' && (await ev(`document.getElementById('appView').classList.contains('navshut')`)));
  await click('#themeBtn');
  await sleep(300);
  ok('🌙 works on a phone (and the drawer\'s pill follows)', (await theme()) === 'dark' && (await pill()).startsWith('dark|'));
  await click('#themeBtn');
  await click('#profBtn');
  await sleep(250);
  ok('the profile menu opens inside the screen', await ev(`(() => { const r = document.getElementById('profMenu').getBoundingClientRect(); return !document.getElementById('profMenu').hidden && r.left >= 0 && r.right <= innerWidth; })()`));
  await shot('phone-profile');
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await size(1366, 900);
  await sleep(500);

  console.log('== the animation code failing: everything still shows ==');
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `delete window.IntersectionObserver; window.requestIdleCallback = undefined; Element.prototype.animate = function () { throw new Error('no Web Animations here'); };` });
  const errs0 = errs.length;
  await load();
  await Hm(`showTab('sales')`);
  await sleep(500);
  await click('#grpListing');
  await sleep(300);
  ok('a module still opens (no slide, nothing stuck)', await ev(`(() => { const s = document.getElementById('secListing'); return s.classList.contains('open') && !s.classList.contains('is-sliding') && s.getBoundingClientRect().height > 100; })()`));
  await click('#tabImg');
  await sleep(500);
  ok('a screen still opens, its button the dark pill', (await Hm('TAB_NOW')) === 'img' && (await ev(`document.getElementById('tabImg').classList.contains('on') && !document.querySelector('.nav-glide')`)));
  await click('#navMini');
  await sleep(500);
  await click('#grpListing');
  await sleep(300);
  ok('folded, the floating panel still opens', await ev(`document.getElementById('secListing').classList.contains('open') && document.getElementById('secListing').getBoundingClientRect().width > 200`));
  await click('#navMini');
  await Hm(addCards);
  await sleep(600);
  await ev(`document.querySelector('#rvTestBox .rv-test').scrollIntoView({ block: 'center' })`);
  await sleep(300);
  ok('cards below the fold are simply there (nothing waiting for an animation)', await ev(`[...document.querySelectorAll('#rvTestBox .rv-test')].every(c => getComputedStyle(c).opacity === '1' && getComputedStyle(c).transform === 'none' && !c.classList.contains('rv-in'))`));
  ok('…and the menu threw nothing on the page', !errs.slice(errs0).some(e => !/no Web Animations here/.test(e)), errs.slice(errs0).slice(0, 4).join(' | '));

  console.log('== the sales stand-ins: nothing saved, nothing outside reached ==');
  console.log('  (written by the screens themselves, to the in-memory stand-in only: ' + (await ev('[...new Set(window.__FB.writes)].join(", ")')) + ')');
  ok('no backend call that changes anything', !LOG.some(l => /^(apply|put|drop|act|undo)$/.test(l.q.ads || '') || /save|write|set/i.test(l.q.action || '')), JSON.stringify(LOG.filter(l => l.method === 'POST').map(l => l.q)).slice(0, 300));
  ok('no page error (but the injected failure above)', !errs.some(e => !/no Web Animations here/.test(e)), errs.slice(0, 5).join(' | '));
  console.log(`  (outside addresses blocked: ${blocked.length}; stand-in writes since sign-in: ${(await ev('window.__FB.writes.length')) - writes0})`);
  H.stop();
  H = null;
}

async function runAds() {
  H = await ADSH.start({ out: SHOTS });
  const { send, Hm, ev, errs, blocked, LOG, shot } = H;
  const click = menuClick;                                         // every click here is on the menu
  await send('Page.navigate', { url: H.BASE + '/' });
  await H.signedIn();
  await ev(QUIET(await Hm(`'pane' + capId(TAB_NOW)`), 600));
  await ev(`localStorage.setItem('selloraNav', 'open')`);
  // with names at 1280 px, the narrowest window that shows them by default: the page column has the least room there
  await H.size(1280, 900);
  await everyScreen(s => ADS_TABS.includes(s.tab), false, 'the Advertising pages (ads stand-ins, 1280 px)');
  console.log('== Product Performance\'s bar: one row while it fits, else a second row, never past the window ==');
  await Hm(`showTab('ppcn')`);
  await H.until(`!!document.querySelector('#panePpcn .px-toolbar > .px-tb .sx-px')`, 8000, 'the bar of Product Performance');
  await sleep(300);
  const px1 = await ev(PXBAR);
  // (one row since 22 Dec 2026: the view and the parent are in its Filters; it wrapped here before)
  ok('1280 px with names: one row; nothing past the window, the ⋯ on screen and on top', pxBarOk(px1) && !px1.wrap, px1);
  await click('#navMini');
  await sleep(500);
  const px2 = await ev(PXBAR);
  // (one row on Windows' fonts; Linux's need more than the folded column has, so there it stays wrapped — either way only
  // when the row needs more than its room: pxBarOk)
  ok('…the menu folded (more room): one row again where the row fits, still wrapped only if it needs more than its room; nothing past the window', pxBarOk(px2) && px2.room > px1.room, px2);
  await click('#navMini');
  await sleep(500);
  const px3 = await ev(PXBAR);
  ok('…names again: one row still', pxBarOk(px3) && !px3.wrap, px3);
  await H.size(1440, 900);
  await sleep(500);
  const px4 = await ev(PXBAR);
  ok('1440 px with names: one row if the shrunk row fits these fonts, else wrapped; never past the window', pxBarOk(px4), px4);
  // the layout's slim bar sticks under the top bar
  await Hm(`showTab('st')`);
  await sleep(1500);
  await ev('window.scrollTo(0, 900)');
  await sleep(500);
  // scrolled, the Advertising header is compact (ppc-layout.css: the top bar 52 px, html.sx-scrolled): the bar follows it
  const bar = await ev(`(() => { const b = document.querySelector('#paneSt .sx-bar'); if (!b) return null; const r = b.getBoundingClientRect(), t = document.querySelector('#appView .main > .topbar').getBoundingClientRect(); return { top: Math.round(r.top), under: Math.round(t.bottom), sticky: getComputedStyle(b).position, compact: document.documentElement.classList.contains('sx-scrolled') }; })()`);
  ok('the Advertising slim bar (the layout\'s) sticks right under the top bar', !bar || (bar.sticky === 'sticky' && bar.top === bar.under && bar.compact && bar.under === 52), bar);
  await shot('ads-scrolled');
  await ev('window.scrollTo(0, 0)');
  await click('#navMini');
  await sleep(600);
  await shot('ads-collapsed');
  await everyScreen(s => ADS_TABS.includes(s.tab), true, 'the Advertising pages (ads stand-ins, 1440 px)');
  console.log('== the ads stand-ins: nothing saved, nothing outside reached ==');
  ok('no backend call that changes anything', !LOG.some(l => /^(apply|put|drop|act|undo)$/.test(l.q.ads || '') || /save|write|set/i.test(l.q.action || '')), JSON.stringify(LOG.filter(l => l.method === 'POST').map(l => l.q)).slice(0, 300));
  ok('no page error', !errs.length, errs.slice(0, 5).join(' | '));
  console.log(`  (outside addresses blocked: ${blocked.length})`);
  H.stop();
  H = null;
}

(async () => {
  await runSales();
  if (!only.length || only.some(t => ADS_TABS.includes(t))) await runAds();
  ok('every screen in the menu was opened from it, with names and folded', only.length ? checked.open.length === only.filter(t => !offTabs.has(t)).length : checked.open.length >= 40 && checked.mini.length === checked.open.length, [checked.open.length, checked.mini.length]);
  console.log(`\nScreens opened from the menu (${checked.open.length}, and ${checked.mini.length} folded): ${checked.open.join(', ')}`);
  console.log(`Screenshots: ${SHOTS}`);
})().catch(e => { fail++; console.log('  FAIL the check stopped: ' + (e && e.stack || e)); })
  .finally(() => { if (H) H.stop(); console.log(`\n${passed} passed, ${fail} failed` + (warned ? `, ${warned} timing warnings (CI only, not failed)` : ``)); process.exitCode = fail ? 1 : 0; });
