/* OUR OWN TEST (never touched by the sync): THE CAMPAIGN BUILDER'S OTHER GOALS (PR 21, 23 Dec 2026), without a browser, over the real files and the
 * made-up account of ads-builder-test.js, with one product more that has no ads yet. The same pages in a real browser: sellora-ads-builder-chrome-test.js.
 *   NEW PRODUCT  one auto and one phrase campaign; which words, and why the others wait; each word blocked in the auto one from day 1
 *   OWN BRAND    your brand's searches, its name itself, your own product pages
 *   RIVALS       the pages you type or paste, the ones that sold already; never your own, never twice
 *   FILE         the new kinds of row; the small test file has one paused campaign of each kind; what is refused, and why
 *   DRAFTS       saved, opened, changed, two people at once, deleted; a draft keeps its words, and is on no other list
 *   LAUNCHED     where a campaign stands, day by day; its figures from both sources; the negatives in the old campaigns after 3 orders
 * Nothing is sent anywhere: the store, the backend and the page are stand-ins.
 *   node tests/ads-builder-goals-test.js */
'use strict';
const { settle, strip } = require('./ads-today-test.js');
const { TODAY, add } = require('./sellora-ads-harness.js');
const { page: base, press, change, caches, NAP, TC, PC } = require('./ads-builder-test.js');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 900) : '')); } };
const same = (name, a, b) => ok(name, JSON.stringify(a) === JSON.stringify(b), JSON.stringify(a) + ' instead of ' + JSON.stringify(b));

const NEW = 'B0NEWPARNT', CAT = { [NAP]: 'Napkin', [NEW]: 'Napkin', [TC]: 'Tablecloth', [PC]: 'Pillow cover' };
const TITLE = { B0NEWNAPK1: 'Ridhi Cloth Dinner Napkins, organic, set of 12', B0NEWNAPK2: 'Ridhi Cloth Dinner Napkins, organic, set of 6' };
async function page(o) {
  o = o || {};
  const C = await base(Object.assign({}, o, { stock: Object.assign({ 'NEW-1': 40, 'NEW-2': 25 }, o.stock), st: Object.assign({ 'NEW-1': 'BUYABLE,DISCOVERABLE', 'NEW-2': 'BUYABLE,DISCOVERABLE' }, o.st),
    globals: Object.assign({ HEALTH: { SP: { rows: [{ asin: 'B0NEWNAPK1', sku: 'NEW-1', parent: NEW }, { asin: 'B0NEWNAPK2', sku: 'NEW-2', parent: NEW }] }, CPC: { rows: [] } } }, o.globals) }));
  Object.assign(C, { CAT, TITLE });
  C.run(`wTitle = a => TITLE[a] || ''; pxCatOf = o => CAT[o.key] || ''; WEEKLY = { rows: { B0NAPKIN01: {} }, weeks: [] }; var RSLS = { d: null }; rslLoad = async () => {}; ST_RL.where = 'fs'; CB.lm = 'done'; cbReadMore = () => {}; CB.m = null; ST_RL.stamp++;`);
  C.fresh = () => C.run(`Object.keys(STA_ENTX).forEach(k => delete STA_ENTX[k]); ST_RL.stamp++; STM = null; Object.keys(CB_STM).forEach(k => delete CB_STM[k]); CB.m = null; renderBuilder();`);
  C.body = () => strip(C.els.cbBody.innerHTML);
  C.build = (p, g) => C.run(`cbStart('${p}', '', null, '${g}')`);
  C.X = () => C.json(`(X => X && ({ goal: X.goal, tgt: X.tgt, words: X.words.map(w => w.t), pages: X.pages.map(p => p.a), out: X.out.map(o => [o.w.a || o.w.t, o.why]), on: X.on.map(s => s.sku), ok: X.ok, checks: X.checks,
    camps: X.camps.map(c => ({ key: c.key, type: c.type, n: c.n, label: c.label, bid: c.bid, bud: c.bud, neg: c.neg, words: c.words.map(x => [x.t, x.bid]), pages: c.pages.map(x => [x.a, x.bid]) })) }))(cbBuild(cbModel()))`);
  // what is typed in "Add a word" (the page's own box is not there without a browser)
  C.type = async text => { C.els.paneCbuild.querySelector = s => (s === '[data-cbtype]' ? (C.els.box = C.els.box || { value: '', focus() {} }) : null); C.els.box = { value: text, focus() {} }; await press(C, '[data-cbtypeadd]'); };
  return C;
}

// (the same made-up account, for ads-builder-drafts-test.js)
module.exports = { page, NEW };

