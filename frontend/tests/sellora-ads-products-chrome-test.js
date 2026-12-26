/* OUR OWN TEST (never touched by the sync): Product Performance fits its window (22 Dec 2026, Palak ma'am's comments), in a real browser
 * (headless Chrome). The stand-ins are in tests/sellora-ads-harness.js: the page as the Sellora build makes it (the PPC layout on)
 * WITHOUT the backend switch, on 127.0.0.1, with a stand-in backend and an in-memory Firebase; every outside address is blocked and
 * nothing is clicked that saves. The made-up catalogue is made bigger here: 44 families of 2 to 12 sizes, long titles, five-figure sales.
 * What it checks, at 1920, 1440, 1280, 1100, 820 and 390 px:
 *   - NOTHING SCROLLS SIDEWAYS: not the table (each ready-made set of columns, every column at once, by child ASIN, with a parent's sizes
 *     and "Why did it move?" open, Columns by date), not "What moved", not the page; no figure is cut off in its cell;
 *   - the six main figures are all on view from 1100 px up; when the columns picked do not fit, ‹ › over the table show the others,
 *     and going through them shows every one;
 *   - the product is one narrow column (about 250 px; it was 781), the long title behind the picture;
 *   - the dates in words and the six boxes stand right under the bar with the dates, six in a row, three, or two;
 *   - the All products row is the only row of totals; the dates are written again under the table;
 *   - the category comes from the listing cache, and is there at once on the next visit;
 *   - the switch Category | Sub-category stands right over the names at every width, in both views; a press changes the rows at once and the
 *     next visit keeps it; the pencil beside a sub-category covers no letter and opens Listing Audit's own name window;
 *   - the off switch ('sellora.layout' = 'classic') draws the same table with nothing cut off either.
 * Without Chrome (or a Node without WebSocket): SKIP, exit 0 — except in CI (CI=true), where it is required.
 * Screenshots: ADS_SHOTS=<dir>, else <OS temp>/sellora-ads-chrome.
 *   node tests/sellora-ads-products-chrome-test.js */
'use strict';
const { canRun, start, sleep, add, CACHE, TODAY, WEEKS } = require('./sellora-ads-harness.js');

let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 900) : '')); } };

const why = canRun();
if (why) {
  if (process.env.CI) { console.log('  FAIL the real-browser check cannot run: ' + why + ' — it is required in CI'); console.log('\n0 passed, 1 failed'); process.exit(1); }
  console.log('  SKIP the real-browser check: ' + why);
  console.log('\n0 passed, 0 failed (skipped)');
  process.exit(0);
}

