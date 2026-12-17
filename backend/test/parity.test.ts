/* tools/parity.ts end to end: a fake Apps Script and the real new backend, both on this computer. No outside call. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { loadConfig } from '../src/core/config/env.ts';
import { buildServer } from '../src/server.ts';
import { Registry } from '../src/core/router/registry.ts';
import { questionFor } from '../../tools/parity.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const TOOL = join(HERE, '..', '..', 'tools', 'parity.ts');

function listen(s: Server): Promise<number> {
  return new Promise(res => s.listen(0, '127.0.0.1', () => res((s.address() as { port: number }).port)));
}

test('questionFor names routes as the router does', () => {
  assert.equal(questionFor('lh:poll', ['brand=CPC']).toString(), 'lh=poll&brand=CPC');
  assert.equal(questionFor('cache=lmMeta', []).toString(), 'cache=lmMeta');
  assert.equal(questionFor('children', ['children=B0X']).toString(), 'children=B0X');
});

test('parity: "Same answer.", a difference, and a route not ported yet', async () => {
  const fakeAppsScript = createServer((req, res) => {
    const u = new URL(req.url ?? '/', 'http://x');
    const weeks = Number(u.searchParams.get('weeks') ?? 0);
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify(u.searchParams.get('key') !== 'k' ? { ok: false, error: 'Unauthorized.' } : { ok: true, weeks: Array.from({ length: weeks }, (_, i) => `W${i}`) }));
  });
  const oldPort = await listen(fakeAppsScript);
  const registry = new Registry([{
    key: 'weekly:keys', module: 'ads', replaces: 'weeklyKeys_',
    handle: async ctx => ({ ok: true, weeks: Array.from({ length: Number(ctx.query.weeks ?? 0) }, (_, i) => (i === 2 ? 'oops' : `W${i}`)) }),
  }]);
  const app = await buildServer(loadConfig({ LOG_LEVEL: 'silent', API_KEY: 'k' }), { registry, writerOf: async () => ({ why: 'x' }) });
  await app.listen({ port: 0, host: '127.0.0.1' });
  const newPort = (app.server.address() as { port: number }).port;
  const env = { ...process.env, APPS_SCRIPT_URL: `http://127.0.0.1:${oldPort}/exec`, PARITY_NEW_URL: `http://127.0.0.1:${newPort}/exec`, API_KEY: 'k' };
  /* async spawn: the fake servers live in THIS process, so it must keep answering while the tool runs */
  const run = (...a: string[]) => new Promise<{ status: number | null; out: string }>(res => {
    const p = spawn(process.execPath, [TOOL, ...a], { env });
    let out = '';
    p.stdout.on('data', d => { out += String(d); });
    p.stderr.on('data', d => { out += String(d); });
    p.on('close', status => res({ status, out }));
  });
  try {
    const same = await run('weekly:keys', 'weeks=2');
    assert.equal(same.status, 0, same.out);
    assert.match(same.out, /Same answer\./);
    const diff = await run('weekly:keys', 'weeks=3');
    assert.equal(diff.status, 1, diff.out);
    assert.match(diff.out, /\$\.weeks\[2\]: value — Apps Script "W2" · new "oops"/);
    const notYet = await run('lh:poll', 'brand=CPC');
    assert.equal(notYet.status, 1);
    assert.match(notYet.out, /not ported this route yet \(501\)/);
    const rec = await run('weekly:keys', 'weeks=1', '--record', '--only-apps-script');
    const golden = join(HERE, 'golden', 'weekly_keys.json');
    assert.equal(rec.status, 0, rec.out);
    assert.ok(existsSync(golden));
    assert.deepEqual(JSON.parse(readFileSync(golden, 'utf8')).answer, { ok: true, weeks: ['W0'] });
    rmSync(golden);
  } finally {
    await app.close();
    fakeAppsScript.close();
  }
});

test('parity examples: every ported listing route has 2 example requests; placeholders come from PARITY_* or are named', async () => {
  const { EXAMPLES, BATCHES, fillExample } = await import('../../tools/parity.ts');
  const { routes: all } = await import('../src/modules/listing/index.ts');
  // NEW routes (Create Listing · DataDive, 10 Dec 2026; search terms from DataDive, 17 Dec) have nothing in Apps Script to compare with: never in parity
  const routes = all.filter(r => !r.replaces.startsWith('NEW'));
  assert.deepEqual(all.filter(r => r.replaces.startsWith('NEW')).map(r => r.key), ['lcreate:ddNiches', 'POST lcreate:ddPlan', 'POST lcreate:ddWrite', 'POST lcreate:ddScore',
    'st:status', 'st:index', 'POST st:terms', 'POST st:check', 'POST st:pick']);
  for (const r of all.filter(x => x.replaces.startsWith('NEW'))) assert.equal(EXAMPLES[r.key], undefined, r.key + ' has no parity example');
  // POST routes are never sent by parity (POST listing:review only reads, but is checked with test data like every POST)
  const gets = routes.filter(r => !r.key.startsWith('POST '));
  assert.deepEqual(routes.filter(r => r.key.startsWith('POST ')).map(r => r.key),
    ['POST listing:review', 'POST limg:patch', 'POST lfix:patch', 'POST lcreate:put', 'POST lfeed:send', 'POST limg:upload']);
  for (const r of gets) assert.equal(EXAMPLES[r.key]?.length, 2, r.key);
  assert.deepEqual([...BATCHES['batch-7a']!, ...BATCHES['batch-7b']!, ...BATCHES['batch-7c']!, ...BATCHES['batch-12c']!].sort(), gets.map(r => r.key).sort());
  // notify:approval's examples must never hold a valid address: parity would make Apps Script send real mail
  for (const ex of EXAMPLES['notify:approval']!) {
    const to = (ex.find(w => w.startsWith('to=')) ?? 'to=').slice(3).split(',').map(s => s.trim());
    assert.ok(!to.some(a => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(a)), ex.join('&'));
  }
  assert.deepEqual(fillExample(['brand=CPC', 'asins={CPC_ASIN},{SP_ASIN}'], { PARITY_CPC_ASIN: 'B0C', PARITY_SP_ASIN: 'B0S' }), { words: ['brand=CPC', 'asins=B0C,B0S'], missing: [] });
  assert.deepEqual(fillExample(['sku={SP_SKU}', 'x={SP_SKU}'], {}).missing, ['PARITY_SP_SKU']);
});

