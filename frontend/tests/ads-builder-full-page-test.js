/* OUR OWN TEST (never touched by the sync): THE CAMPAIGN BUILDER'S FULL WAY, its form (from 31 Dec 2026), without a browser, over the real files and the made-up account of
 * ads-builder-test.js. Its file: ads-builder-full-test.js. The same page in a real browser: sellora-ads-builder-full-chrome-test.js.
 *   FORM      full-calc.js: a build by hand, its launch, the bids, the most a click can cost, what is said about it, kept and read again
 *   PAGE      full.js: a copy of a campaign, several campaigns, Quick's build opened here, products, a pasted list, several ad groups, negatives, keywords, bids, settings, checks, the copy this browser keeps, drafts, the question when one is open already, review, file
 *   AMAZON    its suggested bids: asked on a press, beside the bids, used and put back
 *   CATEGORIES asked for on a press, added, narrowed by price and stars, in the file
 *   LAUNCHED  launched-calc.js, launched.js: what Amazon took of a file, a file with the rows that are missing
 * Nothing is sent anywhere: the store, the backend and the page are stand-ins.
 *   node tests/ads-builder-full-page-test.js */
'use strict';
const { settle, strip } = require('./ads-today-test.js');
const { page, press, NAP } = require('./ads-builder-test.js');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 900) : '')); } };
const same = (name, a, b) => ok(name, JSON.stringify(a) === JSON.stringify(b), JSON.stringify(a) + ' instead of ' + JSON.stringify(b));

// (a campaign's days, for the Launched tab: none)
const open = async o => { const C = await page(Object.assign({ stockAge: 0 }, o)); C.run(`WEEKLY = { rows: {}, weeks: [] }; var RSLS = { d: null }; rslLoad = async () => {}; ST_RL.where = 'fs';`); return C; };

