/* OUR OWN TEST: Sales → Analyse → Parent Listing Review, redesigned (21 Dec 2026, Vansh), in a real browser (headless Chrome) with
 * real clicks. The page, the stand-in backend and the in-memory Firebase come from tests/sellora-variation-harness.js; the made-up
 * catalogue (both brands, parents with 4 sizes each, every cache the page reads) from tests/sellora-plr-fixture.js. Every outside
 * address is blocked: nothing goes to Amazon, Supabase, Firebase, Claude or mail. The server and Chrome start here and stop at the end.
 * What it checks:
 *   - SPEED: the first rows on screen in under 1 s (cold, and from the kept copy on a new visit); 25 rows first, the next pages in the
 *     background, the rest when scrolled to; a size row is built only when its parent is opened;
 *   - THE TABLE: the four groups and the 13 default columns, the TOTAL row, the product cell (photo, name, "4 sizes ▸", parent ASIN
 *     linking to Amazon), the share bars;
 *   - THE TOGGLES: Week · Month · Quarter · Year to date · Custom range; Compare with previous · last year · 6-week average · none;
 *     refused pairs greyed with the reason on hover; the address holds the choice (Back / Forward work), the person's choice is kept;
 *     a period with no ad figures shows "—" with the reason, never $0;
 *   - EXPAND sizes (every column, the sizes' shares of the parent's ad spend add up to 100%), SORT (both ways, "—" last);
 *   - THE COLUMN PICKER: hide a column, show a whole group, kept after a reload, Reset;
 *   - EXPORT (Excel): every column and every size, whatever the picker shows;
 *   - (21 Dec 2026) THE SUMMARY STRIP in place of the old cards and sentence; "Show weekly table" (the WOW table, exportable);
 *     WEEK BY WEEK: the view switch, Avg + one column per week (newest on the right, scrolled to), the month bands, the TACoS line,
 *     the colours, the event columns, deal badges, "—" with the reason; the metric, periods and threshold switch with no new request;
 *     open a parent; THE CHANGE LOG: open it from a parent, add a change (stand-in backend), its before / after, the ● marker in the
 *     grid, the "not set up yet" state; the Table's deal icon;
 *   - phone width (the table scrolls sideways, the Product column stays put), dark, no page error, nothing written to Firebase.
 * Without Chrome (or a Node without WebSocket): SKIP, exit 0, except in CI (CI=true), where it is required.
 * Screenshots: PLR_SHOTS=<dir>, else <OS temp>/sellora-plr-chrome.   CHROME=<path> for another browser.
 *   node tests/sellora-plr-chrome-test.js */
'use strict';
const os = require('os'), path = require('path');
const { canRun, start, sleep } = require('./sellora-variation-harness.js');
const FX = require('./sellora-plr-fixture.js');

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

// a CI machine is slower and shared: the "under 1 s" promise is checked on a normal PC, with room on CI
const FAST = process.env.CI ? 3000 : 1000;
const F = FX.build({ parents: 60, kids: 4 });

