/* OUR OWN TEST (never touched by the sync): THE FILES THAT COME LATER, in a real browser (headless Chrome). The files of
 * src/app/LATER are not in the page; the page fetches and runs them when the first Advertising page opens
 * (src/app/ads/ads-code.js, scripts/later.js). The stand-ins are in tests/sellora-ads-harness.js: the page as the Sellora build
 * makes it, on 127.0.0.1, its later file served from public/ as a real server serves it, a stand-in backend and an in-memory
 * Firebase. Every outside address is blocked. Nothing is clicked that saves.
 * What it checks:
 *   1. on the Dashboard, Sales, Listing Health and Reimbursement: the later file is not asked for, its names are empty, and
 *      the pages work (no error);
 *   2. the first Advertising page (the Overview, picked in the menu): the later file is fetched once, the page draws; every
 *      other Advertising page after it draws too, and nothing is fetched a second time;
 *   3. a tab opened straight on an Advertising address: the same, for a page whose own file stays (Search Term Analysis) and
 *      one whose file comes later (N-Gram Analysis);
 *   4. a slow connection: until the file is in, the page is not open: its pane stays hidden (nothing of it can be pressed,
 *      the layout shows no bar for it), and in its place stands the loading card with the page's own words, under its title
 *      and its place in the menu; another page picked meanwhile is the one that opens, and a page outside Advertising
 *      picked meanwhile, also from the Overview, opens at once and stays on screen;
 *   5. the file cannot be fetched: the page says so with "Try again", which works once the connection is back; the file is
 *      gone (another version is live): "A new version of Sellora is ready" with "Update now"; in light and dark, on a computer
 *      and a phone, with nothing wider than the screen.
 * Without Chrome (or a Node without WebSocket): SKIP, exit 0 — except in CI (CI=true), where it is required.
 * Screenshots: ADS_SHOTS=<dir>, else <OS temp>/sellora-ads-chrome.   CHROME=<path> for another browser.
 *   node tests/sellora-later-chrome-test.js */
'use strict';
const { canRun, start, sleep, ADS_PAGES } = require('./sellora-ads-harness.js');
const { laterOf, assemble } = require('../scripts/assemble.js');

let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + String(extra).slice(0, 700) : '')); } };

const L = laterOf();
if (!L.chunk) { console.log('  PASS src/app/LATER names no file: every file is in the page, nothing to check here'); console.log('\n1 passed, 0 failed'); process.exit(0); }
const why = canRun();
if (why) {
  if (process.env.CI) { console.log('  FAIL the real-browser check cannot run: ' + why + ' — it is required in CI'); console.log('\n0 passed, 1 failed'); process.exit(1); }
  console.log('  SKIP the real-browser check: ' + why);
  console.log('\n0 passed, 0 failed (skipped)');
  process.exit(0);
}

const PAGES = ADS_PAGES.concat([['camp', 'paneCamp', 'Campaigns'], ['budgets', 'paneBudgets', 'Budgets']]);
const paneOf = t => (PAGES.find(p => p[0] === t) || [])[1] || 'pane' + t[0].toUpperCase() + t.slice(1);
// what is on screen of the pages themselves: the panes that are shown (a page that waits for its code is none of them)
const PANES = `[...document.querySelectorAll('.main > [id^="pane"]')].filter(p => p.getClientRects().length).map(p => p.id)`;
// how often the page asked for the later file (the browser's own list of what it fetched)
const FETCHED = `performance.getEntriesByType('resource').filter(r => r.name.includes('sellora-later-')).length`;
// The later file made slow, failing or missing, from the next fetch on: the page's own fetch, wrapped. 'ok' puts it back.
const net = how => `(() => { const real = window.__realFetch || (window.__realFetch = window.fetch.bind(window)); window.__laterAsked = window.__laterAsked || 0;
  window.fetch = (u, i) => { if (!String(u).includes('sellora-later-')) return real(u, i); window.__laterAsked++;
    const how = ${JSON.stringify(how)};
    if (how === 'slow') return new Promise(r => { window.__laterGo = () => r(real(u, i)); });
    if (how === 'fail') return Promise.reject(new TypeError('Failed to fetch'));
    if (how === 'gone') return Promise.resolve(new Response('<!doctype html><title>Sellora</title>', { status: 200, headers: { 'content-type': 'text/html' } }));
    return real(u, i); }; })()`;

