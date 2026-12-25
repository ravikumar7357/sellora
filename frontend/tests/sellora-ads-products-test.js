/* OUR OWN TEST (never touched by the sync): Product Performance's table and boxes (22 Dec 2026, Palak ma'am's comments), over the real
 * files in tests/ads-audit-test.js's sandbox, with a small made-up catalogue: Ridhi with two families (3 and 2 sizes) and a stand-alone
 * listing, Cotton Print Club with one family.
 *   node tests/sellora-ads-products-test.js
 * What it checks:
 *   1. the table opens on six figures (Sales, Change, Ad spend, Share of ad spend, ACoS, Organic share), with ONE row of totals; a
 *      browser that kept the old 17 columns opens on them once, columns somebody picked stay;
 *   2. SHARE OF AD SPEND: the product's spend ÷ all ad spend of the brand(s) in view, the rows adding up to 100%, the sizes to their
 *      parent; a search changes no product's share; in the CSV and the Excel file too;
 *   3. one count, of active parents and active children, in the All products row;
 *   4. the product: its category (Amazon's product type, kept in the browser), its title behind the picture, found by a search; the switch
 *      Category | Sub-category over it (Category first, kept in the browser): the name typed by hand, else Amazon's for the parent, with
 *      its pencil; a sort by Product goes by the words shown;
 *   5. the six boxes under the date bar, the figures of the All products row, each with its change; the Overview's organic share (all
 *      ad types) behind the (i); the dates in words over them and again under the table, "Sponsored Products only" with both;
 *   6. "What moved": its own card under the table, folded, nothing drawn in it until it is open;
 *   7. pxFitCols: which columns a width has room for, page by page: every column on a page, none twice in a row of pages. */
'use strict';
const { ads } = require('./ads-audit-test.js');

let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 600) : '')); } };
const strip = h => String(h).replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|’/g, "'").replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
const near = (a, b, d) => a != null && b != null && Math.abs(a - b) <= (d || 1e-6);
const day = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);