let H = null;
(async () => {
  H = await start({ docs: F.docs, backend: F.backend, out: process.env.PLR_SHOTS || path.join(os.tmpdir(), 'sellora-plr-chrome') });
  const { errs, send, ev, Hm, until, txt, click, hover, shot, size, theme, signedIn, BASE } = H;
  const rows = () => ev(`document.querySelectorAll('#plTable tr.plr-row').length`);
  const heads = () => ev(`[...document.querySelectorAll('#plTable tr.plr-hd th')].map(t => t.textContent.replace(/[↑↓]/g, '').trim())`);
  const hash = () => ev('decodeURIComponent(location.hash)');
  const live = () => until(`!!document.querySelector('#plTable tr.plr-row') && !document.getElementById('plTable').hasAttribute('aria-busy')`, 20000, 'the table drawn from the figures');
  const settled = async () => { await live(); await sleep(250); };
  const pill = (attr, k) => `#plPeriod [data-plr-${attr}="${k}"]`;
  const pillOn = attr => ev(`(document.querySelector('#plPeriod [data-plr-${attr}][aria-checked="true"]') || {}).dataset ? document.querySelector('#plPeriod [data-plr-${attr}][aria-checked="true"]').getAttribute('data-plr-${attr}') : ''`);
  const msg = () => txt('#plMsg');
  // a real new visit (a page load; going from #plaudit?… to #plaudit would only change the address)
  const reload = async url => { await send('Page.navigate', { url: 'about:blank' }); await sleep(150); await send('Page.navigate', { url: BASE + url }); await signedIn(); };

  console.log('== first visit: speed, the table, the address ==');
  await send('Page.navigate', { url: BASE + '/' });
  await signedIn();
  await theme('light');
  const t0 = await Hm(`(async () => { const t0 = performance.now(); showTab('plaudit');
    while (!document.querySelector('#plTable tr.plr-row') && performance.now() - t0 < 20000) await new Promise(r => setTimeout(r, 10));
    return Math.round(performance.now() - t0); })()`);
  ok(`the first rows are on screen in under ${FAST / 1000} s on a first visit (${t0} ms, 120 parents × 4 sizes)`, t0 < FAST, t0);
  await settled();
  eq('the page title', await txt('#pageTitle'), 'Parent Listing Review');
  eq('the address holds the view: Both brands, Week, against the 6-week average', await hash(), '#plaudit?b=ALL&p=week&c=avg6');
  eq('the groups, in order, over their columns', await ev(`[...document.querySelectorAll('#plTable tr.plr-grp th')].map(t => t.textContent + ':' + t.colSpan)`),
    ['Product:1', 'Sales:6', 'Advertising:4', 'Stock:2']);
  eq('the 13 default columns', await heads(), ['Product', 'Sales', 'Share of sales', 'Change', 'Units', 'Sessions', 'Conversion', 'Ad spend', 'Share of total ad spend', 'ACoS', 'TACoS', 'Stock', 'Days of stock']);
  ok('a TOTAL row at the top, counting the parents shown', /^TOTAL \d+ parents?/.test(await txt('#plTable tr.plr-tot th')), await txt('#plTable tr.plr-tot th'));
  ok('sorted by Sales ↓ by default', (await ev(`document.querySelector('#plTable tr.plr-hd th.plr-c-s').getAttribute('aria-sort')`)) === 'descending');
  ok('the message line names the week and the comparison', /^\w{3} \d+–\d+, \d{4} · against 6-week average \(/.test(await msg()), await msg());
  const cell = await ev(`(() => { const th = document.querySelector('#plTable tr.plr-row th.plr-prod'); return { img: !!th.querySelector('img.plr-pic'), name: th.querySelector('.plr-name').textContent,
    chip: th.querySelector('.plr-chip').textContent.trim(), exp: th.querySelector('.plr-chip').getAttribute('aria-expanded'), a: th.querySelector('a.plr-asin').href, at: th.querySelector('a.plr-asin').target }; })()`);
  ok('the product cell: photo, parent name, "4 sizes ▸", the parent ASIN linking to Amazon (new tab)', cell.img && /tablecloth|pillow/.test(cell.name) && cell.chip === '4 sizes ▸'
    && cell.exp === 'false' && /^https:\/\/www\.amazon\.com\/dp\/P[RC]\d{5}X$/.test(cell.a) && cell.at === '_blank', JSON.stringify(cell));
  ok('share bars in Share of sales and Share of total ad spend', (await ev(`document.querySelectorAll('#plTable tr.plr-row td.plr-c-share .plr-bar i, #plTable tr.plr-row td.plr-c-spShare .plr-bar i').length`)) >= 2);
  ok('a warning dot on a parent spending far more on ads than it earns', (await ev(`document.querySelectorAll('#plTable .plr-dot').length`)) > 0);
  ok('no size row is built before a parent is opened', (await ev(`document.querySelectorAll('#plTable tr.plr-kid').length`)) === 0);
  const strip = await ev(`[...document.querySelectorAll('#plIns .plw-st > span')].map(x => x.textContent)`);
  ok('the summary strip on top: the sheet\'s 17 figures for the week', strip.length === 17 && strip[0] === 'Sessions' && strip.includes('Cost per ad order') && strip[16] === 'Organic sales', strip.join('|'));
  ok('the old sentence, figure cards and action cards are gone', !(await ev(`!!document.querySelector('.plrx-cards, .plrx-kpis, .plrx-story, [data-plrx-card]')`)) && !/Biggest worry/.test(await txt('#panePlaudit')));
  ok('the strip compares with the period chosen (a change % under a figure)', (await ev(`document.querySelectorAll('#plIns .plw-sch').length`)) > 5);
  await shot('01-week-light');

  console.log('== paging: the first page at once, more in the background, the rest when scrolled to ==');
  await ev(`(() => { const s = document.getElementById('plAct'); s.value = 'ALL'; s.dispatchEvent(new Event('change', { bubbles: true })); s.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await sleep(40);
  await until(`document.querySelectorAll('#plTable tr.plr-row').length >= 75`, 4000, 'two background pages');
  const all = await Hm('PLR.rows.length');
  ok(`25 rows first, then two more pages in the background (${await rows()} of ${all})`, (await rows()) === 75 && all === 120, await rows());
  for (let i = 0; i < 12 && (await rows()) < 120; i++) { await ev(`(() => { const w = document.getElementById('plWrap'); w.scrollTop = w.scrollHeight; })()`); await sleep(150); }
  ok('the rest when scrolled to (120 parents, no "more" row left)', (await rows()) === 120 && !(await ev(`!!document.querySelector('#plTable tr.plr-more')`)));
  await ev(`document.getElementById('plWrap').scrollTop = 0`);

  console.log('== expand a parent\'s sizes ==');
  await click('#plTable tr.plr-row .plr-chip');
  const kids = await ev(`(() => { const r = document.querySelector('#plTable tr.plr-row'), k = [...document.querySelectorAll('#plTable tr.plr-kid')];
    return { n: k.length, same: k.every(x => x.cells.length === r.cells.length), after: !!k.length && r.nextElementSibling === k[0], exp: r.querySelector('.plr-chip').getAttribute('aria-expanded'),
      first: k[0] && k[0].querySelector('.plr-name').textContent }; })()`);
  ok('"4 sizes ▸" opens 4 size rows right under the parent, each with every column', kids.n === 4 && kids.same && kids.after && kids.exp === 'true', JSON.stringify(kids));
  ok('a size row names the size and colour', /60x|Round|52x52/.test(kids.first || ''), kids.first);
  const shares = await Hm(`PLR.rows.filter(r => r.sp > 0).slice(0, 10).map(r => r.kids.reduce((t, k) => t + (k.spPar || 0), 0))`);
  ok('a parent\'s sizes add up to 100% of its ad spend', shares.length > 0 && shares.every(x => Math.abs(x - 1) < 1e-9), JSON.stringify(shares));
  await shot('02-sizes-open');
  await click('#plTable tr.plr-row .plr-chip');
  ok('…and close again', (await ev(`document.querySelectorAll('#plTable tr.plr-kid').length`)) === 0);

  console.log('== sort ==');
  await click('#plTable tr.plr-hd [data-pl-sort="u"]');
  const units = () => Hm(`PLR.rows.map(r => r.u)`);
  let u = await units();
  ok('Units ↓ on the first click', u.every((x, i) => !i || u[i - 1] >= x) && (await ev(`document.querySelector('#plTable tr.plr-hd th.plr-c-u').getAttribute('aria-sort')`)) === 'descending');
  await click('#plTable tr.plr-hd [data-pl-sort="u"]');
  u = await units();
  ok('Units ↑ on the second', u.every((x, i) => !i || u[i - 1] <= x) && (await ev(`document.querySelector('#plTable tr.plr-hd th.plr-c-u').getAttribute('aria-sort')`)) === 'ascending');
  await click('#plTable tr.plr-hd [data-pl-sort="acos"]');
  const ac = await Hm(`PLR.rows.map(r => r.acos)`), firstNull = ac.indexOf(null);
  ok('ACoS ↓ with the parents without ads ("—") last', firstNull > 0 && ac.slice(firstNull).every(x => x == null) && ac.slice(0, firstNull).every((x, i, a) => !i || a[i - 1] >= x), JSON.stringify(ac.slice(firstNull - 2, firstNull + 2)));
  await click('#plTable tr.plr-hd [data-pl-sort="s"]');

  console.log('== the toggles, the address, Back / Forward ==');
  const yoyWk = await ev(`(() => { const b = document.querySelector('${pill('c', 'yoy')}'); return { dis: b.getAttribute('aria-disabled'), title: b.title }; })()`);
  ok('Week: "Same period last year" is greyed, with the reason on hover', yoyWk.dis === 'true' && /26 weeks/.test(yoyWk.title), JSON.stringify(yoyWk));
  await click(pill('c', 'yoy'));
  eq('…and clicking it changes nothing', await pillOn('c'), 'avg6');
  await click(pill('c', 'prev'));
  ok('Week against the previous week', /· against \w{3} \d+–\d+, \d{4}$/.test(await msg()) && (await hash()).endsWith('p=week&c=prev'), await msg());
  await click(pill('p', 'month'));
  await settled();
  ok('Month: the latest complete month against the one before (month-on-month)', /^\w{3} \d{4} · against \w{3} \d{4}/.test(await msg()) && /p=month&c=prev/.test(await hash()), (await msg()) + ' ' + (await hash()));
  ok('Month: "6-week average" is greyed, with the reason', (await ev(`document.querySelector('${pill('c', 'avg6')}').getAttribute('aria-disabled')`)) === 'true'
    && /weekly baseline/.test(await ev(`document.querySelector('${pill('c', 'avg6')}').title`)));
  ok('a picker of complete months, the latest first', /\(latest\)$/.test(await ev(`document.querySelector('#plPick').options[0].textContent`)) && (await ev(`document.querySelector('#plPick').options.length`)) >= 6);
  await until(`!/building the reports|Asking Amazon/.test(document.getElementById('plMsg').textContent)`, 20000, 'the monthly ad reports');
  await settled();
  ok('the latest month has its ad figures once Amazon\'s monthly reports are in', /\$[\d,]+/.test(await txt('#plTable tr.plr-tot td.plr-c-sp')), await txt('#plTable tr.plr-tot td.plr-c-sp'));
  await click(pill('c', 'yoy'));
  await settled();
  const lyMsg = await msg();
  ok('Month against the same month last year', /^(\w{3}) (\d{4}) · against \1 (\d{4})/.test(lyMsg) && +lyMsg.match(/^(\w{3}) (\d{4})/)[2] - 1 === +lyMsg.match(/against \w{3} (\d{4})/)[1], lyMsg);
  const spCh = await ev(`(() => { const n = document.querySelector('#plTable tr.plr-row td.plr-c-spCh .plr-na'); return n ? n.title : ''; })()`);
  // ad spend change is not a default column: show it for a moment through the picker's own code
  await Hm(`plrColsSet([...PLR.cols, 'spCh'].filter(k => k !== 'product'))`);
  await settled();
  const spChWhy = await ev(`(() => { const n = document.querySelector('#plTable tr.plr-row td.plr-c-spCh .plr-na'); return n ? n.title : ''; })()`);
  ok('last year\'s ad spend is older than Amazon keeps: Ad spend change is "—" with the reason, never 0', /95 days|No ad figures/.test(spChWhy), spCh + ' | ' + spChWhy);
  await Hm(`plrColsSet([...PLR.cols].filter(k => k !== 'product' && k !== 'spCh'))`);
  await ev('history.back()');
  await until(`/c=prev/.test(location.hash) && document.querySelector('${pill('c', 'prev')}').getAttribute('aria-checked') === 'true'`, 5000, 'Back');
  await settled();
  ok('Back returns to Month against the previous month (pills and table follow)', /p=month&c=prev/.test(await hash()) && /· against \w{3} \d{4}/.test(await msg()), await hash());
  await ev('history.forward()');
  await until(`/c=yoy/.test(location.hash) && document.querySelector('${pill('c', 'yoy')}').getAttribute('aria-checked') === 'true'`, 5000, 'Forward');
  ok('Forward goes to last year again', true);
  // an old month: Amazon keeps about 95 days of ad reports, so no ad figures: "—" with the reason, not $0
  await ev(`(() => { const s = document.getElementById('plPick'); s.value = s.options[s.options.length - 1].value; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await settled();
  const oldSp = await ev(`(() => { const td = document.querySelector('#plTable tr.plr-row td.plr-c-sp'); const n = td.querySelector('.plr-na'); return { t: td.textContent.trim(), why: n ? n.title : '' }; })()`);
  ok('an old month shows ad spend "—" with the reason on hover, never $0', oldSp.t === '—' && /95 days/.test(oldSp.why), JSON.stringify(oldSp));
  ok('…and the summary strip\'s Ad spend says "—" with the same reason', /95 days/.test(await ev(`(() => { const t = [...document.querySelectorAll('#plIns .plw-st')].find(x => x.querySelector('span').textContent === 'Ad spend'); return t ? t.title + ' ' + t.textContent : ''; })()`)));
  ok('…and the address holds that month', /k=\d{4}-\d{2}/.test(await hash()), await hash());
  await click(pill('p', 'quarter'));
  await settled();
  ok('Quarter against the quarter before (quarter-on-quarter)', /^Q\d \d{4} · against Q\d \d{4}/.test(await msg()), await msg());
  await click(pill('p', 'ytd'));
  await settled();
  ok('Year to date: against the same months last year; "Previous period" greyed', /^Year to date · Jan(–\w{3})? \d{4} · against /.test(await msg()) && (await pillOn('c')) === 'yoy'
    && (await ev(`document.querySelector('${pill('c', 'prev')}').getAttribute('aria-disabled')`)) === 'true', await msg());
  await click(pill('p', 'custom'));
  await settled();
  const rng = await ev(`({ f: document.getElementById('plFrom').value, t: document.getElementById('plTo').value })`);
  ok('Custom range starts on the last complete week, with two date pickers', rng.f === FX.LAST && rng.t === FX.add(FX.LAST, 6), JSON.stringify(rng));
  await ev(`(() => { const f = document.getElementById('plFrom'), t = document.getElementById('plTo'); f.value = ${JSON.stringify(FX.add(FX.YEST, -9))}; t.value = ${JSON.stringify(FX.add(FX.YEST, -1))};
    t.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await settled();
  ok('the same days last year are older than the 45 days of daily figures: no comparison, with the reason', /no comparison: .*45 days/.test(await msg()), await msg());
  await click(pill('c', 'prev'));
  await settled();
  ok('a 9-day custom range against the 9 days before it', /^\w{3} \d+ – \w{3} \d+, \d{4} · against \w{3} \d+ – \w{3} \d+, \d{4} \(the 9 days before\)$/.test(await msg()) && /from=.*&to=/.test(await hash()), await msg());
  const ss = await ev(`(() => { const n = document.querySelector('#plTable tr.plr-row td.plr-c-ss .plr-na'); return n ? n.title : ''; })()`);
  ok('days that are not whole weeks have no sessions: "—" with the reason', /whole weeks/.test(ss), ss);
  await click(pill('c', 'none'));
  await settled();
  ok('Compare with None: no comparison, Change "—" saying so', /No comparison chosen/.test(await ev(`document.querySelector('#plTable tr.plr-row td.plr-c-ch .plr-na').title`)));
  await shot('03-custom-none');

  console.log('== the choice is kept for the person ==');
  await click(pill('p', 'month'));
  await settled();
  ok('Month keeps "None" (a pair Month can have)', (await pillOn('c')) === 'none');
  await click(pill('c', 'prev'));
  await settled();
  await reload('/#plaudit');
  await settled();
  ok('a new visit to plain #plaudit opens the last choice (Month, previous period)', (await pillOn('p')) === 'month' && (await pillOn('c')) === 'prev' && /p=month&c=prev/.test(await hash()), await hash());

  console.log('== the column picker ==');
  await click('#plCols');
  ok('the picker opens with the groups and their columns', !(await ev(`document.getElementById('plColsPop').hidden`)) && (await ev(`document.querySelectorAll('#plColsPop fieldset').length`)) === 3
    && (await ev(`document.querySelectorAll('#plColsPop input[data-plr-col]').length`)) === 23);
  await click('#plColsPop input[data-plr-col="u"]');
  ok('unticking Units hides it', !(await heads()).includes('Units'));
  await click('#plColsPop input[data-plr-grp="ads"]');
  const h2 = await heads();
  ok('ticking Advertising shows all 15 of its columns', ['Ad spend', 'Share of total ad spend', 'Share of parent\'s ad spend', 'Ad spend change', 'Ad sales', 'Ad share of sales', 'ACoS', 'TACoS', 'ROAS',
    'Impressions', 'Clicks', 'CTR', 'CPC', 'Ad orders', 'Ad conversion'].every(x => h2.includes(x)), h2.join('|'));
  ok('…the group header spans them', /Advertising:15/.test((await ev(`[...document.querySelectorAll('#plTable tr.plr-grp th')].map(t => t.textContent + ':' + t.colSpan)`)).join()));
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  ok('Escape closes the picker', await ev(`document.getElementById('plColsPop').hidden`));
  await shot('04-all-ad-columns');
  await reload('/#plaudit');
  await settled();
  const h3 = await heads();
  ok('the chosen columns are kept after a reload', !h3.includes('Units') && h3.includes('Impressions'), h3.join('|'));

  console.log('== Export (Excel): every column, every size ==');
  await Hm(`(pkXlsxSave = (name, sheets) => { window.__xl = { name, sheets }; return null; }, 1)`);
  await click('#plExport');
  const xl = await ev(`(() => { const s = window.__xl.sheets.find(x => /Parent Listing/.test(x.name)); return { name: window.__xl.name, heads: s.cols.map(c => c.h), lv: s.rows.map(r => r[0]) }; })()`);
  const nPar = await Hm('PLR.rows.length'), nKid = await Hm('PLR.rows.reduce((t, r) => t + r.kids.length, 0)');
  ok('the file is written', /\.xlsx$/.test(xl.name), xl.name);
  ok('the TOTAL, every parent shown and every size under it', xl.lv[0] === 'TOTAL' && xl.lv.filter(x => x === 'Parent').length === nPar && xl.lv.filter(x => x === 'Size').length === nKid,
    `${xl.lv.filter(x => x === 'Parent').length}/${nPar} parents, ${xl.lv.filter(x => x === 'Size').length}/${nKid} sizes`);
  ok('every column, the hidden ones too (Units is hidden on screen)', ['Units', 'Sessions', 'Conversion %', 'Share of parent\'s ad spend %', 'Impressions', 'CPC', 'Ad conversion %', 'Days of stock',
    'Change %', 'Change $', 'Ad spend change %', 'Ad spend change $', 'Parent ASIN', 'ASIN', 'SKU', 'Size', 'Colour'].every(h => xl.heads.includes(h)), xl.heads.join('|'));
  ok('the message line says what was written', /^Downloaded .*\.xlsx \([\d,]+ rows: parents and their sizes\)/.test(await msg()), await msg());

  await click('#plCols');
  await click('#plColsPop [data-plr-cols="reset"]');
  eq('Reset brings back the 13 default columns', (await heads()).length, 13);
  await click('#plColsPop [data-plr-cols="close"]');

  console.log('== a new visit: from the kept copy, under a second ==');
  await click(pill('p', 'week'));
  await settled();
  await sleep(3200);                                   // the kept copy is written at most every 3 s
  await Hm('plrSnapSave()');
  await reload('/');
  const t1 = await Hm(`(async () => { const t0 = performance.now(); showTab('plaudit');
    while (!document.querySelector('#plTable tr.plr-row') && performance.now() - t0 < 20000) await new Promise(r => setTimeout(r, 5));
    return { ms: Math.round(performance.now() - t0), busy: document.getElementById('plTable').hasAttribute('aria-busy') }; })()`);
  ok(`on a new visit the first rows are on screen in under ${FAST / 1000} s (${t1.ms} ms)`, t1.ms < FAST, JSON.stringify(t1));
  await settled();
  ok('…then the fresh figures replace the kept copy (no "updating…" left)', !/updating…/.test(await msg()), await msg());
  ok('changing a toggle needs no new download of the nightly caches', await (async () => {
    const n0 = H.LOG.filter(x => x.q.cache).length;
    await click(pill('c', 'prev')); await settled(); await click(pill('c', 'avg6')); await settled();
    return H.LOG.filter(x => x.q.cache).length === n0;
  })());

  console.log('== search ==');
  await ev(`(() => { const s = document.getElementById('plFilter'); s.value = 'PC00003X'; s.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await sleep(400);
  ok('a search finds the one parent', (await rows()) === 1 && /PC00003X/.test(await txt('#plTable tr.plr-row')), await rows());
  await ev(`(() => { const s = document.getElementById('plFilter'); s.value = ''; s.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await sleep(400);

  console.log('== the Table view: a deal icon on a parent with a deal in the period ==');
  await ev(`(() => { const s = document.getElementById('plAct'); s.value = 'ALL'; s.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await settled();
  const dealIco = await ev(`(() => { const r = document.querySelector('#plTable tr[data-pl-row="SP|PR00000X"]'); const i = r && r.querySelector('.plw-dealico'); return i ? i.title : ''; })()`);
  ok('the top Ridhi parent shows the deal icon, the deal named on hover', /Lightning Deal 20%/.test(dealIco), dealIco);

  console.log('== the WOW table ==');
  await click('#plWowBtn');
  await until(`!document.getElementById('plWow').hidden && !!document.querySelector('#plWow tbody tr')`, 4000, 'the WOW table');
  const wow = await ev(`(() => { const r = [...document.querySelectorAll('#plWow tbody tr')]; return { n: r.length, first: r[0].querySelector('th').textContent, heads: [...document.querySelectorAll('#plWow thead th')].map(t => t.textContent) }; })()`);
  ok('one row per week (12) under an Avg row on top, with the Growth % columns', wow.n === 13 && /^Avg/.test(wow.first) && wow.heads.includes('Total sales growth') && wow.heads.includes('Cost per ad order'), JSON.stringify(wow));
  await Hm(`(pkXlsxSave = (name, sheets) => { window.__xl = { name, sheets }; return null; }, 1)`);
  await click('#plWowXl');
  const wx = await ev(`(() => { const s = window.__xl.sheets.find(x => /Week on week/.test(x.name)); return s ? { n: s.rows.length, first: s.rows[0][0] } : null; })()`);
  ok('…exported to Excel (the Avg row first)', wx && wx.n === 13 && /^Avg/.test(wx.first), JSON.stringify(wx));
  await click('#plWowBtn');
  ok('…and hidden again', await ev(`document.getElementById('plWow').hidden`));

  console.log('== Week by week ==');
  const tw = await Hm(`(async () => { const t0 = performance.now(); document.querySelector('#plViewSeg [data-plr-v="wbw"]').click();
    while (!document.querySelector('#plwTable tr.plw-row') && performance.now() - t0 < 20000) await new Promise(r => setTimeout(r, 5));
    return Math.round(performance.now() - t0); })()`);
  ok(`switching to Week by week: the first rows in under ${FAST / 1000} s (${tw} ms)`, tw < FAST, tw);
  await sleep(300);
  ok('the address and the switch say Week by week; the Table is hidden', /v=wbw/.test(await hash()) && (await ev(`document.getElementById('plWrap').hidden && !document.getElementById('plwWrap').hidden`))
    && (await ev(`document.querySelector('#plViewSeg [data-plr-v="wbw"]').getAttribute('aria-checked')`)) === 'true', await hash());
  ok('the Action filter and the column picker belong to the Table (hidden here)', await ev(`document.getElementById('plAct').hidden && document.getElementById('plCols').parentNode.hidden`));
  const g = await ev(`(() => { const hd = [...document.querySelectorAll('#plwTable tr.plr-hd th')]; return { cols: hd.map(t => t.textContent.replace(/[↑↓]/g, '').trim()), p: hd.filter(t => t.classList.contains('plw-p')).length,
    ev: hd.filter(t => t.classList.contains('plw-ev')).map(t => t.textContent), bands: document.querySelectorAll('#plwTable th.plw-band').length }; })()`);
  const nEv = await Hm('PLW.events.length');
  ok('Product, Avg, then 12 weeks (oldest on the left, newest on the right)', g.cols[0] === 'Product' && g.cols[1] === 'Avg' && g.p === 12 && (await Hm('PLW.P.keys[11]')) === FX.LAST, JSON.stringify(g.cols.slice(0, 4)));
  ok('a light band per month over the weeks', g.bands >= 3, g.bands);
  ok('sale events inside the 12 weeks get their own narrow column (' + nEv + ': ' + g.ev.join(', ') + ')', g.ev.length === nEv);
  const sc = await ev(`(() => { const w = document.getElementById('plwWrap'); return { l: w.scrollLeft, max: w.scrollWidth - w.clientWidth }; })()`);
  ok('opened scrolled to the newest week', sc.max <= 0 || sc.l >= sc.max - 2, JSON.stringify(sc));
  const rowsW = await ev(`document.querySelectorAll('#plwTable tr.plw-row').length`), tac = await ev(`[...document.querySelectorAll('#plwTable tr.plw-tacos')].map(r => r.querySelector('th').textContent)`);
  ok('a thin "↳ TACoS" line under every parent', rowsW >= 25 && tac.length === rowsW && tac.every(x => x === '↳ TACoS'), rowsW + '/' + tac.length);
  const top = await ev(`(() => { const r = document.querySelector('#plwTable tr.plw-row'); return { key: r.dataset.plwRow, cat: (r.querySelector('.plw-cat') || {}).textContent, ch: !!r.querySelector('[data-chl-open]'), chip: r.querySelector('.plr-chip').textContent.trim() }; })()`);
  ok('rows sorted by the Avg of Sales: the top Ridhi parent first, with its category, "4 sizes ▸" and a Changes button', top.key === 'SP|PR00000X' && top.cat === 'Tablecloth' && top.ch && top.chip === '4 sizes ▸', JSON.stringify(top));
  const deal = await ev(`(() => { const r = document.querySelector('#plwTable tr[data-plw-row="SP|PR00000X"]'); const c = [...r.querySelectorAll('td.plw-c:not(.plw-ev):not(.plw-avg)')]; const d = c[c.length - 1].querySelector('.plw-deals'); return d ? { t: d.textContent, tip: d.title } : null; })()`);
  ok('a deal badge "LD" in the week of the Lightning Deal, the deal named on hover', deal && deal.t === 'LD' && /Lightning Deal 20%/.test(deal.tip), JSON.stringify(deal));
  const kid7 = await ev(`(() => { const r = document.querySelector('#plwTable tr[data-plw-row="SP|PR00001X"]'); return !!r; })()`);
  ok('the second Ridhi parent is drawn too', kid7);
  // the metric switch, the periods and the threshold: from the figures in memory, no request
  const n0 = H.LOG.length;
  await click('#plWbwBar [data-plw-m="ss"]');
  ok('Sessions: the parents that lost 70 % of their traffic last week are red in the newest column', (await ev(`[...document.querySelectorAll('#plwTable tr.plw-row')].filter(r => { const c = [...r.querySelectorAll('td.plw-c:not(.plw-ev):not(.plw-avg)')]; return c[c.length - 1].classList.contains('plw-dn'); }).length`)) > 0);
  await click('#plWbwBar [data-plw-m="cvr"]');
  ok('CVR: the same parents (same units, 70 % fewer sessions) are green', (await ev(`[...document.querySelectorAll('#plwTable tr.plw-row')].filter(r => { const c = [...r.querySelectorAll('td.plw-c:not(.plw-ev):not(.plw-avg)')]; return c[c.length - 1].classList.contains('plw-up'); }).length`)) > 0);
  await click('#plWbwBar [data-plw-m="sp"]');
  await ev(`(() => { const s = document.getElementById('plwN'); s.value = '24'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await sleep(100);
  const old = await ev(`(() => { const r = document.querySelector('#plwTable tr.plw-row'); const c = r.querySelectorAll('td.plw-c:not(.plw-avg)'); const n = c[0].querySelector('.plr-na'); return { t: c[0].textContent.trim(), why: n ? n.title : '', cols: document.querySelectorAll('#plwTable th.plw-p').length }; })()`);
  ok('24 weeks of Ad spend: the oldest weeks are "—" saying weekly ad figures are kept ~13 weeks, never $0', old.cols === 24 && old.t.startsWith('—') && /13 weeks/.test(old.why), JSON.stringify(old));
  await ev(`(() => { const s = document.getElementById('plwT'); s.value = '5'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await click('#plWbwBar [data-plw-m="op"]');
  const opc = await ev(`(() => { const c = [...document.querySelectorAll('#plwTable tr.plw-row td.plw-c:not(.plw-avg)')].map(x => x.textContent).find(t => /^Ad \\d+% \\/ Org \\d+%/.test(t)); return c || ''; })()`);
  ok('Organic vs Paid shows "Ad n% / Org n%"', /^Ad \d+% \/ Org \d+%/.test(opc), opc);
  ok('switching metric, periods and threshold asked the backend nothing', H.LOG.length === n0, (H.LOG.length - n0) + ' requests');
  ok('…and redrew at once (' + (await Hm('PLW.lastMs')) + ' ms)', (await Hm('PLW.lastMs')) < 300);
  ok('the address keeps the Week by week choice', /v=wbw/.test(await hash()) && /m=op/.test(await hash()) && /n=24/.test(await hash()) && /t=5/.test(await hash()), await hash());
  await click('#plWbwBar [data-plw-m="s"]');
  await ev(`(() => { const s = document.getElementById('plwN'); s.value = '12'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await sleep(100);
  // sort by the newest week
  await click(`#plwTable [data-plw-sort="${FX.LAST}"]`);
  ok('sort by the newest week (↓)', (await ev(`document.querySelector('#plwTable [data-plw-sort="${FX.LAST}"]').closest('th').getAttribute('aria-sort')`)) === 'descending');
  await click('#plwTable [data-plw-sort="avg"]');
  // open a parent
  await click('#plwTable tr.plw-row .plr-chip');
  const wk = await ev(`(() => { const r = document.querySelector('#plwTable tr.plw-row'); return { n: document.querySelectorAll('#plwTable tr.plw-kid').length, same: [...document.querySelectorAll('#plwTable tr.plw-kid')].every(k => k.cells.length === r.cells.length) }; })()`);
  ok('"4 sizes ▸" opens its 4 sizes, each with every period', wk.n === 4 && wk.same, JSON.stringify(wk));
  await shot('08-week-by-week');
  // Export (Excel) of the grid
  await click('#plExport');
  const gx = await ev(`(() => { const s = window.__xl.sheets.find(x => /Week by week/.test(x.name)); return s ? { heads: s.cols.map(c => c.h).slice(0, 8), lv: [...new Set(s.rows.map(r => r[0]))] } : null; })()`);
  ok('Export writes every parent, its TACoS line and its sizes, one column per week', gx && gx.heads[6] === 'Avg' && gx.lv.includes('Parent · Sales $') && gx.lv.includes('TACoS %') && gx.lv.includes('Size · Sales $'), JSON.stringify(gx));

  console.log('== the change log ==');
  await click('#plwTable tr[data-plw-row="SP|PR00000X"] .plw-chbtn');
  await until(`!document.getElementById('plChlog').hidden && !!document.querySelector('#plChlog [data-chl="add"]')`, 5000, 'the change log panel');
  ok('the Changes button opens the change log filtered on that parent', (await ev(`document.querySelector('#plChlog [data-chl-f="asin"]').value`)) === 'PR00000X' && /No changes/.test(await txt('#plChlog .chl-b')), await txt('#plChlog .chl-b'));
  await click('#plChlog [data-chl="add"]');
  const cday = FX.add(FX.LAST, 2);
  await ev(`(() => { const f = document.getElementById('chlForm'); f.elements.change_date.value = '${cday}'; f.elements.asin.value = 'BR0000000K'; f.elements.change_type.value = 'Images'; f.elements.status.value = 'Done';
    f.elements.what.value = 'New main image'; f.elements.why.value = 'A brighter photo should lift the click rate'; })()`);
  await click('#chlForm button[type="submit"]');
  try { await until(`/New main image/.test(document.querySelector('#plChlog .chl-b').textContent)`, 5000, 'the change saved'); }
  catch (e) { throw new Error(e.message + ' — the panel says: ' + (await txt('#plChlog .chl-msg')) + ' | ' + JSON.stringify(H.LOG.filter(x => x.method === 'POST').slice(-2))); }
  const post = H.LOG.filter(x => x.method === 'POST' && x.q.route === 'chlog:add').pop();
  ok('Save sends POST ?route=chlog:add with the change (a size of the parent, the parent filled in, the date, the type)', post && post.body.change.asin === 'BR0000000K' && post.body.change.parent_asin === 'PR00000X' && post.body.change.change_date === cday && post.body.change.change_type === 'Images' && post.body.change.brand === 'SP', JSON.stringify(post && post.body));
  const eff = await ev(`(() => { const t = document.querySelector('#plChlog .chl-eff'); return t ? { rows: [...t.querySelectorAll('tbody th')].map(x => x.textContent), txt: t.textContent } : null; })()`);
  ok('the change shows Sales, Sessions and CVR, 7 days before against 7 days after (a Δ or "waiting")', eff && eff.rows.join() === 'Sales,Sessions,CVR' && /[+−-]\d|waiting|—/.test(eff.txt), JSON.stringify(eff));
  await click('#plChlog [data-chl-days="14"]');
  ok('…14 against 14 as the second choice', /14 days before/.test(await txt('#plChlog .chl-eff')));
  await shot('09-change-log');
  await click('#plChlog [data-chl="close"]');
  await sleep(300);
  const mark = await ev(`(() => { const r = document.querySelector('#plwTable tr[data-plw-row="SP|PR00000X"]'); const m = r && r.querySelector('.plw-mark'); return m ? m.title : ''; })()`);
  ok('a ● in the grid in the week of the change, the change named on hover', /Images · Done: New main image/.test(mark), mark);
  ok('…and the Changes button counts it', /Changes\s*1/.test(await txt('#plwTable tr[data-plw-row="SP|PR00000X"] .plw-chbtn')));
  F.CHLOG.missing = true;
  await click('#plChlogBtn');
  await Hm('chlLoad()');
  await until(`/not set up yet/.test(document.getElementById('plChlog').textContent)`, 5000, 'the not-set-up state');
  ok('until the table exists the panel says "Change log not set up yet" (not an error)', !(await ev(`!!document.querySelector('#plChlog .chl-state.is-error')`)), await txt('#plChlog .chl-b'));
  F.CHLOG.missing = false;
  await Hm('chlLoad()');
  await click('#plChlog [data-chl="close"]');
  await click('#plViewSeg [data-plr-v="table"]');
  await settled();
  ok('back to the Table', !(await ev(`document.getElementById('plWrap').hidden`)) && !/v=wbw/.test(await hash()));

  console.log('== phone width and dark ==');
  await size(390, 844, true);
  await sleep(400);
  const ph = await ev(`(() => { const w = document.getElementById('plWrap'); return { sw: w.scrollWidth, cw: w.clientWidth, page: document.documentElement.scrollWidth, vw: window.innerWidth }; })()`);
  ok('phone: the table scrolls sideways inside its card, the page does not', ph.sw > ph.cw && ph.page <= ph.vw + 1, JSON.stringify(ph));
  const stick = await ev(`(() => { const w = document.getElementById('plWrap'), th = document.querySelector('#plTable tr.plr-row th.plr-prod'); const a = th.getBoundingClientRect().left;
    w.scrollLeft = 400; return new Promise(r => requestAnimationFrame(() => r({ a, b: th.getBoundingClientRect().left, moved: w.scrollLeft }))); })()`);
  ok('phone: the Product column stays put while the figures scroll', stick.moved > 0 && Math.abs(stick.a - stick.b) < 1, JSON.stringify(stick));
  await shot('05-phone-light');
  await theme('dark');
  await shot('06-phone-dark');
  await size(1366, 900);
  await ev(`document.getElementById('plWrap').scrollLeft = 0`);
  await sleep(300);
  const dk = await ev(`(() => { const c = s => getComputedStyle(document.querySelector(s)); return { bg: c('#plWrap').backgroundColor, fg: c('#plTable tr.plr-row .plr-name').color, body: getComputedStyle(document.body).backgroundColor }; })()`);
  ok('dark: the table card is dark with light text', /rgb\((\d+), (\d+), (\d+)/.test(dk.bg) && dk.bg.match(/\d+/g).slice(0, 3).every(x => +x < 90) && dk.fg.match(/\d+/g).slice(0, 3).every(x => +x > 150), JSON.stringify(dk));
  await hover('#plTable tr.plr-row td.plr-c-ch');
  await shot('07-laptop-dark');
  await theme('light');

  console.log('== nothing written, no page error ==');
  // history/lsync_state is the Listing sync's own lock (listing/listing-bf.js) and history/tasknames the Action Tracker's names list,
  // copied on an admin's visit (sales/tasks.js): other screens' background work, not this page
  const other = x => /^(users|presence|seen|prefs)\//.test(x) || x === 'history/lsync_state' || x === 'history/tasknames';
  eq('nothing written to Firebase by this page (since the last page load)', (await ev('window.__FB.writes')).filter(x => !other(x)), []);
  eq('no error on the page', errs, []);
})().catch(e => { fail++; console.log('  FAIL ' + (e && e.stack || e)); }).finally(() => {
  if (H) H.stop();
  console.log(`\n${pass} passed, ${fail} failed`);
  setTimeout(() => process.exit(fail ? 1 : 0), 300);
});
