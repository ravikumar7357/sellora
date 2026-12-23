#!/usr/bin/env node
/* TEMPORARY, side branch only (ui/new-logo-pictures): the new logo, before and after. Never merged. */
'use strict';
const cp = require('child_process'), path = require('path'), fs = require('fs');
const i = process.argv.indexOf('--shard'), k = (i > 0 ? process.argv[i + 1] : '1/1').split('/')[0];
for (const j of JSON.parse(fs.readFileSync(path.join(__dirname, 'logo-jobs.json'), 'utf8'))[k] || []) cp.spawnSync(process.execPath, [path.join(__dirname, '..', 'tests', 'logo-walk.js'), ...j], { stdio: 'inherit', timeout: 1300000 });
