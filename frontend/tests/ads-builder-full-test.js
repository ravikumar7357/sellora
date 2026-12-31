/* OUR OWN TEST (never touched by the sync): THE CAMPAIGN BUILDER'S FULL WAY (from 31 Dec 2026), without a browser, over the real files and the made-up account of
 * ads-builder-test.js. The form itself: ads-builder-full-page-test.js.
 *   FILE      launch-file.js: the rows of a launch set by hand, kind by kind, each on the campaign and ad group it belongs to; a launch of the four goals writes what it wrote before
 *   FAULTS    what Amazon would refuse, each with its place and in words
 *   TEST      the test file of every kind of row: what is in it, that it is paused, what it is made of
 *   LIST      the review list carries a launch set by hand as one item: its words, its Details, its preview, its search, its hold, seen at Amazon, undone
 *   LAUNCHED  the button of the test file: who sees it, what it makes, what stands there afterwards
 * Nothing is sent anywhere: the store, the backend and the page are stand-ins.
 *   node tests/ads-builder-full-test.js */
'use strict';
const { settle, strip } = require('./ads-today-test.js');
const { page, press, NAP } = require('./ads-builder-test.js');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 900) : '')); } };
const same = (name, a, b) => ok(name, JSON.stringify(a) === JSON.stringify(b), JSON.stringify(a) + ' instead of ' + JSON.stringify(b));

// one campaign by hand with everything in it, and an automatic one
const HAND = `({ v: 2, goal: 'full', pk: '${NAP}', prod: 'Napkins', state: 'enabled', tgt: 0, camps: [
  { n: 'SP_Napkins | Exact  2027', state: 'enabled', start: '2020-01-01', end: sdShift(sdToday(), 40), pf: '123456', bud: 25, auto: false, strat: 'AUTO_FOR_SALES', plc: { top: 50, rest: 0, page: 10 },
    neg: [{ t: 'Paper Napkins', mt: 'negativePhrase' }], negA: ['b0aaaaaaaa'], words: [], skus: [], groups: [
      { n: 'Core', bid: 0.6, skus: ['NAP-1', 'NAP-2'], asins: ['B0NAPKIN01', 'B0NAPKIN02'], words: [{ t: 'cloth napkins', mt: 'exact', bid: 0.8 }, { t: 'cloth napkins', mt: 'phrase', bid: 0.6 }, { t: 'cloth napkins', mt: 'broad', bid: 0.4 }], pages: [], auto: [],
        neg: [{ t: 'plastic', mt: 'negativeExact' }], negA: ['B0BBBBBBBB'] },
      { n: 'Rivals', bid: 0.5, skus: ['NAP-1'], asins: ['B0NAPKIN01'], words: [], pages: [{ a: 'B0RIVAL001', x: false, bid: 0.55 }, { a: 'B0RIVAL001', x: true, bid: 0.35 }], auto: [], neg: [], negA: [] }] },
  { n: 'Napkins auto 2027', state: 'paused', start: '', end: '', pf: '', bud: 10, auto: true, strat: 'MANUAL', plc: {}, neg: [], negA: [], words: [], skus: [], groups: [
      { n: 'All', bid: 0.4, skus: ['NAP-1'], asins: ['B0NAPKIN01'], words: [], pages: [], auto: [{ k: 'close', on: true, bid: 0.5 }, { k: 'loose', on: true, bid: 0.4 }, { k: 'subs', on: false, bid: 0 }, { k: 'comp', on: true, bid: 0.4 }], neg: [], negA: [] }] }] })`;

