/* OUR OWN TEST (never touched by the sync): SEARCH TERMS AND TARGETING, TWO CARDS on Search Term Analysis (23 Dec 2026), over the real
 * files in the stub page ads-audit-test.js uses. What is seen and pressed on the page: tests/sellora-ads-two-cards-chrome-test.js.
 *   CARDS    each card has the figures of its own report, small search terms included, and says how many rows and suggestions it has;
 *   TABLES   each card's full table adds up to its card; no search term in a Targeting table, no target in a Search terms one;
 *   LINE     the open card's line adds up to its ad spend;
 *   VIEWS    the view says which card is open: old links still open what they opened, new ones are kept in the address;
 *   FILTERS  the search, the product filter, Verdict and Tag work on both cards;
 *   STEPS    a target's badge and next step; what can be ticked; ticks let go when the other card opens;
 *   FILES    the CSV and the Excel file of the two new tables.
 *   node tests/sellora-ads-two-cards-test.js */
'use strict';
const fs = require('fs'), path = require('path');
const { setup } = require('./ppc-history-test.js');
const { stAccount, strip, money0 } = require('./ads-audit-test.js');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 900) : '')); } };
const near = (a, b, d) => Math.abs(a - b) < (d || 0.005);
const sum = (rows, k) => rows.reduce((t, r) => t + (r[k] || 0), 0);

const NAMES = ['ST', 'STS', 'STA_SET_DEF', 'STA_F', 'STA_PART_TABS', 'STA_PART_TWIN', 'staModel', 'staLists', 'staActCount', 'staBurnSum', 'staPartFigs', 'staTab', 'staPart', 'staTgtShow', 'staTgtAct', 'staCanTick', 'staViewRows',
  'staSetView', 'staStSet', 'staStGet', 'staXlSpec', 'staSorted', 'staGridTot', 'renderSt', 'adsBrandTotals', 'ST_SEL', 'getLast: () => ST_LAST', 'getView: () => [ST_VIEW, ST_SUB]', 'setSort: (k, d) => { ST_SORT = { k, d }; }'];
// The account of ads-audit-test.js, with a target of every kind: an exact keyword worth scaling, one with no sale, a product target
// (another brand's), a category, one nobody clicked, and a search term caught by the exact keyword.
function page(o) {
  const files = [];
  let last = '';
  const S = setup({ names: NAMES, ctx: { WEEKLY: { rows: {}, weeks: [] }, wWeekDone: () => true, wTitle: () => '', pfCostOf: () => null, Blob: class { constructor(p) { last = p.join(''); } }, URL: { createObjectURL: () => 'blob:1', revokeObjectURL() {} },
    document: { addEventListener() {}, querySelectorAll: () => [], createElement: () => { const a = { click() { files.push({ name: a.download, text: last }); } }; return a; } } } });
  const { C, $ } = S;
  stAccount(C.ST, C.STS, C.STA_SET_DEF, o);
  const kw = (t, mt, ag, cid, c, sp, n, s) => ({ t, mt, ag, cid, c, sp, o: n, s, i: c * 20 });
  C.ST.tgts.SP.rows.push(kw('linen napkins set', 'EXACT', 'a3', 'c3', 300, 60, 30, 900), kw('glass runner', 'EXACT', 'a1', 'c1', 210, 84, 0, 0), kw('asin="B0OTHER999"', 'TARGETING_EXPRESSION', 'a2', 'c2', 30, 15, 0, 0),
    kw('category="12345"', 'TARGETING_EXPRESSION', 'a2', 'c2', 12, 5, 1, 40), kw('nobody typed this', 'PHRASE', 'a3', 'c3', 0, 0, 0, 0));
  C.ST.set.d.SP.rows.push({ t: 'linen napkins set of 6', cid: 'c3', ag: 'a3', c: 300, sp: 59, o: 30, s: 900, i: 6000, kw: 'linen napkins set', mt: 'EXACT' });
  C.STS.stamp++;
  $('stBrand').value = 'ALL';
  $('paneSt').classList.remove('hide');
  C.renderSt();
  return Object.assign(S, { files });
}
const cardsOf = $ => Object.fromEntries($('stParts').innerHTML.split('data-part="').slice(1).map(h => [h.slice(0, h.indexOf('"')), h]));
const figOf = (h, k) => Number((new RegExp(`<small>${k}</small><b>(?:<span[^>]*>)?\\$?([\\d,.]+)`).exec(h) || [])[1].replace(/,/g, ''));

