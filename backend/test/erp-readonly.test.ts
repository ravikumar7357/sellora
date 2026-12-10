/* THE ERP IS READ-ONLY FOR SELLORA, AND REACHED ONE WAY ONLY: the ERP team's endpoint ERP_SYNC, through core/erp/sync-docs.ts.
 * This test FAILS if any code path sends anything but a GET of <ERP_SYNC_URL>/docs or /list, if the token goes anywhere but
 * the Authorization header (an address, a log line, an error, a job_runs row), if the connection grows a way to write, if
 * any other file reads the ERP's settings, or if the old way (the ERP's database keys) comes back anywhere in the repo.
 * Stand-ins only (test/erp-sync-standin.ts records every request and refuses what is not a read). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, dirname, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from '../src/core/config/env.ts';
import { createServices } from '../src/core/services.ts';
import { erpCopyJob } from '../src/core/jobs/jobs.ts';
import { ErpSync, erpSyncFrom, type ErpFetch } from '../src/core/erp/sync-docs.ts';
import { SYNC_TOKEN, SYNC_URL, erpCat, erpOrder, erpSyncStandIn, stockCols, stockRow } from './erp-sync-standin.ts';

const SRC = join(dirname(fileURLToPath(import.meta.url)), '..', 'src');
const REPO = join(SRC, '..', '..');
function files(dir: string, skip: (p: string) => boolean = () => false, keep: (p: string) => boolean = p => p.endsWith('.ts')): string[] {
  return readdirSync(dir).flatMap(n => { const p = join(dir, n); return skip(p) ? [] : statSync(p).isDirectory() ? files(p, skip, keep) : keep(p) ? [p] : []; });
}
const rel = (p: string, from = SRC) => relative(from, p).split(sep).join('/');
const code = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');   // comments out

test('every request any code path sends to the ERP is a GET of /docs or /list, the token only in the Authorization header — the whole copy: first run, again, --full, every kind of failure', async () => {
  const e = erpSyncStandIn();
  const cols = stockCols();
  e.orders('SP', { '2026-12': [1, 2, 3, 4].map(i => erpOrder(String(i), '2026-12-01', 'A' + i, 'B0A000000' + i)) });
  e.orders('CPC', { '2026-11': [erpOrder('2', '2026-11-01', 'B', 'B0B0000001')] });
  e.catalog('SP', [erpCat('A', 'B0A0000001')], { A: { color: 'Blue' } });
  e.catalog('CPC', [erpCat('B', 'B0B0000001')]);
  e.stock('SP', cols, [stockRow(cols, { SKU: 'A', fulfillable: 3 })]);
  e.stock('CPC', cols, [stockRow(cols, { SKU: 'B', fulfillable: 1 })]);
  /* ONE fetch for the whole backend (Amazon, the ERP, everything): what reaches the ERP's address is checked. Every log
   * line the backend writes is kept too. */
  const logged: string[] = [];
  const keep = (o: unknown, msg?: unknown) => { logged.push(JSON.stringify([o, msg])); };
  const s = createServices(loadConfig({ LOG_LEVEL: 'silent', DATA_PROVIDER: 'memory', ERP_SYNC_URL: SYNC_URL, ERP_SYNC_TOKEN: SYNC_TOKEN }),
    { fetch: e.fetch as never, logger: { info: keep, warn: keep, error: keep } as never, overrides: { sleep: async () => undefined } });
  const once = async (full = false) => {
    const job = erpCopyJob(s, { full });
    assert.ok(!('skipped' in job), JSON.stringify(job));
    return s.runner.runJob(job.name, job.run, job);
  };
  for (const full of [false, false, true]) assert.notEqual((await once(full)).status, 'failed');
  e.touch('inv/SP_0');                                          // an incomplete set
  assert.equal((await once()).status, 'kept_old');
  e.fail(503); assert.equal((await once()).status, 'failed');
  e.fail(401); assert.equal((await once()).status, 'failed');
  e.fail(null); e.down(); assert.equal((await once()).status, 'failed');
  e.down(false); e.refuse('no'); assert.equal((await once()).status, 'failed');
  e.refuse(null); e.busy(999); assert.equal((await once()).status, 'failed');
  e.busy(0); e.tamper(b => { delete b.missing; b.docs = []; }, false); assert.equal((await once(true)).status, 'failed');
  e.tamper(null);

  assert.ok(e.requests.length > 40, 'the copy did read the ERP: ' + e.requests.length);
  assert.deepEqual(e.refused, [], 'refused by the stand-in ERP: ' + e.refused.join('; '));
  assert.equal(e.atOnce, 1, 'never two requests at once');
  for (const r of e.requests) {
    assert.equal(r.method, 'GET', r.url);
    assert.ok(r.url.startsWith(SYNC_URL + '/docs?ids=') || r.url.startsWith(SYNC_URL + '/list?set='), r.url);
    assert.ok(!r.url.includes(SYNC_TOKEN) && !/token|key|bearer/i.test(new URL(r.url).search), 'nothing secret in the address: ' + r.url);
    assert.deepEqual(r.headers, { authorization: 'Bearer ' + SYNC_TOKEN, accept: 'application/json', 'accept-encoding': 'gzip' });
    assert.equal(r.redirect, 'error', 'a redirect is never followed');
    const q = new URL(r.url).searchParams;
    for (const id of (q.get('ids') ?? '').split(',').filter(Boolean)) assert.match(id, /^(idx|ord|cat|catedit|inv)\/[A-Za-z0-9_.-]+$/, id);
    if (q.get('ids')) assert.ok(q.get('ids')!.split(',').length <= 10, 'at most 10 ids a call: ' + r.url);
    if (q.get('set')) assert.ok(['ord', 'cat', 'inv'].includes(q.get('set')!) && ['SP', 'CPC'].includes(q.get('brand')!), r.url);
  }
  // the token is in no job_runs row and no log line; the runs' errors name the setting instead
  const runs = [...(s.jobLog as unknown as { runs: Map<string, { error?: string | null }> }).runs.values()];
  assert.ok(!JSON.stringify(runs).includes(SYNC_TOKEN), 'the token is in a job_runs row');
  assert.ok(logged.length > 5 && !logged.join('\n').includes(SYNC_TOKEN), 'the token is in a log line');
  assert.ok(runs.some(r => /check ERP_SYNC_TOKEN/.test(String(r.error))));
});

