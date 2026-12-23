/* OUR OWN TEST (never touched by the sync): THE WAYS INTO THE CAMPAIGN BUILDER (PR 22, 23 Dec 2026), ads/builder-links.js without a browser, over the real files
 * and the made-up account of ads-builder-test.js. The same with real clicks: sellora-ads-builder-links-chrome-test.js, sellora-ads-builder-open-chrome-test.js.
 *   ADDRESS   what a link says is what is read from it again: odd characters, many words, twice the same, nonsense
 *   OFFERED   a word has a link exactly when the builder calls it ready and the product passes its stock and listing checks
 *   ARRIVES   the words that are ready, the others with the builder's own reason; the other brand's; a product not known yet
 *   IN THE WAY  what counts as a build of a person: begun by hand, changed, a draft; what does not
 * Nothing is sent anywhere: the store, the backend and the page are stand-ins.
 *   node tests/ads-builder-links-test.js */
'use strict';
const { settle, strip } = require('./ads-today-test.js');
const { page, NAP, TC, PC } = require('./ads-builder-test.js');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 900) : '')); } };
const same = (name, a, b) => ok(name, JSON.stringify(a) === JSON.stringify(b), JSON.stringify(a) + ' instead of ' + JSON.stringify(b));
const J = JSON.stringify;

