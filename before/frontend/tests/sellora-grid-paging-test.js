/* OUR OWN TEST (never touched by the sync): the big tables drawn a page at a time (src/app/core/grid.js, PAGING, 17 Dec 2026),
 * over the real files, without a browser. The real-browser half (a 1,000-row Search Term Analysis, scrolled, ticked, paged) is
 * tests/sellora-grid-paging-chrome-test.js.
 *   node tests/sellora-grid-paging-test.js
 * Covers:
 *   1. the look has no :has() rule left (each one made Chrome check the whole page again for every row Tabulator measured);
 *      grid.js marks the same cells instead (pkg-sorts, pkg-ctl, pkg-ctlbox, pkg-two) and pk-grid.css styles those marks;
 *   2. how many rows are drawn (pkGridNeed): one page (25 rows) at least, the rows down to the bottom of the screen when the
 *      table is scrolled into, plus the pages ahead, never more than the page has;
 *   3. the plan in the code: the first draw gets only those rows, the next two pages come in the background (an idle moment),
 *      later pages on scroll, one page per step; a redraw never shortens the rows already drawn, and the table's place is held
 *      while Tabulator refills it (no jump to the top); the totals stay the page's own. */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + String(typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 400) : '')); } };
const eq = (name, got, want) => ok(name, JSON.stringify(got) === JSON.stringify(want), 'got ' + JSON.stringify(got) + ', want ' + JSON.stringify(want));
const FRONT = path.join(__dirname, '..'), APP = path.join(FRONT, 'src', 'app');
const read = f => fs.readFileSync(f, 'utf8');
const GRID = read(path.join(APP, 'core', 'grid.js')), KIT = read(path.join(APP, 'core', 'page-kit.js'));
const CSS = read(path.join(FRONT, 'public', 'pk-grid.css'));

