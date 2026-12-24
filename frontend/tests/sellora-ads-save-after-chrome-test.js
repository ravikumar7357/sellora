/* OUR OWN TEST (never touched by the sync): the first opening of the day on Product Performance (24 Dec 2026), in a real browser (headless
 * Chrome), on the shared stand-ins (tests/sellora-ads-harness.js): made-up products, a weekly store as the night before left it, last
 * night's caches, and a database that takes its time over every save. Every outside address is blocked; the saves go to the page's own memory.
 * What it checks:
 *   - the page is on view, whole, while the save of last night's figures (one document per 60 products) is still going on behind it; its
 *     figures are the same once the save is over;
 *   - another Advertising page can be opened meanwhile: the save goes on; every product is in the store at the end, audit/weekly last;
 *   - reloading the tab before it is over: the browser asks; "stay": the page and the save go on; once it is over it does not ask any more;
 *   - the second opening: the same figures, nothing saved again.
 * MEASURED lines say how long both openings took (scripts/run-tests.js puts them on the CI run). For a bigger measurement:
 *   SAVE_PRODUCTS (1200), SAVE_MS (200: one save), CACHE_MS (250: one nightly report), READ_MS (80: one saved document).
 * Without Chrome (or a Node without WebSocket): SKIP, exit 0 — except in CI (CI=true), where it is required.
 *   node tests/sellora-ads-save-after-chrome-test.js */
'use strict';
const { canRun, start, sleep, add, CACHE, TODAY, WEEKS } = require('./sellora-ads-harness.js');

let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + (typeof extra === 'string' ? extra : JSON.stringify(extra) || '').slice(0, 900) : '')); } };

const why = canRun();
if (why) {
  if (process.env.CI) { console.log('  FAIL the real-browser check cannot run: ' + why + ' — it is required in CI'); console.log('\n0 passed, 1 failed'); process.exit(1); }
  console.log('  SKIP the real-browser check: ' + why);
  console.log('\n0 passed, 0 failed (skipped)');
  process.exit(0);
}

/* ---------------- the made-up account: families of ten sizes ---------------- */
const num = (k, d) => Number(process.env[k]) || d;
const N = num('SAVE_PRODUCTS', 1200), SAVE_MS = num('SAVE_MS', 200), CACHE_MS = num('CACHE_MS', 250), READ_MS = num('READ_MS', 80), DOCS = Math.ceil(N / 60);
const r2 = v => Math.round(v * 100) / 100, pad = (n, w) => String(n).padStart(w, '0');
const P = Array.from({ length: N }, (_, i) => { const f = Math.floor(i / 10), b = f % 3 === 2 ? 'CPC' : 'SP'; return { i, b, a: 'B0S' + pad(i, 7), par: 'B0PAR' + pad(f, 5), sku: `${b}-S-${pad(i, 5)}`, t: `Made-up table runner ${f + 1}, size ${i % 10 + 1}`, day: r2(900 / (1 + f * 0.4) / (1 + i % 10)) }; });
const by = fn => { const o = { SP: {}, CPC: {} }; P.forEach(p => { o[p.b][p.a] = fn(p); }); return o; };
const wave = (k, i) => 0.9 + ((Number(k.replace(/-/g, '')) * 7 + i * 13) % 21) / 100;
const DAYS = Array.from({ length: 45 }, (_, i) => add(TODAY, i - 45)), OVER = WEEKS.filter(w => w < TODAY);
const ad = (s, x) => [Math.round(s * x * 5), Math.round(s * x / 8), r2(s * 0.12 * x), Math.round(s * x / 60), r2(s * 0.4 * x)];
const IST = ms => new Date(ms + 5.5 * 3600e3).toISOString().slice(0, 16).replace('T', ' '), LAST = IST(Date.now() - 5 * 3600e3), BEFORE = IST(Date.now() - 29 * 3600e3);
Object.assign(CACHE, {
  weekly: { at: LAST, check: { bad: [] }, rows: by(p => Object.fromEntries(OVER.map(w => { const s = 7 * p.day * wave(w, p.i); return [w, [Math.round(s / 24), r2(s)]]; }))) },
  adsAsin: { at: LAST, d: by(p => Object.fromEntries(OVER.slice(-14).map(w => [w, ad(7 * p.day, wave(w, p.i))]))) },
  sessions: { at: LAST, d: by(p => Object.fromEntries(OVER.slice(-12).map(w => { const n = Math.round(p.day * wave(w, p.i)); return [w, [n, Math.round(n * 1.3), Math.round(n * 0.9)]]; }))) },
  dailyAsin: { at: LAST, from: DAYS[0], d: by(p => Object.fromEntries(DAYS.map(d => { const s = p.day * wave(d, p.i); return [d, [Math.round(s / 24), r2(s)]]; }))) },
  adsAsinDay: { at: LAST, d: by(p => Object.fromEntries(DAYS.map(d => [d, ad(p.day, wave(d, p.i))]))) },
});
// the store as the night before left it: the same weeks, a little less in the last one
const STORE = { 'audit/weekly': { chunks: DOCS, n: N, weeks: WEEKS, at: BEFORE, adAt: BEFORE, nAt: { weekly: BEFORE, adsAsin: BEFORE, sessions: BEFORE }, doneWeeks: {}, pending: [], adDone: {}, check: null, by: 'night@example.com' } };
for (let i = 0; i < DOCS; i++) STORE['weeklyrows/' + i] = { r: Object.fromEntries(P.slice(i * 60, i * 60 + 60).map(p => [p.a, { brand: p.b, weeks: Object.fromEntries(OVER.map((w, n) => [w, { u: Math.round(p.day / 4), rev: r2(7 * p.day * wave(w, p.i) * (n === OVER.length - 1 ? 0.6 : 1)), clicks: 9, spend: r2(p.day * 0.8), adOrders: 2, adSales: r2(p.day * 2), sessions: Math.round(p.day), pv: Math.round(p.day * 1.3), bbv: Math.round(p.day * 0.9) }])) }])) };
for (const b of ['SP', 'CPC']) {
  const mine = P.filter(p => p.b === b), n = Math.ceil(mine.length / 400);
  STORE['health/' + b] = { at: '', chunks: n };
  for (let i = 0; i < n; i++) STORE[`healthrows/${b}_${i}`] = { r: mine.slice(i * 400, i * 400 + 400).map(p => ({ s: p.sku, i: p.a, p: p.par, n: p.t, nf: 1, q: 200, st: 'Active', ch: 'AMAZON_NA' })) };
}

