/* sellora-ci: deploy-sellora.sh keeps the logs of the containers it replaces (infra/server/deploy-sellora.sh keep_logs), and nothing about
 * them can stop a deploy. The real script runs here in a folder of its own, with a stand-in `docker` that writes down what it was asked.
 *   node --test tools/ */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { gunzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = readFileSync(join(ROOT, 'infra', 'server', 'deploy-sellora.sh'), 'utf8');
const OLD = 'test-' + 'a'.repeat(40), NEW = 'test-' + 'b'.repeat(40);

/** What docker answers: `gen` is raised by "compose up", so a container made by the deploy has another id and another log. */
const DOCKER = `#!/bin/bash
cd "$SBOX"
gen=$(cat gen)
echo "$*" >> asked
case "$1 $2" in
  "compose pull") exit 0 ;;
  "compose up") echo $((gen + 1)) > gen; exit 0 ;;
esac
last="\${@: -1}"
case "$1" in
  inspect)
    [ -e "gone-$last" ] && exit 1
    case "$3" in
      *Health*) if [ -e sick ]; then echo starting; else echo healthy; fi ;;
      *Id*) echo "$gen$(printf '%s' "$last" | md5sum | cut -c1-31)$(printf '0%.0s' {1..32})" ;;
      *Created*) echo "2026-12-2\${gen}T11:22:33.123456789Z" ;;
    esac ;;
  logs) [ -e "broken-$last" ] && { echo half; exit 1; }; echo "out $last $gen"; echo "err $last $gen" >&2 ;;
esac
exit 0
`;
const DF = '#!/bin/bash\necho "Filesystem 1048576-blocks Used Available Capacity Mounted on"\necho "/dev/x 80000 1 $(cat "$SBOX/free") 1% /"\n';

function box(set = () => undefined) {
  const dir = mkdtempSync(join(tmpdir(), 'sellora-deploy-'));
  mkdirSync(join(dir, 'bin'));
  for (const [f, s] of [['docker', DOCKER], ['df', DF]]) { writeFileSync(join(dir, 'bin', f), s); chmodSync(join(dir, 'bin', f), 0o755); }
  writeFileSync(join(dir, 'deploy.sh'), SCRIPT.replaceAll('/opt/sellora', dir).replace(/^WAIT_SECONDS=180$/m, 'WAIT_SECONDS=0'));
  for (const [f, s] of [['.env', ''], ['.last_good', OLD + '\n'], ['gen', '1\n'], ['free', '50000\n']]) writeFileSync(join(dir, f), s);
  set(dir);
  const run = () => spawnSync('bash', [join(dir, 'deploy.sh'), NEW], { encoding: 'utf8', env: { PATH: join(dir, 'bin') + ':' + process.env.PATH, SBOX: dir } });
  return { dir, run, logs: () => (existsSync(join(dir, 'logs')) ? readdirSync(join(dir, 'logs')).sort() : []),
    read: f => gunzipSync(readFileSync(join(dir, 'logs', f))).toString('utf8'), asked: () => readFileSync(join(dir, 'asked'), 'utf8').trim().split('\n') };
}
const on = (name, f) => test(name, t => {
  if (process.platform === 'win32') { t.skip('Windows: CI checks this'); return; }
  const boxes = [], make = set => { const b = box(set); boxes.push(b); return b; };
  try { f(make); } finally { for (const b of boxes) rmSync(b.dir, { recursive: true, force: true }); }
});

on('a deploy keeps both containers\' logs (what they wrote to both streams), packed, readable by root only, after the pull and before the switch', make => {
  const b = make(), r = b.run();
  assert.equal(r.status, 0, r.stderr);
  const [be, fe, ...more] = b.logs();
  assert.match(be, /^sellora-backend-20261221T112233-[0-9a-f]{12}\.log\.gz$/);
  assert.match(fe, /^sellora-frontend-20261221T112233-[0-9a-f]{12}\.log\.gz$/);
  assert.deepEqual(more, []);
  assert.equal(b.read(be), 'out sellora-backend 1\nerr sellora-backend 1\n');
  assert.equal(b.read(fe), 'out sellora-frontend 1\nerr sellora-frontend 1\n');
  assert.deepEqual([statSync(join(b.dir, 'logs')).mode & 0o777, statSync(join(b.dir, 'logs', be)).mode & 0o777], [0o700, 0o600]);
  const a = b.asked(), at = x => a.findIndex(l => l.startsWith(x));
  assert.ok(at('compose pull') < at('logs') && at('logs') < at('compose up'), a.join('\n'));
  assert.ok(a.filter(l => l.startsWith('logs')).every(l => /^logs --timestamps sellora-(backend|frontend)$/.test(l)));
  // the next deploy adds that container's log; the first two stay
  assert.equal(b.run().status, 0);
  assert.equal(b.logs().length, 4);
});

on('a new version that never comes up: its own log is kept too, before going back', make => {
  const b = make(d => writeFileSync(join(d, 'sick'), '')), r = b.run();
  assert.equal(r.status, 1);
  assert.match(r.stdout, /not healthy after 0s, went back to test-a{40}/);
  assert.deepEqual(b.logs().map(f => b.read(f).split('\n')[0]), ['out sellora-backend 1', 'out sellora-backend 2', 'out sellora-frontend 1', 'out sellora-frontend 2']);
});

on('old ones go after 14 days; over 300 MB the oldest go first; the newest stay', make => {
  const b = make(d => {
    mkdirSync(join(d, 'logs'));
    const put = (f, mb, days) => { const p = join(d, 'logs', f); writeFileSync(p, Buffer.alloc(mb * 1048576)); const t = Date.now() / 1000 - days * 86400; utimesSync(p, t, t); };
    put('sellora-backend-a.log.gz', 1, 16); put('sellora-backend-b.log.gz', 160, 10); put('sellora-backend-c.log.gz', 160, 5);
    writeFileSync(join(d, 'logs', 'note.txt'), 'somebody\'s own'); utimesSync(join(d, 'logs', 'note.txt'), 1, 1);
  });
  assert.equal(b.run().status, 0);
  assert.deepEqual(b.logs().map(f => f.replace(/-2026.*/, '-new')), ['note.txt', 'sellora-backend-new', 'sellora-backend-c.log.gz', 'sellora-frontend-new']);
});

on('it never stops a deploy: a full disk, a log that cannot be read, a first deploy with no container, a folder that is a link', make => {
  const full = make(d => writeFileSync(join(d, 'free'), '900\n')), r = full.run();
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(full.logs(), []);
  assert.match(r.stdout, /logs not kept: only 900 MB free on the disk/);
  const broken = make(d => writeFileSync(join(d, 'broken-sellora-backend'), '')), r2 = broken.run();
  assert.equal(r2.status, 0, r2.stderr);
  assert.match(r2.stdout, /logs of sellora-backend not kept/);
  assert.deepEqual(broken.logs().map(f => f.split('-2026')[0]), ['sellora-frontend'], 'no half file is left');
  const first = make(d => { for (const c of ['backend', 'frontend']) writeFileSync(join(d, 'gone-sellora-' + c), ''); writeFileSync(join(d, 'sick'), ''); rmSync(join(d, '.last_good')); });
  assert.match(first.run().stdout, /nothing to go back to, so it was stopped/);
  assert.deepEqual(first.logs(), []);
  const link = make(d => { mkdirSync(join(d, 'elsewhere')); spawnSync('ln', ['-s', join(d, 'elsewhere'), join(d, 'logs')]); });
  assert.equal(link.run().status, 0);
  assert.deepEqual(readdirSync(join(link.dir, 'elsewhere')), []);
});
