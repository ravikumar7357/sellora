/* OUR OWN TEST (never touched by the sync): the figures the Advertising pages show are the ones their own controls say (22 Dec
 * 2026, from a look at the test site), in a real browser (headless Chrome). The stand-ins are in tests/sellora-ads-harness.js: the
 * page as the Sellora build makes it WITHOUT the backend switch, on 127.0.0.1, with a stand-in backend and an in-memory Firebase.
 * Every outside address is blocked. Nothing is clicked that saves.
 * What it checks:
 *   1. Dayparting with no hourly upload: "When customers buy" holds the days the date button says (it always held 30), each
 *      period read once, both brands added up;
 *   2. Product Performance, its stored weeks in but last night's day-by-day figures still coming: the loading screen, never
 *      "$0", "—" boxes or "no data" on screen; then the figures;
 *   3. Search Term Analysis: the cards are the rows the search (or minimum spend) leaves, and the account's again without it;
 *   4. Inventory Guard: it does not say FC transfer is still coming; the box counts it.
 * Without Chrome (or a Node without WebSocket): SKIP, exit 0 — except in CI (CI=true), where it is required.
 * Screenshots: ADS_SHOTS=<dir>, else <OS temp>/sellora-ads-chrome.   CHROME=<path> for another browser.
 *   node tests/sellora-ads-figures-chrome-test.js */
'use strict';
const { canRun, start, sleep, add, PRODUCTS, TODAY, YEST, WEEKS } = require('./sellora-ads-harness.js');

let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + String(extra).slice(0, 600) : '')); } };

const why = canRun();
if (why) {
  if (process.env.CI) { console.log('  FAIL the real-browser check cannot run: ' + why + ' — it is required in CI'); console.log('\n0 passed, 1 failed'); process.exit(1); }
  console.log('  SKIP the real-browser check: ' + why);
  console.log('\n0 passed, 0 failed (skipped)');
  process.exit(0);
}

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dm = d => `${Number(d.slice(8, 10))} ${MON[Number(d.slice(5, 7)) - 1]}`;
const num = s => Number(String(s || '').replace(/[^\d.-]/g, ''));
// Orders by hour as the backend answers them (daypart-orders.ts): whole days before today, 24 orders a day (one an hour).
const orders = q => {
  const n = Number(q.days), g = v => Array.from({ length: 7 }, () => new Array(24).fill(v));
  return { ok: true, brand: q.brand, days: n, from: add(TODAY, -n), to: YEST, tz: 'America/Los_Angeles', o: g(n / 7), u: g(n / 7), s: g(n), orders: n * 24, units: n * 24, sales: n * 168, at: new Date().toISOString() };
};
// One brand's stock as new Sellora's backend answers it, FC transfer with it: the first product has none left but 500 in transfer.
const stock = q => {
  const mine = PRODUCTS.filter(p => p[0] === q.brand);
  return { ok: true, brand: q.brand, at: new Date(Date.now() - 3600e3).toISOString(), n: mine.length, m: Object.fromEntries(mine.map((p, i) => [p[2], i ? 900 : 0])),
    in: Object.fromEntries(mine.map(p => [p[2], [0, 0, 0]])), a: Object.fromEntries(mine.map(p => [p[2], p[1]])), rsv: Object.fromEntries(mine.map((p, i) => [p[2], [i ? 0 : 5000, 0]])) };
};

