/* THE ADVERTISING MENU (1 Dec 2026): grouped like the Listing menu — numbered columns 1 · Results, 2 · Optimise, 3 · Plan,
 * 4 · Records, an icon per screen, lines between the groups — on the same rules (styles.css "THE LISTING DROP-DOWN",
 * :is(#secListing,#secSales,#secAds)), opening under its own button like Sales (nav.js NAV_FIT).
 * UI 6 (17 Dec 2026): the menu is the sidebar down the left. The groups, their numbers and the icons stay; the screens open
 * under the Advertising heading (one module at a time), the group names are small grey labels, and folded to icons they
 * open in a floating panel that Escape closes (nav.js navFly).
 *   node tests/ads-menu-test.js
 * Covers: the groups in this order with their screens; every Advertising tab still in the menu once, with its id, address
 * (TABS), title and right unchanged; a screen the account may not open hidden, a group with none left hidden and the numbers
 * counting only the groups on show; each screen's icon; the narrow-screen and keyboard behaviour shared with Listing. */
const fs = require('fs'), path = require('path');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + JSON.stringify(extra) : '')); } };
const ROOT = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'src', 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(ROOT, 'src', 'styles.css'), 'utf8');
const nav = fs.readFileSync(path.join(ROOT, 'src', 'app', 'core', 'nav.js'), 'utf8');

const sec = (html.match(/<div class="navsec" id="secAds">([^]*?)\r\n    <\/div><\/div>/) || ['', ''])[1];
const cols = [...sec.matchAll(/<div class="navcol"><div class="navcol-h num">([^<]+)<\/div>([^]*?)<\/div>(?=\r?\n|$)/g)]
  .map(m => ({ h: m[1], tabs: [...m[2].matchAll(/<a id="tab(\w+)" class="nav" href="#\w+">([^<]+)<\/a>/g)].map(x => [x[1], x[2]]) }));
console.log('== the groups ==');
ok('four groups in this order: Results · Optimise · Plan · Records (numbered by the browser, class "num")', cols.map(c => c.h).join() === 'Results,Optimise,Plan,Records', cols.map(c => c.h));
ok('1 · Results: Today (23 Dec 2026), Overview, PPC & Organic, Product Performance, Live vs Last Year', JSON.stringify(cols[0].tabs) === JSON.stringify([['Today', 'Today'], ['Trends', 'Overview'], ['Weekly', 'PPC &amp; Organic'], ['Ppcn', 'Product Performance'], ['Yoy', 'Live vs Last Year']]), cols[0].tabs);
ok('2 · Optimise: Search Term Analysis, Campaigns (UI 5, 17 Dec 2026: right after it), Campaign builder (PR 20, 23 Dec 2026: right after it), N-Gram Analysis, Placement, Dayparting, Budgets (23 Dec 2026)', cols[1].tabs.map(t => t[1]).join() === 'Search Term Analysis,Campaigns,Campaign builder,N-Gram Analysis,Placement,Dayparting,Budgets', cols[1].tabs);
ok('3 · Plan: Deal Calendar (Inventory Guard went to the Inventory menu, 2 Jan 2027) · 4 · Records: PPC History', cols[2].tabs.map(t => t[1]).join() === 'Deal Calendar' && cols[3].tabs.map(t => t[1]).join() === 'PPC History');

console.log('== every Advertising tab still there, unchanged ==');
const dataTabs = (/data-grp="ads" data-tabs="([^"]+)"/.exec(html) || [])[1].split(',');
const cap = t => t[0].toUpperCase() + t.slice(1);
const inMenu = cols.flatMap(c => c.tabs.map(t => t[0]));
ok('the group owns the same ten tabs plus Campaigns, Budgets, Today and Campaign builder (data-tabs)', dataTabs.join() === 'today,trends,weekly,ppcn,yoy,st,camp,cbuild,ngram,plc,daypart,budgets,ppch,deals', dataTabs);
ok('each of them in the menu exactly once, under its own id', dataTabs.every(t => inMenu.filter(x => x === cap(t)).length === 1) && inMenu.length === dataTabs.length
  && dataTabs.every(t => (html.match(new RegExp(`id="tab${cap(t)}"`, 'g')) || []).length === 1), inMenu);
