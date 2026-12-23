/* OUR OWN TEST (never touched by the sync): the big tables drawn a page at a time (src/app/core/grid.js, PAGING, 17 Dec 2026),
 * in headless Chrome, on the shared ads stand-ins (tests/sellora-ads-harness.js, used as it is) with 1,200 more made-up search
 * terms added in THIS process only (600 a brand), so Search Term Analysis has 1,2xx terms and, at 100 rows a page (picked here; a page starts
 * with 25 since 22 Dec 2026: tests/sellora-ads-speed-chrome-test.js), 13 pages of its own.
 * The rule checked: the first page of rows (25, about one screen) as the table opens, the next two pages in the background,
 * any later page only when the person scrolls to it; the totals row always the page's figure for every term.
 *   OPEN    the grid is built with the first page only while the page's own table holds its 100 rows; then 75 (the next two
 *           pages) without a scroll, and no more until one; the grid's rows are the page's first rows, in its order;
 *   TOTALS  the totals row = the page's own sums over all 1,2xx terms (not the rows drawn), the same before and after scrolling;
 *   SCROLL  scrolling to the last row drawn draws the rest of the page, each row the page's own, in its order;
 *   TICK    ticking a row below the first page ticks the page's own row; the table is not shortened and does not jump;
 *   PAGES   the page's own Next: page 2's rows, its first row first; 250 a page (the page's own choice): all 250 once scrolled to;
 *   LOOK    the marks that replace :has() are on the cells (a button beside a name shows whole, sortable headings);
 *   no error on the page.
 * Without Chrome (or a Node without WebSocket): SKIP, exit 0 — except in CI (CI=true), where it is required.
 *   node tests/sellora-grid-paging-chrome-test.js */
'use strict';
const { canRun, start, sleep, CACHE } = require('./sellora-ads-harness.js');

let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + String(typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 400) : '')); } };

const why = canRun();
if (why) {
  if (process.env.CI) { console.log('  FAIL the real-browser check cannot run: ' + why + ' — it is required in CI'); console.log('\n0 passed, 1 failed'); process.exit(1); }
  console.log('  SKIP the real-browser check: ' + why);
  console.log('\n0 passed, 0 failed (skipped)');
  process.exit(0);
}

// 600 more search terms a brand, each its own term (so each is one row of All terms), with spend falling as i grows.
const MORE = 600;
for (const b of ['SP', 'CPC']) {
  const d = CACHE.stSettled.d[b], base = d.rows.slice();
  for (let i = 0; i < MORE; i++) {
    const r = base[i % base.length];
    d.rows.push(Object.assign({}, r, { t: `made up term ${b.toLowerCase()} ${String(i).padStart(3, '0')}`, c: 4 + (i % 30), sp: Math.round((60 - i * 0.09) * 100) / 100, o: i % 9 === 0 ? 1 : 0, s: i % 9 === 0 ? 24 : 0, i: 80 + (i % 400) }));
  }
}

// The grid of Search Term Analysis and the page's own table, read together.
const STATE = `(() => {
  const t = document.getElementById('stTable'), g = t && t.nextElementSibling && t.nextElementSibling.classList.contains('pkg') ? t.nextElementSibling : null;
  const own = t && t.tBodies[0] ? [...t.tBodies[0].rows].filter(r => !r.classList.contains('tot')) : [];
  const gr = g ? [...g.querySelectorAll('.tabulator-tableholder .tabulator-row')] : [];
  const name = el => { const c = el && (el.querySelector('.sta-term') || el.cells && el.cells[0] || el.querySelector('.tabulator-cell .sta-term')); return c ? c.textContent.replace(/[▸▾]/g, '').replace(/\\s+/g, ' ').trim() : ''; };
  return { own: own.length, grid: !!(g && g.offsetParent && !g.classList.contains('pkg-wait')), rows: gr.length, scrollY: Math.round(window.scrollY),
    ownNames: own.map(name), gridNames: gr.map(name), foot: (document.getElementById('stFoot') || { textContent: '' }).textContent.replace(/\\s+/g, ' ').trim(),
    tot: g ? (g.querySelector('.tabulator-footer .tabulator-row') || { textContent: '' }).textContent.replace(/\\s+/g, ' ').trim() : '' };
})()`;

