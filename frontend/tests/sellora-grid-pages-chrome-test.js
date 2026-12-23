/* OUR OWN TEST (never touched by the sync): every Advertising page's table drawn with Tabulator (src/app/core/grid.js, UI 3),
 * in headless Chrome, on the shared ads stand-ins (tests/sellora-ads-harness.js, used as it is: made-up caches for both
 * brands, read by the pages' own loaders). Nothing is clicked that saves. tests/sellora-grid-chrome-test.js checks the grid's
 * controls in depth on Search Term Analysis; this one goes over every page:
 *   SERVED: each page's framed table (Overview has none since 23 Dec 2026: its side-by-side table is nine lines; Search Term Analysis, N-Gram, Placement, Inventory Guard,
 *     Deal Calendar, PPC History, Dayparting's proposals) is hidden and the grid shows every one of its rows, 36 px high, its
 *     first column frozen; a table the page has not drawn (no data for it in the stand-ins) is listed, not failed;
 *     Placement's totals row = its campaigns added up; no error on any page.
 *   BLOCKED: the library cannot load: every page shows its own table, filled, nothing blank.
 * Without Chrome (or a Node without WebSocket): SKIP, exit 0 — except in CI (CI=true), where it is required.
 * Screenshots: ADS_SHOTS=<dir> (the harness's).
 *   node tests/sellora-grid-pages-chrome-test.js */
'use strict';
const { canRun, start, sleep } = require('./sellora-ads-harness.js');

let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + String(extra).slice(0, 400) : '')); } };

const why = canRun();
if (why) {
  if (process.env.CI) { console.log('  FAIL the real-browser check cannot run: ' + why + ' — it is required in CI'); console.log('\n0 passed, 1 failed'); process.exit(1); }
  console.log('  SKIP the real-browser check: ' + why);
  console.log('\n0 passed, 0 failed (skipped)');
  process.exit(0);
}

// [tab, the framed tables' ids (a prefix: Inventory Guard draws igTable, or igTableSP and igTableCPC for both brands)]
const PAGES = [['st', ['stTable']], ['ngram', ['ngTable']], ['plc', ['plxTable']], ['invguard', ['igTable']],
  ['deals', ['dHdaTable', 'dDoneTable']], ['ppch', ['ppchTable']], ['daypart', ['dpPropTable']]];
// Each framed table of the page on screen: shown or not, its rows, and the grid beside it.
const STATE = ids => `(() => [...document.querySelectorAll('table')].filter(t => ${JSON.stringify(ids)}.some(i => t.id.startsWith(i)) && t.closest('[id^="pane"]:not(.hide)')).map(t => {
  const g = t.nextElementSibling && t.nextElementSibling.classList.contains('pkg') ? t.nextElementSibling : null, rows = t.tBodies[0] ? t.tBodies[0].rows.length : 0;
  const gr = g ? [...g.querySelectorAll('.tabulator-tableholder .tabulator-row')] : [];
  return { id: t.id, hidden: t.classList.contains('pkg-src') && !t.offsetParent, own: !!t.offsetParent, rows, heads: t.tHead ? t.tHead.rows.length : 0,
    grid: !!(g && g.offsetParent && !g.classList.contains('pkg-wait')), grows: gr.length,
    h: [...new Set(gr.filter(r => !r.classList.contains('pkg-row-full')).slice(0, 6).map(r => Math.round(r.getBoundingClientRect().height)))],
    frozen: !!(g && g.querySelector('.tabulator-row .tabulator-cell.tabulator-frozen')), foot: g ? (g.querySelector('.tabulator-footer .tabulator-row') || { textContent: '' }).textContent.replace(/\\s+/g, ' ').trim() : '' };
}))()`;

let H = null;
(async () => {
  H = await start();
  const { send, ev, Hm, open, shot, errs } = H;
  const drawn = [], empty = [];
  try {
    console.log('== SERVED: every page\'s table in the grid ==');
    for (const [tab, ids] of PAGES) {
      await open(tab, 8000);
      await sleep(900);
      const list = await ev(STATE(ids));
      const have = list.filter(x => x.heads && x.rows > 0);
      if (!have.length) { empty.push(tab); continue; }
      have.forEach(x => {
        drawn.push(x.id);
        ok(`${tab} · ${x.id}: the page's table hidden, the grid in its place with all ${x.rows} rows, 36 px (a lone message row spans the width), first column frozen`,
          x.hidden && x.grid && x.grows === x.rows && (x.h.length === 1 ? x.h[0] === 36 : !x.h.length) && x.frozen, JSON.stringify(x));
      });
      if (tab === 'plc' && have.some(x => x.id === 'plxTable')) {
        const want = await Hm(`(() => { const c = (PLX_LAST && PLX_LAST.sorted) || []; return 'Total · ' + c.length + ' campaign' + (c.length === 1 ? '' : 's') + '|' + pkMoney(c.reduce((a, x) => a + (x.sp || 0), 0)); })()`);
        const foot = have.find(x => x.id === 'plxTable').foot;
        ok('Placement: the totals row = its campaigns added up (count and spend)', foot.startsWith(want.split('|')[0]) && foot.includes(want.split('|')[1]), foot + ' vs ' + want);
      }
      await shot('grid-' + tab);
    }
    console.log('  (tables drawn: ' + drawn.join(', ') + (empty.length ? '; no table drawn from the stand-ins on: ' + empty.join(', ') : '') + ')');
    ok('the grid drew the tables of at least five pages (Overview, Search Term Analysis, N-Gram, Placement, PPC History with these stand-ins)', new Set(drawn.map(id => PAGES.find(p => p[1].some(i => id.startsWith(i)))[0])).size >= 5, drawn.join());
    ok('no error on any page', !errs.length, errs.join(' | '));

    console.log('== BLOCKED: every page shows its own table ==');
    await send('Network.enable');
    await send('Network.setBlockedURLs', { urls: ['*tabulator*', '*pk-grid.css*'] });
    await send('Page.navigate', { url: 'about:blank' });
    await sleep(200);
    for (const [tab, ids] of PAGES) {
      await open(tab, 8000);
      await sleep(600);
      const list = (await ev(STATE(ids))).filter(x => x.heads && x.rows > 0);
      list.forEach(x => ok(`${tab} · ${x.id}: its own table shows, filled (${x.rows} rows), no grid`, x.own && !x.hidden && !x.grid, JSON.stringify(x)));
    }
    ok('…and the library was never there', await ev('!window.Tabulator'));
    await send('Network.setBlockedURLs', { urls: [] });
  } catch (e) {
    ok('the run finished', false, e && e.stack);
  } finally {
    H.stop();
  }
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
