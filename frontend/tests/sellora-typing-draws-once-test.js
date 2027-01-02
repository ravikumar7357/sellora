/* TYPING A NAME DRAWS THE TABLE ONCE (2 Jan 2027).   node tests/sellora-typing-draws-once-test.js
 * Parent Performance's search box (sales/parent-listing-review.js) and the ASIN box of its change log (sales/plr-chlog.js) drew their table
 * again at every key: eight times for "PC00003X", each over every product. Now once, a quarter of a second after the last key. The lists
 * beside them (the type, the category, the brand …) still answer at once. */
const fs = require('fs'), path = require('path'), vm = require('vm');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('  PASS ' + n); } else { fail++; console.log('  FAIL ' + n + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const eq = (n, got, want) => ok(n, JSON.stringify(got) === JSON.stringify(want), { got, want });
const read = f => fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'sales', f), 'utf8').replace(/\r\n/g, '\n');

// a clock that moves only when told to
function clock() {
  const c = { now: 0, n: 0, q: new Map() };
  c.setTimeout = (fn, ms) => { c.q.set(++c.n, { at: c.now + (ms || 0), fn }); return c.n; };
  c.clearTimeout = id => { c.q.delete(id); };
  c.pass = ms => { c.now += ms; [...c.q].filter(([, x]) => x.at <= c.now).sort((a, b) => a[1].at - b[1].at).forEach(([id, x]) => { c.q.delete(id); x.fn(); }); };
  return c;
}
const box = type => { const on = []; return { type, value: '', dataset: {}, addEventListener: (t, fn) => { if (t === 'input') on.push(fn); }, type_(text, each) { [...text].forEach(ch => { this.value += ch; on.forEach(f => f({ target: this })); each(); }); } }; };

console.log('== 1. Parent Performance: the search box ==');
{
  const src = read('parent-listing-review.js'), a = src.indexOf('let PLR_TYPE_T'), b = src.indexOf("  if (typeof plwWire === 'function') plwWire();");
  const c = clock(), els = { plType: box('select-one'), plCat: box('select-one'), plFilter: box('search') }, drawn = [];
  const ctx = vm.createContext({ setTimeout: c.setTimeout, clearTimeout: c.clearTimeout, $: id => els[id] || null, PLR: { ready: true }, renderPlaudit: () => drawn.push(els.plFilter.value) });
  vm.runInContext(src.slice(a, b) + '}\nplrWire();', ctx);
  els.plFilter.type_('PC00003X', () => c.pass(80));
  eq('eight keys, one after the other: nothing is drawn while typing', drawn, []);
  c.pass(250);
  eq('…then once, for the whole name', drawn, ['PC00003X']);
  c.pass(5000);
  eq('…and not again', drawn.length, 1);
  els.plCat.type_('x', () => {});
  eq('a category picked: at once', drawn.length, 2);
  els.plFilter.type_('Y', () => {});
  els.plType.type_('x', () => {});
  eq('a list picked before the quarter second is over: drawn with the name as typed', drawn.slice(2), ['PC00003XY']);
  c.pass(1000);
  eq('…and the waiting redraw is dropped', drawn.length, 3);
  ctx.PLR.ready = false;
  els.plFilter.type_('Z', () => {});
  c.pass(1000);
  eq('before the figures are in, nothing is drawn', drawn.length, 3);
}

console.log('== 2. the change log: the ASIN box ==');
{
  const src = read('plr-chlog.js'), c = clock(), on = {};
  let drawn = 0;
  const list = { set innerHTML(v) { drawn++; this.html = v; }, get innerHTML() { return this.html; } };
  const panel = { hidden: false, querySelector: s => (s === '.chl-b' ? list : null) };
  const base = { console, setTimeout: c.setTimeout, clearTimeout: c.clearTimeout, $: id => (id === 'plChlog' ? panel : null), document: { addEventListener: (t, fn) => { (on[t] = on[t] || []).push(fn); } }, ME: { email: 'x' } };
  const ctx = vm.createContext(base);
  vm.runInContext(src + '\n;globalThis.CHL_ = CHL;', ctx);
  const K = vm.runInContext('CHL_', ctx);
  Object.assign(K, { state: 'ready', edit: null, rows: [] });
  const asin = { type: 'search', value: '', dataset: { chlF: 'asin' }, closest: () => asin }, brand = { type: 'select-one', value: 'SP', dataset: { chlF: 'b' }, closest: () => brand };
  const input = el => on.input.forEach(f => f({ target: el }));
  [...'B0SAGE0001'].forEach(ch => { asin.value += ch; input(asin); c.pass(80); });
  eq('ten keys: the filter follows, the list waits', [K.f.asin, drawn], ['B0SAGE0001', 0]);
  c.pass(250);
  eq('…then the list is drawn once', [drawn, /No changes match the filters/.test(list.html)], [1, true]);
  input(brand);
  eq('a brand picked: at once', drawn, 2);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
