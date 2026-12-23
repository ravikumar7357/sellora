#!/usr/bin/env node
/* TEMPORARY, side branch only (ads/names-pictures): the words and pictures of the Advertising pages. Never merged. */
'use strict';
const cp = require('child_process'), path = require('path');
const i = process.argv.indexOf('--shard'), k = Number((i > 0 ? process.argv[i + 1] : '1/1').split('/')[0]);
const JOBS = { 1: ['text', 'pc', 'text'], 2: ['pics', 'pc', 'pics'], 3: ['pics', 'phone', 'pics'] };
if (k === 4) process.exit(cp.spawnSync(process.execPath, [path.join(__dirname, '..', 'tests', 'sellora-same-pages-chrome-test.js')], { stdio: 'inherit', timeout: 900000 }).status || 0);   // the pages outside Advertising, against main
if (!JOBS[k]) { console.log('nothing in this share'); process.exit(0); }
process.exit(cp.spawnSync(process.execPath, [path.join(__dirname, '..', 'tests', 'names-walk.js'), ...JOBS[k]], { stdio: 'inherit', timeout: 800000 }).status || 0);
