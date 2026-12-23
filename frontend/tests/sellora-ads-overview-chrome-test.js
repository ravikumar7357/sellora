/* OUR OWN TEST (never touched by the sync): the Advertising Overview opens on Yesterday and never shows old figures first (22 Dec
 * 2026: src/app/ads/placement.js, account-trends.js, ads-charts.js), in a real browser (headless Chrome). The stand-ins are in
 * tests/sellora-ads-harness.js: the page as the Sellora build makes it WITHOUT the backend switch, on 127.0.0.1, with a stand-in
 * backend made slow (MODE.wait) and an in-memory Firebase holding an OLD audit/trends: it ends 4 days ago, with $777,777 a day.
 * Everything the page draws is kept, so old figures on screen for a moment are seen too. Every outside address is blocked.
 * What it checks:
 *   1. a first visit: the loading screen, and not one old figure at any moment; then Yesterday with its date beside it (also on
 *      a laptop-wide window), the figures of that day, each change against the same weekday last week, "still coming in" on the
 *      ad sales, 14 days in the charts;
 *   2. a second visit the same day: drawn at once from this browser's own copy, with the same figures; a copy made on an earlier
 *      day is not used; the copy has a name of its own, which no other page reads;
 *   3. a range picked here stays while the visit lasts, one picked on another Ads page does not move the Overview, and a new
 *      visit or a new day opens on Yesterday again;
 *   4. yesterday's sales not in yet: the last day that has them, by its date, never called yesterday; every read failing: the page
 *      says so and is not left on the loading screen.
 * Without Chrome (or a Node without WebSocket): SKIP, exit 0 — except in CI (CI=true), where it is required.
 * Screenshots: ADS_SHOTS=<dir>, else <OS temp>/sellora-ads-chrome.   CHROME=<path> for another browser.
 *   node tests/sellora-ads-overview-chrome-test.js */
'use strict';
const fs = require('fs'), path = require('path');
const { canRun, start, sleep, add, DAILY, ADS, CACHE, TODAY, YEST } = require('./sellora-ads-harness.js');

let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + String(extra).slice(0, 600) : '')); } };

const why = canRun();
if (why) {
  if (process.env.CI) { console.log('  FAIL the real-browser check cannot run: ' + why + ' — it is required in CI'); console.log('\n0 passed, 1 failed'); process.exit(1); }
  console.log('  SKIP the real-browser check: ' + why);
  console.log('\n0 passed, 0 failed (skipped)');
  process.exit(0);
}

const BRANDS = ['SP', 'CPC'], WEEK_AGO = add(YEST, -7);
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const named = d => `${DOW[new Date(d + 'T00:00:00Z').getUTCDay()]} ${Number(d.slice(8))} ${MON[Number(d.slice(5, 7)) - 1]}`;
// Amazon's own totals, as the backend caches them (matchBiz: sales, units, orders, sessions, page views; matchAds by ad type)
const biz = Object.fromEntries(BRANDS.map(b => [b, Object.fromEntries(Object.entries(DAILY[b]).map(([d, v]) => [d, [v[0], v[1], v[2], v[1] * 25, v[1] * 33]]))]));
const ads = Object.fromEntries(BRANDS.map(b => [b, Object.fromEntries(Object.entries(ADS[b]).map(([d, v]) => [d, { sp: [v[0], v[1], v[2], v[4], v[3]] }]))]));
const both = (src, d, i) => BRANDS.reduce((t, b) => t + src[b][d][i], 0);
const change = (src, i) => (both(src, YEST, i) / both(src, WEEK_AGO, i) - 1) * 100;

// audit/trends as an old copy: up to 4 days ago, $777,777 a day and no ad figures
const OLD_AT = add(TODAY, -4) + ' 09:00';
const OLD = { at: OLD_AT, adAt: '', adFrom: '', adTo: '', pending: [], adDone: {} };
BRANDS.forEach(b => { OLD[b] = Object.fromEntries(Object.keys(DAILY[b]).filter(d => d <= add(TODAY, -4)).map(d => [d, [777777, 9, 9, 0, 0, 0, 0, 0]])); });

