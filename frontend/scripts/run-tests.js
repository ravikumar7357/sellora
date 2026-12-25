// TEMPORARY, never merged: only pictures (shares 1 and 2) and the Budgets browser test ten times (share 3).
'use strict';
const cp = require('child_process'), path = require('path');
const FRONT = path.join(__dirname, '..'), at = (process.argv.join(' ').match(/--shard[= ](\d+)/) || [])[1] || '0';
const run = a => cp.spawnSync(process.execPath, a, { cwd: FRONT, encoding: 'utf8', maxBuffer: 1 << 29, timeout: 900000 });
const say = r => { process.stdout.write((r.stdout || '') + (r.stderr || '')); return r.status; };
let bad = 0;
if (at === '1') bad += say(run(['tests/pics.js', FRONT, 'after'])) ? 1 : 0;
if (at === '2') bad += say(run(['tests/pics.js', path.join(FRONT, '..', 'before', 'frontend'), 'before'])) ? 1 : 0;
if (at === '3') for (let i = 0; i < 6; i++) { const r = run(['tests/sellora-budgets-chrome-test.js']); console.log('TRY ' + i + ' exit ' + r.status + '\n' + (r.stdout || '').split('\n').filter(l => /FAIL|passed/.test(l)).join('\n')); bad += r.status ? 1 : 0; }
process.exit(bad ? 1 : 0);