console.log('== CARDS: each its own report ==');
{
  const { C, $ } = page(), L = C.staLists(), F = C.staPartFigs(L), h = cardsOf($), rows = C.ST.set.d.SP.rows.concat(C.ST.set.d.CPC.rows), tg = C.ST.tgts.SP.rows.concat(C.ST.tgts.CPC.rows);
  ok('two cards, Search terms and Targeting, the first one open', Object.keys(h).join() === 'term,tgt' && /<b class="sta-part-t">Search terms<\/b>/.test(h.term) && /<b class="sta-part-t">Targeting<\/b>/.test(h.tgt) && / on" data-part="term/.test($('stParts').innerHTML) && !/ on" data-part="tgt/.test($('stParts').innerHTML));
  ok('Search terms: the search-term report\'s spend (small terms included), sales and orders', near(F.term.sp, sum(rows, 'sp') + 100) && near(F.term.s, sum(rows, 's')) && F.term.o === sum(rows, 'o') && F.term.small === 100 && F.term.smallN === 40
    && figOf(h.term, 'Ad spend') === Math.round(F.term.sp) && figOf(h.term, 'Ad sales') === Math.round(F.term.s) && figOf(h.term, 'Orders') === F.term.o, F.term);
  ok('Targeting: the targeting report\'s spend, sales, orders and clicks', near(F.tgt.sp, sum(tg, 'sp')) && near(F.tgt.s, sum(tg, 's')) && F.tgt.o === sum(tg, 'o') && F.tgt.c === sum(tg, 'c')
    && figOf(h.tgt, 'Ad spend') === Math.round(F.tgt.sp) && figOf(h.tgt, 'Ad sales') === Math.round(F.tgt.s) && figOf(h.tgt, 'Orders') === F.tgt.o && figOf(h.tgt, 'Clicks') === F.tgt.c, F.tgt);
  ok('…the same figures as every other Advertising page (the brand totals)', near(F.tgt.sp, C.adsBrandTotals(L.M).all.sp) && F.tgt.c === C.adsBrandTotals(L.M).all.c);
  ok('Search terms shows no Clicks (the small terms\' clicks are not kept); Potential Budget Recovery is there and only there', !/<small>Clicks/.test(h.term) && /<small>Potential Budget Recovery/.test(h.term) && !/Potential Budget Recovery/.test(h.tgt));
  const A = C.staActCount(L);
  ok('each says how many rows and how many suggestions it has', strip(h.term).includes(`${new Set(L.all.map(r => r.brand + r.tk)).size} search terms · ${A.rows} suggestion`) && strip(h.tgt).includes(`${tg.length} keywords and targets · ${A.tgts} suggestion`) && A.rows > 0 && A.tgts > 0, [strip(h.term), strip(h.tgt)]);
  ok('the i says why the two totals are close, not equal, and how far apart they are here', /same clicks/.test($('stSum').innerHTML) && new RegExp(`close, not equal: here \\${money0(Math.abs(F.term.sp - F.tgt.sp))} of ad spend and \\${money0(Math.abs(F.term.s - F.tgt.s))} of ad sales apart`).test($('stSum').innerHTML), strip($('stSum').innerHTML));
}