const TABS = new Function(nav.slice(nav.indexOf('const TABS'), nav.indexOf(';', nav.indexOf('const TABS')) + 1) + '\nreturn TABS;')();
const title = new Function(nav.slice(nav.indexOf('const TAB_TITLE'), nav.indexOf('};', nav.indexOf('const TAB_TITLE')) + 2) + '\nreturn TAB_TITLE;')();
const inherit = new Function(nav.slice(nav.indexOf('const TAB_INHERIT'), nav.indexOf(';', nav.indexOf('const TAB_INHERIT')) + 1) + '\nreturn TAB_INHERIT;')();
// Today adds itself to nav.js's lists from its own file (ads/today.js: core/ is not touched), before the page starts (core/start.js).
const own = fs.readFileSync(path.join(ROOT, 'src', 'app', 'ads', 'today.js'), 'utf8');
const reg = [/^TABS\.push\('today'\);/m, /^TAB_TITLE\.today = 'Today';/m, /^TAB_INHERIT\.today = 'st';/m].map(r => (r.exec(own) || [''])[0]);
ok('Today adds its address, title and right itself, from ads/today.js', reg.every(Boolean), reg);
new Function('TABS', 'TAB_TITLE', 'TAB_INHERIT', reg.join('\n'))(TABS, title, inherit);
// Campaign builder (23 Dec 2026) in the same way, from ads/builder.js.
const bld = fs.readFileSync(path.join(ROOT, 'src', 'app', 'ads', 'builder.js'), 'utf8');
const reg2 = [/^TABS\.push\('cbuild'\);/m, /^TAB_TITLE\.cbuild = 'Campaign builder';/m, /^TAB_INHERIT\.cbuild = 'st';/m].map(r => (r.exec(bld) || [''])[0]);
ok('Campaign builder too, from ads/builder.js', reg2.every(Boolean), reg2);
new Function('TABS', 'TAB_TITLE', 'TAB_INHERIT', reg2.join('\n'))(TABS, title, inherit);
ok('every one still a screen with its address and title (TABS, TAB_TITLE)', dataTabs.every(t => TABS.includes(t) && title[t]), dataTabs.filter(t => !TABS.includes(t) || !title[t]));
ok('…and its right as before (Product Performance with PPC & Organic; N-Gram, Dayparting, PPC History and Campaigns with Search Term Analysis)',
  inherit.ppcn === 'weekly' && inherit.invguard === 'st' && inherit.camp === 'st' && inherit.ngram === 'st' && inherit.daypart === 'st' && inherit.budgets === 'st' && inherit.ppch === 'st' && JSON.stringify(inherit.yoy) === '["weekly","sales"]' && !inherit.trends && !inherit.st && !inherit.deals);

console.log('== Inventory Guard, in the Inventory menu (2 Jan 2027) ==');
const inv = (html.match(/<div class="navsec" id="secInv">([^]*?)\r\n    <\/div><\/div>/) || ['', ''])[1];
const invHead = (/<button class="navgrp" id="grpInv"[^>]*>/.exec(html) || [''])[0];
ok('Inventory holds Inventory Age, then Inventory Guard, and owns both (data-tabs)', [...inv.matchAll(/<a id="tab(\w+)" class="nav" href="#\w+">([^<]+)<\/a>/g)].map(m => m[2]).join() === 'Inventory Age,Inventory Guard' && / data-tabs="age,invguard"/.test(invHead), invHead);
ok('…Inventory Guard once in the whole menu, with its old id, address, title and right', (html.match(/id="tabInvguard"/g) || []).length === 1 && /<a id="tabInvguard" class="nav" href="#invguard">Inventory Guard<\/a>/.test(inv)
  && TABS.includes('invguard') && title.invguard === 'Inventory Guard' && inherit.invguard === 'st');