let H = null;
(async () => {
  H = await start();
  const { errs, ev, Hm, until, measure, shot, size, theme } = H;
  const fresh = async tab => { await H.fresh(); await H.send('Page.navigate', { url: H.BASE + '/#' + tab }); await H.signedIn(); };
  const drawn = t => ev(`(() => { const p = document.getElementById('${paneOf(t)}'); return { shown: !p.classList.contains('hide'), card: !!p.querySelector('.adl'), chars: p.innerText.replace(/\\s+/g, ' ').trim().length }; })()`);
  const noErr = (what, from = 0) => ok(what + ': no error in the page', errs.slice(from).length === 0, errs.slice(from).join(' | '));

  /* ---------- 1. outside Advertising ---------- */
  console.log('1. outside Advertising');
  await fresh('dash');
  await sleep(800);
  ok('the Dashboard opens and the later file is not asked for', await ev(FETCHED) === 0 && await Hm('TAB_NOW') === 'dash');
  ok('…its names are in the page, empty', await Hm('typeof ADSX + "," + typeof renderNg + "," + typeof ensureTrends + "," + typeof adsCodeIn()') === 'undefined,undefined,undefined,boolean' && await Hm('adsCodeIn()') === false);
  for (const t of ['sales', 'health', 'reimb']) {
    await ev(`location.hash = '#${t}'`);
    await until(`!document.getElementById('${paneOf(t)}').classList.contains('hide')`, 10000, t + ' on screen');
    await sleep(900);
  }
  ok('Sales, Listing Health and Reimbursement open: still not asked for', await ev(FETCHED) === 0 && await Hm('adsCodeWaits("st")') === true);
  noErr('outside Advertising');

  /* ---------- 2. the first Advertising page, then the others ---------- */
  console.log('2. the first Advertising page, then the others');
  const e2 = errs.length;
  await ev(`document.getElementById('tabTrends').click()`);   // the menu's own link, as a click on it
  await until(`!document.getElementById('paneTrends').classList.contains('hide')`, 10000, 'the Overview on screen');
  await until('window.__H("adsCodeIn()")', 15000, 'the later file in');
  await H.open('trends');
  const o = await drawn('trends');
  ok('the Overview, picked in the menu: the later file is fetched once and the page draws', await ev(FETCHED) === 1 && o.shown && !o.card && o.chars > 800, JSON.stringify(o));
  ok('…its names are filled now', await Hm('typeof ADSX + "," + typeof renderNg + "," + typeof ensureTrends') === 'object,function,function');
  ok('…and the title, the address and the menu are the Overview\'s', await H.txt('#pageTitle') === 'Overview' && (await ev('location.hash')) === '#trends' && await ev(`document.getElementById('tabTrends').classList.contains('on') && document.getElementById('grpAds').classList.contains('here')`));
  const thin = [];
  for (const [t] of PAGES.filter(p => p[0] !== 'trends')) {
    await H.open(t);
    const d = await drawn(t);
    if (!d.shown || d.card || d.chars < 200) thin.push(t + ' ' + JSON.stringify(d));
  }
  ok(`the other ${PAGES.length - 1} Advertising pages draw after it`, !thin.length, thin.join(' | '));
  ok('…and the later file was never fetched a second time', await ev(FETCHED) === 1);
  noErr('the Advertising pages', e2);

  /* ---------- 3. a tab opened straight on an Advertising address ---------- */
  console.log('3. a tab opened straight on an Advertising address');
  for (const [t, name] of [['st', 'Search Term Analysis (its own file stays in the page)'], ['ngram', 'N-Gram Analysis (its own file comes later)'], ['today', 'Today (opened by the page that turns)']]) {
    const e3 = errs.length;
    await fresh(t);
    await until('window.__H("adsCodeIn()")', 15000, 'the later file in');
    await H.open(t);
    const d = await drawn(t);
    ok(`${name}: fetched once, drawn`, await ev(FETCHED) === 1 && d.shown && !d.card && d.chars > 300 && await Hm('TAB_NOW') === t, JSON.stringify(d));
    noErr(t + ' as the first page', e3);
  }

  /* ---------- 4. a slow connection ---------- */
  console.log('4. a slow connection');
  const e4 = errs.length;
  const waitFor = (title, what) => until(`(document.querySelector('.adc-wait .adl-t') || {}).textContent === ${JSON.stringify(title)}`, 10000, what);
  await fresh('dash');
  await ev(net('slow'));
  await ev(`location.hash = '#ngram'`);
  await waitFor('Finding the word patterns', 'N-Gram Analysis waiting for its code');
  await sleep(900);   // the layout has had its pass meanwhile
  const held = await ev(`(() => { const p = document.getElementById('paneNgram'), a = document.querySelector('.adc-wait'), seen = e => !!e && e.getClientRects().length > 0;
    return { card: seen(a), after: !!a && a.previousElementSibling === p, title: a ? a.querySelector('.adl-t').textContent : '', busy: a ? a.getAttribute('aria-busy') : '', moving: a ? a.querySelector('.adl-bar').classList.contains('is-any') : false,
      page: document.getElementById('pageTitle').textContent, tab: document.getElementById('tabNgram').classList.contains('on'), hidden: p.classList.contains('hide') && !seen(p), panes: ${PANES},
      bar: !!document.querySelector('.sx-bar') && seen(document.querySelector('#paneNgram .sx-bar')), ads: document.body.classList.contains('sx-ads'), asked: window.__laterAsked }; })()`);
  ok('while the file is on its way: the loading card with the page\'s own words, under its title and its place in the menu', held.card && held.after && held.title === 'Finding the word patterns' && held.busy === 'true' && held.moving && held.page === 'N-Gram Analysis' && held.tab && held.asked === 1, JSON.stringify(held));
  ok('…the page itself is not open: its pane is hidden, no page\'s pane is on screen, and the layout shows no bar for it', held.hidden && held.panes.length === 0 && !held.bar && !held.ads, JSON.stringify(held));
  ok('…the page counts as busy, so the sign-in\'s background work waits for it', await Hm('adsCodeWaits("ngram")') === true && await Hm('adsBusy()') === true);
  await H.key('f');   // the layout's key for a page's Filters
  await H.key('/');   // …and for its search
  ok('…the layout\'s keys for a page\'s Filters and search open nothing', !(await ev(`!!document.querySelector('.sx-dr-open')`)) && await ev(`document.activeElement === document.body || !document.getElementById('paneNgram').contains(document.activeElement)`));
  await size(390, 844, true);
  await sleep(300);
  await shot('later-waiting-phone');
  ok('…on a phone the card is no wider than the screen', await ev('document.documentElement.scrollWidth <= window.innerWidth + 1'));
  await size(1440, 900);
  await shot('later-waiting-computer');
  // another Advertising page picked meanwhile
  await ev(`location.hash = '#camp'`);
  await waitFor('Opening your campaigns', 'Campaigns waiting for its code');
  const two = await ev(`({ cards: document.querySelectorAll('.adc-wait').length, after: document.querySelector('.adc-wait').previousElementSibling.id, panes: ${PANES}, page: document.getElementById('pageTitle').textContent, asked: window.__laterAsked })`);
  ok('another Advertising page picked meanwhile: its own card in its place, the first page\'s is gone, still one fetch', two.cards === 1 && two.after === 'paneCamp' && two.panes.length === 0 && two.page === 'Campaigns' && two.asked === 1, JSON.stringify(two));
  await ev('window.__laterGo()');
  await until('window.__H("adsCodeIn()")', 15000, 'the later file in');
  await H.open('camp');
  const c4 = await drawn('camp');
  ok('…and when the file is in, the page on screen is the one that opens, and the card is gone', c4.shown && !c4.card && c4.chars > 300 && await Hm('TAB_NOW') === 'camp' && !(await ev(`!!document.querySelector('.adc-wait')`)) && await ev(`document.getElementById('paneNgram').classList.contains('hide')`), JSON.stringify(c4));
  // a page outside Advertising picked meanwhile, from the Overview (the page whose leaving empties its charts: it drew none)
  await fresh('dash');
  await ev(net('slow'));
  await ev(`location.hash = '#ppch'`);
  await waitFor('Opening your PPC history', 'PPC History waiting for its code');
  await ev(`location.hash = '#trends'`);
  await waitFor('Getting your ads overview ready', 'the Overview waiting for its code');
  await ev(`location.hash = '#sales'`);
  await until(`!document.getElementById('paneSales').classList.contains('hide')`, 10000, 'Sales on screen');
  await sleep(300);
  const out = await ev(`({ panes: ${PANES}, card: !!document.querySelector('.adc-wait, .adc-fail'), page: document.getElementById('pageTitle').textContent })`);
  ok('a page outside Advertising picked meanwhile, from the Overview: it opens at once, and the card that waited is gone', await Hm('TAB_NOW') === 'sales' && out.panes.join() === 'paneSales' && !out.card && out.page !== 'Overview', JSON.stringify(out));
  await ev('window.__laterGo()');
  await until('window.__H("adsCodeIn()")', 15000, 'the later file in');
  await sleep(600);
  ok('…it stays on screen when the file is in', await Hm('TAB_NOW') === 'sales' && (await ev(PANES)).join() === 'paneSales' && !(await ev(`!!document.querySelector('.adl')`)));
  await H.open('st');
  ok('…Search Term Analysis opens from there as usual', (await drawn('st')).chars > 300 && await ev('window.__laterAsked') === 1);
  noErr('a slow connection', e4);

  /* ---------- 5. the file cannot be fetched, or is another version's ---------- */
  console.log('5. the file cannot be fetched, or is another version\'s');
  await fresh('dash');
  await ev(net('fail'));
  const e5 = errs.length;
  await ev(`location.hash = '#st'`);
  await until(`!!document.querySelector('.adc-fail')`, 10000, 'the page says it could not open');
  await sleep(800);   // the card has come into view (it fades in)
  const said = () => ev(`(() => { const p = document.getElementById('paneSt'), f = document.querySelector('.adc-fail');
    return { text: f ? f.innerText.replace(/\\s+/g, ' ').trim() : '', btn: f && f.querySelector('button') ? f.querySelector('button').textContent : '', role: f && f.querySelector('[role=alert]') ? 'alert' : '',
      after: !!f && f.previousElementSibling === p, hidden: p.classList.contains('hide'), panes: ${PANES}, loading: !!document.querySelector('.adc-wait'), page: document.getElementById('pageTitle').textContent }; })()`);
  let f = await said();
  ok('no answer from the server: "Could not open this page", why, and "Try again"', /^Could not open this page\. Sellora could not load the Advertising pages\. Check your connection, then try again\. Try again$/.test(f.text) && f.btn === 'Try again' && f.role === 'alert', JSON.stringify(f));
  ok('…in the place of the loading card, under the page\'s title, and the page is still not open', f.after && !f.loading && f.hidden && f.panes.length === 0 && f.page === 'Search Term Analysis', JSON.stringify(f));
  const look = async what => {
    const m = await measure('.adc-fail');
    const small = m.filter(x => x.size < 12), weak = m.filter(x => x.ratio != null && x.ratio < x.need);
    ok(`${what}: no text under 12 px, and every text clear of its background`, m.length > 0 && !small.length && !weak.length, JSON.stringify(small.concat(weak).slice(0, 3)));
    ok(`${what}: nothing wider than the screen`, await ev('document.documentElement.scrollWidth <= window.innerWidth + 1'));
  };
  await look('computer, light'); await shot('later-failed-computer');
  await theme('dark'); await look('computer, dark'); await shot('later-failed-computer-dark');
  await size(390, 844, true); await sleep(300);
  await look('phone, dark'); await shot('later-failed-phone-dark');
  await theme('light'); await look('phone, light'); await shot('later-failed-phone');
  ok('…on a phone the button is 44 px high to the finger', await ev(`document.querySelector('.adc-fail button').getBoundingClientRect().height >= 44`), await ev(`document.querySelector('.adc-fail button').getBoundingClientRect().height`));
  await size(1440, 900);
  await ev(`location.hash = '#invguard'`);
  await until(`/Inventory Guard/.test((document.querySelector('.adc-fail') || {}).innerText || '')`, 10000, 'Inventory Guard says it could not open').catch(() => {});
  const g5 = await ev(`(() => { const f = document.querySelector('.adc-fail'); return f ? f.innerText.replace(/\\s+/g, ' ').trim() : ''; })()`);
  ok('Inventory Guard, a page of the Inventory menu, is called by its own name there', /^Could not open this page\. Sellora could not load Inventory Guard\. Check your connection, then try again\. Try again$/.test(g5), g5);
  await ev(`location.hash = '#st'`);
  await until(`/Advertising pages/.test((document.querySelector('.adc-fail') || {}).innerText || '')`, 10000, 'Search Term Analysis again');
  noErr('while it could not be fetched', e5);
  await ev(net('ok'));
  const e5b = errs.length;
  await H.click('.adc-fail button');
  await until('window.__H("adsCodeIn()")', 15000, 'the later file in');
  await H.open('st');
  const s5 = await drawn('st');
  ok('"Try again" once the connection is back: the page opens', s5.shown && !s5.card && s5.chars > 300 && !(await ev(`!!document.querySelector('.adc-fail, .adc-wait')`)), JSON.stringify(s5));
  noErr('after "Try again"', e5b);

  await fresh('dash');
  await ev(net('gone'));
  await ev(`location.hash = '#st'`);
  await until(`!!document.querySelector('.adc-fail')`, 10000, 'the page says a new version is ready');
  await sleep(800);
  f = await said();
  ok('the server answers with the page itself (this version\'s file is gone): "A new version of Sellora is ready" and "Update now"', /^A new version of Sellora is ready\. This tab still has the older one\. Update to open the Advertising pages\. Update now$/.test(f.text) && f.btn === 'Update now', JSON.stringify(f));
  ok('…nothing of that answer was run', await Hm('adsCodeIn()') === false && await Hm('typeof ADSX') === 'undefined');
  await shot('later-new-version-computer');
  await size(390, 844, true); await sleep(300); await shot('later-new-version-phone'); await size(1440, 900);
  await ev(net('ok'));
  await H.click('.adc-fail button');
  await H.signedIn();
  await until('window.__H("adsCodeIn()")', 15000, 'the later file in after the reload');
  await H.open('st');
  ok('"Update now" reloads the page, which opens Search Term Analysis', (await drawn('st')).chars > 300 && await ev(FETCHED) === 1);

  /* ---------- what it weighs ---------- */
  const page = Buffer.byteLength(assemble()), later = Buffer.byteLength(L.chunk.text);   // as built here: no file of public/ is needed
  console.log(`MEASURED the page: ${Math.round(page / 1024).toLocaleString('en-US')} KB; the later file, fetched by the first Advertising page: ${Math.round(later / 1024).toLocaleString('en-US')} KB (${L.names.length} files)`);

  H.stop();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { try { if (H) H.stop(); } catch { /* gone */ } console.log('  FAIL the check itself stopped: ' + (e && e.stack || e)); console.log(`\n${pass} passed, ${fail + 1} failed`); process.exit(1); });
