/* sellora-ci: `sellora health` (infra/server/sellora) on the names in MIRROR_SKIP. The real command runs here in a folder of its own with a
 * stand-in `docker`; the line it gives the backend container is run by Node, against a made-up /health and a made-up list of allowed names.
 *   node --test tools/ */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';

const SCRIPT = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'infra', 'server', 'sellora'), 'utf8');
const DOCKER = `#!/bin/bash
case "$1" in
  ps) echo sellora-backend ;;
  exec) exec "$NODE" -e "$5" ;;
  stats) echo "sellora-backend  memory 1MiB" ;;
esac
`;
const LIST = 'export const outsideRules = skip => skip.filter(n => !["lmMeta", "matchBiz"].includes(n));\n';

test('health: no warning for the names the running version allows; any other is named; a version without the list says it did not check', async t => {
  if (process.platform === 'win32') { t.skip('Windows: CI checks this'); return; }
  const dir = mkdtempSync(join(tmpdir(), 'sellora-health-'));
  const server = createServer((q, r) => r.end(JSON.stringify({ version: 'v', switches: { AMAZON_WRITES: '0', MAIL_OUT: '0', TIMERS: '1' }, database: 'ok', routesPorted: 1, missing: {} })));
  try {
    await new Promise(ok => server.listen(0, '127.0.0.1', ok));
    const names = join(dir, 'dist', 'modules', 'ads', 'timers');
    for (const d of ['bin', names]) mkdirSync(d === 'bin' ? join(dir, d) : d, { recursive: true });
    writeFileSync(join(dir, 'bin', 'docker'), DOCKER); chmodSync(join(dir, 'bin', 'docker'), 0o755);
    writeFileSync(join(dir, '.last_good'), 'test-' + 'a'.repeat(40) + '\n');
    writeFileSync(join(dir, 'sellora'), SCRIPT.replaceAll('/opt/sellora', dir).replace('http://127.0.0.1:3000', 'http://127.0.0.1:' + server.address().port).replace('/app/dist/', dir + '/dist/'));
    const health = MIRROR_SKIP => new Promise(done => {
      const p = spawn('bash', [join(dir, 'sellora'), 'health'], { env: { PATH: join(dir, 'bin') + ':' + process.env.PATH, NODE: process.execPath, MIRROR_SKIP } });
      let out = '';
      p.stdout.on('data', d => { out += d; }); p.stderr.on('data', d => { out += d; });
      p.on('close', code => done({ code, out }));
    });
    const old = await health('lmMeta,matchBiz');
    assert.match(old.out, /this version holds no list of the allowed names: they were not checked/);
    assert.doesNotMatch(old.out, /WARNING/);
    writeFileSync(join(names, 'agreed-names.js'), LIST);
    writeFileSync(join(dir, 'dist', 'package.json'), '{ "type": "module" }');
    const good = await health('lmMeta, matchBiz');
    assert.match(good.out, /from Amazon lmMeta, matchBiz \(the mirror skips these/);
    assert.doesNotMatch(good.out, /WARNING|not checked/);
    assert.match(good.out, /database {4}ok/, 'the rest of the answer still follows');
    const bad = await health('lmMeta,ads,matchBizz');
    assert.match(bad.out, /^WARNING {5}MIRROR_SKIP names caches the rules do not allow: ads, matchBizz$/m);
    assert.deepEqual([old.code, good.code, bad.code], [0, 0, 0], bad.out);
  } finally { server.close(); rmSync(dir, { recursive: true, force: true }); }
});
