#!/usr/bin/env node
/* TEMPORARY, side branch only: pictures of the Today page with made-up figures, and its browser check alone. Never merged. */
'use strict';
const cp = require('child_process'), path = require('path');
const i = process.argv.indexOf('--shard'), k = Number((i > 0 ? process.argv[i + 1] : '1/1').split('/')[0]);
const here = path.join(__dirname, '..');
const JOBS = { 1: ['pics.js'], 2: ['sellora-ads-today-chrome-test.js'] };
if (!JOBS[k]) { console.log('nothing in this share'); process.exit(0); }
process.exit(JOBS[k].reduce((bad, f) => cp.spawnSync(process.execPath, [path.join(here, 'tests', f)], { cwd: here, stdio: 'inherit', timeout: 600000 }).status || bad, 0));
