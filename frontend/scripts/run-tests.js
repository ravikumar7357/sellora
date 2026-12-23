#!/usr/bin/env node
/* TEMPORARY, side branch only (tmp/plr-diag): measures Parent Performance on GitHub's machine. Never merged. */
'use strict';
const cp = require('child_process'), path = require('path');
const i = process.argv.indexOf('--shard'), k = (i > 0 ? process.argv[i + 1] : '1/1').split('/')[0];
const D = 'plr-diag.js', JOBS = { 1: [D, 'standin', 'after', '1280,1366,1440'], 2: [D, 'inter', 'after', '1280,1366,1440'], 3: [D, 'inter', 'after', '1536,1600,1680,1920,390'], 4: [D, 'inter', 'before', '1280,1366,1600,390'], 5: [D, 'standin', 'after', '1536,1600,1680,1920'], 6: [D, 'inter', 'after', '1200,1024,800'] };
if (JOBS[k]) cp.spawnSync(process.execPath, [path.join(__dirname, '..', 'tests', JOBS[k][0]), ...JOBS[k].slice(1)], { stdio: 'inherit', timeout: 1200000 });