console.log('== 1. no :has() in the grid\'s look; grid.js marks the cells instead ==');
{
  const rules = CSS.replace(/\/\*[\s\S]*?\*\//g, '');
  ok('pk-grid.css has no :has() rule (comments aside)', !/:has\(/.test(rules), (rules.match(/[^\n]*:has\([^\n]*/) || [''])[0]);
  ok('…a sortable heading gets a pointer by its mark (.pkg-h.pkg-sorts)', /\.pkg \.pkg-h\.pkg-sorts[^{]*\{[^}]*cursor: pointer/.test(rules));
  ok('…a part holding a button, a choice or a tick box shows whole (.pkg-ctl, .pkg-ctlbox: flex none, nothing cut)',
    /\.pkg \.pkg-c > :where\(\.pkg-ctl, \.pkg-ctlbox\) \{ flex: none; overflow: visible; \}/.test(rules));
  ok('…a part holding a button or a choice lines them up (.pkg-ctlbox: inline-flex)', /\.pkg \.pkg-c > :where\(\.pkg-ctlbox\) \{ display: inline-flex;/.test(rules));
  ok('…with the weight the :has() rules had (:where adds none), after the rule for every part, before the first column\'s',
    rules.indexOf(':where(.pkg-ctl, .pkg-ctlbox)') > rules.indexOf('.pkg .pkg-c > * {') && rules.indexOf(':where(.pkg-ctl, .pkg-ctlbox)') < rules.indexOf('.pkg .pkg-first .pkg-c > :is(div, span)'));
  ok('…a name with a small line under it and a button (Inventory Guard): two lines, the button on the right (.pkg-two)',
    /\.pkg \.pkg-first \.pkg-c\.pkg-two \{ display: block; position: relative; padding-right: 64px; \}/.test(rules)
    && /\.pkg \.pkg-first \.pkg-c\.pkg-two > button \{ position: absolute;/.test(rules));
  ok('grid.js sets each mark: pkg-sorts on a sortable heading, pkg-two on a cell with a small line, pkg-ctlbox / pkg-ctl on its parts',
    /class="pkg-h\$\{pkgSorts\(c\) \? ' pkg-sorts' : ''\}"/.test(GRID) && /k\.tagName === 'SMALL'\) \? ' pkg-two' : ''/.test(GRID)
    && /k\.querySelector\('button,select'\) \? 'pkg-ctlbox' : k\.querySelector\('input'\) \? 'pkg-ctl'/.test(GRID));
  ok('…the marks are classes only, on a copy of the cell: the page\'s own table is never changed (its clicks still map by place)',
    /const c = el\.cloneNode\(true\);/.test(GRID) && /k\.classList\.add\(marks\[i\]\)/.test(GRID) && /return c\.innerHTML;/.test(GRID));
}

/* The kit and the grid in one sandbox (no browser: the grid itself stays off). */
function sandbox() {
  const store = {};
  const ctx = {
    console, Intl, Math, JSON, Number, String, Object, Array, Set, Map, Promise, RegExp, Date, isFinite, isNaN, URLSearchParams, encodeURIComponent, decodeURIComponent,
    localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } },
    location: { hash: '', pathname: '/', search: '', href: 'http://x/' }, history: { state: null, replaceState() {} }, $: () => null, setTimeout: () => 0,
  };
  vm.createContext(ctx);
  vm.runInContext(KIT + '\n' + GRID + '\n;var __TAB = "";', ctx, { filename: 'kit+grid.js' });
  ctx.run = c => vm.runInContext(c, ctx);
  return ctx;
}

console.log('\n== 2. how many rows are drawn (pkGridNeed) ==');
{
  const X = sandbox();
  eq('a page is 25 rows (about one screen); 2 pages are kept ready ahead', X.run('[PKG_PAGE, PKG_AHEAD]'), [25, 2]);
  const need = (top, vh, rowH, total, ahead) => X.pkGridNeed(top, vh, rowH, total, ahead);
  eq('the table opens 200 px down a 900 px screen (20 rows fit): the first page, 25 rows', need(200, 900, 36, 100, 0), 25);
  eq('…with the next two pages: 75', need(200, 900, 36, 100, 2), 75);
  eq('…a table of 10 rows: all 10, never more than there are', [need(200, 900, 36, 10, 0), need(200, 900, 36, 10, 2)], [10, 10]);
  eq('the table starts below the screen: still one page first', need(1200, 900, 36, 500, 0), 25);
  eq('scrolled 3,000 px into the table: every row down to the bottom of the screen (109), then two pages ahead (159)',
    [need(-3000, 900, 36, 500, 0), need(-3000, 900, 36, 500, 2)], [109, 159]);
  eq('…the same rows in comfortable mode (40 px): 98, then 148', [need(-3000, 900, 40, 500, 0), need(-3000, 900, 40, 500, 2)], [98, 148]);
  eq('…past the end of a 120-row page: all 120', need(-6000, 900, 36, 120, 2), 120);
  eq('a tall screen (1,600 px), the table 100 px down: the rows that fill it (42), then two pages ahead (92)', [need(100, 1600, 36, 500, 0), need(100, 1600, 36, 500, 2)], [42, 92]);
  eq('nothing to draw: 0', need(200, 900, 36, 0, 2), 0);
}

console.log('\n== 3. the plan in the code ==');
{
  const sync = GRID.slice(GRID.indexOf('function pkgSync('), GRID.indexOf('function pkgSortSave('));
  ok('a new grid is built with only the first page (the rows down to the bottom of the screen), not all the rows',
    /G\.all = read\.data;\s*G\.shown = pkgNeedNow\(G, 0\);[^\n]*\n\s*G\.data = G\.all\.slice\(0, G\.shown\);/.test(sync) && /data: G\.data, columns/.test(GRID));
  ok('…the next pages come after it is on screen, in the background (pkgMoreSoon in tableBuilt)', /tab\.redraw\(true\);\s*pkgFree\(G\);\s*pkgAfter\(G\);\s*pkgMoreSoon\(G\);/.test(sync));
  ok('a redraw of the page\'s table keeps the rows already drawn (a tick never shortens the table under the person)',
    /G\.shown = Math\.min\(G\.all\.length, Math\.max\(G\.shown \|\| 0, pkgNeedNow\(G, 0\)\)\);/.test(sync));
  ok('the table\'s place is held while Tabulator empties and refills it (a redraw, a rebuild, rows added), then freed: the screen never jumps',
    /pkgHold\(G\);\s*tab\.replaceData\(G\.data\)\.then\(\(\) => \{ pkgFree\(G\);/.test(sync) && /if \(G\.tab\) \{ pkgHold\(G\); try \{ G\.tab\.destroy\(\);/.test(sync)
    && /pkgHold\(G\);\s*tab\.addData\(add, false\)\.then\(\(\) => \{ G\.adding = false; pkgFree\(G\);/.test(GRID) && /function pkgShowOwn\(G\) \{\s*pkgFree\(G\);/.test(GRID));
  const more = GRID.slice(GRID.indexOf('function pkgMore('), GRID.indexOf('function pkgMoreSoon('));
  ok('later pages: only while the screen is within the two pages ahead of the last row drawn', /const ahead = pkgNeedNow\(G, PKG_AHEAD\);\s*if \(ahead <= G\.shown\) return;/.test(more));
  ok('…one page per step (each in its own moment), or every row down to the screen when it is already past them',
    /Math\.max\(Math\.min\(ahead, G\.shown \+ PKG_PAGE\), pkgNeedNow\(G, 0\)\)/.test(more));
  ok('…added below the rows drawn (addData), never a redraw of the whole table', /tab\.addData\(add, false\)/.test(more) && !/replaceData|setData/.test(more));
  ok('…not while the grid is hidden (another screen, the library not loaded, the page\'s own table shown)', /G\.host\.classList\.contains\('hide'\) \|\| !G\.host\.offsetParent/.test(more) && /!G\.built \|\| G\.dead/.test(more));
  const soon = GRID.slice(GRID.indexOf('function pkgMoreSoon('), GRID.indexOf('/* ---------- the grid ---------- */'));
  ok('the background is an idle moment (half a second at most), once per grid at a time', /requestIdleCallback\(go, \{ timeout: 500 \}\)/.test(soon) && /if \(G\.moreT\) return;/.test(soon));
  const pin = GRID.slice(GRID.indexOf('function pkGridPin('), GRID.indexOf('const pkgPinSoon'));
  ok('scrolling asks for the next page (from the scroll handler, never in the same moment as a draw)', /if \(G\.all && G\.shown < G\.all\.length\) pkgMoreSoon\(G\);/.test(pin));
  ok('the totals row is still the page\'s figure for every row after its filters (o.totals / the page\'s Total row), not the rows drawn',
    /const figs = pkGridTotals\(heads, G\.o\.totals\);/.test(sync) && /col\.bottomCalc = \(\) => \(G\.tot && G\.tot\[ci\] != null \? G\.tot\[ci\] : ''\)/.test(GRID));
  ok('nothing is read from the backend for it: grid.js makes no backend call', !/baCall|baCache|fetch\(|callApi/.test(GRID));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