let H = null;
(async () => {
  H = await start();
  const { MODE, LOG, errs, ev, Hm, until, txt, click, shot } = H;
  MODE.answer = q => (q.route === 'daypart:get' ? { ok: true, hourly: {}, sched: {} } : q.route === 'daypart:orders' ? orders(q) : q.route === 'stock:get' ? stock(q) : undefined);
  // The routes only new Sellora has, on "new" (the page's own config is taken out with the switch); the answers are ours. Set
  // BEFORE the page's own code runs: the Dashboard it opens on reads the stock once per visit, so a switch set after sign-in
  // came too late on a machine where that read was already done (GitHub's runner, 22 Dec 2026), and Inventory Guard had none.
  const NEW = "window.SELLORA_BACKEND = { newBackendUrl: location.origin, routes: { 'daypart:get': 'new', 'daypart:orders': 'new', 'stock:get': 'new' } };";
  const boot = async onNew => {
    await H.fresh();
    const s = onNew ? (await H.send('Page.addScriptToEvaluateOnNewDocument', { source: NEW })).result : null;
    await H.send('Page.navigate', { url: H.BASE + '/#dash' });
    await H.signedIn();
    if (s) await H.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: s.identifier });
  };

  console.log('== 1. Dayparting: the heatmap holds the days the date button says ==');
  await boot(true);
  await ev(`sessionStorage.setItem('sellora.adsRange', '7')`);   // 7 days picked on another Advertising page
  await H.open('daypart');
  await until(`!!document.querySelector('#paneDaypart [data-dpord]')`, 10000, 'the orders by hour');
  const heat = () => ev(`(() => { const t = e => (e ? e.textContent.replace(/\\s+/g, ' ').trim() : ''), c = document.querySelector('#paneDaypart [data-dpord]');
    return { button: t(document.querySelector('#paneDaypart .sx-dates .segbtn.on')), on: t(document.querySelector('#dpPeriod .segbtn.on')), head: t(c && c.querySelector('small')), foot: t(document.querySelector('#paneDaypart [data-fold="dp-week"] .dp-legend')) }; })()`);
  const asks = () => LOG.filter(x => x.q.route === 'daypart:orders').map(x => x.q.brand + x.q.days);
  await sleep(400);
  const d7 = await heat();
  ok('7 days on the button: the heatmap says the same 7 days', /^7 days/.test(d7.button) && d7.head.startsWith(`${dm(add(TODAY, -7))} – ${dm(YEST)} ·`) && / in 7 days,/.test(d7.foot), JSON.stringify(d7));
  ok('…the button shows those days', d7.on.includes(String(Number(YEST.slice(8, 10)))) && d7.button.includes(dm(YEST)), JSON.stringify(d7));
  ok('…both brands added up: 24 orders a day each', d7.foot.includes((7 * 24 * 2).toLocaleString('en-US') + ' orders'), d7.foot);
  ok('…asked for 7 days, once a brand', asks().sort().join() === 'CPC7,SP7', asks().join());
  await shot('figures-daypart-7');
  await click('#dpPeriod [data-dpp="30"]');
  await until(`/ in 30 days,/.test((document.querySelector('#paneDaypart [data-fold="dp-week"] .dp-legend') || {}).textContent || '')`, 10000, '30 days');
  await sleep(300);
  const d30 = await heat();
  ok('30 days picked: the button and the heatmap say 30', /^30 days/.test(d30.button) && d30.head.startsWith(`${dm(add(TODAY, -30))} – ${dm(YEST)} ·`) && d30.foot.includes((30 * 24 * 2).toLocaleString('en-US') + ' orders'), JSON.stringify(d30));
  await ev(`document.querySelector('#dpPeriod [data-dpp="7"]').click()`);
  await sleep(300);
  ok('back to 7: the same figures, not asked again', (await heat()).foot === d7.foot && asks().length === 4, asks().join());

  console.log('== 2. Product Performance: loading until the day-by-day figures are in ==');
  const rows = Object.fromEntries(PRODUCTS.map(p => [p[1], { brand: p[0], weeks: Object.fromEntries(WEEKS.slice(0, 25).map(w => [w, { u: p[5] * 7, rev: p[4] * 7, spend: p[4], adSales: p[4] * 3, clicks: 100, adOrders: 9 }])) }]));
  MODE.store = { 'audit/weekly': { weeks: WEEKS, at: 'yesterday', chunks: 1 }, 'weeklyrows/0': { r: rows } };
  MODE.wait = q => (q.cache === 'dailyAsin' ? 2500 : 0);
  await boot();
  // every change of the page until last night's run is in
  await ev(`(() => { const p = document.getElementById('panePpcn'); window.__seen = { bad: [], load: 0 };
    const seen = e => e.getClientRects().length > 0;
    new MutationObserver(() => { if (p.classList.contains('hide') || window.__H('W_NIGHT_RUN')) return; const a = p.querySelector('.adl'); if (a && seen(a)) window.__seen.load++;
      p.querySelectorAll('.px-strip6 b, .px-tcard').forEach(e => { if (seen(e) && (e.matches('.px-tcard') ? /no data/.test(e.textContent) : /^(—|\\$0)$/.test(e.textContent.trim()))) window.__seen.bad.push(e.className + ' ' + e.textContent.trim().slice(0, 80)); }); })
      .observe(p, { subtree: true, childList: true, attributes: true }); })()`);
  await ev(`location.hash = '#ppcn'`);
  await until(`(() => { const a = document.querySelector('#panePpcn .adl'); return !!a && a.querySelectorAll('.adl-steps .is-done').length === 4; })()`, 10000, 'the last step');
  const step = await ev(`document.querySelector('#panePpcn .adl-steps .is-now').textContent`);
  ok('the stored weeks are in, the days are not: still the loading screen, on "Figures day by day"', step === 'Figures day by day' && await Hm('Object.keys(WEEKLY.rows).length > 0 && !Object.keys(WDAY.rows).length'), step);
  await shot('figures-ppcn-loading');
  await until(`!document.querySelector('#panePpcn .adl')`, 15000, 'the figures');
  await sleep(500);
  const boxes = () => ev(`[...document.querySelectorAll('#panePpcn .px-box .px-st-big > b')].map(e => e.textContent.trim())`), first = await boxes();
  // (the stand-in backend's day-by-day store holds sales and units; with no ad figures in it the four ad boxes rightly show a dash)
  ok('…then the six boxes, with the sales and the units of the 7 days', first.length === 6 && first.slice(0, 2).every(t => num(t) > 0), first.join(' | '));
  const bad = await ev('window.__seen');
  ok('…and no "$0", "—" or "no data" was on screen meanwhile', bad.load > 0 && !bad.bad.length, JSON.stringify([bad.load, bad.bad.slice(0, 4)]));
  const at = await ev(`['.px-toolbar', '.px-boxes', '.px-tcard'].map(s => Math.round(document.querySelector('#panePpcn ' + s).getBoundingClientRect().top))`);
  ok('the six boxes at the top; the table under them', at.every((y, i) => !i || y > at[i - 1]), at.join(' < '));
  await shot('figures-ppcn-top');
  // each finished period, by its date button (they were side by side on the Periods cards until 23 Dec 2026)
  const sales = [];
  for (const k of ['yest', 'd7', 'd14', 'd30']) { await ev(`document.querySelector('#panePpcn [data-pxdk="${k}"]').click()`); await sleep(400); sales.push((await boxes())[0]); }
  ok('…every finished period has its sales, the longer the more', sales.every((t, i) => num(t) > (i ? num(sales[i - 1]) : 0)), sales.join(' | '));
  MODE.wait = null;
  MODE.store = null;

  console.log('== 3. Search Term Analysis: the cards follow the search ==');
  await boot();
  await H.open('st');
  // the two cards (23 Dec 2026): { term, tgt }, each { 'Ad spend': '$1,234', … }
  const cards2 = () => ev(`(() => { const o = {}; document.querySelectorAll('#stParts [data-part]').forEach(c => { const f = o[c.dataset.part] = {}; c.querySelectorAll('.sta-part-f > div').forEach(d => { const b = d.querySelector('b'), sh = b.querySelector('.pk-short'); f[d.querySelector('small').textContent.trim()] = sh && sh.title ? sh.title : b.textContent.trim(); }); }); return o; })()`);
  const model = () => Hm(`(() => { const L = staLists(), M = staModel(), t = rows => rows.reduce((x, r) => { x.n++; x.sp += r.sp; x.s += r.s; x.o += r.o; x.c += r.c; return x; }, { n: 0, sp: 0, s: 0, o: 0, c: 0 }); return { term: t(L.all), tgt: t(L.tgts), allTerm: M.rows.length, allTgt: M.tgAll.length }; })()`);
  const same = (c, m) => ['term', 'tgt'].every(p => num(c[p]['Ad spend']) === Math.round(m[p].sp) && num(c[p]['Ad sales']) === Math.round(m[p].s) && num(c[p].Orders) === m[p].o) && num(c.tgt.Clicks) === m.tgt.c;
  const type = async (id, v) => { await ev(`(() => { const e = document.getElementById('${id}'); e.value = ${JSON.stringify(v)}; e.dispatchEvent(new Event('input', { bubbles: true })); })()`); await sleep(700); };
  const c0 = await cards2();
  await type('stFilter', 'napkin');
  const c1 = await cards2(), m1 = await model();
  ok('"napkin": each card has the spend, sales, orders and clicks of its own rows that match', m1.term.n > 0 && m1.term.n < m1.allTerm && m1.tgt.n > 0 && m1.tgt.n < m1.allTgt && same(c1, m1)
    && num(c1.term['Ad spend']) < num(c0.term['Ad spend']) && num(c1.tgt['Ad spend']) < num(c0.tgt['Ad spend']), JSON.stringify([c1, m1]));
  ok('…the small terms, which cannot be searched, are left out and say so', !/Small terms/.test(await txt('#stSum')) && /cannot be searched/.test(await txt('#stSum')) && /under a search or filter/.test(await txt('#stBoxes')), await txt('#stSum'));
  ok('…and both cards say "filtered"', await ev(`[...document.querySelectorAll('#stParts [data-part]')].every(c => /filtered/.test(c.textContent))`), await txt('#stParts'));
  await shot('figures-st-search');
  await type('stFilter', '');
  await type('stMinSpend', '100');
  const c2 = await cards2(), m2 = await model();
  ok('a minimum spend does the same', m2.term.n > 0 && m2.term.n < m2.allTerm && m2.tgt.n > 0 && m2.tgt.n < m2.allTgt && same(c2, m2), JSON.stringify([c2, m2]));
  await type('stMinSpend', '');
  ok('nothing picked: the whole account again', JSON.stringify(await cards2()) === JSON.stringify(c0), JSON.stringify(await cards2()));

  console.log('== 4. Inventory Guard: FC transfer is there, so it is not "coming" ==');
  await boot(true);
  await H.open('invguard', 12000);
  await until(`!!document.querySelector('#igMain [data-igbox="fc"], #igMain .sta-box')`, 12000, 'the boxes');
  const ig = await ev(`(() => { const p = document.getElementById('paneInvguard'), b = [...p.querySelectorAll('.sta-box')].find(e => /In FC transfer/.test(e.textContent)); return { box: b ? b.textContent.replace(/\\s+/g, ' ').trim() : '', foot: p.querySelector('.pk-foot').textContent.replace(/\\s+/g, ' ') }; })()`);
  ok('the box counts products in FC transfer', /In FC transfer ?[1-9]/.test(ig.box), JSON.stringify(ig));
  ok('…and the foot of the page does not say it is still coming', !/FC transfer/.test(ig.foot), ig.foot);

  ok('no error in the page', !errs.length, errs.slice(0, 3).join(' | '));
  console.log('  (screenshots: ' + H.OUT + ')');
  H.stop();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.log('  FAIL the test itself threw: ' + (e && e.stack || e)); if (H) H.stop(); console.log(`\n${pass} passed, ${fail + 1} failed`); process.exit(1); });
