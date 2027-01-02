/* OUR OWN TEST (never touched by the sync): INVENTORY AGE IN ADVERTISING'S LOOK (2 Jan 2027), in a real browser (headless Chrome) with real
 * clicks. The stand-ins are in tests/sellora-ads-harness.js, the two reports are made up here; nothing is saved and nothing is asked of Amazon.
 *   (a) the page wears the look: the same colours as the Overview, one slim bar with the brand switch, the two views, the search, one lime
 *       button and the ⋯ menu; the dot beside the title names each brand's stock report, never sales or ads;
 *   (b) every control still does what it did: the brand, the view, the search ("/" too), a box, a parent's SKUs, the sort, Export in ⋯;
 *       25 rows a page, with the TOTAL of every row; the search draws once, when the typing stops;
 *   (c) the help behind the ⓘ has the page's own words;
 *   (d) the table: no scroll box of its own, its head pinned under the bar, 54 px rows; no text under 12 px;
 *   (e) dark, and a phone (390 px): nothing wider than the window;
 *   (g) the loading card: Advertising's, with this page's own words, while the kept reports are read for the first time; gone when they are in;
 *   (j) the first sentence says what the boxes say; the two lines of Actions at a Glance open their own rows, and the table comes into view;
 *   (l) a product's name opens its details, and only the name does; Esc closes them;
 *   (k) a product's name and photo in the table, as on Product Performance, and a SKU's colour and size;
 *   (i) the view in the address, a saved view, and the Excel file: what the table shows, every page of it, with the SKUs;
 *   (h) a kept report that cannot be read: said, with "Try again", and never called "No snapshot yet";
 *   (f) the Dashboard after it is not in the look; 'sellora.layout' = 'classic': the page as it was. */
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

const J = JSON.stringify;
const COLS = ['inv-age-0-to-90-days', 'inv-age-91-to-180-days', 'inv-age-181-to-330-days', 'inv-age-331-to-365-days', 'inv-age-366-to-455-days', 'inv-age-456-plus-days'];
// 24 parents of Ridhi with two SKUs each, 6 of Cotton Print Club: enough rows to scroll the page
const rowsOf = (b, n) => Array.from({ length: n * 2 }, (_, i) => {
  const p = Math.floor(i / 2), old = p % 3 === 0 ? 20 + p : 0;
  return { sku: `${b}-${p}-${i % 2 ? 'L' : 'S'}`, asin: `B0${b}${String(p).padStart(3, '0')}${i % 2}XX`, parent: `B0PAR${b}${String(p).padStart(3, '0')}`, product: `Sample ${b === 'SP' ? 'runner' : 'pillow cover'} ${p}`, available: 200 + i, storage: 10 + p,
    age: Object.fromEntries(COLS.map((c, k) => [c, [100, 60, 20, 5, old, p % 6 === 0 ? 7 : 0][k]])) };
});
const PUT = `(() => { const at = new Date(Date.now() - 2 * 864e5); AGE.SP = { cols: ${J(COLS)}, rows: ${J(rowsOf('SP', 24))}, at }; AGE.CPC = { cols: ${J(COLS)}, rows: ${J(rowsOf('CPC', 6))}, at: new Date(Date.now() - 9 * 864e5) }; AGE_LOADED = true; renderAge(); return true; })()`;
const TOKENS = `(() => { const m = getComputedStyle(document.querySelector('#appView .main')); return ['--bg', '--ink', '--brand', '--card-line', '--line', '--hover'].map(n => m.getPropertyValue(n).trim()).join(' '); })()`;
const VIS = 'const vis = e => !!e && e.getClientRects().length > 0;';

