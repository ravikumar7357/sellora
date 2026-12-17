/* OUR OWN TEST (never touched by the sync): the Advertising tables drawn with Tabulator (src/app/core/grid.js, UI 3), over the
 * real files, without a browser. The real-browser half (the grid served from our own folder, and blocked) is
 * tests/sellora-grid-chrome-test.js.
 *   node tests/sellora-grid-test.js
 * Covers:
 *   1. the library: Tabulator 6.7.1 copied into public/vendor/tabulator-6.7.1/ (the version in the file itself, the MIT licence,
 *      the sizes and sha256 written in FROM.txt), loaded from our own site by a relative address (no CDN, no npm), only from
 *      grid.js; grid.js right after page-kit.js in ORDER; pkTableKit hands its tables to pkGrid;
 *   2. the column order (name, verdict, next step, Spend, Sales, ACoS, Orders, CPC, CVR, Impressions, the rest), a page without
 *      some of them, a first column that is only a tick box;
 *   3. the totals row: sums, and ACoS, CPC and CVR from the sums (never an average of the rows'), "—" for a figure not read;
 *   4. a campaign name keeps its end; the sort read from a heading and written to / read from the address, kept by pkHashSet
 *      when a page rewrites only its filters; the rows switch in the Columns menu; off without a browser;
 *   5. the pages' totals equal the page's own: Search Term Analysis (All terms, Worth scaling, Burning money: the Excel file's
 *      totals over the same rows) and Placement (its campaigns), and By word / Competing paths have none. */
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto'), vm = require('vm');
const { setup } = require('./ppc-history-test.js');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + String(typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 400) : '')); } };
const eq = (name, got, want) => ok(name, JSON.stringify(got) === JSON.stringify(want), 'got ' + JSON.stringify(got) + ', want ' + JSON.stringify(want));
const FRONT = path.join(__dirname, '..'), APP = path.join(FRONT, 'src', 'app'), VEND = path.join(FRONT, 'public', 'vendor', 'tabulator-6.7.1');
const read = f => fs.readFileSync(f, 'utf8');
const GRID = read(path.join(APP, 'core', 'grid.js')), KIT = read(path.join(APP, 'core', 'page-kit.js'));

