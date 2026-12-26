/* OUR OWN TEST (never touched by the sync): "TRY AGAIN" ON EVERY ADVERTISING PAGE (26 Dec 2026), in a real browser (headless Chrome) with real clicks, over the
 * made-up figures of sellora-ads-harness.js. Each page is opened with the connection gone (every read fails as a browser's and the database's own library fail
 * it): it says what it could not read and why, in words that can be read, with "Try again" on screen and nothing over it. Then the connection is back and the
 * button is pressed: the figures are there and the words are gone. Pages: Overview, Product Performance, Live vs Last Year, Placement, Dayparting, PPC History,
 * Deal Calendar, Inventory Guard. Light, dark and a phone. State by state, the other reasons too: ads-retry-test.js.
 * Without Chrome (or a Node without WebSocket): SKIP, exit 0 — except in CI (CI=true), where it is required.
 *   node tests/sellora-ads-retry-chrome-test.js */
'use strict';
const { canRun, start, sleep } = require('./sellora-ads-harness.js');

let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 900) : '')); } };

const why = canRun();
if (why) {
  if (process.env.CI) { console.log('  FAIL the real-browser check cannot run: ' + why + ' — it is required in CI'); console.log('\n0 passed, 1 failed'); process.exit(1); }
  console.log('  SKIP the real-browser check: ' + why);
  console.log('\n0 passed, 0 failed (skipped)');
  process.exit(0);
}

const J = JSON.stringify, at = new Date().toISOString();
const STORE = { 'stock/SP': { m: { 'RUN-01': 0, 'NAP-01': 50, 'MAT-01': 4000 }, rsv: { 'RUN-01': [0, 0], 'NAP-01': [0, 0], 'MAT-01': [0, 0] }, a: { 'RUN-01': 'B0RUNNER01', 'NAP-01': 'B0NAPKIN01', 'MAT-01': 'B0MAT00001' }, n: 3, at },
  'stock/CPC': { m: { 'CPC-NAVY-18': 0, 'CPC-OLIVE-18': 20 }, rsv: { 'CPC-NAVY-18': [0, 0], 'CPC-OLIVE-18': [0, 0] }, a: { 'CPC-NAVY-18': 'B0CPCNAVY1', 'CPC-OLIVE-18': 'B0CPCOLIV1' }, n: 2, at },
  'adsSettings/SP': { fallbackTgt: 18, fallbackBe: 40, brandTerms: ['ridhi'] }, 'adsSettings/CPC': { fallbackTgt: 18, fallbackBe: 40 },
  'audit/deals': { at: '2026-12-20 10:00', entries: [], events: { 'Made-up Prime Day': { start: '2026-12-28', end: '2026-12-29' } }, plan: {}, imgs: {}, hda: [], hdaMin: 30 } };
// The connection, from the first moment of each page: gone while window.__CUT. The sign-in and the settings still answer, so that the page opens.
const CUT = `(() => {
  window.__CUT = true; window.__STOCK_TIME = true;
  try { indexedDB.deleteDatabase('sellora-cache'); } catch (e) { /* no kept copies: every read asks */ }
  const real = window.fetch;
  window.fetch = (u, o) => (window.__CUT && /\\/exec/.test(String((u && u.url) || u)) ? Promise.reject(new TypeError('Failed to fetch')) : real(u, o));
  let fb;
  Object.defineProperty(window, '__FB', { get: () => fb, set: v => {
    const reads = v.reads;
    reads.push = p => { if (window.__CUT && !/^(perms|config)\\//.test(p)) throw Object.assign(new Error('Failed to get document because the client is offline.'), { code: 'unavailable' }); return Array.prototype.push.call(reads, p); };
    fb = v;
  } });
})();`;
// [tab, name, where its words are, what is there once it is read]
const PAGES = [
  ['trends', 'Overview', '#tMsg', `document.querySelectorAll('#tBoxes .adx-box, #paneTrends .adx-box').length > 0`],
  ['ppcn', 'Product Performance', '.px-warn', `!!document.querySelector('#panePpcn .px-tw')`],
  ['yoy', 'Live vs Last Year', '#yoyMsg', `/not in this check/.test(document.getElementById('yoyMsg').textContent)`],      // (the stand-in backend's own answer: it was asked)
  ['plc', 'Placement', '#panePlc .sta-tcard', `document.querySelectorAll('#plxTable [data-send]').length > 0`],
  ['daypart', 'Dayparting', '#dpMain', `!/Could not load/.test(document.getElementById('dpMain').textContent) && !!document.querySelector('#dpMain .dp-empty')`],
  ['ppch', 'PPC History', '#panePpch .sta-tcard', `/No changes in the last/.test(document.getElementById('panePpch').textContent)`],
  ['deals', 'Deal Calendar', '#dMsg', `window.__H('listWasRead("audit/deals")')`],
  ['invguard', 'Inventory Guard', '#igMain', `!!document.querySelector('#igMain .ig-boxes')`],
];

