/* OUR OWN TEST (never touched by the sync): the one loading screen of the 11 Advertising pages (src/app/ads/ads-loading.js, 22 Dec
 * 2026), in a real browser (headless Chrome). The stand-ins are in tests/sellora-ads-harness.js: the page as the Sellora build
 * makes it WITHOUT the backend switch, on 127.0.0.1, with a stand-in backend made slow (MODE.wait) and an in-memory Firebase made
 * slow (__FB.wait). Every outside address is blocked. Nothing is clicked that saves.
 * What it checks:
 *   1. every Advertising page, opened while its reads are slow: the loading screen, no error, none of the page's own blocks
 *      (tables, cards full of "—") under it; once the reads are in, it is gone and the page's blocks are there;
 *   2. N-Gram Analysis (the reported bug) and Campaigns, Search Term Analysis: "could not be read" is never on screen, not
 *      even for one frame, while a good load runs; the progress only counts reads that are in; with 60 days picked on this
 *      device the page waits for that report too, as a step of its own, and opens on it;
 *   3. a read that fails: "trying again (2 of 5)" on the loading screen, then the page's own error card; "Try again" goes back to
 *      the loading screen (not the old error) and then draws;
 *   4. the look: no text under 12 px, 4.5:1 in light and in dark, nothing wider than a phone's screen, still with ✨ off;
 *   5. no page outside Advertising has it.
 * Without Chrome (or a Node without WebSocket): SKIP, exit 0 — except in CI (CI=true), where it is required.
 * Screenshots: ADS_SHOTS=<dir>, else <OS temp>/sellora-ads-chrome.   CHROME=<path> for another browser.
 *   node tests/sellora-ads-loading-chrome-test.js */
'use strict';
const fs = require('fs'), path = require('path');
const { canRun, start, sleep, add, ADS_PAGES, CACHE, TODAY } = require('./sellora-ads-harness.js');

let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + String(extra).slice(0, 600) : '')); } };

const why = canRun();
if (why) {
  if (process.env.CI) { console.log('  FAIL the real-browser check cannot run: ' + why + ' — it is required in CI'); console.log('\n0 passed, 1 failed'); process.exit(1); }
  console.log('  SKIP the real-browser check: ' + why);
  console.log('\n0 passed, 0 failed (skipped)');
  process.exit(0);
}

const PAGES = ADS_PAGES.concat([['camp', 'paneCamp', 'Campaigns']]);
const paneOf = t => PAGES.find(p => p[0] === t)[1];
// what the page's own blocks are called: what must not be on screen under the loading screen (Dayparting's Sales calendar loads by itself)
const BLOCKS = ':is(.card, .sta-tcard, .sta-box, .sd-card, .sd-panel, .px-card, .kpi, .metric, table, .tabulator)';
const BAD = '/could not (be read|load)|No answer from the backend/i';
// The words really on screen in an element (innerText also gives those of a closed drawer). Not the "Data as of" line's live ad
// spend (.ads-asof-live): a read of its own, straight from Supabase, which is blocked here, so it always says it could not be read.
const SAID = `window.__said = p => { const w = document.createTreeWalker(p, 4), o = []; while (w.nextNode()) { const x = w.currentNode, e = x.parentElement;
  if (x.data.trim() && e.getClientRects().length && !e.closest('style, script, .ads-asof-live')) o.push(x.data.trim()); } return o.join(' ').replace(/\\s+/g, ' '); }`;