console.log('== 1. the library: Tabulator 6.7.1, from our own folder ==');
{
  const js = path.join(VEND, 'tabulator.min.js'), css = path.join(VEND, 'tabulator.min.css'), lic = path.join(VEND, 'LICENSE');
  ok('tabulator.min.js, tabulator.min.css and LICENSE are in public/vendor/tabulator-6.7.1/', [js, css, lic].every(f => fs.existsSync(f)));
  ok('…the script says it is v6.7.1', /^\/\* Tabulator v6\.7\.1 /.test(read(js)), read(js).slice(0, 60));
  ok('…the licence is MIT', /^The MIT License \(MIT\)/.test(read(lic)));
  const from = read(path.join(VEND, 'FROM.txt'));
  const bad = ['tabulator.min.js', 'tabulator.min.css', 'LICENSE'].filter(f => {
    const b = fs.readFileSync(path.join(VEND, f)), line = `${f} ${b.length} ${crypto.createHash('sha256').update(b).digest('hex')}`;
    return !from.includes(line);
  });
  ok('…each file\'s size and sha256 are the ones FROM.txt records (nothing changed since the copy)', !bad.length, bad.join(', '));
  ok('…FROM.txt names where it came from (the npm registry\'s 6.7.1 tarball and its published integrity)', /tabulator-tables-6\.7\.1\.tgz/.test(from) && /sha512-6CMy17Xd/.test(from));
  const lib = /const PKG_LIB = \{[^}]*\}/.exec(GRID)[0];
  ok('grid.js loads it by a relative address (works under /sellora/), from our own site: no CDN', /js: 'vendor\/tabulator-6\.7\.1\/tabulator\.min\.js'/.test(lib) && /css: 'vendor\/tabulator-6\.7\.1\/tabulator\.min\.css'/.test(lib) && !/https?:/.test(lib), lib);
  ok('…with Sellora\'s own look for it (public/pk-grid.css, token colours only)', /own: 'pk-grid\.css'/.test(lib) && fs.existsSync(path.join(FRONT, 'public', 'pk-grid.css'))
    && !/#[0-9a-f]{3,6}\b(?![^(]*\))/i.test(read(path.join(FRONT, 'public', 'pk-grid.css')).replace(/var\(--[\w-]+, #[0-9A-Fa-f]{3,6}\)/g, '')));
  const others = fs.readdirSync(path.join(APP), { recursive: true }).filter(f => /\.js$/.test(f) && !/core[\\/]grid\.js$/.test(f)).filter(f => /vendor\/tabulator|new (window\.)?Tabulator\(/.test(read(path.join(APP, f))));
  ok('…and nothing else in the page asks for it', !others.length, others.join(', '));
  const order = read(path.join(APP, 'ORDER')).split(/\r?\n/).map(l => l.trim()).filter(l => l && !l.startsWith('#'));
  ok('ORDER: core/grid.js right after core/page-kit.js', order.indexOf('core/grid.js') === order.indexOf('core/page-kit.js') + 1);
  ok('pkTableKit hands every table it frames to pkGrid (the same options, the page named)', /if \(typeof pkGrid === 'function'\) pkGrid\(id, Object\.assign\(\{\}, o, \{ page \}\)\);/.test(KIT));
  ok('no npm package: Tabulator is in no package.json', ['package.json', 'frontend/package.json', 'backend/package.json'].every(f => !/tabulator/i.test(read(path.join(FRONT, '..', f)))));
}

/* The kit and the grid in one sandbox (no browser: the grid stays off). */
function sandbox(extra) {
  const store = {}, hist = [];
  const ctx = Object.assign({
    console, Intl, Math, JSON, Number, String, Object, Array, Set, Map, Promise, RegExp, Date, isFinite, isNaN, URLSearchParams, encodeURIComponent, decodeURIComponent,
    localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } },
    location: { hash: '', pathname: '/', search: '', href: 'http://x/' },
    history: { state: null, replaceState(s, t, u) { hist.push(u); ctx.location.hash = u.slice(u.indexOf('#')); } },
    $: () => null, setTimeout: () => 0, store, hist,
  }, extra || {});
  vm.createContext(ctx);
  vm.runInContext(KIT + '\n' + GRID + '\n;var __TAB = "";', ctx, { filename: 'kit+grid.js' });
  ctx.run = c => vm.runInContext(c, ctx);
  return ctx;
}

console.log('\n== 2. the agreed column order ==');
{
  const X = sandbox();
  const names = (heads, act, lead) => X.pkGridOrder(heads, act, lead).map(i => heads[i]);
  const st = ['Search term', 'Verdict', 'Next step', 'Spend', 'Sales', 'ACoS', 'Orders', 'Clicks', 'CVR', 'CPC', 'Path · campaign and target', 'Impr.'];
  eq('Search Term Analysis, All terms: name, verdict, next step, Spend, Sales, ACoS, Orders, CPC, CVR, Impressions, then Clicks and Path',
    names(st, ['Next step', 'What to do']), ['Search term', 'Verdict', 'Next step', 'Spend', 'Sales', 'ACoS', 'Orders', 'CPC', 'CVR', 'Impr.', 'Clicks', 'Path · campaign and target']);
  const plx = ['Campaign · placement', 'Decision', 'Action', 'Now', 'Click share', 'Clicks', 'Spend', 'Sales', 'Orders', 'ACoS', 'CPC', 'CVR'];
  eq('Placement: its decision and action first, the figures in the agreed order, then Now, Click share, Clicks', names(plx, ['Action']),
    ['Campaign · placement', 'Decision', 'Action', 'Spend', 'Sales', 'ACoS', 'Orders', 'CPC', 'CVR', 'Now', 'Click share', 'Clicks']);
  const burn = ['Search term', 'Verdict · evidence', 'Next step', 'Money burned', 'Spend', 'Orders', 'Clicks', 'ACoS', 'Path'];
  eq('a page without some figures just skips them (Burning money: no Sales, CPC, CVR or Impressions)', names(burn, ['Next step']),
    ['Search term', 'Verdict · evidence', 'Next step', 'Spend', 'ACoS', 'Orders', 'Money burned', 'Clicks', 'Path']);
  eq('"Ad sales" counts as Sales; an action column given as "the last one" (act: true) comes second', names(['Product', 'Status', 'Ad spend 7 d', 'Ad sales', 'Open'], true),
    ['Product', 'Open', 'Ad spend 7 d', 'Ad sales', 'Status']);
  eq('a first column that is only a tick box: the name stays beside it, both frozen at the front', names(['', 'Campaign', 'Orders', 'Spend'], null), ['', 'Campaign', 'Spend', 'Orders']);
  eq('Competing paths (lead 2): Role and Path stay first', names(['Role', 'Path', 'Spend', 'Orders', 'ACoS', 'CPC', 'Overlap cost', 'Recommendation', 'Next step'], ['Next step'], 2),
    ['Role', 'Path', 'Next step', 'Spend', 'ACoS', 'Orders', 'CPC', 'Overlap cost', 'Recommendation']);
  eq('no column is lost or doubled', X.pkGridOrder(st, ['Next step']).slice().sort((a, b) => a - b), st.map((h, i) => i));
}

