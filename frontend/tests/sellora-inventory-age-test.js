/* OUR OWN TEST (never touched by the sync): WHAT INVENTORY AGE SAYS FIRST (2 Jan 2027), with the page's own functions, cut out of
 * src/app/inventory/inventory-age.js, and made-up stock:
 *   the sentence has the boxes' figures, and never lets the storage of the whole stock read as the cost of the old units;
 *   the two lines: the units over a year old, and the parent with the most storage cost, each with the address of its own rows;
 *   a product's name: the same order as everywhere, then the stock copy's sub-category, then Amazon's title; every SKU wears its parent's;
 *   the details: what the stock copy knows of a product's SKUs added up, and "not known" (never 0) for what it does not;
 *   nothing to say, nothing said; a product's name is text, never HTML.
 *   node tests/sellora-inventory-age-test.js */
'use strict';
const fs = require('fs'), path = require('path');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra === undefined ? '' : ' — ' + JSON.stringify(extra))); } };
const read = f => fs.readFileSync(path.join(__dirname, '..', 'src', 'app', ...f.split('/')), 'utf8').replace(/\r\n/g, '\n');
const src = read('inventory/inventory-age.js'), kit = read('core/page-kit.js');
const cut = (s, from, to) => { const a = s.indexOf(from), b = s.indexOf(to, a); if (a < 0 || b < 0) throw new Error('not found: ' + from); return s.slice(a, b); };
const code = cut(kit, '\nfunction pkHref(', "\n/* A page's filters held")
  + cut(src, 'const AGED_FROM = 181;', 'let AGE_SORT') + cut(src, '// Parse one column header', '/* ----- Firestore cache ----- */') + cut(src, 'const AGE_YEAR_FROM', "$('ageFocusSeg')")
  + cut(src, '// Shared formatters for this tab.', '// A snapshot older than') + cut(src, 'const AGE_MORE = {};', 'let AGE_KNOWN') + cut(src, '// What to call a parent', 'function renderAgeFirst(') + cut(src, '// The stock copy\'s facts for some SKUs', 'function agePanel(') + cut(src, '// One set of rows added up', '/**\n * Five number boxes');
const COLS = ['inv-age-0-to-90-days', 'inv-age-91-to-180-days', 'inv-age-181-to-330-days', 'inv-age-331-to-365-days', 'inv-age-366-to-455-days', 'inv-age-456-plus-days'];
const TYPED = { SP: { PA: { v: 'Fern Curtain' } } }, CATS = { PD: 'Placemat' }, SIZES = { 'A-C1': 'Red · 18 in' };
const A = new Function('PNAME', 'AUDIT_MANUAL', 'pkAddr', 'pxNameOf', 'pxCatOf', 'pxSize', code + `
  const COLS = ${JSON.stringify(COLS)}, sum = (r, from) => agedColsOf(COLS, from).reduce((t, c) => t + (r.age[c] || 0), 0);
  const stamp = r => Object.assign(r, { _t: sum(r, AGED_FROM), _y: sum(r, AGE_YEAR_FROM), _b: COLS.reduce((t, c) => t + (r.age[c] || 0), 0) });
  return { say: (rows, q) => ageSay(ageTally(rows.map(stamp), COLS), q || ''), list: (rows, pick) => ageFirstList(ageParents(rows, COLS).map(stamp), pick || 'ALL'), parents: rows => ageParents(rows, COLS), look: ageLook, more: AGE_MORE, sum: ageMoreSum, month: ageMonth };`)(
  TYPED, { CPC: { PC: { name: 'Pillow <b>' } } }, t => t, e => (TYPED[e.brand] && TYPED[e.brand][e.parent] || {}).v || '', e => CATS[e.parent] || '', a => SIZES[a] || '');
const sku = (brand, parent, n, ages, storage, avail) => ({ sku: n, asin: 'A-' + n, parent, brand, product: 'Amazon ' + n, available: avail == null ? ages.reduce((a, b) => a + b, 0) : avail, storage,
  age: Object.fromEntries(COLS.map((c, i) => [c, ages[i] || 0])) });
const text = h => h.replace(/<\/h2><p>/, ' | ').replace(/<[^>]+>/g, '');
const STOCK = [sku('SP', 'PA', 'S1', [500, 100, 50, 0, 40, 10], 900.4), sku('SP', 'PA', 'S2', [200, 0, 0, 0, 0, 0], 100), sku('SP', 'PB', 'S3', [60, 0, 20, 0, 0, 0], 12), sku('CPC', 'PC', 'C1', [15, 0, 0, 0, 0, 5], 2000)];

ok('the sentence: the units over six months, their share of what is available, and the storage of all the stock said as such',
  text(A.say(STOCK)) === '125 units have sat at Amazon for over six months. | That is 13% of the 1,000 units there. Storage for all the stock, old and new, is about $3,012 a month. Press a box to see only those products.', text(A.say(STOCK)));
