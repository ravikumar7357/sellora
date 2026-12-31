/* OUR OWN TEST (never touched by the sync): THE CAMPAIGN BUILDER'S FULL WAY, its form (from 31 Dec 2026), without a browser, over the real files and the made-up account of
 * ads-builder-test.js. Its file: ads-builder-full-test.js. The same page in a real browser: sellora-ads-builder-full-chrome-test.js.
 *   FORM      full-calc.js: a build by hand, its launch, the bids, the most a click can cost, what is said about it, kept and read again
 *   PAGE      full.js: products, keywords, bids, settings, checks, the copy this browser keeps, drafts, the question when one is open already, review, file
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
  same('the parts, in Amazon\'s names and order', heads(), ['1 Settings', '2 Ad group and products', '3 Keyword targeting', '4 Campaign bidding strategy']);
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
  // two launches with the same word: Quick holds one, Full does not
  ok('a launch set by hand neither holds nor is held by another', M.json(`[staRlFree({ kind: 'launch', launch: ${JSON.stringify(L0)} }), staRlFree({ kind: 'launch', launch: { v: 1, camps: [] } }), staRlFree({ kind: 'neg' })]`).join() === 'true,false,false');

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