console.log('\n== 3. the totals row: sums, ACoS / CPC / CVR from the sums ==');
{
  const X = sandbox();
  const heads = ['Search term', 'Spend', 'Sales', 'ACoS', 'Orders', 'Clicks', 'CPC', 'CVR', 'Impr.', 'Path'];
  const rows = [{ sp: 10, s: 100, o: 2, c: 20, i: 400 }, { sp: 30, s: 0, o: 0, c: 10, i: 100 }];
  const T = X.pkGridTotals(heads, Object.assign(X.pkSumFigs(rows), { n: 2, what: 'search terms' }));
  const txt = i => String(T[i]).replace(/<[^>]+>/g, '').trim();
  eq('Spend, Sales, Orders, Clicks and Impressions added up', [1, 2, 4, 5, 8].map(txt), ['$40.00', '$100.00', '2', '30', '500']);
  eq('ACoS = spend ÷ sales of the sums: 40.0% (the rows\' 10% and "no sales" are never averaged)', txt(3), '40.0%');
  eq('CPC = spend ÷ clicks = $1.33; CVR = orders ÷ clicks = 6.7%', [txt(6), txt(7)], ['$1.33', '6.7%']);
  ok('the first cell says what it adds up: "Total · 2 search terms"; a text column stays empty', /^Total · 2 search terms$/.test(txt(0)) && T[9] === undefined, txt(0));
  const N = X.pkGridTotals(heads, Object.assign(X.pkSumFigs([{ sp: 5, s: null, o: 0, c: 4 }]), { n: 1 }));
  ok('a figure no row has (sales not read): "—", never 0; ACoS too', String(N[2]) === '—' && String(N[3]) === '—', JSON.stringify(N));
  const Z = X.pkGridTotals(heads, X.pkSumFigs([{ sp: 5, s: 0, o: 0, c: 4 }]));
  ok('spend with no sales: ACoS says "no sales"', String(Z[3]) === 'no sales', String(Z[3]));
  ok('no totals asked for: none', X.pkGridTotals(heads, null) === null);
}

