/* sellora-ci: the shared droplet's files (infra/server/) keep their promises — checked on every PC and in CI.
 *   node --test tools/
 * No Docker on a PC: the image part (busybox wget inside both images) runs only where INFRA_IMAGES names the built
 * images (CI's docker job: INFRA_IMAGES="sellora-backend:ci sellora-frontend:ci"). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SERVER = join(ROOT, 'infra', 'server');
const read = (...p) => readFileSync(join(ROOT, ...p), 'utf8');
const COMPOSE = read('infra', 'server', 'docker-compose.yml');
const SCRIPTS = ['deploy-sellora.sh', 'setup-deploy-sellora-user.sh', 'install-front-door.sh', 'sellora'];
const DOOR = read('infra', 'server', 'front-door-sellora.conf');

/** The lines of one service in the compose file (from "  <name>:" to the next two-space key). */
function service(name) {
  const lines = COMPOSE.split('\n');
  const i = lines.indexOf('  ' + name + ':');
  assert.ok(i >= 0, 'service ' + name + ' is in the compose file');
  const out = [];
  for (let j = i + 1; j < lines.length && !/^ {0,2}\S/.test(lines[j]); j++) out.push(lines[j]);
  return out.join('\n');
}
const code = text => text.split('\n').filter(l => !/^\s*#/.test(l)).join('\n');   // the lines that run (no comments)
const names = text => text.split('\n').map(l => l.match(/^([A-Z][A-Z0-9_]*)=/)).filter(Boolean).map(m => m[1]);

test('compose: two services, no published port, on the external edge network, the switches forced', () => {
  assert.doesNotMatch(COMPOSE, /^\s*ports\s*:/m, 'no ports: line, ever');
  assert.match(COMPOSE, /^name: sellora$/m);
  assert.match(COMPOSE, /^networks:\n {2}edge:\n {4}external: true$/m);
  const be = service('sellora-backend'), fe = service('sellora-frontend');
  assert.match(be, /container_name: sellora-backend\n/);
  assert.match(fe, /container_name: sellora-frontend\n/);
  assert.match(be, /networks: \[default, edge\]/);
  assert.match(fe, /networks: \[edge\]/);
  assert.match(be, /env_file: \.env\n/);
  for (const [k, v] of [['AMAZON_WRITES', '"0"'], ['MAIL_OUT', '"0"'], ['TIMERS', '"1"'], ['NODE_ENV', 'production']]) {
    assert.match(be, new RegExp('^ {6}' + k + ': ' + v + '$', 'm'), k + ' is forced to ' + v);
  }
  assert.match(be, /^ {6}JOB_MAILS: "\$\{JOB_MAILS:-0\}"$/m, 'mails about failed jobs: a switch of its own, off unless .env says 1');
  for (const [s, mem] of [[be, '1g'], [fe, '128m']]) {
    assert.match(s, /read_only: true/);
    assert.match(s, /- no-new-privileges:true/);
    assert.match(s, /cap_drop: \[ALL\]/);
    assert.match(s, new RegExp('mem_limit: ' + mem + '\\n'));
    assert.match(s, new RegExp('memswap_limit: ' + mem + '\\n'), 'never the droplet\'s swap');
    assert.match(s, /image: ghcr\.io\/ravikumar7357\/sellora-(backend|frontend):\$\{IMAGE_TAG:\?/, 'no "latest": IMAGE_TAG must be set');
  }
  assert.match(be, /options: \{ max-size: "20m", max-file: "10", compress: "true" \}/, 'the backend\'s log: weeks, packed');
  assert.match(fe, /options: \{ max-size: "10m", max-file: "5", compress: "true" \}/);
  assert.match(be, /test: \["CMD", "wget", "-q", "-O", "\/dev\/null", "http:\/\/127\.0\.0\.1:3000\/health"\]/);
  assert.match(fe, /test: \["CMD", "wget", "-q", "-O", "\/dev\/null", "http:\/\/127\.0\.0\.1:8080\/healthz"\]/);
});

test('listing from Amazon (docs/fill-listing.md): TIMERS forced to 1 with the reason; health warns on writes / mail and on MIRROR_SKIP names outside the listing caches', () => {
  const be = service('sellora-backend');
  assert.match(be, /# TIMERS = 1 \(19 Dec 2026, reviewed: "listing from Amazon", docs\/fill-listing\.md\)/);
  const c = read('infra', 'server', 'sellora');
  assert.match(c, /for \(const k of \["AMAZON_WRITES", "MAIL_OUT"\]\) if \(s\[k\] !== "0"\)/);
  const m = c.match(/const LISTING = (\[[^\]]*\]);/);
  assert.ok(m, 'health names the listing caches');
  assert.equal(JSON.parse(m[1]).length, 6, 'the six listing caches (backend/test/listing-fill.test.ts checks they match the code)');
  assert.match(c, /WARNING {5}MIRROR_SKIP names caches outside the listing scope/);
});

test('both images are Alpine (their busybox wget is what the health checks use)', () => {
  for (const f of [['backend', 'Dockerfile'], ['frontend', 'Dockerfile']]) {
    const froms = read(...f).split('\n').filter(l => /^FROM /.test(l));
    assert.match(froms[froms.length - 1], /-alpine\b/, f.join('/') + ': the final image is Alpine');
  }
  assert.match(read('backend', 'Dockerfile'), /^HEALTHCHECK .* CMD wget -q -O \/dev\/null http:\/\/127\.0\.0\.1:3000\/health/m);
  assert.match(read('frontend', 'Dockerfile'), /^HEALTHCHECK .* CMD wget /m);
});

test('both BUILT images really have wget (CI only: INFRA_IMAGES)', t => {
  const images = (process.env.INFRA_IMAGES || '').split(/\s+/).filter(Boolean);
  if (!images.length) { t.skip('no INFRA_IMAGES (no Docker on a PC): CI\'s docker job runs this'); return; }
  assert.equal(images.length, 2, 'the backend and the frontend image');
  for (const img of images) {
    const r = spawnSync('docker', ['run', '--rm', '--entrypoint', 'sh', img, '-c', 'command -v wget && wget --help 2>&1 | head -n 1'], { encoding: 'utf8' });
    assert.equal(r.status, 0, img + ' has no wget: ' + (r.stderr || r.stdout));
    assert.match(r.stdout, /wget/, img);
  }
});

test('server .env.example: names only, the same names as the top .env.example except those set elsewhere', () => {
  const server = read('infra', 'server', '.env.example'), top = read('.env.example');
  for (const l of server.split('\n')) assert.ok(l === '' || l.startsWith('#') || /^[A-Z][A-Z0-9_]*=$/.test(l), 'not a name-only line: ' + l);
  const ELSEWHERE = ['NODE_ENV', 'HOST', 'PORT', 'AMAZON_WRITES', 'MAIL_OUT', 'TIMERS', 'SELLORA_COMMIT', 'SELLORA_BUILT_AT', 'PARITY_NEW_URL'];
  assert.deepEqual(names(server), names(top).filter(n => !ELSEWHERE.includes(n)));
  for (const n of ['ERP_SYNC_URL', 'ERP_SYNC_TOKEN', 'STOCK_SOURCE']) assert.ok(names(server).includes(n), n);
});

test('every server file: Unix line endings; the scripts start with bash and stop on the first error', () => {
  for (const f of readdirSync(SERVER)) assert.ok(!readFileSync(join(SERVER, f), 'utf8').includes('\r'), f + ' has a Windows line ending');
  for (const f of SCRIPTS) {
    const s = read('infra', 'server', f);
    assert.ok(s.startsWith('#!/bin/bash\n'), f);
    assert.match(s, /^set -euo pipefail$/m, f);
  }
});

test('NEVER in a server script: installing Docker, firewall, certbot, upgrades, reboots, another project\'s folder', () => {
  const NEVER = [
    /\bapt(-get)?\b/, /\bufw\b/, /\biptables\b/, /\bcertbot\b/, /\breboot\b/, /\bshutdown\b/, /\bsystemctl\b/, /get\.docker\.com/,
    /\bsnap\b/, /\bprune\b/, /docker network (create|rm)/, /\/opt\/edge\/docker-compose/,
  ];
  // the only /opt places a script may name: Sellora's own folder, its own front-door file, the front door's folder (to
  // check it is there and that no other file answers our name) and the certificates (to check ours exists)
  const OPT_OK = /^\/opt\/(sellora\b.*|edge\/conf\.d(\/sellora\.conf)?|edge\/letsencrypt\/live\/?)$/;
  for (const f of SCRIPTS) {
    const c = code(read('infra', 'server', f));
    for (const re of NEVER) assert.doesNotMatch(c, re, f + ' must never do: ' + re);
    for (const p of c.match(/\/opt\/[A-Za-z0-9_./-]*/g) || []) assert.match(p.replace(/[.,]$/, ''), OPT_OK, f + ' names ' + p);
  }
});

test('deploy-sellora.sh takes only test-<commit> / live-<commit>; the deploy logins run one command each', () => {
  const d = read('infra', 'server', 'deploy-sellora.sh'), s = read('infra', 'server', 'setup-deploy-sellora-user.sh');
  assert.ok(d.includes('[[ "$TAG" =~ ^(test|live)-[0-9a-f]{40}$ ]]'));
  assert.match(d, /IMAGE_TAG="\$OLD" docker compose up -d/, 'goes back to the last good tag');
  assert.ok(s.includes(`opts='restrict,command="sudo -n /opt/sellora/deploy-sellora.sh \\"$SSH_ORIGINAL_COMMAND\\""'`));
  assert.ok(s.includes(`opts='restrict,pty,command="sudo -n /opt/sellora/sellora --ssh \\"$SSH_ORIGINAL_COMMAND\\""'`));
  assert.ok(s.includes('if [ -f "$base/ops-keys.pub" ]; then'), 'sellora-ops is optional');
  assert.match(s, /sudo_rule "\$user" "\$base\/deploy-sellora\.sh" \/etc\/sudoers\.d\/sellora-deploy/);
  assert.match(s, /sudo_rule "\$user" "\$base\/sellora" \/etc\/sudoers\.d\/sellora-ops/);
  assert.match(s, /visudo -cf/);
  // the sellora command checks every word, takes the ssh words as ONE argument, never uses eval, refuses --record
  const c = code(read('infra', 'server', 'sellora'));
  assert.doesNotMatch(c, /\beval\b/);
  assert.match(c, /WORD='\^\[A-Za-z0-9\._:=,\/@\+-\]\+\$'/);
  assert.match(c, /--record\) \|\| refuse|!= --record \] \|\| refuse/);
  for (const w of ['health', 'logs', 'erp-copy|mirror|reimb|adsjobs|job-runs|keywords', 'copy-once', 'parity']) assert.match(c, new RegExp('^ {2}' + w.replace(/\|/g, '\\|') + '\\)', 'm'), w);
  // copy-once: the hand exports mounted READ-ONLY, the folder fixed, the token only through the environment
  assert.ok(c.includes('envs=(-v /opt/sellora/copy-in:/copy-in:ro)'));
  assert.match(c, /--from\) refuse/);
  assert.ok(c.includes('envs+=(-e COPY_ID_TOKEN)'));
});

