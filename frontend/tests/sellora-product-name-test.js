/* OUR OWN TEST (never touched by the sync): ONE RULE FOR A PRODUCT'S NAME AND PHOTO (2 Jan 2027, core/product.js), over the real file, without a browser.
 * What it checks: a sub-category is the name typed by hand, else Amazon's name for the parent without the brand, the size and the filler; the category is the
 * type most of its ASINs have; a page starts on the sub-category and can ask for the category; Product Performance keeps opening on its category; the photo is
 * the product's own or a lettered tile, and a name cannot bring markup in; the file stands in the page before every page that calls it.
 *   node tests/sellora-product-name-test.js */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + JSON.stringify(extra).slice(0, 600) : '')); } };
const eq = (name, got, want) => ok(name, JSON.stringify(got) === JSON.stringify(want), { got, want });
const APP = path.join(__dirname, '..', 'src', 'app'), SRC = f => fs.readFileSync(path.join(APP, f), 'utf8');

const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const kept = {};
const C = vm.createContext({ console, pxEsc: esc, imThumb: u => u + '?small', TAB_NOW: '', ME: { admin: false, tabs: [] }, adBrands: () => ['SP', 'CPC'], adsSettled: async () => {}, lmEnsure: async () => {}, lmSettled: async () => {},
  localStorage: { getItem: k => (k in kept ? kept[k] : null), setItem: (k, v) => { kept[k] = String(v); } },
  PNAME: { SP: { P1: { v: 'Round Tablecloth' } }, CPC: { P9: { v: 'Ruffle Pillow Cover' } } },
  HEALTH: { SP: { parentNames: { P1: 'RIDHI Something else', P2: 'RIDHI Hand Block Print Table Runner 14 x 72 inches, 100% Cotton, Set of 2' } }, CPC: { parentNames: { P8: 'Cotton Print Club Scalloped Placemat - Set of 4' } } },
  LM: { list: { SP: [{ asin: 'a1', pt: 'TABLECLOTH' }, { asin: 'a2', pt: 'TABLECLOTH' }, { asin: 'a3', pt: 'HOME' }], CPC: null } }, IML: {}, imListLoad: async () => {} });
vm.runInContext(SRC('core/product.js'), C, { filename: 'product.js' });
const run = code => vm.runInContext(code, C);

(async () => {
  console.log('== the sub-category ==');
  const P1 = { key: 'P1', brand: 'SP', asins: ['A1', 'A2', 'A3'], title: '~ A long Amazon title' };
  C.P1 = P1;
  eq('the name typed by hand comes first', run('pxNameOf(P1)'), 'Round Tablecloth');
  eq('…else Amazon\'s name for the parent, without the brand, the print, the size, the pack', run(`pxNameOf({ key: 'P2', brand: 'SP', asins: [] })`), 'Table Runner');
  eq('…a size shows its parent\'s name', run(`pxNameOf({ key: 'A7', parent: 'P1', brand: 'SP', asins: ['A7'] })`), 'Round Tablecloth');
  eq('…Cotton Print Club\'s start with CPC, because both brands have a name alike', run(`[pxNameOf({ key: 'P9', brand: 'CPC', asins: [] }), pxNameOf({ key: 'P8', brand: 'CPC', asins: [] })]`), ['CPC Ruffle Pillow Cover', 'CPC Scalloped Placemat']);
  eq('…none for a product nobody named, nor for the row of old listings', run(`[pxNameOf({ key: 'X', brand: 'SP', asins: [] }), pxNameOf(Object.assign({}, P1, { old: true })), pxNameOf(null)]`), ['', '', '']);

  console.log('== the category ==');
  eq('not read yet: none', run('pxCatOf(P1)'), '');
  run('globalThis.drawn = 0; PD_AGAIN.push(() => { drawn++; })');
  await run('pxCatFill()');
  await run('pxCatFill()');
  eq('the type most of its ASINs have, in plain words; kept in this browser for the next visit', [run('pxCatOf(P1)'), Object.keys(kept)], ['Tablecloth', ['pxCats']]);
  eq('…a page that asked for it draws again when they come in, and not when nothing changed', run('drawn'), 1);

  console.log('== what a page calls it ==');
  eq('the sub-category unless the page asks for the category', run(`[pdCalled(P1), pdCalled(P1, 'sub'), pdCalled(P1, 'cat')]`), ['Round Tablecloth', 'Round Tablecloth', 'Tablecloth']);
  eq('…no sub-category: the category; neither: its title, else its ASIN', run(`[pdCalled({ key: 'A3', brand: 'SP', asins: ['A3'] }), pdCalled({ key: 'X1', brand: 'SP', asins: ['X1'], title: '~ The title' }, 'cat'), pdCalled({ key: 'X1', brand: 'SP', asins: ['X1'] })]`), ['Home', 'The title', 'X1']);
  const PPN = SRC('ads/ppc-new.js');
  ok('Product Performance calls its rows by the same rule, and still opens on the category', /const pxCalled = e => pdCalled\(e, PX\.nm\);/.test(PPN) && /\n\s*nm: 'cat',/.test(PPN));

  console.log('== the photo ==');
  run(`PX_IMG = { A2: { u: 'https://m.example/a.jpg', c: 'Navy', z: '60 in' } }`);
  ok('the first ASIN that has one', /<img src="https:\/\/m\.example\/a\.jpg\?small"/.test(run(`pxPic(P1.asins, 'Round Tablecloth')`)));
  ok('…none: the first letter of its name, and a name cannot bring markup in', />R<\/span>$/.test(run(`pxPic(['A1'], 'Round Tablecloth')`)) && !/<b>/.test(run(`pxPic(['A1'], '<b>x', false, '<b>tip')`)), run(`pxPic(['A1'], '<b>x', false, '<b>tip')`));
  eq('colour and size from the same place', run(`[pxSize('A2'), pxSize('A1')]`), ['Navy · 60 in', '']);
  await run(`(async () => { PX_IMG = null; await pxImages(); })()`);
  eq('an account without the right to the pictures: tiles, and nothing is asked', run('PX_IMG'), {});

  console.log('== where it stands ==');
  const L = f => fs.readFileSync(path.join(APP, f), 'utf8').split(/\r?\n/).map(x => x.trim()).filter(x => x && x[0] !== '#'), O = L('ORDER'), at = O.indexOf('core/product.js');
  ok('in the page from the start, before every page that calls it', at > 0 && !L('LATER').includes('core/product.js') && O.every((f, i) => i >= at || !/\b(pdCalled|pxNameOf|pxCatOf|pxPic|pxImages)\(/.test(SRC(f))));
  const own = O.filter(f => /^(?:async )?function (pxPic|pxImages|pxNameOf|pxCatOf|pxCatFill|pxSize)\(/m.test(SRC(f)));
  eq('the rule is written once', own, ['core/product.js']);
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.log('  FAIL ' + (e && e.stack || e)); process.exit(1); });