console.log('\n== 4. names, the sort in the address, the rows switch ==');
{
  const X = sandbox();
  const long = 'SP - Runner - Broad - Launch Q4 2026 - Holiday Push - exact';
  const m = X.pkGridMid(long, 44);
  ok('a long campaign name keeps its END (the part that tells campaigns apart), "…" in the middle', m.length === 44 && m.endsWith('Holiday Push - exact') && m.startsWith('SP - Runner') && m.includes('…'), m);
  ok('…a short one is left alone', X.pkGridMid('SP - Napkins - Auto', 44) === 'SP - Napkins - Auto');
  const th = (t, aria) => ({ textContent: t, getAttribute: k => (k === 'aria-sort' ? aria || null : null) });
  eq('the sort read from the headings: ▼ (or ↓, or aria-sort) = descending', X.pkGridSortOf(['Term', 'Spend', 'ACoS'], [th('Term'), th('Spend'), th('ACoS ▼')]), { name: 'ACoS', dir: 'desc' });
  eq('…↑ = ascending (Placement\'s arrows)', X.pkGridSortOf(['Campaign', 'Clicks'], [th('Campaign'), th('Clicks ↑')]), { name: 'Clicks', dir: 'asc' });
  eq('…aria-sort alone', X.pkGridSortOf(['A', 'B'], [th('A'), th('B', 'ascending')]), { name: 'B', dir: 'asc' });
  ok('…none sorted: null', X.pkGridSortOf(['A', 'B'], [th('A'), th('B')]) === null);
  eq('in the address as "Name~dir", read back the same', [X.run('pkGridSortTxt')({ name: 'Impr.', dir: 'desc' }), JSON.stringify(X.pkGridSortRead('Impr.~desc'))], ['Impr.~desc', JSON.stringify({ name: 'Impr.', dir: 'desc', tries: 0 })]);
  ok('…anything else is not a sort', X.pkGridSortRead('ACoS') === null && X.pkGridSortRead('') === null && X.pkGridSortRead('x~up') === null);
  X.location.hash = '#st?brand=SP&sort=ACoS~desc';
  X.pkHashSet('st', { brand: 'CPC', win: '7' });
  ok('pkHashSet keeps the sort when a page rewrites only its filters', X.location.hash === '#st?brand=CPC&win=7&sort=ACoS%7Edesc', X.location.hash);
  X.pkHashSet('st', { brand: 'CPC', sort: '' });
  ok('…and drops it when told to (the page no longer sorted)', X.location.hash === '#st?brand=CPC', X.location.hash);
  X.location.hash = '#ngram?sort=Spend~asc';
  X.pkHashSet('st', { brand: 'SP' });
  ok('…another page\'s sort is not carried over', X.location.hash === '#st?brand=SP', X.location.hash);
  const pick = X.pkColsPicker('st', 'stTable', ['Search term', 'Spend', 'Sales'], [], []);
  ok('the Columns menu holds the rows switch (compact 36 px · comfortable 40 px)', /data-pkgrows="1"/.test(pick) && /Rows: compact/.test(pick), pick.slice(-300));
  X.store['sellora.grid.rows'] = 'comfortable';
  ok('…the choice is kept in this browser (sellora.grid.rows) and said on the switch', X.run('pkGridRowsMode')() === 'comfortable' && /Rows: comfortable/.test(X.run('pkGridRowsHtml')()) && X.run('PKG_H.comfortable') === 40 && X.run('PKG_H.compact') === 36);
  ok('no browser (a test\'s stub page): the grid is off, pkGrid does nothing', X.run('pkGridOff')() === true && X.pkGrid('stTable', {}) === null);
  const Y = sandbox({ window: {}, document: { head: {}, createElement() {} }, MutationObserver: function () {}, requestAnimationFrame() {} });
  ok('…in a browser it is on, unless switched off (sellora.grid = off, or the layout\'s classic)', Y.run('pkGridOff')() === false
    && (Y.store['sellora.grid'] = 'off', Y.run('pkGridOff')()) === true && (delete Y.store['sellora.grid'], Y.store['sellora.layout'] = 'classic', Y.run('pkGridOff')()) === true);
  ok('Campaigns keeps its own drill-down table (UI 5): pkGrid leaves campsTable alone', JSON.stringify(Y.run('PKG_OWN')) === '["campsTable"]' && Y.pkGrid('campsTable', {}) === null);
}

