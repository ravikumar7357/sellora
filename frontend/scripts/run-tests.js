// TEMPORARY, never merged: only the pictures of the new browser test, printed to the log (share 1).
'use strict';
const cp = require('child_process'), fs = require('fs'), path = require('path'), os = require('os');
const at = (process.argv.join(' ').match(/--shard[= ](\d+)/) || [])[1] || '0', OUT = path.join(os.tmpdir(), 'pics');
if (at !== '1') process.exit(0);
const r = cp.spawnSync(process.execPath, ['tests/sellora-ads-ad-ids-chrome-test.js'], { cwd: path.join(__dirname, '..'), stdio: 'inherit', timeout: 600000, env: Object.assign({}, process.env, { ADS_SHOTS: OUT }) });
let log = '';
for (const f of fs.readdirSync(OUT).filter(x => x.endsWith('.png'))) { const t = fs.readFileSync(path.join(OUT, f)).toString('base64'); for (let i = 0; i * 4000 < t.length; i++) log += `@@PIC ${f} ${i} ${t.slice(i * 4000, i * 4000 + 4000)}\n`; }
fs.writeFileSync(path.join(OUT, 'log.txt'), log);
cp.spawnSync('cat', [path.join(OUT, 'log.txt')], { stdio: 'inherit' });
process.exit(r.status);
