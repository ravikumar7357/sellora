/* THE ERP IS READ-ONLY FOR SELLORA. ERP_SUPABASE_KEY could also write, so this test FAILS if any code path sends anything
 * but a GET of core.fs_docs to the ERP project, if the ERP connection grows a way to write, or if any other file uses the
 * ERP's settings. Stand-ins only (test/erp-standin.ts records and refuses everything that is not a read). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, dirname, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from '../src/core/config/env.ts';
import { createServices } from '../src/core/services.ts';
import { erpCopyJob } from '../src/core/jobs/jobs.ts';
import { ErpDocs, erpDocsFrom } from '../src/core/erp/fs-docs.ts';
import { ERP_KEY, ERP_URL, erpCat, erpOrder, erpStandIn } from './erp-standin.ts';

const SRC = join(dirname(fileURLToPath(import.meta.url)), '..', 'src');
function files(dir: string): string[] {
  return readdirSync(dir).flatMap(n => { const p = join(dir, n); return statSync(p).isDirectory() ? files(p) : p.endsWith('.ts') ? [p] : []; });
}
const rel = (p: string) => relative(SRC, p).split(sep).join('/');

test('every request any code path sends to the ERP is a GET of core.fs_docs — the whole copy, first run, again, --full, errors', async () => {
  const e = erpStandIn();
  e.orders('SP', { '2026-12': [erpOrder('1', '2026-12-01', 'A', 'B0A0000001')] });
  e.orders('CPC', { '2026-11': [erpOrder('2', '2026-11-01', 'B', 'B0B0000001')] });
  e.catalog('SP', [erpCat('A', 'B0A0000001')], { A: { color: 'Blue' } });
  e.catalog('CPC', [erpCat('B', 'B0B0000001')]);
  /* ONE fetch for the whole backend (Amazon, the ERP, everything): what reaches the ERP's address is checked */
  const s = createServices(loadConfig({ LOG_LEVEL: 'silent', DATA_PROVIDER: 'memory', ERP_SUPABASE_URL: ERP_URL, ERP_SUPABASE_KEY: ERP_KEY }), { fetch: e.fetch as never });
  for (const full of [false, false, true]) {
    const job = erpCopyJob(s, { full });
    assert.ok(!('skipped' in job));
    const run = await s.runner.runJob(job.name, job.run, job);
    assert.notEqual(run.status, 'failed', run.error);
  }
  e.fail(503);
  const job = erpCopyJob(s);
  assert.ok(!('skipped' in job));
  assert.equal((await s.runner.runJob(job.name, job.run, job)).status, 'failed');
  assert.ok(e.requests.length > 10, 'the copy did read the ERP');
  assert.deepEqual(e.refused, [], 'refused by the stand-in ERP: ' + e.refused.join('; '));
  for (const r of e.requests) {
    assert.equal(r.method, 'GET', r.url);
    assert.ok(r.url.startsWith(ERP_URL + '/rest/v1/fs_docs?'), r.url);
    assert.equal(r.headers['accept-profile'], 'core');
    assert.equal(r.headers['content-profile'], undefined);
    assert.equal(new URL(r.url).searchParams.get('project'), 'eq.fabricrush-inventory');
    assert.equal(new URL(r.url).searchParams.get('gone_at'), 'is.null');
  }
  // the job's runs say nothing of the key
  assert.ok(!JSON.stringify([...(s.jobLog as unknown as { runs: Map<string, unknown> }).runs.values()]).includes(ERP_KEY));
});

test('the ERP connection has no way to write: ONE method (get), every request built as a GET, nothing else in its file', () => {
  assert.deepEqual(Object.getOwnPropertyNames(ErpDocs.prototype).sort(), ['constructor', 'get']);
  const fsDocs = readFileSync(join(SRC, 'core', 'erp', 'fs-docs.ts'), 'utf8');
  const code = fsDocs.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');   // comments out
  for (const bad of [/\.(insert|update|upsert|delete|rpc|remove|storage|from)\s*\(/, /method\s*:\s*['"](?!GET['"])/i, /createClient|@supabase\/supabase-js/, /\b(POST|PUT|PATCH|DELETE)\b/, /content-profile|prefer/i]) {
    assert.ok(!bad.test(code), 'fs-docs.ts must not contain ' + bad);
  }
  const methods = [...code.matchAll(/method\s*:\s*([^,;}\n]+)/g)].map(m => m[1]!.trim());
  assert.ok(methods.length >= 1 && methods.every(m => m === "'GET'"), 'every method in fs-docs.ts is GET: ' + methods.join(', '));
  // the rest of the ERP folder never sends anything itself: it only calls ErpDocs.get
  for (const f of files(join(SRC, 'core', 'erp')).filter(f => !f.endsWith('fs-docs.ts'))) {
    const c = readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    assert.ok(!/fetch\s*\(|\.(insert|update|upsert|delete|rpc)\s*\(|createClient/.test(c), rel(f) + ' must only read through ErpDocs.get');
  }
});

test('only the ERP connection uses the ERP settings: no other file reads ERP_SUPABASE_URL / ERP_SUPABASE_KEY or builds a client for them', () => {
  const users = files(SRC).filter(f => /ERP_SUPABASE_(URL|KEY)/.test(readFileSync(f, 'utf8'))).map(rel).sort();
  assert.deepEqual(users, ['core/config/env.ts', 'core/erp/fs-docs.ts'], 'files using the ERP settings');
  // Sellora's own database client is never pointed at the ERP
  const db = readFileSync(join(SRC, 'core', 'db', 'supabase.ts'), 'utf8');
  assert.ok(!/ERP/.test(db));
  // nothing outside core/ talks to the ERP connection (modules read Sellora's own tables through bookOpen_)
  const outside = files(SRC).filter(f => !rel(f).startsWith('core/') && /core\/erp\//.test(readFileSync(f, 'utf8'))).map(rel);
  assert.deepEqual(outside, []);
  assert.equal(erpDocsFrom({}), null);
});

test('a request that is not a GET is refused before it leaves, even if someone reaches the private parts', async () => {
  const seen: string[] = [];
  const docs = new ErpDocs(ERP_URL, ERP_KEY, { fetch: async (url, init) => { seen.push(init.method + ' ' + url); return new Response('[]', { status: 200 }); } });
  await docs.get('idx', ['ord_SP']);
  assert.equal(seen.length, 1);
  assert.match(seen[0]!, /^GET https:\/\/erp-standin\.supabase\.co\/rest\/v1\/fs_docs\?select=coll%2Cdoc_id%2Cvalue%2Cupdate_time&project=eq\.fabricrush-inventory&coll=eq\.idx&doc_id=in\.%28%22ord_SP%22%29&gone_at=is\.null$/);
  // a document name cannot break out of the list
  await docs.get('idx', ['a"),or=(x']);
  assert.ok(!seen[1]!.includes('%22%29%2Cor'), seen[1]);
});