/* ---------------- a bigger made-up catalogue ---------------- */
const J = JSON.stringify, r2 = v => Math.round(v * 100) / 100, pad3 = n => String(n).padStart(3, '0');
const TYPES = [['TABLE_RUNNER', 'table runner, 14 x 72 in'], ['TABLECLOTH', 'rectangle tablecloth, 60 x 120 in'], ['NAPKIN', 'dinner napkins, set of 12'], ['PLACEMAT', 'placemats, set of 6'], ['PILLOW_COVER', 'throw pillow cover, 18 x 18 in'], ['KITCHEN_TOWEL', 'kitchen towels, pack of 4']];
const COLOURS = ['navy', 'olive', 'natural', 'burgundy', 'sage', 'black', 'white', 'rust', 'grey', 'blush', 'teal', 'mustard'];
const FAMS = Array.from({ length: 44 }, (_, i) => {
  const b = i % 3 === 2 ? 'CPC' : 'SP', [pt, name] = TYPES[i % TYPES.length], par = `B0PAR${b === 'SP' ? 'R' : 'C'}F${pad3(i)}`;
  const day = 9000 / (1 + i * 0.8), share = i % 5 === 4 ? 0 : 0.06 + (i % 7) * 0.035;   // sales a day; the ad spend's part of them
  return { b, pt, par, n: 2 + (i * 5) % 11, day, share, title: `Made-up cotton ${name}, machine washable, for the dining room, the kitchen and parties, style ${i + 1}`, falls: i % 6 === 3 };
});
const KIDS = FAMS.flatMap((f, i) => Array.from({ length: f.n }, (_, k) => ({ f, b: f.b, a: `B0K${pad3(i)}${pad3(k)}X`, sku: `${f.b}-${f.pt.slice(0, 4)}-${pad3(i)}-${COLOURS[k % 12].toUpperCase()}-${k + 1}`, w: 2 * (f.n - k) / (f.n * (f.n + 1)), title: `${f.title}, ${COLOURS[k % 12]}` })));
const DAYS45 = Array.from({ length: 45 }, (_, i) => add(TODAY, i - 45));
const wave = (d, k) => 0.9 + ((Number(d.replace(/-/g, '')) * 7 + k * 13) % 21) / 100;
const by = fn => { const o = { SP: {}, CPC: {} }; KIDS.forEach((k, i) => { o[k.b][k.a] = fn(k, i); }); return o; };
const sales = (k, d, i) => k.f.day * k.w * wave(d, i) * (k.f.falls && d >= add(TODAY, -8) ? 0.5 : 1);
const adSales = (k, s) => (k.f.share ? s * (0.24 + (k.f.day * 7 % 9) * 0.05) : 0);   // the sales with an ad click: none without spend
const NOW = CACHE.weekly.at;
CACHE.weekly = { at: NOW, check: { bad: [] }, rows: by((k, i) => Object.fromEntries(WEEKS.filter(w => w < TODAY).map(w => { const s = 7 * sales(k, w, i); return [w, [Math.round(s / 24), r2(s)]]; }))) };
// (in the last full week the ads of some cost four times as much: their ACoS goes over the range, and "What moved" lists them)
CACHE.adsAsin = { at: NOW, d: by((k, i) => Object.fromEntries(WEEKS.slice(8, 25).map((w, n) => { const s = 7 * sales(k, w, i), sp = s * k.f.share * (n === 16 && i % 3 === 0 ? 4 : 1), a = adSales(k, s); return [w, [Math.round(sp * 40), Math.round(sp / 0.8), r2(sp), Math.round(a / 24), r2(a)]]; }))) };
CACHE.sessions = { at: NOW, d: by((k, i) => Object.fromEntries(WEEKS.slice(0, 25).map(w => { const n = Math.round(sales(k, w, i)); return [w, [n, Math.round(n * 1.3), Math.round(n * 0.9)]]; }))) };
CACHE.dailyAsin = { at: NOW, from: DAYS45[0], d: by((k, i) => Object.fromEntries(DAYS45.map(d => { const s = sales(k, d, i); return [d, [Math.round(s / 24), r2(s)]]; }))) };
CACHE.adsAsinDay = { at: NOW, d: by((k, i) => Object.fromEntries(DAYS45.map(d => { const s = sales(k, d, i), sp = s * k.f.share, a = adSales(k, s); return [d, [Math.round(sp * 40), Math.round(sp / 0.8), r2(sp), Math.round(a / 24), r2(a)]]; }))) };
// Amazon's own days for the whole brands: Seller Central's sales, and the campaign reports of the three ad types
const days = fn => Object.fromEntries(['SP', 'CPC'].map(b => [b, Object.fromEntries(DAYS45.map(d => { const t = [0, 0, 0]; KIDS.forEach((k, i) => { if (k.b === b) { const s = sales(k, d, i); t[0] += s; t[1] += s * k.f.share; t[2] += adSales(k, s); } }); return [d, fn(...t)]; }))]));
CACHE.matchBiz = { at: NOW, d: days(s => [r2(s), Math.round(s / 24), Math.round(s / 26), Math.round(s * 1.1), Math.round(s * 1.5)]) };
CACHE.matchAds = { at: NOW, d: days((s, sp, a) => ({ sp: [Math.round(sp * 420), Math.round(sp / 0.8), r2(sp), r2(a * 0.92), Math.round(a * 0.92 / 24), r2(a * 0.96), Math.round(a * 0.96 / 24), r2(a), Math.round(a / 24), r2(sp)],
  sb: [Math.round(sp * 90), Math.round(sp / 6), r2(sp * 0.2), r2(s * 0.05), Math.round(s / 500), r2(s * 0.06), Math.round(s / 450), r2(s * 0.04), Math.round(s / 600)], sd: [Math.round(sp * 160), Math.round(sp / 9), r2(sp * 0.1), r2(s * 0.03), Math.round(s / 800), r2(s * 0.04), Math.round(s / 700), r2(s * 0.02), Math.round(s / 900)] })) };
