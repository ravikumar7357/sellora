/* sellora-ci: after a good deploy, deploy-sellora.sh keeps the version before this one and removes the rest (infra/server/deploy-sellora.sh
 * version_before, clean_up), and says so in deploy.log when an image could not be removed. The real script runs here in a folder of its own,
 * with a stand-in `docker` that keeps a list of images.
 *   node --test tools/ */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = readFileSync(join(ROOT, 'infra', 'server', 'deploy-sellora.sh'), 'utf8');
/** 'test b' → test-bbbb… (40) */
const tag = s => s.replace(/^(\w+) (\w)$/, (_, kind, c) => kind + '-' + c.repeat(40));
const short = s => s.replace(/([0-9a-f])\1{39}/g, '$1');

/** `images` holds one repository:tag a line; "compose pull" adds the two of IMAGE_TAG. An image named in `in-use` cannot be removed. A version
 *  of commit eeee… never gets healthy. */
const DOCKER = `#!/bin/bash
cd "$SBOX"
case "$1 $2" in
  "compose pull") for p in backend frontend; do echo "ghcr.io/ravikumar7357/sellora-$p:$IMAGE_TAG"; done | sort -u - images -o images; exit 0 ;;
  "compose up") echo "$IMAGE_TAG" > running; exit 0 ;;
  "image ls") [ -e no-list ] && { echo "Cannot connect to the Docker daemon" >&2; exit 1; }; grep -F "\${@: -1}:" images | sed 's/.*://'; exit 0 ;;
  "image rm")
    for i in "\${@:3}"; do
      if grep -qxF "$i" in-use 2>/dev/null; then printf 'Error response from daemon: conflict:\\n  container 1234 is using it\\n' >&2; exit 1; fi
      grep -vxF "$i" images > left; mv left images
    done; exit 0 ;;
esac
[ "$1" = inspect ] && case "$3" in *Health*) if grep -q eeee running; then echo starting; else echo healthy; fi ;; *) exit 1 ;; esac
exit 0
`;

const on = (name, f) => test(name, t => {
  if (process.platform === 'win32') { t.skip('Windows: CI checks this'); return; }
  const dir = mkdtempSync(join(tmpdir(), 'sellora-clean-'));
  try {
    mkdirSync(join(dir, 'bin'));
    writeFileSync(join(dir, 'bin', 'docker'), DOCKER); chmodSync(join(dir, 'bin', 'docker'), 0o755);
    writeFileSync(join(dir, 'deploy.sh'), SCRIPT.replaceAll('/opt/sellora', dir).replace(/^WAIT_SECONDS=180$/m, 'WAIT_SECONDS=0'));
    for (const x of ['.env', 'images']) writeFileSync(join(dir, x), '');
    const lines = x => readFileSync(join(dir, x), 'utf8').trim().split('\n');
    f({
      dir,
      deploy: s => spawnSync('bash', [join(dir, 'deploy.sh'), tag(s)], { encoding: 'utf8', env: { PATH: join(dir, 'bin') + ':' + process.env.PATH, SBOX: dir } }),
      /** The versions on the disk; both images must hold the same ones. */
      disk: () => {
        const of = p => lines('images').filter(l => l.includes('-' + p + ':')).map(l => short(l.split(':')[1])).sort();
        assert.deepEqual(of('backend'), of('frontend'));
        return of('backend');
      },
      log: () => lines('deploy.log').map(l => short(l.replace(/^\S+ /, ''))).filter(l => !l.startsWith('logs ')),
    });
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

on('the same version sent again, and a test version made live: the version before it stays on the server', b => {
  for (const [v, disk] of [['test a', ['test-a']], ['test b', ['test-a', 'test-b']], ['test b', ['test-a', 'test-b']], ['live b', ['live-b', 'test-a']], ['live b', ['live-b', 'test-a']]]) {
    const r = b.deploy(v);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(b.disk(), disk, v);
  }
  assert.deepEqual(b.log(), ['deployed test-a (before: nothing)', 'deployed test-b (before: test-a)', 'deployed test-b (before: test-a)', 'deployed live-b (before: test-a)', 'deployed live-b (before: test-a)']);
  // a new version: the one before it is b now, and a goes
  b.deploy('test c');
  assert.deepEqual(b.disk(), ['live-b', 'test-c']);
});

on('going back still works: a version that never gets healthy makes way for the last good one; its image goes at the next good deploy', b => {
  b.deploy('test a'); b.deploy('test b'); b.deploy('test b');
  const r = b.deploy('test e');
  assert.equal(r.status, 1);
  assert.equal(short(readFileSync(join(b.dir, 'running'), 'utf8').trim()), 'test-b');
  assert.equal(short(readFileSync(join(b.dir, '.last_good'), 'utf8').trim()), 'test-b');
  assert.deepEqual(b.disk(), ['test-a', 'test-b', 'test-e'], 'nothing is removed by a deploy that failed');
  b.deploy('test b');
  assert.deepEqual(b.disk(), ['test-a', 'test-b']);
  // back to a by hand, then a once more: b is the one before
  b.deploy('test a'); b.deploy('test a');
  assert.deepEqual(b.disk(), ['test-a', 'test-b']);
  assert.equal(b.log().at(-1), 'deployed test-a (before: test-b)');
});

on('no version before is known (deploy.log is gone): nothing is removed', b => {
  b.deploy('test a'); b.deploy('test b');
  rmSync(join(b.dir, 'deploy.log'));
  assert.equal(b.deploy('test b').status, 0);
  assert.deepEqual(b.disk(), ['test-a', 'test-b']);
  assert.deepEqual(b.log(), ['deployed test-b (before: nothing)']);
});

on('a clean-up that fails leaves a line a piece in deploy.log and never fails the deploy', b => {
  b.deploy('test a'); b.deploy('test b');
  const held = 'ghcr.io/ravikumar7357/sellora-backend:' + tag('test a');
  writeFileSync(join(b.dir, 'in-use'), held + '\n');
  const r = b.deploy('test c');
  assert.equal(r.status, 0, r.stderr);
  const why = 'clean-up failed: ghcr.io/ravikumar7357/sellora-backend:test-a is still on the disk: Error response from daemon: conflict: container 1234 is using it';
  assert.deepEqual(b.log().slice(2), [why, 'deployed test-c (before: test-b)']);
  assert.match(short(r.stdout), /clean-up failed[^\n]*\ndeployed test-c/);
  const left = readFileSync(join(b.dir, 'images'), 'utf8');
  assert.ok(left.includes(held) && !left.includes('sellora-frontend:' + tag('test a')), 'the other image is removed all the same');
  // once nothing uses it, the next deploy removes it, and says nothing
  rmSync(join(b.dir, 'in-use'));
  b.deploy('test c');
  assert.deepEqual(b.disk(), ['test-b', 'test-c']);
  assert.deepEqual(b.log().slice(4), ['deployed test-c (before: test-b)']);
  // the list itself cannot be read
  writeFileSync(join(b.dir, 'no-list'), '');
  assert.equal(b.deploy('test d').status, 0);
  assert.deepEqual(b.log().slice(5).map(l => l.split(':')[0]), ['clean-up failed', 'clean-up failed', 'deployed test-d (before']);
});
