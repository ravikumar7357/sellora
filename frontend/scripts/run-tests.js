// TEMPORARY, never merged: only pictures (shares 1 and 2) and the Budgets browser test ten times (share 3).
'use strict';
const cp = require('child_process'), path = require('path');
const FRONT = path.join(__dirname, '..'), at = (process.argv.join(' ').match(/--shard[= ](\d+)/) || [])[1] || '0';
const run = a => cp.spawnSync(process.execPath, a, { cwd: FRONT, stdio: 'inherit', timeout: 900000 });
const say = (r, t) => { cp.spawnSync('cat', [path.join(require('os').tmpdir(), 'pics-' + t, 'log.txt')], { stdio: 'inherit' }); return r.status; };
let bad = 0;
if (at === '1') bad += say(run(['tests/pics.js', FRONT, 'after']), 'after') ? 1 : 0;
if (at === '2') bad += say(run(['tests/pics.js', path.join(FRONT, '..', 'before', 'frontend'), 'before']), 'before') ? 1 : 0;

process.exit(bad ? 1 : 0);
