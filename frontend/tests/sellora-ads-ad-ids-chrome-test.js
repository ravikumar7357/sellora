/* OUR OWN TEST (never touched by the sync): ONE PRODUCT AD IN THE BULK FILE, in a real browser (26 Dec 2026, ads/ad-ids.js), on the made-up account of
 * tests/sellora-ads-harness.js: a product out of stock whose ads share their campaigns with a product that has stock. The sums and every reason: ads-ad-ids-test.js.
 *   TODAY  the card's title and button, on a wide screen, in dark and on a phone; its window; the review list's preview with SKU and Ad ID, and the undo of the file;
 *   OFF    the same account without Amazon's list: the card says what it said before, and nothing on the page fails.
 *   node tests/sellora-ads-ad-ids-chrome-test.js */
'use strict';
const { canRun, start, sleep, CACHE } = require('./sellora-ads-harness.js');

let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + (typeof extra === 'string' ? extra : JSON.stringify(extra) || '').slice(0, 900) : '')); } };
const why = canRun();
if (why) {
  if (process.env.CI) { console.log('  FAIL the real-browser check cannot run: ' + why + ' — it is required in CI'); console.log('\n0 passed, 1 failed'); process.exit(1); }
  console.log('  SKIP the real-browser check: ' + why);
  console.log('\n0 passed, 0 failed (skipped)');
  process.exit(0);
}

/* ---------------- the account: NAP-01 has no stock; RUN-01, in the same two campaigns, has ---------------- */
const G = CACHE.adGroup.d.SP, E = CACHE.adEntities.d.SP, at = new Date().toISOString();
const NAP = G.rows.find(r => r.sku === 'NAP-01');
{
  const S = CACHE.stSettled.d.SP, row = (ag, cid, a, sku, sp) => ({ ag, cid, a, sku, s: 0, sp, c: 90, o: 0, i: 1800, st: 'E' }), name = 'Ridhi · Napkins and runners · Broad';
  G.rows.push(row(NAP.ag, NAP.cid, 'B0RUNNER01', 'RUN-01', 20), row('a5', 'c5', 'B0RUNNER01', 'RUN-01', 30), row('a5', 'c5', NAP.a, 'NAP-01', 64));
  G.groups.a5 = { a: ['B0RUNNER01', NAP.a] };
  [G.names, S.names, CACHE.targeting.d.SP.names, CACHE.tgtSettled.d.SP.names].forEach(n => { n.c5 = name; n.a5 = name; });
  E.cp.c5 = [name, 'ENABLED', 30, 'LEGACY_FOR_SALES', 0, 0, 0, 'MANUAL', '20260101'];
  E.ag.a5 = ['c5', name, 0.75, 'ENABLED'];
}
const LIST = { v: 1, at, err: {}, d: { SP: { at, n: {}, ad: G.rows.map((r, i) => ['4000000000001' + String(i).padStart(2, '0'), String(r.ag), String(r.cid), r.sku, 'E']) } } };
const MINE = LIST.d.SP.ad.filter(r => r[3] === 'NAP-01');
const STORE = { 'stock/SP': { m: { 'RUN-01': 9000, 'NAP-01': 0, 'MAT-01': 400 }, rsv: { 'RUN-01': [0, 0] }, at }, 'stock/CPC': { m: { 'CPC-NAVY-18': 5000, 'CPC-OLIVE-18': 600 }, rsv: {}, at },
  'adsSettings/SP': { fallbackTgt: 30, fallbackBe: 45 }, 'adsSettings/CPC': { fallbackTgt: 30, fallbackBe: 45 } };

