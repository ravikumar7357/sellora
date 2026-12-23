#!/usr/bin/env node
/* TEMPORARY, side branch only (ads/new-look-pictures): pictures of the Advertising pages. Never merged. */
'use strict';
const cp = require('child_process'), path = require('path'), fs = require('fs');
const i = process.argv.indexOf('--shard'), k = (i > 0 ? process.argv[i + 1] : '1/1').split('/')[0];
const JOBS = JSON.parse(fs.readFileSync(path.join(__dirname, 'look-jobs.json'), 'utf8'))[k] || [];
for (const j of JOBS) cp.spawnSync(process.execPath, [path.join(__dirname, '..', 'tests', j[0]), ...j.slice(1)], { stdio: 'inherit', timeout: 800000 });
