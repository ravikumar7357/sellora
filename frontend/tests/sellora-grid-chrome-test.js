/* OUR OWN TEST (never touched by the sync): the Advertising tables drawn with Tabulator (src/app/core/grid.js, UI 3) in a real
 * browser (headless Chrome), with real clicks, on Search Term Analysis (the hardest table: ticks, groups that open, next-step
 * buttons, the side panel). The stand-ins are tests/sellora-variation-harness.js's (used as it is, not changed): the page as the
 * Sellora build makes it, a stand-in backend, an in-memory Firebase, every outside address blocked. The account's search terms
 * are put in the page's own model (window.__H) and drawn by the page's own renderSt. Nothing is saved; Save, Apply, Upload and
 * Send are never clicked. The server and Chrome are started here and both stopped at the end.
 * Two runs:
 *   SERVED: Tabulator from our own folder (vendor/tabulator-6.7.1/, never an outside address); the page's table hidden, the grid
 *     in its place; rows 54 px, one height, so no rows switch; five to seven columns first, in the agreed order; the totals row = the page's
 *     figures, in view while the table runs past the bottom of the screen, the header under the bar; a header click sorts (the
 *     page's own sort) and the address keeps it, and a link with that address opens the page sorted; a tick in the grid is the
 *     page's tick ("1 selected"); the column picker hides a grid column (same saved key); Show paths opens a group; "2 paths →"
 *     opens the side panel; no error.
 *   BLOCKED: the library cannot load: the page's own table shows, filled, nothing blank.
 * Without Chrome (or a Node without WebSocket): SKIP, exit 0 — except in CI (CI=true), where it is required.
 * Screenshots: GRID_SHOTS=<dir>, else <OS temp>/sellora-grid-chrome.
 *   node tests/sellora-grid-chrome-test.js */
'use strict';
const os = require('os'), path = require('path');
const { canRun, start, sleep } = require('./sellora-variation-harness.js');

let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + String(extra).slice(0, 400) : '')); } };
const eq = (name, got, want) => ok(name, JSON.stringify(got) === JSON.stringify(want), 'got ' + JSON.stringify(got) + ', want ' + JSON.stringify(want));

const why = canRun();
if (why) {
  if (process.env.CI) { console.log('  FAIL the real-browser check cannot run: ' + why + ' — it is required in CI'); console.log('\n0 passed, 1 failed'); process.exit(1); }
  console.log('  SKIP the real-browser check: ' + why);
  console.log('\n0 passed, 0 failed (skipped)');
  process.exit(0);
}

