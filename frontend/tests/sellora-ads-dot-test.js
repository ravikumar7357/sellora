/* OUR OWN TEST (never touched by the sync): THE DATA DOT BESIDE THE TITLE OF EVERY ADVERTISING PAGE, AND THE DATES IN WORDS (22 Dec
 * 2026, PR 17 of the plan). What the dot says is worked out in two places: ads/ads-dates.js adsFresh (how far the page's sales and ad
 * figures reach, and whether newer ones are on their way) and runtime/ppc-layout.js dotState (its colour and words).
 *   1. the four colours and their words, with the last day of the sales and of the ads beside them
 *   2. grey while anything newer is on its way: never green over the copy this browser kept from an earlier visit
 *   3. the brands in view decide: the brand that stops first is the one said
 *   4. every Advertising page has it, also the three with no "Data as of" bar of their own
 *   5. the dates in words
 *   6. the row of date buttons and its More list (runtime/ppc-layout.js): what the page marks is what goes behind More
 *   node tests/sellora-ads-dot-test.js */
'use strict';
const fs = require('fs'), path = require('path');
const { ads } = require('./ads-audit-test.js');
const FRONT = path.join(__dirname, '..'), L = require(path.join(FRONT, 'runtime', 'ppc-layout.js'));
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + JSON.stringify(extra).slice(0, 500) : '')); } };
const say = x => [x.level, x.words, x.days].filter(Boolean).join(' | ');
const read = f => fs.readFileSync(path.join(FRONT, f), 'utf8');
const T = '2026-12-22', F = o => Object.assign({ st: 'ready', wait: false, newer: false, sales: '2026-12-21', ads: '2026-12-20', today: T, old: 2 }, o);

console.log('== 1. the colours and the words ==');
for (const [name, f, own, words, busy, want] of [
  ['sales to yesterday, ads the day before', F(), 'none', '', false, 'green | Data is fresh | sales to 21 Dec, ads to 20 Dec'],
  ['sales to today', F({ sales: T, ads: '2026-12-21' }), 'green', '', false, 'green | Data is fresh | sales to 22 Dec, ads to 21 Dec'],
  ['sales one day late', F({ sales: '2026-12-20' }), 'none', '', false, 'amber | Data is getting old | sales to 20 Dec, ads to 20 Dec'],
  ['sales more than 2 days old', F({ sales: '2026-12-19' }), 'none', '', false, 'red | Data is old | sales to 19 Dec, ads to 20 Dec'],
  ['ads more than 2 days old', F({ ads: '2026-12-19' }), 'none', '', false, 'red | Data is old | sales to 21 Dec, ads to 19 Dec'],
  ['ad figures missing', F({ ads: '' }), 'none', '', false, 'red | Data is old | sales to 21 Dec, no ad figures yet'],
  ['last night\'s dates could not be read', F({ st: 'failed' }), 'none', '', false, 'red | Could not check the data'],
  ['the page\'s own stock is old (Inventory Guard)', F(), 'red', 'Stock data is old', false, 'red | Stock data is old | sales to 21 Dec, ads to 20 Dec'],
  ['sales old and stock old: the sales are said, their days are beside it', F({ sales: '2026-12-10' }), 'red', 'Stock data is old', false, 'red | Data is old | sales to 10 Dec, ads to 20 Dec'],
  ['newer figures are in but not drawn', F({ newer: true }), 'green', '', false, 'amber | Newer data is in | sales to 21 Dec, ads to 20 Dec'],
  ['the page\'s own strip is still being read', F(), 'wait', 'Part of the data is old', false, 'wait | Checking'],
  ['the page is still loading', F({ sales: '2026-12-01' }), 'red', '', true, 'wait | Checking'],
  ['no page value at all, no strip', null, 'none', '', false, 'none | No data dates on this page'],
]) ok(`${name}: ${want}`, say(L.dotState(f, own, words, busy)) === want, L.dotState(f, own, words, busy));