const NOW = '2026-12-22T20:00:00Z', TODAY = '2026-12-22';
// [brand, ASIN, parent, title, sales a day, ad spend a day]
const ITEMS = [
  ['SP', 'B0RUN00001', 'B0RUNPAR01', 'Plastic table runner, 14 x 72 in, red', 400, 60], ['SP', 'B0RUN00002', 'B0RUNPAR01', 'Plastic table runner, 14 x 72 in, blue', 200, 30],
  ['SP', 'B0RUN00003', 'B0RUNPAR01', 'Plastic table runner, 14 x 90 in, red', 100, 10], ['SP', 'B0NAP00001', 'B0NAPPAR01', 'Linen napkins, set of 6, white', 300, 80],
  ['SP', 'B0NAP00002', 'B0NAPPAR01', 'Linen napkins, set of 12, white', 100, 0], ['SP', 'B0SOLO0001', '', 'Woven basket', 50, 5],
  ['CPC', 'B0PIL00001', 'B0PILPAR01', 'Throw pillow cover, navy', 250, 40], ['CPC', 'B0PIL00002', 'B0PILPAR01', 'Throw pillow cover, olive', 150, 25],
];
const CATS = { v: { TABLE_RUNNER: 'B0RUN00001 B0RUN00002', TABLECLOTH: 'B0RUN00003', NAPKIN: 'B0NAP00001 B0NAP00002', PILLOW_COVER: 'B0PIL00001' } };
function page(store) {
  const C = ads({ now: NOW, store: Object.assign({ pxCats: JSON.stringify(CATS) }, store || {}), vals: { wBrand: 'ALL', wView: 'asin', wMetric: 'sales', wWeeks: '13', wFilter: '' } });
  const rows = b => ITEMS.filter(x => x[0] === b).map(x => Object.assign({ asin: x[1], sku: 'S-' + x[1].slice(2), title: x[3] }, x[2] ? { parent: x[2] } : {}));
  C.run(`HEALTH = { SP: { rows: ${JSON.stringify(rows('SP'))} }, CPC: { rows: ${JSON.stringify(rows('CPC'))} } }; W_TITLES = null; PX_LOOK = null; PX_KIND = null;`);
  const weeks = C.run('wWeeksList(13)'), wk = {}, dd = {};
  ITEMS.forEach(([b, a, , , rev, spend]) => {
    wk[a] = { brand: b, weeks: Object.fromEntries(weeks.map(w => [w, { u: rev / 10 * 7, rev: rev * 7, spend: spend * 7, adSales: spend * 21, clicks: spend * 7, adOrders: 7, sessions: 500 }])) };
    const o = {};
    // the last 7 days (15 to 21 Dec) sell a tenth more than the days before; the olive cover half
    for (let x = '2026-10-01'; x < TODAY; x = day(x, 1)) { const k = x < '2026-12-15' ? 1 : a === 'B0PIL00002' ? 0.5 : 1.1; o[x] = { u: rev / 10, rev: rev * k, spend, adSales: spend * 3, clicks: spend, adOrders: 1 }; }
    dd[a] = { days: o };
  });
  C.run(`WEEKLY.weeks = ${JSON.stringify(weeks)}; WEEKLY.rows = ${JSON.stringify(wk)}; WEEKLY.at = '2026-12-22 06:10'; WEEKLY.adAt = '2026-12-22 07:20';
    WDAY = { from: '2026-10-01', at: '2026-12-22 06:15', rows: ${JSON.stringify(dd)} }; PXN = { wk: {}, day: {}, acct: {}, miss: [], cov: { oWk: '', oDay: '', ad: '2026-10-01' }, oAt: '', run: 1 };
    PX_MEMO = new Map(); T_MATCH = { biz: null, ads: null }; pxRender();`);
  const html = () => C.els.panePpcn.innerHTML;
  const table = () => { const h = html(), a = h.indexOf('<div class="px-tw">'); return h.slice(a, h.indexOf('</table>', a)); };
  const share = () => C.run('Object.fromEntries(pxCtx().found.map(e => [e.key, e.st.sh]))');
  const heads = () => [...table().matchAll(/<th class="[^"]*px-th[^"]*"[^>]*data-pxsort="(\w+)"[^>]*>([\s\S]*?)<\/th>/g)].map(m => [m[1], strip(m[2].replace(/<button[\s\S]*?<\/button>/g, ''))]);
  return { C, html, table, share, heads, draw: s => C.run(`${s || ''}; pxRender()`) };
}
const total = o => Object.values(o).reduce((a, b) => a + (b || 0), 0);

console.log('== 1. six figures, one row of totals ==');
const P = page();
{
  const h = P.heads();
  ok('the table opens on Product and six figures: Sales, Change, Ad spend, Share of ad spend, ACoS, Organic share', h.map(x => x[1]).join(' | ') === 'Product | Sales | Change | Ad spend | Share of ad spend | ACoS | Organic share', h);
  ok('…as the ready-made set "Main", with no second row of column groups', P.C.run('pxSetNow()') === 'main' && !/class="px-grp"/.test(P.table()));
  ok('one row of totals on the page: the All products row (the row of notes under it and the second set at the end are gone)', (P.html().match(/class="px-total"/g) || []).length === 1 && !/px-amzgap/.test(P.html()) && (P.html().match(/px-strip6/g) || []).length === 1);
  const old = ['tr', 'usp', 'roas', 'cpc', 'vpO', 'vpSp', 'vpCr'], key = P.C.run('PX_KEY'), known = P.C.run('PX_RCOLS.map(x => x[0])').filter(k => k !== 'sh');
  const Q = page({ [key]: JSON.stringify({ dkey: 'd7', c7: 1, hide: old, known }) });
  ok('a browser that kept the 17 columns of before opens on the six', Q.C.run('pxSetNow()') === 'main', Q.heads().map(x => x[1]));
  Q.draw(`PX.hide = ${JSON.stringify(old)}`);
  Q.C.run('pxSave()');
  const kept = Q.C.localStorage.getItem(key);
  ok('…once: the same columns picked again afterwards stay', JSON.parse(kept).main === 1 && page({ [key]: kept }).heads().length === 1 + P.C.run('PX_RCOLS.length') - old.length);
  const own = page({ [key]: JSON.stringify({ dkey: 'd7', c7: 1, hide: known.filter(k => !['rev', 'spend', 'acos'].includes(k)), known }) });
  ok('columns somebody picked stay theirs; Share of ad spend joins the ad spend it is a share of', own.heads().map(x => x[0]).join() === 't,rev,spend,sh,acos', own.heads());
  const own2 = page({ [key]: JSON.stringify({ dkey: 'd7', c7: 1, hide: known.filter(k => !['rev', 'u'].includes(k)), known }) });
  ok('…and stays out where there is no ad spend column', own2.heads().map(x => x[0]).join() === 't,u,rev', own2.heads());
}