test('front door: its own subdomain file — page at /, backend at /backend/, 16 MB, /backend/events not buffered, no query values in the log', () => {
  const c = code(DOOR);
  const names = [...c.matchAll(/server_name ([^;]+);/g)].map(m => m[1]);
  assert.equal(names.length, 2);
  assert.equal(new Set(names).size, 1, 'one name');
  const [name] = names;
  assert.ok(c.includes(`ssl_certificate     /etc/letsencrypt/live/${name}/fullchain.pem;`));
  assert.ok(c.includes(`ssl_certificate_key /etc/letsencrypt/live/${name}/privkey.pem;`));
  assert.doesNotMatch(c, /default_server/, 'never the default for other names');
  assert.match(c, /client_max_body_size 16m;/);
  assert.match(c, /^\s*http2 on;$/m, 'HTTP/2: each open page holds one live-updates connection');
  assert.equal((c.match(/access_log \/var\/log\/nginx\/access\.log sellora_noquery;/g) || []).length, 2, 'both servers log without query values');
  assert.match(c, /log_format sellora_noquery '[^']*\$uri[^']*';/);
  assert.doesNotMatch(c.match(/log_format sellora_noquery '([^']*)'/)[1], /\$request\b|\$args|\$query_string|\$request_uri/);
  const events = c.match(/location \/backend\/events \{([^}]*)\}/)[1];
  for (const d of ['proxy_buffering off;', 'gzip off;', 'proxy_set_header Connection "";', 'proxy_set_header Host $host;']) assert.ok(events.includes(d), d);
  assert.match(c, /location \/backend\/ \{[^}]*rewrite \^\/backend\/\(\.\*\)\$ \/\$1 break;[^}]*proxy_pass \$sellora_backend;/);
  assert.match(c, /set \$sellora_backend http:\/\/sellora-backend:3000;/);
  assert.match(c, /location \/ \{\s*set \$sellora_page http:\/\/sellora-frontend:8080;\s*proxy_pass \$sellora_page;/);
  const inst = read('infra', 'server', 'install-front-door.sh');
  assert.match(inst, /^live=\$dir\/sellora\.conf$/m);
  assert.match(inst, /if docker exec edge-nginx nginx -t; then\n\s*docker exec edge-nginx nginx -s reload/, 'reload only after the test passed');
  assert.match(inst, /put_back\n/, 'refused → put back');
});