console.log('== 2. grey while newer figures are on their way ==');
ok('waiting beats every other state, green above all', ['none', 'green', 'red'].every(o => L.dotState(F({ wait: true }), o, 'x', false).level === 'wait') && L.dotState(F({ st: 'wait' }), 'green', '', false).level === 'wait');
{
  const C = ads({ now: '2026-12-22T20:00:00Z' });
  const at = Date.parse('2026-12-22T20:00:00Z');
  C.run(`globalThis.BA_MEM = new Map(); TAB_NOW = 'camp'; ADS_NET.seen = true; Object.assign(ADS_ASOF, { st: 'ready', at: 1, d: { SP: { sales: '2026-12-21', ads: '2026-12-20' }, CPC: { sales: '2026-12-21', ads: '2026-12-20' } } }); globalThis.document.getElementById = () => null;`);
  const f = tab => JSON.parse(C.run(`JSON.stringify(adsFresh('${tab || 'camp'}'))`)), dot = tab => L.dotState(f(tab), 'none', '', false).level;
  ok('nothing asked for: green', dot() === 'green', f());
  C.run(`BA_MEM.set('stSettled', { p: null, t: ${at - 3000} })`);
  ok('a report asked for 3 seconds ago and not answered (the kept copy is on screen): grey', dot() === 'wait', f());
  C.run(`ADS_NET.at.stSettled = ${at - 1000}`);
  ok('…answered: green', dot() === 'green', f());
  C.run(`ADS_NET.newer = ${at - 500}`);
  ok('…answered with other figures: grey until the page has drawn them', dot() === 'wait', f());
  C.run(`ADS_NET.newer = ${at - 5000}`);
  ok('…drawn: green again', dot() === 'green', f());
  C.run(`BA_MEM.set('stRecent', { p: null, t: ${at - 90000} })`);
  ok('an answer that never came is not waited for after a minute', dot() === 'green', f());
  C.run(`BA_MEM.set('dailyAsin', { p: null, t: ${at - 1000} })`);
  ok('a report of another page is not waited for here, but there it is', dot('camp') === 'green' && dot('ppcn') === 'wait', [f('camp'), f('ppcn')]);
  C.run(`BA_MEM.set('stD14', { p: null, t: ${at - 1000} })`);
  ok('the 14-day report counts only while 14 days is the window picked', dot('st') === 'green' && (C.run(`STA_WIN = '14'`), dot('st')) === 'wait', f('st'));
  C.run(`STA_WIN = '30'; BA_MEM.clear(); globalThis.document.getElementById = id => (id === 'baNewer' ? {} : null)`);
  ok('"Newer data · Show it" on screen: orange until it is shown', dot() === 'amber', f());
}

console.log('== 3. the brands in view ==');
{
  const C = ads({ now: '2026-12-22T20:00:00Z' });
  C.run(`TAB_NOW = 'st'; globalThis.document.getElementById = () => null; Object.assign(ADS_ASOF, { st: 'ready', at: 1, d: { SP: { sales: '2026-12-21', ads: '2026-12-20' }, CPC: { sales: '2026-12-19', ads: '2026-12-20' } } });`);
  const f = (tab, bar, brands) => { C.run(brands ? `ADS_ASOF.bars.set('${bar}', { brands: ${JSON.stringify(brands)}, pick: 'ALL' })` : 'ADS_ASOF.bars.clear()'); return JSON.parse(C.run(`JSON.stringify(adsFresh('${tab}'))`)); };
  ok('both brands: the one that stops first', f('st', 'stAsOf', ['SP', 'CPC']).sales === '2026-12-19');
  ok('Ridhi alone: Ridhi\'s days', f('st', 'stAsOf', ['SP']).sales === '2026-12-21');
  ok('last night\'s dates not read yet: grey, never green', (() => { C.run(`Object.assign(ADS_ASOF, { st: 'loading', at: 0, d: {} })`); return L.dotState(f('st', 'stAsOf', ['SP']), 'none', '', false).level === 'wait'; })());
}