(async () => {
  const C = await page({});
  C.run(`location.hash = '#cbuild'; TAB_NOW = 'cbuild';`);
  // the address of a link, opened: what is read from it (cblRead), as the page itself does it (cbFromHash)
  const read = href => C.json(`(() => { location.hash = ${J(href)}; cbFromHash(true); const L = CB.link; CB.link = null; return L; })()`);
  const go = href => C.run(`location.hash = ${J(href)}; cbFromHash(true); cblIn(true); renderBuilder();`);
  const B = () => C.json(`(() => { const B = CB.b, X = B ? cbBuild(cbModel()) : null; return { key: B && B.key, goal: B && B.goal, words: X && X.words.map(w => w.t).sort(), ask: !!CB.ask, note: ${'`${((B && B.note) || CB.note || {}).text || \'\'}`'}, miss: ((B && B.note) || CB.note || {}).miss || [], sel: [...CB.sel], tab: CB.tab, total: B && B.total }; })()`);
  const href = o => C.run(`cblHref(${J(o)})`);

  console.log('== THE ADDRESS ==');
  const odd = ['napkins 20" x 20" (12)', 'b&w napkins + rings', 'été coton', '100% cotton', "women's day", 'a/b = c?d#e', 'x|y | z', '<b>bold</b>', '  two   spaces ', 'नैपकिन', '餐巾'];
  let L = read(href({ from: 'st', key: 'SP|' + NAP, words: odd.map(t => ({ brand: 'SP', t })) }));
  same('odd characters come back letter for letter (runs of blanks as one)', L.words.map(w => w.t), odd.map(t => t.replace(/\s+/g, ' ').trim()));
  same('…with the product, the goal and the page it came from', [L.key, L.goal, L.from, L.d, L.sizes], ['SP|' + NAP, 'best', 'st', '', []]);
  L = read(href({ from: 'invguard', goal: 'new', key: 'SP|' + TC, sizes: ['B0TCLOTH01', 'B0TCLOTH02'] }));
  same('New product with two sizes', [L.key, L.goal, L.sizes, L.words, L.from], ['SP|' + TC, 'new', ['B0TCLOTH01', 'B0TCLOTH02'], [], 'invguard']);
  same('the days: only when they are not the 30 of the page', [/win=/.test(href({ from: 'st', key: 'SP|' + NAP, win: '30' })), /win=7/.test(href({ from: 'st', key: 'SP|' + NAP, win: '7' }))], [false, true]);
  L = read('#cbuild?tab=build&p=SP%7C' + NAP + '&w=' + encodeURIComponent('SP|Cloth Napkins\nSP|cloth napkin\nCPC|cloth napkins\nSP|cloth  napkins'));
  same('the same word twice is one (as the builder counts words), another brand\'s is its own', L.words.map(w => [w.b, w.t]), [['SP', 'Cloth Napkins'], ['CPC', 'cloth napkins']]);
  L = read('#cbuild?tab=build&p=SP%7C' + NAP + '&w=' + encodeURIComponent(Array.from({ length: 5000 }, (x, i) => 'SP|word ' + i).join('\n')));
  same('an address with 5,000 words: the first 1,000, no more', L.words.length, 1000);
  same('nonsense: no product, no words, a page nobody knows', [read('#cbuild?tab=build&p=XX%7Cabc&w=hello&s=1,2&from=toString'), read('#cbuild?tab=build'), read('#cbuild?w=%0A%0A'), read('#cbuild?tab=launched&p=SP%7C' + NAP)], [null, null, null, null]);
  L = read('#cbuild?tab=build&p=sp%7Cb0napparnt&s=b0napkin01,xx,B0NAPKIN01&from=__proto__');
  same('small letters in a product, a size twice, a page nobody knows', [L.key, L.sizes, L.from], ['SP|' + NAP, ['B0NAPKIN01'], '']);

  console.log('== WHO IS OFFERED WHAT ==');
  // every search term of Search Term Analysis, against the builder's own list
  const R = C.json(`(() => { STM = null; staModel('ALL', '30'); const M = cbModel(); return STM.rows.filter(r => r.type === 'term').map(r => { const w = M.byKey.get(r.brand + '|' + (r.tk || r.tl)); return { t: r.term, b: r.brand, next: r.next || '', st: r.status || '', html: cblRow(r), ready: !!w && !w.why, pk: w && w.pk, why: w && w.why }; }); })()`);
  const link = x => /data-cbl="1"/.test(x.html), cut = x => /^(neg|reduce|pause|iso|word)$/.test(x.next);
  ok('a link exactly for the words the builder calls ready (and that this page does not cut back)', R.length > 15 && R.every(x => link(x) === (x.ready && !cut(x))), R.filter(x => link(x) !== (x.ready && !cut(x))));
  ok('…some of each', R.some(link) && R.some(x => !x.ready && !x.html));
  ok('…each with its own word, product and brand', R.filter(link).every(x => { const h = /href="([^"]+)"/.exec(x.html)[1].replace(/&amp;/g, '&'), q = new URLSearchParams(h.split('?')[1]); return q.get('p') === x.b + '|' + x.pk && q.get('w').startsWith(x.b + '|') && q.get('from') === 'st'; }));
  same('the words the builder has are the words the links judge by, one by one', C.json(`(() => { const F = cblFacts(STM); return cbModel().words.filter(w => { const x = cblWord(F, w.k); return !x || x.why !== w.why || x.pk !== w.pk || x.o !== w.o || x.bid !== w.bid; }).map(w => w.t); })()`), []);
  same('a word in the review list already: none', C.run(`(() => { const r = STM.rows.find(x => x.term === 'cotton napkins'); return cblRow(Object.assign({}, r, { status: 'In review' })); })()`), '');
  const low = await page({ stock: { 'NAP-1': 100, 'NAP-2': 100, 'NAP-3': 10, 'NAP-4': 10, 'NAP-5': 10 } });
  const lowHtml = low.run(`(() => { STM = null; staModel('ALL', '30'); return cblRow(STM.rows.find(x => x.term === 'cotton napkins')); })()`);
  ok('short of stock: no link, the reason in its place', !/href=/.test(lowHtml) && /No new campaign: low stock/.test(strip(lowHtml)) && /under 30 days of stock/.test(lowHtml), lowHtml);
  const fc = await page({ stock: { 'NAP-1': 100, 'NAP-2': 100, 'NAP-3': 10, 'NAP-4': 10, 'NAP-5': 10 } });
  fc.run(`CP.rsv = { SP: { 'NAP-1': [900, 0], 'NAP-2': [600, 0] } };`);
  ok('…the same with 900 units on their way between Amazon\'s warehouses: a link', /href=/.test(fc.run(`(() => { STM = null; staModel('ALL', '30'); return cblRow(STM.rows.find(x => x.term === 'cotton napkins')); })()`)));
  same('…and the builder\'s own check counts them too', fc.json(`(() => { cbStart('SP|${NAP}'); return cbBuild(cbModel()).checks[0].ok; })()`), true);
  // Product Performance's line: its ads at the target exactly are not over it ($280 on $2,000 comes out a hair over 14 in the computer), a cent more are
  const line = sp => C.run(`(() => { const S = cbSta('30'), F = cblFacts(S), a = [S.tgAll, F.tgt]; CBL.asked = true; S.tgAll = [{ brand: 'SP', ai: { pk: '${NAP}' }, sp: ${sp}, s: 2000 }]; F.tgt = () => 14; try { return cblProductIn({ key: '${NAP}', asins: ['B0NAPKIN01'], brand: 'SP' }); } finally { [S.tgAll, F.tgt] = a; } })()`);
  same('ads at their target exactly: nothing about over the target; at $290 it says so', [/ready for/.test(line(280)), /over the target/.test(line(280)), /over the target in these 30 days: ACoS 14\.5%, target 14%/.test(line(290))], [true, false, true]);
  // the builder's own words the same way, to a tenth of a percent, as every page shows and judges it (atgIs)
  same('a word at 280 of 2,000 or at 14.04% with a target of 14%: ready; at 14.06%: over it', C.json(`[280 / 2000 * 100, 14.04, 14.06].map(acos => cbWhy({ box: 'find', o: 5, c: 20, t: 'cotton napkins', acos }, 14))`), ['', '', 'acos']);
  same('…and in the list: on its target, in its colour', C.json(`cbWords({ rows: [{ brand: 'SP', term: 'cotton napkins', tl: 'cotton napkins', tk: 'cotton napkin', mt: 'BROAD', o: 5, c: 20, sp: 280, s: 2000, ai: { pk: '${NAP}', asins: [], types: new Set() } }], running: { SP: new Set() }, taken: new Map(), days: { SP: 30 }, tgt: () => 14, stale: {} }).map(w => [w.acos, w.why])`), [[14, '']]);
  // unit costs: a product's own target may be looser than its brand's. The builder takes the word, and the link says that it is over the brand's
  const uc = await page({});
  const own = uc.json(`(() => { ADSX.lines = a => ({ perDay: 5, tgt: 90, be: 95 }); STS.where = 'fs'; STS.SP = Object.assign({}, STA_SET_DEF.SP, { fallbackTgt: 1, fallbackBe: 40 }); STS.stamp = (STS.stamp || 0) + 1; STM = null; CB.m = null; delete CB_STM['30'];
    staModel('ALL', '30'); const h = STM.rows.filter(r => r.brand === 'SP').map(cblRow).filter(x => /href=/.test(x)); CBL.asked = true; cbSta('30'); return [h.length, h.every(x => /Over [^<]*.s 1%/.test(x.replace(/&#39;/g, '_')) && /within this product.s own target of 90%, over [^<]*.s 1%/.test(x.replace(/&#39;/g, '_'))), cblProductIn({ key: '${NAP}', asins: ['B0NAPKIN01'], brand: 'SP' })]; })()`);
  ok('unit costs, a product target looser than the brand\'s: every link says that its word is over the brand\'s, and so does Product Performance', own[0] > 0 && own[1] && /within this product's own target of 90%, over [^<]*'s 1%\./.test(own[2]), own);
  same('its start bid: up 20%, but never raised over the brand\'s own target; at or over that, today\'s cost a click; a target typed by hand is gone by', C.json(`[[10, 20], [18, 20], [21.8, 20], [31, 20], [21.8, 0]].map(([acos, roof]) => cbBid({ cpc: 1, acos }, cbLift(acos, 32, roof)))`), [1.2, 1.11, 1, 1, 1.2]);
  same('…in the list and in the build the same', uc.json(`(() => { cbStart('SP|${NAP}'); const M = cbModel(), X = cbBuild(M), up = X.words.filter(w => cbBid(w, w.lift) > cbCents(w.cpc)).length, b = X.camps.flatMap(c => c.words).every(x => x.bid === cbBid(x.w, x.w.lift)); CB.b.tgt = 90; const free = cbBuild(cbModel()).camps.flatMap(c => c.words).filter(x => x.bid > cbCents(x.w.cpc)).length; return [X.words.length > 0, up, b, free > 0]; })()`), [true, 0, true, true]);
  const old = await page({ stockAge: 9 });
  const oldHtml = old.run(`(() => { STM = null; staModel('ALL', '30'); return cblRow(STM.rows.find(x => x.term === 'cotton napkins')); })()`);
  ok('stock read 9 days ago: the link says that the stock is not known', /href=/.test(oldHtml) && /Stock not known/.test(strip(oldHtml)), oldHtml);
  const off = await page({ stock: { 'NAP-3': 900 }, st: { 'NAP-1': 'DISCOVERABLE', 'NAP-2': 'DISCOVERABLE', 'NAP-3': 'DISCOVERABLE', 'NAP-4': 'DISCOVERABLE', 'NAP-5': 'DISCOVERABLE' } });
  ok('no size for sale: no link, and it says so', /No new campaign: not for sale/.test(strip(off.run(`(() => { STM = null; staModel('ALL', '30'); return cblRow(STM.rows.find(x => x.term === 'cotton napkins')); })()`))));
  same('an account that may not open the builder: nothing, on all three pages', C.json(`(() => { const f = TAB_OK; TAB_OK = t => t !== 'cbuild'; const out = [STM.rows.map(cblRow).join(''), cblSel(STM.rows), cblProduct({ key: '${NAP}', asins: ['B0NAPKIN01'], brand: 'SP' }), cblStock({ b: 'SP', p: { asin: 'B0TCLOTH01', ads: [] }, rows: [], block: '' })]; TAB_OK = f; return out; })()`), ['', '', '', '']);
  same('a link that cannot be worked out is left out, and the page is drawn', C.run(`(() => { const e = console.error; console.error = () => {}; const t = cblTry(() => { throw new Error('x'); }); console.error = e; return t; })()`), '');
  const sel = C.run(`cblSel(STM.rows)`);
  ok('all rows ticked: the ready words of three products, for the Words tab', /Build with 7 words/.test(strip(sel)) && !/[?&;]p=/.test(sel), sel);

  console.log('== WHAT ARRIVES ==');
  C.run(`CB.b = null; CB.ask = null;`);
  go(href({ from: 'st', key: 'SP|' + NAP, words: [{ brand: 'SP', t: 'cotton napkins' }] }));
  let b = B();
  same('one word: a build of its product with that word alone', [b.key, b.words, b.miss, b.ask], ['SP|' + NAP, ['cotton napkins'], [], false]);
  same('…the address keeps the word and drops where it came from', C.json(`(q => [q.p, q.w, q.from || ''])(cbQuery())`), ['SP|' + NAP, 'SP|cotton napkins', '']);
  go(href({ from: 'ppcn', key: 'CPC|' + PC }));
  b = B();
  same('a product alone: all its ready words; the build a link opened makes room', [b.key, b.words, b.ask], ['CPC|' + PC, ['pillow covers'], false]);
  go(href({ from: 'st', key: 'SP|' + NAP, words: ['cloth napkins', 'red napkins', 'paper napkins', 'napkins', 'square tablecloth', 'unheard of'].map(t => ({ brand: 'SP', t })).concat({ brand: 'CPC', t: 'pillow covers' }) }));
  b = B();
  same('only the ready words of that product come along', b.words, ['cloth napkins']);
  same('…the others each with a reason', b.miss.map(m => m[0]), ['red napkins', 'paper napkins', 'napkins', 'square tablecloth', 'unheard of', 'pillow covers']);
  ok('…the builder\'s own words for it', b.miss.every(m => m[1] && /\.$/.test(m[1])) && /ACoS/.test(b.miss[0][1]) && /exact keyword/.test(b.miss[2][1]) && /other brand/.test(b.miss[5][1]), b.miss);
  C.run(`CB.b = null; CB.sel = new Set(['SP|${C.run(`staWordKey('dinner napkins')`)}']);`);
  go(href({ from: 'st', words: [{ brand: 'SP', t: 'cotton napkins' }, { brand: 'CPC', t: 'pillow covers' }, { brand: 'SP', t: 'red napkins' }] }));
  b = B();
  ok('words of several products: ticked on the Words tab, the old ticks named', b.tab === 'words' && b.sel.length === 2 && b.miss.length === 1 && C.run('CB.note.more').startsWith('The 1 word you had picked before is not picked any more.'), b);
  C.run(`adBrands0 = adBrands; adBrands = () => ['SP']; CB.b = null; CB.m = null; Object.keys(CB_STM).forEach(k => delete CB_STM[k]);`);
  go(href({ from: 'ppcn', key: 'CPC|' + PC }));
  same('a product of a brand the account does not see: nothing opens', B().key, null);
  C.run(`adBrands = adBrands0; CB.m = null; Object.keys(CB_STM).forEach(k => delete CB_STM[k]);`);

  console.log('== IN THE WAY ==');
  const O = href({ from: 'ppcn', key: 'CPC|' + PC }), asks = () => B().ask, clear = () => C.run(`CB.ask = null; CB.b = null; CB.done = null;`), open = () => { clear(); go(href({ from: 'st', key: 'SP|' + NAP, words: [{ brand: 'SP', t: 'cotton napkins' }] })); };
  for (const [t, code] of [['a word taken out', `CB.b.drop.add(cbModel().words.find(w => w.t === 'cotton napkins').k)`], ['a word put in', `CB.b.force.add('SP|x')`], ['a bid', `CB.b.bids.x = 1`], ['a budget', `CB.b.buds.x = 9`], ['the total', `CB.b.total = 9`], ['the target ACoS', `CB.b.tgt = 20`],
    ['the name', `CB.b.prod = 'My napkins'`], ['the sizes', `CB.b.sizes = new Set(['B0NAPKIN02'])`], ['a word typed', `CB.b.typed.push('x')`], ['"start at once"', `CB.b.state = 'enabled'`]]) {
    open(); C.run(code); go(O);
    ok(`${t} changed: it asks, and nothing is replaced`, asks() && B().key === 'SP|' + NAP);
  }
  open(); C.run(`CB.b.sz = true; CB.b.left = 'you'; cbOpened(CB.b).add('x');`); go(O);
  ok('a list only opened to look at it: no question', !asks() && B().key === 'CPC|' + PC);
  const win = () => C.run('CB.win');
  open(); C.run('CB.b.total = 9;'); go(href({ from: 'st', key: 'CPC|' + PC, win: '7' }));
  same('a link that counts 7 days, a changed build that counts 30: it asks, and the build keeps its 30', [asks(), win()], [true, '30']);
  C.run(`cblAnswer('keep');`); await settle(20);
  same('…Keep mine: still 30', [win(), B().key, B().total], ['30', 'SP|' + NAP, 9]);
  go(href({ from: 'st', key: 'CPC|' + PC, win: '7' })); C.run(`cblAnswer('open');`); await settle(20);
  same('…Open it: the 7 of the link', [win(), B().key], ['7', 'CPC|' + PC]);
  open(); go(href({ from: 'st', key: 'SP|' + NAP, win: '7', words: [{ brand: 'SP', t: 'cotton napkins' }] }));
  same('the same link with other days, the build untouched: built again with those', [asks(), win(), B().key], [false, '7', 'SP|' + NAP]);
  C.run(`CB.win = '30';`); open();
  go('#cbuild?tab=build&p=SP%7C' + NAP + '&w=SP%7Ccotton+napkins');
  ok('its own address again (Back, Forward): no question', !asks() && B().words.length === 1);
  go('#cbuild?tab=build&p=SP%7C' + NAP + '&w=SP%7Cdinner+napkins');
  ok('an address somebody copied, with another word of the same product: it asks', asks() && B().words.length === 1);
  clear(); C.run(`cbStart('SP|${NAP}');`); go(O);
  ok('a build begun by hand: it asks', asks() && B().key === 'SP|' + NAP);
  C.run(`cblAnswer('keep');`); await settle(20);
  ok('Keep mine', !asks() && B().key === 'SP|' + NAP);
  go(O); C.run(`cblAnswer('open');`); await settle(20);
  ok('Open it', !asks() && B().key === 'CPC|' + PC);
  open(); go(href({ from: 'st', key: 'SP|' + NAP, words: [{ brand: 'SP', t: 'dinner napkins' }, { brand: 'SP', t: 'red napkins' }] }));
  ok('two links with words of one product: it asks', asks());
  C.run(`cblAnswer('add');`); await settle(20);
  b = B();
  same('Add: the ready one joins, the other says why not', [b.words, b.miss.map(m => m[0]), b.ask], [['cotton napkins', 'dinner napkins'], ['red napkins'], false]);
  go(O);
  ok('…now it is a person\'s build: the next link asks', asks());
  C.run(`cblAnswer('save');`); await settle(120);
  b = B();
  const D = C.json(`ST_RL.items.filter(x => x.status === 'draft').map(x => [x.launch.pk, x.launch.camps.flatMap(c => c.words.map(w => w.t)).sort()])`);
  same('Save mine: a draft with both words, then the link\'s build', [D, b.key, b.ask], [[[NAP, ['cotton napkins', 'dinner napkins']]], 'CPC|' + PC, false]);
  C.run(`cbDraftOpen(ST_RL.items.find(x => x.status === 'draft'));`); go(O);
  ok('a saved draft on screen: it asks, though nothing changed', asks() && C.run('CB.b.id') !== '');
  C.run(`cblAnswer('open');`); await settle(20);
  same('…opened: the draft is as it was', [B().key, C.json(`ST_RL.items.filter(x => x.status === 'draft').length`)], ['CPC|' + PC, 1]);
  C.run(`cbDraftOpen(ST_RL.items.find(x => x.status === 'draft')); CB.b.total = 77; staRlSave0 = staRlMove; staRlMove = async () => 'the save failed';`); go(O);
  C.run(`cblAnswer('save');`); await settle(120);
  ok('a save that fails: the build stays, the question too', asks() && B().total === 77 && B().key === 'SP|' + NAP);
  C.run(`staRlMove = staRlSave0; CB.busy = 'file'; CB.ask = null;`); go(O);
  ok('while a file is being made: the link waits, nothing is touched', !asks() && B().total === 77 && !!C.run('!!CB.link'));
  C.run(`CB.busy = ''; cblIn(); renderBuilder();`);
  ok('…then it asks', asks() && B().total === 77);

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