test('the scripts pass bash -n (where bash is the real one: Linux / CI)', t => {
  if (process.platform === 'win32') { t.skip('Windows: CI checks this'); return; }
  for (const f of SCRIPTS) {
    const r = spawnSync('bash', ['-n', join(SERVER, f)], { encoding: 'utf8' });
    assert.equal(r.status, 0, f + ': ' + r.stderr);
  }
});

test('both deploy workflows do their SSH through .github/scripts/sellora-ssh.sh (checked first, then the deploy)', t => {
  const SSH = '.github/scripts/sellora-ssh.sh';
  const s = read('.github', 'scripts', 'sellora-ssh.sh');
  assert.ok(!s.includes('\r'), SSH + ' has a Windows line ending');
  assert.ok(s.startsWith('#!/usr/bin/env bash\n'), SSH);
  assert.match(s, /^set -euo pipefail$/m, SSH);
  assert.match(s, /^trap 'rm -rf "\$work"' EXIT/m, 'the private key is deleted even when ssh fails');
  assert.match(s, /-o StrictHostKeyChecking=yes -o UserKnownHostsFile="\$known"/, 'never trusts an unknown host');
  assert.match(s, /deploy-sellora@"\$HOST" "\$1"/);
  for (const [f, tag] of [['deploy-test.yml', '"test-$COMMIT"'], ['deploy-live.yml', '"live-$COMMIT"']]) {
    const w = read('.github', 'workflows', f);
    const check = w.indexOf('      - name: Deploy secrets are readable\n'), checkout = w.indexOf('      - uses: actions/checkout@v4\n');
    assert.ok(checkout >= 0 && check > checkout, f + ': the secrets are checked right after the checkout');
    assert.ok(w.includes('        run: bash ' + SSH + '\n'), f + ': the check step');
    assert.ok(w.includes('        run: bash ' + SSH + ' ' + tag + '\n'), f + ': the deploy step');
    assert.equal((w.match(/^ {10}KEY: \$\{\{ secrets\.SELLORA_DEPLOY_SSH_KEY \}\}$/gm) || []).length, 2, f + ': the key reaches only the two script steps');
    assert.doesNotMatch(w, /~\/\.ssh|\bssh -/, f + ': no ssh of its own');
  }
  if (process.platform === 'win32') { t.skip('Windows: CI runs bash -n'); return; }
  const r = spawnSync('bash', ['-n', join(ROOT, '.github', 'scripts', 'sellora-ssh.sh')], { encoding: 'utf8' });
  assert.equal(r.status, 0, SSH + ': ' + r.stderr);
});