let H = null;
(async () => {
  H = await start();
  const { MODE, errs, ev, Hm, until, shot, size } = H;
  const READS = q => !!(q.cache || q.daily);
  const normal = q => (q.cache === 'matchBiz' ? { ok: true, data: { at: CACHE.daily.at, d: biz } } : q.cache === 'matchAds' ? { ok: true, data: { at: CACHE.daily.at, d: ads } } : undefined);
  MODE.store = { 'audit/trends': OLD };
  MODE.answer = normal;
  // Load the page again on `hash`; everything ever drawn on the Overview is kept in __seen (its boxes, card and table).
  const visit = async (hash, wait) => {
    MODE.wait = wait ? q => (READS(q) ? wait : 0) : null;
    await H.send('Page.navigate', { url: 'about:blank' });
    await H.send('Page.navigate', { url: H.BASE + '/#' + hash });
    await until(`!!document.getElementById('paneTrends')`, 15000, 'the page');
    await ev(`(() => { const p = document.getElementById('paneTrends'); window.__seen = [];
      const look = () => { const t = ['tBoxes', 'tKpis', 'tTable'].map(i => (document.getElementById(i) || {}).textContent || '').join(' '); if (/\\$/.test(t)) window.__seen.push(t.replace(/\\s+/g, ' ')); };
      look(); new MutationObserver(look).observe(p, { subtree: true, childList: true, characterData: true }); })()`);
    await H.signedIn();
  };
  const loading = `!!document.querySelector('#paneTrends .adl')`;
  const drawn = () => until(`!${loading} && document.querySelectorAll('#tBoxes .adx-box').length === 10`, 20000, 'the Overview drawn');
  const boxes = () => ev(`(() => { const o = {}; document.querySelectorAll('#tBoxes .adx-box').forEach(b => { const v = b.querySelector('.adx-v b');
    o[b.dataset.k || 'sessions'] = { v: Number(v.dataset.v), txt: v.textContent, pill: (b.querySelector('.adx-v').textContent.replace(v.textContent, '')).trim(), notes: [...b.querySelectorAll('.adx-note')].map(n => n.textContent.trim()),
      cut: [...b.querySelectorAll('.adx-note')].some(n => n.scrollWidth > n.clientWidth) }; }); return o; })()`);
  const range = () => Hm('tRangeKey()');
  const button = () => ev(`(() => { const b = document.querySelector('#paneTrends .sx-dates .segbtn.on'), s = document.getElementById('tWhen'); return { txt: b ? b.textContent.replace(/\\s+/g, ' ').trim() : '', date: !!s && !!s.closest('.sx-dates') && s.getClientRects().length > 0 ? s.textContent.trim() : '' }; })()`);
  // anything drawn that says it is as at the old copy's date (the card and the line above the boxes always say it), or its last day
  const oldSeen = () => ev(`window.__seen.filter(t => t.includes('as at ${OLD_AT}') || /777,777|1,555,554/.test(t)).slice(0, 2)`);

  console.log('== 1. a first visit: Yesterday, and never an old figure ==');
  await H.fresh();
  await visit('trends', 900);
  await until(loading, 5000, 'the loading screen');
  const mid = await ev(`({ boxes: document.querySelectorAll('#tBoxes .adx-box').length, seen: window.__seen.length })`);
  const b0 = await button();
  ok('while last night\'s figures come in: the loading screen, no figures', !mid.boxes && !mid.seen, JSON.stringify(mid));
  ok('…and Yesterday is already picked, its real date in words beside the buttons', b0.txt.includes('Yesterday') && b0.date.startsWith(named(YEST)), JSON.stringify(b0));
  await drawn();
  await sleep(500);
  const old = await oldSeen();
  ok('not one old figure was on screen at any moment', !old.length && await ev('window.__seen.length') > 0, JSON.stringify(old));
  ok('it opened on Yesterday', await range() === 'y', await range());
  const b1 = await boxes();
  ok('the boxes hold that day alone, both brands: sales and ad spend', Math.abs(b1.sales.v - both(DAILY, YEST, 0)) < 1 && Math.abs(b1.spend.v - both(ADS, YEST, 2)) < 1, JSON.stringify([b1.sales, b1.spend]));
  const pct = (b, want) => { const m = /([▲▼]) ([\d.]+)%/.exec(b.pill); return !!m && (m[1] === '▲') === (want > 0) && Math.abs(Number(m[2]) - Math.abs(want)) < 0.11; };
  ok('each change is against the same day last week', pct(b1.sales, change(DAILY, 0)) && pct(b1.spend, change(ADS, 2)) && pct(b1.clicks, change(ADS, 1)), JSON.stringify([b1.sales.pill, change(DAILY, 0), b1.spend.pill, change(ADS, 2)]));
  ok('…and every box says so by name', Object.values(b1).every(b => b.notes[0] === 'vs ' + named(WEEK_AGO)), JSON.stringify(Object.values(b1).map(b => b.notes)));
  ok('"still coming in" on the ad sales only', Object.entries(b1).every(([k, b]) => b.notes.includes('still coming in') === (k === 'adSales')), JSON.stringify(b1.adSales));
  ok('the line above the boxes names both days', (await H.txt('#tBoxes .adx-meta')).includes(`the same day last week (${named(YEST)} against ${named(WEEK_AGO)})`), await H.txt('#tBoxes .adx-meta'));
  ok('the table compares the same way: "vs last week"', /vs last week/.test(await H.txt('#tTable')) && !/vs prev/.test(await H.txt('#tTable')));
  const caps = await ev(`[...document.querySelectorAll('#paneTrends .adx-card, #paneTrends .card')].map(c => c.textContent.replace(/\\s+/g, ' ')).filter(t => /^(Spend & ad sales|ACoS & TACoS|Sales, ad spend)/.test(t)).map(t => t.slice(0, 120))`);
  ok('the charts keep 14 days, up to yesterday', caps.length >= 1 && caps.every(t => /Last 14 days/.test(t)), JSON.stringify(caps));
  for (const w of [1440, 1280]) {
    await size(w, 900);
    await sleep(300);
    const b = await button(), c = await boxes();
    ok(`${w} px: the date and the day it is compared with are beside the buttons, and no caption is cut`, b.date === `${named(YEST)} compared with ${named(WEEK_AGO)}` && !Object.values(c).some(x => x.cut), JSON.stringify([b, Object.entries(c).filter(([, x]) => x.cut)]));
    await shot('overview-yesterday-' + w);
  }
  await size(1440, 900);

  console.log('== 2. a second visit the same day ==');
  const key = 'sellora.adsOverview.days.tester@example.com';
  ok('this browser keeps its own copy, under a name of its own', await ev(`!!localStorage.getItem('${key}')`), await ev('Object.keys(localStorage).join()'));
  const APP = path.join(__dirname, '..', 'src', 'app'), users = [];
  (function walk(d) { fs.readdirSync(d, { withFileTypes: true }).forEach(e => { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (fs.readFileSync(p, 'utf8').includes('adsOverview.days')) users.push(path.relative(APP, p).split(path.sep).join('/')); }); })(APP);
  ok('…which no other page reads (Numbers Check reads audit/trends)', users.join() === 'ads/account-trends.js', users.join());
  await visit('trends', 4000);
  const t0 = Date.now();
  await drawn();
  const took = Date.now() - t0, b2 = await boxes();
  ok('drawn at once from that copy, before any read is back (each takes 4 s here)', took < 3000, took + ' ms');
  ok('…with the same figures as before', ['sales', 'spend', 'adSales', 'acos', 'orders', 'clicks'].every(k => b2[k].v === b1[k].v && b2[k].pill === b1[k].pill), JSON.stringify([b1.sales, b2.sales]));
  ok('…and named the same: all ad types', /all types/.test(await H.txt('#tBoxes')) && !/SP only/.test(await H.txt('#tBoxes')));
  await until(`!/loading the sessions/.test(document.getElementById('tBoxes').textContent)`, 15000, 'the sessions');
  ok('…the sessions follow', (await boxes()).sessions.txt === b1.sessions.txt, JSON.stringify((await boxes()).sessions));
  await ev(`(() => { const c = JSON.parse(localStorage.getItem('${key}')); c.at = '${add(TODAY, -1)} 12:00'; localStorage.setItem('${key}', JSON.stringify(c)); })()`);
  await visit('trends', 700);
  await until(loading, 5000, 'the loading screen');
  ok('a copy made on an earlier day is not used: the loading screen, no figures', !(await ev('window.__seen.length')));
  await drawn();
  ok('…and no old figure after it either', !(await oldSeen()).length);

  console.log('== 3. a range picked here, a new visit, a new day ==');
  // By the menu button, as people do. Not by the address: Search Term Analysis writes its filters into the address each time it
  // draws, and on a slow machine that put #st back before the page had seen the new one.
  const go = async (tab, pane) => { await ev(`document.getElementById('tab${tab[0].toUpperCase() + tab.slice(1)}').click()`); await until(`!document.getElementById('${pane}').classList.contains('hide')`, 8000, tab); await sleep(300); };
  await Hm(`tRangePick('30')`);
  ok('30 days picked on the Overview', await range() === '30', await range());
  const dmy = d => `${Number(d.slice(8, 10))} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(d.slice(5, 7)) - 1]}`;
  const b30 = await boxes(), sum30 = (src, i, a, z) => { let t = 0; for (let d = a; d <= z; d = add(d, 1)) t += both(src, d, i); return t; };
  ok('…the boxes hold 30 days, all ending yesterday', Math.abs(b30.sales.v - sum30(DAILY, 0, add(TODAY, -30), YEST)) < 2, JSON.stringify([b30.sales, sum30(DAILY, 0, add(TODAY, -30), YEST)]));
  ok('…their change is the whole 30 days against the 30 before, sales and ad spend, and each box names those days', pct(b30.sales, (sum30(DAILY, 0, add(TODAY, -30), YEST) / sum30(DAILY, 0, add(TODAY, -60), add(TODAY, -31)) - 1) * 100)
    && pct(b30.spend, (sum30(ADS, 2, add(TODAY, -30), YEST) / sum30(ADS, 2, add(TODAY, -60), add(TODAY, -31)) - 1) * 100) && b30.sales.notes[0].startsWith('vs ' + dmy(add(TODAY, -60))) && !Object.values(b30).some(x => x.cut), JSON.stringify([b30.sales, b30.spend]));
  ok('…and the line above says it', /this range against the one just before it/.test(await H.txt('#tBoxes .adx-meta')) && b30.adSales.notes.includes('still coming in') && !b30.sales.notes.some(n => /coming in/.test(n)), JSON.stringify([await H.txt('#tBoxes .adx-meta'), b30.adSales.notes]));
  await go('st', 'paneSt');
  await go('trends', 'paneTrends');
  ok('another page and back: still 30 days', await range() === '30', await range());
  await visit('trends', 0);
  await drawn();
  ok('the page loaded again: Yesterday', await range() === 'y', await range());
  await visit('st', 0);
  await until(`!document.getElementById('paneSt').classList.contains('hide')`, 8000, 'st');
  await Hm(`pkRangeSet('30')`);
  await go('trends', 'paneTrends');
  await drawn();
  ok('30 days picked on another Ads page: the Overview still opens on Yesterday', await range() === 'y', await range());
  await Hm(`tRangePick('30')`);
  await Hm(`T_VISIT = '${YEST}'; T_SEEN = '${YEST}'; document.dispatchEvent(new Event('visibilitychange'))`);
  await sleep(600);
  await drawn();
  ok('a tab left open since yesterday, looked at again: Yesterday', await range() === 'y', await range());

  console.log('== 4. yesterday not in yet; nothing can be read ==');
  const LAST = add(TODAY, -2);
  const less = src => Object.fromEntries(BRANDS.map(b => [b, Object.fromEntries(Object.entries(src[b]).filter(([d]) => d <= LAST))]));
  MODE.answer = q => (q.cache === 'daily' ? { ok: true, data: { at: CACHE.daily.at, d: less(DAILY) } } : q.cache === 'ads' ? { ok: true, data: { at: CACHE.daily.at, d: less(ADS) } }
    : q.cache === 'matchBiz' ? { ok: true, data: { at: CACHE.daily.at, d: less(biz) } } : q.cache === 'matchAds' ? { ok: true, data: { at: CACHE.daily.at, d: less(ads) } } : undefined);
  await H.fresh();
  await visit('trends', 300);
  await drawn();
  await sleep(300);
  const b4 = await button(), head = await H.txt('#tKpis');
  ok('the button says which day it is, and so do the words beside it', b4.txt.includes('latest: ' + named(LAST)) && b4.date.startsWith(named(LAST)), JSON.stringify(b4));
  ok('…and the page does not call it yesterday', /the last day with sales/.test(head) && /sales data ends/.test(head) && !/— yesterday/.test(head), head);
  ok('…its figures are that day\'s, against the same day a week before it', Math.abs((await boxes()).sales.v - both(DAILY, LAST, 0)) < 1 && (await boxes()).sales.notes[0] === 'vs ' + named(add(LAST, -7)), JSON.stringify((await boxes()).sales));
  ok('…and no copy is kept that would be taken for a full one', !await ev(`(() => { const c = JSON.parse(localStorage.getItem('${key}') || 'null'); return !!c && window.__H('tFresh(' + JSON.stringify(c) + ')'); })()`));
  MODE.answer = normal;
  await H.fresh();
  MODE.fail = true;
  await visit('trends', 100);
  await until(`!${loading} && document.getElementById('paneTrends').getClientRects().length > 0 && /\\$/.test(document.getElementById('tBoxes').textContent)`, 20000, 'the page after the failed reads');
  const said = await ev(`document.getElementById('paneTrends').textContent.replace(/\\s+/g, ' ')`);
  ok('every read failing: the page says so, with the date of what it shows', /could not be brought in|Could not be read|Nothing new from last night/.test(said) && said.includes(OLD_AT.slice(0, 10)), said.slice(0, 500));
  MODE.fail = false;

  ok('no error in the page', !errs.length, errs.slice(0, 3).join(' | '));
  console.log('  (screenshots: ' + H.OUT + ')');
  H.stop();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.log('  FAIL the test itself threw: ' + (e && e.stack || e)); if (H) H.stop(); console.log(`\n${pass} passed, ${fail + 1} failed`); process.exit(1); });