let H = null;
(async () => {
  H = await start();
  const { ev, Hm, until, open, click, key, shot, size, theme, errs, MODE, LOG } = H;
  MODE.store = STORE;
  await H.send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.__STOCK_TIME = true;' });
  const ready = () => until(`!!document.querySelector('#tdyMain [data-tdyn]') && !document.querySelector('#tdyMain [data-tdyoff][disabled]') && !document.querySelector('#paneToday .adl') && window.__H('tdyCounted(TDY.T)')`, 20000, 'the Today page ready');
  const all = async () => { if (await ev(`!!document.querySelector('#tdyMain [data-tdyall="1"]')`)) await click('#tdyMain [data-tdyall="1"]'); };
  const card = () => ev(`(() => { const c = document.querySelector('#tdyMain [data-tdy="oosSpend"]'); if (!c) return null; const n = c.querySelector('.tdy-name'); return { name: n.textContent, left: (c.querySelector('.tdy-left') || {}).textContent || '', go: c.querySelector('.tdy-go').textContent,
    whole: n.scrollWidth <= n.clientWidth + 1 && c.getBoundingClientRect().right <= document.documentElement.clientWidth + 1 }; })()`);

  console.log('== TODAY ==');
  CACHE.adIds = LIST;
  await open('today', 9000);
  await ready();
  await all();
  let c = await card();
  ok('the card counts the ads that are ready, and nothing is left out', MINE.length === 2 && c && c.name === '2 ads ready to pause' && c.left === '' && c.go === 'Add to bulk file' && c.whole, c);
  await shot('ad-ids-today-1440', true);
  await theme('dark');
  await shot('ad-ids-today-1440-dark', true);
  await theme('light');
  await click('#tdyMain [data-tdyadd="oosSpend"].tdy-go');
  await until(`!!document.querySelector('#tdyDlg [data-tdyok]') && !document.querySelector('#tdyDlg .tdy-wait')`, 8000, 'the changes worked out');
  await sleep(300);
  const w = await ev(`document.getElementById('tdyDlg').innerText.replace(/\\s+/g, ' ')`);
  ok('its window lists both, each in its campaign, ticked', /2 of 2 ticked/.test(w) && w.split('Pause product ad (stock)').length === 3 && /Napkins and runners/.test(w) && !/Left out/i.test(w), w);
  await shot('ad-ids-window-1440');
  await size(390, 844, true);
  await sleep(400);
  ok('…on a phone: its buttons inside the screen', await ev(`[...document.querySelectorAll('#tdyDlg .btns > *')].every(b => { const r = b.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1; })`));
  await shot('ad-ids-window-390');
  await key('Escape');
  c = await card();
  ok('…the card too: the title whole, nothing past the side', c.whole && await ev(`document.documentElement.scrollWidth - document.documentElement.clientWidth`) <= 1, c);
  await shot('ad-ids-today-390', true);
  await size(1440, 900);
  await sleep(300);

  console.log('\n== FILE ==');
  await Hm(`window.__FILES = []; staBulkFiles = async (pairs, tag) => { window.__FILES.push({ tag, rows: pairs.map(p => p.row) }); }`);
  await click('#tdyMain [data-tdyadd="oosSpend"].tdy-go');
  await until(`!!document.querySelector('#tdyDlg [data-tdyok]') && !document.querySelector('#tdyDlg .tdy-wait')`, 8000, 'the changes again');
  await click('#tdyDlg [data-tdyok]');
  await until(`/2 changes added to the bulk file/.test(document.getElementById('tdyDlg').textContent)`, 8000, 'added');
  await click('#tdyDlg [data-tdyfile]');
  await until(`!document.getElementById('stRl').classList.contains('hide') && /Ad ID/.test(document.getElementById('stRlTable').textContent)`, 8000, 'the preview of the file');
  const p = await ev(`document.getElementById('stRlTable').innerText.replace(/\\s+/g, ' ')`);
  ok('the preview names each by its SKU and its Ad ID, to pause', MINE.every(r => p.includes(`NAP-01 · Ad ID ${r[0]}`)) && p.split('Product Ad').length === 3 && !/Can't go in the file/.test(p), p);
  await shot('ad-ids-preview-1440');
  await click('#stRlDl');
  await until('window.__FILES.length === 1', 8000, 'the file');
  const f = JSON.parse(await ev('JSON.stringify(window.__FILES[0])'));
  ok('the file: one row an ad, by its own Ad ID, and no other product\'s', f.rows.length === 2 && f.rows.every(r => r.Entity === 'Product Ad' && r.Operation === 'Update' && r.State === 'paused') && f.rows.map(r => r['Ad ID']).sort().join() === MINE.map(r => r[0]).sort().join(), f);
  // Amazon's next record says that both are paused
  await Hm(`(async () => { ST.ag.SP.rows.filter(r => r.sku === 'NAP-01').forEach(r => { r.st = 'a'; }); await staRlSeen(); await staUndoBatch(ST_RL.items.find(x => x.stock && x.stock.adId).batch); })()`);
  await until('window.__FILES.length === 2', 8000, 'the undo file');
  const u = JSON.parse(await ev('JSON.stringify(window.__FILES[1])'));
  ok('its undo turns the same two on again', u.tag === 'UNDO' && u.rows.length === 2 && u.rows.every(r => r.State === 'enabled') && u.rows.map(r => r['Ad ID']).sort().join() === MINE.map(r => r[0]).sort().join(), u);
  ok('Amazon\'s list was asked for once', LOG.filter(l => l.q.cache === 'adIds').length === 1, LOG.filter(l => l.q.cache === 'adIds').length);

  console.log('\n== OFF ==');
  delete CACHE.adIds;
  await H.fresh();
  await open('today', 9000);
  await ready();
  await all();
  c = await card();
  ok('without the list: titled by what was found, why, and Open, as before', c && c.name === 'Ads on 1 out-of-stock SKU' && /Nothing ready for the bulk file: other products in the campaign are in stock, so pause these ads in Amazon/.test(c.left) && c.go === 'Open', c);
  ok('the backend was only read: nothing sent to Amazon', LOG.every(l => l.method === 'GET'), LOG.filter(l => l.method !== 'GET').slice(0, 3));
  ok('no error on any page', !errs.length, errs.slice(0, 4).join(' | '));
  console.log('  (pictures in ' + H.OUT + ')');
})().catch(e => { fail++; console.log('  FAIL the check stopped: ' + (e && e.stack || e)); }).finally(() => {
  if (H) H.stop();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
});