if (require.main === module) (async () => {
  console.log('== FILE ==');
  const C = await page();
  const rows = C.json(`lnfRows(${HAND}).rows`), of = e => rows.filter(r => r.Entity === e), pick = (l, ks) => l.map(r => ks.map(k => (r[k] === undefined ? '' : r[k])));
  same('the rows, kind by kind, a campaign first and an ad group before what is in it', rows.map(r => r.Entity), ['Campaign', 'Bidding Adjustment', 'Bidding Adjustment', 'Ad Group', 'Product Ad', 'Product Ad', 'Keyword', 'Keyword', 'Keyword', 'Negative Keyword', 'Negative Product Targeting',
    'Ad Group', 'Product Ad', 'Product Targeting', 'Product Targeting', 'Campaign Negative Keyword', 'Campaign Negative Product Targeting', 'Campaign', 'Ad Group', 'Product Ad', 'Product Targeting', 'Product Targeting', 'Product Targeting', 'Product Targeting']);
  ok('all of them new, of Sponsored Products, in columns of the bulk sheet', rows.every(r => r.Operation === 'Create' && r.Product === 'Sponsored Products' && Object.keys(r).every(k => C.json('STA_BULK_COLS').includes(k))));
  const day = n => C.run(`sdShift(sdToday(), ${n})`).replace(/-/g, '');
  same('a campaign: its name as it was typed, its dates (never a day that is over), state, budget, bidding, portfolio', pick(of('Campaign'), ['Campaign Name', 'Start Date', 'End Date', 'State', 'Daily Budget', 'Targeting Type', 'Bidding Strategy', 'Portfolio ID']),
    [['SP_Napkins | Exact 2027', day(1), day(40), 'enabled', 25, 'Manual', 'Dynamic bids - up and down', '123456'], ['Napkins auto 2027', day(1), '', 'paused', 10, 'Auto', 'Fixed bid', '']]);
  same('a placement: its percentage and the campaign\'s bidding, no state; one with 0% has no row', pick(of('Bidding Adjustment'), ['Placement', 'Percentage', 'Bidding Strategy', 'State']), [['Placement Top', 50, 'Dynamic bids - up and down', ''], ['Placement Product Page', 10, 'Dynamic bids - up and down', '']]);
  same('two ad groups, each with its name and default bid', pick(of('Ad Group'), ['Ad Group Name', 'Ad Group Default Bid', 'State']), [['Core', 0.6, 'enabled'], ['Rivals', 0.5, 'enabled'], ['All', 0.4, 'enabled']]);
  const id = r => [r['Campaign ID'], r['Ad Group ID']];
  ok('every row stands on its own campaign and ad group, by a text that is no number', new Set(rows.slice(0, 17).map(r => r['Campaign ID'])).size === 1 && new Set(rows.map(r => r['Ad Group ID']).filter(Boolean)).size === 3 && rows.every(r => /\D/.test(r['Campaign ID']))
    && JSON.stringify(id(of('Keyword')[0])) === JSON.stringify(id(of('Ad Group')[0])) && JSON.stringify(id(of('Product Targeting')[0])) === JSON.stringify(id(of('Ad Group')[1])), rows.map(id));
  same('a keyword in three match types: three rows, three bids', pick(of('Keyword'), ['Keyword Text', 'Match Type', 'Bid']), [['cloth napkins', 'exact', 0.8], ['cloth napkins', 'phrase', 0.6], ['cloth napkins', 'broad', 0.4]]);
  same('a product alone, and with those like it', pick(of('Product Targeting').slice(0, 2), ['Product Targeting Expression', 'Bid']), [['asin="B0RIVAL001"', 0.55], ['asin-expanded="B0RIVAL001"', 0.35]]);
  same('the four automatic groups: each its bid; the one that is off is paused, at the ad group\'s bid', pick(of('Product Targeting').slice(2), ['Product Targeting Expression', 'Bid', 'State']), [['close-match', 0.5, 'enabled'], ['loose-match', 0.4, 'enabled'], ['substitutes', 0.4, 'paused'], ['complements', 0.4, 'enabled']]);
  same('…left out when all four are on at the ad group\'s bid: Amazon makes them itself', C.json(`(L => { L.camps[1].groups[0].auto.forEach(a => { a.on = true; a.bid = 0.4; }); return lnfRows(L).rows.slice(17).map(r => r.Entity); })(${HAND})`), ['Campaign', 'Ad Group', 'Product Ad']);
  same('negatives: of the ad group with its ID, of the whole campaign without one', pick(rows.filter(r => /Negative/.test(r.Entity)), ['Entity', 'Keyword Text', 'Match Type', 'Product Targeting Expression']).map((x, i) => x.concat(!!rows.filter(r => /Negative/.test(r.Entity))[i]['Ad Group ID'])),
    [['Negative Keyword', 'plastic', 'negativeExact', '', true], ['Negative Product Targeting', '', '', 'asin="B0BBBBBBBB"', true], ['Campaign Negative Keyword', 'paper napkins', 'negativePhrase', '', false], ['Campaign Negative Product Targeting', '', '', 'asin="B0AAAAAAAA"', false]]);
  same('a name of digits alone is no number Amazon gave', C.json(`(L => { L.camps[1].n = '2027'; return lnfRows(L).rows.filter(r => r.Entity === 'Campaign').map(r => [r['Campaign ID'], r['Campaign Name']])[1]; })(${HAND})`), ['new 2027', '2027']);
  // a launch of the four goals: what it wrote before, to the letter
  const old = C.json(`lnfRows({ v: 1, goal: 'new', pk: 'P', prod: 'N', state: 'paused', start: '', tgt: 35, camps: [{ n: 'N - Auto', type: 'auto', bud: 10, bid: 0.5, skus: ['S1'], asins: ['A1'], words: [], neg: [{ t: 'cloth napkins', mt: 'negativePhrase' }] },
    { n: 'N - Phrase', type: 'phrase', bud: 10, bid: 0.4, skus: ['S1'], asins: ['A1'], words: [{ t: 'cloth napkins', bid: 0.72 }] }, { n: 'N - Pages', type: 'product', bud: 5, skus: ['S1'], asins: ['A1'], words: [], pages: [{ a: 'b0abcdefgh', bid: 0.31 }, { a: 'b0abcdefgi', bid: 0.29 }] }] }).rows`);
  const b = (n, x) => Object.assign({ Product: 'Sponsored Products', Operation: 'Create', 'Campaign ID': n }, x), g = (n, x) => b(n, Object.assign({ 'Ad Group ID': n + ' - ad group' }, x)), cp = (n, t, bud) => b(n, { Entity: 'Campaign', 'Campaign Name': n, 'Start Date': day(1), 'Targeting Type': t, State: 'paused', 'Daily Budget': bud, 'Bidding Strategy': 'Dynamic bids - down only' });
  const ag = (n, t, bid) => g(n, { Entity: 'Ad Group', 'Ad Group Name': t, State: 'enabled', 'Ad Group Default Bid': bid }), ad = n => g(n, { Entity: 'Product Ad', State: 'enabled', SKU: 'S1' }), pg = (a, bid) => g('N - Pages', { Entity: 'Product Targeting', State: 'enabled', Bid: bid, 'Product Targeting Expression': `asin="${a}"` });
  same('a launch of the four goals writes the very rows it wrote before', old, [cp('N - Auto', 'Auto', 10), ag('N - Auto', 'Auto', 0.5), ad('N - Auto'), b('N - Auto', { Entity: 'Campaign Negative Keyword', State: 'enabled', 'Keyword Text': 'cloth napkins', 'Match Type': 'negativePhrase' }),
    cp('N - Phrase', 'Manual', 10), ag('N - Phrase', 'Phrase', 0.4), ad('N - Phrase'), g('N - Phrase', { Entity: 'Keyword', State: 'enabled', Bid: 0.72, 'Keyword Text': 'cloth napkins', 'Match Type': 'phrase' }),
    cp('N - Pages', 'Manual', 5), ag('N - Pages', 'Product', 0.29), ad('N - Pages'), pg('B0ABCDEFGH', 0.31), pg('B0ABCDEFGI', 0.29)]);

  console.log('== FAULTS ==');
  same('nothing wrong with it', C.json(`lnfFaults(${HAND})`), []);
  const bad = (ch, taken) => C.json(`(L => { (${ch})(L.camps[0], L.camps[0].groups[0], L); return lnfFaults(L, ${taken || 'null'}).map(x => [x.c, x.g, x.f, x.i, x.t]); })(${HAND})`), one = (name, ch, f, re, taken) => { const r = bad(ch, taken); ok(name, r.length === 1 && r[0][2] === f && re.test(r[0][4]), r); };
  one('no name', '(c) => { c.n = "  "; }', 'n', /has no name/);
  one('a name over 128 characters', '(c) => { c.n = "x".repeat(129); }', 'n', /129 characters long. Amazon takes 128/);
  one('two campaigns of one name, however it is written', '(c, g, L) => { L.camps[1].n = "sp_napkins |  EXACT 2027"; }', 'n', /Two campaigns are called/);
  one('a name that is in use', '(c) => { c.n = "Napkins Auto"; }', 'n', /the name of a campaign you have already/, `new Set(['napkins auto'])`);
  one('a budget under $1', '(c) => { c.bud = 0.5; }', 'bud', /at least \$1/);
  one('an end before the start', '(c) => { c.start = sdShift(sdToday(), 50); }', 'end', /ends before it starts/);
  one('a percentage over 900, or with a comma', '(c) => { c.plc.top = 901; }', 'plc', /Top of search takes a whole percentage from 0 to 900/);
  one('no bidding strategy', '(c) => { c.strat = ""; }', 'strat', /no campaign bidding strategy/);
  one('no ad group', '(c) => { c.groups = []; }', 'groups', /has no ad group/);
  one('two ad groups of one name', '(c) => { c.groups[1].n = "core"; }', 'n', /Two ad groups/);
  one('no product to advertise', '(c, g) => { g.skus = []; }', 'skus', /has no product to advertise/);
  one('nothing to target', '(c, g) => { g.words = []; }', 'target', /no keyword and no product to target/);
  one('keywords and products in one ad group', '(c, g) => { g.pages = [{ a: "B0RIVAL002", bid: 1 }]; }', 'target', /mixes keywords and products/);
  // categories: a number, one refinement of the price, the stars
  const cat = x => Object.assign({ id: '1063302', t: 'Cloth Napkins', path: '', pr: '', p: 0, r: 0, bid: 0.5 }, x), cats = (...l) => `(c, g) => { g.words = []; g.cats = ${JSON.stringify(l.map(cat))}; }`;
  same('categories, plain and narrowed: their rows', C.json(`(L => { (${cats({}, { pr: '<', p: 20 }, { pr: '>', p: 9.5, r: 3, bid: 0.7 })})(L.camps[0], L.camps[0].groups[0]); return [lnfFaults(L), lnfRows(L).rows.filter(r => /^category/.test(r['Product Targeting Expression'] || '')).map(r => [r.Entity, r.State, r.Bid, r['Product Targeting Expression']]), lnfKinds(L).includes('product')]; })(${HAND})`),
    [[], [['Product Targeting', 'enabled', 0.5, 'category="1063302"'], ['Product Targeting', 'enabled', 0.5, 'category="1063302" price<20'], ['Product Targeting', 'enabled', 0.7, 'category="1063302" price>9.5 rating>3']], true]);
  one('a category without its number', cats({ id: '' }), 'cats', /"Cloth Napkins" has no number/);
  one('a price that is not filled in', cats({ pr: '<' }), 'cats', /Cloth Napkins needs the price its products are under/);
  one('the same category twice, narrowed alike', cats({ pr: '<', p: 20 }, { pr: '<', p: 20.001 }), 'cats', /Cloth Napkins, under \$20.00 is in "Core" twice/);
  one('a category without a bid', cats({ bid: 0 }), 'cats', /needs a bid of at least/);
  one('a refinement the file does not know', cats({ r: 7 }), 'cats', /narrowed in a way/);
  one('keywords and a category in one ad group', `(c, g) => { g.cats = ${JSON.stringify([cat({})])}; }`, 'target', /mixes keywords and products/);
  ok('…in the review list: its name and what narrows it, found by its name', C.json(`(L => { (${cats({ pr: '>', p: 9.5, r: 1 })})(L.camps[0], L.camps[0].groups[0]); return [lnfListHtml(L), lnfFind(L)]; })(${HAND})`).every((x, i) => (i ? x.includes('Cloth Napkins') : /Cloth Napkins, over \$9\.50, over 1 star \(category\) \$0\.50/.test(x))));
  one('a default bid under $0.02', '(c, g) => { g.bid = 0.01; }', 'bid', /at least \$0.02/);
  one('the same keyword and match type twice', '(c, g) => { g.words.push({ t: "Cloth  napkins", mt: "exact", bid: 1 }); }', 'words', /"cloth napkins" is in "Core" twice as exact/);
  one('a keyword of 11 words', '(c, g) => { g.words[1].t = "a b c d e f g h i j k"; }', 'words', /too long: a keyword takes 10 words/);
  one('a keyword without a bid', '(c, g) => { g.words[2].bid = 0; }', 'words', /needs a bid/);
  one('a negative phrase of five words', '(c, g) => { g.neg[0] = { t: "a b c d e", mt: "negativePhrase" }; }', 'neg', /negative phrase takes 4 words/);
  one('a negative that is there twice, in the whole campaign', '(c) => { c.neg.push(c.neg[0]); }', 'neg', /is there twice/);
  one('a target that is no ASIN', '(c) => { c.groups[1].pages[0].a = "hello"; }', 'pages', /"hello" is not an ASIN/);
  one('all four automatic groups off', '(c, g, L) => { L.camps[1].groups[0].auto.forEach(a => { a.on = false; }); }', 'auto', /all four automatic groups switched off/);
  one('a keyword in an automatic campaign', '(c, g, L) => { L.camps[1].groups[0].words = [{ t: "x", mt: "exact", bid: 1 }]; }', 'target', /takes no keyword/);
  same('each fault says where: campaign, ad group, field, line', bad('(c, g) => { g.words[1].bid = 0; c.groups[1].bid = 0; }').map(x => x.slice(0, 4)), [[0, 0, 'words', 1], [0, 1, 'bid', null]]);
  ok('…and no file is made while one stands, with the first as the reason', /has no name/.test(C.run(`lnfRows((L => { L.camps[0].n = ''; return L; })(${HAND})).skip`)));
  ok('a page from before this change that is still open refuses it too: no word, no size where it looks for them', C.json(`${HAND}.camps.every(c => c.words.length === 0 && c.skus.length === 0)`));

  console.log('== TEST ==');
  const T = C.json(`lndTestOf(cbModel(), 'SP')`), tr = C.json(`lnfRows(lndTestOf(cbModel(), 'SP')).rows`), kinds = [...new Set(tr.map(r => [r.Entity, r['Match Type'] || '', r.Placement || '', (r['Product Targeting Expression'] || '').replace(/=.*/, '')].join('/')))].sort();
  same('one row of every kind that is written', kinds, ['Ad Group///', 'Bidding Adjustment//Placement Product Page/', 'Bidding Adjustment//Placement Rest Of Search/', 'Bidding Adjustment//Placement Top/', 'Campaign Negative Keyword/negativeExact//', 'Campaign Negative Keyword/negativePhrase//', 'Campaign Negative Product Targeting///asin', 'Campaign///',
    'Keyword/broad//', 'Keyword/exact//', 'Keyword/phrase//', 'Negative Keyword/negativeExact//', 'Negative Keyword/negativePhrase//', 'Negative Product Targeting///asin', 'Product Ad///', 'Product Targeting///asin', 'Product Targeting///asin-expanded',
    'Product Targeting///close-match', 'Product Targeting///complements', 'Product Targeting///loose-match', 'Product Targeting///substitutes'].sort());
  same('two campaigns, both paused, $5 a day, up and down and fixed bids, one with an end date', tr.filter(r => r.Entity === 'Campaign').map(r => [r.State, r['Daily Budget'], r['Targeting Type'], r['Bidding Strategy'], !!r['End Date']]), [['paused', 5, 'Manual', 'Dynamic bids - up and down', true], ['paused', 5, 'Auto', 'Fixed bid', false]]);
  same('made of the brand\'s best-selling size, a word that sold for it and has no exact keyword, four other products', [T.camps[0].groups[0].skus, T.camps[0].groups[0].words[0].t, new Set([].concat(T.camps[0].groups[1].pages.map(p => p.a), T.camps[0].negA, T.camps[0].groups[0].negA)).size, JSON.stringify(T.camps).includes('"a":"B0NAPKIN01"')], [['NAP-1'], 'cloth napkins', 4, false]);
  ok('its names say that it is a test', T.camps.every(c => / - Full test - /.test(c.n)) && T.test === true, T.camps.map(c => c.n));
  ok('it can be kept in the shared list: no list inside a list', !/\[\[/.test(JSON.stringify(T)));
  same('nothing to make it of: none', C.json(`[lndTestOf(cbModel(), 'CPC'), lnfTestAll({ sku: 'S', asins: ['B0AAAAAAAA'], word: 'x' })]`), [null, null]);
  same('it takes no word and no page from the builder', C.json(`(() => { const x = lnfItem('SP', lndTestOf(cbModel(), 'SP'), ''); return staRlWords(x); })()`), []);

  console.log('== LIST ==');
  const E = await page();
  E.run(`ST_RL.where = 'fs'; ST_RL.items = [Object.assign(lnfItem('SP', ${HAND}, 'By hand'), { id: 'h1' })]; ST_RL.stamp++;`);
  same('one item, in Amazon\'s names', [E.run('ST_RL.items[0].what'), E.json('lnfSum(ST_RL.items[0].launch)')], ['2 new campaigns · 3 keywords, 2 products, automatic targeting · $35.00 a day', { camps: 2, words: 3, pages: 2, bud: 35, hand: true, auto: 1 }]);
  const det = strip(E.run('lnfListHtml(ST_RL.items[0].launch)'));
  ok('its Details: settings, placements, each ad group with its words, bids and negatives', /Manual targeting · enabled · ends .* in a portfolio · Dynamic bids - up and down · Top of search \+50%, Product pages \+10% · blocked in the whole campaign: Paper Napkins, b0aaaaaaaa/.test(det) && /Core · default bid \$0\.60 · 2 products advertised · cloth napkins \(exact\) \$0\.80/.test(det)
    && /B0RIVAL001 and products like it \$0\.35/.test(det) && /Close match \$0\.50 · Loose match \$0\.40 · Substitutes off/.test(det), det);
  ok('text from people never becomes a tag', !/<img/.test(E.run(`lnfListHtml((L => { L.camps[0].n = '<img src=x>'; L.camps[0].groups[0].n = '<img src=x>'; L.camps[0].groups[0].words[0].t = '<img src=x>'; L.camps[0].neg[0].t = '<img src=x>'; L.camps[0].negA = ['<img src=x>']; return L; })(${HAND}))`)));
  E.run(`ST_RL.view = 'cbuild'; ST_RL.tab = 'open'; ST_RL.items[0].status = 'approved'; ST_RL.stamp++; ST_RL.preview = true; staRlDraw();`);
  const pv = E.els.stRlTable.innerHTML, n = rows.length;
  ok('the preview shows every row of it: a placement with its percentage, a keyword with its ad group', new RegExp(`${n} rows in 1 file`).test(E.els.stRlSub.textContent) && (pv.match(/<tr><td><\/td><td>Ridhi/g) || []).length === n && /Bidding Adjustment<\/td><td>Create<\/td><td>SP_Napkins \| Exact 2027<\/td><td>— \(whole campaign\)<\/td><td>Placement Top<\/td><td><\/td><td class="num">\+50%/.test(pv)
    && /Keyword<\/td><td>Create<\/td><td>SP_Napkins \| Exact 2027<\/td><td>Core<\/td><td>cloth napkins/.test(pv), [E.els.stRlSub.textContent, pv.slice(0, 1500)]);
  same('the list\'s search finds it by an ad group\'s name, a keyword, a target', E.json(`['core', 'cloth nap', 'b0rival001', 'nothing like it'].map(q => { ST_RL.q = q; const r = staRlInView(ST_RL.items[0]); ST_RL.q = ''; return r; })`), [true, true, true, false]);
  ok('the words it gives an exact keyword, and its targets, are taken for the builder\'s other goals', E.json(`[...cbTaken(ST_RL.items).keys()]`).join().includes('SP|clothnapkin') && E.json(`[...cbTaken(ST_RL.items).keys()]`).some(k => /page:.*B0RIVAL001/.test(k)), E.json(`[...cbTaken(ST_RL.items).keys()]`));
  // set by hand: a word that runs elsewhere does not hold it, a name that is taken does
  same('looked at again when its file is made: a keyword that runs elsewhere does not hold it', E.run(`(R => { R.set('clothnapkin', {}); const s = staBulkRow(ST_RL.items[0]).skip || ''; R.delete('clothnapkin'); return s; })(cbRunning(staEnt('SP')))`), '');
  ok('…a name that is in use by now does', /You have a campaign called "Napkins auto 2027" by now/.test(E.run(`(() => { ST.ent.d.SP.cp.zz = ['NAPKINS AUTO 2027', 'PAUSED', 5, '', 0, 0, 0, 'AUTO', '']; Object.keys(STA_ENTX).forEach(k => delete STA_ENTX[k]); const s = staBulkRow(ST_RL.items[0]).skip; delete ST.ent.d.SP.cp.zz; Object.keys(STA_ENTX).forEach(k => delete STA_ENTX[k]); return s; })()`)));
  await E.run('staDownload()');
  await settle();
  same('the file, and its rows kept with the item', [E.json('FILES_OUT')[0].rows.length, E.run('ST_RL.items[0].status'), E.json('ST_RL.items[0].bulkRows.length')], [n, 'exported', n]);
  await E.run(`(() => { ST_RL.items[0].launch.camps.forEach((c, i) => { ST.ent.d.SP.cp['new' + i] = [lnfTyped(c.n), 'ENABLED', c.bud, '', 0, 0, 0, 'MANUAL', '']; }); Object.keys(STA_ENTX).forEach(k => delete STA_ENTX[k]); ST.pf = { d: { SP: { at: new Date().toISOString(), cp: { new0: '123456' }, end: { new0: '', new1: '' } } } }; })(); staRlSeen()`);
  same('done once both campaigns are in Amazon\'s record; the undo pauses them and keeps the portfolio', [E.run('ST_RL.items[0].status'), E.json(`staRowsOf(staUndoRow(ST_RL.items[0])).map(r => [r['Campaign ID'], r.State, r['Portfolio ID'] || ''])`)], ['done', [['new0', 'paused', '123456'], ['new1', 'paused', '']]]);

  console.log('== LAUNCHED ==');
  const P = await page(), body = () => strip(P.els.cbBody.innerHTML), launched = X => X.run(`var RSLS = { d: null }; rslLoad = async () => {}; ST_RL.where = 'fs'; CB.tab = 'launched'; renderBuilder();`);
  launched(P);
  ok('the test file stands under Launched, a button a brand, with what it is for', /Test file for Full/.test(body()) && /two paused campaigns, so nothing runs and nothing is spent/.test(body()) && /data-lndtest="SP"/.test(P.els.cbBody.innerHTML) && /data-lndtest="CPC"/.test(P.els.cbBody.innerHTML), body());
  await press(P, '[data-lndtest]', { lndtest: 'CPC' });
  ok('a brand it can not be made for says so, and makes nothing', P.run('FILES_OUT.length') === 0 && P.run('ST_RL.items.length') === 0);
  await press(P, '[data-lndtest]', { lndtest: 'SP' });
  await settle();
  const F = P.json('FILES_OUT')[0], it = P.json('ST_RL.items[0]');
  same('one press: the file, and one item in the review list, downloaded by this person', [P.run('FILES_OUT.length'), F.tag, F.rows.length === tr.length, it.status, it.launch.test, it.trail.map(t => t.act)], [1, 'test', true, 'exported', true, ['added', 'approved', 'downloaded']]);
  ok('…then what to do with it stands there instead of the button, and Launched lists both campaigns', /Upload it in Ridhi's Ads console/.test(body()) && /Keep Amazon's report/.test(body()) && !/data-lndtest/.test(P.els.cbBody.innerHTML) && (P.els.cbBody.innerHTML.match(/Test file<\/td>/g) || []).length === 2, body());
  same('two people at once, or a press too many: a second file waits for the first', P.run(`CB.busy = 'x'; FILES_OUT.length = 0; lndTestFile('SP'); const r = FILES_OUT.length; CB.busy = ''; r`), 0);
  P.run(`ST_RL.items[0].status = 'done'; ST_RL.stamp++; renderBuilder();`);
  ok('Amazon took it: the section goes', !/Test file for Full/.test(body()), body());
  same('…and the kinds of campaign in it are known to work for the four goals too', P.json(`[...new Set(lnfKinds(ST_RL.items[0].launch))].sort()`), ['auto', 'broad', 'exact', 'phrase', 'product']);
  const G = await page({ me: { admin: false, adsApply: false, email: 'team@example.com' } });
  launched(G);
  await press(G, '[data-lndtest]', { lndtest: 'SP' });
  ok('who may not download sees no button, and a press that comes through makes no file', !/Test file for Full/.test(strip(G.els.cbBody.innerHTML)) && G.run('FILES_OUT.length') === 0);

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });

module.exports = { HAND };