test('deploy TEST starts by itself only after CI passed on a push to main; deploy LIVE stays by hand', () => {
  const w = read('.github', 'workflows', 'deploy-test.yml');
  assert.match(w, /^ {2}workflow_dispatch:$/m, 'still runnable by hand');
  assert.match(w, /^ {2}workflow_run:\n {4}workflows: \['Sellora — CI'\]\n {4}types: \[completed\]\n {4}branches: \[main\]$/m, 'after CI, main only');
  for (const cond of ["github.event.workflow_run.conclusion == 'success'", "github.event.workflow_run.event == 'push'",
    "github.event.workflow_run.head_branch == 'main'", "needs.checks.result == 'success'"])
    assert.ok(w.includes(cond), 'deploy runs only when: ' + cond);
  assert.match(w, /^ {6}COMMIT: \$\{\{ github\.event\.workflow_run\.head_sha \|\| github\.sha \}\}$/m, 'deploys the commit CI checked');
  assert.match(w, /^ {10}ref: \$\{\{ github\.event\.workflow_run\.head_sha \|\| github\.sha \}\}$/m, '…and checks out that commit');
  assert.doesNotMatch(w, /test-\$\{\{ github\.sha \}\}/, 'no tag from github.sha (on workflow_run it is main now, not the checked commit)');
  assert.match(w, /^concurrency:\n {2}group: sellora-deploy-test\n {2}cancel-in-progress: false$/m, 'one deploy at a time, never cut off');
  const l = read('.github', 'workflows', 'deploy-live.yml');
  assert.doesNotMatch(l, /^\s+(workflow_run|push|schedule):/m, 'deploy LIVE has no automatic trigger');
});
