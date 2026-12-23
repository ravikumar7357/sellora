#!/usr/bin/env node
/* TEMPORARY, side branch only: pictures of Search Term Analysis with made-up figures. Never merged. */
'use strict';
const cp = require('child_process'), path = require('path');
const i = process.argv.indexOf('--shard'), k = Number((i > 0 ? process.argv[i + 1] : '1/1').split('/')[0]);
const here = path.join(__dirname, '..');
if (k !== 1) { console.log('nothing in this share'); process.exit(0); }
process.exit(cp.spawnSync(process.execPath, [path.join(here, 'tests', 'pics.js')], { cwd: here, stdio: 'inherit', timeout: 900000 }).status || 0);
