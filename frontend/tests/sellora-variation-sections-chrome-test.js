/* OUR OWN TEST: Variation Insights' sections and tools (25 Dec 2026), in headless Chrome with real clicks, on the stand-ins of
 * sellora-variation-harness.js and sellora-variation-fixture.js (nothing goes to Amazon, Supabase, Firebase, Claude or mail):
 *   the drill-down's four levels, sorting · the heatmaps' tints and contrast, light and dark · the Breakdown · Colour, Size, Launch · Inventory &
 *   forecast and its CSV · Compare, Matrix, Weekly · Claude only on a click · compact rows, Refresh, Download Excel · nothing written.
 * Without Chrome: SKIP, exit 0, except in CI (required there).   node tests/sellora-variation-sections-chrome-test.js */
'use strict';
const fs = require('fs'), path = require('path');
const { sleep, sdSum, add, LAST, PREV } = require('./sellora-variation-harness.js');
const { startVins, tools, check, usd } = require('./sellora-variation-fixture.js');
const { ok, eq, broke, done } = check();
const BOTH = ['SP', 'CPC'];

let H = null;
(async () => {
  H = await startVins({ out: (process.env.VINS_SHOTS || path.join(require('os').tmpdir(), 'sellora-variation-sections')) });
  const { OUT, LOG, errs, send, ev, Hm, until, txt, click, hover, shot, size, theme, signedIn, BASE } = H, { sec, choose, all, say, hash, tiles, still, chip, norm, visit } = tools(H);

  await size(1240, 900);
  await send('Page.navigate', { url: BASE + '/' }); await signedIn(); await theme('light');
  const log0 = LOG.length;
  await visit('/#vins/overview?b=ALL&p=lm&c=prev&r=day&m=s');
  await sec('colour'); await until(`window.__H('!!(VINS.mon && VINS.mon.done)')`, 20000, 'the monthly orders');
  let T;

  console.log('== Drill-down: Category → Sub-category → Parent → Child ASIN ==');
  await sec('drilldown');
  eq('the columns', await all('#vinsT-drill0 thead th', 'e => e.textContent.replace(/ [▲▼]/, "")').then(x => x.filter((_, i) => i !== 1 && i !== 2)), ['Category', 'Change', 'Change %', 'Share', 'Orders', 'ACoS', 'TACoS', 'Inventory', 'Trend']);
  await click('#vinsT-drill0 tbody tr'); await click('#vinsT-drill1 tbody tr'); await click('#vinsT-drill2 tbody tr');
  const crumb = await all('.vins-crumb button');
  ok('four levels deep: the breadcrumb, then the child ASINs with ASIN and SKU', crumb.length === 4 && crumb[0] === 'All categories' && crumb[3] === 'Square Tablecloth, all colours (Ridhi)' && /B0\w+ · TC-/.test(await txt('#vinsT-drill3 .vins-sku')), crumb.join(' › ') + ' / ' + await txt('#vinsT-drill3 .vins-sku'));
  await click('#vinsT-drill3 [data-v="sort|drill3|v"]'); await click('#vinsT-drill3 [data-v="sort|drill3|v"]');
  const nums = await ev(`[...document.querySelectorAll('#vinsT-drill3 tbody tr:not(.tot) td:nth-child(2)')].map(t => parseFloat(t.textContent.replace(/[$,]/g, '')) * (/K/.test(t.textContent) ? 1000 : 1))`);
  ok('a heading click sorts, a second one the other way', nums.length > 2 && nums.every((n, i) => !i || n >= nums[i - 1]), nums.join());
  ok('numbers on the right, tabular; Orders "—" with the reason', await ev(`(() => { const t = document.querySelector('#vinsT-drill3 tbody td:nth-child(2)'), c = getComputedStyle(t), o = document.querySelector('#vinsT-drill3 tbody td:nth-child(7) .vins-na'); return c.textAlign === 'right' && /tabular/.test(c.fontVariantNumeric) && o.textContent === '—' && o.title.length > 15; })()`));
  await click('.vins-crumb [data-v="path|1"]');
  eq('the breadcrumb goes back up', (await all('.vins-crumb button')).length, 2);

  console.log('== Colour study: the heatmap, its contrast, the Breakdown ==');
  await sec('colour');
  const tint = () => ev(`(() => { const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true }); const rgb = c => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); return [...cv.getImageData(0, 0, 1, 1).data].slice(0, 3); };
    const lum = c => { const [r, g, b] = c.map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const cells = [...document.querySelectorAll('#vinsBody td.vins-hc')]; let worst = 99; cells.forEach(t => { const s = getComputedStyle(t), a = lum(rgb(s.backgroundColor)), b = lum(rgb(s.color)); worst = Math.min(worst, (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)); });
    return { n: cells.length, worst: +worst.toFixed(2), h: [...new Set(cells.map(t => parseInt(t.style.getPropertyValue('--h')) || 0))].sort((a, b) => a - b) }; })()`);
  const light = await tint(); await theme('dark'); const dark = await tint();
  ok('soft tints by daily rate: different strengths, 38% at most', light.n > 20 && light.h.length > 3 && light.h[light.h.length - 1] <= 38, JSON.stringify(light));
  ok('the text on them reads 4.5:1 or better, light and dark', light.worst >= 4.5 && dark.worst >= 4.5, light.worst + ' / ' + dark.worst);
  const cols = await all('#vinsT-colorHeat thead th');
  ok('at most 8 months, then Change %, Change, Share, Rank; it fits its card', cols.length <= 13 && cols.slice(-4).join() === 'Change %,Change,Share,Rank' && await ev(`(b => b.scrollWidth <= b.clientWidth + 1)(document.querySelector('#vinsBody .vins-tscroll'))`), cols.join());
  await click('#vinsBody [data-v="all"]');
  ok('"Show all months" shows the older ones', (await all('#vinsT-colorHeat thead th')).length > cols.length);
  await click('#vinsBody [data-v="all"]');
  // letters 10% wider than this machine draws them (on GitHub that is DejaVu Sans, already wide): the table still fits, the Breakdown open too
  await ev(`(() => { const s = document.createElement('style'); s.id = 'wideText'; s.textContent = '#paneVins, #paneVins * { letter-spacing: .055em !important; }'; document.head.appendChild(s); })()`);
  for (const w of [1240, 1366]) for (const [k, id] of [['colour', 'color'], ['size', 'size']]) {
    await size(w, 900); await sleep(250); await sec('overview'); await sec(k);
    const fit = () => ev(`(b => ({ months: b.querySelectorAll('thead th').length - 5, over: b.scrollWidth - b.clientWidth }))(document.querySelector('#vinsBody .vins-heatbox'))`), a = await fit();
    await ev(`document.querySelector('#vinsT-${id}Heat tbody tr[data-v]').click()`); await until(`!!document.getElementById('vinsBreak')`, 5000, 'the Breakdown');
    const b = await fit();
    ok(`${w} px with 10% wider letters, ${k} by month: it fits its card, with the Breakdown open too`, [a, b].every(x => x.over <= 1 && x.months >= 3 && x.months <= 8), JSON.stringify([a, b]));
    await ev(`document.querySelector('#vinsBreak .vins-x').click()`);
  }
  await ev(`document.getElementById('wideText').remove()`);
  await size(1240, 900); await sleep(250); await sec('overview'); await sec('colour');
  await click('#vinsT-colorHeat tbody tr:nth-child(2) .vins-cut');
  const nm = await txt('#vinsT-colorHeat tbody tr:nth-child(2) .vins-cut');
  ok('a row clicked: cyan edge, and the Breakdown opens on the right', await ev(`document.querySelector('#vinsT-colorHeat tr.on') === document.querySelector('#vinsT-colorHeat tbody tr:nth-child(2)')`) && (await txt('#vinsBreak .vins-bk-n')) === nm, await txt('#vinsBreak'));
  ok('…its change, products and parents, a sentence, the top sizes with bars', /\d+ ASINs? · \d+ parents?/.test(await txt('#vinsBreak')) && (await txt('.vins-bk-say')).length > 15 && await ev(`document.querySelectorAll('#vinsBreak .vins-bk-r .vins-bt').length > 0`), await txt('#vinsBreak'));
  await shot('3-colour-breakdown-dark');
  await size(1680, 950); await sleep(500);
  ok('on a wide screen it stands beside the table, not over it', await ev(`(() => { const b = document.getElementById('vinsBreak').getBoundingClientRect(), t = document.querySelector('.vins-duo > .sdx-card').getBoundingClientRect(); return b.left >= t.right; })()`));
  await shot('3b-colour-breakdown-wide');
  await click('#vinsBreak .vins-bk-go');
  eq('"Open in Drill-down": that colour only', [await txt('#vinsH'), (await hash()).includes('color=' + nm)], ['Drill-down.', true]);
  await click('#vinsBar [data-v="reset"]'); await size(1240, 900); await theme('light');
  await sec('colour');
  await click('#vinsBody [data-v="ctab|fam"]');
  ok('Colour families', (await all('#vinsT-famHeat tbody .vins-cut')).includes('Blue'));
  await click('#vinsBody [data-v="ctab|cat"]');
  ok('Category × Colour', (await all('#vinsT-catcol tbody .vins-cut')).includes('Tablecloth'));
  await click('#vinsBody [data-v="ctab|month"]');

  console.log('== Size study, Launch ==');
  await sec('size');
  ok('Size × month, and the hint to pick a category', (await ev(`!!document.getElementById('vinsT-sizeHeat')`)) && /pick a category for like-for-like/.test(await txt('.vins-hint')));
  await sec('launch');
  const lc = await all('.vins-lcard h3');
  ok('a card per launch type: Old and New', lc.some(x => /^Old/.test(x)) && lc.some(x => /^New/.test(x)), lc.join(' | '));
  ok('…the stacked months and the share lines', (await ev(`document.querySelectorAll('.vins-stack > div').length`)) > 5 && (await ev(`document.querySelectorAll('.vins-ln').length`)) === 2);

  console.log('== Inventory & forecast, the CSV ==');
  await sec('inventory'); await still();
  eq('eight tiles', Object.keys(await tiles()), ['Inventory live', 'Units a day', 'Next 30 days\' demand', 'Days of cover', 'Projected sales', 'Lost units', 'Lost sales', 'Out of stock']);
  eq('…the saved stock added up', (await tiles())['Inventory live'].v, '2,430');
  eq('the pace of 7, 14, 30 and 90 days', await all('#vinsBody .vins-two table tbody td:first-child'), ['Last 7 days', 'Last 14 days', 'Last 30 days', 'Last 90 days']);
  ok('the status bar: six groups with a count and a %', (await all('.vins-sleg button')).length === 6 && (await all('.vins-sleg button')).every(x => /\d+ ?\d+\.\d%$/.test(x)), (await all('.vins-sleg button')).join(' | '));
  const u0 = (await tiles())['Units a day'].v;
  await click('#vinsBody [data-v="vel|7"]'); await sleep(900);
  ok('velocity from 7 days: its own pace', /^\d/.test(u0) && (await txt('#vinsBody [aria-pressed="true"]')) === '7 days');
  await click('#vinsBody [data-v="csv"]'); await sleep(500);
  const csv = fs.readdirSync(OUT).filter(f => /^Sellora_Stock-forecast_.*\.csv$/.test(f)).map(f => path.join(OUT, f)).sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0];
  const lines = csv ? fs.readFileSync(csv, 'utf8').replace(/^\ufeff/, '').trim().split(/\r?\n/) : [];
  ok('Download CSV: a heading and every product', lines.length === 1 + (await ev(`document.querySelectorAll('#vinsT-lost tbody tr').length`)) && /^"?SKU"?,/.test(lines[0]) && lines.some(l => l.includes('TC-SAGE-6090')), lines.slice(0, 2).join(' // '));
  await choose('group', 'color');
  ok('grouped by colour', (await all('#vinsT-lost tbody .vins-cut')).includes('Sage Green'));

  console.log('== the tools: Compare, Matrix, Weekly ==');
  await sec('compare');
  const h2h = await all('.vins-hh > span:first-child');
  eq('head to head: eight numbers', h2h.map(x => x.replace(' a day', '')), ['Total sales', 'Orders', 'Ad sales', 'Ad spend', 'ACoS', 'TACoS', 'Organic share', 'Average order value']);
  const ab = await all('.vins-legend span'); await click('#vinsBody [data-v="swap"]'); const ba = await all('.vins-legend span');
  eq('⇄ swaps A and B', ba.slice(0, 2).map(x => x.slice(4)), ab.slice(0, 2).map(x => x.slice(4)).reverse());
  ok('the rank shift of the top colours', (await ev(`document.querySelectorAll('.vins-sl').length`)) >= 5);
  await click('#vinsBody [data-v="cmode|item"]');
  ok('item against item', / sells .+ a day than /.test(await say()), await say());
  await sec('matrix');
  await click('#vinsBody [data-v="mview|share"]');
  const sh = await ev(`(() => { const rows = [...document.querySelectorAll('#vinsT-matrix tbody tr')], n = rows[0].querySelectorAll('.vins-hc').length; return rows.reduce((a, r) => a + parseFloat(r.querySelectorAll('.vins-hc')[n - 1].textContent), 0); })()`);
  ok('Matrix, share: a month adds up to 100%', Math.abs(sh - 100) < 0.6, sh);
  await click('#vinsBody [data-v="mview|grow"]'); await click('#vinsBody [data-v="mdim|cat"]');
  ok('Matrix, growth by category: a click opens the Breakdown', (await all('#vinsT-matrix tbody .vins-cut')).includes('Tablecloth'));
  await click('#vinsT-matrix tbody tr .vins-cut'); ok('…', await ev(`!!document.getElementById('vinsBreak')`)); await click('#vinsBreak .vins-x');
  await sec('weekly'); await still();
  T = await tiles();
  eq('Weekly: Sales Dashboard\'s week against the week before', [T.Sales.v, norm(T.Sales.chip)], [usd(sdSum(BOTH, LAST, add(LAST, 6))), chip(sdSum(BOTH, LAST, add(LAST, 6)), sdSum(BOTH, PREV, add(PREV, 6)))]);
  ok('…sessions and conversion are known for whole weeks', /^\d/.test(T.Sessions.v) && /%$/.test(T.Conversion.v));
  ok('…the sentence names the biggest mover', /Ivory is down 33\.3%/.test(await say()), await say());
  ok('…What moved week on week: Blue up, Ivory down', (await all('.vins-mv.up')).some(x => /^Blue/.test(x)) && (await all('.vins-mv.down')).some(x => /^Ivory/.test(x)));
  await click('#vinsBody [data-v="wcmp|yoy"]');
  ok('…same week last year: the total compares, the products say why not', /[▲▼0]/.test((await tiles()).Sales.chip) && /26 weeks/.test(await txt('#vinsBody')));

  console.log('== ✨ Insights: Claude only on a click ==');
  await sec('overview');
  ok('the price is on the button, nothing asked yet', /^✨ Ask AI · about \$0\.00\d$/.test(await txt('#vinsBody [data-v="ai"]')) && !LOG.some(x => x.q.route === 'ai:variation_insight'), await txt('#vinsBody [data-v="ai"]'));
  await click('#vinsBody [data-v="ai"]');
  await until(`/Written by Claude/.test((document.querySelector('.vins-ins-f') || {}).textContent)`, 8000, 'Claude\'s points');
  const asks = LOG.filter(x => x.q.route === 'ai:variation_insight');
  ok('one POST with the brand and the findings only', asks.length === 1 && asks[0].body.brand === 'ALL' && asks[0].body.facts.findings.length >= 3, JSON.stringify(asks[0] && asks[0].body).slice(0, 300));

  console.log('== a hover tip, compact rows, Refresh, Download Excel, how Sellora decides ==');
  await hover('.vins-kpi[data-k="s"] .vins-mini i.now');
  ok('a bar says its month and figure on hover', await ev(`!document.getElementById('vinsTip').hidden && /\\$/.test(document.getElementById('vinsTip').textContent)`));
  await sec('drilldown');
  const hRow = () => ev(`document.querySelector('#vinsT-drill0 tbody tr').offsetHeight`), h1 = await hRow(); await click('#vinsHead [data-v="dens|compact"]');
  ok('Compact: lower rows', (await hRow()) < h1, h1 + ' → ' + await hRow());
  await click('#vinsHead [data-v="dens|"]');
  const nWk = LOG.filter(x => x.q.cache === 'weekly').length;
  await click('#vinsHead [data-v="refresh"]'); await until(`window.__H('!VINS.busy')`, 10000, 'the refresh');
  eq('Refresh reads the caches again', LOG.filter(x => x.q.cache === 'weekly').length, nWk + 1);
  await click('#vinsHead [data-pkxl="vins"]'); await sleep(900);
  ok('Download Excel writes the workbook', fs.readdirSync(OUT).some(f => /^Sellora_VariationInsights_.*\.xlsx$/.test(f)), fs.readdirSync(OUT).join());
  await click('#vinsFoot [data-pkhow="vins"]');
  ok('"How Sellora decides" opens', await ev(`!!document.querySelector('.pk-how, .pk-drawer, [role="dialog"]:not([hidden])')`));
  const tDraw = await Hm('(() => { const t = performance.now(); VS.fresh = false; vinsDraw(); return performance.now() - t; })()');
  ok('a redraw takes under 300 ms', tDraw < 300, tDraw);

  console.log('== nothing written, no error ==');
  // history/… and bsrweeks/…: the app's own records at sign-in and in the background (tasks, Listing sync, BSR snapshot), not this screen's
  eq('no Firestore write', (await ev('window.__FB.writes')).filter(p => !p.startsWith('history/') && !p.startsWith('bsrweeks/')), []);
  eq('the only POST is the ✨ Ask AI click', LOG.slice(log0).filter(x => x.method !== 'GET').map(x => x.q.route), ['ai:variation_insight']);
  eq('no error on the page', errs, []);
})().catch(broke).finally(() => done(H));