test('parity, batch 7c: ai:ask costs money — only task=status runs unless PARITY_AI=1; learn_style is never an example; sales30 runs again (batch 2)', async () => {
  const { EXAMPLES, PAID, HELD, runnable } = await import('../../tools/parity.ts');
  assert.deepEqual(EXAMPLES['ai:ask']![0], ['task=status']);
  assert.deepEqual(PAID['ai:ask'], [1]);
  for (const ex of Object.values(EXAMPLES).flat()) assert.ok(!ex.includes('task=learn_style'), 'learn_style is never a parity example (it starts a paid learning)');
  assert.deepEqual(runnable('ai:ask', {}).map(x => x.index), [0]);
  assert.deepEqual(runnable('ai:ask', { PARITY_AI: '0' }).map(x => x.index), [0]);
  assert.deepEqual(runnable('ai:ask', { PARITY_AI: '1' }).map(x => x.index), [0, 1]);
  assert.match(runnable('ai:ask', {})[0]!.words.join('&'), /^task=status$/);
  assert.deepEqual(Object.keys(HELD), ['ads:ppcCreate', 'POST limg:patch', 'POST lfix:patch', 'POST lcreate:put', 'POST lfeed:send', 'POST limg:upload', 'kwscout:run'],
    'batch 2: sales30 waits no more; batch 6 (Vishesh): ads:ppcCreate is held — Amazon refuses a second identical ask; batch 10: the listing writes (they change real listings); batch 12c: kwscout:run (it starts a real scan)');
  assert.deepEqual(runnable('sales30', {}).map(x => x.words), [[], ['brand=CPC']]);
  assert.deepEqual(runnable('sales30:chunk', {}).length, 2);
  assert.deepEqual(runnable('listing:periods', {}).map(x => x.index), [0, 1]);
  const { aiRefusal } = await import('../../tools/parity.ts');
  assert.equal(aiRefusal('ai:ask', ['task=status'], {}), null);
  assert.match(aiRefusal('ai:ask', ['task=title', 'sku=X'], {})!, /costs money\. Set PARITY_AI=1/);
  assert.equal(aiRefusal('ai:ask', ['task=title'], { PARITY_AI: '1' }), null);
  assert.match(aiRefusal('ai:ask', ['task=learn_style'], { PARITY_AI: '1' })!, /never compared: it starts a paid house-style learning/);
  assert.equal(aiRefusal('lh:poll', [], {}), null);
});

test('parity, batch 3: every research route has 2 examples; dd calls DataDive only with PARITY_DD=1 (it may cost credits)', async () => {
  const { EXAMPLES, BATCHES, PAID, PAID_SWITCH, runnable, ddRefusal, aiRefusal } = await import('../../tools/parity.ts');
  const { routes } = await import('../src/modules/research/index.ts');
  for (const r of routes) assert.equal(EXAMPLES[r.key]?.length, 2, r.key);
  assert.deepEqual([...BATCHES['batch-3']!].sort(), routes.map(r => r.key).sort());
  // the DataDive example is off unless PARITY_DD=1; the refused one (not /v1/) never reaches DataDive, so it always runs
  assert.deepEqual(PAID['dd'], [0]);
  assert.equal(PAID_SWITCH['dd']!.flag, 'PARITY_DD');
  assert.deepEqual(runnable('dd', {}).map(x => x.words), [['dd=/v2/niches']]);
  assert.deepEqual(runnable('dd', { PARITY_AI: '1' }).map(x => x.index), [1], 'PARITY_AI does not turn DataDive on');
  assert.deepEqual(runnable('dd', { PARITY_DD: '1' }).map(x => x.index), [0, 1]);
  assert.deepEqual(runnable('ai:ask', { PARITY_DD: '1' }).map(x => x.index), [0], 'PARITY_DD does not turn Claude on');
  for (const ex of EXAMPLES['dd']!.filter((_, i) => !PAID['dd']!.includes(i))) assert.ok(!ex.some(w => w.startsWith('dd=/v1/')), ex.join('&'));
  // by hand
  assert.match(ddRefusal('dd', ['dd=/v1/niches'], {})!, /may cost DataDive credits\. Set PARITY_DD=1/);
  assert.equal(ddRefusal('dd', ['dd=/v1/niches'], { PARITY_DD: '1' }), null);
  assert.equal(ddRefusal('dd', ['dd=/v2/x'], {}), null);
  assert.equal(ddRefusal('children', [], {}), null);
  assert.equal(aiRefusal('dd', ['dd=/v1/niches'], {}), null);
});