let H = null;
(async () => {
  H = await start();
  const { MODE, errs, ev, until, measure, shot, size, theme } = H;
  // The page with nothing read yet, on the Dashboard; then the tab, its reads slow.
  const fresh = async (wait, fbWait) => {
    MODE.fail = false;
    MODE.wait = null;
    await H.fresh();
    await H.send('Page.navigate', { url: H.BASE + '/#dash' });
    await H.signedIn();
    await ev(SAID);
    MODE.wait = wait;
    await ev(`window.__FB.wait = ${fbWait || 0}`);
  };
  const go = t => ev(`location.hash = '#${t}'`);
  const state = t => ev(`(() => { const p = document.getElementById('${paneOf(t)}'), a = p.querySelector('.adl'), seen = e => e.getClientRects().length > 0, said = window.__said(p), at = said.search(${BAD});
    return { on: !!a && seen(a), title: a ? a.querySelector('.adl-t').textContent : '', n: a ? a.querySelector('.adl-n').textContent : '', note: a && !a.querySelector('.adl-note').hidden ? a.querySelector('.adl-note').textContent : '',
      now: a ? Number(a.querySelector('.adl-bar').getAttribute('aria-valuenow')) : null, done: a ? a.querySelectorAll('.adl-steps .is-done').length : 0,
      bad: at < 0 ? '' : said.slice(Math.max(0, at - 80), at + 80), text: said.slice(0, 1500),
      blocks: [...p.querySelectorAll('${BLOCKS}')].filter(e => seen(e) && !e.closest('.adl, .pk-controls, .px-toolbar, .sx-drawer, .sx-bar, #dpCal')).map(e => e.id || e.className).slice(0, 6) }; })()`);
  // (the page on screen: the first Advertising page of a session is closed until its code is in, ads/ads-code.js; 24 Dec 2026)
  const gone = t => until(`!document.getElementById('${paneOf(t)}').classList.contains('hide') && !document.querySelector('#${paneOf(t)} .adl')`, 20000, t + ' loaded');

  console.log('== 1. every Advertising page: the loading screen while it reads, its own blocks after ==');
  const titles = new Set();
  for (const [t, , name] of PAGES) {
    await fresh(q => (q.cache ? 900 : 700), 500);
    await go(t);
    await until(`(() => { const a = document.querySelector('#${paneOf(t)} .adl'); return !!a && a.getClientRects().length > 0; })()`, 4000, name + ' loading screen').catch(() => { /* said below */ });
    const s = await state(t);
    titles.add(s.title);
    ok(`${name}: the loading screen, in the page's own words`, s.on && s.title.length > 8, JSON.stringify(s));
    ok(`${name}: no error, and none of its own blocks under it`, !s.bad && !s.blocks.length, JSON.stringify([s.bad, s.blocks]));
    MODE.wait = null;
    await ev('window.__FB.wait = 0');
    await gone(t);
    await sleep(300);
    const d = await state(t);
    ok(`${name}: gone once it has read, and the page is there`, !d.on && d.blocks.length > 0 && !await ev(`document.getElementById('${paneOf(t)}').classList.contains('adl-on')`), JSON.stringify(d));
  }
  ok('each page has words of its own', titles.size === PAGES.length, [...titles].join(' | '));

  console.log('== 2. a good load never says "could not be read"; the progress counts only what is in ==');
  for (const t of ['ngram', 'st', 'camp']) {
    const late = ['srchTerm', 'targeting', 'adGroup', 'adEntities', 'stSettled', 'stRecent', 'tgtSettled', 'tgtRecent'];
    await fresh(q => (late.includes(q.cache) ? 300 + late.indexOf(q.cache) * 220 : 250), 0);
    // every change of the page, as it happens: the words on screen and the count
    await ev(`(() => { const p = document.getElementById('${paneOf(t)}'); window.__seen = { bad: [], n: [], on: 0 };
      const look = () => { const a = p.querySelector('.adl'); if (p.classList.contains('hide')) return; const said = window.__said(p); if (${BAD}.test(said)) window.__seen.bad.push(said.slice(0, 300));
        if (a) { window.__seen.on++; const n = Number(a.querySelector('.adl-bar').getAttribute('aria-valuenow')); if (window.__seen.n[window.__seen.n.length - 1] !== n) window.__seen.n.push(n); } };
      new MutationObserver(look).observe(p, { subtree: true, childList: true, attributes: true, characterData: true }); })()`);
    await go(t);
    await until(`(() => { const a = document.querySelector('#${paneOf(t)} .adl'); return !!a && a.getClientRects().length > 0; })()`, 6000, t + ' loading screen').catch(() => { /* said below: seen.on */ });
    await gone(t);
    await sleep(300);
    const seen = await ev('window.__seen');
    ok(`${t}: "could not be read" / "No answer from the backend" never on screen`, seen.on > 0 && !seen.bad.length, JSON.stringify(seen.bad.slice(0, 2)));
    ok(`${t}: the count only goes up, one report at a time as they come in`, seen.n[0] === 0 && seen.n.length >= 5 && seen.n.every((v, i) => !i || v > seen.n[i - 1]), seen.n.join(','));
  }

  // 60 days picked last time: its report (read after the others) is a step of its own, and the page opens on that window.
  const from = add(TODAY, -60), to = add(TODAY, -1);
  for (const [n, src] of [['stD60', 'stSettled'], ['tgtD60', 'tgtSettled'], ['plcD60', 'plcSettled']]) {
    CACHE[n] = { at: CACHE[src].at, from, to, d: Object.fromEntries(['SP', 'CPC'].map(b => [b, Object.assign({}, CACHE[src].d[b], { from, to })])) };
  }
  for (const [t, bar] of [['st', 'stWin'], ['ngram', 'ngWin'], ['plc', 'plcWinSeg']]) {
    await fresh(q => (/D(14|60)$/.test(q.cache || '') ? 1500 : 60), 0);
    await H.Hm(`STA_WIN = '60'`);
    await go(t);
    const last = `document.querySelector('#${paneOf(t)} .adl-steps li:last-child')`;
    const step = await until(`(() => { const a = document.querySelector('#${paneOf(t)} .adl'); return !!a && a.querySelectorAll('.adl-steps .is-done').length === ${t === 'plc' ? 6 : 5} && ${last}.className === 'is-now' && /14 and 60 days/.test(${last}.textContent); })()`, 6000, t).then(() => true, () => false);
    ok(`${t}, 60 days picked: every other step ticked, still waiting for "14 and 60 days"`, step, JSON.stringify(await state(t)));
    if (t === 'st') {
      // What comes in meanwhile (the put-away suggestions, the product titles) draws nothing: the page waits for the report picked.
      await H.Hm(`MK.subs.forEach(f => f())`);
      ok('st: the put-away suggestions coming in meanwhile do not end the loading screen', await ev(`!!document.querySelector('#${paneOf(t)} .adl')`));
    }
    await gone(t);
    await sleep(200);
    ok(`${t}: opened on 60 days`, /60 days/.test(await ev(`(document.querySelector('#${bar} .on') || {}).textContent || ''`)), await ev(`document.getElementById('${bar}').textContent`));
  }
  ['stD60', 'tgtD60', 'plcD60'].forEach(n => delete CACHE[n]);

  console.log('== 3. a read that fails: tried again on the loading screen, then the error card, then "Try again" ==');
  await fresh(() => 120, 0);
  await H.Hm('STA_RETRY_WAITS.splice(0, 4, 500, 500, 500, 500)');
  MODE.fail = true;
  await go('ngram');
  await until(`(() => { const n = document.querySelector('#paneNgram .adl-note'); return !!n && !n.hidden; })()`, 5000, 'the second try');
  const r = await state('ngram');
  ok('while it tries again: still the loading screen, saying which try it is on, and no error card', r.on && /trying again \([2-5] of 5\)/.test(r.note) && !r.blocks.length && !/Could not load/.test(r.text), JSON.stringify(r));
  await shot('loading-retry');
  await gone('ngram');
  const f = await state('ngram');
  ok('every try failed: the page\'s own error card with the reason and "Try again"', !f.on && /Could not load the search terms/.test(f.text) && /stand-in: the read failed/.test(f.text), f.text);
  MODE.fail = false;
  MODE.wait = () => 700;
  await H.click('#ngTable [data-staretry]');
  const a = await state('ngram');
  ok('"Try again": the loading screen at once, not the old error', a.on && !a.bad && !a.note, JSON.stringify(a));
  await gone('ngram');
  await sleep(300);
  ok('…and then the page draws', /Burning Money/.test((await state('ngram')).text));
  // Every other page, every read failing: the loading screen must never stay up.
  for (const [t, , name] of PAGES.filter(p => p[0] !== 'ngram')) {
    await fresh(() => 60, 0);
    await H.Hm('STA_RETRY_WAITS.splice(0, 4, 50, 50, 50, 50)');
    MODE.fail = true;
    await go(t);
    await until(`!document.getElementById('${paneOf(t)}').classList.contains('hide')`, 5000, name);
    await sleep(400);
    const left = await until(`!document.querySelector('#${paneOf(t)} .adl')`, 12000, name).then(() => true, () => false);
    const e = await state(t);
    ok(`${name}, every read failing: the loading screen goes, the page's own words come back`, left && e.text.length > 40, JSON.stringify(e).slice(0, 500));
  }
  MODE.fail = false;

  console.log('== 4. the look ==');
  await fresh(null, 0);
  // The Advertising pages' code first (ads/ads-code.js; 24 Dec 2026). From here on no backend answer comes, and this test's
  // server speaks HTTP/1.1: the browser keeps six calls open at a time, so the code file would wait in line behind six that
  // hang. (The live site's front door speaks HTTP/2, where nothing waits in line.) This part is about the page's own loading screen.
  await H.Hm(`typeof adsCodeLoad === 'function' ? adsCodeLoad().then(() => true) : true`);
  MODE.wait = () => 60000;
  await go('ngram');
  await until(`!!document.querySelector('#paneNgram .adl')`, 4000, 'the loading screen');
  await sleep(700);
  for (const th of ['light', 'dark']) {
    await theme(th);
    const m = await measure('#paneNgram .adl');
    // the words stand on the card, over a faint tint (light 10 %, dark 18 % at the most): read against the card
    const bad = m.filter(x => x.size < 12 || (x.ratio != null && x.ratio < x.need));
    ok(`${th}: ${m.length} pieces of text, none under 12 px, each at least 4.5:1`, m.length >= 8 && !bad.length, JSON.stringify(bad.slice(0, 4)));
    await shot('loading-ngram-' + th);
  }
  await theme('light');
  const moving = () => ev(`document.getAnimations().filter(x => x.playState === 'running' && x.effect && x.effect.target && x.effect.target.closest('.adl')).length`);
  ok('it moves', await moving() > 5, await moving());
  await ev(`document.documentElement.classList.add('sb-still')`);
  await sleep(100);
  ok('✨ off (html.sb-still): the same card, nothing moving', await moving() === 0 && (await state('ngram')).on, await moving());
  await ev(`document.documentElement.classList.remove('sb-still')`);
  await size(390, 844, true);
  await sleep(300);
  const wide = await ev(`(() => { const a = document.querySelector('#paneNgram .adl'); return [Math.round(a.getBoundingClientRect().right), innerWidth, [...a.querySelectorAll('.adl-hero *')].filter(e => !e.closest('.adl-sky, .adl-bar') && e.getClientRects().length && e.getBoundingClientRect().right > innerWidth + 1).length]; })()`);
  ok('a phone: nothing runs off the side', wide[0] <= wide[1] && wide[2] === 0, wide.join(' / '));
  await shot('loading-ngram-phone');
  await size(1440, 900);

  console.log('== 5. Advertising, and Inventory Age with words of its own ==');
  const APP = path.join(__dirname, '..', 'src', 'app'), users = [];
  (function walk(d) { fs.readdirSync(d, { withFileTypes: true }).forEach(e => { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (/adsLoadOn\(/.test(fs.readFileSync(p, 'utf8'))) users.push(path.relative(APP, p).split(path.sep).join('/')); }); })(APP);
  ok('only the Advertising pages\' own files call it (Live vs Last Year\'s is in sales/), and Inventory Age (2 Jan 2027), which brings its own words', users.length > 5 && users.every(u => u.startsWith('ads/') || ['sales/live-yoy.js', 'inventory/inventory-age.js'].includes(u)), users.join(', '));
  await go('sales');
  await sleep(500);
  ok('the Sales Dashboard has none', !await ev(`[...document.querySelectorAll('.adl')].some(e => e.getClientRects().length)`));

  ok('no error in the page', !errs.length, errs.slice(0, 3).join(' | '));
  console.log('  (screenshots: ' + H.OUT + ')');
  H.stop();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.log('  FAIL the test itself threw: ' + (e && e.stack || e)); if (H) H.stop(); console.log(`\n${pass} passed, ${fail + 1} failed`); process.exit(1); });
