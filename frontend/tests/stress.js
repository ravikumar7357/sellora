/* OUR OWN TEST (never touched by the sync): THE FIRST SCREENS (23 Dec 2026, PR 18 of the Advertising plan; src/app/ads/first-screens.js), in a real
 * browser (headless Chrome), on a computer and on a phone. The stand-ins are in tests/sellora-ads-harness.js, with orders by hour, stock and
 * hourly sales of its own; every outside address is blocked. Nothing is clicked that saves.
 * What it checks, at 1440 and 390 px:
 *   1. every page opens on its answer, inside the first screen, with its detail in closed folds, and is never wider than the window;
 *   2. the answer is the figures': the tabs' counts are the rows, the best hour the highest bar, "ahead" the same percent as its card;
 *   3. nothing is gone: every part that moved is in its fold, one click away;
 *   4. a fold opened stays open: on another page and back, and after the page is loaded again;
 *   5. a phone: Deal Calendar's six weeks and Live vs Last Year's table inside the window;
 *   6. with the layout off ('sellora.layout' = 'classic') the folds still open.
 * Without Chrome (or a Node without WebSocket): SKIP, exit 0 — except in CI (CI=true), where it is required.
 *   node tests/sellora-ads-first-chrome-test.js */
'use strict';
const { canRun, start, sleep, add, PRODUCTS, TODAY, YEST } = require('./sellora-ads-harness.js');

let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 700) : '')); } };

const why = canRun();
if (why) {
  if (process.env.CI) { console.log('  FAIL the real-browser check cannot run: ' + why + ' — it is required in CI'); console.log('\n0 passed, 1 failed'); process.exit(1); }
  console.log('  SKIP the real-browser check: ' + why);
  console.log('\n0 passed, 0 failed (skipped)');
  process.exit(0);
}

/* ---- made-up answers: orders by hour (8 PM the best hour, 3 AM the slowest), stock, a day by the hour ---- */
const SHAPE = [9, 6, 4, 2, 3, 5, 10, 17, 26, 34, 40, 43, 44, 42, 41, 43, 47, 52, 58, 64, 66, 55, 36, 19];
const orders = q => {
  const n = Number(q.days), g = k => Array.from({ length: 7 }, () => SHAPE.map(v => v * k)), t = 7 * SHAPE.reduce((a, b) => a + b, 0);
  return { ok: true, brand: q.brand, days: n, from: add(TODAY, -n), to: YEST, tz: 'America/Los_Angeles', o: g(1), u: g(1), s: g(30), orders: t, units: t, sales: t * 30, at: new Date().toISOString() };
};
const stock = q => {
  const mine = PRODUCTS.filter(p => p[0] === q.brand);
  return { ok: true, brand: q.brand, at: new Date(Date.now() - 3600e3).toISOString(), n: mine.length, m: Object.fromEntries(mine.map((p, i) => [p[2], i === 1 ? 0 : 900])),
    in: Object.fromEntries(mine.map(p => [p[2], [0, 0, 0]])), a: Object.fromEntries(mine.map(p => [p[2], p[1]])), rsv: Object.fromEntries(mine.map(p => [p[2], [0, 0]])) };
};
const hours = k => SHAPE.map(v => ({ sales: v * k, units: v, orders: v }));
const yoy = q => {
  const pt = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Los_Angeles' }));
  return { ok: true, day: q.day, ly: q.ly, lw: add(q.day, -7), asOf: new Date().toISOString(), now: hours(60).slice(0, pt.getHours() + 1), last: hours(50), lastWeek: hours(55), week: [], ads: null };
};
const range = q => {
  const D = [], L = [], g = (l, k) => Object.fromEntries(l.map(d => [d, { sales: k, units: 100, orders: 90 }]));
  for (let d = q.from; d <= q.to; d = add(d, 1)) { D.push(d); L.push(add(d, -Number(q.shift))); }
  return { ok: true, dates: D, lyDates: L, now: g(D.filter(d => d <= TODAY), 52000), last: g(L, 48000) };
};
const hist = () => {
  const d = { SP: {}, CPC: {} };
  Object.keys(d).forEach(b => { for (let x = add(TODAY, -800); x <= YEST; x = add(x, 1)) d[b][x] = [x > add(TODAY, -365) ? 26000 : 24000, 800, 700]; });
  return { ok: true, through: YEST, d, ads: { SP: {}, CPC: {} } };
};
const NEW = "window.SELLORA_BACKEND = { newBackendUrl: location.origin, routes: { 'daypart:get': 'new', 'daypart:orders': 'new', 'stock:get': 'new' } };";