console.log('\n== TABLES and LINE: a card\'s table adds up to the card ==');
{
  const { C, $ } = page();
  C.staSetView('all');
  let L = C.staLists(), F = C.staPartFigs(L), rows = C.getLast();
  ok('All terms: search terms only, and with the small terms they add up to the card', rows.length === C.ST.set.d.SP.rows.length + C.ST.set.d.CPC.rows.length && rows.every(r => r.type !== 'target') && near(sum(rows, 'sp') + F.term.small, F.term.sp) && near(sum(rows, 's'), F.term.s));
  const line = () => [...$('stSum').innerHTML.replace(/<span class="sta-dash[\s\S]*?<\/span>/g, '').matchAll(/<b>([^<]+)<\/b> \$([\d,]+) spend/g)].map(m => [m[1], Number(m[2].replace(/,/g, ''))]);
  let l = line();
  ok('…its line: Branded, Non-branded and Small terms add up to its ad spend', l.length === 3 && Math.abs(l.reduce((t, x) => t + x[1], 0) - F.term.sp) <= 2 && l.map(x => x[0]).join('|') === 'Branded|Non-branded|Small terms, not listed', l);
  C.staSetView('tall');
  L = C.staLists(); F = C.staPartFigs(L); rows = C.getLast();
  ok('All targets: every keyword and target, the ones nobody clicked too, and no search term', rows.length === C.staModel().tgAll.length && rows.length === 9 && rows.every(r => r.type === 'target') && rows.some(r => r.kw === 'nobody typed this' && !r.c), rows.map(r => r.kw));
  ok('…they add up to the card: spend, sales, orders, clicks', ['sp', 's', 'o', 'c'].every(k => near(sum(rows, k), F.tgt[k])) && near(C.staGridTot().sp, F.tgt.sp) && C.staGridTot().what === 'keywords and targets', C.staGridTot());
  l = line();
  ok('…its line: by match type, adding up to its ad spend', l.map(x => x[0]).join('|') === 'Exact|Phrase|Broad|Auto|Products and categories' && Math.abs(l.reduce((t, x) => t + x[1], 0) - F.tgt.sp) <= 3, l);
  const head = strip($('stTable').innerHTML.split('</thead>')[0]);
  ok('…its columns: the keyword or target first, then verdict, next step, the figures, campaign', /^Keyword \/ target Verdict Next step Spend/.test(head.replace(/[▲▼↕]/g, '').replace(/\s+/g, ' ').trim()) && !/Search term/.test(head), head);
  C.staSetView('tscale');
  rows = C.getLast();
  ok('Worth scaling (Targeting): the exact keyword that sells under target, with a higher bid', rows.length === 1 && rows[0].kw === 'linen napkins set' && rows[0].next === 'raise' && /Raise/.test($('stTable').innerHTML), rows.map(r => [r.kw, r.next]));
  ok('…its box counts the same, and Burning money\'s is the table By target', new RegExp(`data-box="tscale"[\\s\\S]*?<b>${rows.length}</b>`).test($('stBoxes').innerHTML) && $('stBoxes').innerHTML.includes(money0(sum(L.burnTgt.filter(g => g.cat === 'burn'), 'burned'))) && !/data-box="(burn|scale|paths)"/.test($('stBoxes').innerHTML));
  C.staSetView('waste');
  C.setSort('stake', -1); C.renderSt();
  const b = C.getLast().map(g => g.burned || 0);
  ok('Burning money, by target: sorted by the money burned when that column is picked', b.length >= 2 && b[0] > 0 && b.every((v, i) => !i || v <= b[i - 1]), b);
}

console.log('\n== VIEWS: the view says which card is open ==');
{
  const { C, $ } = page();
  const at = o => { C.staStSet(o, true); C.renderSt(); return [C.staPart(), C.staTab()].join(); };
  ok('nothing in the address: Search terms, All terms', at({}) === 'term,all');
  ok('old links: Burning money by search term and by word stay in Search terms; by target is Targeting\'s', at({ view: 'burn' }) === 'term,burn' && at({ view: 'burn', sub: 'word' }) === 'term,burn' && at({ view: 'burn', sub: 'target' }) === 'tgt,waste' && at({ view: 'paths' }) === 'term,paths' && at({ view: 'scale' }) === 'term,scale');
  ok('New is Targeting\'s; the two new views open and are kept in the address', at({ view: 'new' }) === 'tgt,new' && at({ view: 'tall' }) === 'tgt,tall' && at({ view: 'tscale' }) === 'tgt,tscale' && C.staStGet().view === 'tscale');
  ok('Campaign × Product is in neither card, and neither is marked open', at({ view: 'cp' }) === ',cp' && !/sta-part on"/.test($('stParts').innerHTML) && $('stSum').classList.contains('hide'));
  ok('every tab has its twin in the other card', Object.entries(C.STA_PART_TWIN).every(([a, b]) => a === 'cp' || C.STA_PART_TABS.term.includes(a) !== C.STA_PART_TABS.term.includes(b)) && [...C.STA_PART_TABS.term, ...C.STA_PART_TABS.tgt].every(k => C.STA_PART_TWIN[k]));
  C.staSetView('waste'); C.staSetView('burn');
  ok('from Burning money by target back to Burning money of the search terms', C.staPart() === 'term' && C.getView().join() === 'burn,term');
  const html = fs.readFileSync(path.join(__dirname, '..', 'src', 'index.html'), 'utf8'), seg = html.slice(html.indexOf('id="stViewSeg"'), html.indexOf('</div>', html.indexOf('id="stViewSeg"')));
  ok('the page has a button for every tab', [...C.STA_PART_TABS.term, ...C.STA_PART_TABS.tgt, 'cp'].every(k => seg.includes(`data-v="${k}"`)) && !/data-s="target"/.test(html));
}

console.log('\n== FILTERS: both cards ==');
{
  const { C, $ } = page();
  $('stFilter').value = 'linen';
  C.renderSt();
  let L = C.staLists(), F = C.staPartFigs(L), h = cardsOf($);
  ok('a search: each card has only its own rows that match, the small terms left out', L.all.length === 3 && L.tgts.length === 1 && near(F.term.sp, sum(L.all, 'sp')) && F.term.small === 0 && near(F.tgt.sp, 60) && /filtered/.test(strip(h.term)) && /filtered/.test(strip(h.tgt)), [L.all.map(r => r.term), L.tgts.map(r => r.kw)]);
  ok('…and the line says why the small terms are not there', /cannot be searched or filtered/.test($('stSum').innerHTML) && !/Small terms, not listed/.test($('stSum').innerHTML));
  $('stFilter').value = '';
  C.STA_F.asin.add('SP|B0RUNNER01');
  C.renderSt();
  L = C.staLists(); F = C.staPartFigs(L);
  ok('a product: the search terms and the targets of the ad groups that advertise it', L.all.length > 0 && L.all.every(r => r.ag === 'a1') && L.tgts.map(g => g.kw).sort().join() === 'glass runner,table runner' && near(F.tgt.sp, 262 + 84), L.tgts.map(g => g.kw));
  C.STA_F.asin.clear();
  C.staSetView('tall');
  const by = (id, v) => { $(id).value = v; C.renderSt(); const r = C.getLast().map(g => g.kw).sort(); $(id).value = ''; return r; };
  const all = C.staLists().tgts;
  ok('Verdict works on targets: something to do, on hold, selling', by('stFV', 'act').join() === all.filter(C.staTgtAct).map(g => g.kw).sort().join() && by('stFV', 'act').length > 0 && by('stFV', 'scale').join() === 'linen napkins set'
    && by('stFV', 'burn').join() === all.filter(g => g.cat === 'burn').map(g => g.kw).sort().join() && by('stFV', 'ok').includes('linen napkins set'), [by('stFV', 'act'), by('stFV', 'ok')]);
  ok('Tag works on targets: another brand\'s product', by('stFTag', 'comp').join() === 'asin="B0OTHER999"', by('stFTag', 'comp'));
  ok('Match type works on targets', by('stFMt', 'exact').join() === 'glass runner,linen napkins set', by('stFMt', 'exact'));
}

console.log('\n== STEPS: a target\'s badge, its next step, the ticks ==');
{
  const { C, $ } = page();
  C.staSetView('tall');
  const all = C.staLists().tgts, of = kw => all.find(g => g.kw === kw), show = kw => C.staTgtShow(of(kw)), badge = kw => show(kw).badges[0][0];
  ok('one badge each, in the words of the search terms\' badges', all.every(g => C.staTgtShow(g).badges.length === 1) && badge('glass runner') === 'No sales' && badge('linen napkins set') === 'Room to grow' && badge('nobody typed this') === 'No clicks' && badge('table runner') === 'Over target', all.map(g => [g.kw, C.staTgtShow(g).badges[0][0]]));
  ok('a keyword with no sale: pause or a lower bid; one that sells well: a higher bid; none has a negative', /pause|reduce/.test(of('glass runner').next) && of('linen napkins set').next === 'raise' && all.every(g => !/neg/.test(g.next || '')));
  ok('only a row with a next step can be ticked', all.every(g => C.staCanTick(g) === C.staTgtAct(g)) && ($('stTable').innerHTML.match(/type="checkbox"[^>]*data-k/g) || []).length <= all.length);
  C.ST_SEL.set(of('glass runner').key, of('glass runner'));
  C.staSetView('waste');
  const kept = C.ST_SEL.size;
  C.staSetView('all');
  ok('the ticks stay from tab to tab of one card, and are let go when the other card opens', kept === 1 && C.ST_SEL.size === 0, [kept, C.ST_SEL.size]);
}

console.log('\n== FILES: CSV and Excel ==');
{
  const S = page(), { C, $ } = S;
  C.staSetView('tall');
  $('stCsv').onclick();
  const f = S.files[0] || { name: '', text: '' }, lines = f.text.trim().split(/\r?\n/);
  ok('the CSV of All targets: every keyword and target, named after the table', /^search-term-analysis-all-targets-30d-/.test(f.name) && lines.length === 10 && lines.slice(1).every(l => /all targets/.test(l)) && /Room to grow/.test(f.text), [f.name, lines.length, lines[1]]);
  const X = C.staXlSpec(), sheet = X.sheets[0], tot = k => (X.totals.find(t => t[0] === k) || [])[1];
  ok('the Excel file: a sheet "All targets" with the same rows, and both cards\' totals on the Summary', sheet.name === 'All targets' && sheet.rows.length === 9 && near(tot('Ad spend (Targeting card)'), C.staPartFigs(C.staLists()).tgt.sp) && near(tot('Ad spend (Search terms card)'), C.staPartFigs(C.staLists()).term.sp), [sheet.name, sheet.rows.length, X.totals.map(t => t[0])]);
  C.staSetView('tscale');
  const Y = C.staXlSpec().sheets[0];
  ok('…and one for Worth scaling', /scal/i.test(Y.name) && Y.rows.length === 1, [Y.name, Y.rows.length]);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
