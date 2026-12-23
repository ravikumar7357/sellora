/* OUR OWN TEST: the sidebar (UI 6, 17–18 Dec 2026) without a browser — the markup, the order the files run in, the logic of
 * core/nav.js (navTopH, navFly), core/sidebar.js (the remembered fold, the badges) and core/reveal.js (✨ the one motion switch,
 * the times, the labels-first cascade), run on stand-ins; the CSS of the groups (screens one step in, the guide line).
 * The real clicks on every screen are in tests/sellora-sidebar-chrome-test.js.
 *   node tests/sellora-sidebar-test.js */
'use strict';
const fs = require('fs'), path = require('path');
const FRONT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + JSON.stringify(extra) : '')); } };
const read = f => fs.readFileSync(path.join(FRONT, f), 'utf8');
const html = read('src/index.html'), css = read('src/styles.css'), nav = read('src/app/core/nav.js');
const sb = read('src/app/core/sidebar.js'), rv = read('src/app/core/reveal.js');
// one top-level function of a file, by name (from "function name(" to the first "}" at the start of a line)
const fnSrc = (src, name) => { const i = src.indexOf('\nfunction ' + name + '('); if (i < 0) return ''; return src.slice(i + 1, src.indexOf('\n}\n', i) + 2); };

console.log('== the markup ==');
const ids = ['sideNav', 'navMini', 'navClose', 'tabDash', 'ldPill', 'navScrim', 'hambBtn', 'pageCrumb', 'pageTitle', 'topRight', 'envSlot', 'themeBtn', 'fxBtn', 'fsBell', 'fsPanel',
  'profBtn', 'profMenu', 'profWho', 'profName', 'profMail', 'openSettings', 'openAccess', 'guideBtn', 'logoutBtn', 'toggleSettings', 'setMenu'];
ok('every piece of the sidebar and the top bar is on the page, once', ids.every(id => (html.match(new RegExp(`id="${id}"`, 'g')) || []).length === 1), ids.filter(id => (html.match(new RegExp(`id="${id}"`, 'g')) || []).length !== 1));
const top = html.slice(html.indexOf('id="topRight"'), html.indexOf('</main>'));
const at = id => top.indexOf(`id="${id}"`);
ok('the top bar\'s right side, in this order: the test pill\'s place, 🌙 / ☀️, ✨, 🔔, the profile menu', at('envSlot') > 0 && at('envSlot') < at('themeBtn') && at('themeBtn') < at('fxBtn') && at('fxBtn') < at('fsBell') && at('fsBell') < at('profBtn'));
const menu = html.slice(html.indexOf('id="profMenu"'), html.indexOf('</div>\n      </div>', html.indexOf('id="profMenu"')) > 0 ? html.indexOf('</div>\r\n      </div>', html.indexOf('id="profMenu"')) : undefined);
const m = id => menu.indexOf(`id="${id}"`);
ok('the profile menu: who, Settings, Access, Guide, a line, Sign out (the old Settings menu kept, hidden)', m('profWho') > 0 && m('profWho') < m('openSettings') && m('openSettings') < m('openAccess')
  && m('openAccess') < m('guideBtn') && m('guideBtn') < menu.indexOf('prof-sep') && menu.indexOf('prof-sep') < m('logoutBtn') && /<div class="setwrap hide" aria-hidden="true">/.test(menu));
ok('…a real menu: role="menu", its items role="menuitem", the avatar says it opens one', /id="profMenu" class="profmenu" role="menu"/.test(html) && /id="profBtn"[^>]*aria-haspopup="menu"[^>]*aria-controls="profMenu"/.test(html)
  && ['openSettings', 'openAccess', 'guideBtn', 'logoutBtn'].every(id => new RegExp(`id="${id}"[^>]*role="menuitem"`).test(html)));
