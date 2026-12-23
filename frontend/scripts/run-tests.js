#!/usr/bin/env node
/* TEMPORARY, side branch only: pictures of the Overview before (f0b1125, without PR 4) and after, for the pull request. Never merged. */
'use strict';
const cp = require('child_process'), path = require('path'), fs = require('fs');
const i = process.argv.indexOf('--shard'), k = Number((i > 0 ? process.argv[i + 1] : '1/1').split('/')[0]);
const here = path.join(__dirname, '..'), sh = (c, a, cwd) => cp.spawnSync(c, a, { cwd: cwd || here, stdio: 'inherit', timeout: 600000 }).status || 0;
if (k > 2) { console.log('pictures only: nothing in this share'); process.exit(0); }
let root = here;
if (k === 2) {
  const old = path.join(here, '..', '..', 'sellora-before');
  if (sh('git', ['fetch', '-q', '--depth', '1', 'origin', 'f0b112514cb3f0bce760ce2fea410334c73e3492'])) process.exit(1);
  if (sh('git', ['worktree', 'add', '-q', old, 'FETCH_HEAD'])) process.exit(1);
  root = path.join(old, 'frontend');
  fs.copyFileSync(path.join(here, 'tests', 'pics.js'), path.join(root, 'tests', 'pics.js'));
}
process.exit(sh(process.execPath, [path.join(root, 'tests', 'pics.js'), k === 2 ? 'before' : 'after'], root));
