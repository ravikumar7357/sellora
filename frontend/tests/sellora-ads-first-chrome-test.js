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

  for (const [W, HH, dev] of [[1440, 900, 'computer'], [390, 844, 'phone']]) {
    console.log(`== the first screen on a ${dev} (${W} px) ==`);
    await size(W, HH, dev === 'phone');
    await ev(`localStorage.removeItem('sellora.folds')`);
    await H.send('Page.navigate', { url: 'about:blank' });
    for (const [tab, title, first, moved] of PAGES) {
      await open(tab, 9000);
      await until(`!!(${seen(first)})`, 12000, title + "'s answer");
      await sleep(500);
      const at = await ev(seen(first)), wide = await ev(`document.documentElement.scrollWidth`);
      ok(`${title}: its answer is on the first screen (${at[0]} of ${HH} px)`, at[0] < HH - 60, at);
      ok(`${title}: the page is as wide as the window`, wide <= W + 1, wide);
      const pane = `pane${{ ngram: 'Ngram', plc: 'Plc', daypart: 'Daypart', invguard: 'Invguard', deals: 'Deals', yoy: 'Yoy', ppch: 'Ppch' }[tab]}`;
      const folds = await ev(`[...document.querySelectorAll('#${pane} details.af-fold')].map(d => [d.dataset.fold, d.open, (d.querySelector(':scope > summary > b') || {}).textContent, d.getBoundingClientRect().top > 0])`);
      ok(`${title}: its detail is in closed folds, each with a name (${folds.map(f => f[2]).join(' · ') || 'none'})`, folds.every(f => !f[1] && f[2]) && Object.keys(moved).every(k => folds.some(f => f[0] === k)), folds);
      if (dev === 'computer') for (const [k, sel] of Object.entries(moved)) {
        const shut = await ev(`!!(${seen(sel.split(', ').map(s => `#${pane} [data-fold="${k}"] ${s}`).join(', '))})`);
        await ev(`document.querySelector('#${pane} [data-fold="${k}"] > summary').click()`);
        await sleep(350);
        const open1 = await ev(`!!(${seen(sel.split(', ').map(s => `#${pane} [data-fold="${k}"] ${s}`).join(', '))})`);
        ok(`…"${folds.find(f => f[0] === k)[2]}" holds what it held before, one click away`, !shut && open1, [sel, shut, open1, await ev(`(e => e ? [e.open, e.innerHTML.slice(0, 500)] : 'gone')(document.querySelector('#${pane} [data-fold="${k}"]'))`)]);
        await ev(`document.querySelector('#${pane} [data-fold="${k}"] > summary').click()`);
        await sleep(150);
      }
    }
  }

  console.log('== the answers are the figures ==');
  await size(1440, 900, false);
  await open('plc', 6000);
  const plc = () => ev(`(() => { const n = k => { const b = document.querySelector('#plxActBar [data-a="' + k + '"]'); return b ? [Number(b.querySelector('span').textContent.replace(/,/g, '')), b.getAttribute('aria-pressed')] : null; }; return { change: n('change'), lower: n('lower'), raise: n('raise'), wait: n('wait'), all: n('') }; })()`);
  const P = await plc();
  ok('Placement opens on "Needs a change"; Lower and Raise add up to it, and with Wait to All', P.change[1] === 'true' && P.lower[0] + P.raise[0] === P.change[0] && P.change[0] + P.wait[0] === P.all[0] && P.all[0] > 0, P);
  await click('#plxActBar [data-a=""]');
  await sleep(400);
  ok('…"All" is every placement, as the page opened before', (await plc()).all[1] === 'true');
  await open('daypart', 6000);
  const dp = await ev(`(() => { const b = [...document.querySelectorAll('.dp-hbs .sta-big b')].map(x => x.textContent), h = [...document.querySelectorAll('.dp-hr > i')].map(i => i.getBoundingClientRect().height), w = [...document.querySelectorAll('.dp-hr > i')].map(i => i.getBoundingClientRect().width); return { b, best: h.indexOf(Math.max(...h)), slow: h.indexOf(Math.min(...h)), n: h.length, w: [Math.min(...w), Math.max(...w)] }; })()`);
  ok('Dayparting: "8 to 9 PM" is the highest of 24 bars, "3 to 4 AM" the lowest, all bars one width', dp.b.join() === '8 to 9 PM,3 to 4 AM' && dp.best === 20 && dp.slow === 3 && dp.n === 24 && dp.w[1] - dp.w[0] < 1.5, dp);
  await open('yoy', 9000);
  await until(`/ahead of last year/.test((document.getElementById('yoyAns') || {}).textContent || '')`, 12000, 'the answer');
  const y = [await txt('#yoyAns'), await txt('#yoyVsLy'), await txt('#yoyToday')];
  ok('Live vs Last Year: "Today: N% ahead of last year" is the card\'s own percent', new RegExp(`^Today: ${y[1].replace(/\D/g, '')}% ahead of last year`).test(y[0]), y);
  await ev(`document.querySelector('#yoyPeriod [data-p="month"]').click()`);
  await until(`/\\$[\\d.,]+/.test((document.querySelector('#yoyPAmz .val') || {}).textContent || '')`, 10000, 'the month');
  const m = await ev(`(() => { const e = document.querySelector('#yoyPAmz .val .pk-short') || document.querySelector('#yoyPAmz .val'); return [e.textContent, e.title, document.getElementById('yoyAns').textContent]; })()`);
  // (on the first days of a month its sales are under $100,000: written out, as they are short already)
  const long = /^\$[\d.]+[Mk]$/.test(m[0]) && /^\$[\d,]{7,}$/.test(m[1]), early = Number(TODAY.slice(8)) <= 3 && /^\$[\d,]{1,6}(\.\d\d)?$/.test(m[0]);
  ok('…a month: the long figure is short ("$1.19M"), the exact one in its tip, and the line speaks of the month', (long || early) && /to date: \d+% ahead|to date: level/.test(m[2]), m);
  await ev(`document.querySelector('#yoyPeriod [data-p="day"]').click()`);
  await open('invguard', 9000);
  const ig = () => ev(`(() => ({ on: [...document.querySelectorAll('#igMain .ig-tabs [data-igbox]')].filter(b => b.getAttribute('aria-pressed') === 'true').map(b => b.dataset.igbox), cards: [...new Set([...document.querySelectorAll('#igMain [data-igcard]')].map(c => c.dataset.igcard))] }))()`);
  const i0 = await ig();
  ok('Inventory Guard: one tab pressed, and only its list on the page', i0.on.length === 1 && i0.cards.join() === i0.on.join(), i0);
  await ev(`document.querySelector('[data-fold="ig-more"] > summary').click()`);
  await click('[data-igevery]');
  await sleep(300);
  ok('…"Every list" brings back all seven', (await ig()).cards.length === 7, await ig());

  console.log('== a fold stays as it was left ==');
  await open('ppch', 6000);
  await ev(`document.querySelector('[data-fold="ppch-counts"] > summary').click()`);
  await sleep(200);
  await open('plc', 6000); await open('ppch', 6000);
  ok('opened, then another page and back: still open', await ev(`document.querySelector('[data-fold="ppch-counts"]').open`));
  await H.send('Page.reload', {});
  await H.signedIn();
  await open('ppch', 8000);
  ok('…and after the page is loaded again', await ev(`document.querySelector('[data-fold="ppch-counts"]').open`) && await ev(`JSON.parse(localStorage.getItem('sellora.folds')).includes('ppch-counts')`));

  console.log('== Deal Calendar ==');
  await open('deals', 8000);
  // two parents more than the plan needs, the one with a deal the last by rank: it still comes first
  const wk = add(TODAY, 7 - new Date(TODAY + 'T00:00:00Z').getUTCDay());
  await H.Hm(`(HEALTH.SP = { rows: ['B0PARENT01', 'B0PARENT02', 'B0PARENT03'].map(p => ({ asin: p, parent: p })) }, BSR.SP = { '${add(TODAY, -7)}': { B0PARENT01: { rank: 10 }, B0PARENT02: { rank: 20 }, B0PARENT03: { rank: 30 } } }, D_PLAN = { 'B0PARENT03|${wk}': { t: 'PED', v: 20, by: 'Priya' } }, renderPlanner(), 1)`);
  await sleep(300);
  const d = await ev(`[...document.querySelectorAll('#dPlanTable tbody tr')].map(r => r.textContent.match(/B0PARENT0\\d/)[0])`);
  ok('products with a deal first, then by rank', d.join() === 'B0PARENT03,B0PARENT01,B0PARENT02', d);
  ok('…and the line over them says how many', /^1 of 3 products has a deal in the next 6 weeks/.test(await txt('#dMsg')), await txt('#dMsg'));
  await ev(`document.querySelector('#dWeeks').value`).then(v => ok('it opens on the next 6 weeks', v === '6', v));
  ok('…its longer views are still there', await ev(`[...document.querySelectorAll('#dWeeks option')].map(o => o.value).join()`).then(v => ['4', '6', '8', '13', '17', '26', '39', '52'].every(x => v.split(',').includes(x))));
  for (const [w, dev] of [[1280, 'a small laptop'], [390, 'a phone']]) {
    await size(w, 844, w < 500);
    await sleep(500);
    const r = await ev(`(() => { const c = [...document.querySelectorAll('#dPlanTable tbody tr:first-child td.dplan')].map(x => x.getBoundingClientRect()), p = document.getElementById('dPlanCard').getBoundingClientRect(); return { n: c.length, right: Math.round(Math.max(...c.map(b => b.right))), edge: Math.round(p.right), low: Math.round(Math.min(...c.map(b => b.height))) }; })()`);
    ok(`all six weeks are in the window on ${dev}`, r.n === 6 && r.right <= r.edge + 1 && (w > 500 || r.low >= 40), r);
  }
  await open('yoy', 9000);
  await ev(`document.querySelector('[data-fold="yoy-against"]').open = true`);
  await sleep(400);
  const t = await ev(`(() => { const e = document.querySelector('#yoyAmzTbl table'), f = document.querySelector('#yoyHours svg text'); return { w: Math.round(e.getBoundingClientRect().right), page: document.documentElement.scrollWidth, px: f.getBoundingClientRect().height }; })()`);
  ok('Live vs Last Year on a phone: its table inside the window, the chart\'s words readable (10 px or more)', t.w <= 390 && t.page <= 391 && t.px >= 10, t);

  console.log('== with the layout off ==');
  await size(1440, 900, false);
  await ev(`localStorage.setItem('sellora.layout', 'classic'), localStorage.removeItem('sellora.folds')`);
  await H.send('Page.reload', {});
  await H.signedIn();
  await open('plc', 8000);
  await click('[data-fold="plc-boxes"] > summary');
  await sleep(300);
  ok('the folds still open', !!(await ev(seen('#plxKpis .plx-kpi'))));

  // This browser's store of kept copies gives no answer and no error (seen now and then after a page is closed while it is being made):
  // the page reads the backend, and never stands on its loading screen for good (sales/brand-analytics.js baIdbDo; kept-copy-test.js)
  console.log('== the browser\'s own store does not answer ==');
  await ev(`localStorage.removeItem('sellora.layout')`);
  await H.send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => { const open = IDBFactory.prototype.open; IDBFactory.prototype.open = function (n, v) { return n === 'sellora-cache' ? {} : open.call(this, n, v); }; })();` });
  await H.send('Page.navigate', { url: 'about:blank' });
  await open('ngram', 9000);
  await until(`!!(${seen('#ngBoxes [aria-pressed="true"]')})`, 12000, 'N-Gram Analysis without the kept copies');
  ok('N-Gram Analysis opens all the same', true);

  ok('no page error on the way', !errs.length, errs.slice(0, 3));

  console.log(`\n${pass} passed, ${fail} failed`);
  H.stop();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('  FAIL the test stopped: ' + (e.stack || e)); console.log(`\n${pass} passed, ${fail + 1} failed`); if (H) H.stop(); process.exit(1); });
