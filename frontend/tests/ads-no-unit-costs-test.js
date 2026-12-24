/* OUR OWN TEST (never touched by the sync): ADVERTISING KNOWS NO UNIT COSTS (24 Dec 2026). vishesh, that day: there will be none, and the ad
 * pages must not need them. Every target is the brand's own, in Lists & settings (ads-numbers.js staFb); a unit cost that is saved all the same
 * changes nothing there. Profit & Margin and Reimbursement still read them.
 *   THE CODE     no ad page's file names a cost, the cost model or what reads them, but for the one sum that Listing's Keyword Winner asks for
 *   THE TARGET   one for a brand and all its products; 20 points between target and break-even, whatever Profit & Margin has saved
 *   THE PAGES    Today works with every way to a unit cost blocked, and is the same with costs saved; Campaign × product and Inventory Guard judge by the brand
 *   THE WORDS    no page asks for a unit cost, says one is missing or that one would come first
 * The night's lists, and that the server's run never asks for a cost: ads-night-test.js. In a real browser, every page: sellora-ads-no-unit-costs-chrome-test.js.
 *   node tests/ads-no-unit-costs-test.js */
'use strict';
const fs = require('fs'), path = require('path');
const { app, settle, strip, STOCK, J } = require('./ads-today-test.js');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 700) : '')); } };
const same = (name, a, b) => ok(name, JSON.stringify(a) === JSON.stringify(b), JSON.stringify(a) + ' instead of ' + JSON.stringify(b));
const clone = x => JSON.parse(JSON.stringify(x));
const FRONT = path.join(__dirname, '..'), ADS = path.join(FRONT, 'src', 'app', 'ads'), read = (...p) => fs.readFileSync(path.join(...p), 'utf8');
const files = fs.readdirSync(ADS).filter(f => f.endsWith('.js'));
// everything of Profit & Margin that holds, reads or works with a unit cost
const NAMES = ['COST', 'COST_AT', 'COST_BY', 'loadCosts', 'pfCostOf', 'pfModel', 'pfSolve', 'PF_MODEL', 'PF_DEFAULT_MODEL', 'cpBreakEven', 'costErr'];