if (require.main === module) (async () => {
  console.log('== NEW PRODUCT ==');
  const C = await page();
  C.run(`CB.tab = 'build'; CB.goal = 'new'; renderBuilder();`);
  same('the products with stock and no ads running, and nothing else', C.json(`cbGoalList(cbModel(), 'new').map(p => [p.key, p.note, p.sub])`), [['SP|' + NEW, '65', 'in stock']]);
  ok('the goals are there before a product is picked, the one chosen marked', /Best words Already sell New product Find words that sell Own brand Protect your name Rivals On their pages Pick a product with no ads running/.test(C.body()) && /aria-checked="true" data-cbgoal="new"/.test(C.els.cbBody.innerHTML), C.body());
  await press(C, '[data-cbpick]', { cbpick: 'SP|' + NEW });
  let X = C.X();
  same('two campaigns: an auto one and a phrase one', X.camps.map(c => [c.type, c.label, c.n]), [['auto', 'Auto campaign', `Napkin - ${NEW} - Auto - find words`], ['phrase', 'Phrase campaign', `Napkin - ${NEW} - Phrase - find words`]]);
  same('its words: what sells for your products of the same kind, and what it is called', X.words, ['cloth napkins', 'cotton napkins', 'table napkins', 'dinner napkins', 'linen napkins']);
  same('the others, each with its reason; a tablecloth\'s word is not among them', X.out.map(o => o.join(': ')).sort(), ['floral napkins: clicks', 'napkins: win', 'red napkins: acos']);
  same('each word is blocked in the auto campaign from day 1, as a phrase', X.camps[0].neg, X.words.map(t => ({ t, mt: 'negativePhrase' })));
  same('one word alone, or more than four, is blocked as an exact: a phrase of it would block too much, or Amazon would refuse it', C.json(`cbBlocks([{ t: 'napkins' }, { t: 'a b c d' }, { t: 'a b c d e' }]).map(x => x.mt)`), ['negativeExact', 'negativePhrase', 'negativeExact']);
  same('a start bid as everywhere: today\'s cost a click plus 20%, never more than the target allows', X.camps[1].words[0], ['cloth napkins', 0.72]);
  same('its budgets are those of any new campaign (Inventory Guard\'s): what the words cost your other products says nothing about this one', X.camps.map(c => c.bud), [10, 10]);
  // the auto keywords of its kind: 'close-match' of nauto (the other rows of that ad group have the same target): their cost a click plus 20%
  ok('the auto campaign starts with what such ads cost now', X.camps[0].bid > 0.3 && X.camps[0].bid < 1, X.camps[0].bid);
  same('nothing sold yet, 20 units or more of each size: the stock is good', X.checks.map(c => [c.t, c.ok]), [['In stock', true], ['Listing active', true], ['No double words', true]]);
  same('…under 20 units, a size is not picked; picked by hand, the check says so', C.json(`(() => { CP.stock.SP['NEW-2'] = 5; const a = cbBuild(cbModel()).on.map(x => x.sku); CB.b.sizes = new Set(['B0NEWNAPK1', 'B0NEWNAPK2']); const c = cbBuild(cbModel()).checks[0]; CB.b.sizes = null; CP.stock.SP['NEW-2'] = 25; return [a, c.ok, c.why]; })()`), [['NEW-1'], null, 'Nothing sold yet and under 20 units: 2 pack.']);
  same('…while the weekly sales are not read, nobody can say it sold nothing', C.json(`(() => { const w = WEEKLY; WEEKLY = { rows: {} }; const c = cbBuild(cbModel()).checks[0].ok; WEEKLY = w; return [c]; })()`), [null]);
  await C.type('floral napkins');
  same('a word typed that a softer rule kept back comes in, first', C.X().words.slice(0, 2), ['floral napkins', 'cloth napkins']);
  await C.type('napkins\nwoven farmhouse napkins');
  X = C.X();
  same('one nobody searched for yet too; one with an exact keyword running does not', [X.words[1], X.words.includes('napkins'), X.out.find(o => o[0] === 'napkins')], ['woven farmhouse napkins', false, ['napkins', 'win']]);
  same('a word that holds another one is left out: the phrase covers it', C.json(`(r => [r.in.map(w => w.t), r.out.map(o => [o.w.t, o.why])])(cbIdeas({ words: [['cloth napkins', 9], ['white cloth napkins', 8], ['x', 7], ['a b c d e', 6]].map(([t, o]) => ({ k: 'SP|' + t, key: t, brand: 'SP', t, o, c: 50, acos: 10, box: 'find', pk: 'P' })), brand: 'SP', like: () => true, types: ['cloth napkin'], tgt: 35, running: new Map(), taken: new Map(), typed: [], force: new Set(), drop: new Set() }))`),
    [['cloth napkins'], [['white cloth napkins', 'inside'], ['x', 'one'], ['a b c d e', 'many']]]);
  await press(C, '[data-cbdrop]', { cbdrop: C.run(`cbModel().words.find(w => w.t === 'cotton napkins').k`) });
  ok('taken out: it goes from both campaigns', !C.X().words.includes('cotton napkins') && !C.X().camps[0].neg.some(n => n.t === 'cotton napkins'));
  await change(C, { cbbid: 'auto' }, '0.55');
  await change(C, { cbbud: 'auto' }, '12');
  same('the auto campaign\'s bid and budget can be typed', [C.X().camps[0].bid, C.X().camps[0].bud], [0.55, 12]);

  console.log('== OWN BRAND ==');
  C.build('SP|' + NAP, 'own');
  X = C.X();
  same('two campaigns: your brand\'s searches, and your own product pages', X.camps.map(c => [c.type, c.label, c.n]), [['exact', 'Your brand words', `Napkin - ${NAP} - Exact - own brand`], ['product', 'Your product pages', `Napkin - ${NAP} - Product - own pages`]]);
  same('its words: the searches with your name, and the name itself', X.words, ['ridhi napkins', 'ridhi']);
  same('its target is Sellora\'s limit for brand words', X.tgt, 50);
  same('its pages: the product\'s best sizes first, then the brand\'s other best sellers', X.pages, ['B0NAPKIN01', 'B0NAPKIN02', 'B0NAPKIN03', 'B0NAPKIN04', 'B0NAPKIN05', 'B0TCLOTH01']);
  await C.type('red tablecloth\nridhi cloth napkins');
  same('a word without your brand\'s name is not taken; one with it is', C.X().words, ['ridhi cloth napkins', 'ridhi napkins', 'ridhi']);
  ok('…and it is said', /does not hold your brand's name/.test(strip(C.els.pkToast.innerHTML)), strip(C.els.pkToast.innerHTML));
  await press(C, '[data-cbdrop]', { cbdrop: 'a:B0TCLOTH01' });
  same('a page taken out', C.X().pages.length, 5);

  console.log('== RIVALS ==');
  C.build('SP|' + NAP, 'rivals');
  same('the page your ads sold on already, by the rules of a word', [C.X().pages, C.X().camps.map(c => [c.type, c.label, c.n])], [['B0ABCDEFGH'], [['product', 'Rivals\' pages', `Napkin - ${NAP} - Product - rivals`]]]);
  await C.type('https://www.amazon.com/Some-Napkins/dp/B0RIVAL001/ref=sr_1_1?keywords=x and b0rival002, B0NAPKIN02 B0PILLOW01');
  X = C.X();
  same('ASINs and Amazon links, one or many', X.pages, ['B0RIVAL001', 'B0RIVAL002', 'B0ABCDEFGH']);
  same('…your own product is not a rival, nor is your other brand\'s', X.out, [['B0NAPKIN02', 'mine'], ['B0PILLOW01', 'sister']]);
  same('the third check speaks of pages', X.checks[2], { k: 'words', t: 'No double pages', ok: true, why: 'This product has no other ad on these pages.' });
  C.run(`ST.ent.d.SP.tg.push(['t9', 'nauto', 'cNA', 'asin="B0RIVAL001"', 0.6, 'ENABLED', 0]);`); C.fresh();
  same('a page where this product\'s ad runs already is not taken twice', [C.X().pages, C.X().out[0]], [['B0RIVAL002', 'B0ABCDEFGH'], ['B0RIVAL001', 'win']]);
  C.run('ST.ent.d.SP.tg.pop();'); C.fresh();
  ok('nothing to show yet: it asks for the ASINs', (() => { C.build('SP|' + TC, 'rivals'); return /Type the ASINs of the products you want to beat/.test(C.body()) && !C.X().ok; })(), C.body());
  C.build('SP|' + NEW, 'new');
  await press(C, '[data-cbgoal]', { cbgoal: 'own' });
  ok('another goal the product cannot have: its own products to pick from', C.run('CB.b === null && CB.goal === "own"') && /Pick the product to show/.test(C.body()), C.body());

  console.log('== FILE ==');
  const F = await page();
  F.build('SP|' + NEW, 'new');
  await press(F, '[data-cbdo]', { cbdo: 'test' });
  const T = F.json('ST_RL.items[0]'), tr = F.json('FILES_OUT[0].rows');
  same('the small test file: one paused campaign of each kind, one size, one word, $5 a day', [T.launch.test, tr.map(r => r.Entity), tr.filter(r => r.Entity === 'Campaign').map(r => [r.State, r['Daily Budget'], r['Targeting Type']])], [true, ['Campaign', 'Ad Group', 'Product Ad', 'Campaign Negative Keyword', 'Campaign', 'Ad Group', 'Product Ad', 'Keyword'], [['paused', 5, 'Auto'], ['paused', 5, 'Manual']]]);
  same('…each has its own name, marked as a test', T.launch.camps.map(c => c.n), [`Napkin - ${NEW} - Auto - Auto campaign - test`, `Napkin - ${NEW} - Phrase - linen napkins - test`]);
  F.run('CB.done = null;');
  await press(F, '[data-cbdo]', { cbdo: 'file' });
  const L = F.json('ST_RL.items[0]'), rows = F.json('FILES_OUT[1].rows'), of = e => rows.filter(r => r.Entity === e);
  same('the file of a new product: its rows by kind', ['Campaign', 'Ad Group', 'Product Ad', 'Keyword', 'Campaign Negative Keyword', 'Product Targeting'].map(e => of(e).length), [2, 2, 4, 5, 5, 0]);
  same('an auto campaign has no keyword; Amazon makes its targets at the ad group\'s bid', [of('Campaign').map(r => r['Targeting Type']), rows.filter(r => r['Campaign ID'] === L.launch.camps[0].n && r.Entity === 'Keyword').length, of('Ad Group')[0]['Ad Group Default Bid'] > 0], [['Auto', 'Manual'], 0, true]);
  same('a phrase keyword', ['Keyword Text', 'Match Type', 'State', 'Bid'].map(k => of('Keyword')[0][k]), ['cloth napkins', 'phrase', 'enabled', 0.72]);
  same('a blocked word: of the whole campaign, so no ad group and no bid', Object.keys(of('Campaign Negative Keyword')[0]).sort().concat(of('Campaign Negative Keyword')[0]['Match Type'], of('Campaign Negative Keyword')[0]['Campaign ID'] === L.launch.camps[0].n), ['Campaign ID', 'Entity', 'Keyword Text', 'Match Type', 'Operation', 'Product', 'State', 'negativePhrase', true]);
  ok('every column is one of the bulk sheet\'s own', rows.concat(tr).every(r => Object.keys(r).every(k => F.json('STA_BULK_COLS').includes(k))));
  ok('it can be kept in the shared list (no list inside a list), and the item says what it is', !/\[\[/.test(JSON.stringify(L.launch)) && L.what === '2 new campaigns · 5 words · $' + (L.launch.camps[0].bud + L.launch.camps[1].bud).toFixed(2) + ' a day' && /First campaigns of Napkin/.test(L.why), [L.what, L.why]);
  F.build('SP|' + NEW, 'new');
  ok('the product\'s first campaigns are made once: the third check is red now', F.X().checks[2].ok === false && /already makes this product's first campaigns/.test(F.X().checks[2].why), F.X().checks[2]);
  same('…but its phrase words take no exact word: "cloth napkins" is still ready', F.run(`cbModel().words.find(w => w.t === 'cloth napkins').why`), '');
  F.build('SP|' + NAP, 'rivals');
  await press(F, '[data-cbdo]', { cbdo: 'review' });
  const it = F.json('ST_RL.items[0]'), pr = F.json(`(R => R.rows)(staBulkRow(ST_RL.items[0]))`);
  same('a product page: its ASIN as Amazon writes it, its own bid', pr.filter(r => r.Entity === 'Product Targeting').map(r => [r['Product Targeting Expression'], r.State, r.Bid > 0, r['Ad Group ID'] !== undefined]), [['asin="B0ABCDEFGH"', 'enabled', true, true]]);
  ok('the review list says it: pages, and they are in its Details', it.what.startsWith('1 new campaign · 1 page · ') && /B0ABCDEFGH \$/.test(strip(F.run('lnfListHtml(ST_RL.items[0].launch)'))), [it.what, strip(F.run('lnfListHtml(ST_RL.items[0].launch)'))]);
  F.run(`ST_RL.items[0].status = 'approved'; ST_RL.stamp++; ST_RL.view = 'cbuild'; ST_RL.tab = 'open'; ST_RL.preview = true; staRlDraw();`);
  ok('…and the preview of the file', /new campaign · starts/.test(strip(F.els.stRlTable.innerHTML)) && /asin="B0ABCDEFGH"/.test(strip(F.els.stRlTable.innerHTML)), strip(F.els.stRlTable.innerHTML));
  ok('it waited, and somebody put the ad there meanwhile: the file is held', /has this product's ad by now/.test(F.run(`(() => { ST.ent.d.SP.tg.push(['t9', 'nauto', 'cNA', 'asin="B0ABCDEFGH"', 0.6, 'ENABLED', 0]); Object.keys(STA_ENTX).forEach(k => delete STA_ENTX[k]); const s = staBulkRow(ST_RL.items[0]).skip; ST.ent.d.SP.tg.pop(); Object.keys(STA_ENTX).forEach(k => delete STA_ENTX[k]); return s || ''; })()`)));
  same('two launches on one page clash, and two first launches of one product', F.json(`(() => { const p = pk => ({ goal: 'rivals', pk, camps: [{ n: 'a' + pk, type: 'product', words: [], pages: [{ a: 'B0RIVAL001' }] }] }), n = { goal: 'new', pk: 'P', camps: [{ n: 'x', type: 'auto', words: [] }] }, mk = (id, l) => Object.assign(lnfItem('SP', l, ''), { id });
    const was = ST_RL.items; ST_RL.items = [mk('a', p('P')), mk('b', p('P')), mk('c', p('Q')), mk('d', n), mk('e', JSON.parse(JSON.stringify(n)))]; const m = staRlClashMap(STA_RL_CLASH_OPEN), out = ST_RL.items.map(x => (m.get(x) || []).map(c => c.y.id + ': ' + c.why)); ST_RL.items = was; return out; })()`),
  [['b: both put this product on the same page'], ['a: both put this product on the same page'], [], ['e: both make the first campaigns of this product'], ['d: both make the first campaigns of this product']]);
  const bad = ch => F.run(`(L => { (${ch})(L.camps[0], L.camps[1]); return lnfRows(L).skip || ''; })(${JSON.stringify(L.launch)})`);
  same('refused, with why: a word in an auto campaign, a phrase campaign with none, a page that is no ASIN, a negative phrase of 5 words, no bid', [bad('c => { c.words = [{ t: "x", bid: 1 }]; }'), bad('(c, d) => { d.words = []; }'), bad('c => { c.type = "product"; c.neg = []; c.pages = [{ a: "napkins", bid: 1 }]; }'), bad('c => { c.neg = [{ t: "a b c d e", mt: "negativePhrase" }]; }'), bad('c => { c.bid = 0; }')]
    .map(s => /mixes two kinds|has no word|not an ASIN|can not be blocked|has no bid/.exec(s) && RegExp['$&']), ['mixes two kinds', 'has no word', 'not an ASIN', 'can not be blocked', 'has no bid']);
  same('a launch of PR 20, saved without a type, is still an exact one', F.json(`lnfRows({ v: 1, pk: 'P', camps: [{ n: 'N', bud: 5, bid: 0.5, skus: ['S'], asins: ['A'], words: [{ t: 'x', bid: 0.5 }] }] }).rows.map(r => r['Match Type'] || r['Targeting Type'] || r['Ad Group Name'] || r.SKU)`), ['Manual', 'Exact', 'S', 'exact']);

  console.log('== DRAFTS ==');
  const D = await page(), docs = () => Object.entries(D.docs).filter(([k]) => k.startsWith('adsActions/')).map(x => x[1]);
  D.build('SP|' + NAP, 'rivals');
  await D.type('B0RIVAL001');
  await change(D, { cbbid: 'a:B0RIVAL001' }, '0.66');
  await change(D, { cbname: '1' }, 'Dinner napkins');
  await change(D, { cbtgt: '1' }, '28');
  await change(D, { cbbid: 'a:B0RIVAL001' }, '0.66');
  await press(D, '[data-cbstate]', { cbstate: 'enabled' });
  await press(D, '[data-cbdraft]');
  let d = D.json('ST_RL.items[0]');
  same('Save draft: one item in the shared list, on its own status', [docs().length, d.kind, d.status, d.trail.map(t => t.act)], [1, 'launch', 'draft', ['drafted']]);
  ok('it can be stored there: no list inside a list, no word as a field\'s name', !/\[\[/.test(JSON.stringify(docs()[0])) && Array.isArray(d.draft.bids) && d.draft.bids[0].k === 'a:B0RIVAL001', d.draft);
  same('it is on no other list: not to approve, not in the counts, not in PPC History', D.json(`[staRlCounts(), staRlClashMap(STA_RL_CLASH_OPEN).size, (() => { PPCH.where = 'fs'; PPCH.from = 0; return ppchAll().length; })()]`), [{ all: 0 }, 0, 0]);
  const was = D.X(), mine = D.run('CB.b.id');
  same('the address leads to it', D.json('cbQuery()').d, mine);
  D.run(`CB.b = null; CB.tab = 'launched'; renderBuilder();`);
  ok('Launched lists it, with its goal, what it holds and who saved it', /Drafts Everyone sees these/.test(D.body()) && /Napkin Rivals · Ridhi 1 campaign, 2 pages · \$\d+ a day Asha, /.test(D.body()), D.body());
  D.run(`cbStart('SP|${NAP}', '', null, 'rivals')`);
  ok('its page is taken: another build of the product leaves it out', D.X().out.some(o => o[0] === 'B0ABCDEFGH' && o[1] === 'launch'), D.X().out);
  await press(D, '[data-lnddraft]', { lnddraft: mine });
  same('Open: the build as it was, its own words not in its way', [D.X(), D.run('CB.b.state'), D.run('CB.b.prod')], [was, 'enabled', 'Dinner napkins']);
  await press(D, '[data-cbdrop]', { cbdrop: 'a:B0ABCDEFGH' });
  await press(D, '[data-cbdraft]');
  d = D.json('ST_RL.items[0]');
  same('saved again: the same item, one step more', [docs().length, d.launch.camps[0].pages.map(p => p.a), d.trail.map(t => t.act)], [1, ['B0RIVAL001'], ['drafted', 'draft-changed']]);
  // somebody else changes it while it is open here
  D.run(`Object.assign(ST_RL.items[0], { up: Date.now() + 5000 }); ST_RL.items[0].trail.push({ t: Date.now(), act: 'draft-changed', person: 'Vansh', email: 'v@example.com' });`);
  await press(D, '[data-cbdraft]');
  ok('changed by somebody else meanwhile: it says so and keeps theirs', D.json('ST_RL.items[0].trail').length === 3 && /changed meanwhile \(Vansh/.test(strip(D.els.pkToast.innerHTML)), strip(D.els.pkToast.innerHTML));
  await press(D, '[data-cbdraft]');
  same('…a second press puts yours over it', D.json('ST_RL.items[0].trail').length, docs()[0].trail.length);
  same('…and it was saved', docs()[0].trail.slice(-1)[0].act, 'draft-changed');
  await press(D, '[data-cbdo]', { cbdo: 'file' });
  d = D.json('ST_RL.items[0]');
  same('a draft launched is the same item: its steps go on, and it is no draft any more', [docs().length, d.status, d.draft, d.trail.map(t => t.act).slice(-3), D.json('FILES_OUT').length], [1, 'exported', null, ['added', 'approved', 'downloaded'], 1]);
  same('…so PPC History has it now', D.json('ppchAll().length'), 1);
  // a draft open here is sent by somebody else: its pages are taken now, nothing goes out twice
  D.run('CB.done = null;');
  D.build('SP|' + TC, 'rivals');
  await D.type('B0RIVAL009');
  await press(D, '[data-cbdraft]');
  D.run(`Object.assign(ST_RL.items[0], { status: 'review', draft: null }); ST_RL.stamp++; renderBuilder();`);
  ok('a draft open here that somebody else sent: its page is in a launch, and nothing can go out twice', D.X().out.some(o => o[0] === 'B0RIVAL009' && o[1] === 'launch') && !D.X().ok, D.X());
  D.run(`ST_RL.items.shift(); ST_RL.stamp++;`);
  D.run('CB.done = null;');
  D.build('SP|' + NAP, 'own');
  await press(D, '[data-cbdraft]');
  await press(D, '[data-cbdo]', { cbdo: 'test' });
  same('a test file leaves the draft a draft', D.json(`ST_RL.items.map(x => x.status)`).sort(), ['draft', 'exported', 'exported']);
  D.run(`CB.done = null; CB.tab = 'launched'; renderBuilder();`);
  const id2 = D.run(`ST_RL.items.find(x => x.status === 'draft').id`);
  await press(D, '[data-lnddel]', { lnddel: id2 });
  const once = D.run(`!!lndDraft('${id2}')`), sure = /Yes, delete/.test(D.body());
  await press(D, '[data-lnddel]', { lnddel: id2 });
  same('Delete asks once more, then it is gone from every list', [once, sure, D.run(`lndDraft('${id2}')`), D.json('ppchAll().length'), D.run(`ST_RL.view = 'all'; ST_RL.tab = 'removed'; ST_RL.preview = false; ST_RL.sel = new Set(); staRlDraw(); /Launch campaigns/.test($('stRlTable').innerHTML)`)], [true, true, null, 2, false]);
  ok('…its content stays in the record', docs().some(x => x.status === 'removed' && x.draft && x.launch), docs().map(x => x.status));

  console.log('== LAUNCHED ==');
  const day = n => Date.parse(add(TODAY, -n) + 'T12:00:00Z');
  const E = await page();
  E.build('SP|' + NAP, 'best');
  await press(E, '[data-cbdo]', { cbdo: 'review' });
  const st = i => E.json(`(l => l[${i}] ? [l[${i}].st.k, l[${i}].st.t, l[${i}].st.s, lndNext(l[${i}])] : null)(lndList())`);
  same('in the review list', st(0), ['review', 'In the review list', 'Not approved yet', 'Approve and download it']);
  E.run(`Object.assign(ST_RL.items[0], { status: 'exported', exportedAt: Date.now() - 864e5 }); ST_RL.stamp++;`);
  same('downloaded: it waits for the upload', st(0).slice(0, 2).concat(st(0)[3]), ['wait', 'Waiting for upload', 'Upload the file at Amazon']);
  E.run(`ST_RL.items[0].exportedAt = Date.now() - 4.5 * 864e5; ST_RL.stamp++;`);
  same('…4 days later it asks', st(0), ['late', 'Waiting for upload', 'Not at Amazon after 4 days', 'Was the file uploaded?']);
  // Amazon's record has them: the first runs since 12 days, the second is paused, the third runs since 40 days
  const put = (i, state, n, kw) => E.run(`(() => { const S = ST.ent.d.SP, c = ST_RL.items[0].launch.camps[${i}]; S.cp['new${i}'] = [c.n, '${state}', c.bud, '', 0, 0, 0, 'MANUAL', ${day(n)}]; S.ag['g${i}'] = ['new${i}', 'Exact', 0.5, 'ENABLED']; if (${!!kw}) c.words.forEach((w, j) => S.kw.push(['n${i}' + j, 'g${i}', 'new${i}', w.t, 'EXACT', w.bid, 'ENABLED', 0])); })()`);
  put(0, 'ENABLED', 11, true); put(1, 'PAUSED', 11, true); put(2, 'ENABLED', 40, true);
  E.fresh();
  await E.run('staRlSeen()');
  E.fresh();
  same('seen at Amazon: the item is done and keeps the campaigns\' IDs', E.json('[ST_RL.items[0].status, ST_RL.items[0].cids]'), ['done', ['new0', 'new1', 'new2']]);
  const s0 = E.json('lndList().map(r => [r.st.k, r.st.t, r.st.day || 0])');
  ok('running: "Day 12 of 30", too early to judge; paused; running for good', s0[0][0] === 'new' && /^Day 1[123] of 30$/.test(s0[0][1]) && s0[1][0] === 'paused' && s0[2][0] === 'on' && s0[2][1] === 'Running', s0);
  E.run(`ST.ent.d.SP.cp.new0[0] = 'Renamed by hand';`); E.fresh();
  same('renamed at Amazon: still found, under its new name', E.json('[lndList()[0].st.k, lndList()[0].rec[0]]'), ['new', 'Renamed by hand']);
  // its figures: the 30 days' report first, each day's once it is saved
  E.run(`ST.tgts.SP.rows.push({ t: 'cloth napkins', mt: 'EXACT', ag: 'g0', cid: 'new0', c: 40, sp: 24, o: 5, s: 160 }, { t: 'table napkins', mt: 'EXACT', ag: 'g2', cid: 'new2', c: 60, sp: 90, o: 2, s: 60 });`); E.fresh();
  same('spend, orders and ACoS of the last 30 days while the days are not saved', E.json('lndList().map(r => r.fig && [r.fig.src, r.fig.sp, r.fig.o, r.fig.acos])'), [['30', 24, 5, 15], ['30', 0, 0, null], ['30', 90, 2, 150]]);
  ok('…past 30 days its ACoS is held against its target, before that never', E.run('CB.tab = "launched"; renderBuilder(); true') && (E.els.cbBody.innerHTML.match(/cb-over/g) || []).length === 1 && /Over its target: lower its bids/.test(E.body()) && /150\.0%/.test(E.body()) && /Too early to judge/.test(E.body()), E.body());
  const PK = add(TODAY, -60), n = d => 60 - d;
  E.run(`RSLS.d = { SP: { at: 'x', from: '${PK}', to: '${add(TODAY, -1)}', cp: { new0: ['x', [[${n(9)}, 10, 20, 2, 60], [${n(2)}, 12, 22, 4, 100]]], new2: ['y', []] } } };`); E.fresh();
  const s1 = E.json('lndList().map(r => [r.st.t, r.st.s, r.fig && r.fig.src, r.fig && r.fig.sp, r.fig && r.fig.o])');
  ok('the days are saved: added up since it began, and day 1 is the first day it spent (made paused, switched on later)', /^Day (9|10|11) of 30$/.test(s1[0][0]) && s1[0].slice(2).join() === 'days,22,6' && s1[2][1] === 'Nothing spent yet', s1);
  E.run(`delete ST.ent.d.SP.cp.new1;`); E.fresh();
  same('archived at Amazon', st(1).slice(0, 2), ['gone', 'Not at Amazon any more']);
  E.run(`ST.ent.d.SP.cp.new1 = [ST_RL.items[0].launch.camps[1].n, 'PAUSED', 5, '', 0, 0, 0, 'MANUAL', ${day(11)}]; RSLS.d = null;`); E.fresh();

  same('a launch whose campaigns are all archived gives its words back; one campaign left keeps them', E.json(`(E => { const x = ST_RL.items[0]; return [lndGone(x, E), lndGone(x, Object.assign({}, E, { cp: {}, byName: null })), lndGone(x, null)]; })(staEnt('SP'))`), [false, true, false]);

  console.log('== NEGATIVES AFTER 3 ORDERS ==');
  const B = () => E.json(`lndBlocks(cbModel()).map(w => ({ t: w.t, o: w.o, cn: w.cn, old: w.old.map(r => r.cn + '|' + r.agn + '|' + r.o) }))`);
  same('the new exact keyword has 5 orders: the word can be blocked where the old campaigns still sell it, each way it is written; "table napkins" has 2', B().map(w => [w.t, w.o, w.old.length]), [['cloth napkins', 5, 3]]);
  E.run(`ST.tgts.SP.rows.find(r => r.cid === 'new0').o = 2;`); E.fresh();
  same('…with 2 orders, nothing is suggested', B(), []);
  E.run(`ST.tgts.SP.rows.find(r => r.cid === 'new0').o = 5; ST.ent.d.SP.cp.new0[1] = 'PAUSED';`); E.fresh();
  same('…nor while the new campaign is paused', B(), []);
  E.run(`ST.ent.d.SP.cp.new0[1] = 'ENABLED'; ST.ent.d.SP.neg.push(['ag', 'n1', 'cNA', 'nauto', 'cloth napkins', 'NEGATIVE_EXACT']);`); E.fresh();
  same('…nor where the negative is already', B().map(w => w.old.length), [2]);
  E.run(`ST.ent.d.SP.neg.pop();`); E.fresh();
  same('a seasonal word is never negated, so never suggested', E.json(`(M => { const S = cbSta('30'); return [S.rows.filter(r => r.tk === staKey('cloth napkins')).length > 0, lndFind({ items: ST_RL.items, rows: S.rows.map(r => Object.assign({}, r, { season: { t: 'Christmas' } })), ent: staEnt, tgts: b => [staTgtsOf(b, '30y').rows], negAt: () => false, open: () => false }).length]; })()`), [true, 0]);
  E.run('CB.tab = "launched"; renderBuilder();');
  ok('it is said in one line, and counted on the tab', /Block in the old campaigns 1/.test(E.body()) && /5 orders in its new campaign · 2 old campaigns, \$186 in 30 days/.test(E.body()) && />Launched<span class="sta-n"[^>]*>1</.test(E.els.cbTabs.innerHTML), E.body());
  const w0 = E.run('lndBlocks(cbModel())[0].id');
  await press(E, '[data-lndopen]', { lndopen: w0 });
  ok('…opened: each old campaign with what it cost', /SP cNA nauto · Auto 60 orders · \$120/.test(E.body().replace(/Napkins auto/g, 'SP cNA')) || /60 orders · \$120/.test(E.body()), E.body());
  await press(E, '[data-lndblock]', { lndblock: w0 });
  const N = E.json(`ST_RL.items.filter(x => x.kind === 'neg')`);
  same('Block: ordinary negatives in the review list, exact, in the ad group, tied to their launch', N.map(x => [x.status, x.neg.type, x.neg.level, x.cid, x.term, x.lid === E.run('ST_RL.items.find(y => y.kind === "launch").id')].join(' ')).sort(), ['review negativeExact ag cNA cloth napkins true', 'review negativeExact ag cNB cloth napkin true', 'review negativeExact ag cNB cloth napkins true']);
  same('…on this page\'s view of it, with the file\'s ordinary row', [E.run(`staRlPage(ST_RL.items.find(x => x.kind === 'neg'))`), E.json(`staBulkRow(ST_RL.items.find(x => x.kind === 'neg' && x.cid === 'cNA')).row`)], ['cbuild', { Product: 'Sponsored Products', 'Campaign ID': 'cNA', Entity: 'Negative Keyword', Operation: 'Create', 'Ad Group ID': 'nauto', State: 'enabled', 'Keyword Text': 'cloth napkins', 'Match Type': 'negativeExact' }]);
  same('…and nothing is suggested twice', B(), []);
  E.run(`ST_RL.items = ST_RL.items.filter(x => x.kind !== 'neg'); for (let i = 0; i < 59; i++) ST_RL.items.push({ id: 'z' + i, kind: 'neg', brand: 'SP', term: 'z' + i, status: 'approved', at: Date.now(), neg: { type: 'negativeExact', level: 'ag' }, cid: 'q', ag: 'q' });`); E.fresh();
  await press(E, '[data-lndall]');
  await settle(20);
  ok('the day\'s limit of 60 negatives a brand holds here too', E.json(`ST_RL.items.filter(x => x.lid).length`) === 1 && /1 negative sent to the review list. 2 negatives not sent: the limit is 60 a day/.test(strip(E.els.pkToast.innerHTML)), strip(E.els.pkToast.innerHTML));
  const S = E.json('cbXlSpec()').sheets;
  same('Excel: a sheet of the launched campaigns, one of the words to block', S.map(s => [s.name, s.rows.length]).slice(1), [['Launched', 3], ['Block in old campaigns', 2]]);

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