ok('…it is named as a page with Advertising\'s code and look (data-ads); Inventory Age has the look and its own code (data-look)', / data-ads="invguard" data-look="age"/.test(invHead));
ok('…and its icon came along', /#tabInvguard\{--ic:url\(/.test(css));

console.log('== hidden screens and empty groups ==');
// What the browser shows: a screen the account cannot open is hidden (applyPerms), a group with none left is hidden by the shared
// rule, and the "num" counter counts only the groups on show.
const allowedFor = tabs => t => [].concat(inherit[t] || t).some(x => tabs.includes(x));
const shown = tabs => cols.map(c => ({ h: c.h, tabs: c.tabs.filter(([id]) => allowedFor(tabs)(id[0].toLowerCase() + id.slice(1))) })).filter(c => c.tabs.length).map((c, i) => `${i + 1} · ${c.h}`);
ok('an account with Search Term Analysis only: 1 · Results (only Today, which comes with it), 2 · Optimise, 3 · Records (Plan holds only the Deal Calendar, which has its own right)', shown(['st']).join() === '1 · Results,2 · Optimise,3 · Records'
  && cols[0].tabs.filter(([id]) => allowedFor(['st'])(id[0].toLowerCase() + id.slice(1))).map(t => t[1]).join() === 'Today', shown(['st']));
ok('an account with the Deal Calendar only: 1 · Plan', shown(['deals']).join() === '1 · Plan');
ok('the shared rule hides a group with no screen on show, and numbers only the groups on show', css.includes(':is(#secListing,#secSales,#secAds) .navcol:not(:has(> .nav:not(.hide))){display:none}')
  && css.includes(':is(#secListing,#secSales,#secAds) .navcol-h.num::before{content:counter(navcol) " · "}') && css.includes(':is(#secListing,#secSales,#secAds) .navcol{counter-increment:navcol}'));
ok('no screen allowed at all: the whole Advertising heading goes (syncNavGroups reads data-tabs, unchanged)', /const dead = !g\.tabs\.some\(/.test(nav));

console.log('== the look and behaviour of the Listing menu (the sidebar, UI 6) ==');
const icon = id => new RegExp(`#tab${id}\\{--ic:url\\("data:image/svg\\+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2'`).test(css);
ok('an icon for every Advertising screen, in the Listing icons\' form (24 × 24 line icons)', inMenu.every(icon), inMenu.filter(id => !icon(id)));
ok('the group names are small grey labels in the sidebar, the Listing rules, now with #secAds',
  css.includes(':is(#secListing,#secSales,#secAds) .navcol-h{padding:10px 10px 4px;font-size:12px;') && /--faint\);white-space:nowrap\}/.test(css));
ok('the screens open under their module in the sidebar (no drop-down columns any more)', css.includes('.side .navsec.open,.side .navsec.is-closing{display:block}')
  && !css.includes(':is(#secListing,#secSales,#secAds).open{display:grid;grid-auto-flow:column'));
ok('narrow screens (the ☰ drawer): the same list with its group labels, nothing hidden', !/\.navcol-h\{display:none\}/.test(css));
ok('one module open at a time, under its own heading (the drop-down placing, NAV_FIT, is gone)', !/NAV_FIT/.test(nav)
  && /NAV_GROUPS\.forEach\(grp => setGroupOpen\(grp, grp === g \? opening : false\)\)/.test(nav));
// UI 4 (17 Dec 2026): every item is a real link to its screen's address (Tab reaches it, Enter opens it, Ctrl / middle click a new tab).
ok('keyboard: every item is a real link with its address (Tab reaches it; Escape closes the floating panel of the folded menu)', !/<(button|div) [^>]*class="nav"/.test(sec)
  && [...sec.matchAll(/<a id="tab(\w+)" class="nav" href="#(\w+)">/g)].every(m => m[2] === m[1][0].toLowerCase() + m[1].slice(1)) && /e\.key === 'Escape' && navFly\(\)\) NAV_GROUPS\.forEach/.test(nav));
ok('nothing else in the menu bar changed: Listing still 4 columns with its own numbers, Sales 4', (html.match(/<div class="navcol"><div class="navcol-h">\d · /g) || []).length === 4
  && ((html.match(/<div class="navsec" id="secSales">([^]*?)\r\n    <\/div><\/div>/) || ['', ''])[1].match(/class="navcol"/g) || []).length === 4);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