console.log('== 2. share of ad spend ==');
{
  const all = ITEMS.reduce((a, x) => a + x[5], 0), of = as => ITEMS.filter(x => as.includes(x[2] || x[1])).reduce((a, x) => a + x[5], 0) / all * 100;
  const s = P.share();
  ok('a product\'s ad spend ÷ all ad spend of the dates', near(s.B0RUNPAR01, of(['B0RUNPAR01'])) && near(s.B0NAPPAR01, of(['B0NAPPAR01'])) && near(s.B0PILPAR01, of(['B0PILPAR01'])) && near(s.B0SOLO0001, of(['B0SOLO0001'])), s);
  ok('…the rows add up to 100%, and the All products row says 100%', near(total(s), 100) && /class="px-total"[\s\S]*?100\.0%/.test(P.table()), total(s));
  const cell = (/<span class="px-obar px-shbar"><span>([\d.]+%)<\/span><i style="--p:(\d+)%">/.exec(P.table()) || []);
  ok('the cell: the figure with a bar, the biggest share\'s bar full', cell[1] === of(['B0RUNPAR01']).toFixed(1) + '%' && cell[2] === '100', cell);
  P.draw(`PX.q = 'napkins'`);
  const q = P.share();
  ok('a search changes no product\'s share; the All products row then says how much of the ad spend they take', near(q.B0NAPPAR01, s.B0NAPPAR01) && Object.keys(q).length === 1 && new RegExp(`class="px-total"[\\s\\S]*?${s.B0NAPPAR01.toFixed(1)}%`).test(P.table()), q);
  P.draw(`PX.q = ''; PX.brand = 'SP'`);
  const r = P.share(), sp = ITEMS.filter(x => x[0] === 'SP').reduce((a, x) => a + x[5], 0);
  ok('one brand picked: out of that brand\'s ad spend, 100% again', near(total(r), 100) && near(r.B0NAPPAR01, 80 / sp * 100), r);
  P.draw(`PX.brand = 'ALL'; PX.level = 'child'`);
  const k = P.share();
  ok('child ASINs: 100% too, and a parent\'s sizes make its share', near(total(k), 100) && near(k.B0RUN00001 + k.B0RUN00002 + k.B0RUN00003, s.B0RUNPAR01), k);
  P.draw(`PX.level = 'parent'; PX.open.add('B0RUNPAR01')`);
  const kids = P.C.run(`pxKids(pxCtx().found.find(e => e.key === 'B0RUNPAR01'), pxCtx()).kids.map(e => e.st.sh)`);
  ok('…also as the open sizes under their parent', kids.length === 3 && near(kids.reduce((a, b) => a + b, 0), s.B0RUNPAR01), kids);
  P.draw(`PX.open.clear(); PX.dkey = 'today'`);
  ok('dates with no ad spend: a dash, never 0% or a made-up figure', Object.values(P.share()).every(v => v === null) && !/px-shbar/.test(P.table()), P.share());
  P.draw(`PX.dkey = 'd7'`);
  ok('in Columns by its full name, and in every ready-made set with ad spend', P.C.run(`PX_RCOLS.some(x => x[0] === 'sh' && x[1] === 'Share of ad spend') && PX_SETS.every(x => x[2].includes('spend') === x[2].includes('sh'))`));
  P.C.run(`globalThis.Blob = function (parts) { globalThis.__csv = parts.join(''); }; globalThis.URL = { createObjectURL: () => 'blob:x', revokeObjectURL() {} };
    document.createElement = () => ({ click() {}, remove() {} }); document.body.appendChild = () => {}; pxCsv()`);
  const csv = P.C.run('__csv').split('\n').map(l => l.slice(1, -1).split('","')), at = csv[0].indexOf('Share of ad spend %');
  ok('…and in the downloads: the CSV\'s column adds up to 100, the Excel file\'s is a per cent', at > 0 && Math.abs(csv.slice(1).reduce((n, r) => n + (Number(r[at]) || 0), 0) - 100) < 0.5 && P.C.run(`pxXlType('sh')`) === 'pct', [at, csv.slice(0, 3)]);
}

