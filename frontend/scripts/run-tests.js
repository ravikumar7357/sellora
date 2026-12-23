#!/usr/bin/env node
/* TEMPORARY, side branch only: pictures of the Today page with made-up figures, and the browser checks of the Advertising pages with Today, Budgets
 * and the side-by-side table together. Never merged. */
'use strict';
const cp = require('child_process'), path = require('path');
const i = process.argv.indexOf('--shard'), k = Number((i > 0 ? process.argv[i + 1] : '1/1').split('/')[0]);
const here = path.join(__dirname, '..');
const JOBS = { 1: ['pics.js', 'sellora-budgets-chrome-test.js'], 2: ['sellora-ads-today-chrome-test.js', 'sellora-ads-overview-chrome-test.js'], 3: ['sellora-same-pages-chrome-test.js'],
  4: ['sellora-ads-controls-chrome-test.js', 'sellora-ads-look-chrome-test.js'], 5: ['sellora-ads-clean-chrome-test.js', 'sellora-ads-speed-chrome-test.js', 'sellora-ads-loading-chrome-test.js'], 6: ['sellora-sidebar-chrome-test.js'] };
if (!JOBS[k]) { console.log('nothing in this share'); process.exit(0); }
process.exit(JOBS[k].reduce((bad, f) => { console.log('\n######## ' + f); return cp.spawnSync(process.execPath, [path.join(here, 'tests', f)], { cwd: here, stdio: 'inherit', timeout: 900000 }).status || bad; }, 0));