let H = null;
(async () => {
  H = await start();
  const { ev, until, open, click, size, theme, shot, box, measure, send, MODE, errs } = H;
  MODE.store = STORE;
  MODE.lists = true;
  await send('Page.addScriptToEvaluateOnNewDocument', { source: CUT });
  const BTN = '[data-pkretry]', seen = pane => `[...document.querySelectorAll(${J(`#pane${pane} ${BTN}`)})].filter(b => b.getClientRects().length > 0)`;
  const paneOf = tab => tab.charAt(0).toUpperCase() + tab.slice(1);
  for (const [tab, name, where, there] of PAGES) {
    const pane = paneOf(tab);
    console.log(`== ${name} ==`);
    try {
      await send('Page.navigate', { url: 'about:blank' });      // the page from its start: nothing of it read yet
      await sleep(200);
      await open(tab, 45000).catch(() => { /* it shows no figures: what it says is looked at below */ });
      await until(`${seen(pane)}.length > 0`, 45000, '"Try again"').catch(() => { /* told below */ });
      await sleep(400);
      await shot(`retry-${tab}`);
      const said = await ev(`[...document.querySelectorAll(${J(where)})].filter(e => e.getClientRects().length > 0).map(e => e.innerText).join(' ').replace(/\\s+/g, ' ').trim()`);
      ok('the connection is gone: it says so, in plain words, once for each part', /Sellora could not reach the database/.test(said) && !/not collected|database rule|Reload the page|No stock is saved|Nothing new from/.test(said), said.slice(0, 700));
      const n = await ev(`${seen(pane)}.length`), cut = await ev(`[...document.querySelectorAll('#pane${pane} .pk-lost .pk-state')].filter(e => e.getClientRects().length > 0).map(e => { const w = e.closest('.tabulator-tableholder') || e.parentElement; return [w.scrollWidth, w.clientWidth, [...e.children].map(c => Math.round(c.getBoundingClientRect().left))]; })`);
      ok('…whole, on lines of their own, where a table would be', cut.every(([s, c, l]) => s <= c + 1 && l.every(x => x === l[0])), cut);
      ok('…with "Try again" beside it', n > 0 && /^(Try again)$/.test(await ev(`${seen(pane)}[0].textContent.trim()`)), n);
      if (!n) {                                                  // (as the page was before: the pictures of it, and on)
        await theme('dark'); await shot(`retry-${tab}-dark`); await theme('light');
        await size(390, 844, true); await sleep(500); await shot(`retry-${tab}-phone`); await size(1440, 900);
        continue;
      }
      await ev(`(() => { document.querySelectorAll('[data-first]').forEach(x => x.removeAttribute('data-first')); ${seen(pane)}[0].setAttribute('data-first', '1'); return 1; })()`);
      const first = `#pane${pane} [data-first]`, pale = async () => (await measure(first)).concat(await measure(where.split(',')[0])).filter(x => /Try again|could not|Could not/i.test(x.text) && (x.size < 12 || (x.ratio != null && x.ratio < x.need))).map(x => [x.text.slice(0, 60), x.size, x.ratio, x.color, x.bg]);
      await box(first);
      const light = await pale();
      await theme('dark');
      const dark = await pale();
      await shot(`retry-${tab}-dark`);
      await theme('light');
      ok('…readable, in light and dark', !light.length && !dark.length, [light, dark]);
      await size(390, 844, true);
      await sleep(500);
      await shot(`retry-${tab}-phone`);
      const wide = await ev(`[document.documentElement.scrollWidth, innerWidth, (b => { const r = b.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.right)]; })(${seen(pane)}[0] || document.body)]`);
      ok('…and on a phone, inside the screen', wide[0] <= wide[1] + 1 && wide[2][0] >= 0 && wide[2][1] <= wide[1] + 1, wide);
      await size(1440, 900);
      await sleep(400);
      // the connection is back
      await ev('window.__CUT = false');
      await ev(`(() => { document.querySelectorAll('[data-first]').forEach(x => x.removeAttribute('data-first')); ${seen(pane)}[0].setAttribute('data-first', '1'); return 1; })()`);
      await click(first);
      await until(there, 45000, 'its figures').catch(() => { /* told below */ });
      await sleep(600);
      const left = await ev(`document.getElementById('pane${pane}').innerText.includes('could not reach the database')`);
      ok('the connection is back, "Try again" is pressed: it is read, and the words are gone', await ev(there) && !left, [await ev(there), left, await ev(`document.getElementById('pane${pane}').innerText.slice(0, 500)`)]);
      await shot(`retry-${tab}-after`);
    } catch (e) { fail++; console.log(`  FAIL ${name}: stopped — ` + String((e && e.stack) || e).slice(0, 600)); }
  }
  const bad = errs.filter(e => !/Failed to load resource|BlockedByClient|net::ERR|client is offline|Failed to fetch/.test(e));
  ok('no error in the page', !bad.length, bad.slice(0, 3).join(' | '));
  console.log(`\n${pass} passed, ${fail} failed`);
  H.stop();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.log('  FAIL the test itself threw: ' + (e && e.stack || e)); console.log(`\n${pass} passed, ${fail + 1} failed`); if (H) H.stop(); process.exit(1); });