console.log('== 3. one count ==');
{
  const lab = () => strip((/<tr class="px-total"><td class="l stick">([\s\S]*?)<\/td>/.exec(P.table()) || [])[1] || '');
  ok('"3 active parents · 7 active children": the families and the ASINs under them; the stand-alone listing is in the totals, not in the count', lab() === 'All products 3 active parents · 7 active children', lab());
  const tip = () => (/class="px-all" title="([^"]*)"/.exec(P.table()) || [])[1];
  ok('…and the row\'s tip says how many of them sold (said on the By brand cards until 23 Dec 2026) and what else is in the totals', tip() === 'Of these, sold in these dates: 3 parents, 7 children. Also in these totals, not in the count: 1 stand-alone listing', tip());
  // the two pillow covers and one table runner sell nothing for the 7 days: 2 of the 3 families, 4 of the 7 ASINs
  P.C.run(`globalThis.__keep = JSON.stringify(WDAY.rows); ['B0PIL00001', 'B0PIL00002', 'B0RUN00003'].forEach(a => Object.keys(WDAY.rows[a].days).filter(d => d >= '2026-12-15').forEach(d => { WDAY.rows[a].days[d].u = 0; }))`);
  P.draw();
  const some = tip();
  P.draw(`PX.level = 'child'`);
  ok('…only those that sold a unit in the dates, the same by parent and by child ASIN', /^Of these, sold in these dates: 2 parents, 4 children\. /.test(some) && tip() === some, [some, tip()]);
  P.draw(`PX.level = 'parent'; PX.q = 'B0RUN00001'; WDAY.rows.B0RUN00002.days = {}`);
  ok('…one of each, in the singular', /^Of these, sold in these dates: 1 parent, 1 child$/.test(tip()), tip());
  P.draw(`PX.q = ''; WDAY.rows = JSON.parse(__keep)`);
  P.draw(`PX.level = 'child'`);
  ok('the same count by child ASIN', lab() === 'All products 3 active parents · 7 active children', lab());
  P.draw(`PX.level = 'parent'; PX.q = 'B0RUNPAR01'`);
  ok('one found: one parent, in the singular', lab() === 'All products 1 active parent · 3 active children', lab());
  P.draw(`PX.q = ''`);
}