/* ---------- 5. the pages' totals = the page's own ---------- */
// A small account (a copy of xl-st-ng-plc-test.js's, so this test stands alone): Ridhi, four campaigns.
const nowIst = () => new Date(Date.now() + 5.5 * 3600000).toISOString().slice(0, 16).replace('T', ' ');
const T = (t, cid, ag, c, sp, o, s, kw, mt) => ({ t, cid, ag, c, sp, o: o || 0, s: s || 0, i: c * 20, kw: kw || 'close-match', mt: mt || 'TARGETING_EXPRESSION_PREDEFINED' });
function account(C) {
  const SP = [T('table runner', 'c1', 'a1', 200, 100, 20, 500, 'table runner', 'BROAD'), T('table runner', 'c3', 'a3', 120, 90, 3, 110, 'runner', 'PHRASE'),
    T('plastic table runner', 'c1', 'a1', 90, 27, 0, 0, 'table runner', 'BROAD'), T('plastic table runner', 'c2', 'a2', 60, 18, 0, 0), T('linen napkins', 'c2', 'a2', 40, 20, 6, 120),
    T('linen placemats', 'c2', 'a2', 10, 6, 3, 60), T('cotton throw', 'c2', 'a2', 12, 6, 0, 0), T('plastic tablecloth', 'c2', 'a2', 140, 21, 0, 0),
    T('vinyl runner', 'c1', 'a1', 90, 27, 0, 0, 'table runner', 'BROAD'), T('vinyl runner', 'c2', 'a2', 160, 32, 0, 0), T('plastic napkins', 'c2', 'a2', 150, 30, 0, 0)];
  const names = { c1: 'SP - Runner - Broad', c2: 'SP - Napkins - Auto', c3: 'SP - Runner - Phrase', c4: 'SP - Placemat - Launch', a1: 'Runner broad', a2: 'Napkins auto', a3: 'Runner phrase', a4: 'Placemat' };
  const ST = C.ST;
  ST.set = { at: nowIst(), d: { SP: { rows: SP, from: '2026-10-14', to: '2026-11-12', names, grams: [] } } };
  ST.rec = { at: nowIst(), d: { SP: { rows: [{ ag: 'a1', t: 'plastic table runner', c: 12, sp: 3.6, o: 0, s: 0, i: 300 }], from: '2026-11-26', to: '2026-12-02' } } };
  ST.tgts = { SP: { rows: [{ t: 'table runner', mt: 'BROAD', ag: 'a1', cid: 'c1', c: 290, sp: 127, o: 20, s: 500 }, { t: 'runner', mt: 'PHRASE', ag: 'a3', cid: 'c3', c: 120, sp: 90, o: 3, s: 110 },
    { t: 'close-match', mt: 'TARGETING_EXPRESSION_PREDEFINED', ag: 'a2', cid: 'c2', c: 612, sp: 149, o: 9, s: 180 }], names } };
  ST.terms = {};
  ST.ag = { SP: { rows: [{ ag: 'a1', cid: 'c1', a: 'B0RUNNER01', sku: 'RUN-01', s: 500, sp: 127, c: 290, o: 20, i: 5800, st: 'E' }, { ag: 'a2', cid: 'c2', a: 'B0NAPKIN01', sku: 'NAP-01', s: 180, sp: 149, c: 612, o: 9, i: 12000, st: 'E' },
    { ag: 'a3', cid: 'c3', a: 'B0RUNNER01', sku: 'RUN-01', s: 110, sp: 90, c: 120, o: 3, i: 2400, st: 'E' }, { ag: 'a4', cid: 'c4', a: 'B0MAT00001', sku: 'MAT-01', s: 0, sp: 0, c: 0, o: 0, i: 0, st: 'E' }],
  groups: { a1: { a: ['B0RUNNER01'] }, a2: { a: ['B0NAPKIN01'] }, a3: { a: ['B0RUNNER01'] }, a4: { a: ['B0MAT00001'] } },
  parent: { B0RUNNER01: 'B0RUNPAR01', B0NAPKIN01: 'B0NAPPAR01', B0MAT00001: 'B0MATPAR01' }, names } };
  ST.ent = { at: nowIst(), d: { SP: { kw: [['k1', 'a1', 'c1', 'table runner', 'BROAD', 0.9, 'ENABLED', 0], ['k3', 'a3', 'c3', 'runner', 'PHRASE', 0.8, 'ENABLED', 0]],
    tg: [['t1', 'a2', 'c2', 'close-match', 0.6, 'ENABLED', 0]], neg: [],
    cp: { c1: ['SP - Runner - Broad', 'ENABLED', 25, 'LEGACY_FOR_SALES', 20, 10, 10, 'MANUAL', '20260101'], c2: ['SP - Napkins - Auto', 'ENABLED', 15, 'LEGACY_FOR_SALES', 0, 0, 0, 'AUTO', '20260101'],
      c3: ['SP - Runner - Phrase', 'PAUSED', 10, 'LEGACY_FOR_SALES', 0, 0, 0, 'MANUAL', '20260101'], c4: ['SP - Placemat - Launch', 'ENABLED', 10, 'LEGACY_FOR_SALES', 0, 0, 0, 'MANUAL', '20260101'] },
    ag: { a1: ['c1', 'Runner broad', 0.75, 'ENABLED'], a2: ['c2', 'Napkins auto', 0.5, 'PAUSED'], a3: ['c3', 'Runner phrase', 0.5, 'ENABLED'], a4: ['c4', 'Placemat', 0.5, 'ENABLED'] } } } };
  ST.plc = { at: nowIst(), from: '2026-10-14', to: '2026-11-12', d: { SP: { from: '2026-10-14', to: '2026-11-12', rows: [
    { cid: 'c1', cn: 'SP - Runner - Broad', p: 'Top of Search on-Amazon', i: 5000, c: 200, sp: 150, o: 12, s: 600 }, { cid: 'c1', cn: 'SP - Runner - Broad', p: 'Other on-Amazon', i: 3000, c: 100, sp: 60, o: 0, s: 0 },
    { cid: 'c1', cn: 'SP - Runner - Broad', p: 'Detail Page on-Amazon', i: 2000, c: 50, sp: 20, o: 1, s: 40 }, { cid: 'c2', cn: 'SP - Napkins - Auto', p: 'Top of Search on-Amazon', i: 4000, c: 150, sp: 80, o: 9, s: 180 },
    { cid: 'c2', cn: 'SP - Napkins - Auto', p: 'Other on-Amazon', i: 9000, c: 400, sp: 69, o: 0, s: 0 }] } } };
  ST.plcr = { d: { SP: { rows: [{ cid: 'c1', p: 'Other on-Amazon', sp: 14.6, c: 20, o: 0, s: 0 }] } } };
  ST.loaded = true; ST.extra = true; ST.costs = false;
  const fresh = { ok: true, at: nowIst(), err: {} };
  ST.src = { srchTerm: fresh, targeting: fresh, adGroup: fresh, adEntities: fresh, stSettled: fresh, tgtSettled: fresh, plcSettled: fresh };
  C.STS.SP = Object.assign({}, C.STA_SET_DEF.SP, { fallbackTgt: 30, fallbackBe: 45 });
  C.STS.where = 'fs';
  C.STS.stamp = (C.STS.stamp || 0) + 1;
}
const NAMES = ['ST', 'STS', 'STA_SET_DEF', 'renderSt', 'staLists', 'staXlSpec', 'renderPlx', 'PK_TBL', 'pkFigs', 'pkSumFigs',
  'setView: (v, s) => { ST_VIEW = v; ST_SUB = s || ST_SUB; ST_PG = 0; ST_SIZE = 1; }', 'getLast: () => ST_LAST', 'getAllG: () => STA_ALLG', 'getPlx: () => PLX_LAST'];
