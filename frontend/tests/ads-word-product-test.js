/* OUR OWN TEST (never touched by the sync): A NEW WORD GOES TO ITS OWN PRODUCT (25 Dec 2026), without a browser, over the real files in one
 * sandbox (tests/ads-today-test.js). One auto ad group of the made-up account below advertises four products, so by "the same product" alone
 * a search for placemats could go to the pillow covers' campaign.
 *   NAMES    what a search names (search-terms.js staKindsOf): whole words, the longer words first, words for the same thing together;
 *   SELLS    what an ad group sells (staSells): its products' titles and types, from wherever they are read, else its names;
 *   PLACE    staDestinations: a word that names a product goes only to an ad group that sells it, a word that names none goes where it always went;
 *   PAGES    Today (Scale, Consolidate), the "Add as exact" window, its lower bid for one search, the bar of ticked rows, N-Gram Analysis, the file.
 * Every name, search and figure here is made up. Nothing is sent anywhere.
 *   node tests/ads-word-product-test.js */
'use strict';
const { app, settle, press, strip, STOCK, richer, J, ids } = require('./ads-today-test.js');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 700) : '')); } };
const clone = x => JSON.parse(JSON.stringify(x));
const names = (C, t, title) => J(C, `[...staKindsOf(${JSON.stringify(t)}, ${!!title})]`).join(' + ');

/* ---------- the account: one mixed auto ad group, and a keyword campaign of each product but one ---------- */
const P = { mat: 'B0WPMAT001', nap: 'B0WPNAP001', plw: 'B0WPPLW001', run: 'B0WPRUN001' };
const TITLES = { [P.mat]: 'Woven Table Mats for Dining Table, Set of 6', [P.nap]: 'Striped Cloth Napkins, Set of 12', [P.plw]: 'Checked Cushion Covers 18 x 18, Pack of 2', [P.run]: 'Striped Runner for Table, 72 in' };
// words: [search, clicks, spend, orders, sales] found by the mixed auto ad group
const WORDS = [['jute placemats', 60, 20, 9, 400], ['checked pillow covers', 60, 20, 8, 380], ['gingham bread basket', 60, 20, 7, 360], ['housewarming gift', 60, 20, 6, 340], ['striped table linens', 60, 20, 5, 320]];
function account(o) {
  o = o || {};
  const C = richer(), G = C.adGroup.d.SP, E = C.adEntities.d.SP, S = C.stSettled.d.SP, packs = [G, S, C.targeting.d.SP, C.tgtSettled.d.SP];
  const camp = (cid, ag, cn, agn, kind, asins) => {
    asins.forEach((a, i) => G.rows.push({ ag, cid, a, sku: 'WP-' + a.slice(4, 7), s: 900 - i, sp: 40, c: 100, o: 20, i: 2000, st: 'E' }));
    G.groups[ag] = { a: asins };
    packs.forEach(p => { p.names[cid] = cn; p.names[ag] = agn; });
    E.cp[cid] = [cn, 'ENABLED', 30, 'LEGACY_FOR_SALES', 0, 0, 0, kind, '20260101'];
    E.ag[ag] = [cid, agn, 0.5, 'ENABLED'];
  };
  const kw = (ag, cid, t, mt) => { [C.targeting.d.SP.rows, C.tgtSettled.d.SP.rows].forEach(r => r.push({ t, mt, ag, cid, c: 100, sp: 40, o: 20, s: 900 })); E.kw.push(['k' + ag, ag, cid, t, mt, 0.6, 'ENABLED', 0]); };
  camp('w0', 'x0', 'SP - Everything - Auto', 'All', 'AUTO', [P.plw, P.nap, P.mat, P.run]);
  camp('w1', 'x1', 'SP - Checked - Exact', 'Checked exact', 'MANUAL', [P.plw]);          // the most exact of all: what every word went to
  camp('w2', 'x2', 'SP - Jute - Broad', 'Jute', 'MANUAL', [P.mat]);
  camp('w3', 'x3', 'SP - Striped - Phrase', 'Striped', 'MANUAL', [P.nap]);
  kw('x1', 'w1', 'checked cushion', 'EXACT'); kw('x2', 'w2', 'jute', 'BROAD'); kw('x3', 'w3', 'striped set', 'PHRASE');
  [C.targeting.d.SP.rows, C.tgtSettled.d.SP.rows].forEach(r => r.push({ t: 'close-match', mt: 'TARGETING_EXPRESSION_PREDEFINED', ag: 'x0', cid: 'w0', c: 300, sp: 100, o: 35, s: 1800 }));
  (o.words || WORDS).forEach(([t, c, sp, n, s]) => S.rows.push({ t, cid: 'w0', ag: 'x0', c, sp, o: n, s, i: c * 20, kw: 'close-match', mt: 'TARGETING_EXPRESSION_PREDEFINED' }));
  if (o.more) o.more(C, S);
  C.srchTerm = { at: C.stSettled.at, d: { SP: clone(S), CPC: clone(C.stSettled.d.CPC) } };
  return C;
}
const rowsOf = t => Object.entries(t).map(([asin, title]) => ({ asin, title, sku: 'WP-' + asin.slice(4, 7), parent: '' }));
const HEALTH = t => ({ SP: { rows: rowsOf(t) }, CPC: { rows: [] } });
const open = async o => {
  const C = app(Object.assign({ store: clone(STOCK), cache: account(o), globals: { HEALTH: HEALTH((o && o.titles) || TITLES) } }, o && o.app));
  C.run(`$('paneToday').classList.remove('hide'); ensureToday();`);
  await settle(200);
  return C;
};
const rowOf = t => `staModel('ALL', '30').rows.find(r => r.term === ${JSON.stringify(t)})`;
const quick = (C, t) => J(C, `(q => (q.items ? q.items.map(x => [x.kind, x.dest ? x.dest.agn : x.ag]) : q.skip))(staQuick(${rowOf(t)}))`);