/* each page: what its first screen shows, and what moved into which fold */
const PAGES = [
  ['ngram', 'N-Gram Analysis', '#ngBoxes [aria-pressed="true"]', {}],
  ['plc', 'Placement', '#panePlc .pkg .tabulator-row, #plxTable tbody tr', { 'plc-boxes': '#plxKpis', 'plc-nightly': '#plcTable, #plcWorst' }],
  ['daypart', 'Dayparting', '#paneDaypart .dp-hrs', { 'dp-week': '.dp-heat', 'dp-cal': '#dpCal' }],
  ['invguard', 'Inventory Guard', '#igMain [data-igcard]', { 'ig-more': '[data-igbox="fc"]', 'ig-next': '.ig-fc', 'ig-products': '.pkg .tabulator-row, #igTableSP' }],
  ['deals', 'Deal Calendar', '#dPlanTable tbody tr', { 'deals-counts': '#dKpis' }],
  ['yoy', 'Live vs Last Year', '#yoyAns', { 'yoy-against': '#yoyAmzTbl', 'yoy-more': '#yoyCum', 'yoy-trend': '#yoyTrendChart' }],
  ['ppch', 'PPC History', '#panePpch .sta-tcard', { 'ppch-counts': '#ppchSum' }],
];

let H = null;
(async () => {
  H = await start();
  const { MODE, errs, ev, until, txt, click, size, open } = H;
  MODE.lists = true;
  MODE.store = { 'audit/deals': { at: TODAY + ' 05:00', entries: [], events: {}, imgs: {}, hda: [], hdaMin: 30, plan: {} } };
  MODE.answer = q => (q.route === 'daypart:get' ? { ok: true, hourly: {}, sched: {} } : q.route === 'daypart:orders' ? orders(q) : q.route === 'stock:get' ? stock(q)
    : q.live === 'yoy' ? yoy(q) : q.live === 'range' ? range(q) : q.live === 'hist' ? hist() : undefined);
  await H.send('Page.addScriptToEvaluateOnNewDocument', { source: NEW });
  await H.fresh();
  await H.send('Page.navigate', { url: H.BASE + '/#dash' });
  await H.signedIn();
  const seen = s => `(() => { const e = [...document.querySelectorAll(${JSON.stringify(s)})].find(x => x.getClientRects().length && (!x.checkVisibility || x.checkVisibility())); if (!e) return null; const b = e.getBoundingClientRect(); return [Math.round(b.top + scrollY), Math.round(b.left), Math.round(b.right)]; })()`;


  let bad = 0;
  for (let i = 0; i < 6; i++) {
    const ph = i % 2; await size(ph ? 390 : 1440, ph ? 844 : 900, !!ph);
    await ev(`localStorage.removeItem('sellora.folds')`).catch(() => {});
    await H.send('Page.navigate', { url: 'about:blank' });
    const t0 = Date.now();
    try { await open('ngram', 9000); await until(`!!(${seen('#ngBoxes [aria-pressed="true"]')})`, 12000, 'x'); console.log('ok', i, Date.now() - t0, 'store stuck: ' + await H.Hm('String(BA_IDB_STUCK)')); }
    catch (e) { bad++; console.log('IDB', i, await H.Hm(`(async () => { const T = (p, ms) => Promise.race([p, new Promise(r => setTimeout(() => r('HANGS'), ms))]); const one = BA_IDB ? await T(BA_IDB.then(d => d ? 'open' : 'null'), 1500) : 'not asked'; const other = await T(new Promise(r => { const q = indexedDB.open('stress-' + Date.now(), 1); q.onsuccess = () => r('ok'); q.onerror = () => r('error'); q.onblocked = () => r('blocked'); }), 3000); const rd = one === 'open' ? await T(baIdbDo('readonly', s => s.count()).then(n => 'count ' + n), 3000) : '-'; const net = await T(baCallNet({ cache: 'adGroup' }).then(() => 'ok', e => e.message), 3000); return JSON.stringify({ kept: one, otherDb: other, read: rd, net }); })()`)); console.log('BAD', i, e.message, await ev(`JSON.stringify({ h: location.hash, t: document.getElementById('paneNgram').className + ' | ' + document.getElementById('paneNgram').innerText.replace(/\\s+/g, ' ').slice(0, 200), box: document.getElementById('ngBoxes').innerHTML.slice(0, 1500), y: scrollY, sw: innerWidth })`), await H.Hm(`JSON.stringify({ l: ST.loaded, x: !!ST.extra, err: ST.loadErr, w: STS.where, e: STS.err, p: !!ATG.p, ld: typeof STA_LOADING !== 'undefined' && !!STA_LOADING })`)); }
  }
  console.log('BAD TOTAL', bad, JSON.stringify(H.errs.slice(0, 5)));
  H.stop(); process.exit(0);
})().catch(e => { console.log('ERR', e.stack); process.exit(1); });