let H = null;
(async () => {
  H = await start();
  const { ev, Hm, open, click, key, size, shot, errs, until, theme } = H;
  const page = async () => { await open('age', 6000); await until(`document.getElementById('ageMsg').textContent === ''`, 15000, 'the kept snapshots read'); await Hm(PUT); await sleep(500); };

  console.log('== (a) the look ==');
  await open('trends', 8000);
  const ads = await ev(TOKENS);
  await page();
  const a = await ev(`(() => { ${VIS} const P = document.getElementById('paneAge'), b = P.querySelector('.sx-bar'), go = document.getElementById('ageGo'), w = document.getElementById('ageWhen');
    return { ads: document.body.classList.contains('sx-ads'), bar: vis(b), one: [...document.querySelectorAll('#paneAge .sx-bar')].length, old: vis(P.querySelector('.ag-toolbar')), meta: vis(P.querySelector('.ag-meta')),
      pill: [...b.querySelectorAll('.sx-bpill button')].filter(vis).map(x => x.textContent.trim()), views: [...b.querySelectorAll('.ag-seg .segbtn')].filter(vis).map(x => x.textContent.trim()), q: vis(document.getElementById('ageFilter')),
      go: getComputedStyle(go).backgroundColor, inBar: b.contains(go), csv: vis(document.getElementById('ageCsv')), f: [...b.querySelectorAll('.sx-fbtn')].some(vis),
      when: w.textContent, shown: vis(w), under: !!w.closest('.sx-under'), late: [...w.querySelectorAll('.is-old')].map(x => x.textContent), dot: vis(document.querySelector('.sx-dot-btn')), help: vis(document.querySelector('.sx-help-btn')) }; })()`);
  ok('Inventory Age wears the look, in the very colours of the Overview', a.ads && (await ev(TOKENS)) === ads, { now: await ev(TOKENS), ads });
  ok('one slim bar in place of the card: Both, Ridhi, CPC; Parent ASINs, Child ASINs; the search; no Filters button, for there are none', a.bar && a.one === 1 && !a.old && a.pill.join() === 'Both,Ridhi,CPC' && a.views.join() === 'Parent ASINs,Child ASINs' && a.q && !a.f, a);
  ok('…and Refresh both brands is its one lime button; Export waits in the ⋯ menu', a.inBar && a.go === 'rgb(201, 255, 73)' && !a.csv, a);
  const DOT = `(() => { const b = document.querySelector('.sx-dot-btn'); return { level: (b.className.match(/is-(\\w+)/) || [])[1], words: b.querySelector('.sx-dot-txt').textContent, days: b.querySelector('.sx-dot-days').textContent }; })()`;
  const dt = await ev(DOT);
  ok('the dot names each brand\'s own stock report; one is past a week, so it is orange', a.dot && a.help && !a.meta && dt.level === 'amber' && dt.words === 'Stock report is old' && /^Ridhi \d+ [A-Z][a-z]{2}, CPC \d+ [A-Z][a-z]{2}$/.test(dt.days) && !/sales|ads/i.test(dt.words + dt.days), dt);
  await click('.sx-dot-btn');
  await sleep(300);
  const dp = await H.txt('.sx-fresh-pop');
  ok('…its details: both reports with their time, and what the colours mean here', /Ridhi: Amazon's report of \d+ [A-Z][a-z]{2}, \d\d:\d\d/.test(dp) && /CPC: .*over a week old/.test(dp) && /at most 7 days/.test(dp) && !/sales reach/.test(dp), dp);
  await key('Escape');
  await shot('inventory-age-look');

  console.log('== (b) every control does what it did ==');
  const rows = () => ev(`document.querySelectorAll('#ageTable tbody tr').length`);
  const r0 = await rows(), PG = `(() => { const t = document.getElementById('ageTable'), f = t.tFoot.rows[0]; return { rows: t.tBodies[0].rows.length, first: t.tBodies[0].rows[0].cells[0].textContent.trim(), total: f.textContent.replace(/\\s+/g, ' '), pager: (document.querySelector('#ageTablePg .pk-pgtxt') || {}).textContent || '', top: Math.round(t.parentElement.getBoundingClientRect().top), bar: Math.round(document.querySelector('#paneAge .sx-bar').getBoundingClientRect().bottom) }; })()`;
  const p1 = await ev(PG);
  ok('30 parents: 25 on the first page, and the TOTAL row says it counts all 30', r0 === 25 && /^Rows 1–25 of 30 parents/.test(p1.pager) && /^TOTALall 30 parents/.test(p1.total), p1);
  await ev(`document.querySelector('#ageTablePg').scrollIntoView({ block: 'center' })`);
  await click('#ageTablePg [data-pkpg="1"]');
  await sleep(400);
  const p2 = await ev(PG);
  ok('page 2: the other 5, the same TOTAL, and the table\'s top in view under the bar', p2.rows === 5 && p2.total === p1.total && p2.first !== p1.first && /^Rows 26–30/.test(p2.pager) && p2.top >= p2.bar - 2 && p2.top < 900, p2);
  await ev('scrollTo(0, 0)');
  await sleep(200);
  await click('#paneAge .sx-bpill button[data-b="CPC"]');
  await sleep(300);
  ok('CPC in the brand switch: its 6 parents alone, and its report alone in the dot', (await rows()) === 6 && (await ev(`document.getElementById('ageTablePg').innerHTML`)) === '' && /^CPC [^,]+$/.test((await ev(DOT)).days) && (await ev(`document.getElementById('ageBrandView').value`)) === 'CPC', [r0, await rows()]);
  await click('#ageViewChild');
  await sleep(300);
  ok('Child ASINs: one row a SKU', (await rows()) === 12, await rows());
  await click('#ageViewParent');
  await click('#paneAge .sx-bpill button[data-b="ALL"]');
  await sleep(300);
  await ev('document.activeElement.blur()');
  await key('/');
  ok('"/" puts the cursor in the search', (await ev('document.activeElement.id')) === 'ageFilter');
  await ev(`(() => { window.__draws = 0; new MutationObserver(() => { window.__draws++; }).observe(document.getElementById('ageTable'), { childList: true }); })()`);
  for (const k of 'runner') await key(k);
  await sleep(600);
  ok('…typing finds the products', (await ev(`document.getElementById('ageFilter').value`)) === 'runner' && (await rows()) === 24 && (await ev('window.__draws')) === 1, [await rows(), await ev('window.__draws')]);
  await ev(`(() => { const f = document.getElementById('ageFilter'); f.value = ''; f.dispatchEvent(new Event('input', { bubbles: true })); f.blur(); })()`);
  await click('#ageKpis [data-f="year"]');
  await sleep(300);
  ok('the box "Over a year old" shows those parents, and wears its ring', (await rows()) === 10 && await ev(`document.querySelector('#ageKpis [data-f="year"]').classList.contains('on') && getComputedStyle(document.querySelector('#ageKpis [data-f="year"]')).boxShadow !== 'none'`), await rows());
  await click('#ageFocusSeg [data-f="all"]');
  await click('#ageTable tr.ag-prow td.frz');
  await sleep(300);
  ok('a parent opens to its SKUs', (await ev(`document.querySelectorAll('#ageTable tr.ag-kid').length`)) === 2);
  await click('#ageTable thead th[data-k="available"]');
  await sleep(300);
  ok('a column sorts', await ev(`document.querySelector('#ageTable thead th[data-k="available"]').classList.contains('is-sorted')`));
  await click('#paneAge .sx-more-btn');
  await sleep(250);
  const m = await ev(`(() => { ${VIS} const b = document.getElementById('ageCsv'), r = b.getBoundingClientRect(), p = b.closest('.sx-menu').getBoundingClientRect(); const x = document.getElementById('ageXl'), v = b.closest('.sx-menu').querySelector('.pk-views'); return { shown: vis(b) && vis(x) && vis(v), inside: [b, x, v].every(e => { const q = e.getBoundingClientRect(); return q.left >= p.left - 1 && q.right <= p.right + 1; }), t: [b, x].map(e => e.textContent.trim()).join(), one: Math.round(r.height) === Math.round(x.getBoundingClientRect().height) }; })()`);
  ok('⋯ holds the saved views, Export and Download Excel', m.shown && m.inside && m.one && m.t === 'Export,Download Excel', m);
  await shot('inventory-age-menu');
  await key('Escape');

  console.log('== (c) the help ==');
  await click('.sx-help-btn');
  await sleep(350);
  const h = await ev(`(() => { ${VIS} const d = [...document.querySelectorAll('#paneAge .sx-dr-help')].find(vis); return d ? d.textContent.replace(/\\s+/g, ' ') : ''; })()`);
  ok('the ⓘ says what the page shows and where its figures come from', /Inventory Age/.test(h) && /How long has the stock been at Amazon/.test(h) && /FBA inventory age report/.test(h) && !/Apply to Amazon/.test(h), h);
  await key('Escape');

  console.log('== (d) the table and the words ==');
  const T = `(() => { ${VIS} const t = document.getElementById('ageTable'), w = t.parentElement, s = getComputedStyle(w), rr = [...t.querySelectorAll('tbody tr.ag-prow')].map(r => Math.round(r.getBoundingClientRect().height));
    return { max: s.maxHeight, own: w.scrollHeight - w.clientHeight, rows: [...new Set(rr)], head: Math.round(t.tHead.getBoundingClientRect().top), bar: Math.round(document.querySelector('#paneAge .sx-bar').getBoundingClientRect().bottom), y: scrollY }; })()`;
  const t0 = await ev(T);
  ok('the table has no scroll box of its own; its rows are 54 px or a little more', t0.max === 'none' && t0.own <= 1 && t0.rows.every(x => x >= 54 && x <= 62), t0);
  await ev(`window.scrollTo(0, document.getElementById('ageTable').getBoundingClientRect().top + scrollY + 300)`);
  await sleep(600);
  const t1 = await ev(T);
  ok('scrolled into its rows, its column names stay right under the bar', t1.y > 200 && Math.abs(t1.head - t1.bar) <= 2, t1);
  await shot('inventory-age-scrolled');
  await ev('window.scrollTo(0, 0)');
  const small = `(() => { ${VIS} const out = []; const w = document.createTreeWalker(document.getElementById('paneAge'), NodeFilter.SHOW_TEXT); while (w.nextNode()) { const e = w.currentNode.parentElement; if (w.currentNode.textContent.trim() && vis(e) && parseFloat(getComputedStyle(e).fontSize) < 12) out.push(e.className + ': ' + w.currentNode.textContent.trim().slice(0, 30)); } return [...new Set(out)].slice(0, 8); })()`;
  ok('no text under 12 px', !(await ev(small)).length, await ev(small));

  console.log('== (e) narrower, dark, a phone ==');
  const wide = () => ev(`(() => { const W = document.documentElement.clientWidth; return { page: document.documentElement.scrollWidth - W, out: [...document.querySelectorAll('#paneAge .sx-bar *, #paneAge .sx-under *, #ageSay *, #ageFirst *, #ageKpis *, #ageMix *, #paneAge .ag-thead *')].filter(e => e.getClientRects().length && getComputedStyle(e).clipPath === 'none' && e.getBoundingClientRect().right > W + 1).map(e => e.id || e.className).slice(0, 5),
    cut: [...document.querySelectorAll('#ageKpis .ag-l, #ageKpis .ag-v, #ageMix .ag-lg small')].filter(e => e.scrollWidth > e.clientWidth + 1).map(e => e.textContent.trim().slice(0, 40)) }; })()`);
  for (const [w, hgt, mob] of [[1280, 800, false], [1100, 800, false], [820, 1100, false], [390, 844, true]]) {
    await size(w, hgt, mob);
    await sleep(700);
    const x = await wide();
    ok(`${w} px: nothing wider than the window, and no name or figure in the boxes or the age mix is cut`, x.page <= 1 && !x.out.length && !x.cut.length, x);
    if (w === 390) await shot('inventory-age-phone', true);
  }
  await size(1440, 900);
  await theme('dark');
  const d = await ev(`(() => { const lum = c => { const v = (c.match(/[\\d.]+/g) || []).slice(0, 3).map(Number); return (v[0] * 299 + v[1] * 587 + v[2] * 114) / 1000; }; return ['#ageKpis .ag-box', '#ageMix', '#paneAge .ag-tcard', '#ageTable tbody td'].map(s => Math.round(lum(getComputedStyle(document.querySelector(s)).backgroundColor))); })()`);
  ok('dark: the boxes, the cards and the rows are dark', d.every(x => x < 60), d);
  await shot('inventory-age-dark');
  await theme('light');

  console.log('== (g) the loading card ==');
  await H.send('Page.reload');
  await H.signedIn();
  await ev('window.__FB.wait = 1500');
  await Hm(`AGE_LOADED = false; showTab('age')`);
  await until(`!!document.querySelector('#paneAge .adl')`, 8000, 'the loading card');
  const l1 = await ev(`(() => { ${VIS} const P = document.getElementById('paneAge'), c = P.querySelector('.adl'); return { t: c.querySelector('.adl-t').textContent, steps: [...c.querySelectorAll('.adl-steps li')].map(x => x.textContent), bar: vis(P.querySelector('.sx-bar')), under: vis(document.getElementById('ageResult')), n: P.querySelectorAll('.adl').length }; })()`);
  ok('while the kept reports are read: one card under the bar, with this page\'s words and its two reads; the page\'s own blocks wait', l1.t === 'Opening your inventory age' && l1.steps.join() === 'Product names,The last stock reports' && l1.bar && !l1.under && l1.n === 1, l1);
  await shot('inventory-age-loading');
  await until(`!document.querySelector('#paneAge .adl')`, 20000, 'the card gone');
  ok('…gone when they are in, and the page says there is no snapshot yet', await ev(`/No snapshot yet/.test(document.getElementById('ageKpis').textContent) && !document.getElementById('paneAge').classList.contains('adl-on')`));
  await ev('window.__FB.wait = 0');
  await Hm(`showTab('dash')`);
  await sleep(300);
  await Hm(`showTab('age')`);
  await sleep(150);
  ok('opened again: no card, the page is there at once', !(await ev(`!!document.querySelector('#paneAge .adl')`)));

  console.log('== (i) the address, saved views, Excel ==');
  await page();
  await Hm(`(() => { AGE_SORT = { k: '_t', dir: -1 }; AGE_FOCUS = 'all'; renderAge(); })()`);
  ok('nothing picked: a plain address', (await ev('location.hash')) === '#age', await ev('location.hash'));
  await ev(`location.hash = '#age?brand=CPC&view=child&show=year&by=storage&dir=up&q=pillow'`);
  await sleep(700);
  const V = `({ brand: document.getElementById('ageBrandView').value, q: document.getElementById('ageFilter').value, child: document.getElementById('ageViewChild').classList.contains('on'), f: (document.querySelector('#ageFocusSeg .on') || { dataset: {} }).dataset.f, by: (document.querySelector('#ageTable th.is-sorted') || {}).textContent, rows: document.querySelectorAll('#ageTable tbody tr').length, hash: location.hash, pill: (document.querySelector('#paneAge .sx-bpill .on') || { dataset: {} }).dataset.b })`;
  const v1 = await ev(V);
  ok('a link opens its view: the brand, the SKUs, over a year, the search and the sort; the switch in the bar follows', v1.brand === 'CPC' && v1.q === 'pillow' && v1.child && v1.f === 'year' && v1.by === 'Est. storage $↑' && v1.rows === 4, v1);
  await Hm(`pkViewSave('age', 'Old pillows')`);
  await ev(`location.hash = '#age?brand=nope&view=nope&show=nope&q='`);
  await sleep(700);
  const v2 = await ev(V);
  ok('a link with words the page does not know: the defaults, never an empty page', v2.brand === 'ALL' && !v2.child && v2.f === 'all' && v2.rows === 25, v2);
  await Hm(`pkViewPick('age', 'v:Old pillows')`);
  await sleep(400);
  const v3 = await ev(V);
  ok('the saved view picked: the same view again, and its address', v3.rows === 4 && v3.child && v3.brand === 'CPC' && /brand=CPC/.test(v3.hash) && /show=year/.test(v3.hash), v3);
  await ev(`location.hash = '#age?brand=ALL&view=parent&show=all&q=&by=_t&dir=down'`);
  await sleep(700);
  const xl = await Hm(`(() => { const s = ageXlSpec(), b = pkExportBook(s); return { names: s.sheets.map(x => x.name + ':' + x.rows.length), cols: s.sheets[1].cols.map(c => c.h).slice(0, 9), totals: s.totals, sumOf: s.sheets.map(x => { const i = x.cols.findIndex(c => c.h === 'Available'); return x.rows.reduce((t, r) => t + r[i], 0); }), file: b.name, brand: s.brand, src: s.sources.map(x => x[0]) }; })()`);
  ok('the Excel file: all 30 parents, not one page of them, their 60 SKUs, and totals that agree', xl.names.join() === 'Parents:30,SKUs:60' && xl.cols.slice(0, 8).join() === 'SKU,ASIN,Parent ASIN,Brand,Name,Colour and size,Product,Available' && xl.sumOf[0] === xl.sumOf[1] && xl.totals[0][1] === xl.sumOf[0] && xl.brand === 'Ridhi + CPC'
    && /^Sellora_InventoryAge_Ridhi/.test(xl.file) && xl.src.length === 2, xl);
  await Hm(`PK_VIEW_PAGES.age && pkViewDel('age', 'Old pillows')`);

  console.log('== (j) the first sentence, and Actions at a Glance ==');
  await ev('scrollTo(0, 0)');
  const SAY = `(() => { ${VIS} const g = id => document.getElementById(id), t = e => e.innerText.replace(/\\s+/g, ' ').trim(), T = g('ageTable').tFoot; return { h: t(g('ageSay').querySelector('h2')), p: t(g('ageSay').querySelector('p')), on: vis(g('ageSay')) && vis(g('ageFirst')),
    first: g('ageSay').getBoundingClientRect().bottom <= g('ageFirst').getBoundingClientRect().top && g('ageFirst').getBoundingClientRect().bottom <= g('ageKpis').getBoundingClientRect().top, aged: t(document.querySelector('#ageKpis [data-f="aged"] .ag-v b')), year: t(document.querySelector('#ageKpis [data-f="year"] .ag-v b')), card: t(g('ageFirst').querySelector('h3')),
    lines: [...g('ageFirst').querySelectorAll('a.ovf-a')].map(a => ({ t: t(a), href: a.getAttribute('href'), cut: [...a.querySelectorAll('b, small')].some(x => x.scrollWidth > x.clientWidth + 1) })), more: g('ageFirst').querySelector('.ovf-f a').getAttribute('href') }; })()`;
  const s1 = await ev(SAY);
  ok('over the boxes: the sentence, with the figure of the box "Aged 181+ days", and two lines of Actions at a Glance', s1.on && s1.first && s1.h === `${s1.aged} units have sat at Amazon for over six months.` && /^That is \d+% of the [\d,]+ units there\. Storage for all the stock, old and new, is about \$[\d,]+ a month\./.test(s1.p)
    && s1.card === 'Actions at a Glance' && s1.lines.length === 2 && s1.lines[0].t.startsWith(`${s1.year} units are over a year old`) && /costs the most storage/.test(s1.lines[1].t) && / a month$/.test(s1.lines[1].t) && s1.more === '#age?show=aged', s1);
  await shot('inventory-age-first');
  await click('#ageFirst .ovf li:nth-child(1) a');
  await sleep(700);
  const TOP = `(() => { const c = document.getElementById('ageCard').getBoundingClientRect().top, b = document.querySelector('#paneAge .sx-bar').getBoundingClientRect().bottom; return { hash: location.hash, rows: document.querySelectorAll('#ageTable tr.ag-prow').length, kids: document.querySelectorAll('#ageTable tr.ag-kid').length, clear: Math.round(c - b), q: document.getElementById('ageFilter').value }; })()`;
  const g1 = await ev(TOP);
  ok('the first line: its parents alone, in the address too, and the table\'s card under the bar', g1.hash === s1.lines[0].href && g1.hash === '#age?show=year' && g1.rows === 10 && g1.clear >= 0 && g1.clear < 90, g1);
  await ev('history.back()');
  await sleep(600);
  ok('Back: every parent again', (await ev(TOP)).rows === 25, await ev(TOP));
  await ev('scrollTo(0, 0)');
  await click('#ageFirst .ovf li:nth-child(2) a');
  await sleep(700);
  const g2 = await ev(TOP), s2 = await ev(SAY);
  ok('the second line: that parent, already open to its SKUs; the sentence speaks of what is searched, the two lines still of all the stock', /q=B0PAR/.test(g2.hash) && g2.rows === 1 && g2.kids === 2 && g2.clear >= 0 && s2.h.startsWith(`“${g2.q}”: `) && s2.lines[0].t === s1.lines[0].t, { g2, s2 });
  await ev(`location.hash = '#age'`);
  await sleep(600);

  console.log('== (k) names and photos ==');
  const DOT1 = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
  await Hm(`(() => { PNAME.SP = Object.assign({}, PNAME.SP, { B0PARSP023: { v: 'Fern Runner' } }); PX_IMG = Object.assign({}, PX_IMG, { B0SP0230XX: { u: '${DOT1}', c: '', z: '' } }); AGE_MORE.SP = { v: { 'SP-23-S': { c: 'Blue', z: '72 in' } } }; })()`);
  await ev(`location.hash = '#age?q=B0PARSP023'`);
  await sleep(600);
  await click('#ageTable tr.ag-prow td.frz');
  await sleep(300);
  const K = `(() => { ${VIS} const c = [...document.querySelectorAll('#ageTable tbody tr')].map(r => { const d = r.querySelector('.ag-prodc'), i = d.querySelector('.px-pic'); return { t: d.querySelector('.ag-prod').textContent, tip: d.querySelector('.ag-prod').title, sub: (d.querySelector('small') || {}).textContent || '', img: !!i.querySelector('img'), letter: i.textContent, h: Math.round(r.getBoundingClientRect().height), pic: Math.round(i.getBoundingClientRect().height) }; }); return c; })()`;
  const k1 = await ev(K);
  ok('a parent wears its own name and photo; the long title is in its tip', k1.length === 3 && k1[0].t === 'Fern Runner' && k1[0].img && /Sample runner 23|Fern Runner/.test(k1[0].tip) && k1[0].h >= 54 && k1[0].h <= 62, k1);
  ok('…under it each SKU by its colour and size, or by its title; no photo: a letter', k1.slice(1).some(x => x.t === 'Blue · 72 in' && /^B0SP023/.test(x.sub)) && k1.slice(1).some(x => x.t === 'Sample runner 23') && k1.slice(1).some(x => !x.img && x.letter === 'F') && k1.slice(1).every(x => x.pic === 28), k1);
  await shot('inventory-age-names');
  console.log('== (l) the details ==');
  await Hm(`AGE_MORE.SP = { on: { unsellable: true, awd: false, months: true }, v: { 'SP-23-S': { c: 'Blue', z: '72 in', u: 3, r: { '2020-01': 9, '2099-03': 40 } }, 'SP-23-L': { u: 2 } } }`);
  await click('#ageTable tr.ag-prow [data-ago]');
  await sleep(500);
  const DR = `(() => { ${VIS} const d = document.getElementById('pkDrawer'), t = e => e.innerText.replace(/\\s+/g, ' ').trim(); return { on: vis(d), title: t(document.getElementById('pkDrTitle')), sub: t(document.getElementById('pkDrSub')), body: t(document.getElementById('pkDrBody')), rows: d.querySelectorAll('.ag-dt tbody tr').length, kids: document.querySelectorAll('#ageTable tr.ag-kid').length, focus: document.activeElement.id || document.activeElement.dataset.ago || '',
    small: [...d.querySelectorAll('.pk-dr-body *')].filter(e => e.children.length === 0 && vis(e) && e.textContent.trim() && parseFloat(getComputedStyle(e).fontSize) < 12).map(e => e.textContent.trim().slice(0, 20)), wide: document.documentElement.scrollWidth - document.documentElement.clientWidth }; })()`;
  const pn1 = await ev(DR);
  ok('the name opens the details: its SKUs with the oldest stock, the age of the units, the unsellable ones and the month of what is on its way; the parent stays as it was', pn1.on && pn1.title === 'Fern Runner' && pn1.rows === 2 && pn1.kids === 2 && /Unsellable 5/.test(pn1.body) && /Expected Mar 2099 40/.test(pn1.body) && !/2020/.test(pn1.body) && pn1.focus === 'pkDrClose', pn1);
  ok('…what the stock copy does not know is "not known", never 0', /In AWD not known/.test(pn1.body) && /On the way to AWD not known/.test(pn1.body), pn1.body);
  ok('…no text under 12 px in it', !pn1.small.length, pn1.small);
  await shot('inventory-age-details');
  await size(390, 844, true);
  await sleep(300);
  ok('…on a phone nothing is wider than the window', (await ev(DR)).wide <= 1);
  await shot('inventory-age-details-phone');
  await size(1440, 900);
  await key('Escape');
  await sleep(300);
  const pn2 = await ev(DR);
  ok('Esc closes it, and the focus is back on the name', !pn2.on && /^p\|B0PARSP023/.test(pn2.focus), pn2);
  await click('#ageTable tr.ag-kid [data-ago]');
  await sleep(400);
  const pn3 = await ev(DR);
  ok('a SKU\'s name opens that SKU\'s own', pn3.on && pn3.rows === 1 && pn3.kids === 2, pn3);
  await key('Escape');
  await sleep(300);
  await click('#ageViewChild');
  await sleep(300);
  const k2 = await ev(K);
  ok('…Child ASINs: the parent\'s name, with the colour and size under it', k2.length === 2 && k2.every(x => x.t === 'Fern Runner') && k2.some(x => x.sub === 'Blue · 72 in'), k2);
  await click('#ageViewParent');
  await ev(`location.hash = '#age'`);
  await sleep(600);

  console.log('== (h) a kept report that cannot be read ==');
  const seen = `(() => { ${VIS} const g = id => document.getElementById(id); return { say: vis(g('ageUnread')) ? g('ageUnread').innerText.replace(/\\s+/g, ' ').trim() : '', none: /No snapshot yet/.test(g('ageKpis').textContent), table: vis(g('ageCard')),
    wide: document.documentElement.scrollWidth - document.documentElement.clientWidth }; })()`;
  await ev(`window.__FB_REFUSE = p => p.startsWith('age/')`);
  await Hm(`AGE.SP = AGE.CPC = null; AGE_LOADED = false; ensureAge()`);
  await until(`/Could not load the stock reports/.test(document.getElementById('ageUnread').textContent)`, 8000, 'the page says it');
  const f1 = await ev(seen);
  ok('neither brand could be read: said in the page\'s place, with Try again; no "No snapshot yet" and no empty table', /Could not load the stock reports/.test(f1.say) && /Try again/.test(f1.say) && !f1.none && !f1.table, f1);
  await until(`/could not be read/.test(document.querySelector('.sx-dot-btn .sx-dot-txt').textContent)`, 8000, 'the dot').catch(() => {});
  const d1 = await ev(DOT);
  ok('…and the dot is red and says so', d1.level === 'red' && d1.words === 'A stock report could not be read', d1);
  await shot('inventory-age-unread');
  await Hm(`AGE.SP = { cols: ${J(COLS)}, rows: ${J(rowsOf('SP', 24))}, at: new Date() }; delete AGE_UNREAD.SP; renderAge()`);
  const f2 = await ev(seen);
  ok('one brand is there: its figures, and one line over them for the other', /^CPC's last stock report could not be read: .* The figures below are without it\. Try again$/.test(f2.say) && f2.table && !f2.none, f2);
  await size(390, 844, true);
  await sleep(300);
  await shot('inventory-age-unread-phone');
  ok('…nothing wider than a phone', (await ev(seen)).wide <= 1);
  await size(1440, 900);
  await ev(`window.__FB_REFUSE = null`);
  await click('#ageUnread [data-pkretry]');
  await until(`document.getElementById('ageUnread').classList.contains('hide')`, 8000, 'read again');
  ok('Try again, and it can be read: the words go', (await ev(seen)).say === '');
  await Hm(`AGE.SP = { cols: ${J(COLS)}, rows: ${J(rowsOf('SP', 24))}, at: new Date(), left: 12 }; renderAge()`);
  const lf = await H.txt('#ageSub');
  await Hm(`AGE.SP.left = 0; renderAge()`);
  ok('SKUs that did not fit when the report was saved are counted beside the table; none, and nothing is said', /12 SKUs with the fewest units did not fit and are not in these figures/.test(lf) && !/did not fit/.test(await H.txt('#ageSub')), lf);

  console.log('== (f) the page after it, and the off switch ==');
  await Hm(`showTab('dash')`);
  await sleep(500);
  ok('the Dashboard is not in the look', !(await ev(`document.body.classList.contains('sx-ads')`)));
  ok('no error on any page', !errs.length, errs.slice(0, 3).join(' | '));
  await ev(`localStorage.setItem('sellora.layout', 'classic')`);
  await H.send('Page.reload');
  await H.signedIn();
  await page();
  const c = await ev(`(() => { ${VIS} const P = document.getElementById('paneAge'); return { bar: !!P.querySelector('.sx-bar'), old: vis(P.querySelector('.ag-toolbar')), meta: vis(P.querySelector('.ag-meta')), when: !!document.getElementById('ageWhen').closest('.ag-meta'), first: vis(document.getElementById('ageSay')) || vis(document.getElementById('ageFirst')), rows: document.querySelectorAll('#ageTable tbody tr').length }; })()`);
  ok('classic: the card, the line above it and the table, as before', !c.bar && c.old && c.meta && c.when && !c.first && c.rows === 25, c);
  await ev(`localStorage.removeItem('sellora.layout')`);
  console.log('  (screenshots in ' + H.OUT + ')');

  console.log(`\n${pass} passed, ${fail} failed`);
  H.stop();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); if (H) H.stop(); console.log(`\n${pass} passed, ${fail + 1} failed`); process.exit(1); });
