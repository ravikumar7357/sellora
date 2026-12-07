/* MODULES NEVER TALK TO THE DATABASE DIRECTLY (CLAUDE.md rule 6, docs/providers.md): every table is reached through a
 * store in core/, so the data provider can change without touching a module. This fails when any file in
 * backend/src/modules/ imports the Supabase client or calls the database itself. (ESLint's no-restricted-imports catches
 * the imports too, in the editor.) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const MODULES = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'modules');

/** What is not allowed, with the reason shown when it is found. */
export const FORBIDDEN: { re: RegExp; why: string }[] = [
  { re: /from\s+['"]@supabase\//, why: 'imports the Supabase client' },
  { re: /import\(\s*['"]@supabase\//, why: 'imports the Supabase client' },
  { re: /from\s+['"][./]*(?:\.\.\/)*core\/db\/supabase(?:\.ts)?['"]/, why: 'imports core/db/supabase (the database client)' },
  { re: /(?<!\b(?:Array|Buffer|Uint8Array|Object|Set|Map))\.from\(\s*['"`][A-Za-z_][\w]*['"`]\s*\)/, why: 'calls the database: .from(<table>)' },
  { re: /\.rpc\(/, why: 'calls the database: .rpc(' },
  { re: /\.storage\b/, why: 'calls the database: .storage' },
  { re: /\bservices\.db\b|\bs\.db\b|\bctx\.services\.db\b/, why: 'uses the database client from the services' },
];

/** The problems in one file's text: "line N: why". Comments are not code: a line that is only a comment is skipped. */
export function problemsIn(text: string): string[] {
  const out: string[] = [];
  text.split('\n').forEach((line, i) => {
    const code = line.trim();
    if (code.startsWith('//') || code.startsWith('*') || code.startsWith('/*')) return;
    for (const f of FORBIDDEN) if (f.re.test(line)) out.push(`line ${i + 1}: ${f.why}`);
  });
  return out;
}

function files(dir: string): string[] {
  return readdirSync(dir).flatMap(n => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p) : /\.(ts|js|mjs)$/.test(n) ? [p] : [];
  });
}

test('no file in backend/src/modules/ imports the Supabase client or calls the database directly', () => {
  const found = files(MODULES).flatMap(p => problemsIn(readFileSync(p, 'utf8')).map(x => relative(MODULES, p).replace(/\\/g, '/') + ' ' + x));
  assert.deepEqual(found, [], 'go through a store in core/ instead (docs/providers.md):\n' + found.join('\n'));
  assert.ok(files(MODULES).length > 5, 'the modules were found');
});

test('the check itself catches each kind of direct database use (and leaves Array.from / Buffer.from alone)', () => {
  const bad = [
    "import { createClient } from '@supabase/supabase-js';",
    "import type { Db } from '../../core/db/supabase.ts';",
    "const { data } = await d.db.from('catalog').select('sku');",
    'await db.from(`orders`).insert(row);',
    "await db.rpc('live_changes_trim');",
    "const b = db.storage.from('listing-images');",
    'const db = ctx.services.db;',
  ];
  for (const line of bad) assert.equal(problemsIn(line).length > 0, true, line);
  for (const ok of ["Array.from('abc')", "Buffer.from('x')", "const rows = await catalog.skuParents('SP');", '// d.db.from(\'catalog\') was here', "Object.from('x')"])
    assert.deepEqual(problemsIn(ok), [], ok);
});