console.log('== 4. picture, category, ASIN ==');
{
  const row = a => { const t = P.table(), i = t.indexOf(`data-pxwhy="${a}"`), s = t.lastIndexOf('<tr', i); return t.slice(s, t.indexOf('</tr>', i)); };
  const words = a => strip((/<div class="px-prod">([\s\S]*?)<\/small>/.exec(row(a)) || [])[1] || '');
  ok('a product is its category (most of its sizes\' product type), its parent ASIN and its sizes', words('B0RUNPAR01') === 'T Table runner B0RUNPAR01 3 sizes ▸' && words('B0PILPAR01') === 'P Pillow cover B0PILPAR01 2 sizes ▸', [words('B0RUNPAR01'), words('B0PILPAR01')]);
  ok('…its long title behind the picture, for the mouse and for a screen reader, and nowhere else in the row', /<span class="px-pic px-noimg" role="img" aria-label="Plastic table runner, 14 x 72 in, red" title="Plastic table runner, 14 x 72 in, red">/.test(row('B0RUNPAR01')) && !/Plastic table runner/.test(strip(row('B0RUNPAR01'))), row('B0RUNPAR01').slice(0, 400));
  ok('no product type known: the title, as before', words('B0SOLO0001').includes('Woven basket'), words('B0SOLO0001'));
  P.draw(`PX.q = 'table runner'`);
  ok('a search finds the category', P.C.run('pxCtx().found.map(e => e.key).join()') === 'B0RUNPAR01');
  P.draw(`PX.q = ''`);
  // CATEGORY | SUB-CATEGORY (25 Dec 2026), right over the names. Category is what the page opens on; a sub-category is the name typed by hand,
  // else Amazon's for the parent without brand, size and filler words, else the category.
  const SW = /<div class="px-hbar">(?:<div class="px-dchips"[\s\S]*?)?<div class="px-tb"><span class="px-chart-t">Products<\/span><div class="px-seg px-segsm" role="group" aria-label="What a product is called">([\s\S]*?)<\/div>/;
  const sw = () => [...((SW.exec(P.html()) || [])[1] || '').matchAll(/data-pxnm="(\w+)" aria-pressed="(\w+)"[^>]*>([^<]+)</g)].map(m => m.slice(1).join(' ')).join(' | ');
  P.C.run(`globalThis.__pn = PNAME; PNAME = { SP: { B0RUNPAR01: { v: 'Table Runner Main' } }, CPC: {} }; HEALTH.SP.parentNames = { B0RUNPAR01: 'Ridhi Hand Block Print Table Runner 100% Cotton' }; HEALTH.CPC.parentNames = { B0PILPAR01: 'CPC Hand Block Print Ruffle Pillow Cover 18x18 Inch, Pack of 2 | 100% Cotton' }; openParentNameEditor = (b, a, after) => { globalThis.__ed = [b, a]; after(); }; pxRender()`);
  const range = sw();
  P.draw(`PX.mode = 'cols'`);
  ok('the switch Category | Sub-category stands beside the title "Products", right over the names, in the range report and in Columns by date', range === 'cat true Category | sub false Sub-category' && sw() === range, [range, sw()]);
  P.draw(`PX.mode = 'range'`);
  ok('the page opens on Category: with a name typed by hand the row still says its category, and there is no pencil', words('B0RUNPAR01') === 'T Table runner B0RUNPAR01 3 sizes ▸' && !/data-pxren/.test(P.table()), words('B0RUNPAR01'));
  P.draw(`PX.q = 'runner main'`);
  ok('…the search finds a product by its sub-category all the same', P.C.run('pxCtx().found.map(e => e.key).join()') === 'B0RUNPAR01');
  P.draw(`PX.q = ''; PX.nm = 'sub'`);
  ok('on Sub-category the switch says so, and the browser keeps it for the next visit; anything else kept there is Category', sw() === 'cat false Category | sub true Sub-category' && (k => page({ [k]: P.C.localStorage.getItem(k) }).C.run('PX.nm') === 'sub' && page({ [k]: JSON.stringify({ nm: 'x' }) }).C.run('PX.nm') === 'cat')(P.C.run('PX_KEY')), sw());
  ok('a name typed by hand is what the row says, with its ASIN and sizes', /^T Table Runner Main ✎ B0RUNPAR01 3 sizes ▸$/.test(words('B0RUNPAR01')), words('B0RUNPAR01'));
  ok('…with none typed, Amazon\'s own name for the parent, without the brand, the size, the pack and the filler words', /^C CPC Ruffle Pillow Cover ✎ B0PILPAR01/.test(words('B0PILPAR01')), words('B0PILPAR01'));
  ok('…the category (or the title) where the parent has neither', words('B0SOLO0001').includes('Woven basket'), words('B0SOLO0001'));
  const cut = t => P.C.run(`pxNameCut(${JSON.stringify(t)})`), cpc = v => P.C.run(`PNAME.CPC = { B0X: { v: ${JSON.stringify(v)} } }, pxNameOf({ key: 'B0X', brand: 'CPC', asins: ['B0X'] })`);
  ok('…its first words only: no brand (Whimsical Corner\'s too), nothing after a comma, a bar, "for" or "with"', cut('CPC COTTON PRINT CLUB Bath Towels') === 'Bath Towels' && cut('THE WHIMSICAL CORNER Pillow Insert') === 'Pillow Insert' && cut('CPC Throw Pillow Covers for Couch, 20x20 Inch Decorative') === 'Throw Pillow Covers', [cut('CPC COTTON PRINT CLUB Bath Towels'), cut('THE WHIMSICAL CORNER Pillow Insert'), cut('CPC Throw Pillow Covers for Couch, 20x20 Inch Decorative')]);
  ok('…a name of nothing but brand and filler words is no name: the category', cut('Ridhi Hand Block Print 100% Cotton') === '' && cut('') === '');
  ok('Cotton Print Club\'s start with CPC, typed with it or without: both brands have a Ruffle Pillow Cover', cpc('Ruffle Pillow Cover') === 'CPC Ruffle Pillow Cover' && cpc('CPC Tablecloth main') === 'CPC Tablecloth main', [cpc('Ruffle Pillow Cover'), cpc('CPC Tablecloth main')]);
  ok('the pencil carries the brand and the parent for Listing Audit\'s editor, and a screen reader hears which name', /data-pxren="SP\|B0RUNPAR01" title="Correct this name" aria-label="Correct the name Table Runner Main"/.test(row('B0RUNPAR01')), row('B0RUNPAR01').slice(0, 700));
  P.draw(`PX.level = 'child'`);
  ok('a size, in the Child view, shows its parent\'s name', /Table Runner Main/.test(strip(row('B0RUN00001'))), strip(row('B0RUN00001')).slice(0, 160));
  // a sort by Product goes by the words on the rows (it went by the long title nobody sees)
  const order = q => { P.draw(q); return P.C.run('pxSorted(pxCtx().found, pxCtx()).map(e => e.key).join()'); };
  ok('a sort by Product goes by the words shown: here the sub-categories, A to Z', order(`PX.level = 'parent'; PNAME.SP.B0NAPPAR01 = { v: 'Plain Napkin' }; PX.sk = 't'; PX.sd = 1`) === 'B0PILPAR01,B0NAPPAR01,B0RUNPAR01,B0SOLO0001', order(''));
  P.C.run(`globalThis.__cats = PX_CAT; PX_CAT = Object.assign({}, pxCats(), { B0NAP00001: 'TABLE_RUNNER', B0NAP00002: 'TABLE_RUNNER', B0SOLO0001: 'TABLE_RUNNER' }); PX_CATM = new Map()`);
  ok('…on Category the same categories stand together, the biggest seller first, whichever way it is sorted', order(`PX.nm = 'cat'`) === 'B0PILPAR01,B0RUNPAR01,B0NAPPAR01,B0SOLO0001' && order('PX.sd = -1') === 'B0RUNPAR01,B0NAPPAR01,B0SOLO0001,B0PILPAR01', [order('PX.sd = 1'), order('PX.sd = -1')]);
  P.C.run(`PX_CAT = globalThis.__cats; PX_CATM = new Map(); PX.sk = 'rev'; PX.sd = -1; PX.nm = 'sub'; PNAME = globalThis.__pn; delete HEALTH.SP.parentNames; delete HEALTH.CPC.parentNames; openParentNameEditor = undefined; pxRender()`);
  ok('no pencil where there is no editor', !/data-pxren/.test(P.table()));
  P.draw(`PX.nm = 'cat'`);
  // the types come from the listing cache the Listing screens read, once the page has its figures, and are kept for the next visit
  P.C.run(`lmEnsure = async () => {}; lmSettled = async () => {}; adsSettled = async () => {}; LM = { list: { SP: [{ sku: 'x', asin: 'b0solo0001', pt: 'STORAGE_BASKET' }, { sku: 'y', asin: 'B0NAP00001' }], CPC: null } }; TAB_NOW = 'ppcn'; globalThis.__cat = pxCatFill();`);
}