// The account, put in Search Term Analysis's own model and drawn by its own renderSt: Ridhi, 60+ search terms over three
// campaigns (one with a long name), two of them with two paths each (a group that opens).
const FIXTURE = `(() => {
  const nowIst = () => new Date(Date.now() + 5.5 * 3600000).toISOString().slice(0, 16).replace('T', ' ');
  const T = (t, cid, ag, c, sp, o, s, kw, mt) => ({ t, cid, ag, c, sp, o: o || 0, s: s || 0, i: c * 20, kw: kw || 'close-match', mt: mt || 'TARGETING_EXPRESSION_PREDEFINED' });
  const SP = [T('table runner', 'c1', 'a1', 200, 100, 20, 500, 'table runner', 'BROAD'), T('table runner', 'c3', 'a3', 120, 90, 3, 110, 'runner', 'PHRASE'),
    T('plastic table runner', 'c1', 'a1', 90, 27, 0, 0, 'table runner', 'BROAD'), T('plastic table runner', 'c2', 'a2', 60, 18, 0, 0),
    T('linen napkins', 'c2', 'a2', 40, 20, 6, 120), T('plastic tablecloth', 'c2', 'a2', 140, 21, 0, 0), T('plastic napkins', 'c2', 'a2', 150, 30, 0, 0)];
  const words = ['boho', 'farmhouse', 'christmas', 'wedding', 'rustic', 'modern', 'burlap', 'lace', 'gold', 'white', 'green', 'red', 'blue', 'linen', 'cotton', 'velvet', 'sage', 'navy'];
  let k = 0;
  words.forEach(w => ['table runner', 'tablecloth', 'napkins'].forEach(kd => { k++;
    SP.push(T(w + ' ' + kd, k % 2 ? 'c1' : 'c2', k % 2 ? 'a1' : 'a2', 10 + (k * 7) % 90, 3 + (k * 13) % 60, k % 4 ? k % 5 : 0, k % 4 ? (k % 5) * 25 : 0, k % 2 ? 'table runner' : null, k % 2 ? 'BROAD' : null)); }));
  const names = { c1: 'SP - Runner - Broad - Launch Q4 2026 - Holiday Push - exact', c2: 'SP - Napkins - Auto', c3: 'SP - Runner - Phrase', a1: 'Runner broad', a2: 'Napkins auto', a3: 'Runner phrase' };
  ST.set = { at: nowIst(), d: { SP: { rows: SP, from: '2026-10-14', to: '2026-11-12', names, grams: [] } } };
  ST.rec = { at: nowIst(), d: { SP: { rows: [], from: '2026-11-26', to: '2026-12-02' } } };
  ST.tgts = { SP: { rows: [{ t: 'table runner', mt: 'BROAD', ag: 'a1', cid: 'c1', c: 290, sp: 127, o: 20, s: 500 }, { t: 'runner', mt: 'PHRASE', ag: 'a3', cid: 'c3', c: 120, sp: 90, o: 3, s: 110 },
    { t: 'close-match', mt: 'TARGETING_EXPRESSION_PREDEFINED', ag: 'a2', cid: 'c2', c: 612, sp: 149, o: 9, s: 180 }], names } };
  ST.terms = {};
  ST.ag = { SP: { rows: [{ ag: 'a1', cid: 'c1', a: 'B0RUNNER01', sku: 'RUN-01', s: 500, sp: 127, c: 290, o: 20, i: 5800, st: 'E' },
    { ag: 'a2', cid: 'c2', a: 'B0NAPKIN01', sku: 'NAP-01', s: 180, sp: 149, c: 612, o: 9, i: 12000, st: 'E' }, { ag: 'a3', cid: 'c3', a: 'B0RUNNER01', sku: 'RUN-01', s: 110, sp: 90, c: 120, o: 3, i: 2400, st: 'E' }],
    groups: { a1: { a: ['B0RUNNER01'] }, a2: { a: ['B0NAPKIN01'] }, a3: { a: ['B0RUNNER01'] } }, parent: { B0RUNNER01: 'B0RUNPAR01', B0NAPKIN01: 'B0NAPPAR01' }, names } };
  ST.ent = { at: nowIst(), d: { SP: { kw: [['k1', 'a1', 'c1', 'table runner', 'BROAD', 0.9, 'ENABLED', 0], ['k3', 'a3', 'c3', 'runner', 'PHRASE', 0.8, 'ENABLED', 0]],
    tg: [['t1', 'a2', 'c2', 'close-match', 0.6, 'ENABLED', 0]], neg: [],
    cp: { c1: [names.c1, 'ENABLED', 25, 'LEGACY_FOR_SALES', 20, 10, 10, 'MANUAL', '20260101'], c2: ['SP - Napkins - Auto', 'ENABLED', 15, 'LEGACY_FOR_SALES', 0, 0, 0, 'AUTO', '20260101'],
      c3: ['SP - Runner - Phrase', 'PAUSED', 10, 'LEGACY_FOR_SALES', 0, 0, 0, 'MANUAL', '20260101'] },
    ag: { a1: ['c1', 'Runner broad', 0.75, 'ENABLED'], a2: ['c2', 'Napkins auto', 0.5, 'PAUSED'], a3: ['c3', 'Runner phrase', 0.5, 'ENABLED'] } } } };
  ST.loaded = true; ST.extra = true; ST.costs = false;
  const fresh = { ok: true, at: nowIst(), err: {} };
  ST.src = { srchTerm: fresh, targeting: fresh, adGroup: fresh, adEntities: fresh, stSettled: fresh, tgtSettled: fresh, plcSettled: fresh };
  STS.SP = Object.assign({}, STA_SET_DEF.SP, { fallbackTgt: 30, fallbackBe: 45 });
  STS.where = 'fs';
  STS.stamp = (STS.stamp || 0) + 1;
  $('stBrand').value = 'SP';
  ST_VIEW = 'all';
  ST_SIZE = 100;   // as picked by a person (a page starts with 25 rows): the checks below need a table longer than the screen
  $('stSize').value = '100';
  renderSt();
  return SP.length;
})()`;