(async () => {
  console.log('== THE CODE ==');
  {
    const re = new RegExp('\\b(' + NAMES.join('|') + ')\\b|ST\\.costs\\b|audit/costs|\'audit\', \'costs\'');
    // the break-even of Keyword Winner (listing/kw-win.js) stands in search-terms.js: it may be there once, and nobody here may call it
    const KW = /\/\*\* The ACoS at which an ad sale makes nothing[\s\S]*?\nfunction cpBreakEven\(asin, price\) \{[\s\S]*?\n\}\n/, st = read(ADS, 'search-terms.js');
    const hits = files.flatMap(f => (f === 'search-terms.js' ? st.replace(KW, '') : read(ADS, f)).split(/\r?\n/).map((l, i) => (re.test(l) ? f + ':' + (i + 1) + ' ' + l.trim().slice(0, 90) : '')).filter(Boolean));
    ok(`none of the ${files.length} files of the ad pages names a unit cost, the cost model or what reads them`, files.length > 30 && !hits.length, hits);
    ok('(the one sum left is Keyword Winner\'s, and Profit & Margin still keeps the costs)', KW.test(st) && /cpBreakEven\(asin, price\)/.test(read(FRONT, 'src', 'app', 'listing', 'kw-win.js')) && re.test(read(FRONT, 'src', 'app', 'sales', 'profit-margin.js')));
  }

  // every way to a unit cost, blocked: a page that so much as looks at one stops here
  const touched = [], traps = {};
  NAMES.forEach(n => Object.defineProperty(traps, n, { enumerable: true, value: new Proxy(function () {}, { get(t, k) { touched.push(n + '.' + String(k)); return undefined; }, has(t, k) { touched.push(n + ' has ' + String(k)); return false; }, ownKeys() { touched.push(n + ' keys'); return []; }, apply() { touched.push(n + '()'); return null; } }) }));

  console.log('\n== THE TARGET ==');
  {
    const C = app({ globals: traps });
    const at = (tgt, be) => J(C, `(() => { STS.where = 'fs'; STS.SP = { fallbackTgt: ${tgt}, fallbackBe: ${be} }; STS.CPC = {}; return staTgtOf('SP'); })()`);
    same('a target and a break-even: both as typed', at(16, 40), { tgt: 16, be: 40 });
    same('a target alone: 20 points to its break-even', at(16, 0), { tgt: 16, be: 36 });
    same('a break-even alone: its target 20 points under it, at least 1%', [at(0, 36), at(0, 12)], [{ tgt: 16, be: 36 }, { tgt: 1, be: 12 }]);
    same('neither: none, and the brand is named as one without', [at(0, 0), J(C, 'staNoTgtBrands([\'SP\', \'CPC\'])')], [null, ['SP', 'CPC']]);
    same('…until the saved targets are read, nothing is said of it', J(C, '(() => { STS.where = \'\'; return staNoTgtBrands([\'SP\', \'CPC\']); })()'), []);
    ok('nothing looked for a unit cost or for the cost model', !touched.length, touched);
  }

  console.log('\n== THE PAGES ==');
  {
    const st = clone(STOCK), costs = { 'audit/costs': { c: { B0RUNNER01: { c: 9 }, B0NAPKIN01: { c: 9 }, B0CPCNAVY1: { c: 9 } }, model: { oh: 3, sal: 1 }, at: '2026-12-01 10:00' } };
    const today = async o => { const C = app(o); C.run('$(\'paneToday\').classList.remove(\'hide\'); ensureToday();'); await settle(200); return C; };
    const A = await today({ store: clone(st), globals: traps }), B = await today({ store: Object.assign(clone(st), costs), globals: traps });
    const page = C => J(C, 'TDY.T && TDY.T.list.map(a => [a.id, a.n, a.stake, (a.rows || []).map(r => r.n)])');
    ok('Today opens with every way to a unit cost blocked', (page(A) || []).length > 3 && !touched.length, { list: (page(A) || []).map(x => x[0]), touched });
    same('…and with costs saved it is the same page, letter for letter', [page(B), strip(B.els.tdyMain.innerHTML)], [page(A), strip(A.els.tdyMain.innerHTML)]);
    ok('…which it never asked for', !A.reads.concat(B.reads).some(p => /costs/.test(p)), B.reads);
    ok('…the list it keeps says that no unit cost was gone by', J(A, '[TDY.saved && TDY.saved.u]')[0] === 0, J(A, '[TDY.saved && TDY.saved.u]'));
    // a product by its brand's target, on the pages that look at one product at a time
    A.run(`STS.where = 'fs'; STS.SP = { fallbackTgt: 16, fallbackBe: 40 }; STS.CPC = {};`);
    const cp = (sp, brand) => J(A, `(r => { const x = cpVerdict(r); return [x.act, x.why]; })({ brand: '${brand || 'SP'}', st: 'E', stock: 900, fc: 0, cover: 90, raise: 90, sp: ${sp}, s: 1000, o: 20, c: 200, tgt: ${brand ? 'null' : 16} })`);
    same('Campaign × product: over the target, within it, well under it, and a brand without one', [cp(300)[0], cp(150)[0], cp(80)[0], cp(300, 'CPC')[0]], ['Lower bids', 'Keep', 'Scale up', 'No target']);
    ok('…each reason names the brand\'s target, never a break-even or a cost', [cp(300), cp(150), cp(80)].every(x => /target 16% \(Lists & settings\)/.test(x[1])) && ![cp(300), cp(150), cp(80), cp(300, 'CPC')].some(x => /break-even|unit cost/i.test(x[1])), [cp(300), cp(300, 'CPC')]);
  }

  console.log('\n== THE WORDS ==');
  {
    // the text of the files without their comments: whole-line and trailing ones, and blocks (a name in a comment explains, on screen it would ask)
    const bare = s => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/ .*$/gm, '');
    const said = files.flatMap(f => (bare(read(ADS, f)).match(/.{0,60}(unit cost|costs arrive|left after ads|Profit &(amp;)? Margin cost).{0,60}/gi) || []).map(x => f + ': ' + x));
    ok('no ad page says "unit cost", "left after ads" or waits for costs to arrive', !said.length, said);
    const html = read(FRONT, 'src', 'index.html').replace(/<!--[\s\S]*?-->/g, ''), panes = ['paneTrends', 'paneToday', 'paneSt', 'paneNgram', 'panePlc', 'paneCamp', 'panePpcn', 'paneInvguard', 'paneBudgets', 'paneDaypart', 'paneCbuild'];
    const cut = id => { const i = html.indexOf(`id="${id}"`); if (i < 0) return null; const j = html.slice(i + 10).search(/\sid="pane[A-Z]\w*"/); return html.slice(i, j < 0 ? undefined : i + 10 + j); };
    ok('…nor does the page\'s own HTML, in any of the 11 panes', panes.every(p => cut(p) !== null) && !panes.some(p => /unit cost/i.test(cut(p))), panes.filter(p => cut(p) === null || /unit cost/i.test(cut(p))));
    ok('Lists & settings asks for each brand\'s target by its name', /Target ACoS for \$\{staEsc\(staBrandName\(|Target ACoS for \$\{staBrandName\(/.test(read(ADS, 'search-terms.js')));
  }
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.log('FAIL the test itself stopped: ' + (e && e.stack || e)); process.exit(1); });