function page() {
  const S = setup({ ngram: true, plc: true, names: NAMES, ctx: { wTitle: () => '', WEEKLY: { rows: {}, weeks: [] }, wWeekDone: () => true, pfCostOf: () => null, BRAND_NAME: { SP: 'Ridhi' } } });
  account(S.C);
  S.$('stBrand').value = 'SP';
  S.$('paneSt').classList.remove('hide');
  return S;
}
const near = (a, b) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) < 0.005;
const xlTot = (spec, label) => { const t = (spec && spec.totals || []).find(x => x[0] === label); return t ? t[1] : undefined; };

console.log('\n== 5. the pages\' totals = the page\'s own ==');
{
  const S = page(), { C } = S;
  C.setView('all');
  C.renderSt();
  const t = (C.PK_TBL.stTable || {}).totals, spec = C.staXlSpec();
  const rows = C.getLast();
  ok('Search Term Analysis, All terms: the table gets a totals row (every row after the filters, every page: the page shows 1 a page here)',
    !!t && t.n === C.getAllG().length && rows.length > 1, JSON.stringify(t));
  ok('…its Spend, Sales, Orders and Clicks = the Excel file\'s totals of the same rows', !!t && near(t.sp, xlTot(spec, 'Spend')) && near(t.s, xlTot(spec, 'Ad sales')) && t.o === xlTot(spec, 'Orders') && t.c === xlTot(spec, 'Clicks'),
    JSON.stringify([t, spec && spec.totals]));
  const F = C.pkFigs(t);
  ok('…its ACoS = the file\'s ACoS (spend ÷ sales of the sums), not an average of the rows\'', near(F.acos, xlTot(spec, 'ACoS'))
    && !near(F.acos, rows.filter(r => r.s > 0).reduce((a, r) => a + r.sp / r.s * 100, 0) / rows.filter(r => r.s > 0).length), [F.acos, xlTot(spec, 'ACoS')].join(' vs '));
  C.setView('scale');
  C.renderSt();
  const t2 = C.PK_TBL.stTable.totals, spec2 = C.staXlSpec();
  ok('Worth scaling: the same, over its term rows', !!t2 && t2.n === C.getLast().length && near(t2.sp, xlTot(spec2, 'Spend')) && near(t2.s, xlTot(spec2, 'Ad sales')), JSON.stringify([t2, spec2 && spec2.totals]));
  C.setView('burn', 'term');
  C.renderSt();
  const t3 = C.PK_TBL.stTable.totals, spec3 = C.staXlSpec();
  ok('Burning money, by search term: the same (its own "Total" row with Money burned stays, the grid pins it)', !!t3 && near(t3.sp, xlTot(spec3, 'Spend')) && t3.o === xlTot(spec3, 'Orders')
    && /<tr class="tot">/.test(S.$('stTable').innerHTML), JSON.stringify([t3, spec3 && spec3.totals]));
  C.setView('burn', 'word');
  C.renderSt();
  ok('By word: no totals row (a search term holds several words: the sum would count it twice)', C.PK_TBL.stTable.totals === null);
  C.setView('paths');
  C.renderSt();
  ok('Competing paths: none either, and its first two columns (Role, Path) stay at the front', C.PK_TBL.stTable.totals === null && C.PK_TBL.stTable.lead === 2);
  C.setView('all');
  C.renderSt();
  ok('the group row\'s Path cell is a "2 paths →" link that opens the paths in the side panel (the row\'s Details)',
    /<td class="sta-path"><button type="button" class="sta-linkbtn sta-paths" data-stdr="a:SP\|[^"]+" title="Open the 2 paths in the side panel"><b>2 paths<\/b> →<\/button>/.test(S.$('stTable').innerHTML), S.$('stTable').innerHTML.slice(0, 200));

  S.$('plcBrand').value = 'SP';
  S.$('panePlc').classList.remove('hide');
  C.renderPlx();
  const P = C.getPlx(), pt = (C.PK_TBL.plxTable || {}).totals;
  const camps = (P && P.sorted) || [];
  const sum = k => camps.reduce((a, c) => a + (c[k] || 0), 0);
  ok('Placement: a totals row over every campaign after the filters (all pages)', !!pt && pt.n === camps.length && camps.length > 0, JSON.stringify(pt));
  ok('…= the campaigns\' own figures added up (the rows the Excel file lists): spend, sales, orders, clicks', !!pt && near(pt.sp, sum('sp')) && near(pt.s, sum('s')) && pt.o === sum('o') && pt.c === sum('c'),
    JSON.stringify([pt, sum('sp'), sum('s')]));
  ok('…which are the placements\' own (each campaign = its placements)', camps.every(c => near(c.sp, c.rows.reduce((a, r) => a + r.sp, 0))));
  ok('…ACoS from the sums', !!pt && near(C.pkFigs(pt).acos, sum('sp') / sum('s') * 100));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
