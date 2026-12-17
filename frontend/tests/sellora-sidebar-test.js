/* OUR OWN TEST: the sidebar (UI 6, 17 Dec 2026) without a browser — the markup, the order the files run in, and the logic of
 * core/nav.js (navTopH, navFly) and core/sidebar.js (the remembered fold, the badges), run on stand-ins.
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
ok('the names sit in .navlbl (hidden, still read out, when folded)', (html.match(/<span class="navlbl">/g) || []).length >= 9 && css.includes(':root.sb-mini .side .navlbl{opacity:0}'));

console.log('== the order the files run in ==');
const order = read('src/app/ORDER').split(/\r?\n/).filter(l => l && !l.startsWith('#'));
const pos = f => order.indexOf(f);
ok('core/sidebar.js and core/reveal.js run after core/dashboard.js (dashWho, the ✨ button) and the Sales files (the badges)', pos('core/sidebar.js') > pos('core/dashboard.js') && pos('core/reveal.js') === pos('core/sidebar.js') + 1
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

console.log('== motion: only with ✨ on and no reduced motion; nothing hidden if it fails ==');
ok('html.sb-still with ✨ off (selloraDashFx = 0) or reduced motion', /const sbMotion = \(\) => sbGet\(SB_LS\.fx\) !== '0' && !sbReduce\(\);/.test(sb) && /toggle\('sb-still', !sbMotion\(\)\)/.test(sb));
ok('…which stops every transition and animation of the sidebar, the top bar\'s buttons, the menus and the rising cards',
  css.includes('html.sb-still .profmenu,html.sb-still .ldpill::before,html.sb-still .nav-ghost,html.sb-still .rv-in{transition:none!important;animation:none!important}')
  && css.includes('html.sb-still .side,html.sb-still .side *,html.sb-still .side *::before,html.sb-still .side *::after,'));
ok('…and the computer\'s reduced-motion setting does the same in CSS alone', /@media \(prefers-reduced-motion:reduce\)\{\s*\.side,\.side \*,[^}]*\.rv-in\{transition:none!important;animation:none!important\}/.test(css));
ok('the rising cards only move (no fade: full contrast all along) and only say where they come FROM: without the class (or the script) they are simply in place', /@keyframes rvIn\{from\{transform:translateY\(22px\) scale\(\.985\)\}\}/.test(css) && !/@keyframes rvIn\{[^}]*opacity/.test(css) && /\.rv-in\{animation:rvIn [^}]*backwards\}/.test(css)
  && !/\.rv-(?:wait|hide|pre)/.test(css) && /const t = setTimeout\(off, 1400\);/.test(rv));
ok('…only cards below the fold, never a table, a dialog, a fixed or sticky box, or one taller than 1.5 screens', /r\.top < vh \|\| r\.height > vh \* 1\.5/.test(rv) && /table, dialog/.test(rv) && /cs\.position === 'sticky'/.test(rv));
ok('the Dashboard, the Sales Dashboard and Variation Insights keep their own motion', /const RV_SKIP = \['paneDash', 'paneSales', 'paneVins'\];/.test(rv));
ok('every slide has a time limit (a frozen tab never leaves a module half-open) and the sliding classes come off on any end', /sec\.__sbT = setTimeout\(/.test(sb) && /anim\.oncancel = done;/.test(sb) && /sec\.classList\.remove\('is-sliding', 'is-closing'\);\n {2}\}\n\}/.test(sb));
const NEW_CSS = css.slice(css.indexOf('---------- THE SIDEBAR (UI 6'), css.indexOf('/* the Settings menu (3 Nov)')) + css.slice(css.indexOf('  .navwrap{position:relative;'), css.indexOf('Euka-style filter chip'));
ok('no colour value in the new CSS (tokens only)', NEW_CSS.length > 20000 && !/#[0-9a-f]{3,8}\b|rgba?\(/i.test(NEW_CSS), (NEW_CSS.match(/.{30}(?:#[0-9a-f]{3,8}\b|rgba?\().{10}/gi) || []).slice(0, 3));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
