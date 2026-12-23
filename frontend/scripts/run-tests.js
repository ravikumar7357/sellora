#!/usr/bin/env node
/* TEMPORARY, side branch only (never merged): the screens outside Advertising, before and with the Budgets page. */
'use strict';
const path = require('path'), cp = require('child_process');
if (!/^1\//.test(process.argv[process.argv.indexOf('--shard') + 1] || '1/1')) { console.log('nothing here'); process.exit(0); }
const r = cp.spawnSync(process.execPath, [path.join(__dirname, '..', 'tests', 'sellora-same-pages-chrome-test.js')], { stdio: 'inherit' });
process.exit(r.status || 0);
