/* OUR OWN TEST: save (and read) errors in plain words (16 Dec 2026).
 * A refused save showed the database's code as it was ("Not saved: permission-denied."), and a message that already ended
 * in a full stop got a second one ("… not saved.."). core/save-errors.js puts every such error in words; checked here:
 *   1. the database's codes become words, for a save and for a read; nothing shows a code as it is;
 *   2. the ERP data layer's messages ("ERP data 403: …", "… — not saved.") lose their prefix and never double a full stop;
 *   3. our own messages are shown as they are, without their last full stop; nothing at all gives the "try again" sentence;
 *   4. the file is joined right after core/rights-mirror.js, before any screen that saves;
 *   5. the screens use it: none shows a failed save's raw message or a failed read's code any more.
 *   node tests/sellora-save-errors-test.js */
'use strict';
const fs = require('fs'), path = require('path');
const SRC = path.join(__dirname, '..', 'src', 'app');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + extra : '')); } };
const FILE = fs.readFileSync(path.join(SRC, 'core', 'save-errors.js'), 'utf8');
const { saveErrWhy, saveErrWords, readErrWhy } = new Function(FILE + '\nreturn { saveErrWhy, saveErrWords, readErrWhy };')();
const E = (code, message) => Object.assign(new Error(message || ''), code ? { code } : {});
const CODES = ['cancelled', 'unknown', 'invalid-argument', 'deadline-exceeded', 'not-found', 'already-exists', 'permission-denied',
  'resource-exhausted', 'failed-precondition', 'aborted', 'out-of-range', 'unimplemented', 'internal', 'unavailable', 'data-loss', 'unauthenticated'];

console.log('== 1. the database\'s codes in words ==');
{
  const e = E('permission-denied', 'Missing or insufficient permissions.');
  ok('permission-denied → "You don\'t have permission to save this." (the whole sentence)', saveErrWords(e) === "You don't have permission to save this.", saveErrWords(e));
  ok('…and inside a sentence: "you don\'t have permission to save this", no full stop of its own', saveErrWhy(e) === "you don't have permission to save this", saveErrWhy(e));
  ok('…and for a read: "you don\'t have permission to see this"', readErrWhy(e) === "you don't have permission to see this", readErrWhy(e));
  ok('the code given as text (thrown or passed as a string) is put in words too', saveErrWords('permission-denied') === "You don't have permission to save this.");
  ok('the code with its "firestore/" in front is put in words too', saveErrWhy(E('firestore/permission-denied')) === "you don't have permission to save this");
  const all = CODES.map(c => [c, saveErrWhy(E(c, 'Some English from the database.')), readErrWhy(E(c, 'Some English from the database.')), saveErrWords(E(c))]);
  const shown = all.filter(([c, s, r, w]) => [s, r, w].some(t => t.includes(c) || /Some English/.test(t)));
  ok('none of the database\'s ' + CODES.length + ' codes is shown as it is, and its own English is never shown', !shown.length, JSON.stringify(shown));
  ok('every reason has no full stop at its end; every sentence ends in exactly one', all.every(([, s, r, w]) => !/\.$/.test(s) && !/\.$/.test(r) && /[^.]\.$/.test(w)), JSON.stringify(all.filter(([, s, r, w]) => /\.$/.test(s) || /\.$/.test(r) || !/[^.]\.$/.test(w))));
  ok('offline: "Sellora could not reach the database — check your internet connection and try again"',
    saveErrWhy(E('unavailable', 'Failed to get document because the client is offline.')) === 'Sellora could not reach the database — check your internet connection and try again');
  ok('someone else saved at the same time (aborted / failed-precondition): reload and try again',
    /someone else changed it at the same time — reload the page and try again/.test(saveErrWhy(E('aborted'))) && saveErrWhy(E('failed-precondition')) === saveErrWhy(E('aborted')));
  ok('too big for one document: said so, not "invalid-argument"',
    saveErrWhy(E('invalid-argument', "Document 'x' cannot be written because its size (1,200,000 bytes) exceeds the maximum allowed size of 1,048,576 bytes.")) === 'it is too big to save in one go');
  ok('an error the database cannot explain (internal / unknown): try again, or tell your Sellora admin',
    saveErrWhy(E('internal', 'INTERNAL ASSERTION FAILED')) === 'something went wrong — try again, or tell your Sellora admin if it keeps failing');
}