console.log('== 4. every Advertising page ==');
{
  const src = read('src/app/ads/ads-dates.js'), js = read('runtime/ppc-layout.js'), leave = read('src/app/ads/ads-leave.js');
  ok('the build hands adsFresh to the layout (window.__sxApp.fresh), and the dot is drawn from it', /fresh: t => \(typeof adsFresh === 'function' \? adsFresh\(t\) : null\)/.test(read('scripts/assemble.js')) && /const F = app\('fresh', t\)/.test(js));
  ok('the three pages without a "Data as of" bar ask for the last days themselves: Live vs Last Year, Inventory Guard, Deal Calendar', /\['yoy', 'invguard', 'deals'\]\.includes\(tab\)/.test(src) && /adsKit\(\(\) => adsFreshAsk\(now\)\)/.test(leave));
  const C = ads({ now: '2026-12-22T20:00:00Z' }), bars = JSON.parse(C.run('JSON.stringify(ADS_BARS)')), html = read('src/index.html');
  ok('every other page has its bar in the page (not Inventory Age: its figures are a stock report, PAGES\' stock)', Object.keys(L.PAGES).filter(t => !['yoy', 'invguard', 'deals'].includes(t) && !L.PAGES[t].stock).every(t => bars[t] && (html.includes(`id="${bars[t]}"`) || read('src/app/ads/ppc-new.js').includes(bars[t]) || read('src/app/ads/daypart.js').includes(bars[t]))), bars);
}

console.log('== 5. the dates in words ==');
{
  const C = ads({ now: '2026-12-22T20:00:00Z' }), d = (a, b) => C.run(`adsDaysTxt(${a ? `'${a}'` : "''"}, ${b ? `'${b}'` : "''"})`);
  ok('one month: "1 to 20 Dec"', d('2026-12-01', '2026-12-20') === '1 to 20 Dec');
  ok('two months: "23 Nov to 21 Dec"', d('2026-11-23', '2026-12-21') === '23 Nov to 21 Dec');
  ok('one day, with its weekday: "Sun 20 Dec"', d('2026-12-20', '2026-12-20') === 'Sun 20 Dec');
  ok('another year is named: "Tue 23 Dec \'25"', d('2025-12-23', '2025-12-23') === "Tue 23 Dec '25", d('2025-12-23', '2025-12-23'));
  ok('no days: nothing', d('', '') === '');
  const fin = (a, b) => C.run(`adsFinalTxt('${a}', '${b}')`);
  ok('8 or more days back: "final figures"; the last week: "still coming in"; a longer range to yesterday: its newest days', fin('2026-11-14', '2026-12-13') === 'final figures' && fin('2026-12-15', '2026-12-21') === 'still coming in' && fin('2026-12-21', '2026-12-21') === 'still coming in'
    && fin('2026-11-22', '2026-12-21') === 'newest days still coming in', [fin('2026-11-14', '2026-12-13'), fin('2026-11-22', '2026-12-21')]);
  C.run(`adsWhen('stWhen', '2026-11-14', '2026-12-13', { note: 'final figures' })`);
  ok('"14 Nov to 13 Dec, final figures"', C.els.stWhen.innerHTML === '<b>14 Nov to 13 Dec</b>, final figures', C.els.stWhen.innerHTML);
  C.run(`adsWhen('stWhen', '', '')`);
  ok('no days known: the place is emptied', C.els.stWhen.innerHTML === '');
}

console.log('== 6. the row of date buttons ==');
{
  const js = read('runtime/ppc-layout.js'), css = read('runtime/ppc-layout.css').replace(/\/\*[\s\S]*?\*\//g, ''), C = ads({ now: '2026-12-22T20:00:00Z' });
  const more = (/const PX_MORE = \[([^\]]*)\]/.exec(js) || [])[1].match(/[\w-]+/g), keys = JSON.parse(C.run('JSON.stringify(Object.entries(PX_DATES).filter(x => !x[1][3]).map(x => x[0]))'));
  ok('Product Performance: on view Yesterday, 7, 14 and 30 days, This month; the rest under More', keys.filter(k => !more.includes(k)).join() === 'yest,d7,d14,d30,month' && more.filter(k => k !== 'pop-date').every(k => keys.includes(k)), [keys, more]);
  ok('the button picked is solid blue with white words: the page\'s own accent, in the layer only', /\.sx-dates \.seg \.segbtn:is\(\.on,\[aria-pressed="true"\]\),[^{]*\.sx-dmore-btn\.on\{background:var\(--brand\);color:var\(--on-brand\)/.test(css));
  ok('30 days on Campaigns, Search Term Analysis, N-Gram and Placement is one window: the report that stops 8 days back', C.run(`STA_WINS.find(w => w.k === '30').st`) === 'stSettled' && C.run(`staWinDef('nothing').k`) === '30' && C.run(`STA_WINS.filter(w => !w.more).map(w => w.k).join()`) === '7,14,30');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