ok('no Management module: Settings and Access are only in the profile menu', !/data-grp="(management|settings|account)"/.test(html) && !/class="nav[^"]*"[^>]*>Settings</.test(html.slice(html.indexOf('id="sideNav"'), html.indexOf('</aside>'))));
ok('the foot of the sidebar is the Light / Dark pill, no "Upload new image" card', /<div class="ldpill" id="ldPill"/.test(html) && (html.match(/class="ldbtn" data-ld="(light|dark)"/g) || []).length === 2 && !/Upload new image/i.test(html));
ok('every module heading still names its screens (data-tabs) and controls its section', (html.match(/class="navgrp" id="grp\w+" type="button" aria-controls="sec\w+" data-grp="\w+" data-tabs="/g) || []).length >= 6);
// THE LOGO (23 Dec 2026): the S drawn once (#selloraS), shown by the menu, the sign-in screen and the Dashboard's top bar; the tab and home-screen pictures
const dash = read('src/app/core/dashboard.js'), use = '<use href="#selloraS"/>', png = f => { const b = fs.readFileSync(path.join(FRONT, 'public', f)); return { w: b.readUInt32BE(16), h: b.readUInt32BE(20), alpha: b[25] === 6 }; };
ok('the logo: the S is drawn once and shown in the menu, on the sign-in screen and on the Dashboard', (html.match(/<symbol id="selloraS"/g) || []).length === 1 && html.split(use).length === 3 && dash.split(use).length === 2
  && /<span class="brandtile"><svg[^>]*><use/.test(html) && /<div class="silogo"><svg[^>]*><use/.test(html) && !/logo-arc|logo-tip/.test(html + css + dash));
ok('…its colours are tokens, with their own values in dark', ['--logo-1:#1C5DE2; --logo-2:#1C8BEA; --logo-ink:#07143D'].every(x => css.split(x).length === 2) && css.split('--logo-1:#1C5DE2; --logo-2:#50B3FF; --logo-ink:#E8ECF4').length === 3);
ok('…the tab icon is see-through, the home-screen icon is not, both 180 × 180', html.includes('<link rel="icon" href="/logo.png?v=2">') && html.includes('<link rel="apple-touch-icon" href="/logo-touch.png">')
  && JSON.stringify([png('logo.png'), png('logo-touch.png')]) === JSON.stringify([{ w: 180, h: 180, alpha: true }, { w: 180, h: 180, alpha: false }]));
ok('the names sit in .navlbl (hidden, still read out, when folded)', (html.match(/<span class="navlbl">/g) || []).length >= 9 && css.includes(':root.sb-mini .side .navlbl{opacity:0}'));

console.log('== the order the files run in ==');
const order = read('src/app/ORDER').split(/\r?\n/).filter(l => l && !l.startsWith('#'));
const pos = f => order.indexOf(f);
ok('core/reveal.js (the motion) then core/sidebar.js run after core/dashboard.js (dashWho, the ✨ button) and the Sales files (the badges)', pos('core/reveal.js') > pos('core/dashboard.js') && pos('core/sidebar.js') === pos('core/reveal.js') + 1
  && pos('core/sidebar.js') > pos('sales/sales-alerts.js') && pos('core/sidebar.js') > pos('sales/tasks.js') && pos('core/sidebar.js') > pos('listing/fix-status.js'));
ok('…and nav.js may call them before they have run: both wait for their own var READY flag', /^var SB_READY = false;/m.test(sb) && /^var RV_READY = false;/m.test(rv)
  && /function navSlide\(g, open\) \{\n {2}if \(!SB_READY/.test(sb) && /function sbAfterShow\(which, prev\) \{\n {2}if \(!SB_READY\) return;/.test(sb) && /function revealScan\(\) \{\n {2}if \(!RV_READY\) return;/.test(rv));
ok('nav.js calls them only when they exist', /if \(was !== !!open && typeof navSlide === 'function'\) navSlide\(g, !!open\);/.test(nav) && /if \(typeof sbAfterShow === 'function'\) sbAfterShow\(which, prev\);/.test(nav));

console.log('== the pinned top bar: every page measures it, none measures the sidebar ==');
const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith('.js') ? [path.join(d, e.name)] : []));
const files = walk(path.join(FRONT, 'src', 'app'));
const measuresSide = files.filter(f => /querySelector\('\.side'\)/.test(fs.readFileSync(f, 'utf8'))).map(f => path.relative(FRONT, f));
ok('no page measures the old menu bar (.side) any more', !measuresSide.length, measuresSide);
const asks = files.filter(f => /typeof navTopH === 'function' \? navTopH\(\) : 0/.test(fs.readFileSync(f, 'utf8'))).length;
ok(`the pages with a sticky bar ask navTopH() instead (${asks} files)`, asks >= 15, asks);
const navTopH = new Function('document', 'getComputedStyle', fnSrc(nav, 'navTopH') + '\nreturn navTopH;');
const docWith = bar => ({ querySelector: s => (s === '#appView .main > .topbar' ? bar : null) });
const bar = (pos, h) => ({ pos, getBoundingClientRect: () => ({ height: h, bottom: h, top: 0 }) });
const gcs = el => ({ position: el.pos });
ok('navTopH: the top bar pinned (sticky), 64 px → 64', navTopH(docWith(bar('sticky', 64)), gcs)() === 64);
ok('navTopH: 56.4 px on a phone → 56', navTopH(docWith(bar('sticky', 56.4)), gcs)() === 56);
ok('navTopH: not pinned → 0', navTopH(docWith(bar('static', 64)), gcs)() === 0);
ok('navTopH: no app on the page (a test page) → 0', navTopH(docWith(null), gcs)() === 0 && navTopH({}, gcs)() === 0);
const navFlyOf = (mini, narrow) => new Function('document', 'NARROW', fnSrc(nav, 'navFly') + '\nreturn navFly;')({ documentElement: { classList: { contains: c => c === 'sb-mini' && mini } } }, () => narrow)();
ok('navFly: folded on a wide screen → the screens float beside the icons', navFlyOf(true, false) === true);
ok('navFly: with names, or on a phone (the drawer) → they open under their module', navFlyOf(false, false) === false && navFlyOf(true, true) === false);

console.log('== the fold is remembered ==');
const savedOf = (v, w) => new Function('sbGet', 'SB_LS', 'window', fnSrc(sb, 'sbMiniSaved') + '\nreturn sbMiniSaved;')(() => v, { nav: 'selloraNav' }, { innerWidth: w })();
ok('chosen folded (selloraNav = mini) → folded, at any width', savedOf('mini', 1920) === true);
ok('chosen open (selloraNav = open) → with names, at any width', savedOf('open', 1100) === false);
ok('no choice yet: folded under 1280 px wide, with names from 1280', savedOf(null, 1200) === true && savedOf(null, 1280) === false && savedOf(null, 1440) === false);
ok('the « / » button remembers the choice; the load-time fold does not', /sbSetMini\(!document\.documentElement\.classList\.contains\('sb-mini'\), true\)/.test(sb) && /sbSetMini\(sbMiniSaved\(\), false\)/.test(sb));

console.log('== the badges: Sales Alerts and Action Tracker only ==');
function badgeRun({ al, tk, hide = [] }) {
  const el = id => ({ id, dataset: {}, classList: { contains: c => c === 'hide' && hide.includes(id) }, attrs: {}, getAttribute(k) { return this.attrs[k] || null; }, removeAttribute(k) { delete this.attrs[k]; }, set title(v) { this.attrs.title = v; }, get title() { return this.attrs.title || ''; } });
  const E = {};
  ['tabSalert', 'tabAtrack', 'tabSales', 'tabProfit', 'grpSales', 'grpListing', 'tabImg'].forEach(id => { E[id] = el(id); });
  const NAV_GROUPS = [{ head: E.grpSales, tabs: ['sales', 'profit', 'salert', 'atrack'] }, { head: E.grpListing, tabs: ['img'] }];
  const AL = al == null ? { data: null } : { data: {} };
  const f = new Function('$', 'capId', 'NAV_GROUPS', 'AL', 'alFor', 'tkBellOn', 'tkBellUnseen', fnSrc(sb, 'sbBadge') + fnSrc(sb, 'sbBadges') + '\nsbBadges();');
  f(id => E[id] || null, t => t[0].toUpperCase() + t.slice(1), NAV_GROUPS, AL, () => ({ ok: true, alerts: Array(al || 0).fill({}) }), () => tk != null, () => Array(tk || 0).fill({}));
  return E;
}
let E = badgeRun({ al: 3, tk: 2 });
ok('3 products to watch, 2 new on my tasks: each screen shows its number', E.tabSalert.dataset.n === '3' && E.tabAtrack.dataset.n === '2', [E.tabSalert.dataset, E.tabAtrack.dataset]);
ok('…their module shows the sum (5) while it is shut; other modules and screens show nothing', E.grpSales.dataset.n === '5' && !E.grpListing.dataset.n && !E.tabProfit.dataset.n && !E.tabSales.dataset.n);
ok('…and says what the number is, in its tip', E.tabSalert.title === '3 products to watch (Ridhi + CPC)' && E.tabAtrack.title === '2 new on your tasks' && E.grpSales.title === '3 products to watch (Ridhi + CPC) · 2 new on your tasks');
E = badgeRun({ al: 150, tk: 0 });
ok('over 99 → "99+"; nothing new on tasks → no badge', E.tabSalert.dataset.n === '99+' && !E.tabAtrack.dataset.n && E.grpSales.dataset.n === '99+');
E = badgeRun({ al: null, tk: null });
ok('the alerts not loaded and no task bell (before sign-in) → no badge anywhere', !E.tabSalert.dataset.n && !E.tabAtrack.dataset.n && !E.grpSales.dataset.n && !E.tabSalert.title);
E = badgeRun({ al: 4, tk: 1, hide: ['tabSalert'] });
ok('a screen this account may not open (hidden by applyPerms) gets no badge, and does not count in its module', !E.tabSalert.dataset.n && E.tabAtrack.dataset.n === '1' && E.grpSales.dataset.n === '1');
E = badgeRun({ al: 4, tk: 1, hide: ['grpSales'] });
ok('a module hidden by the rights gets no badge', !E.grpSales.dataset.n);
ok('the bell itself is not touched: its count stays fix-status.js\'s (fsBellDraw)', !/fs-badge/.test(sb) && /fsBellDraw/.test(read('src/app/listing/fix-status.js')));
ok('the counts are the page\'s own: Sales Alerts\' alFor(\'ALL\') (the Dashboard\'s number) and the bell\'s tkBellUnseen()', /const r = alFor\('ALL'\);/.test(sb) && /tk = tkBellUnseen\(\)\.length/.test(sb) && !/alLoad\(/.test(sb));

const NEW_CSS = css.slice(css.indexOf('---------- THE SIDEBAR (UI 6'), css.indexOf('/* the Settings menu (3 Nov)')) + css.slice(css.indexOf('  .navwrap{position:relative;'), css.indexOf('Euka-style filter chip'));
// one top-level const of a file, by name (a one-line one, or an object literal ending in "\n};")
const constSrc = (src, name) => { const m = src.match(new RegExp('\\nconst ' + name + ' = (?:\\{[^]*?\\n\\};|[^\\n]*)')); return m ? m[0].slice(1) + '\n' : ''; };
const RV_MS = new Function(constSrc(rv, 'RV_MS') + 'return RV_MS;')();

console.log('== motion: ✨ is the one switch (the computer\'s reduced-motion setting is not read) ==');
const rvOnOf = v => new Function('localStorage', constSrc(rv, 'rvOn') + 'return rvOn();')({ getItem: k => (k === 'selloraDashFx' ? v : null) });
ok('✨ on (selloraDashFx = 1) or never chosen → it moves; ✨ off (0) → it does not', rvOnOf('1') === true && rvOnOf(null) === true && rvOnOf('0') === false);
ok('…and nothing else decides: no reduced-motion check in core/reveal.js, core/sidebar.js or the sidebar / top bar CSS', !/prefers-reduced-motion|matchMedia/.test(rv) && !/prefers-reduced-motion|matchMedia/.test(sb) && !/prefers-reduced-motion/.test(NEW_CSS)
  && !/@media \(prefers-reduced-motion:reduce\)\{ \.dashfx span/.test(css), [/prefers-reduced-motion|matchMedia/.test(rv), /prefers-reduced-motion|matchMedia/.test(sb), /prefers-reduced-motion/.test(NEW_CSS)]);
ok('html.sb-still exactly when ✨ is off (core/reveal.js rvSync, on load, on ✨ and from another tab)', /const rvSync = \(\) => document\.documentElement\.classList\.toggle\('sb-still', !rvOn\(\)\);/.test(rv)
  && /fx\.addEventListener\('click', \(\) => setTimeout\(rvSync, 0\)\)/.test(rv) && /e\.key === 'selloraDashFx'\) rvSync\(\)/.test(rv));
ok('…which stops every transition and animation of the sidebar, the top bar, the menus, the phone drawer\'s shade and the rising cards',
  css.includes('html.sb-still .profmenu,html.sb-still .ldpill::before,html.sb-still .nav-ghost,html.sb-still #navScrim,html.sb-still .rv-in{transition:none!important;animation:none!important}')
  && css.includes('html.sb-still .side,html.sb-still .side *,html.sb-still .side *::before,html.sb-still .side *::after,'));

console.log('== motion: all in the one shared helper (core/reveal.js), fast and snappy ==');
ok('core/sidebar.js moves nothing itself (no Web Animation of its own): it asks core/reveal.js', !/\.animate\(/.test(sb) && /rvSlide\(sec, open\);/.test(sb) && /rvGlide\(sec, a, b\);/.test(sb) && /rvSlidePseudo\(pill, '::before'/.test(sb) && /if \(!SB\.quiet\) rvCascade\(sec\);/.test(sb));
ok('a slide stopped half-way (a module pressed again) turns back from where it was: only rvSlide stops it, then starts from that height', /function rvSlide\(sec, open\) \{\n[^]*?if \(!open && sec && sec\.__rvAnim\) sec\.classList\.add\('is-closing'\);\n {2}const from = rvSlideStop\(sec\);/.test(rv)
  && (fnSrc(sb, 'navSlide').match(/rvSlideStop\(sec\)/g) || []).length === 2 && /\{ rvSlideStop\(sec\); return; \}\n {4}if \(open\) sbTipHide\(\);\n {4}rvSlide\(sec, open\);/.test(fnSrc(sb, 'navSlide')));
ok(`the times (RV_MS): hover / pill ${RV_MS.hover} ms, chevron ${RV_MS.chevron} ms, fold ${RV_MS.fold} ms, screens ${RV_MS.stagger} ms apart`, RV_MS.hover >= 100 && RV_MS.hover <= 130 && RV_MS.chevron >= 140 && RV_MS.chevron <= 160
  && RV_MS.fold >= 180 && RV_MS.fold <= 200 && RV_MS.stagger >= 25 && RV_MS.stagger <= 30 && RV_MS.open <= 220 && RV_MS.shut <= RV_MS.open && RV_MS.pop <= 160 && RV_MS.ld <= 200 && RV_MS.card <= 400, RV_MS);
const cssVars = [...css.matchAll(/var\(--mv-(\w+),(\d+)ms\)/g)].map(m => [m[1], Number(m[2])]);
ok(`the CSS takes every time from it (--mv-<name>, written on <html> by core/reveal.js; ${cssVars.length} uses), each fall-back the same number`, cssVars.length >= 25 && cssVars.every(([k, v]) => RV_MS[k] === v)
  && /root\.style\.setProperty\('--mv-' \+ k, RV_MS\[k\] \+ 'ms'\)/.test(rv), cssVars.filter(([k, v]) => RV_MS[k] !== v));
const literal = [...NEW_CSS.matchAll(/(?:transition|animation)\s*:[^;}]*/g)].map(m => m[0]).filter(d => !/^\s*\.acx/.test(d))
  .map(d => d.replace(/var\(--mv-\w+,\d+ms\)/g, '').replace(/var\(--rv-d,0s\)/g, '')).filter(d => /\d\s*m?s\b/.test(d));
ok('…and no time is written anywhere else in the sidebar and top bar CSS', !literal.length, literal.slice(0, 4));
ok('the chevrons turn in the chevron time, the menu folds in the fold time, hovers and the pill in the hover time', css.includes('.side .navgrp .caret{') && /transition:transform var\(--mv-chevron,150ms\)/.test(css)
  && /\.side\{position:fixed;[^}]*transition:width var\(--mv-fold,190ms\)/.test(css) && /\.nav\{display:flex;[^}]*transition:background-color var\(--mv-hover,120ms\) ease,color var\(--mv-hover,120ms\) ease\}/.test(css)
  && /duration: RV_MS\.hover, easing: RV_OUT \}\);/.test(fnSrc(rv, 'rvGlide')));
// a module opening: the group labels fade in first, then the screens 28 ms apart (stand-in elements record what they are asked)
const RVK = ['RV_MS', 'RV_STAGGER_MAX', 'RV_OUT', 'rvOn', 'rvShown'].map(n => constSrc(rv, n)).join('') + fnSrc(rv, 'rvAnim') + fnSrc(rv, 'rvCascade');
function cascadeRun(fx, nLabels, nPages) {
  const made = [];
  const el = kind => ({ kind, getClientRects: () => [1], animate(frames, opts) { made.push({ kind, frames, opts }); return { cancel() {} }; } });
  const labels = Array.from({ length: nLabels }, () => el('label')), pages = Array.from({ length: nPages }, () => el('page'));
  const sec = { querySelectorAll: s => (s === '.navcol-h' ? labels : s === '.nav:not(.hide)' ? pages : []) };
  new Function('localStorage', 'sec', RVK + '\nrvCascade(sec);')({ getItem: () => fx }, sec);
  return { made, kids: sec.__rvKids };
}
const cas = cascadeRun('1', 4, 13);
const lab = cas.made.filter(m => m.kind === 'label'), pg = cas.made.filter(m => m.kind === 'page'), dl = pg.map(m => m.opts.delay);
ok('a module opening (Listing: 4 labels, 13 screens): every label fades in first, before any screen', lab.length === 4 && lab.every(m => !m.opts.delay && m.opts.duration === RV_MS.label && m.frames[0].opacity === 0 && m.opts.fill === 'backwards')
  && Math.min(...dl) > 0, lab.map(m => m.opts));
ok(`…then the screens slide in one after another, ${RV_MS.stagger} ms apart (from the 9th on together: a long list never waits)`, pg.length === 13 && dl.slice(1, 9).every((d, i) => d - dl[i] === RV_MS.stagger)
  && dl.slice(8).every(d => d === dl[8]) && Math.max(...dl) + RV_MS.item <= 500 && pg.every(m => /translateX/.test(m.frames[0].transform) && m.opts.fill === 'backwards'), dl);
ok('…each an animation that only says where it comes FROM (fill backwards), so the screen is in place the moment it ends or fails', cas.kids.length === 17);
ok('✨ off: nothing animates', cascadeRun('0', 4, 13).made.length === 0);
ok('the animation code failing (a browser that throws): nothing is hidden, nothing throws', new Function('localStorage', constSrc(rv, 'rvOn') + fnSrc(rv, 'rvAnim') + 'return rvAnim({ animate() { throw new Error("no Web Animations"); } }, [], {});')({ getItem: () => '1' }) === null);
ok('every slide has a time limit (a frozen tab never leaves a module half-open) and the sliding classes come off on any end', /sec\.__rvT = setTimeout\(/.test(rv) && /anim\.oncancel = done;/.test(rv) && /sec\.classList\.remove\('is-sliding', 'is-closing'\);\n {4}return false;\n {2}\}\n\}/.test(rv));
ok('nothing blocks a click while it moves: the moves set no pointer-events, and the gliding copy of the pill lets clicks through', !/pointer-events:|pointerEvents/.test(rv) && /\.nav-ghost\{[^}]*pointer-events:none/.test(css));
ok('the rising cards only move (no fade: full contrast all along) and only say where they come FROM: without the class (or the script) they are simply in place', /@keyframes rvIn\{from\{transform:translateY\(22px\) scale\(\.985\)\}\}/.test(css) && !/@keyframes rvIn\{[^}]*opacity/.test(css) && /\.rv-in\{animation:rvIn [^}]*backwards!important\}/.test(css)
  && !/\.rv-(?:wait|hide|pre)/.test(css) && /const t = setTimeout\(off, 1400\);/.test(rv));
ok('…only cards below the fold, never a table, a dialog, a fixed or sticky box, or one taller than 1.5 screens', /r\.top < vh \|\| r\.height > vh \* 1\.5/.test(rv) && /table, dialog/.test(rv) && /cs\.position === 'sticky'/.test(rv));
ok('the Dashboard, the Sales Dashboard, Variation Insights and Parent Performance keep their own motion', /const RV_SKIP = \['paneDash', 'paneSales', 'paneVins', 'panePlaudit'\];/.test(rv));

console.log('== a group\'s screens are its children ==');
ok('the group label stays at the left edge (its own rule unchanged; only its line height pinned)', css.includes(':is(#secListing,#secSales,#secAds) .navcol-h{padding:10px 10px 4px;font-size:12px;') && css.includes('  .side .navcol-h{line-height:18px}')
  && !/\.side \.navcol-h\{[^}]*(margin|padding)/.test(css));
ok('its screens one step (14 px) to the right, the dark pill and › moving with them', css.includes('  .side .navsec:has(> .navcol) > .nav,.side .navcol > .nav{width:auto;margin-left:14px}'));
ok('a thin guide line down their left, from under the label to the last screen, left of the pills (8 px < 14 px)', css.includes('  .side .navcol::before{content:"";position:absolute;left:8px;top:var(--gl-top);bottom:2px;width:1.5px;border-radius:1px;background:var(--line);pointer-events:none}')
  && css.includes('  .side .navcol{position:relative;--gl-top:34px}') && css.includes('  .side .navcol:first-child{--gl-top:28px}'));
ok('a module with groups drops its own line (one line per group); a module without groups keeps it', css.includes('  .side .navsec:has(> .navcol){border-left-color:transparent}') && /\.side \.navsec\{position:relative;margin:2px 0 8px 21px;padding:0 0 0 12px;border-left:1\.5px solid var\(--line\)\}/.test(css));
ok('the screen on view keeps its white text on the dark pill even once visited (UI 4\'s a.nav.on:visited blue does not reach the menu)', css.includes('  .side a.nav.on:visited,.side a.navdash.on:visited{color:var(--card)}')
  && css.includes('  .side a.nav:visited:hover,.side a.navdash:visited:hover{color:var(--ink)}') && css.indexOf('.side a.nav.on:visited') > css.indexOf('.side a.nav:visited:hover'));
ok('no colour value in the new CSS (tokens only)', NEW_CSS.length > 20000 && !/#[0-9a-f]{3,8}\b|rgba?\(/i.test(NEW_CSS), (NEW_CSS.match(/.{30}(?:#[0-9a-f]{3,8}\b|rgba?\().{10}/gi) || []).slice(0, 3));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