let H = null;
(async () => {
  H = await start({ out: process.env.GRID_SHOTS || path.join(os.tmpdir(), 'sellora-grid-chrome') });
  const { send, ev, Hm, until, click, shot, signedIn, errs, blocked, LOG, BASE } = H;
  const open = async hash => {
    await send('Page.navigate', { url: 'about:blank' });
    await sleep(150);
    await send('Page.navigate', { url: BASE + '/' + hash });
    await signedIn();
    await until(`!document.getElementById('paneSt').classList.contains('hide')`, 10000, 'Search Term Analysis open');
    await sleep(500);
    // The page's own first read must be over before the figures go in: on a slow machine it was still coming in after the 0.5 s,
    // and its empty answer replaced them ("rows 36 px" with no rows, then "nothing to click": GitHub's run of 22 Dec 2026).
    await until(`window.__H('!STA_LOADING && (STA_TRY > 0 || ST.loaded)')`, 20000, 'the page\'s own first read over');
    await Hm(FIXTURE);
  };
  const gridUp = () => until(`!!document.querySelector('#paneSt .pkg.tabulator .tabulator-row') && !document.querySelector('#paneSt .pkg.pkg-wait')`, 10000, 'the grid drawn');
  // The grid draws its rows a page at a time: the first 25 at once, the next pages in the background (grid.js, PAGING). So a
  // check on its rows first waits until the rows are drawn. (It used to wait a fixed 0.4 s, and on a slow machine the later
  // rows were not drawn yet: "every row of the page's table in it" failed now and then.) A wait that runs out is not an error
  // of its own: the check after it fails and says what it saw.
  const GRID_ROWS = `document.querySelectorAll('#paneSt .pkg .tabulator-tableholder .tabulator-row').length`;
  const allDrawn = () => until(`(() => { const t = document.getElementById('stTable'), g = t && t.nextElementSibling;
    return !!(g && t.tBodies[0]) && t.tBodies[0].rows.length === g.querySelectorAll('.tabulator-tableholder .tabulator-row').length; })()`,
  10000, 'every row of the page\'s table drawn in the grid').catch(() => null);
  const rowsDrawn = n => until(`${GRID_ROWS} === ${n}`, 10000, n + ' rows drawn in the grid').catch(() => null);
  const titles = () => ev(`[...document.querySelectorAll('#paneSt .pkg .tabulator-header .tabulator-col')].filter(c => c.offsetParent).map(c => (c.querySelector('.pkg-h') || c).textContent.replace(/\\s+/g, ' ').replace(/\\s*[▲▼↑↓]\\s*$/, '').trim())`);
  const rowH = () => ev(`(() => { const r = [...document.querySelectorAll('#paneSt .pkg .tabulator-tableholder .tabulator-row')].filter(x => !x.classList.contains('pkg-row-full')).slice(0, 5); return r.map(x => Math.round(x.getBoundingClientRect().height)); })()`);
  let writes0 = 0;
  try {
    console.log('== SERVED: Tabulator from our own folder ==');
    await open('#st');
    await gridUp();
    await allDrawn();
    writes0 = await ev('window.__FB.writes.filter(p => !/^(history[/](lsync_state|adstoday|tasknames)$|bsrweeks[/])/.test(p)).length');   // not what the page keeps by itself on a timer, in the middle of this check: the Listing sync's record (core/auth.js), Today's list, the Action Tracker's names list, the daily BSR snapshot (30 seconds after opening)
    ok('Tabulator 6.7.1 is on the page, loaded from our own site (vendor/tabulator-6.7.1/), not from any outside address',
      await ev(`!!window.Tabulator && [...document.scripts].some(s => s.src === location.origin + '/vendor/tabulator-6.7.1/tabulator.min.js')`) && !blocked.some(u => /tabulator/i.test(u)), blocked.join(' '));
    ok('…with its look and ours (two stylesheets from the same folder and pk-grid.css)', await ev(`[...document.styleSheets].filter(s => s.href && (s.href.endsWith('/vendor/tabulator-6.7.1/tabulator.min.css') || s.href.endsWith('/pk-grid.css'))).length === 2`));
    ok('the page\'s own table is kept (hidden), the grid shows in its place, every row of the page\'s table in it',
      await ev(`(() => { const t = document.getElementById('stTable'), g = t.nextElementSibling; return t.classList.contains('pkg-src') && !t.offsetParent && g && g.classList.contains('pkg') && g.offsetParent
        && t.tBodies[0].rows.length === g.querySelectorAll('.tabulator-tableholder .tabulator-row').length; })()`));
    eq('seven columns the first time, in the agreed order: name, verdict, next step, Spend, Sales, ACoS, Orders; the rest in the Columns picker',
      await titles(), ['Search term', 'Verdict', 'Next step', 'Spend', 'Sales', 'ACoS', 'Orders']);
    ok('…and they fit the table: nothing to scroll sideways', await ev(`(() => { const h = document.querySelector('#paneSt .pkg .tabulator-tableholder'); return h.scrollWidth <= h.clientWidth + 1; })()`));
    await Hm(`(() => { pkColsSet('st', []); renderSt(); return 1; })()`);
    await gridUp();
    await sleep(400);
    eq('every column shown: the agreed order, CPC, CVR, Impressions, then the rest',
      await titles(), ['Search term', 'Verdict', 'Next step', 'Spend', 'Sales', 'ACoS', 'Orders', 'CPC', 'CVR', 'Impr.', 'Clicks', 'Path · campaign and target']);
    const h0 = await rowH();
    ok('rows 54 px', h0.length > 3 && h0.every(h => h === 54), h0.join());
    ok('the first column is frozen (it stays when the table scrolls sideways)', await ev(`document.querySelector('#paneSt .pkg .tabulator-row .tabulator-cell').classList.contains('tabulator-frozen')`));
    const tot = await Hm(`(() => { const f = pkFigs(pkSumFigs(ST_LAST)); return { sp: pkMoney(f.sp), s: pkMoney(f.s), acos: pkPct(f.acos), n: STA_ALLG.length }; })()`);
    const foot = await ev(`(() => { const f = document.querySelector('#paneSt .pkg .tabulator-footer .tabulator-row'); if (!f) return null; const cells = [...f.querySelectorAll('.tabulator-cell')].filter(c => c.offsetParent);
      return cells.map(c => c.textContent.replace(/\\s+/g, ' ').trim()); })()`);
    ok('a totals row: "Total · N search terms", and Spend, Sales, ACoS as the page works them out (ACoS from the sums)', !!foot && foot[0] === `Total · ${tot.n} search terms`
      && foot[3] === tot.sp && foot[4] === tot.s && foot[5] === tot.acos, JSON.stringify([foot, tot]));
    // scroll into the middle of the table: the header under the bar, the totals at the bottom of the screen
    await ev(`(() => { const g = document.querySelector('#paneSt .pkg'); window.scrollTo(0, window.scrollY + g.getBoundingClientRect().top + 600); })()`);
    await sleep(400);
    const pin = await ev(`(() => { const g = document.querySelector('#paneSt .pkg'), h = g.querySelector('.tabulator-header').getBoundingClientRect(), f = g.querySelector('.tabulator-footer').getBoundingClientRect(),
      bar = document.querySelector('#paneSt .sx-bar'), line = bar ? bar.getBoundingClientRect().bottom : document.querySelector('.side').getBoundingClientRect().bottom, r = g.getBoundingClientRect();
      return { gt: Math.round(r.top), gb: Math.round(r.bottom), ht: Math.round(h.top), line: Math.round(line), fb: Math.round(f.bottom), ft: Math.round(f.top), vh: innerHeight, inner: g.querySelector('.tabulator-tableholder').scrollHeight > g.querySelector('.tabulator-tableholder').clientHeight + 2 }; })()`);
    ok('scrolled into the table: the totals row stays in view at the bottom of the screen', pin.gb > pin.vh && pin.fb <= pin.vh + 1 && pin.ft >= pin.vh - 60, JSON.stringify(pin));
    ok('…the header stays pinned under the bar', pin.gt < pin.line && Math.abs(pin.ht - pin.line) <= 2, JSON.stringify(pin));
    ok('…and only the page scrolls: no scroll box inside the table', !pin.inner, JSON.stringify(pin));
    await shot('1-served-scrolled');
    // What stands above the table gets taller with no scroll (a box's second line, a message): the header and the totals follow.
    // The browser's own scroll anchoring is off for this moment, so nothing else puts them back.
    const moved = await ev(`(async () => { const R = document.documentElement, g = document.querySelector('#paneSt .pkg'), top0 = g.getBoundingClientRect().top;
      R.style.overflowAnchor = 'none';
      const d = document.createElement('div'); d.style.height = '40px'; document.getElementById('stBoxes').before(d);
      await new Promise(r => setTimeout(r, 600));
      const h = g.querySelector('.tabulator-header').getBoundingClientRect(), f = g.querySelector('.tabulator-footer').getBoundingClientRect(), bar = document.querySelector('#paneSt .sx-bar');
      const out = { by: Math.round(g.getBoundingClientRect().top - top0), ht: Math.round(h.top), line: Math.round(bar.getBoundingClientRect().bottom), fb: Math.round(f.bottom), vh: innerHeight };
      d.remove(); R.style.overflowAnchor = '';
      return out; })()`);
    ok('…and when something above the table gets taller: the header is still under the bar, the totals at the bottom of the screen',
      moved.by >= 35 && Math.abs(moved.ht - moved.line) <= 2 && Math.abs(moved.fb - moved.vh) <= 2, JSON.stringify(moved));
    await ev('window.scrollTo(0, 0)');
    // the heading leaves its pinned place on the next frame: measured before that, the press below landed on a row (seen on main too)
    await until(`window.scrollY === 0 && !document.querySelector('#paneSt .pkg .tabulator-header').classList.contains('pkg-pinned')`, 5000, 'the heading back in its own place');

    console.log('== the page\'s own controls, through the grid ==');
    // sort: a real click on the ACoS heading in the grid
    await click('#paneSt .pkg .tabulator-col .pkg-h[data-pkg="h:5"]');
    await sleep(300);
    const s1 = await Hm(`JSON.stringify(ST_SORT)`);
    ok('a click on a grid heading is the page\'s own sort (ACoS)', JSON.parse(s1).k === 'acos', s1);
    await until(`/[?&]sort=ACoS~(asc|desc)/.test(location.hash)`, 3000, 'the sort in the address').catch(() => null);
    const hash1 = await ev('location.hash');
    ok('…and the address keeps it (#st?…sort=ACoS~…)', /[?&]sort=ACoS~(asc|desc)/.test(decodeURIComponent(hash1)), hash1);
    const dir1 = /sort=ACoS~(asc|desc)/.exec(decodeURIComponent(hash1));
    ok('…the grid heading shows the page\'s arrow', /ACoS [▲▼]$/.test(await ev(`document.querySelector('#paneSt .pkg .pkg-h[data-pkg="h:5"]').textContent.trim()`)));
    // a tick
    await click('#paneSt .pkg .tabulator-tableholder input[data-sel]');
    await sleep(300);
    ok('a tick in the grid is the page\'s tick: "1 selected" and the row tinted', /^1 /.test(await ev(`document.getElementById('stSelTxt').textContent.trim()`))
      && await Hm('ST_SEL.size') === 1 && await ev(`!!document.querySelector('#paneSt .pkg .tabulator-row.pkg-sel input[data-sel]:checked')`), await ev(`document.getElementById('stSelTxt').textContent`));
    await click('#stSelClear');
    await sleep(200);
    // a group: Show paths, then "2 paths →"
    await allDrawn();
    const rows0 = await ev(GRID_ROWS);
    await click('#paneSt .pkg .tabulator-tableholder button[data-open]');
    // the grid draws as many rows as before at once (the two paths push the last two rows down) and those two in the background
    await rowsDrawn(rows0 + 2);
    const rows1 = await ev(GRID_ROWS);
    ok('"Show paths" opens the group (its paths are rows under it)', rows1 === rows0 + 2
      && await ev(`!!document.querySelector('#paneSt .pkg .tabulator-row.sta-subrow')`), `${rows0} rows before, ${rows1} after`);
    await click('#paneSt .pkg .tabulator-tableholder button.sta-paths');
    await sleep(400);
    ok('"2 paths →" opens the paths in the side panel', await ev(`!document.getElementById('pkDrawer').classList.contains('hide') && /2 paths/.test(document.getElementById('pkDrawer').textContent)`));
    await shot('2-served-panel');
    await ev(`document.getElementById('pkDrClose').click()`);
    await sleep(200);
    // the column picker
    await ev(`document.querySelector('#stCols details').open = true`);
    await click('#stCols input[data-pkcolh="Sales"]');
    await sleep(300);
    ok('the Columns picker hides the grid\'s column (and keeps it in sellora.cols.st, as before)', !(await titles()).includes('Sales')
      && JSON.parse(await ev(`localStorage.getItem('sellora.cols.st') || '[]'`)).includes('Sales'), JSON.stringify(await titles()));
    ok('…the name and the next step cannot be hidden (not in the picker)', await ev(`!document.querySelector('#stCols input[data-pkcolh="Search term"], #stCols input[data-pkcolh="Next step"]')`));
    await ev(`document.querySelector('#stCols details').open = true`);
    await click('#stCols [data-pkcolall]');
    await sleep(300);
    ok('…"Show every column" brings it back', (await titles()).includes('Sales'));
    // one height on these pages: no rows switch in the ⋯ menu
    await ev('window.scrollTo(0, 0)');   // the bar stands still while the menu is open: a click scrolls to its target, and the header grows again near the top
    await sleep(400);
    await click('#paneSt .sx-more-btn');
    ok('no rows switch in the ⋯ menu: one height, 54 px', await ev(`![...document.querySelectorAll('#paneSt [data-pkgrows]')].some(e => e.getClientRects().length)`) && (await rowH()).every(h => h === 54), (await rowH()).join());
    await click('#paneSt .sx-more-btn');

    console.log('== a link with the sort opens the page sorted ==');
    const want = dir1 && dir1[1] === 'asc' ? 'desc' : 'asc';
    await open(`#st?brand=SP&sort=ACoS~${want}`);
    await gridUp();
    await sleep(600);
    const s2 = JSON.parse(await Hm(`JSON.stringify(ST_SORT)`));
    ok(`#st?…&sort=ACoS~${want}: the page opens sorted by ACoS, ${want === 'asc' ? 'ascending' : 'descending'}`, s2.k === 'acos' && s2.d === (want === 'asc' ? 1 : -1), JSON.stringify(s2));
    ok('…and the address still says so', decodeURIComponent(await ev('location.hash')).includes('sort=ACoS~' + want), await ev('location.hash'));

    ok('no error on the page', !errs.length, errs.join(' | '));
    ok('nothing saved: no write to Firebase, no POST to the backend', (await ev('window.__FB.writes.filter(p => !/^(history[/](lsync_state|adstoday|tasknames)$|bsrweeks[/])/.test(p)).length')) === writes0 && !LOG.some(l => l.method === 'POST'), JSON.stringify(LOG.filter(l => l.method === 'POST').slice(0, 3)));

    console.log('== BLOCKED: the library cannot load ==');
    await send('Network.enable');
    await send('Network.setBlockedURLs', { urls: ['*tabulator*', '*pk-grid.css*'] });
    await open('#st');
    await sleep(1500);
    const own = await ev(`(() => { const t = document.getElementById('stTable'); return { shown: !!t.offsetParent && !t.classList.contains('pkg-src'), rows: t.tBodies[0] ? t.tBodies[0].rows.length : 0,
      grid: !!document.querySelector('#paneSt .pkg .tabulator-row'), lib: !!window.Tabulator, h: Math.round(t.getBoundingClientRect().height) }; })()`);
    ok('the page\'s own table shows, filled (nothing blank), with no grid', own.shown && own.rows > 50 && !own.grid && !own.lib && own.h > 500, JSON.stringify(own));
    await shot('4-blocked');
    await send('Network.setBlockedURLs', { urls: [] });
  } catch (e) {
    ok('the run finished', false, e && e.stack);
  } finally {
    H.stop();
  }
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
