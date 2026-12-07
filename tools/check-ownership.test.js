/* sellora-ci: docs/ownership.md has an Owner and a valid Status on every row — and the check really catches one
 * that does not.   node --test tools/ */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';
import { check, cells } from './check-ownership.js';

const OWNERSHIP = join(dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'ownership.md');

test('every row of docs/ownership.md has an Owner and a valid Status', () => {
  const r = check(readFileSync(OWNERSHIP, 'utf8'));
  assert.deepEqual(r.problems, []);
  assert.ok(r.tables >= 12, `${r.tables} tables`);
  assert.ok(r.rows >= 400, `${r.rows} rows`);
});

test('the check fails on an empty Owner, a dash, an unknown Status, a short row', () => {
  const md = [
    '| Item | Owner | Status |', '|---|---|---|',
    '| a | Vansh | AS |',
    '| b |  | AS |',
    '| c | — | NEW |',
    '| d | Vishesh | maybe |',
    '| e | Vishesh |',
    '| f | **Vishesh** | AS (not deployed) |',
  ].join('\n');
  const r = check(md);
  assert.equal(r.problems.length, 5, r.problems.join('\n'));   // the short row is reported twice: cell count + no Status
  assert.match(r.problems.join('\n'), /line 4: no Owner/);
  assert.match(r.problems.join('\n'), /line 5: no Owner/);
  assert.match(r.problems.join('\n'), /line 6: Status "maybe"/);
  assert.match(r.problems.join('\n'), /line 7: 2 cells/);
});

test('a table without an Owner column is not checked; an escaped bar stays inside its cell', () => {
  assert.deepEqual(check('| Status | Means |\n|---|---|\n| AS | x |').problems, []);
  assert.deepEqual(cells('| a \\| b | c |'), ['a | b', 'c']);
});