(async () => {
  console.log('== THE FORM, WITHOUT A SCREEN ==');
  // a build: two sizes, three words
  const M = await open(), F0 = `(() => { const F = fuNew('SP', 0.5, 10), g = fuG(F); g.prods = [{ sku: 'NAP-1', asin: 'B0NAPKIN01' }, { sku: 'NAP-3', asin: 'B0NAPKIN03' }]; fuAddKw(g, ['cloth napkins', 'napkins'], ['phrase', 'exact'], (t, m) => (m === 'exact' ? 0.8 : 0)); fuAddKw(g, ['boho napkins'], ['broad'], () => 0.4); return F; })()`;
  same('a new form: paused, manual, down only, one ad group, new words as phrase and exact', M.json(`(F => [F.camps.length, fuC(F).state, fuC(F).auto, fuC(F).strat, fuC(F).bud, fuG(F).bid, fuG(F).n, F.mt, fuHeld(F)])(fuNew('SP', 0.5, 10))`), [1, 'paused', false, 'LEGACY_FOR_SALES', 10, 0.5, 'Ad group 1', ['phrase', 'exact'], false]);
  same('a list typed or pasted: lines, commas, semicolons; once each; too long set aside', M.json(`fuSplit(' Cloth  Napkins\\ncloth napkins, red;blue\\n\\na b c d e f g h i j k')`), { list: ['cloth napkins', 'red', 'blue'], long: ['a b c d e f g h i j k'] });
  same('a word that is there gets the match types it lacks and keeps its bids', M.json(`(F => { const g = fuG(F), n = fuAddKw(g, ['cloth napkins', 'new one'], ['broad', 'exact'], () => 0.33); return [n, g.kw.length, g.kw[0].b, g.kw[3].b]; })(${F0})`), [{ add: 3, had: 1 }, 4, { phrase: 0, exact: 0.8, broad: 0.33 }, { broad: 0.33, exact: 0.33 }]);
  const L0 = M.json(`fuLaunch(${F0}, { prod: 'Napkins', pk: '${NAP}', name: () => 'Napkins - Manual' })`);
  same('its launch: a keyword without a bid of its own gets the ad group\'s', [L0.v, L0.goal, L0.camps[0].n, L0.camps[0].groups[0].skus, L0.camps[0].groups[0].words.map(w => [w.t, w.mt, w.bid])],
    [2, 'full', 'Napkins - Manual', ['NAP-1', 'NAP-3'], [['cloth napkins', 'phrase', 0.5], ['cloth napkins', 'exact', 0.8], ['napkins', 'phrase', 0.5], ['napkins', 'exact', 0.8], ['boho napkins', 'broad', 0.4]]]);
  same('…nothing wrong with it, and its rows', M.json(`[lnfFaults(${JSON.stringify(L0)}), fuCount(lnfRows(${JSON.stringify(L0)}).rows)]`), [[], [['Campaigns', 1], ['Ad groups', 1], ['Product ads', 2], ['Keywords', 5]]]);
  same('automatic: the words wait, all four groups are Amazon\'s own', M.json(`(F => { fuC(F).auto = true; const L = fuLaunch(F, { prod: 'N', pk: 'P', name: () => 'N - Auto' }); return [L.camps[0].groups[0].words.length, fuCount(lnfRows(L).rows), fuBids(fuC(F))]; })(${F0})`), [0, [['Campaigns', 1], ['Ad groups', 1], ['Product ads', 2]], [0.5, 0.5, 0.5, 0.5]]);
  same('the most a click can cost: bid × placement, twice that with up and down', M.json(`(F => { const c = fuC(F); c.plc = { top: 25, rest: 0, page: 10 }; const a = fuMoney(c); c.strat = 'AUTO_FOR_SALES'; const b = fuMoney(c); return [a.top, a.most, a.at, staR2(a.avg), a.clicks, b.most]; })(${F0})`), [0.8, 1, 'Top of search', 0.6, 16, 2]);
  same('the bid a new word gets: what you pay for it, else what such words cost, else the default', M.json(`[fuBid('now', { c: 100, sp: 62 }, { exact: 0.5 }, 'exact'), fuBid('now', null, { exact: 0.51 }, 'exact'), fuBid('now', { c: 0, sp: 0 }, {}, 'exact'), fuBid('def', { c: 100, sp: 62 }, { exact: 0.5 }, 'exact')]`), [0.62, 0.51, 0, 0]);
  const PT = (ch, o) => M.json(`(F => { (${ch || '() => {}'})(fuC(F), fuG(F), F); const M = cbListings(cbModel()), L = fuLaunch(F, { prod: 'Napkins', pk: '${NAP}', name: () => '' }), sizes = new Map(fuG(F).prods.map(p => [p.sku, cbSizeOf('SP', p.asin, p.sku, 0)])); fuC(F).n = fuC(F).n || 'Mine'; return fuPoints(F, Object.assign({ faults: lnfFaults(fuLaunch(F, { prod: 'N', pk: '${NAP}', name: () => 'x' })), running: M.run.SP, taken: M.taken, sizes, stockOld: false, rows: 9, start: lnfStart(''), pfOk: null, many: false }, ${o || '{}'})).map(p => [p.tone, p.t, p.s, p.out]); })(${F0})`);
  let p0 = PT();
  ok('it says what runs already, in which campaign and at what bid, and what is low on stock; neither stops it', p0.some(p => p[0] === 'warn' && /"napkins" runs already/.test(p[1]) && /Exact in SP cNX|Exact in Napkins exact/.test(p[2]) && /\$0\.90/.test(p[2]) && p[3] === 'kw|0|exact|napkins') && p0.some(p => p[0] === 'warn' && /low on stock/.test(p[1]) && /18 days left/.test(p[2]) && p[3] === 'sku|NAP-3') && !p0.some(p => p[0] === 'bad' || p[0] === 'todo'), p0);
  ok('…and what is right', p0.filter(p => p[0] === 'ok').map(p => p[1]).join() === 'Every product is for sale,All 9 rows fit Amazon\'s limits', p0);
  ok('what is not filled in yet stands first, as "to do"', (l => l[0][0] === 'todo' && /no product/.test(l.map(p => p[1]).join()))(PT('(c, g) => { g.prods = []; }')));
  ok('a fault Amazon would refuse is red', PT('(c, g) => { c.bud = 0.5; }')[0][0] === 'bad');
  ok('a budget that buys few clicks, a campaign set to Enabled, a start that is over, a portfolio that is gone', (t => /buys about 1 click a day/.test(t) && /set to Enabled/.test(t) && /start date is over/.test(t) && /portfolio is not in Amazon's list/.test(t))(PT('(c) => { c.bud = 1; c.state = "enabled"; c.start = "2020-01-01"; c.pf = "77"; }', '{ pfOk: () => false }').map(p => p[1]).join('|')));
  ok('what is not known is said', (t => /What runs already is not known/.test(t) && /Days of stock are not known/.test(t) && !/low on stock/.test(t))(PT('', '{ running: null, stockOld: true }').map(p => p[1]).join('|')));
  same('"Take out" takes out just that', M.json(`(F => { fuTake(F, 'kw|0|exact|napkins'); fuTake(F, 'sku|NAP-3'); delete fuG(F).kw[2].b.broad; fuTake(F, 'none|0'); return [fuG(F).kw, fuG(F).prods.map(p => p.sku)]; })(${F0})`), [[{ t: 'cloth napkins', b: { phrase: 0, exact: 0.8 } }, { t: 'napkins', b: { phrase: 0 } }], ['NAP-1']]);
  ok('kept and read again: the same build', M.json(`(F => { fuC(F).plc.top = 40; fuC(F).neg = [{ t: 'x', mt: 'negativeExact' }]; return JSON.stringify(fuPack(fuUnpack(JSON.parse(JSON.stringify(fuPack(F)))))) === JSON.stringify(fuPack(F)); })(${F0})`));
  same('nonsense that was kept is no build, and what is odd in one falls back', M.json(`[fuUnpack(null), fuUnpack({ brand: 'XX', camps: [{}] }), fuUnpack({ brand: 'SP', camps: [{ groups: [] }] }), (F => [fuC(F).strat, fuC(F).bud, fuC(F).plc, fuG(F).kw, fuC(F).pf])(fuUnpack({ brand: 'SP', camps: [{ strat: 'x', bud: 'y', pf: 'abc', plc: { top: 5000 }, groups: [{ kw: [{ t: 'a', b: { exact: 'z', odd: 1 } }, null] }] }] }))]`), [null, null, null, ['LEGACY_FOR_SALES', 0, { top: 900, rest: 0, page: 0 }, [{ t: 'a', b: { exact: 0 } }], '']]);

  // a pasted list, negatives, several ad groups
  same('a list from Excel: match type and bid in cells of their own, in any order, headings passed over; what is odd says why', M.json(`fuTable('Keyword Text\\tMatch Type\\tBid\\nCloth  Napkins\\tExact\\t$0.62\\nlinen napkins\\t0,5\\tPhrase match\\nboho napkins\\ncloth napkins\\texact\\t0.9\\nx\\tNegative exact\\t\\ny\\tbroad\\t5000\\na b c d e f g h i j k\\tbroad\\t1')`),
    { rows: [{ t: 'cloth napkins', mt: 'exact', bid: 0.62 }, { t: 'linen napkins', mt: 'phrase', bid: 0.5 }, { t: 'boho napkins', mt: '', bid: 0 }], long: ['a b c d e f g h i j k'], odd: [{ t: 'x', why: 'it is a negative keyword' }, { t: 'y', why: 'its bid of $5,000.00 is not one Amazon takes' }] });
  same('…with commas; words with a comma between them; a word that is a number or a heading of its own', M.json(`['a b, exact, 0.4\\nc;phrase', 'red, blue;green', '2024', 'exact', 'napkins\\t'].map(t => fuTable(t).rows.map(r => [r.t, r.mt, r.bid]))`), [[['a b', 'exact', 0.4], ['c', 'phrase', 0]], [['red', '', 0], ['blue', '', 0], ['green', '', 0]], [['2024', '', 0]], [['exact', '', 0]], [['napkins', '', 0]]]);
  same('…into the ad group: its own match type and bid, else those picked', M.json(`(F => { const g = fuG(F), n = fuAddRows(g, [{ t: 'new', mt: 'exact', bid: 1.1 }, { t: 'other', mt: '', bid: 0 }, { t: 'cloth napkins', mt: 'exact', bid: 9 }], ['phrase'], () => 0.3); return [n, g.kw.slice(3), g.kw[0].b.exact]; })(${F0})`), [{ add: 2, had: 1 }, [{ t: 'new', b: { exact: 1.1 } }, { t: 'other', b: { phrase: 0.3 } }], 0.8]);
  same('ASINs, typed or in a link', M.json(`fuAsins('b0abcdefgh https://www.amazon.com/Some-Name/dp/B0ABCDEFGI?th=1, https://www.amazon.com/gp/product/B0ABCDEFGJ\\nhello B0ABCDEFGH')`), { list: ['B0ABCDEFGH', 'B0ABCDEFGI', 'B0ABCDEFGJ'], bad: ['hello'] });
  same('a negative stops a keyword: a phrase inside it, side by side; exact, only the same; one or several of a word', M.json(`[['napkin', 'negativePhrase', 'cloth napkins'], ['cloth red', 'negativePhrase', 'cloth big red'], ['cloth napkin', 'negativeExact', 'cloth napkins'], ['cloth', 'negativeExact', 'cloth napkins'], ['nap', 'negativePhrase', 'cloth napkins']].map(([t, mt, k]) => fuStops({ t, mt }, k))`), [true, false, true, false, false]);
  same('a negative of too many words for a phrase is set aside', M.json(`(o => [fuAddNeg(o, ['a b c d e', 'red', 'red'], 'negativePhrase'), o.neg])({ neg: [] })`), [{ add: 1, had: 1, long: ['a b c d e'] }, [{ t: 'red', mt: 'negativePhrase' }]]);
  p0 = PT('(c, g) => { c.neg = [{ t: "napkin", mt: "negativePhrase" }]; g.neg = [{ t: "boho napkins", mt: "negativeExact" }]; c.groups.push(Object.assign(fuGroup("Two", 0.5), { prods: g.prods.slice(0, 1), kw: [{ t: "cloth napkins", b: { exact: 0.7 } }] })); }');
  ok('…said, with both, and what takes it out; one keyword in two ad groups too', p0.some(p => /The negative "napkin" stops 3 keywords of your own/.test(p[1]) && /Negative phrase, against cloth napkins, napkins, boho napkins/.test(p[2]) && p[3] === 'neg|0|c|negativePhrase|napkin') && p0.some(p => /The negative "boho napkins" stops a keyword/.test(p[1]) && p[3] === 'neg|0|0|negativeExact|boho napkins') && p0.some(p => /1 keyword in two ad groups/.test(p[1]) && /cloth napkins \(exact\)/.test(p[2])), p0);
  same('…"Take out" takes the negative, not the word', M.json(`(F => { const c = fuC(F); c.neg = [{ t: 'napkin', mt: 'negativePhrase' }, { t: 'napkin', mt: 'negativeExact' }]; fuG(F).neg = [{ t: 'a|b', mt: 'negativeExact' }]; fuTake(F, 'neg|0|c|negativePhrase|napkin'); fuTake(F, 'neg|0|0|negativeExact|a|b'); return [c.neg, fuG(F).neg, fuG(F).kw.length]; })(${F0})`), [[{ t: 'napkin', mt: 'negativeExact' }], [], 3]);

  // products to target, automatic groups
  const LP = ch => M.json(`(F => { const c = fuC(F), g = fuG(F); (${ch})(c, g); const L = fuLaunch(F, { prod: 'N', pk: 'P', name: () => 'N' }); return [lnfFaults(L).map(f => f.t), lnfRows(L).rows ? lnfRows(L).rows.filter(r => /Keyword|Targeting/.test(r.Entity)).map(r => [r.Entity, r['Keyword Text'] || r['Product Targeting Expression'], r.Bid, r.State]) : null, fuBids(c)]; })(${F0})`);
  same('an ad group that targets products: its words wait, its products are the file', LP(`(c, g) => { g.pt = true; fuAddPages(g, ['B0RIVAL001', 'B0RIVAL002'], false, () => 0.6); fuAddPages(g, ['B0RIVAL001'], true, () => 0); }`), [[], [['Product Targeting', 'asin="B0RIVAL001"', 0.6, 'enabled'], ['Product Targeting', 'asin="B0RIVAL002"', 0.6, 'enabled'], ['Product Targeting', 'asin-expanded="B0RIVAL001"', 0.5, 'enabled']], [0.6, 0.6, 0.5]]);
  ok('…with none it says so', /nothing|no product to target|no keyword and no product/.test(LP('(c, g) => { g.pt = true; }')[0].join()), LP('(c, g) => { g.pt = true; }')[0]);
  same('automatic groups: each its own bid, one off is paused', LP(`(c, g) => { c.auto = true; g.auto[0].bid = 0.7; g.auto[3].on = false; }`), [[], [['Product Targeting', 'close-match', 0.7, 'enabled'], ['Product Targeting', 'loose-match', 0.5, 'enabled'], ['Product Targeting', 'substitutes', 0.5, 'enabled'], ['Product Targeting', 'complements', 0.5, 'paused']], [0.7, 0.5, 0.5]]);
  same('what a click costs in each automatic group now, of products like it, from 10 clicks on', M.json(`fuCostAuto([{ brand: 'SP', term: 'close-match', mt: 'TARGETING_EXPRESSION_PREDEFINED', c: 100, sp: 55, o: 1, s: 1, ai: { pk: 'A' } }, { brand: 'SP', term: 'close-match', mt: 'TARGETING_EXPRESSION_PREDEFINED', c: 100, sp: 99, o: 1, s: 1, ai: { pk: 'B' } }, { brand: 'SP', term: 'substitutes', mt: 'TARGETING_EXPRESSION_PREDEFINED', c: 5, sp: 5, o: 1, s: 1 }, { brand: 'CPC', term: 'loose-match', mt: 'TARGETING_EXPRESSION_PREDEFINED', c: 50, sp: 5, o: 1, s: 1 }], 'SP', pk => pk === 'A')`), { close: 0.55, loose: 0, subs: 0, comp: 0 });
  p0 = PT('(c, g) => { g.pt = true; g.pages = [{ a: "B0RIVAL001", x: false, bid: 0.5 }]; c.negA = ["B0RIVAL001"]; }');
  ok('a target that is a negative too is said; the words that wait are not judged', p0.some(p => /B0RIVAL001 is a target and a negative/.test(p[1]) && p[3] === 'nega|0|B0RIVAL001') && !p0.some(p => /runs already/.test(p[1])), p0);
  ok('kept and read again with it', M.json(`(F => { fuG(F).pt = true; fuAddPages(fuG(F), ['B0RIVAL001'], true, () => 0.4); return JSON.stringify(fuPack(fuUnpack(JSON.parse(JSON.stringify(fuPack(F)))))) === JSON.stringify(fuPack(F)); })(${F0})`));

  // several campaigns, a copy, a launch as a form
  same('a free name: a number behind it, the next one of a row, never over 128 characters', M.json(`(u => [fuFree('Napkins', u), fuFree('Napkins 2', u), fuFree('Napkins', u), fuFree('Size 12', u), fuFree('New', u, true), fuFree('New', u, true), fuFree('  ', u), fuFree('x'.repeat(128), new Set(['x'.repeat(128)])).length])(new Set(['napkins']))`), ['Napkins 2', 'Napkins 3', 'Napkins 4', 'Size 12 2', 'New', 'New 2', '', 126]);
  same('names that begin alike: the tab says what sets each apart', M.json(`[fuShort(['N - B0 - Exact - red', 'N - B0 - Exact - blue']), fuShort(['A', 'A - b']), fuShort(['N - Auto', 'N - Auto'])]`), [['red', 'blue'], ['A', 'A - b'], ['Auto', 'Auto']]);
  const REC = `{ cp: { c1: ['Old one', 'ENABLED', 33.5, 'AUTO_FOR_SALES', 40, 0, 12, 'MANUAL', 0], c2: ['Old auto', 'PAUSED', 12, 'RULE_BASED', 0, 0, 0, 'AUTO', 0] },
    ag: { a1: ['c1', 'Words', 0.5, 'ENABLED'], a2: ['c1', 'Pages', 0.7, 'ENABLED'], a3: ['c1', 'Off', 0.7, 'PAUSED'], a4: ['c2', 'All', 0.4, 'ENABLED'] },
    kw: [['1', 'a1', 'c1', 'Cloth Napkins', 'EXACT', 0.62, 'ENABLED', 0], ['2', 'a1', 'c1', 'cloth napkins', 'PHRASE', null, 'ENABLED', 0], ['3', 'a1', 'c1', 'red', 'BROAD', 0.3, 'PAUSED', 0], ['4', 'a3', 'c1', 'x', 'EXACT', 1, 'ENABLED', 0], ['5', 'zz', 'c9', 'y', 'EXACT', 1, 'ENABLED', 0]],
    tg: [['1', 'a2', 'c1', 'asin="B0RIVAL001"', 0.8, 'ENABLED', 0], ['2', 'a2', 'c1', 'asin-expanded="B0RIVAL002"', null, 'ENABLED', 0], ['3', 'a2', 'c1', 'category="Table Linens" brand="X"', 0.4, 'ENABLED', 0], ['4', 'a2', 'c1', 'asin="B0RIVAL003"', 0.8, 'PAUSED', 0], ['5', 'a4', 'c2', 'close-match', 0.55, 'ENABLED', 0], ['6', 'a4', 'c2', 'substitutes', 0.4, 'PAUSED', 0]],
    neg: [['cp', '1', 'c1', '', 'paper', 'NEGATIVE_PHRASE'], ['ag', '2', 'c1', 'a1', 'Red Napkins', 'NEGATIVE_EXACT'], ['ag', '3', 'c1', 'a2', 'asin="b0rival009"', 'ASIN'], ['cp', '4', 'c1', '', 'brand="Acme"', 'ASIN'], ['cp', '5', 'c2', '', 'other', 'NEGATIVE_EXACT']] }`;
  const ADS = `[{ ag: 'a1', sku: 'NAP-1', asin: 'B0NAPKIN01', on: true }, { ag: 'a1', sku: 'NAP-1', asin: 'B0NAPKIN01', on: true }, { ag: 'a1', sku: 'NAP-2', asin: 'B0NAPKIN02', on: false }, { ag: 'a2', sku: 'NAP-9', asin: '', on: true }]`;
  const CO = M.json(`fuCopy(${REC}, 'c1', ${ADS}, { n: 'Old one 2', pf: '77', bid: 0.5, bud: 10 })`), c1 = CO.c;
  same('a copy of a campaign: its settings, paused, under the new name, no dates', [c1.n, c1.state, c1.start, c1.end, c1.pf, c1.bud, c1.auto, c1.strat, c1.plc], ['Old one 2', 'paused', '', '', '77', 33.5, false, 'AUTO_FOR_SALES', { top: 40, rest: 0, page: 12 }]);
  same('…what is on in it: ad groups, products once each, keywords with their bids (none of its own: the default)', c1.groups.map(g => [g.n, g.bid, g.prods.map(p => p.sku), g.kw, g.pt, g.pages]), [['Words', 0.5, ['NAP-1'], [{ t: 'cloth napkins', b: { exact: 0.62, phrase: 0 } }], false, []], ['Pages', 0.7, [], [], true, [{ a: 'B0RIVAL001', x: false, bid: 0.8 }, { a: 'B0RIVAL002', x: true, bid: 0 }]]]);
  same('…its negatives, of the campaign and of each ad group', [c1.neg, c1.negA, c1.groups.map(g => [g.neg, g.negA])], [[{ t: 'paper', mt: 'negativePhrase' }], [], [[[{ t: 'red napkins', mt: 'negativeExact' }], []], [[], ['B0RIVAL009']]]]);
  same('…what stayed behind is said', CO.left, ['1 paused ad group', '1 paused product', '1 paused keyword', '1 paused target', '1 category or other target (category="Table Linens" brand="X")', '1 negative of another kind (brand="Acme")', '1 product without an ASIN in Sellora (NAP-9)']);
  same('an automatic one: its four groups with their switches and bids; a bidding the file does not know is said', (r => [r.c.auto, r.c.strat, r.c.groups[0].auto, r.c.neg, r.left])(M.json(`fuCopy(${REC}, 'c2', [], { n: 'x', pf: '', bid: 0.5, bud: 10 })`)), [true, 'LEGACY_FOR_SALES', [{ k: 'close', on: true, bid: 0.55 }, { k: 'loose', on: true, bid: 0 }, { k: 'subs', on: false, bid: 0.4 }, { k: 'comp', on: true, bid: 0 }], [{ t: 'other', mt: 'negativeExact' }], ['its bidding strategy, which the file does not know: the copy has "down only"']]);
  ok('one Amazon\'s record does not have is none', M.json(`fuCopy(${REC}, 'c7', [], {})`) === null);
  const V1 = `{ v: 1, goal: 'new', pk: '${NAP}', prod: 'Napkins', state: 'enabled', start: '2020-01-01', tgt: 30, camps: [{ n: 'N - Auto', type: 'auto', bud: 8, bid: 0.45, skus: ['NAP-1'], asins: ['B0NAPKIN01'], words: [], neg: [{ t: 'cloth napkins', mt: 'negativeExact' }] }, { n: 'N - Phrase', type: 'phrase', bud: 6, bid: 0.4, skus: ['NAP-1'], asins: ['B0NAPKIN01'], words: [{ t: 'cloth napkins', bid: 0.6 }, { t: 'red', bid: 0.4 }] }, { n: 'N - Product', type: 'product', bud: 5, bid: 0.5, skus: ['NAP-1'], asins: ['B0NAPKIN01'], words: [], pages: [{ a: 'B0RIVAL001', bid: 0.5 }] }] }`;
  const rowsOf = (F, cols) => `lnfRows(${F}).rows.map(r => ${JSON.stringify(cols)}.map(c => r[c] == null ? '' : r[c]).join('|'))`, COLS = ['Entity', 'Campaign ID', 'Targeting Type', 'State', 'Daily Budget', 'SKU', 'Ad Group Default Bid', 'Bid', 'Keyword Text', 'Match Type', 'Product Targeting Expression'];
  same('Quick\'s campaigns opened in Full make the same rows as Quick', M.json(`((L, F) => { F.camps = fuCampsOf(L, { used: new Set() }); return ${rowsOf(`fuLaunch(F, { prod: 'N', pk: 'P', name: () => '' })`, COLS)}; })(${V1}, fuNew('SP', 0.5, 10))`), M.json(rowsOf(V1, COLS)));
  same('…as a copy: a new name, paused', M.json(`fuCampsOf(${V1}, { used: new Set(['n - auto']), copy: true }).map(c => [c.n, c.state])`), [['N - Auto 2', 'paused'], ['N - Phrase 2', 'paused'], ['N - Product 2', 'paused']]);
  p0 = M.json(`(F => { const c = JSON.parse(JSON.stringify(fuC(F))); fuC(F).n = 'One'; F.camps.push(Object.assign(c, { n: 'One' })); F.camps.push(fuCamp(0.5, 10)); const L = fuLaunch(F, { prod: 'N', pk: 'P', name: () => '' });
    const pts = fuPoints(F, { faults: lnfFaults(L, new Set()), running: new Map([['cloth napkin', { cn: 'Old', bid: 0.5 }], ['napkin', { cn: 'Old', bid: 0.5 }]]), taken: new Map(), sizes: new Map(), stockOld: false, rows: 9, start: lnfStart(''), pfOk: null, many: L.camps.map(x => x.n) }); return pts.map(p => [p.tone, p.t, p.s, p.out, p.lab, p.c]); })(${F0})`);
  ok('several campaigns: a name twice offers a free one, a fault says whose it is, a keyword in two of them is said', p0.some(p => p[0] === 'bad' && /Two campaigns are called "One"/.test(p[1]) && p[3] === 'name|1' && p[4] === 'Use a free name' && p[5] === 1) && p0.some(p => /has no product/.test(p[1]) && /^In the campaign without a name$/.test(p[2]) && p[5] === 2)
    && p0.some(p => /5 keywords in two campaigns of this file/.test(p[1]) && /bid against each other/.test(p[2])) && p0.some(p => /"napkins" runs already in "One"/.test(p[1])), p0);
  p0 = M.json(`(F => { fuG(F).kw.forEach(k => { k.b.exact = 1; }); fuC(F).n = 'A'; return fuPoints(F, { faults: [], running: new Map(fuG(F).kw.map(k => [staWordKey(k.t), { cn: 'Old', bid: 1 }])), taken: new Map(), sizes: new Map(), rows: 1, start: lnfStart(''), pfOk: null, many: null }).filter(p => /run/.test(p.t)).map(p => [p.t, p.s, p.out]); })(${F0})`);
  same('three and more keywords that run in one campaign already are one point', p0, [['3 keywords run already', 'Exact in Old: cloth napkins, napkins, boho napkins', '']]);
  same('the money of several: the most a click in any, the clicks of all', M.json(`(F => { const c = fuCamp(0.5, 20); c.groups[0].kw = [{ t: 'a', b: { exact: 2 } }]; F.camps.push(c); const m = fuMoneyAll(F); return [m.most, m.clicks]; })(${F0})`), [2, 26]);

  console.log('== THE PAGE ==');
  const P = await open(), body = () => strip(P.els.cbBody.innerHTML), html = () => P.els.cbBody.innerHTML;
  const set = async (f, v) => { P.fire('change', { dataset: { fu: f }, value: v }); await settle(20); }, tap = (d, v) => press(P, `[data-${d}]`, { [d]: v === undefined ? '1' : v });
  // the page's fields: what stands in one, by its id
  const FIELD = {}, look = P.els.cbBody.querySelector;
  P.els.cbBody.querySelector = s => FIELD[s] || look.call(P.els.cbBody, s);
  const type = async (id, v) => { FIELD[id] = { value: v, focus() {}, setSelectionRange() {} }; };
  await press(P, '[data-cbtab]', { cbtab: 'build' });
  ok('Quick is what Build opens on, with the way to Full beside it', /data-cbway="quick" aria-pressed="true"/.test(P.els.cbWay.innerHTML) && /data-cbway="full" aria-pressed="false"/.test(P.els.cbWay.innerHTML) && !P.els.cbWay.classList.contains('hide') && !P.els.paneCbuild.classList.contains('cb-isfull'));
  await tap('cbway', 'full');
  ok('both brands on screen: it asks which one', /Which brand is the campaign for\?/.test(body()) && P.run('CB.f') === null);
  await tap('fubrand', 'SP');
  const heads = () => [...html().matchAll(/<h3 class="cb-h"><i>(\d)<\/i><span>([^<]+)/g)].map(m => m[1] + ' ' + m[2].trim());
  same('the parts, in Amazon\'s names and order', heads(), ['1 Settings', '2 Ad group and products', '3 Keyword targeting', '4 Negative targeting', '5 Campaign bidding strategy']);
  ok('the boxes of the words go, the form stands on the page', P.els.cbBoxes.classList.contains('hide') && P.els.paneCbuild.classList.contains('cb-isfull') && /Check and launch/.test(body()));
  ok('an empty form: what to fill in, no file, nothing to press but the test file', /no product/.test(body()) && /No keyword yet/.test(body()) && /data-cbdo="file" disabled/.test(html()) && /data-cbdo="review" disabled/.test(html()) && /data-cbdraft="1" disabled/.test(html()) && !/Your file/.test(body()));
  ok('the address says Full', /way=full/.test(P.run('JSON.stringify(cbQuery())').replace(/"way":"/, 'way=')));
  ok('"Apply to Amazon" stands there, locked', /pk-apply is-locked/.test(html()) || P.run(`document.documentElement.classList.contains('sx-on')`) === false);
  // products
  P.fire('input', { id: 'fuQ', value: 'nap-2' });
  ok('the search finds a product by name, SKU or ASIN, best sellers first', M.json(`(M => [fuSearch(M, 'SP', '').map(f => [f.pk, f.sz.length]), fuSearch(M, 'SP', 'nap-2').map(f => [f.pk, f.sz.map(x => x.a)]), fuSearch(M, 'SP', 'b0tcloth01').map(f => f.pk), fuSearch(M, 'SP', 'zzz').length, fuSearch(M, 'CPC', '').map(f => f.pk)])(cbListings(cbModel()))`).join('|') === [[[NAP, 5], ['B0TCLPARNT', 1]], [[NAP, ['B0NAPKIN02']]], ['B0TCLPARNT'], 0, ['B0PCVPARNT']].join('|'));
  await settle(250);
  await tap('fuadd1', 'B0NAPKIN01');
  P.run(`FU.q = ''`);
  await tap('fuaddf', NAP);
  same('one size, then the whole product: all five, once each', P.json(`fuG(CB.f).prods.map(p => p.sku)`), ['NAP-1', 'NAP-2', 'NAP-3', 'NAP-4', 'NAP-5']);
  await tap('fudrop', 'NAP-5');
  await tap('fupick', 'list');
  await type('#fuTxt', 'NAP-5\nb0tcloth01\nNAP-1\nnonsense');
  await tap('fulist');
  same('a list of SKUs and ASINs: those of the brand go in, the rest stays in the field and is named', [P.json(`fuG(CB.f).prods.map(p => p.sku)`), FIELD['#fuTxt'].value, /2 products added\. 1 was in it already\. Not found in Ridhi: nonsense\./.test(body())], [['NAP-1', 'NAP-2', 'NAP-3', 'NAP-4', 'NAP-5', 'TC-1'], 'nonsense', true]);
  await tap('fudrop', 'TC-1');
  const nm = P.json('fuBuild().L.camps[0].n');
  ok('the campaign has a name of its own by now, made of its first product', nm.includes(NAP) && /Manual$/.test(nm) && html().includes(`data-fu="n" value="${nm}"`), nm);
  // keywords
  await type('#fuKw', 'cloth napkins, boho napkins');
  await tap('fukwadd');
  const kw = () => P.json('fuG(CB.f).kw');
  ok('two words typed: phrase and exact each, at what you pay now, or what such words cost', kw().length === 2 && kw()[0].b.exact === 0.6 && kw()[0].b.phrase === 0.6 && kw()[1].b.exact > 0 && /4 keywords added, as phrase and exact\./.test(body()) && FIELD['#fuKw'].value === '', kw());
  await tap('fumt', 'broad'); await tap('fumt', 'phrase'); await tap('fumt', 'exact');
  P.fire('paste', { id: 'fuKw', value: '' });
  P.els.paneCbuild.on.paste.forEach(f => f({ target: Object.assign(FIELD['#fuKw'], { id: 'fuKw' }), clipboardData: { getData: () => 'napkins\nlinen napkins\n' + 'word '.repeat(11) }, preventDefault() {} }));
  await settle(20);
  same('a pasted list, broad only now; the one that is too long stays in the field', [kw().map(k => [k.t, Object.keys(k.b)]).slice(2), FIELD['#fuKw'].value.split(' ').length, /too long: Amazon takes 10 words/.test(body())], [[['napkins', ['broad']], ['linen napkins', ['broad']]], 11, true]);
  FIELD['#fuKw'].value = '';
  await tap('fuon', '2|exact');
  ok('a square switched on for a word that runs: amber, and said', kw()[2].b.exact > 0 && /is-run[^>]*data-fusq="2\|exact"/.test(html()) && /runs already/.test(body()) && /"napkins" runs already/.test(body()));
  await tap('fusq', '0|exact');
  ok('a square pressed: its bid opens, with what you pay now', /role="dialog"/.test(html()) && /Your cost per click now\s*\$0\.60/.test(body()) && /Take exact out/.test(body()), html().slice(html().indexOf('fu-ed'), html().indexOf('fu-ed') + 1500));
  P.fire('input', { id: 'fuEd', value: '0.75' });
  await tap('fued', 'ok');
  ok('…typed, Done: it is the bid', kw()[0].b.exact === 0.75 && !/role="dialog"/.test(html()));
  await tap('fusq', '0|exact');
  P.fire('click', { closest: q => (q === '.fu-ed' || q === '[data-fustep]' ? { dataset: { fustep: '20' } } : null) });
  await settle(20);
  P.els.paneCbuild.on.keydown.forEach(f => f({ target: { id: 'fuEd', dataset: {} }, key: 'Enter', preventDefault() {} }));
  await settle(20);
  ok('…20% more, Enter', kw()[0].b.exact === 0.9, kw()[0]);
  await tap('fusq', '0|exact');
  P.fire('input', { id: 'fuEd', value: '5' });
  P.els.paneCbuild.on.keydown.forEach(f => f({ target: { id: 'fuEd', dataset: {} }, key: 'Escape', preventDefault() {} }));
  await settle(20);
  ok('…Escape leaves it as it was', kw()[0].b.exact === 0.9);
  await tap('fusq', '1|phrase');
  await tap('fued', 'out');
  ok('…taken out: the square is empty again', kw()[1].b.phrase === undefined && /data-fuon="1\|phrase"/.test(html()));
  await tap('fukw', '3');
  same('a word taken out', kw().map(k => k.t), ['cloth napkins', 'boho napkins', 'napkins']);
  // a list from Excel, in its own box: what it would do is said before it does it
  await tap('fupaste');
  P.fire('input', { id: 'fuList', value: 'cotton napkins\tExact\t0.44\nboho napkins\texact\t2\nfloral napkins\n' + 'word '.repeat(12) });
  await settle(230);
  P.run('renderBuilder()');
  ok('a pasted list: how many go in, are there, are too long, before anything is added', /2 go in/.test(body()) && /1 is in it already/.test(body()) && /1 is too long/.test(body()) && /Add 2 words/.test(body()) && kw().length === 3, body().match(/One keyword on a line.{0,500}/));
  await tap('fupasted');
  same('…added: with the match type and bid of the list; the long one stays in the box', [kw().slice(3).map(k => [k.t, k.b]), P.run('FU.list').split(' ').length], [[['cotton napkins', { exact: 0.44 }], ['floral napkins', { broad: 0.38 }]], 12]);
  await tap('fupaste');
  await tap('fukw', '4'); await tap('fukw', '3');
  // several ad groups
  await tap('funew');
  same('another ad group: empty, on screen, with the default bid of the first', P.json('[CB.f.gi, fuC(CB.f).groups.length, fuG(CB.f).n, fuG(CB.f).bid, fuG(CB.f).kw.length]'), [1, 2, 'Ad group 2', 0.5, 0]);
  ok('…it can take the products of the first', /Same products as Ad group 1/.test(body()) && /"Ad group 2" has no product/.test(body()));
  await tap('fusame');
  P.run(`fuG(CB.f).prods.pop()`);
  ok('…its own list: the first keeps its own', P.json('fuC(CB.f).groups.map(g => g.prods.length)').join() === '5,4');
  await type('#fuKw', 'dinner napkins');
  await tap('fumt', 'exact');
  await tap('fukwadd');
  ok('a word goes into the ad group on screen', P.json('fuC(CB.f).groups.map(g => g.kw.length)').join() === '3,1' && /aria-pressed="true"><b>Ad group 2<\/b> <small>/.test(html()), P.json('fuC(CB.f).groups.map(g => g.kw)'));
  await tap('fugone');
  ok('Remove: it asks once, as something is in it', P.json('fuC(CB.f).groups.length') === 2 && /Yes, remove it/.test(body()));
  await tap('fugi', '0');
  ok('…another ad group picked: no longer asked', !/Yes, remove it/.test(body()) && P.json('CB.f.gi') === 0 && kw().length === 3);
  // negatives
  await type('#fuNeg', 'plastic, one two three four five');
  await tap('funegadd');
  ok('negative keywords of the whole campaign, as phrase; one of five words stays, with a way out', P.json('fuC(CB.f).neg').length === 1 && FIELD['#fuNeg'].value === 'one two three four five' && /Add as negative exact/.test(body()) && /negative phrase takes 4 words/.test(body()));
  await tap('funegex');
  same('…taken as exact', P.json('fuC(CB.f).neg'), [{ t: 'plastic', mt: 'negativePhrase' }, { t: 'one two three four five', mt: 'negativeExact' }]);
  await tap('funw', 'g');
  await type('#fuNegA', 'https://www.amazon.com/dp/B0RIVAL001 nope');
  await tap('funegaadd');
  same('a negative product, of this ad group, from a link; what is none stays', [P.json('fuG(CB.f).negA'), P.json('fuC(CB.f).negA'), FIELD['#fuNegA'].value], [['B0RIVAL001'], [], 'nope']);
  FIELD['#fuNegA'].value = '';
  await tap('funw', 'c'); await tap('funegx', '1');
  ok('the rows of the file: two ad groups, a negative of each kind', P.json('fuCount(fuBuild().rows)').map(x => x.join(' ')).join() === 'Campaigns 1,Ad groups 2,Product ads 9,Keywords 7,Negatives 2', P.json('fuCount(fuBuild().rows)'));
  await tap('fugi', '1'); await tap('fugone'); await tap('fugone');
  same('…removed: the first is on screen again', P.json('[CB.f.gi, fuC(CB.f).groups.length, fuG(CB.f).kw.length]'), [0, 1, 3]);
  await tap('funw', 'g'); await tap('funegax', '0'); await tap('funw', 'c'); await tap('funegx', '0');
  // an ad group that targets products
  await tap('fupt', '1');
  ok('Product targeting: its own list, the words wait and it says so', /Add products to target/.test(body()) && /3 words you typed for this ad group wait/.test(body()) && /nothing|no keyword and no product/.test(body()));
  await type('#fuPg', 'B0RIVAL001, https://www.amazon.com/dp/B0RIVAL002 B0NAPKIN01 zzz');
  await tap('fupgadd');
  same('ASINs and links go in, as exact; what is none stays; one of one\'s own is said', [P.json('fuG(CB.f).pages.map(p => [p.a, p.x])'), FIELD['#fuPg'].value, /One of them is a product you advertise here/.test(body())], [[['B0RIVAL001', false], ['B0RIVAL002', false], ['B0NAPKIN01', false]], 'zzz', true]);
  FIELD['#fuPg'].value = '';
  await tap('fupx', '1|1');
  await tap('fusq', 'pg|1');
  P.fire('input', { id: 'fuEd', value: '0.66' });
  await tap('fued', 'ok');
  await tap('fupgx', '2');
  same('one turned to expanded, its bid typed, one taken out', P.json('fuG(CB.f).pages.map(p => [p.a, p.x, p.bid])')[1].concat(P.json('fuG(CB.f).pages.length')), ['B0RIVAL002', true, 0.66, 2]);
  await type('#fuPg', 'B0RIVAL002');
  await tap('fupgadd');
  await tap('fupx', '2|1');
  ok('one that would be there twice as expanded is there once', P.json('fuG(CB.f).pages.length') === 2);
  await tap('fupt', '');
  ok('back to keywords: they are as they were', kw().length === 3 && P.json('fuG(CB.f).pt') === false);
  // automatic targeting
  await tap('fuauto', '1');
  ok('Automatic targeting: Amazon\'s four groups, what a click costs now', /Close match/.test(body()) && /Complements/.test(body()) && /you pay \$/.test(body()) && /What you typed for manual targeting \(3 words, 2 products\) waits here/.test(body()), body().match(/Close match.{0,300}/));
  await tap('fuau', 'comp');
  await tap('fusq', 'au|close');
  P.fire('input', { id: 'fuEd', value: '0.61' });
  await tap('fued', 'ok');
  same('one off, one with a bid of its own', P.json('fuG(CB.f).auto.map(a => [a.k, a.on, a.bid])'), [['close', true, 0.61], ['loose', true, 0], ['subs', true, 0], ['comp', false, 0]]);
  ok('…"off" stands in its square', /data-fuau="comp" aria-label="Switch Complements on">off</.test(html()));
  await tap('fuau', 'comp');
  await tap('fuauto', '');
  // the other settings
  await set('n', '  My   campaign '); await set('bud', '$25'); await set('gn', 'Core'); await set('gbid', '0.55'); await set('plc-top', '25%'); await set('plc-rest', '9999'); await set('end', P.run('sdShift(sdToday(), 60)')); await set('start', '2020-01-01'); await set('bud', 'abc'); await set('gbid', '-3');
  await tap('fustrat', 'AUTO_FOR_SALES'); await tap('fustate', 'enabled');
  same('every field; what is no value is put back', P.json('(c => [c.n, c.bud, c.groups[0].n, c.groups[0].bid, c.plc, c.start, !!c.end, c.strat, c.state])(fuC(CB.f))'), ['My campaign', 25, 'Core', 0.55, { top: 25, rest: 900, page: 0 }, '', true, 'AUTO_FOR_SALES', 'enabled']);
  await set('plc-rest', '0');
  ok('the money: the budget, the most a click can cost and where, the clicks', /Daily budget\$25\.00/.test(body().replace(/\s*\$/g, '$')) && /\$2\.25 is your highest bid at top of search/.test(body()), body().match(/Daily budget.{0,260}/));
  ok('what to look at does not stop it: the file can be made', /low on stock/.test(body()) && /set to Enabled/.test(body()) && /yellow points do not stop you/.test(body()) && !/data-cbdo="file" disabled/.test(html()));
  await tap('furows');
  ok('every row of the file can be read', /All \d+ rows of the file/.test(body()) && /Bidding Adjustment/.test(body()));
  // kept in this browser
  await settle(600);
  const kept = P.run(`localStorage.getItem('cbFull')`);
  ok('it is kept in this browser as it is typed', JSON.parse(kept || '{}').f.camps[0].n === 'My campaign' && /Kept in this browser, \d\d:\d\d/.test(body()) || /Kept/.test(P.run('fuSavedTxt(CB.f)')), kept);
  await tap('fupts', '1');
  // a draft for the team
  await tap('cbdraft');
  const it = () => P.json('ST_RL.items.map(x => ({ id: x.id, status: x.status, kind: x.kind, term: x.term, goal: x.launch && x.launch.goal, d: x.draft || null, why: x.why, n: x.launch && x.launch.camps[0].n }))');
  ok('Save draft: one item on the shared list, with what was typed', it().length === 1 && it()[0].status === 'draft' && it()[0].goal === 'full' && it()[0].d.f.camps[0].bud === 25 && /To look at:/.test(it()[0].why) && /Draft/.test(P.run('fuSavedTxt(CB.f)')), it());
  await press(P, '[data-cbtab]', { cbtab: 'launched' });
  ok('it stands under Launched by its campaign\'s name', /My campaign/.test(body()) && P.els.cbWay.classList.contains('hide') && !P.els.paneCbuild.classList.contains('cb-isfull'));
  P.run(`fuForget(); CB.f = null; CB.way = 'quick';`);
  await tap('lnddraft', it()[0].id);
  ok('…opened: Full again, everything as it was', P.run('CB.way') === 'full' && P.json('CB.f.id') === it()[0].id && P.json('fuC(CB.f).plc.top') === 25 && kw().length === 3 && /My campaign/.test(html()));
  await set('bud', '30');
  P.run(`(x => { x.up = (x.up || 0) + 5000; })(ST_RL.items[0])`);
  await tap('cbdraft');
  ok('changed by somebody else meanwhile: the first press says so and saves nothing', it()[0].d.f.camps[0].bud === 25);
  await tap('cbdraft');
  ok('…the second puts this one over it', it()[0].d.f.camps[0].bud === 30, it()[0].d.f.camps[0].bud);
  // the page left and opened again on the draft's address: what was typed after it was saved is there
  await set('bud', '32');
  P.run(`fuKeepNow(); CB.f = null; CB.way = 'quick'; cbDraftOpen(ST_RL.items[0]); renderBuilder();`);
  ok('the page opened again on a draft: as it was typed last, with when, and the draft as it was saved', P.json('fuC(CB.f).bud') === 32 && /This is what you typed on/.test(body()) && it()[0].d.f.camps[0].bud === 30, [P.json('fuC(CB.f).bud'), it()[0].d.f.camps[0].bud]);
  // another draft while this one is changed
  await set('bud', '35');
  P.run(`ST_RL.items.push(Object.assign(JSON.parse(JSON.stringify(ST_RL.items[0])), { id: 'other', up: 1 })); ST_RL.items[1].draft.f.camps[0].n = 'The other';`);
  P.run(`cbDraftOpen(ST_RL.items[1]); renderBuilder();`);
  ok('another draft opened over changes that are not saved: it asks', /is not saved as a draft/.test(body()) && /Stay with it/.test(body()) && P.json('fuC(CB.f).bud') === 35);
  await tap('fuask', 'stay');
  ok('…Stay: nothing is lost', P.json('fuC(CB.f).bud') === 35 && /Check and launch/.test(body()));
  P.run(`cbDraftOpen(ST_RL.items[1]); renderBuilder();`);
  await tap('fuask', 'save');
  ok('…Save, then open: both are there', P.json('fuC(CB.f).n') === 'The other' && it()[0].d.f.camps[0].bud === 35, [P.json('fuC(CB.f).n'), it()]);
  P.run(`ST_RL.items = ST_RL.items.filter(x => x.id !== 'other'); fuForget(); CB.f = null; cbDraftOpen(ST_RL.items[0]); renderBuilder();`);
  // sent
  await tap('cbdo', 'review');
  ok('Send to review: the draft is the item that waits now, with its warnings for whoever approves it', it().length === 1 && it()[0].status !== 'draft' && it()[0].goal === 'full' && /^Set by hand in Full\. To look at: /.test(it()[0].why) && P.run('CB.f') === null && /Sent to the review list/.test(body()), it());
  ok('…it is off this browser too', P.run(`localStorage.getItem('cbFull')`) === null);
  const up = await open();
  up.els.cbBody.querySelector = P.els.cbBody.querySelector;
  up.run(`CB.tab = 'build'; CB.way = 'full'; CB.f = (F => { fuC(F).n = 'File one'; return F; })(${F0}); renderBuilder();`);
  await press(up, '[data-cbdo]', { cbdo: 'file' });
  same('Download: one file, of this brand, with the rows on screen', [up.run('FILES_OUT.length'), up.json('FILES_OUT[0] && FILES_OUT[0].brands'), up.json('FILES_OUT[0] && FILES_OUT[0].rows.map(r => r.Entity)')], [1, ['SP'], ['Campaign', 'Ad Group', 'Product Ad', 'Product Ad', 'Keyword', 'Keyword', 'Keyword', 'Keyword', 'Keyword']]);
  // a build this browser kept
  const K = await open();
  K.run(`localStorage.setItem('cbFull', JSON.stringify({ me: String(ME.email || ''), at: Date.now() - 864e5, id: '', up: 0, f: fuPack((F => { fuC(F).n = 'From yesterday'; return F; })(${F0})) })); CB.tab = 'build'; CB.way = 'full'; renderBuilder();`);
  ok('the page opened again: what was typed is there, with when', /From yesterday/.test(K.els.cbBody.innerHTML) && /This is what you typed on/.test(strip(K.els.cbBody.innerHTML)));
  K.run(`CB.brand = 'CPC'; renderBuilder();`);
  ok('another brand in the bar: it asks what to do with it', /is not saved as a draft/.test(strip(K.els.cbBody.innerHTML)) && /start one for Cotton Print Club/.test(strip(K.els.cbBody.innerHTML)));
  await press(K, '[data-fuask]', { fuask: 'drop' });
  ok('…thrown away: an empty form of the other brand', K.json('[CB.f.brand, fuHeld(CB.f)]').join() === 'CPC,false' && K.run(`localStorage.getItem('cbFull')`) === null);
  K.run(`CB.brand = 'SP'; CB.f = (F => { fuC(F).n = 'Mine'; return F; })(${F0}); renderBuilder();`);
  await press(K, '#cbAgain');
  ok('Start again asks once', K.els.cbAgain.textContent === 'Yes, start again' && K.json('fuC(CB.f).n') === 'Mine');
  await press(K, '#cbAgain');
  ok('…and then begins an empty form', K.json('fuHeld(CB.f)') === false);
  K.run(`CB.f = fuNew('SP', 0.5, 10); fuC(CB.f).n = '<img src=x onerror=alert(1)>"'; fuAddKw(fuG(CB.f), ['<b>x</b>"'], ['exact'], () => 0.5); fuG(CB.f).n = '"><i>zz'; FU.rows = true; fuG(CB.f).prods = [{ sku: '"<u>', asin: 'B0NAPKIN01' }]; renderBuilder();`);
  ok('what is typed is never read as a page\'s code', !/<img src=x|<b>x<\/b>"|"><i>zz|"<u>/.test(K.els.cbBody.innerHTML));
  const NO = await open({ me: { admin: false, adsApply: false, email: 'team@example.com' } });
  NO.run(`CB.tab = 'build'; CB.way = 'full'; CB.f = (F => { fuC(F).n = 'Mine'; return F; })(${F0}); renderBuilder();`);
  ok('who may not download can still send it to review', /data-cbdo="file" disabled/.test(NO.els.cbBody.innerHTML) && !/data-cbdo="review" disabled/.test(NO.els.cbBody.innerHTML));
  // copy a campaign
  const D = await open(), dh = () => D.els.cbBody.innerHTML, db = () => strip(dh()), dt = (d, v) => press(D, `[data-${d}]`, { [d]: v === undefined ? '1' : v });
  D.run(`ST.pf = { d: { SP: { at: new Date().toISOString(), pf: { 77: 'Kitchen' }, cp: { cNX: '77' }, end: {} } } }; CB.brand = 'SP'; CB.tab = 'build'; CB.way = 'full'; renderBuilder();`);
  ok('"Copy a campaign" stands in the bar in Full, and nowhere else', !D.els.cbCopy.classList.contains('hide') && D.els.cbToFull.classList.contains('hide'));
  await press(D, '#cbCopy');
  const names = () => [...dh().matchAll(/<li><span><b>([^<]*)<\/b><small>([^·]*) · ([^<]*?)( ·|<\/small)/g)].map(m => [m[1], m[2], m[3]]);
  same('it lists the brand\'s campaigns, those that are on first, the best sellers first', names(), [['Napkins auto', 'Automatic, on', '1 ad group, 5 products'], ['Napkins exact', 'Manual, on', '1 ad group, 1 keyword, 1 product'], ['Napkins broad', 'Manual, on', '1 ad group, 1 keyword, 1 product'], ['Napkins phrase', 'Manual, on', '1 ad group, 1 keyword, 1 product'], ['Cloth auto', 'Automatic, on', '1 ad group, 1 product'], ['Napkins old', 'Manual, paused', '1 ad group, 1 keyword, 1 product']]);
  ok('…with what each sold', /40 orders in 30 days, ACoS 25\.0%|40 orders in 30 days, ACoS 25%/.test(db()), db().slice(0, 900));
  D.run(`FU.cq = 'b0tcloth01'; renderBuilder();`);
  same('…found by its product\'s ASIN too', names().map(x => x[0]), ['Cloth auto']);
  D.run(`FU.cq = 'zz'; renderBuilder();`);
  ok('…none matches: it says so', /No campaign matches/.test(db()));
  D.run(`FU.cq = 'exact'; renderBuilder();`);
  await dt('fucopy', 'cNX');
  same('Copy, on an empty form: it stands there, paused, with a free name and its portfolio', D.json('[CB.f.camps.length, fuC(CB.f).n, fuC(CB.f).state, fuC(CB.f).bud, fuC(CB.f).pf, fuG(CB.f).kw, fuG(CB.f).prods.map(p => p.sku)]'), [1, 'Napkins exact 2', 'paused', 20, '77', [{ t: 'napkins', b: { exact: 0.9 } }], ['NAP-1']]);
  ok('…what stayed behind, and the products to look over, are said; the list is closed', /Copied "Napkins exact"\./.test(db()) && /Left out: 1 paused keyword\./.test(db()) && /Look over its products/.test(db()) && !/data-fucopy=/.test(dh()));
  await press(D, '#cbCopy');
  ok('with something on screen it says where the copy goes', /The copy goes beside the campaign on screen/.test(db()));
  await dt('fucopy', 'cNX');
  same('a second copy stands beside the first, with the next number', D.json('[CB.f.camps.map(c => c.n), CB.f.ci]'), [['Napkins exact 2', 'Napkins exact 3'], 1]);
  ok('…both as tabs over the parts, one file', /2 campaigns, one file:/.test(db()) && /data-fuci="1" aria-pressed="true"/.test(dh()) && /Daily budgets\s*\$40\.00/.test(db()) && /The campaigns arrive paused/.test(db()), db().slice(0, 700));
  ok('…the keyword they share is said', /1 keyword in two campaigns of this file/.test(db()));
  await dt('funewc');
  same('one more, empty', D.json('[CB.f.camps.length, CB.f.ci, fuC(CB.f).groups.length, fuC(CB.f).n]'), [3, 2, 1, '']);
  ok('…its tab is marked: there is something to fill in', /fu-tab on is-bad" data-fuci="2"/.test(dh()));
  await dt('fucgone');
  same('…removed at once, for nothing is in it', D.json('[CB.f.camps.length, CB.f.ci]'), [2, 1]);
  await dt('fucgone');
  ok('one with something in it asks once', /Yes, remove it/.test(db()) && D.json('CB.f.camps.length') === 2);
  await dt('fucgone');
  same('…and goes', D.json('CB.f.camps.map(c => c.n)'), ['Napkins exact 2']);
  D.run(`fuC(CB.f).n = 'Napkins broad'; renderBuilder();`);
  ok('a name that is in use: red, with a free one to take', /is the name of a campaign you have already/.test(db()) && /data-fuout="name\|0"[^>]*>Use a free name</.test(dh()));
  await dt('fuout', 'name|0');
  same('…taken', D.json('fuC(CB.f).n'), 'Napkins broad 2');
  await press(D, '#cbCopy'); await dt('fucopy', 'cNB'); await dt('furows');
  ok('the rows of several campaigns say whose each is', /<th>Campaign<\/th><th>Entity<\/th>/.test(dh()) && /<td>Napkins broad 3<\/td><td>Keyword<\/td>/.test(dh()));
  await dt('fuci', '0');
  ok('a tab pressed: that campaign is on screen', D.json('CB.f.ci') === 0 && /value="Napkins broad 2"/.test(dh()));
  await dt('cbdo', 'review');
  same('sent as one launch of two campaigns', D.json('ST_RL.items.map(x => x.launch.camps.map(c => c.n))'), [['Napkins broad 2', 'Napkins broad 3']]);
  // the list of Ad IDs, when it is on
  D.run(`CB.done = null; CB.f = null; AID.d = { SP: { at: new Date().toISOString(), ad: [['9', 'nexact', 'cNX', 'NAP-1', 'E'], ['8', 'nexact', 'cNX', 'NAP-4', 'E'], ['7', 'nexact', 'cNX', 'NAP-5', 'P']] } }; CB.m = null; renderBuilder(); fuCopyIn('cNX'); renderBuilder();`);
  ok('with Amazon\'s list of Ad IDs every product comes along, and nothing is said about missing ones', D.json('fuG(CB.f).prods.map(p => p.sku)').join() === 'NAP-1,NAP-4' && /1 paused product/.test(db()) && !/Look over its products/.test(db()), db().slice(0, 500));
  // launched before: copied from there
  await press(D, '[data-cbtab]', { cbtab: 'launched' });
  const lid = D.json('ST_RL.items[0].id');
  D.run(`ST_RL.items[0].status = 'exported'; ST_RL.items[0].exportedAt = Date.now(); renderBuilder();`);
  ok('each launched campaign has a Copy', dh().includes(`data-lndcopy="${lid}|1"`));
  await dt('lndcopy', `${lid}|1`);
  ok('…over a campaign that is not saved it asks first', /is not saved as a draft/.test(db()) && /open the copy/.test(db()) && D.json('fuC(CB.f).n') === 'Napkins exact 2');
  await dt('fuask', 'drop');
  same('…then the copy is there, that campaign alone', D.json('[CB.way, CB.tab, CB.f.camps.map(c => c.n)]'), ['full', 'build', ['Napkins broad 4']]);
  ok('…and says what it is', /as it was launched/.test(db()));
  // Quick's build, opened in Full
  const Q = await open(), qb = () => strip(Q.els.cbBody.innerHTML);
  Q.run(`CB.tab = 'build'; cbStart('SP|${NAP}'); renderBuilder();`);
  const qn = Q.json('cbBuild(cbModel()).camps.map(c => c.n)'), was = Q.run('JSON.stringify(cblState(CB.b))');
  ok('Quick has a button for it, with how many campaigns', !Q.els.cbToFull.classList.contains('hide') && Q.els.cbToFull.textContent === (qn.length > 1 ? `Open these ${qn.length} in Full` : 'Open it in Full') && Q.els.cbCopy.classList.contains('hide'), [Q.els.cbToFull.textContent, qn]);
  await press(Q, '#cbToFull');
  same('its campaigns stand in Full, by their names', Q.json('[CB.way, CB.f.brand, CB.f.camps.map(c => c.n)]'), ['full', 'SP', qn]);
  ok('…it says so, and the file holds what Quick\'s would', /from Quick\./.test(qb()) && Q.json(`fuBuild().rows.filter(r => r.Entity === 'Keyword').map(r => r['Keyword Text'] + r.Bid).sort().join()`) === Q.json(`(w => { CB.way = 'quick'; const M = cbModel(), L = cbLaunch(cbBuild(M), M, false); CB.way = w; return lnfRows(L).rows.filter(r => r.Entity === 'Keyword').map(r => r['Keyword Text'] + r.Bid).sort().join(); })(CB.way)`), qb().slice(0, 400));
  Q.run(`fuC(CB.f).bud = 99; fuTouch(); CB.way = 'quick'; renderBuilder();`);
  ok('…Quick is as it was', Q.run('JSON.stringify(cblState(CB.b))') === was);
  await press(Q, '#cbToFull');
  ok('…pressed again over what was changed there: it asks', new RegExp(qn.length > 1 ? 'are not saved as a draft' : 'is not saved as a draft').test(qb()) && /from Quick/.test(qb()));
  await press(Q, '[data-fuask]', { fuask: 'stay' });
  ok('…Stay: the changed ones are there', Q.json('fuC(CB.f).bud') === 99);
  // what Amazon took: a file of every kind against a record that has all of it, then one that lacks some
  const TK = await open(), RECOF = `(L => { const F = lnfForms(L), R = { cp: {}, ag: {}, kw: [], tg: [], neg: [] }, ads = []; let n = 100;
    F.forEach((c, i) => { const cid = 'n' + i, id = () => String(++n), mt = m => (/Phrase/.test(m) ? 'NEGATIVE_PHRASE' : 'NEGATIVE_EXACT'), as = (o, w, a) => { (o.neg || []).forEach(x => R.neg.push([w, id(), cid, a, x.t, mt(x.mt)])); (o.negA || []).forEach(x => R.neg.push([w, id(), cid, a, 'asin="' + x + '"', 'ASIN'])); };
      R.cp[cid] = [c.n, 'PAUSED', c.bud, c.strat, (c.plc || {}).top || 0, (c.plc || {}).rest || 0, (c.plc || {}).page || 0, c.auto ? 'AUTO' : 'MANUAL', Date.now()];
      as(c, 'cp', '');
      c.groups.forEach((g, j) => { const a = cid + 'g' + j; R.ag[a] = [cid, g.n, g.bid, 'ENABLED']; g.skus.forEach(k => ads.push({ cid, ag: a, sku: k })); g.words.forEach(w => R.kw.push([id(), a, cid, w.t, w.mt.toUpperCase(), w.bid, 'ENABLED', 0])); g.pages.forEach(p => R.tg.push([id(), a, cid, (p.x ? 'asin-expanded' : 'asin') + '="' + p.a + '"', p.bid, 'ENABLED', 0]));
        if (c.auto) g.auto.forEach(y => R.tg.push([id(), a, cid, LNF_AUTO.find(z => z[0] === y.k)[1], y.bid, y.on ? 'ENABLED' : 'PAUSED', 0])); as(g, 'ag', a); }); });
    return { R, ads }; })`, LT = `lnfTestAll({ pk: '${NAP}', prod: 'Napkins', sku: 'NAP-1', asin: 'B0NAPKIN01', word: 'cloth napkins', asins: ['B0RIVAL001', 'B0RIVAL002', 'B0RIVAL003', 'B0RIVAL004'], taken: [] })`;
  const took = (i, ch, whole) => TK.json(`((L) => { const { R, ads } = ${RECOF}(L), o = { ads: ads }; (${ch || '() => {}'})(R, o); const T = lndTook({ launch: L, bulkRows: lnfRows(L).rows }, ${i}, { cid: 'n${i}', R, ads: { whole: ${whole !== false}, l: o.ads } }); return T && { n: T.n, all: T.all, ask: T.ask, miss: T.miss.map(m => [m.t, m.row.Entity, m.row.Operation, m.row['Campaign ID'], m.row['Ad Group ID'] || '', m.row['Product Targeting ID'] || '']) }; })(${LT})`);
  const all0 = took(0), all1 = took(1);
  ok('everything of the test file is there: every kind counted, nothing missing, in both campaigns', all0.miss.length === 0 && all0.ask === 0 && all0.n.map(x => x[0]).join() === 'Campaign,Placement bids,Ad groups,Product ads,Keywords,Product targets,Negatives' && all0.n.every(x => x[1] === x[2]) && all0.all === all0.n.reduce((t, x) => t + x[1], 0) && all1.miss.length === 0 && all1.n.find(x => x[0] === 'Product targets')[1] === 4, [all0, all1]);
  const m0 = took(0, `(R, o) => { R.kw = R.kw.filter(k => k[4] !== 'BROAD'); R.cp.n0[5] = 0; R.neg = R.neg.filter(n => !(n[0] === 'cp' && n[5] === 'ASIN')); o.ads = o.ads.filter(a => a.ag !== 'n0g1'); R.tg = R.tg.filter(t => !/expanded/.test(t[3])); }`);
  same('some are not: each named, with the row that adds it to the campaign as it is at Amazon now', m0.miss, [['Rest of search +5%', 'Bidding Adjustment', 'Update', 'n0', '', ''], ['cloth napkins (broad)', 'Keyword', 'Create', 'n0', 'n0g0', ''], ['NAP-1', 'Product Ad', 'Create', 'n0', 'n0g1', ''], ['B0RIVAL002 and products like it', 'Product Targeting', 'Create', 'n0', 'n0g1', ''], ['not B0RIVAL004 (negative product, whole campaign)', 'Campaign Negative Product Targeting', 'Create', 'n0', '', '']]);
  same('…and counted', m0.n.filter(x => x[1] !== x[2]), [['Placement bids', 3, 2], ['Product ads', 2, 1], ['Keywords', 3, 2], ['Product targets', 2, 1], ['Negatives', 5, 4]]);
  const g0 = took(0, `(R, o) => { delete R.ag.n0g1; R.tg = []; o.ads = o.ads.filter(a => a.ag !== 'n0g1'); }`);
  same('a whole ad group is missing: it and all in it, under the name it gets', g0.miss.map(x => [x[1], x[4]]), [['Ad Group', 'Napkins - ' + NAP + ' - Full test - by hand - Products'], ['Product Ad', 'Napkins - ' + NAP + ' - Full test - by hand - Products'], ['Product Targeting', 'Napkins - ' + NAP + ' - Full test - by hand - Products'], ['Product Targeting', 'Napkins - ' + NAP + ' - Full test - by hand - Products']]);
  const a0 = took(1, `R => { R.tg.forEach(t => { t[4] = 0.3; t[5] = 'ENABLED'; }); }`);
  ok('automatic groups that Amazon left as they come (default bid, all on): their rows were refused, and are mended by their own IDs', a0.miss.length === 3 && a0.miss.every(x => x[1] === 'Product Targeting' && x[2] === 'Update' && /^\d+$/.test(x[5])) && a0.miss.some(x => x[0] === 'Complements, off') && a0.n.find(x => x[0] === 'Product targets')[2] === 1, a0);
  ok('…a bid somebody changed since is no fault', took(1, `R => { R.tg[0][4] = 0.77; }`).miss.length === 0);
  const q0 = took(0, `(R, o) => { o.ads = []; }`, false);
  ok('without Amazon\'s list of Ad IDs an ad that never showed is "not known", not missing', q0.miss.length === 0 && q0.ask === 2 && q0.n.find(x => x[0] === 'Product ads')[2] === null, q0);
  ok('a campaign that is not there has nothing to compare', TK.json(`lndTook({ launch: ${LT} }, 0, { cid: '', R: {}, ads: { whole: true, l: [] } })`) === null);
  // a category: the file has its number, Amazon's record its name
  const tcat = (tg, ch) => TK.json(`((L) => { const g = L.camps[0].groups[1]; g.cats = [{ id: '1063302', t: 'Cloth Napkins', pr: '<', p: 20, r: 3, bid: 0.5 }]; const { R, ads } = ${RECOF}(L); R.tg.push(...${JSON.stringify(tg)}.map((e, i) => ['c' + i, 'n0g1', 'n0', e, 0.5, 'ENABLED', 0])); const T = lndTook({ launch: L, bulkRows: lnfRows(L).rows }, 0, { cid: 'n0', R, ads: { whole: true, l: ads } }); return [T.miss.map(m => [m.t, m.row['Product Targeting Expression'], m.row['Ad Group ID']]), T.ask, T.cat]; })(${LT})`);
  same('a category is found by its name at Amazon, narrowed alike, or by its number', [tcat(['category="cloth napkins" price<20.0 rating>3']), tcat(['category="1063302" price<20 rating>3'])], [[[], 0, 0], [[], 0, 0]]);
  same('…under another name it is not known; with no category there it is missing', [tcat(['category="Table Napkins"']), tcat([])], [[[], 1, 1], [[['Cloth Napkins, under $20.00, over 3 stars (category)', 'category="1063302" price<20 rating>3', 'n0g1']], 0, 0]]);
  // … on the page
  TK.run(`CB.brand = 'SP'; CB.tab = 'launched'; ((L) => { const { R } = ${RECOF}(L), E = ST.ent.d.SP; Object.assign(E.cp, R.cp); Object.assign(E.ag, R.ag); E.kw.push(...R.kw.filter(k => k[4] !== 'BROAD')); E.tg.push(...R.tg); E.neg.push(...R.neg); delete STA_ENTX.SP; ST.ent.at = String(Math.random());
    const it = lnfItem('SP', L, 'test', { c: 0, sp: 0, o: 0, s: 0, win: '30d' }); Object.assign(it, { status: 'done', trail: [], exportedAt: Date.now() - 864e5, doneAt: Date.now() }, staBulkKeep(lnfRows(L))); it.id = 'took1'; ST_RL.items.push(it); ST_RL.stamp = (ST_RL.stamp || 0) + 1; })(${LT}); renderBuilder();`);
  TK.docs['adsActions/took1'] = TK.json('ST_RL.items[0]');
  const th = () => TK.els.cbBody.innerHTML, tb = () => strip(th()), tid = TK.json('ST_RL.items[0].id');
  ok('Launched says how many rows are missing, beside each campaign', /1 of 18 rows is missing/.test(tb()) && /of \d+ rows there, 1 not known/.test(tb()), tb().slice(0, 1500));
  await press(TK, '[data-lndtook]', { lndtook: `${tid}|0` });
  ok('…pressed: what is in the file and at Amazon, and what is missing', /What Amazon took/.test(tb()) && /One is missing/.test(tb()) && /cloth napkins \(broad\)/.test(tb()) && /File with the missing one/.test(tb()), tb().slice(0, 2500));
  await press(TK, '[data-lndmiss]', { lndmiss: `${tid}|0` });
  same('…its file: that row alone, for the campaign and ad group at Amazon', TK.json(`[FILES_OUT.length, FILES_OUT[0].rows.map(r => [r.Entity, r.Operation, r['Campaign ID'], r['Ad Group ID'], r['Keyword Text'], r['Match Type'], r.Bid])]`), [1, [['Keyword', 'Create', 'n0', 'n0g0', 'cloth napkins', 'broad', 0.2]]]);
  ok('…and it is written down', TK.json('ST_RL.items[0].trail.slice(-1)[0].act') === 'missing-rows' && TK.json('ST_RL.items[0].status') === 'done');
  TK.run(`ST_RL.items[0].launch.test = false; ST_RL.items[0].doneAt = Date.now() - 20 * 864e5; ST_RL.stamp++; renderBuilder();`);
  ok('two weeks later people have changed it at Amazon: nothing is compared any more', !/data-lndtook/.test(th()));
  TK.run(`(E => { delete E.cp.n1; delete STA_ENTX.SP; ST.ent.at = 'z'; Object.assign(ST_RL.items[0], { status: 'exported', exportedAt: Date.now() }); ST_RL.stamp++; })(ST.ent.d.SP); renderBuilder();`);
  ok('one campaign of a file is there and another is not: Amazon refused it, and it has a file of its own', /Not taken/.test(tb()) && /The others of its file are at Amazon/.test(tb()) && /File with this one/.test(tb()), tb().slice(0, 1500));
  await press(TK, '[data-lndmiss]', { lndmiss: `${tid}|1` });
  ok('…all its rows, as a new campaign', TK.json(`FILES_OUT[1].rows.every(r => r.Operation === 'Create' && /automatic$/.test(r['Campaign ID']))`) && TK.json(`FILES_OUT[1].rows.length`) === all1.all);
  // Amazon's suggested bids
  const Z = await open(), zh = () => Z.els.cbBody.innerHTML, zb = () => strip(zh()), zt = (d, v) => press(Z, `[data-${d}]`, { [d]: v === undefined ? '1' : v });
  Z.run(`var ASKS = [], ANSWER = q => ({ ok: true, bids: q.list.filter(x => x.t !== 'napkins').map((x, i) => ({ k: x.k, t: x.t, lo: 0.5, mid: 0.7 + i / 10, hi: 1.2 })), none: 0 }); var dpPost = async (route, q) => { ASKS.push([route, JSON.parse(JSON.stringify(q))]); return ANSWER(q); };`);
  Z.run(`CB.brand = 'SP'; CB.tab = 'build'; CB.way = 'full'; CB.f = ${F0}; renderBuilder();`);
  ok('without new Sellora\'s backend there is no button for it', !/data-fuamz/.test(zh()));
  Z.run(`var onNewBackend = r => r === 'ads:bids'; renderBuilder();`);
  ok('a button, and what it is; nothing is asked by itself', /data-fuamz="ask"/.test(zh()) && /Your bids stay as they are/.test(zb()) && Z.json('ASKS.length') === 0);
  await zt('fuamz', 'ask');
  await settle(30);
  same('pressed: the products, the bidding and every keyword of the ad group, once', Z.json('ASKS'), [['ads:bids', { brand: 'SP', strat: 'LEGACY_FOR_SALES', asins: ['B0NAPKIN01', 'B0NAPKIN03'], list: [{ k: 'phrase', t: 'cloth napkins' }, { k: 'exact', t: 'cloth napkins' }, { k: 'phrase', t: 'napkins' }, { k: 'exact', t: 'napkins' }, { k: 'broad', t: 'boho napkins' }] }]]);
  Z.run('renderBuilder()');
  ok('its figures stand beside the bids, which stay', /Amazon \$0\.80/.test(zb()) && /Amazon suggests \$0\.70 to \$0\.90 for 3 keywords\. It has no bid for 2\./.test(zb()) && Z.json('fuG(CB.f).kw[0].b.exact') === 0.8 && Z.json('fuG(CB.f).kw[0].b.phrase') === 0, zb().match(/Amazon suggests.{0,200}/));
  await zt('fusq', '0|phrase');
  ok('…and in the bid that is open, with the range', /Amazon suggests\s*\$0\.70\s*\$0\.50 to \$1\.20/.test(zb()));
  P.fire && Z.fire('click', { closest: q => (q === '.fu-ed' || q === '[data-fuamz1]' ? { dataset: { fuamz1: '0.7' } } : null) });
  await settle(20);
  await zt('fued', 'ok');
  same('…pressed there: that bid alone', Z.json('fuG(CB.f).kw.map(k => k.b)'), [{ phrase: 0.7, exact: 0.8 }, { phrase: 0, exact: 0.8 }, { broad: 0.4 }]);
  await zt('fuamz', 'use');
  same('Use them all: those Amazon has a bid for', Z.json('fuG(CB.f).kw.map(k => k.b)'), [{ phrase: 0.7, exact: 0.8 }, { phrase: 0, exact: 0.8 }, { broad: 0.9 }]);
  ok('another ad group has nothing to put back', Z.json(`(F => { const c = fuC(F); c.groups.push(Object.assign(JSON.parse(JSON.stringify(c.groups[0])), { n: 'Two' })); F.gi = 1; const h = fuAmzHtml(fuBuild()); c.groups.pop(); F.gi = 0; return !/data-fuamz="back"/.test(h) && /data-fuamz="back"/.test(fuAmzHtml(fuBuild())); })(CB.f)`));
  await zt('fuamz', 'back');
  same('…and back', Z.json('fuG(CB.f).kw.map(k => k.b)'), [{ phrase: 0.7, exact: 0.8 }, { phrase: 0, exact: 0.8 }, { broad: 0.4 }]);
  Z.run(`fuAddKw(fuG(CB.f), ['new one'], ['exact'], () => 0.5); renderBuilder();`);
  ok('a keyword typed later: only that one is asked', /Ask for the 1 new/.test(zb()));
  await zt('fuamz', 'ask'); await settle(20);
  same('…', Z.json('ASKS[1][1].list'), [{ k: 'exact', t: 'new one' }]);
  Z.run(`fuC(CB.f).strat = 'MANUAL'; renderBuilder();`);
  ok('another bidding, or other products: the old answer is gone', !/Amazon suggests/.test(zb()) && /Amazon's suggested bids/.test(zb()));
  Z.run(`fuC(CB.f).auto = true; ANSWER = () => { throw new Error('Amazon asked us to slow down. Try again in a minute.'); }; renderBuilder();`);
  await zt('fuamz', 'ask'); await settle(20);
  Z.run('renderBuilder()');
  ok('Amazon refuses: it says why, and can be asked again', /slow down/.test(zb()) && /data-fuamz="ask"/.test(zh()) && !/data-fuamz="ask" disabled/.test(zh()));
  Z.run(`ANSWER = q => ({ ok: true, bids: q.list.map(x => ({ k: x.k, t: '', lo: 0.3, mid: 0.4, hi: 0.5 })) });`);
  await zt('fuamz', 'ask'); await settle(20);
  Z.run('renderBuilder()');
  same('the four automatic groups too', [Z.json('ASKS[ASKS.length - 1][1].list'), /Amazon suggests \$0\.40 for 4 groups\./.test(zb())], [[{ k: 'close', t: '' }, { k: 'loose', t: '' }, { k: 'subs', t: '' }, { k: 'comp', t: '' }], true]);
  await zt('fuamz', 'use');
  same('…used', Z.json('fuG(CB.f).auto.map(a => a.bid)'), [0.4, 0.4, 0.4, 0.4]);
  // categories to target
  const CT = await open(), kh = () => CT.els.cbBody.innerHTML, kb = () => strip(kh()), kt = (d, v) => press(CT, `[data-${d}]`, { [d]: v === undefined ? '1' : v });
  CT.run(`CB.brand = 'SP'; CB.tab = 'build'; CB.way = 'full'; CB.f = ${F0}; fuG(CB.f).pt = true; renderBuilder();`);
  ok('without new Sellora\'s backend: products only', !/data-fuct/.test(kh()) && /id="fuPg"/.test(kh()));
  CT.run(`var ASKS = [], CATS = () => [{ id: '1063302', t: 'Cloth Napkins', path: 'Home & Kitchen > Table Linens > Cloth Napkins', n: 20000 }, { id: '1063298', t: 'Table Linens', path: 'Home & Kitchen > Table Linens', n: 0 }]; var dpPost = async (route, q) => { ASKS.push([route, JSON.parse(JSON.stringify(q))]); return { ok: true, cats: CATS() }; }; var onNewBackend = () => true; renderBuilder();`);
  await kt('fuct', '1');
  ok('Categories: nothing is asked by itself', /data-fucask/.test(kh()) && !/id="fuPg"/.test(kh()) && CT.json('ASKS.length') === 0);
  await kt('fucask'); await settle(20);
  CT.run('renderBuilder()');
  ok('asked: Amazon\'s suggestions, with what stands above each', JSON.stringify(CT.json('ASKS')) === JSON.stringify([['ads:cats', { brand: 'SP', asins: ['B0NAPKIN01', 'B0NAPKIN03'] }]]) && /Amazon suggests 2 categories for these products/.test(kb()) && /Home &amp; Kitchen &gt; Table Linens · 20,000 products/.test(kh()), [CT.json('ASKS'), kb().slice(0, 1500)]);
  await kt('fucadd', '1063302');
  await kt('fucadd', '1063302');
  same('added once, at what such targets cost or the default bid', CT.json('fuG(CB.f).cats'), [{ id: '1063302', t: 'Cloth Napkins', path: 'Home & Kitchen > Table Linens > Cloth Napkins', pr: '', p: 0, r: 0, bid: CT.json(`fuBuild().cost.product || 0`) }]);
  const chg = (f, v) => { CT.run(`fuChange({ dataset: { fu: '${f}' }, value: '${v}' }); renderBuilder();`); };
  chg('cpr-0', '<');
  ok('a price is asked for once "Under" is picked: a thing to fill in', CT.json(`fuBuild().points.some(p => p.tone === 'todo' && /needs the price/.test(p.t))`) && /data-fu="cp-0"/.test(kh()));
  chg('cp-0', '20'); chg('crt-0', '3');
  same('…filled in: the row of the file', CT.json(`lnfRows(fuBuild().L).rows.filter(r => r.Entity === 'Product Targeting').map(r => r['Product Targeting Expression'])`), ['category="1063302" price<20 rating>3']);
  await kt('fucadd', '1063302');
  same('the same category once more, for another price', CT.json('fuG(CB.f).cats.map(x => [x.id, x.pr])'), [['1063302', '<'], ['1063302', '']]);
  await kt('fusq', 'ct|0');
  ok('its bid opens like any other', /Cloth Napkins<\/b><small>Category, in/.test(kh()));
  await kt('fued', 'out');
  same('…and takes it out', CT.json('fuG(CB.f).cats.map(x => x.pr)'), ['']);
  ok('kept and read again with it, and copied from a launch', CT.json(`JSON.stringify(fuPack(fuUnpack(JSON.parse(JSON.stringify(fuPack(CB.f)))))) === JSON.stringify(fuPack(CB.f)) && fuCampsOf(fuBuild().L, { used: new Set() })[0].groups[0].cats.length === 1 && fuCampsOf(fuBuild().L, { used: new Set() })[0].groups[0].pt`));
  CT.run(`fuG(CB.f).prods.pop(); CATS = () => { throw new Error('Amazon asked us to slow down. Try again in a minute.'); }; renderBuilder();`);
  ok('other products: the old suggestions are gone', !/Amazon suggests 2/.test(kb()) && /data-fucask/.test(kh()));
  await kt('fucask'); await settle(20);
  CT.run('renderBuilder()');
  ok('Amazon refuses: it says why, and can be asked again', /slow down/.test(kb()) && /Ask again/.test(kb()));
  await kt('fuctx', '0');
  same('taken out by its cross', CT.json('fuG(CB.f).cats'), []);
  // two launches with the same word: Quick holds one, Full does not
  ok('a launch set by hand neither holds nor is held by another', M.json(`[staRlFree({ kind: 'launch', launch: ${JSON.stringify(L0)} }), staRlFree({ kind: 'launch', launch: { v: 1, camps: [] } }), staRlFree({ kind: 'neg' })]`).join() === 'true,false,false');

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