/* ---------------- in the page ---------------- */
const pane = `document.getElementById('panePpcn')`;
const ON = `(!${pane}.classList.contains('hide') && !${pane}.querySelector('.adl') && ${pane}.querySelectorAll('.px-tcard tbody tr').length > 20)`;
// the six boxes and the table's figures, as words
const WORDS = `(() => { const t = e => e.textContent.replace(/\\s+/g, ' ').trim(); return [${pane}.querySelector('.px-when') ? t(${pane}.querySelector('.px-when')) : '', ...[...${pane}.querySelectorAll('.px-boxes .px-box .px-st-big')].map(t), ...[...${pane}.querySelectorAll('.px-tcard tbody tr')].map(r => [...r.cells].slice(1).map(t).join(' | '))]; })()`;

let H = null;
(async () => {
  H = await start();
  const { ev, Hm, until, click, MODE, LOG, errs, dialogs } = H;
  MODE.lists = true;
  MODE.wait = q => (q.cache ? CACHE_MS : 100);
  MODE.readMs = READ_MS;
  MODE.saveMs = SAVE_MS;
  const LIMIT = 60000 + DOCS * SAVE_MS * 2 + CACHE_MS * 20;
  // Sellora opened on the Dashboard until it asks for nothing more; then Product Performance, timed inside the page
  const opening = async store => {
    await H.fresh();
    MODE.store = store;
    await H.send('Page.navigate', { url: H.BASE + '/#dash' });
    await H.signedIn();
    let n = -1, t = Date.now();
    for (const t0 = t; Date.now() - t0 < 20000 && Date.now() - t < 1500;) { const m = LOG.length + await ev('window.__FB.reads.length'); if (m !== n) { n = m; t = Date.now(); } await sleep(150); }
    await ev(`(() => { const T = window.__T = { go: performance.now(), on: 0, over: 0, first: window.__FB.saved.length, at: 0 }, mine = () => window.__FB.saved.slice(T.first).filter(p => /^(weeklyrows|audit\\/weekly$)/.test(p));
      const iv = setInterval(() => { if (!T.on && ${ON}) { T.on = performance.now(); T.at = mine().length; T.words = ${WORDS}; } if (!T.over && mine().includes('audit/weekly')) T.over = performance.now(); if (T.on && T.over) clearInterval(iv); }, 25); location.hash = '#ppcn'; })()`);
    await until('window.__T.on > 0', LIMIT, 'Product Performance on view');
    const x = JSON.parse(await ev('JSON.stringify(window.__T)'));
    return { on: (x.on - x.go) / 1000, at: x.at, words: x.words };
  };
  const over = async () => { await until('window.__T.over > 0', LIMIT, 'the save over'); return ev('(window.__T.over - window.__T.go) / 1000'); };
  const say = (what, s) => console.log(`  MEASURED Product Performance, ${what}: ${s} (made-up: ${N.toLocaleString('en-US')} products, ${SAVE_MS} ms a save, ${CACHE_MS} ms a nightly report, ${READ_MS} ms a saved document)`);

  console.log('== the first opening of the day ==');
  const one = await opening(STORE);
  const t1 = await over();
  say('the first opening of the day', `on view after ${one.on.toFixed(1)} s with ${one.at} of ${DOCS + 1} documents saved, the save over after ${t1.toFixed(1)} s`);
  ok('the page is on view while the figures are still being saved behind it', one.at < DOCS / 2 && t1 - one.on > DOCS * SAVE_MS / 1000 / 2, [one.on, one.at, t1]);
  ok('…whole: six boxes and its table', one.words.length > 26 && one.words.filter(w => /\$\d/.test(w)).length > 20, one.words.slice(0, 9));
  await sleep(300);
  await Hm('pxRender()');
  const after = await ev(WORDS);
  ok('…and every figure on it is the same once the save is over', JSON.stringify(after) === JSON.stringify(one.words), [one.words.slice(0, 8), after.slice(0, 8)]);
  // (the weekly store's own documents: the Overview keeps one of its own beside them, audit/trends)
  const saved = async () => JSON.parse(await ev(`(() => { const mine = p => /^(weeklyrows\\/|audit\\/weekly$)/.test(p); return JSON.stringify({ order: window.__FB.saved.slice(window.__T.first).filter(mine), store: [...window.__FB.STORE].filter(([p]) => mine(p)) }); })()`));
  const s1 = await saved(), docs1 = Object.fromEntries(s1.store), rows1 = Object.assign({}, ...Array.from({ length: DOCS }, (_, i) => docs1['weeklyrows/' + i].r));
  ok(`the store holds all ${N} products with last night's figures, audit/weekly written last with last night's stamp`, s1.order.length === DOCS + 1 && s1.order[DOCS] === 'audit/weekly' && docs1['audit/weekly'].nAt.weekly === LAST
    && Object.keys(rows1).length === N && P.every(p => { const w = OVER[OVER.length - 1], v = CACHE.weekly.rows[p.b][p.a][w], c = rows1[p.a].weeks[w]; return c.u === v[0] && c.rev === v[1]; }), [s1.order.length, s1.order.slice(-2), docs1['audit/weekly'].nAt]);
  const whole = JSON.stringify(s1.store.map(([p, v]) => [p, v.r || v.nAt]).sort((a, b) => (a[0] < b[0] ? -1 : 1)));

  console.log('== the second opening ==');
  const two = await opening(Object.assign({}, STORE, docs1));
  await sleep(SAVE_MS * 3 + 500);
  say('the second opening', `on view after ${two.on.toFixed(1)} s, nothing to save`);
  ok('the same figures, and nothing is saved again', JSON.stringify(two.words) === JSON.stringify(one.words) && !(await ev(`window.__FB.writes.filter(p => /^(weeklyrows|audit\\/weekly$)/.test(p)).length`)), two.words.slice(0, 8));

  console.log('== leaving while it saves ==');
  const three = await opening(STORE);
  await ev('window.__same = 1');
  await click('#pxQ');                                        // (Chrome asks only a person who has touched the page)
  const n0 = dialogs.length;
  await ev('setTimeout(() => location.reload(), 0)');
  for (let i = 0; i < 40 && dialogs.length === n0; i++) await sleep(50);
  ok('reloading the tab: the browser asks first', dialogs.length === n0 + 1 && dialogs[n0].type === 'beforeunload', dialogs.slice(n0));
  await H.send('Page.handleJavaScriptDialog', { accept: false });
  await sleep(200);
  ok('…"stay": the page is as it was', await ev(`window.__same === 1 && ${ON}`) && three.at < DOCS / 2);
  await ev(`location.hash = '#trends'`);
  await until(`!document.getElementById('paneTrends').classList.contains('hide')`, 15000, 'the Overview');
  await over();
  const s3 = await saved();
  ok('…another page opened meanwhile: the save goes on, and the store ends whole', JSON.stringify(s3.store.map(([p, v]) => [p, v.r || v.nAt]).sort((a, b) => (a[0] < b[0] ? -1 : 1))) === whole && s3.order.length === DOCS + 1, s3.order.length);
  await sleep(200);
  await ev('setTimeout(() => location.reload(), 0)');
  await until('window.__same === undefined', 15000, 'the tab reloaded');
  ok('once it is over the browser does not ask any more', dialogs.length === n0 + 1);
  ok('no error on the page', !errs.length, errs.slice(0, 4).join(' | '));

  console.log(`\n${pass} passed, ${fail} failed`);
  H.stop();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); if (H) H.stop(); console.log(`\n${pass} passed, ${fail + 1} failed`); process.exit(1); });
