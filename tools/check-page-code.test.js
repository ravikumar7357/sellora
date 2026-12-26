/* The check of the page's code (check-page-code.js) finds each kind of mistake, names its file and line, and leaves right code alone. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { check, GROUPS } from './check-page-code.js';

// files joined as the build joins them (frontend/scripts/assemble.js: joinApp)
const join = files => Object.entries(files).map(([f, code]) => `/* ${'='.repeat(30)} FILE: src/app/${f} ${'='.repeat(30)} */\n${code}\n`).join('');
const told = files => check(join(files)).map(p => `${p.file}:${p.line} ${p.text.replace(/^.*\((.+)\)$/, '$1')}`);

test('right code: a name of another file, the browser\'s own, and one that is asked about first', () => {
  assert.deepEqual(told({
    'core/a.js': 'const money = n => "$" + n;',
    'ads/b.js': 'function show(n) {\n  document.title = money(n);\n  if (typeof LATER_ON !== "undefined") return;\n  setTimeout(() => show(n + 1), 10);\n}',
    'reimb/c.js': 'show(1);',
  }), []);
});

test('each mistake is found, with its own file and line', () => {
  assert.deepEqual(told({
    'core/a.js': 'const money = n => "$" + n;\nconst RATE = 2;',
    'ads/name.js': '\nconst x1 = mony(3);',
    'ads/never.js': 'function f1() {\n  return 1;\n  money(2);\n}',
    'inventory/twice.js': 'const o1 = { a: 1,\n  a: 2 };',
    'reimb/const.js': 'RATE = 3;',
    'reimb/else.js': 'if (RATE === 1) money(1);\nelse if (RATE === 1) money(2);',
    'reimb/nan.js': 'if (RATE === NaN) money(1);',
  }), ['ads/name.js:2 no-undef', 'ads/never.js:3 no-unreachable', 'inventory/twice.js:2 no-dupe-keys', 'reimb/const.js:1 no-const-assign',
    'reimb/else.js:2 no-dupe-else-if', 'reimb/nan.js:1 use-isnan']);
});

test('a forgotten "name", "event" or "status" is found, though the browser has one of its own', () => {
  assert.deepEqual(told({ 'ads/a.js': 'console.log(name);\nconsole.log(event);\nconsole.log(status);' }),
    ['ads/a.js:1 no-undef', 'ads/a.js:2 no-undef', 'ads/a.js:3 no-undef']);
});

test('a comment in a file cannot switch the check off', () => {
  assert.deepEqual(told({ 'ads/a.js': '/* eslint-disable */ mony(1); // eslint-disable-line' }), ['ads/a.js:1 no-undef']);
});

test('the other groups: read for their names, not judged; but a line no browser can read is told wherever it is', () => {
  assert.deepEqual(GROUPS, ['ads', 'inventory', 'reimb']);
  assert.deepEqual(told({ 'listing/a.js': 'mony(1);', 'ads/b.js': 'console.log(1);' }), []);
  const p = check(join({ 'ads/b.js': 'console.log(1);', 'listing/a.js': 'const a = 1;\nconst = 2;' }));
  assert.deepEqual(p.map(x => `${x.file}:${x.line}`), ['listing/a.js:2']);
});