console.log('== 5. the boxes and the dates ==');
{
  const h = P.html(), box = h.slice(h.indexOf('px-boxes'), h.indexOf('px-tcard')), T = P.C.run('(() => { const c = pxCtx(), a = c.found.flatMap(e => e.asins); return { t: pxTotStats(a, c.span), p: pxPrevPlan(c.span) }; })()');
  const cells = [...box.matchAll(/<div class="px-box"><small>([^<]+)<[\s\S]*?<span class="px-st-big"><b>([^<]*)<\/b>([\s\S]*?)<\/span><em class="px-dim">([\s\S]*?)<\/em>([\s\S]*?)<\/div>/g)].map(m => ({ n: m[1], v: m[2], chg: strip(m[3]), sub: strip(m[4]), line: /<svg/.test(m[5]) }));
  ok('six boxes: All sales, Units, Organic share, Ad spend, ACoS, TACoS', cells.map(c => c.n).join(' | ') === 'All sales | Units | Organic share | Ad spend | ACoS | TACoS', cells);
  ok('…right under the bar with the dates, the table right under them: no By brand or Periods cards between (23 Dec 2026)', h.indexOf('px-toolbar') < h.indexOf('px-boxes') && h.indexOf('px-boxes') < h.indexOf('px-tcard') && /<\/div><div class="px-card px-flush px-$/.test(h.slice(0, h.indexOf('px-tcard') + 3)) && !/<details|px-(?:sum|cap|pcard|bcard)\b/.test(box), box.slice(-200));
  const m0 = v => '$' + Math.round(v).toLocaleString('en-US'), p1 = v => v.toFixed(1) + '%';
  ok('…with the totals of the dates', cells[0].v === m0(T.t.rev) && cells[2].v === p1(T.t.op) && cells[3].v === m0(T.t.spend) && cells[4].v === p1(T.t.acos) && cells[5].v === p1(T.t.tacos), [cells.map(c => c.v), T.t.rev, T.t.op, T.t.spend, T.t.acos, T.t.tacos]);
  ok('…each with its change, one short line and its trend', cells.every(c => c.chg && c.sub && c.sub.length <= 34 && c.line), cells);
  const tot = strip((/<tr class="px-total">([\s\S]*?)<\/tr>/.exec(P.table()) || [])[1]);
  ok('…the figures of the All products row', [0, 2, 3, 4].every(i => tot.includes(cells[i].v)), tot);
  const when = strip((/<div class="px-when">([\s\S]*?)<\/div>/.exec(h) || [])[1]);
  ok('over them the dates in words, compared with the days before, and whose ad figures these are', when === '15 to 21 Dec compared with 8 to 14 Dec Ad figures: Sponsored Products only', when);
  const foot = strip((/<div class="px-foot">([\s\S]*?)<\/div>/.exec(h) || [])[1]);
  ok('…and the dates again under the table: "Ad figures here are Sponsored Products only."', /^15 to 21 Dec · Ad figures here are Sponsored Products only\. 4 of 4 parents shown/.test(foot), foot);
  ok('Organic share as the Overview counts it (all ad types) is all sales less all ad sales; nothing when a campaign report is missing', near(P.C.run('pxOrgAll({ allTypes: [0, 0, 0, 300, 0], revA: 1000 })'), 70) && P.C.run('pxOrgAll({ revA: 1000 })') === null);
}

console.log('== 6. What moved ==');
{
  const card = () => { const h = P.html(), a = h.indexOf('<details class="px-card px-flush px-alerts"'); return a < 0 ? '' : h.slice(a, h.indexOf('</details>', a)); };
  const h = P.html();
  ok('its own card right under the table, folded, with its week in the title and no rows drawn', h.indexOf('id="pxMoved"') > h.indexOf('px-tcard') && !/id="pxMoved" open/.test(h) && /What moved<\/span><span class="px-mvs">[^<]*against the week before/.test(card()) && !/<table/.test(card()), card().slice(0, 300));
  P.draw('PX.moved = true');
  ok('…open: its weeks and its list', /id="pxMoved" open/.test(P.html()) && /aria-label="Week"/.test(card()));
  P.C.run(`WEEKLY.rows.B0RUN00001.weeks['2026-12-13'].rev -= 500; WEEKLY.rows.B0PIL00001.weeks['2026-12-13'].rev += 300; pxRender()`);
  const mv = [...card().matchAll(/<span class="px-mv-n">([^<]*) <small>([^<]*)<\/small>/g)].map(m => m.slice(1).join(' '));
  ok('…its biggest falls and gains named as in the table, by category and ASIN', mv.join(' | ') === 'Table runner B0RUNPAR01 | Pillow cover B0PILPAR01', mv);
  P.draw('PX.moved = false');
}

console.log('== 7. columns page by page, never a sideways scroll ==');
{
  const fit = (w, room, from, newest) => P.C.run(`pxFitCols(${JSON.stringify(w)}, ${room}, ${JSON.stringify(from === undefined ? null : from)}, ${!!newest})`);
  ok('all fit: all shown', fit([50, 60, 70], 180).join() === '0,3');
  ok('they do not: the first ones that do', fit([50, 60, 70, 40], 120).join() === '0,2');
  ok('…Columns by date: the newest ones', fit([50, 60, 70, 40], 120, null, true).join() === '2,4');
  ok('the last page is filled from the end, not left with one column', fit([50, 60, 70, 40], 175, 3).join() === '1,4');
  ok('a window narrower than a column still shows one', fit([200, 200], 100).join() === '0,1' && fit([200, 200], 100, 1).join() === '1,2');
  const W = [70, 95, 60, 60, 80, 55, 90, 110, 64, 72, 88, 91, 57, 66, 70, 99, 83, 62], seen = new Set();
  let a = null, pages = 0;
  for (; pages < 30; pages++) { const [x, y] = fit(W, 400, a); for (let i = x; i < y; i++) seen.add(i); if (W.slice(x, y).reduce((s, v) => s + v, 0) > 400) { pages = 99; break; } if (y >= W.length) break; a = y; }
  ok('18 columns in 400 px: every one on a page, each page inside the room', pages < 10 && seen.size === W.length, [pages, seen.size]);
}

(async () => {
  await P.C.run('globalThis.__cat');
  const kept = JSON.parse(P.C.localStorage.getItem('pxCats') || '{}');
  ok('the categories come from the listing cache and are kept for the next visit', kept.v && kept.v.STORAGE_BASKET === 'B0SOLO0001' && kept.v.NAPKIN === 'B0NAP00001 B0NAP00002' && /Storage basket/.test(P.table()), kept);
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