const now = Date.now(), IST = ms => new Date(ms + 5.5 * 3600e3).toISOString().slice(0, 16).replace('T', ' ');
const PARTS = { listings: { SP: ['lmListings_SP_1_0'], CPC: ['lmListings_CPC_1_0'] }, catalog: { SP: ['lmCatalog_SP_1_0'], CPC: ['lmCatalog_CPC_1_0'] } };
const STORE = { 'health/SP': { at: '', chunks: 1 }, 'health/CPC': { at: '', chunks: 1 } };
for (const b of ['SP', 'CPC']) {
  const mine = KIDS.filter(k => k.b === b);
  CACHE[`lmListings_${b}_1_0`] = { items: Object.fromEntries(mine.map(k => [k.sku, { sku: k.sku, asin: k.a, b, pt: k.f.pt, as: 'BUYABLE,DISCOVERABLE', t: k.title, iss: [], readAt: now - 3600e3, img: {}, va: {}, bl: [], hl: [] }])) };
  CACHE[`lmCatalog_${b}_1_0`] = { items: Object.fromEntries(mine.map(k => [k.a, { asin: k.a, t: k.title, img: {}, pa: [k.f.par], kids: [], vals: {}, readAt: now - 3600e3 }])) };
  STORE[`healthrows/${b}_0`] = { r: mine.map(k => ({ s: k.sku, i: k.a, p: k.f.par, n: k.title, nf: 1, q: 200, st: 'Active', ch: 'AMAZON_NA' })) };
}
CACHE.lmMeta = { v: 2, kind: 'full', startedAt: IST(now - 5400e3), finishedAt: IST(now - 3600e3), counts: {}, lastFull: { finishedAt: IST(now - 3600e3), brands: ['SP', 'CPC'], gaveUp: [] }, parts: PARTS };

// What is on screen: the table's box and its columns, any figure cut off, and the page's own width.
const LOOK = `(() => {
  const p = document.getElementById('panePpcn'), tw = p.querySelector('.px-tcard .px-tw'), tb = tw.querySelector('.px-tbl'), W = document.documentElement.clientWidth;
  const names = [...tb.tHead.rows[tb.tHead.rows.length - 1].cells], on = names.filter(c => !c.hidden && c.getClientRects().length);
  const cut = [...tb.querySelectorAll('td, thead tr:last-child th')].filter(c => c.getClientRects().length && !c.closest('.pw-row') && c.scrollWidth > c.clientWidth + 1).map(c => c.textContent.trim().slice(0, 30) + ' ' + c.scrollWidth + '>' + c.clientWidth);
  const pg = p.querySelector('.px-tcard .px-cpage');
  // what reaches past the window, when the page is wider than it
  const past = document.documentElement.scrollWidth - W <= 1 ? [] : [...p.querySelectorAll('*')].filter(e => { if (!e.getClientRects().length || e.getBoundingClientRect().right <= W + 1) return false; for (let a = e.parentElement; a && a !== p; a = a.parentElement) if (getComputedStyle(a).overflowX !== 'visible') return false; return true; }).slice(0, 4).map(e => e.tagName + '.' + e.className);
  return { over: tw.scrollWidth - tw.clientWidth, page: document.documentElement.scrollWidth - W, past, room: tw.clientWidth, n: names.length, on: on.length, keys: on.map(c => c.dataset.pxsort || 'tr'), prod: Math.round(names[0].getBoundingClientRect().width),
    widths: on.map(c => Math.round(c.getBoundingClientRect().width)).join(' '), cut: cut.slice(0, 5), pager: pg && !pg.hidden ? pg.textContent.replace(/\\s+/g, ' ').trim() : '', rows: tb.tBodies[0].rows.length };
})()`;
const fits = x => x.over <= 1 && x.page <= 1 && !x.cut.length;