ok('…a search is named, and the words speak of what was found', text(A.say([STOCK[2]], 'PB')) === '“PB”: 20 units have sat at Amazon for over six months. | That is 25% of the 80 units found. Storage for all of these, old and new, is about $12 a month. Press a box to see only those products.', text(A.say([STOCK[2]], 'PB')));
ok('…one unit is one unit, and a small share is not 0%', /^1 unit has sat at Amazon for over six months\. \| That is under 1% of the 501 units there\./.test(text(A.say([sku('SP', 'P', 'x', [500, 0, 1], 0)]))), text(A.say([sku('SP', 'P', 'x', [500, 0, 1], 0)])));
ok('…nothing old: said, with no share; no storage in the report: no storage in the words', text(A.say([sku('SP', 'P', 'x', [12], 0)])) === 'Nothing has sat at Amazon for over six months. | 12 units are there. Press a box to see only those products.', text(A.say([sku('SP', 'P', 'x', [12], 0)])));
ok('…nothing found, or nothing there: no sentence', A.say([]) === '' && A.say([sku('SP', 'P', 'x', [], 0)]) === '');
ok('…what is typed in the search is text, never HTML', !/<img/.test(A.say([STOCK[2]], '<img src=x>')));

const L = A.list(STOCK);
ok('the first line: the units over a year old and how many parents hold them; its address shows them', L.length === 2 && L[0].name === '55 units are over a year old' && L[0].sub === 'In 2 of 3 parents' && L[0].href === '#age?show=year', L[0]);
ok('the second: the parent with the most storage cost, not the SKU with the most, and its address', L[1].name === 'Pillow <b> costs the most storage' && L[1].v === '$2,000 a month' && L[1].href === '#age?q=PC' && L[1].open === 'PC|CPC', L[1]);
const S = A.list(STOCK.filter(r => r.brand === 'SP'), 'SP');
ok('…one brand on screen: its own lines, its name by hand, its SKUs added up, and the brand in the address', S[0].href === '#age?brand=SP&show=year' && S[1].name === 'Fern Curtain costs the most storage' && S[1].v === '$1,000 a month' && S[1].sub === '900 units at Amazon in 2 SKUs, 100 of them over six months old' && S[1].href === '#age?brand=SP&q=PA', S);
ok('…nothing over a year and no storage in the report: no line', A.list([sku('SP', 'P', 'x', [12, 3, 4], 0)]).length === 0);
ok('a SKU with no parent stands as its own', A.parents([sku('SP', '', 'x', [1], 0)])[0].parent === 'A-x');

const nameOf = r => A.parents([r])[0].name;
ok('a name typed by hand or Listing Health\'s comes first, then a parent added by hand, then the category', nameOf(sku('SP', 'PA', 'S1', [1], 0)) === 'Fern Curtain' && nameOf(sku('CPC', 'PC', 'C1', [1], 0)) === 'Pillow <b>' && nameOf(sku('SP', 'PD', 'S9', [1], 0)) === 'Placemat');
ok('…none of them: Amazon\'s title', nameOf(sku('SP', 'PX', 'S8', [1], 0)) === 'Amazon S8');
A.more.SP = { v: { S8: { s: 'Ruffle Runner', c: 'Blue', z: '72 in' }, S7: { z: '90 in' } } };
ok('…and the sub-category of Sellora\'s stock copy before that, once it is in', nameOf(sku('SP', 'PX', 'S8', [1], 0)) === 'Ruffle Runner');
const two = A.parents([sku('SP', 'PX', 'S7', [1], 0), sku('SP', 'PX', 'S8', [1], 0)])[0];
ok('every SKU wears its parent\'s name; its title stays as Amazon gives it', two.kids.every(k => k.name === 'Ruffle Runner') && two.kids[0].product === 'Amazon S7');
ok('a SKU\'s colour and size: the stock copy\'s, else the photo list\'s, else nothing', A.look(two.kids[1]) === 'Blue · 72 in' && A.look(two.kids[0]) === '90 in' && A.look(sku('CPC', 'PC', 'C1', [1], 0)) === 'Red · 18 in' && A.look(sku('SP', 'P', 'zz', [1], 0)) === '');

A.more.SP = { on: { unsellable: true, awd: true, months: true }, v: { S7: { u: 2, w: [5, 1], r: { '2020-01': 9, '2099-03': 40 } }, S8: { u: 1, r: { '2099-03': 10, '2099-05': 4 } } } };
ok('the details add up a product\'s SKUs; a month that is past is not on its way', JSON.stringify(A.sum(two.kids)) === JSON.stringify({ u: 3, in: 5, to: 1, r: { '2099-03': 50, '2099-05': 4 } }), A.sum(two.kids));
A.more.SP.on = { unsellable: true, awd: false, months: false };
ok('…what the copy does not have is not known; the same when there is no copy', JSON.stringify(A.sum(two.kids)) === JSON.stringify({ u: 3, in: null, to: null, r: null }) && JSON.stringify(A.sum([sku('CPC', 'PC', 'C1', [1], 0)])) === JSON.stringify({ u: null, in: null, to: null, r: null }));
ok('a month in words', A.month('2099-03') === 'Mar 2099', A.month('2099-03'));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
