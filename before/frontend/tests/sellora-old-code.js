/* OLD SELLORA'S CODE THE TESTS COMPARE WITH, kept here so that no test needs the ridhi-apps repository (25 Dec 2026).
 *
 * Some tests check the page against files that never came along: the Apps Script code (Pricing-API/*.gs), the database rules,
 * and older versions of page files ("the same findings as before that change"). Until now they read them from a checkout of
 * ridhi-apps beside this repository. The 114 files they read are in sellora-old-code.json.br, whole and unchanged, each under
 * the commit it is from, with git's own id for it. They are a record of the past: never edit them, and nothing on the page or
 * the server uses them. (One packed file, so that a search through this repository doesn't find old code beside today's.)
 *
 *   const old = require('./sellora-old-code.js');
 *   old.read('Pricing-API/Code.gs')                              the file at HEAD: the commit the page was copied from
 *   old.show('dc67ba4e', 'Pricing-App/src/app/sales/returns.js') the file at an older commit, as `git show` gives it; throws when
 *                                                                that commit had no such file, as git does
 *   old.changed()                                                the files that are no longer what git's id says: always none
 *
 *   node frontend/tests/sellora-old-code.js                      list them
 *   node frontend/tests/sellora-old-code.js show HEAD Pricing-API/Code.gs
 *   node frontend/tests/sellora-old-code.js check ../ridhi-apps  compare every file with a real checkout, byte for byte */
'use strict';
const fs = require('fs'), path = require('path'), zlib = require('zlib'), crypto = require('crypto');

let pack = null;
/** { from, head: the full commit id, commits: { <full commit id>: { <path>: { id, text } } } } */
const open = () => pack || (pack = JSON.parse(zlib.brotliDecompressSync(fs.readFileSync(path.join(__dirname, 'sellora-old-code.json.br'))).toString('utf8')));

/** git's id for a file's bytes (what `git rev-parse <commit>:<path>` prints) */
function gitId(text) {
  const b = Buffer.from(text, 'utf8');
  return crypto.createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex');
}

function commit(rev) {
  const p = open(), full = rev === 'HEAD' ? p.head : Object.keys(p.commits).find(c => rev.length >= 7 && c.startsWith(rev));
  if (!full) throw new Error(`sellora-old-code: commit ${rev} is not kept here`);
  return p.commits[full];
}

function show(rev, file) {
  const files = commit(rev);
  if (!Object.prototype.hasOwnProperty.call(files, file)) throw new Error(`sellora-old-code: no ${file} at ${rev}`);
  return files[file].text;
}
const read = file => show('HEAD', file);

const list = () => Object.entries(open().commits).flatMap(([c, files]) => Object.entries(files).map(([file, f]) => ({ commit: c, file, id: f.id, text: f.text })));
const changed = (rev = 'HEAD') => Object.entries(commit(rev)).filter(([, f]) => gitId(f.text) !== f.id).map(([file]) => file);

module.exports = { read, show, changed, list, gitId };

if (require.main === module) {
  const [cmd, a, b] = process.argv.slice(2);
  if (cmd === 'show') process.stdout.write(show(a, b));
  else if (cmd === 'check') {
    const git = args => require('child_process').spawnSync('git', ['-C', a || path.join(__dirname, '..', '..', '..', 'ridhi-apps'), ...args], { encoding: 'utf8' });
    const off = list().filter(f => git(['rev-parse', `${f.commit}:${f.file}`]).stdout.trim() !== f.id || gitId(f.text) !== f.id);
    off.forEach(f => console.log(`differs: ${f.commit.slice(0, 8)}:${f.file}`));
    console.log(off.length ? `${off.length} of ${list().length} files are not the same as in that checkout` : `all ${list().length} files are the same as in that checkout`);
    process.exitCode = off.length ? 1 : 0;
  } else for (const f of list()) console.log(`${f.commit.slice(0, 8)}  ${String(Buffer.byteLength(f.text)).padStart(8)}  ${f.file}`);
}
