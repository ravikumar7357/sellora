/* ONE-OFF CHECK, only on the branch ads/check-other-pages: the grid's browser test 5 times on this branch and 5 times on main. */
'use strict';
const cp = require('child_process'), os = require('os'), path = require('path');
const ROOT = path.resolve(__dirname, '..', '..'), WT = path.join(os.tmpdir(), 'sellora-main'), MAIN = process.env.MAIN_SHA || 'd9714e69c4b7162aa1099391e99e177a37715afb';
if (!process.env.CI) { console.log('0 passed, 0 failed (skipped)'); process.exit(0); }
const sh = (c, a, o) => cp.execFileSync(c, a, Object.assign({ cwd: ROOT, encoding: 'utf8' }, o));
sh('git', ['fetch', '--no-tags', '--depth=1', 'origin', MAIN]);
sh('git', ['worktree', 'add', '--detach', WT, MAIN]);
sh(process.execPath, ['frontend/scripts/assemble.js'], { cwd: WT });
let bad = 0;
for (const [name, dir] of [['this branch', ROOT], ['main', WT]]) {
  const out = [];
  for (let i = 0; i < 5; i++) {
    const r = cp.spawnSync(process.execPath, [path.join(dir, 'frontend/tests/sellora-grid-chrome-test.js')], { cwd: path.join(dir, 'frontend'), encoding: 'utf8', timeout: 120000 });
    const f = ((r.stdout || '') + (r.stderr || '')).split('\n').filter(l => /^\s*FAIL/.test(l)).map(l => l.trim().slice(0, 300));
    out.push(r.status === 0 ? 'pass' : 'FAIL ' + f.join(' / '));
    if (r.status !== 0 && dir === ROOT) bad++;
  }
  console.log(`MEASURED the grid test on ${name}: ${out.join(' | ')}`);
}
console.log(`${bad ? 0 : 1} passed, ${bad ? 1 : 0} failed`);
process.exit(bad ? 1 : 0);
