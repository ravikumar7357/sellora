/* OUR OWN TEST: the Docker build's "ERP data" step (vendor/erp-data/build.js, a copy of ridhi-apps' shared/erp-data) on the
 * page this repo builds. Old Sellora's deploy runs the same step; the new page must take it too.
 *   node tests/sellora-erp-data-test.js */
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process');
const { assemble } = require('../scripts/assemble.js');

const FRONT = path.join(__dirname, '..'), VENDOR = path.join(FRONT, 'vendor', 'erp-data');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra ? ' — ' + extra : '')); } };

ok('vendor/erp-data holds build.js, layer.js, mode.json and FROM.txt', ['build.js', 'layer.js', 'mode.json', 'FROM.txt'].every(f => fs.existsSync(path.join(VENDOR, f))));
ok('mode.json says "supabase" (otherwise the step leaves the page on Firebase)', JSON.parse(fs.readFileSync(path.join(VENDOR, 'mode.json'), 'utf8')).data === 'supabase');
const docker = fs.readFileSync(path.join(FRONT, 'Dockerfile'), 'utf8');
ok('the Dockerfile runs the step after the page is assembled', docker.indexOf('node vendor/erp-data/build.js sellora public/index.html') > docker.indexOf('RUN node scripts/assemble.js'));
ok('…and it is preview unless ERP_DATA_REF is set', /ARG ERP_DATA_REF=""/.test(docker));

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sellora-erp-data-'));
function build(ref) {
  const f = path.join(dir, 'index.html');
  fs.writeFileSync(f, assemble());
  const r = cp.spawnSync(process.execPath, [path.join(VENDOR, 'build.js'), 'sellora', f], { encoding: 'utf8', env: Object.assign({}, process.env, { GITHUB_REF: ref, GITHUB_SHA: '' }) });
  return { r, html: r.status === 0 ? fs.readFileSync(f, 'utf8') : '' };
}

const pre = build('');
ok('the step runs on this page (no "expected N change(s)")', pre.r.status === 0, (pre.r.stderr || '').split('\n').find(l => /Error/.test(l)));
const cfg = (pre.html.match(/window\.__R1_DATA = (\{.*?\});/) || [])[1];
ok('the layer is put first on the page, in PREVIEW by default', cfg && JSON.parse(cfg).mode === 'preview' && JSON.parse(cfg).app === 'sellora');
ok('…before the backend switch (the switch then wraps the layer)', pre.html.indexOf('window.__R1_DATA') < pre.html.indexOf('Sellora backend switch'));
ok('Firestore reads go to ERP data (fs_get, fs_list)', /__r1Rpc\('fs_get'/.test(pre.html) && /__r1Rpc\('fs_list'/.test(pre.html));
ok('runTransaction is handled, not refused', /const runTransaction = async \(db, fn\)/.test(pre.html));
ok('config/* (the API keys) still reads Firebase', /__r1IsKeyDoc\(ref\) \? __real_getDoc\(ref\)/.test(pre.html));

/* every module script parses */
const mods = [...pre.html.matchAll(/<script type="module">([\s\S]*?)<\/script>/g)];
let parsed = 0;
mods.forEach((m, i) => { const f = path.join(dir, `m${i}.mjs`); fs.writeFileSync(f, m[1]); if (cp.spawnSync(process.execPath, ['--check', f]).status === 0) parsed++; });
ok(`the page's module script(s) parse after the step (${parsed}/${mods.length})`, mods.length >= 1 && parsed === mods.length);

const live = build('refs/heads/main');
const lcfg = (live.html.match(/window\.__R1_DATA = (\{.*?\});/) || [])[1];
ok('ERP_DATA_REF=refs/heads/main → LIVE', live.r.status === 0 && lcfg && JSON.parse(lcfg).mode === 'live');

fs.rmSync(dir, { recursive: true, force: true });
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