let H = null;
(async () => {
  H = await start();
  const st = () => H.ev(STATE);
  const waitRows = async (test, ms) => { const t0 = Date.now(); let s; while (Date.now() - t0 < (ms || 8000)) { s = await st(); if (test(s)) return s; await sleep(100); } return s; };
  const same = (s, n) => s.gridNames.slice(0, n).every((x, i) => x === s.ownNames[i]);

  console.log('== OPEN: the first page at once, the next two in the background ==');
  await H.send('Page.navigate', { url: H.BASE + '/#dash' });
  await H.signedIn();
  // What the grid is handed when it is built (the first draw), and when rows are added after it.
  await H.Hm(`(() => { window.__PG = { built: [], added: [] }; const f = pkgOptions; pkgOptions = function (...a) { const o = f.apply(this, a); window.__PG.built.push(o.data.length); return o; };
    const m = pkgMore; pkgMore = function (G) { const n = G.shown; const r = m.apply(this, arguments); if (G.shown !== n) window.__PG.added.push([n, G.shown]); return r; }; return 1; })()`);
  await H.ev(`(() => { const z = document.getElementById('stSize'); z.value = '100'; z.dispatchEvent(new Event('change', { bubbles: true })); })()`);   // 100 a page, as a person picks it
  await H.ev(`localStorage.setItem('sellora.cols.st', '[]')`);   // every column, the Path one too
  const t0 = Date.now();
  await H.ev(`location.hash = '#st'`);
  let s = await waitRows(x => x.grid && x.rows > 0, 60000);
  const firstMs = Date.now() - t0;
  const pg = JSON.parse(await H.ev('JSON.stringify(window.__PG)'));
  ok('the page\'s own table holds its 100 rows (its own page of 100)', s.own === 100, s.own);
  ok(`the grid is built with the first page only: 25 rows, not 100 (on screen after ${firstMs} ms)`, pg.built[0] === 25, pg.built);
  s = await waitRows(x => x.rows >= 75, 8000);
  ok('then the next two pages in the background, without a scroll: 75 rows', s.rows === 75, s.rows);
  await sleep(1500);
  s = await st();
  ok('…and no more until the person scrolls', s.rows === 75, s.rows);
  ok('…added one page at a time (25 → 50 → 75)', JSON.stringify(JSON.parse(await H.ev('JSON.stringify(window.__PG.added)')).slice(0, 2)) === '[[25,50],[50,75]]', await H.ev('JSON.stringify(window.__PG.added)'));
  ok('the grid\'s rows are the page\'s own first 75 rows, in its order', same(s, 75) && s.gridNames[0] && s.gridNames[0] === s.ownNames[0], [s.gridNames.slice(0, 3), s.ownNames.slice(0, 3)]);

  console.log('\n== TOTALS: the page\'s own figure for every term ==');
  const want = await H.Hm(`(() => { const t = staGridTot(); return { n: t.n, sp: pkMoney(t.sp), s: pkMoney(t.s), what: t.what }; })()`);
  const tot0 = s.tot;
  ok(`the totals row counts every term (${want.n} ${want.what}), not the 75 drawn`, want.n > 1200 && tot0.includes(`· ${want.n.toLocaleString('en-US')} ${want.what}`), [tot0, want]);
  ok('…its Spend and Sales are the page\'s sums over all of them', tot0.includes(want.sp) && tot0.includes(want.s), [tot0, want]);

  console.log('\n== SCROLL: the rest of the page when the person reaches it ==');
  await H.ev(`(() => { const r = document.querySelectorAll('#paneSt .pkg .tabulator-tableholder .tabulator-row'); r[r.length - 1].scrollIntoView({ block: 'end' }); })()`);
  s = await waitRows(x => x.rows >= 100, 8000);
  ok('scrolled to the last row drawn: the rest of the page is drawn (100 rows)', s.rows === 100, s.rows);
  ok('…each the page\'s own row, in its order', same(s, 100), s.gridNames.findIndex((x, i) => x !== s.ownNames[i]));
  ok('…the totals row is unchanged (the same figure for every term)', s.tot === tot0, [s.tot, tot0]);

  console.log('\n== TICK: a row below the first page ==');
  // the first row past the first two pages that has a tick box (a term with something to act on)
  const ti = await H.ev(`(() => { const rs = [...document.querySelectorAll('#paneSt .pkg .tabulator-tableholder .tabulator-row')]; const i = rs.findIndex((r, k) => k >= 50 && r.querySelector('input[type=checkbox]'));
    if (i < 0) return -1; rs[i].scrollIntoView({ block: 'center' }); rs[i].querySelector('input[type=checkbox]').setAttribute('data-pgt', '1'); return i; })()`);
  ok('a row past the first two pages has a tick box', ti >= 50, ti);
  await sleep(300);
  const y0 = (await st()).scrollY;
  await H.click('[data-pgt="1"]');
  await sleep(600);
  s = await st();
  const ownTicked = await H.ev(`(() => { const r = document.getElementById('stTable').tBodies[0].rows[${ti}]; const b = r && r.querySelector('input[type=checkbox]'); return !!(b && b.checked); })()`);
  const gridTicked = await H.ev(`document.querySelectorAll('#paneSt .pkg .tabulator-tableholder .tabulator-row')[${ti}].classList.contains('pkg-sel')`);
  ok(`the page's own row ${ti + 1} is ticked (its own handler ran)`, ownTicked);
  ok(`…the grid shows row ${ti + 1} ticked`, gridTicked);
  ok('…the table is not shortened: still 100 rows', s.rows === 100, s.rows);
  ok('…and the screen does not jump (it went back to the top before: the table emptied for a moment while redrawn)', Math.abs(s.scrollY - y0) <= 4, [y0, s.scrollY]);

  console.log('\n== PAGES: the page\'s own pager ==');
  await H.click('#stFoot [data-pg="next"]');
  s = await waitRows(x => /Page 2 of/.test(x.foot) && x.rows > 0 && x.gridNames[0] === x.ownNames[0], 8000);
  ok('Next: the page says page 2 and the grid shows page 2\'s rows, its first row first', /Page 2 of/.test(s.foot) && s.gridNames[0] === s.ownNames[0] && s.ownNames[0] !== tot0, [s.foot.slice(0, 60), s.gridNames[0], s.ownNames[0]]);
  ok('…every row drawn is page 2\'s own, in its order', same(s, s.rows), s.rows);
  await H.ev(`window.scrollTo(0, document.body.scrollHeight)`);
  s = await waitRows(x => x.rows >= 100, 8000);
  ok('…scrolled to the end: all 100 of page 2', s.rows === 100 && same(s, 100), s.rows);
  await H.ev(`(() => { const z = document.getElementById('stSize'); z.value = '250'; z.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await sleep(500);
  for (let i = 0; i < 12; i++) { await H.ev(`window.scrollTo(0, document.body.scrollHeight)`); await sleep(350); }
  s = await waitRows(x => x.own === 250 && x.rows >= 250, 10000);
  ok('250 a page (the page\'s own choice): all 250 drawn once scrolled to, each the page\'s own', s.own === 250 && s.rows === 250 && same(s, 250), [s.own, s.rows]);
  ok('…the totals row still counts every term', s.tot.includes(`· ${want.n.toLocaleString('en-US')} ${want.what}`), s.tot);

  console.log('\n== LOOK: the marks in place of :has() ==');
  const look = await H.ev(`(() => { const g = document.querySelector('#paneSt .pkg'); const box = g.querySelector('.tabulator-tableholder .tabulator-cell:not(.pkg-first) .pkg-c > .pkg-ctlbox'); const btn = box && box.querySelector('button');
    return { boxes: g.querySelectorAll('.pkg-c > .pkg-ctlbox').length, flex: box ? getComputedStyle(box).flexShrink + ' ' + getComputedStyle(box).display : '', btnW: btn ? Math.round(btn.getBoundingClientRect().width) : -1,
      sorts: [...g.querySelectorAll('.pkg-h.pkg-sorts')].map(e => e.textContent.replace(/[▲▼↑↓]/g, '').trim()), cur: (() => { const h = g.querySelector('.pkg-h.pkg-sorts'); return h ? getComputedStyle(h).cursor : ''; })() }; })()`);
  ok('a part of a cell holding a button (the Path cell\'s "paths →", a copy button) is marked pkg-ctlbox: shown whole, in a line (flex none, inline-flex)', look.boxes > 0 && /^0 (inline-)?flex$/.test(look.flex), look);   // a flex item's inline-flex counts as flex
  ok('…its button is not squeezed away', look.btnW > 8, look.btnW);
  ok('sortable headings are marked (Spend among them) and show a pointer', look.sorts.some(x => /^Spend/.test(x)) && look.cur === 'pointer', look);
  ok('no error on the page', !H.errs.length, H.errs.join(' | '));
})().catch(e => { fail++; console.log('  FAIL the check stopped: ' + (e && e.stack || e)); }).finally(() => {
  if (H) H.stop();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
});