let H = null;
(async () => {
  H = await start();
  const { ev, Hm, until, open, size, shot, click, txt, MODE, errs, LAYOUT } = H;
  // (made-up targets, 18% and 14%: the words about them are on the page while its widths are measured)
  MODE.store = Object.assign(STORE, { 'adsSettings/SP': { fallbackTgt: 18, fallbackBe: 40 }, 'adsSettings/CPC': { fallbackTgt: 14, fallbackBe: 36 } });
  MODE.lists = true;
  const WIDTHS = [1920, 1440, 1280, 1100, 820, 390];
  const set = async code => { await Hm(`(() => { ${code}; PX.cOff = null; pxRender(); })()`); await sleep(120); };
  const at = async w => { await size(w, 900, w < 500); await sleep(350); };

  await H.fresh();
  await open('ppcn', 15000);
  await until(`!document.querySelector('#panePpcn .adl') && document.querySelectorAll('#panePpcn .px-tcard tbody tr').length > 20`, 20000, 'the table');
  ok('the build has Sellora\'s PPC layout (as people see the pages)', LAYOUT);

  console.log('== the category, from the listing cache ==');
  const cats = () => ev(`[...document.querySelectorAll('#panePpcn .px-tcard tbody tr:not(.px-total) .px-name')].slice(0, 6).map(e => e.textContent)`);
  await until(`[...document.querySelectorAll('#panePpcn .px-tcard .px-name')].some(e => e.textContent === 'Table runner')`, 25000, 'the categories');
  const names = TYPES.map(t => (t[0].charAt(0) + t[0].slice(1).toLowerCase()).replace('_', ' ')), six = await cats();
  ok('each product shows its category ("Table runner") in place of its long title', six.length === 6 && six[0] === 'Table runner' && six.every(c => names.includes(c)), six.join(' | '));
  const pic = await ev(`(() => { const p = document.querySelector('#panePpcn .px-tcard tbody tr:not(.px-total) .px-pic'); return { t: p.title, cursor: getComputedStyle(p).cursor }; })()`);
  ok('…the long title shows with the mouse on the picture', /^Made-up cotton table runner, 14 x 72 in, machine washable/.test(pic.t) && pic.cursor === 'help', pic);

  console.log('== the dates and the six boxes, right under the date buttons ==');
  await Hm(`(() => { PX.dkey = 'd30'; pxRender(); })()`);   // 30 days: sales of more than a million
  for (const [w, per] of [[1920, 6], [1440, 6], [1280, 6], [1100, 3], [820, 3], [390, 2]]) {
    await at(w);
    const b = await ev(`(() => { window.scrollTo(0, 0); const p = document.getElementById('panePpcn'), r = s => p.querySelector(s).getBoundingClientRect(), bx = [...p.querySelectorAll('.px-boxes .px-box')], tops = bx.map(e => Math.round(e.getBoundingClientRect().top));
      return { gap: Math.round(r('.px-boxes').top - r('.px-toolbar').bottom), under: Math.round(r('.px-tcard').top - r('.px-boxes').bottom), old: p.querySelectorAll('#pxSum, .px-bcard, .px-pcard, .px-cap').length, n: bx.length, row: tops.filter(t => t === tops[0]).length, h: Math.round(r('.px-boxes').height),
        names: bx.map(e => e.querySelector('small').firstChild.textContent).join(' | '), big: bx[0].querySelector('.px-st-big b').textContent, out: bx.filter(e => { const r = e.getBoundingClientRect(); return [...e.querySelectorAll('small, .px-i, b, em, .px-dl, svg')].some(x => { const y = x.getBoundingClientRect(); return y.right > r.right - 6 || y.left < r.left + 6; }) || e.scrollWidth > e.clientWidth + 1; }).map(e => e.textContent.slice(0, 40)), when: p.querySelector('.px-when').textContent, page: document.documentElement.scrollWidth - document.documentElement.clientWidth }; })()`);
    ok(`${w} px: the boxes 24 px or less under the bar, the table right under them (no By brand or Periods cards between); ${per} in a row, nothing cut off`, b.n === 6 && /^\$1,\d{3},\d{3}$/.test(b.big) && b.row === per && b.gap >= 0 && b.gap <= 24 && b.under >= 0 && b.under <= 40 && !b.old && !b.out.length && b.page <= 1, b);
    if (w === 1440) ok('…All sales, Units, Organic share, Ad spend, ACoS, TACoS', b.names === 'All sales | Units | Organic share | Ad spend | ACoS | TACoS', b);
    console.log(`  (${w} px: boxes ${b.h} px tall, ${b.row} in a row, the table ${b.under} px under them)`);
  }

  await Hm(`(() => { PX.dkey = 'd7'; pxRender(); })()`);
  const when = await txt('#panePpcn .px-when');
  ok('…over them the dates in words and what they are compared with; whose ad figures they are', /^\d.* compared with \d.*Ad figures: Sponsored Products only$/.test(when), when);

  console.log('== the bar\'s two rows ==');
  // The dates stand on the bar only in the range report. Whenever they do, and only then, the bar is laid out in two rows with a line between (.has-dates).
  await at(1440);
  const BAR = `(() => { const b = document.querySelector('#panePpcn .px-toolbar'), d = b.querySelector(':scope > .sx-dates'); return [!!d, b.classList.contains('has-dates'), getComputedStyle(b, '::after').content === '""', getComputedStyle(b.querySelector(':scope > .px-tb')).display === 'contents'].join(); })()`;
  const bars = [];
  for (const code of [`PX.mode = 'range'`, `PX.level = 'child'`, `PX.level = 'parent'; PX.brand = 'CPC'`, `PX.brand = 'ALL'; PX.mode = 'cols'; PX.metric = 'rev'; PX.pc = { n: 4, len: 7, end: '', preset: null }`, `PX.mode = 'range'`]) { await set(code); bars.push(await ev(BAR)); }
  ok('the dates are on the bar and it has two rows, however the table is shown; Columns by date has neither; back again it has both', bars.join(' | ') === ['true,true,true,true', 'true,true,true,true', 'true,true,true,true', 'false,false,false,false', 'true,true,true,true'].join(' | '), bars);

  console.log('== the table fits: every ready-made set of columns, at every width ==');
  const SETS = [['Main', `PX.hide = PX_RCOLS.map(x => x[0]).filter(k => !PX_MAIN.includes(k))`]]
    .concat(['all', 'overview', 'ads', 'organic'].map(k => [k, `PX.hide = PX_RCOLS.map(x => x[0]).filter(k => !PX_SETS.find(s => s[0] === '${k}')[2].includes(k))`]))
    .concat([['every column', 'PX.hide = []'], ['Main, by child ASIN', `PX.level = 'child'; PX.hide = PX_RCOLS.map(x => x[0]).filter(k => !PX_MAIN.includes(k))`],
      ['Columns by date: 4 weeks', `PX.level = 'parent'; PX.mode = 'cols'; PX.metric = 'rev'; PX.pc = { n: 4, len: 7, end: '', preset: null }`],
      ['Columns by date: 14 days', `PX.pc = { n: 14, len: 1, end: '', preset: null }`]]);
  for (const w of WIDTHS) {
    await at(w);
    const got = [];
    for (const [name, code] of SETS) { await set(`PX.mode = 'range'; PX.level = 'parent'; ${code}${/^Columns by date: 14/.test(name) ? `; PX.mode = 'cols'` : ''}`); got.push([name, await ev(LOOK)]); }
    got.forEach(([name, x]) => console.log(`  (${w} px, ${name}: ${x.on - 1} of ${x.n - 1} columns in ${x.room} px; product ${x.prod}; ${x.widths})`));
    const bad = got.filter(([, x]) => !fits(x));
    ok(`${w} px: no table scrolls sideways, no figure is cut off, the page is no wider than the window`, !bad.length, bad.map(([n, x]) => [n, x.over, x.page, x.cut, x.past]));
    const prod = got.filter(([, x]) => x.prod > (w < 641 ? 170 : 270));
    ok(`${w} px: the product is one narrow column, about ${w < 641 ? 158 : 250} px`, !prod.length, prod.map(([n, x]) => [n, x.prod]));
    const pager = got.filter(([, x]) => (x.on < x.n) !== /^‹ ?Columns \d+–\d+ of \d+ ?›$/.test(x.pager));
    ok(`${w} px: "Columns a–b of n" with ‹ › is there exactly when some columns wait`, !pager.length, pager.map(([n, x]) => [n, x.on, x.n, x.pager]));
    if (w >= 1100) ok(`${w} px: the six main figures are all on view`, got[0][1].on === 7 && got[0][1].keys.join() === 't,rev,vp,spend,sh,acos,op', got[0][1]);
    if (w === 1280) { await set(`PX.mode = 'range'; PX.level = 'parent'; ${SETS[1][1]}`); await shot('products-all-1280'); await set(SETS[0][1]); await shot('products-main-1280'); }
  }

  console.log('== ‹ › goes through every column ==');
  await at(1280);
  await set(`PX.mode = 'range'; PX.level = 'parent'; PX.hide = []`);
  const seen = new Set(), pages = [];
  for (let i = 0; i < 12; i++) {
    const x = await ev(LOOK);
    x.keys.forEach(k => seen.add(k));
    pages.push([x.pager, x.over, x.cut]);
    if (await ev(`document.querySelector('#panePpcn [data-pxcol="next"]').disabled`)) break;
    await click('#panePpcn [data-pxcol="next"]');
    await sleep(150);
  }
  const all = await Hm('PX_RCOLS.length + 1');
  ok('every column picked comes on view, page by page, each page fitting', pages.length > 1 && seen.size === all && pages.every(p => p[1] <= 1 && !p[2].length), [seen.size, all, pages]);
  await click('#panePpcn [data-pxcol="prev"]');
  const back = await ev(LOOK);
  ok('…and ‹ goes back', back.pager !== pages[pages.length - 1][0] && fits(back), back.pager);
  ok('…the product stays on view on every page', back.keys[0] === 't');

  console.log('== opened rows, and the other tables of the page ==');
  await set(`PX.hide = PX_RCOLS.map(x => x[0]).filter(k => !PX_MAIN.includes(k))`);
  for (const w of [1440, 1280, 390]) {
    await at(w);
    await set(`PX.open.add(pxCtx().found.filter(e => e.asins.length > 5).sort((a, b) => b.st.rev - a.st.rev)[0].key)`);
    const kids = await ev(LOOK), nk = await ev(`document.querySelectorAll('#panePpcn .px-tcard tr.px-child').length`);
    await set('PX.open.clear()');
    ok(`${w} px: a parent's sizes open in the same columns, nothing scrolls sideways`, nk > 2 && fits(kids), [nk, kids]);
    await click('#panePpcn .px-tcard tbody tr:not(.px-total) .px-name');
    await until(`!!document.querySelector('#panePpcn .px-tcard .pw-row')`, 5000, 'Why did it move?');
    await sleep(500);
    const why2 = await ev(LOOK);
    ok(`${w} px: "Why did it move?" open under its row: nothing scrolls sideways`, why2.over <= 1 && why2.page <= 1, why2);
    if (w === 1280) await shot('products-why-1280');
    await set('PX.why = null');
    await ev(`(() => { const d = document.getElementById('pxMoved'); if (!d.open) d.querySelector('summary').click(); })()`);
    await until(`!!document.querySelector('#pxMoved[open] .px-atbl')`, 5000, 'What moved, open');
    await sleep(250);
    const other = await ev(`[...document.querySelectorAll('#panePpcn .px-tw')].filter(e => e.getClientRects().length).map(e => [e.closest('.px-card').className, e.scrollWidth - e.clientWidth, e.clientWidth])`);
    const wide = await ev('document.documentElement.scrollWidth - document.documentElement.clientWidth');
    console.log(`  (${w} px: ${J(other)})`);
    ok(`${w} px: What moved and the ads by campaign type ${w < 500 ? 'never widen the page' : 'fit their cards too'}`, other.length === 3 && wide <= 1 && (w < 500 || other.every(x => x[1] <= 1)), [other, wide]);
    if (w === 1280) { await ev(`document.getElementById('pxMoved').scrollIntoView()`); await shot('products-moved-1280'); }
    await ev(`(() => { const d = document.getElementById('pxMoved'); if (d.open) d.querySelector('summary').click(); })()`);
    await sleep(200);
  }

  console.log('== one row of totals, the dates again under the table ==');
  await at(1440);
  const foot = await txt('#panePpcn .px-foot');
  ok('one All products row, with one count of parents and children', await ev(`document.querySelectorAll('#panePpcn .px-tcard .px-total').length === 1`) && /^All products 44 active parents · \d+ active children$/.test(await txt('#panePpcn .px-tcard .px-total .px-all')), await txt('#panePpcn .px-tcard .px-total .px-all'));
  ok('under the table its dates and "Ad figures here are Sponsored Products only."', /^\d.* · Ad figures here are Sponsored Products only\./.test(foot), foot);

  console.log('== Category | Sub-category, right over the names (25 Dec 2026) ==');
  const main = FAMS[0].par, long = FAMS[1].par, rowOf = a => `[...document.querySelectorAll('#panePpcn .px-tcard tbody tr')].find(r => r.querySelector('.px-name[data-pxwhy="${a}"]'))`;
  const called = a => `(${rowOf(a)}.querySelector('.px-name') || {}).textContent`, pens = () => ev(`document.querySelectorAll('#panePpcn .px-tcard .px-ren').length`);
  MODE.store['parentnames/SP'] = { n: { [main]: { v: 'Table Runner Main' }, [long]: { v: 'Rectangle Tablecloth with a ruffle border, extra long' } } };
  await H.fresh();
  await at(1440);
  await open('ppcn', 15000);
  await until(`${called(main)} === 'Table runner'`, 25000, 'the category');
  ok('the page opens on Category, whatever names were typed; no pencil', await ev(`document.querySelector('#panePpcn [data-pxnm="cat"]').getAttribute('aria-pressed')`) === 'true' && await pens() === 0);
  const SWITCH = `(() => { const c = document.querySelector('#panePpcn .px-tcard'), sw = c.querySelector('.px-seg[aria-label="What a product is called"]'), r = e => e.getBoundingClientRect(), s = r(sw), t = r(c.querySelector('.px-chart-t')), b = [...sw.children].map(r);
    const clash = [...c.querySelectorAll('.px-hbar .px-chart-t, .px-hbar .px-colsum, .px-hbar .px-cpage, .px-hbar .px-tb:nth-child(2) .px-seg')].filter(e => { const x = r(e); return x.width && x.left < s.right && x.right > s.left && x.top < s.bottom && x.bottom > s.top; }).length;
    return { left: Math.round(s.left - t.right), title: Math.round(s.top + s.height / 2 - t.top - t.height / 2), over: Math.round(r(c.querySelector('.px-tbl thead tr:last-child th')).top - s.bottom), line: b.length === 2 && Math.abs(b[0].top - b[1].top) < 1, inside: s.left >= r(c).left && s.right <= r(c).right, clash }; })()`;
  for (const [mode, code] of [['the range report', `PX.mode = 'range'`], ['Columns by date', `PX.mode = 'cols'; PX.metric = 'rev'; PX.pc = { n: 4, len: 7, end: '', preset: null }`]]) {
    for (const w of WIDTHS) {
      await at(w);
      await set(code);
      const x = await ev(SWITCH);
      ok(`${w} px, ${mode}: the switch is beside the title "Products", over the table, on one line, touching nothing`, x.left >= 8 && x.left <= 30 && Math.abs(x.title) <= 3 && x.over >= 0 && x.line && x.inside && !x.clash, x);
    }
  }
  await at(1440);
  await set(`PX.mode = 'range'`);
  await click('#panePpcn [data-pxnm="sub"]');
  await until(`${called(main)} === 'Table Runner Main'`, 3000, 'the typed name');
  ok('one press on Sub-category: the rows say their names at once (typed ones too, with no Listing screen opened before), and the keyboard stays on the switch', await ev(`document.activeElement.dataset.pxnm`) === 'sub' && await pens() > 20);
  await until(`${called(FAMS[3].par)} === ${JSON.stringify(names[3 % names.length])}`, 25000, 'the category of a parent with no name of its own');
  // (the name's box and the pencil's: apart, so no letter is under it; on a phone the name has the room and there is no pencil)
  const PEN = `(() => { const n = ${rowOf(long)}, a = n.querySelector('.px-name').getBoundingClientRect(), p = n.querySelector('.px-ren'), b = p.getClientRects().length ? p.getBoundingClientRect() : null; return { h: Math.round(a.height), pen: !!b, gap: b ? Math.round(b.left - a.right) : null }; })()`;
  for (const w of [1440, 1280, 390]) {
    await at(w);
    const x = await ev(LOOK), n = await ev(PEN);
    ok(`${w} px: with a long name the table fits, the name on ${w < 500 ? 'three lines at most, no pencil' : 'two lines at most, the pencil beside it'}`, fits(x) && (w < 500 ? n.h <= 56 && !n.pen : n.h <= 40 && n.gap >= 0), [x.over, x.page, x.cut, n]);
  }
  await at(1440);
  await shot('products-sub-1440');
  const xl = await Hm(`(() => { const s = pxXlSpec().sheets[0], i = s.cols.findIndex(c => c.h === 'Category'), r = s.rows.find(r => r.includes(${JSON.stringify(main)})); return [s.cols[i].h, s.cols[i + 1].h, r[i], r[i + 1]].join(' | '); })()`);
  ok('the Excel file has both, whichever is on the page', xl === 'Category | Sub-category | Table runner | Table Runner Main', xl);
  const penSeen = () => ev(`+getComputedStyle(${rowOf(main)}.querySelector('.px-ren')).opacity`);
  const before = await penSeen();
  await click(`#panePpcn .px-tcard .px-ren[data-pxren="SP|${main}"]`);
  await until(`!document.getElementById('pnModal').classList.contains('hide')`, 4000, 'the name window');
  ok('the pencil shows with the mouse on the row (always on a touch screen) and opens Listing Audit\'s own name window on that parent', before === (await ev(`matchMedia('(hover: none)').matches`) ? 0.75 : 0) && (await txt('#pnAsin')).startsWith(main) && await ev(`document.getElementById('pnInput').value`) === 'Table Runner Main', [before, await txt('#pnAsin')]);
  await ev(`(() => { document.getElementById('pnInput').value = 'Runner, main'; })()`);
  await click('#pnSave');
  await until(`${called(main)} === 'Runner, main'`, 5000, 'the new name on the row');
  await until(`(window.__FB.writes || []).some(w => JSON.stringify(w).includes('parentnames/SP'))`, 5000, 'the save');
  ok('…a saved name is on the row at once, and goes to the one list of names', true);
  await H.send('Page.reload');
  await H.signedIn();
  await until(`document.querySelectorAll('#panePpcn .px-tcard .px-name').length > 5`, 20000, 'the table again');
  ok('the next visit opens on Sub-category, with the names from its first drawing', await ev(`document.querySelector('#panePpcn [data-pxnm="sub"]').getAttribute('aria-pressed')`) === 'true' && await ev(called(main)) === 'Table Runner Main', await ev(called(main)));
  await click('#panePpcn [data-pxnm="cat"]');
  await until(`${called(main)} === 'Table runner'`, 3000, 'the category again');
  ok('…and a press on Category brings the categories back, with no pencil', await pens() === 0);
  delete MODE.store['parentnames/SP'];

  console.log('== the next visit, and the off switch ==');
  await H.send('Page.navigate', { url: 'about:blank' });
  await sleep(200);
  await H.send('Page.navigate', { url: H.BASE + '/#ppcn' });
  await H.signedIn();
  await until(`document.querySelectorAll('#panePpcn .px-tcard .px-name').length > 5`, 20000, 'the table again');
  const first = (await cats())[0];
  ok('the next visit has the categories from its first drawing', first === 'Table runner', first);
  await ev(`localStorage.setItem('sellora.layout', 'classic')`);
  await H.send('Page.reload');
  await H.signedIn();
  await open('ppcn', 15000);
  await until(`document.querySelectorAll('#panePpcn .px-tcard tbody tr').length > 20`, 20000, 'the table, classic');
  const cl = await ev(LOOK);
  ok('with \'sellora.layout\' = \'classic\' the table fits too', cl.over <= 1 && cl.on >= 2, cl);
  await ev(`localStorage.removeItem('sellora.layout')`);
  ok('no error on the page', !errs.length, errs.slice(0, 4).join(' | '));

  console.log(`\n${pass} passed, ${fail} failed`);
  H.stop();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); if (H) H.stop(); console.log(`\n${pass} passed, ${fail + 1} failed`); process.exit(1); });