(async () => {
  console.log('== NAMES: what a search names ==');
  {
    const C = app();
    ok('every product type that Search Term Analysis knows is one of the kinds, in a search and in a title', J(C, `STA_TYPES.filter(t => !staKindsOf(t).size || (t !== 'table linen' && !staKindsOf(t, true).size))`).length === 0, J(C, `STA_TYPES.filter(t => !staKindsOf(t).size)`));
    ok('spaces, hyphens, capitals and plurals make no difference', ['place mats', 'Placemats', 'place-mat', 'red placemat 13 x 19'].every(t => names(C, t) === 'placemats') && names(C, 'table cloths') === names(C, 'tablecloth'));
    ok('whole words only: quilted placemats are placemats, a dresser is no dress', names(C, 'quilted placemats') === 'placemats' && names(C, 'dresser top decor') === '', names(C, 'quilted placemats'));
    ok('the longer words win: pillow inserts are not pillow covers, a shower curtain is no curtain', names(C, 'pillow inserts 18 x 18') === 'pillow inserts' && names(C, 'striped shower curtain') === 'shower curtains');
    const same = [['dining table mats', 'Woven Placemats'], ['cushion covers', 'Throw Pillow Cover'], ['pillow cases', 'Decorative Pillow Covers'], ['euro shams', 'Ruffle Pillow Cover'], ['table cover', 'Round Tablecloth'],
      ['table linens', 'Linen Napkins'], ['table linens', 'Round Tablecloth'], ['cocktail napkins', 'Cloth Napkins'], ['serviettes', 'Cloth Napkins'], ['kleenex box holder', 'Tissue Box Cover'], ['lightweight comforter', 'Cotton Quilt'],
      ['dish cloths', 'Kitchen Towels'], ['hand towels', 'Kitchen Towels'], ['makeup bag', 'Toiletry Bag'], ['quilted bag', 'Tote Bag'], ['dresser scarf', 'Table Runner'], ['holiday placements', 'Placemats'], ['potholders', 'Pot Holder']];
    const lost = same.filter(([t, title]) => !J(C, `[...staKindsOf(${JSON.stringify(t)})].some(k => staKindsOf(${JSON.stringify(title)}, true).has(k))`));
    ok(`a good word is not lost for being called something else (${same.length} pairs)`, lost.length === 0, lost);
    ok('a search of two products names both', names(C, 'napkins and placemats set') === 'placemats + napkins' || names(C, 'napkins and placemats set') === 'napkins + placemats');
    ok('words that name no product name nothing', ['housewarming gift', 'boho table decor', 'stocking stuffers', 'linen', 'gifts for mom', ''].every(t => names(C, t) === ''), ['housewarming gift', 'boho table decor', 'stocking stuffers', 'linen'].map(t => names(C, t)));
    ok('"placement" means placemats when somebody types it, never in the name of a campaign', names(C, 'fall placements') === 'placemats' && names(C, 'SP - Top placement', true) === '');
  }

  console.log('\n== SELLS: what an ad group sells ==');
  const C = await open();
  const sells = (D, ag, cid) => J(D, `[...staSells('SP', '${ag}', '${cid}')]`).sort().join(' + ');
  {
    ok('from the titles of its products, whatever its name says', sells(C, 'x1', 'w1') === 'pillow covers' && sells(C, 'x2', 'w2') === 'placemats' && sells(C, 'x3', 'w3') === 'napkins', [sells(C, 'x1', 'w1'), sells(C, 'x2', 'w2'), sells(C, 'x3', 'w3')]);
    ok('a mixed ad group sells all of its products', sells(C, 'x0', 'w0') === 'napkins + pillow covers + placemats + table runners', sells(C, 'x0', 'w0'));
    const N = await open({ titles: {} });
    ok('no title read: by the names of the ad group and its campaign, and nothing where they say nothing', sells(N, 'a1', 'c1') === 'table runners' && sells(N, 'x2', 'w2') === '', [sells(N, 'a1', 'c1'), sells(N, 'x2', 'w2')]);
    N.run(`HEALTH.SP = { rows: ${JSON.stringify(rowsOf(TITLES))} };`);
    ok('…and by the titles as soon as they are in', sells(N, 'x2', 'w2') === 'placemats');
    const list = Object.entries(TITLES).map(([a, t], i) => ['S' + i, { sku: 'S' + i, asin: a, t: a === P.mat ? '' : t, pt: a === P.mat ? 'PLACEMAT' : '' }]);
    const L = await open({ titles: {}, app: { globals: { HEALTH: HEALTH({}), H_LOADED: false } } });
    L.run(`LM = { v: 1, list: { SP: new Map(${JSON.stringify(list)}), CPC: null } };`);
    ok('…or by the listing cache: its titles, and Amazon\'s product type', sells(L, 'x1', 'w1') === 'pillow covers' && sells(L, 'x2', 'w2') === 'placemats', [sells(L, 'x1', 'w1'), sells(L, 'x2', 'w2')]);
  }

  console.log('\n== PLACE: where a new word goes ==');
  {
    const all = t => J(C, `(r => staDestAll(r, false).map(c => c.agn))(${rowOf(t)})`), to = t => J(C, `(r => staDestinations(r, false).map(c => c.agn))(${rowOf(t)})`);
    ok('by "the same product" alone, every word of the mixed ad group would go to the pillow covers', WORDS.every(w => all(w[0])[0] === 'Checked exact' && all(w[0]).length === 3), WORDS.map(w => all(w[0])));
    ok('a word that names a product goes to that product\'s ad group', to('jute placemats').join() === 'Jute' && to('checked pillow covers').join() === 'Checked exact');
    ok('one that could mean several goes to one of those, the most exact first', to('striped table linens').join() === all('striped table linens').filter(x => x !== 'Checked exact').join(), to('striped table linens'));
    ok('one that names none goes where it always went', to('housewarming gift').join() === all('housewarming gift').join() && quick(C, 'housewarming gift')[0][1] === 'Checked exact');
    ok('one whose product has no campaign is left out, with why', to('gingham bread basket').length === 0 && quick(C, 'gingham bread basket') === 'it names bread baskets, but the campaigns it could go to sell other products', quick(C, 'gingham bread basket'));
    const N = await open({ titles: {} });
    ok('what the campaigns sell is not known: left out too, and said so', quick(N, 'jute placemats') === "it names placemats, and Sellora can't tell what the campaigns it could go to sell", quick(N, 'jute placemats'));
    ok('no ad group for its product at all: said as before', J(C, `(r => { const D = STM.dest.SP, k = D.kwAg; D.kwAg = new Set(); const q = staQuick(r); D.kwAg = k; return q.skip; })(${rowOf('jute placemats')})`) === 'no ad group to add it to');
    ok('a product page (ASIN) goes where it always went', J(C, `(r => staDestAll(Object.assign({}, r, { term: 'b0zzz00001' }), true).every(c => c.fit))(${rowOf('jute placemats')})`));
  }

  console.log('\n== PAGES ==');
  {
    const dlg = () => strip(C.els.tdyDlg.innerHTML);
    press(C, 'tdyMain', '[data-tdyadd]', { tdyadd: 'scale' });
    await settle(40);
    const go = J(C, `TDY.dlg.C.go.filter(x => x.it.kind === 'exact').map(x => [x.it.term, x.it.dest.agn])`), no = J(C, 'TDY.dlg.C.no');
    ok('Today, Scale: each word beside its own product', ids(C).includes('scale') && JSON.stringify(go.filter(x => WORDS.some(w => w[0] === x[0])).sort()) === JSON.stringify([['checked pillow covers', 'Checked exact'], ['housewarming gift', 'Checked exact'], ['jute placemats', 'Jute'], ['striped table linens', to0(C)]].sort()), [go, no]);
    ok('…and the one left out is said, with the reason', no.some(([w, n]) => n === 1 && /^it names bread baskets/.test(w)) && /Left out/.test(dlg()) && /1 It names bread baskets, but the campaigns it could go to sell other products/.test(dlg()), dlg().slice(0, 900));
    ok('the bulk file: each new keyword in the ad group of its own product', J(C, `TDY.dlg.C.go.filter(x => x.it.kind === 'exact').map(x => staRlBulk(x.it).row).map(r => [r['Keyword Text'], r['Ad Group ID']])`).some(r => r.join() === 'jute placemats,x2'));
    press(C, 'tdyDlg', '[data-tdyx]');
    // the window of Search Term Analysis
    C.run(`staOpen('exact', 'x', ${rowOf('jute placemats')})`);
    ok('the "Add as exact" window offers only ad groups that sell it, and says so', (C.els.stDlgBody.innerHTML.match(/<option value="\d/g) || []).length === 1 && />SP - Jute - Broad · Jute</.test(C.els.stDlgBody.innerHTML) && /This search names placemats, so only ad groups that sell them\./.test(strip(C.els.stDlgBody.innerHTML)), strip(C.els.stDlgBody.innerHTML));
    C.els.stExDest = Object.assign(C.els.stExDest || C.$('stExDest'), { value: '' }); C.$('stExBid').value = '0.4';
    C.run(`staOpen('exact', 'x', ${rowOf('gingham bread basket')})`);
    ok('…none sells it: it says which product, and nothing can be added', /No ad group fits/.test(C.els.stDlgBody.innerHTML) && /This search names bread baskets, and no manual keyword ad group that shares its product sells them/.test(strip(C.els.stDlgChecks.innerHTML)) && C.els.stDlgOk.disabled === true, strip(C.els.stDlgChecks.innerHTML));
    const N = await open({ titles: {} });
    N.$('stExDest').value = '0'; N.$('stExBid').value = '0.4';
    N.run(`staOpen('exact', 'x', ${rowOf('jute placemats')})`);
    ok('…not known what they sell: a person may still pick one, told to check it', /\(what it sells is not known\)/.test(N.els.stDlgBody.innerHTML) && /Sellora can't tell what Checked exact sells: check that it sells placemats/.test(strip(N.els.stDlgChecks.innerHTML)) && N.els.stDlgOk.disabled === false, strip(N.els.stDlgChecks.innerHTML));
    // a lower bid for one search only: a new exact keyword elsewhere, by the same rule
    const iso = t => J(C, `(r => { const q = staQuick(Object.assign({}, r, { next: 'iso', isoBid: 0.3 })); return q.items ? q.items.filter(x => x.kind === 'exact').map(x => x.dest.agn).join() : q.skip; })(${rowOf(t)})`);
    ok('its own exact keyword at a lower bid: the same rule', iso('jute placemats') === 'Jute' && /^it names bread baskets, but/.test(iso('gingham bread basket')), [iso('jute placemats'), iso('gingham bread basket')]);
    // N-Gram Analysis
    const ng = t => J(C, `(r => { const g = { _harv: { r: Object.assign({}, r, { tgtUse: 30 }) }, brand: 'SP', key: 'g', gram: 'g', term: 'g', terms: [r], cps: new Map(), n: 1, c: 60, sp: 20, o: 9, s: 400, conv: 1, zsp: 0, tail: 0, words: 1 }; const was = ngNext; ngNext = () => ({ act: 'harvest', r: g._harv.r }); const q = ngQuick(g, {}); ngNext = was; return q.items ? q.items[0].dest.agn : q.skip; })(${rowOf(t)})`);
    ok('N-Gram Analysis, "Harvest best term": the same rule', ng('jute placemats') === 'Jute' && /^it names bread baskets, but/.test(ng('gingham bread basket')), [ng('jute placemats'), ng('gingham bread basket')]);
  }

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
// Where the most exact of the table's campaigns is: the search that names no one table product goes there.
function to0(C) { return J(C, `(r => staDestinations(r, false)[0].agn)(${rowOf('striped table linens')})`); }
