/* OUR OWN TEST: the old files the tests compare with are all here and unchanged (tests/sellora-old-code.js), and no test needs
 * the ridhi-apps repository any more. Without this, a suite whose old version is missing would skip its comparison and still pass.
 *   node tests/sellora-old-code-test.js */
'use strict';
const fs = require('fs'), path = require('path');
const old = require('./sellora-old-code.js');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra ? ' — ' + extra : '')); } };
const throws = fn => { try { fn(); return ''; } catch (e) { return e.message; } };

console.log('== every old file is here, whole ==');
/* commit → how many files of it the tests read. d7bcd89b is HEAD: the commit the page was copied from on 16 Dec 2026 */
const KEPT = { '1aeb341e': 1, '43dec5b3': 3, '51f8c075': 1, '6cb5e482': 28, '744cef8f': 1, '7b86904c': 1, '91c70039': 1, a7f61e07: 1, d7bcd89b: 74, dae39d46: 1, dc67ba4e: 1, f2f553b5: 1 };
const list = old.list(), n = {};
for (const f of list) n[f.commit.slice(0, 8)] = (n[f.commit.slice(0, 8)] || 0) + 1;
ok('114 files at 12 commits', JSON.stringify(Object.entries(n).sort()) === JSON.stringify(Object.entries(KEPT).sort()), JSON.stringify(n));
const off = list.filter(f => old.gitId(f.text) !== f.id).map(f => f.commit.slice(0, 8) + ':' + f.file);
ok('each one is what git\'s own id for it says, to the byte', !off.length, off.join(', '));
ok('HEAD is d7bcd89b', old.read('Pricing-API/Code.gs') === old.show('d7bcd89b', 'Pricing-API/Code.gs'));

console.log('== it answers as git does ==');
ok('a file that commit did not have: an error, not an empty text', /no Pricing-App\/src\/app\/listing\/title-fix\.js at 6cb5e48/.test(throws(() => old.show('6cb5e48', 'Pricing-App/src/app/listing/title-fix.js'))));
ok('a commit that is not kept: an error', /commit 05c7f59 is not kept here/.test(throws(() => old.show('05c7f59', 'Pricing-API/Code.gs'))));
ok('changed(): none', !old.changed().length, old.changed().join(', '));

console.log('== no test needs another repository ==');
/* the first two are about the switched-off sync: one only looks whether ridhi-apps happens to be there, one makes its own up */
const LOOKS = ['sellora-assemble-test.js', 'sellora-sync-test.js', 'sellora-old-code.js', path.basename(__filename)];
const reach = fs.readdirSync(__dirname).filter(f => f.endsWith('.js') && !LOOKS.includes(f) && /RIDHI_APPS|['"]ridhi-apps['"]/.test(fs.readFileSync(path.join(__dirname, f), 'utf8')));
ok('no suite or helper reads a checkout of ridhi-apps (read it through sellora-old-code.js)', !reach.length, reach.join(', '));
const ci = path.join(__dirname, '..', '..', '.github', 'workflows', 'ci.yml');
ok('CI checks out this repository only', !/^\s*repository:/m.test(fs.readFileSync(ci, 'utf8')));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
