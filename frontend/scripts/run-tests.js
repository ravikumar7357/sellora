#!/usr/bin/env node
/* TEMPORARY, side branch only: runs tests/diag.js alone (why the pinned header can be off). Never merged. */
'use strict';
const cp = require('child_process'), path = require('path');
const i = process.argv.indexOf('--shard');
const r = cp.spawnSync(process.execPath, [path.join(__dirname, '..', 'tests', 'diag.js'), i > 0 ? process.argv[i + 1] : '1/1'], { cwd: path.join(__dirname, '..'), stdio: 'inherit', timeout: 900000 });
process.exit(r.status || 0);