test('the ERP connection has no way to write: TWO methods (docs, list), every request built as a GET, nothing else in its file', () => {
  assert.deepEqual(Object.getOwnPropertyNames(ErpSync.prototype).sort(), ['constructor', 'docs', 'list', 'sent']);
  const c = code(readFileSync(join(SRC, 'core', 'erp', 'sync-docs.ts'), 'utf8'));
  for (const bad of [/\.(insert|update|upsert|delete|rpc|remove|storage|from)\s*\(/, /method\s*:\s*['"](?!GET['"])/i, /createClient|@supabase\/supabase-js/, /\b(POST|PUT|PATCH|DELETE)\b/,
    /\bbody\s*:/, /content-type/i, /redirect\s*:\s*['"](?!error['"])/]) {
    assert.ok(!bad.test(c), 'sync-docs.ts must not contain ' + bad);
  }
  const methods = [...c.matchAll(/method\s*:\s*([^,;}\n]+)/g)].map(m => m[1]!.trim());
  assert.ok(methods.length >= 1 && methods.every(m => m === "'GET'"), 'every method in sync-docs.ts is GET: ' + methods.join(', '));
  assert.equal([...c.matchAll(/#fetch\(/g)].length, 1, 'ONE place sends a request');
  // the rest of the ERP folder never sends anything itself: it only calls ErpSync.docs / list
  for (const f of files(join(SRC, 'core', 'erp')).filter(f => !f.endsWith('sync-docs.ts'))) {
    // (the change key's sha1 is the one `.update(` allowed: a hash, not a database call)
    const src = code(readFileSync(f, 'utf8')).replaceAll("createHash('sha1').update(", 'sha1(');
    assert.ok(!/fetch\s*\(|\.(insert|update|upsert|delete|rpc)\s*\(|createClient/.test(src), rel(f) + ' must only read through ErpSync');
  }
});

test('only the ERP connection reads the ERP settings; nothing outside core/ reaches the endpoint (the 15-minute live job reads Sellora\'s own copy)', () => {
  const readers = files(SRC).filter(f => /[.[]['"]?ERP_SYNC_(URL|TOKEN)\b/.test(code(readFileSync(f, 'utf8')))).map(f => rel(f)).sort();
  assert.deepEqual(readers, ['core/config/env.ts', 'core/erp/sync-docs.ts'], 'files reading the ERP settings');
  // Sellora's own database client is never pointed at the ERP
  assert.ok(!/ERP/.test(readFileSync(join(SRC, 'core', 'db', 'supabase.ts'), 'utf8')));
  // nothing outside core/ talks to the ERP connection: modules read Sellora's tables (bookOpen_, the erpStock store)
  const outside = files(SRC).filter(f => !rel(f).startsWith('core/') && /core\/erp\/|ErpSync\b|erp-sync\//.test(code(readFileSync(f, 'utf8')))).map(f => rel(f));
  assert.deepEqual(outside, []);
  // … and inside core/ only the hourly copy and the job list use it
  const users = files(SRC).filter(f => /erp\/sync-docs\.ts|\.\/sync-docs\.ts/.test(code(readFileSync(f, 'utf8')))).map(f => rel(f)).sort();
  assert.deepEqual(users, ['core/erp/inventory.ts', 'core/jobs/erp-copy.ts', 'core/jobs/jobs.ts']);
  assert.equal(erpSyncFrom({}), null);
});

test('an id cannot carry anything else into the address; the connection speaks to its own base only', async () => {
  const seen: string[] = [];
  const erp = new ErpSync(SYNC_URL + '/', SYNC_TOKEN, { fetch: (async (url: string, init: { method: string }) => { seen.push(init.method + ' ' + url); return new Response('{"ok":true,"docs":[],"missing":["idx/ord_SP"]}', { status: 200 }); }) as ErpFetch });
  await erp.docs(['idx/ord_SP']);
  assert.deepEqual(seen, ['GET ' + SYNC_URL + '/docs?ids=idx/ord_SP']);
  for (const id of ['idx/a&since=1', 'idx/a?x', 'idx/a#b', 'idx/a b', 'idx/a%2F..', 'https://evil.example/x', '../list', 'idx/' + 'a'.repeat(121)]) {
    await assert.rejects(erp.docs([id]), /not an ERP document Sellora reads/, id);
  }
  assert.equal(seen.length, 1);
  // http, another path, a login in the address: no connection at all
  for (const url of ['http://erp-standin.example/test-backend/erp-sync', 'https://erp-standin.example/test-backend', 'https://u:p@erp-standin.example/erp-sync']) assert.equal(erpSyncFrom({ ERP_SYNC_URL: url, ERP_SYNC_TOKEN: SYNC_TOKEN }), null, url);
});

test('the old way is gone everywhere: no file in the repo names the ERP\'s database settings or the old source', () => {
  const GONE = ['ERP_' + 'SUPABASE', 'erp-' + 'supabase', 'fs-' + 'docs.ts', 'erp-' + 'standin.ts'];
  const SKIP = new Set(['.git', 'node_modules', 'dist', '.last-assembled.sha256', 'package-lock.json']);
  /* not ours to change: the copied page, the read-only Apps Script copy, the ERP team's own spec (committed as they wrote it) */
  const NOT_OURS = ['frontend/src', 'frontend/public', 'frontend/tests', 'backend/apps-script', 'docs/erp-sync-endpoint-2026-12-10.md'];
  const all = files(REPO, p => SKIP.has(p.split(sep).pop()!) || NOT_OURS.includes(rel(p, REPO)), p => /\.(ts|js|cjs|mjs|md|json|ya?ml|sql|sh|txt|example|conf)$/.test(p) || !/\.[a-z0-9]+$/i.test(p.split(sep).pop()!));
  assert.ok(all.length > 200, 'the repo was walked: ' + all.length + ' files');
  const hits: string[] = [];
  for (const f of all) {
    const text = readFileSync(f, 'utf8');
    for (const g of GONE) if (text.includes(g)) hits.push(rel(f, REPO) + ': ' + g);
  }
  assert.deepEqual(hits, []);
  assert.ok(all.map(f => rel(f, REPO)).includes('infra/server/sellora') && all.map(f => rel(f, REPO)).includes('.env.example'), 'files without an ending are read too');
});