console.log('== 2. the ERP data layer\'s messages ==');
{
  const refused = E('permission-denied', 'ERP data 403: not an ERP sign-in');
  ok('a refused save (the layer gives it the code permission-denied) → no permission', saveErrWords(refused) === "You don't have permission to save this.");
  ok('…the same without the code (permission denied in its words)', saveErrWhy(E('', 'ERP data 403: permission denied for table rt')) === "you don't have permission to save this");
  const notSaved = E('', 'ERP data 400: value too long — not saved.');
  ok('"ERP data 400:" is not shown, and "— not saved." is not said twice', saveErrWhy(notSaved) === 'value too long', saveErrWhy(notSaved));
  ok('the old "saved.." is gone: `Not saved: ${saveErrWhy(e)}.` ends in one full stop', `Not saved: ${saveErrWhy(notSaved)}.` === 'Not saved: value too long.');
  ok('…and so is every message the screen ends with a full stop', [E('', 'Saving is off on the test site — nothing was saved.'), E('', 'Stopped.'), 'Done...']
    .every(x => !/\.\.$/.test(saveErrWhy(x) + '.') && !/\.\.$/.test(saveErrWords(x))), JSON.stringify(['Stopped.', 'Done...'].map(saveErrWords)));
  ok('"ERP data 503" (not reachable) → Sellora could not reach the database', /^Sellora could not reach the database/.test(saveErrWhy(E('', 'ERP data 503: fetch failed'))));
}

console.log('== 3. our own messages ==');
{
  ok('one of ours is shown as it is, without its last full stop', saveErrWhy(E('', 'The invoice link must start with http:// or https://.')) === 'The invoice link must start with http:// or https://');
  ok('…and as a sentence: "Not saved: …." with one full stop', saveErrWords(E('', 'view only — only an admin can change access')) === 'Not saved: view only — only an admin can change access.');
  ok('nothing at all (null, undefined, an empty message) → "something went wrong — try again, or tell your Sellora admin …"',
    [null, undefined, '', E('', '')].every(x => saveErrWhy(x) === 'something went wrong — try again, or tell your Sellora admin if it keeps failing'));
  ok('a code that is not the database\'s (a sign-in one) is not hidden behind "something went wrong"', saveErrWhy(E('auth/popup-closed-by-user', 'The popup was closed.')) === 'The popup was closed');
}

console.log('== 4. where it is joined ==');
{
  const order = fs.readFileSync(path.join(SRC, 'ORDER'), 'utf8').split(/\r?\n/).map(l => l.trim()).filter(l => l && !l.startsWith('#'));
  const at = order.indexOf('core/save-errors.js');
  ok('core/save-errors.js is in ORDER once, right after core/rights-mirror.js', at > 0 && order[at - 1] === 'core/rights-mirror.js' && order.filter(x => x === 'core/save-errors.js').length === 1, at);
  ok('it holds only function declarations (usable from every file, whatever runs first)', !/^(?:const|let|var) /m.test(FILE) && /^function saveErrWhy\(/m.test(FILE) && /^function saveErrWords\(/m.test(FILE) && /^function readErrWhy\(/m.test(FILE));
}

console.log('== 5. the screens use it ==');
{
  // every screen's source (not the helper itself, not the console-only debug files)
  const files = [];
  const walk = d => fs.readdirSync(d, { withFileTypes: true }).forEach(x => x.isDirectory() ? walk(path.join(d, x.name))
    : /\.js$/.test(x.name) && !/^debug-/.test(x.name) && x.name !== 'save-errors.js' && files.push(path.join(d, x.name)));
  walk(SRC);
  const hits = (re) => files.flatMap(f => fs.readFileSync(f, 'utf8').split(/\r?\n/).map((l, i) => re.test(l) ? path.relative(SRC, f) + ':' + (i + 1) : null).filter(Boolean));
  const raw = hits(/(?:Not saved|not saved|Could not save|could not save|could not be saved|could not be written|Save failed|Not restored)[^\n]{0,40}(?:\b(?:e|err|x)\.(?:message|code)\b|\(\(e && e\.)/);
  ok('no screen shows a failed save\'s raw message or code ("Not saved: " + e.message, "(" + e.code + ")")', !raw.length, raw.join(', '));
  const codes = hits(/\(e && e\.code\) \|\| 'no access'|\(e && \(e\.code \|\| e\.message\)\) \|\| 'no access'|e\.code \|\| e\.message \|\| e\)/);
  ok('no screen shows a failed read\'s code as it is ("(permission-denied)")', !codes.length, codes.join(', '));
  const used = ['saveErrWords(', 'saveErrWhy(', 'readErrWhy('].map(f => files.filter(x => fs.readFileSync(x, 'utf8').includes(f)).length);
  ok('the screens use it: saveErrWords in ' + used[0] + ' files, saveErrWhy in ' + used[1] + ', readErrWhy in ' + used[2], used[0] >= 10 && used[1] >= 10 && used[2] >= 5, used.join('/'));
  const one = fs.readFileSync(path.join(SRC, 'reimb', 'reimb-overview.js'), 'utf8');
  ok('a sentence around the reason adds the one full stop ("Not restored: ….")', /Not restored: \$\{rbEsc\(saveErrWhy\(e\)\)\}\./.test(one));
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
