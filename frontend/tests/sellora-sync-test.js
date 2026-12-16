/* OUR OWN TEST (never touched by the sync): the sync from Pricing-App never overwrites or deletes what we build here.
 * Switched off since 16 Dec 2026: a plain run (and the old --overwrite-page) refuses and writes nothing; --check only
 * reads; --copy (only if Vansh and Vishesh agreed) copies what ONLY Pricing-App changed.
 * Works on a made-up ridhi-apps and frontend in a temp folder; the real ones are not read.
 *   node tests/sellora-sync-test.js */
'use strict';
const fs = require('fs'), path = require('path'), os = require('os');
const { run, status } = require('../scripts/sync-from-pricing-app.js');

let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra ? ' — ' + extra : '')); } };

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'sellora-sync-'));
const RIDHI = path.join(TMP, 'ridhi-apps'), PA = path.join(RIDHI, 'Pricing-App'), FRONT = path.join(TMP, 'frontend');
const put = (root, rel, text) => { const p = path.join(root, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); };
const get = (root, rel) => { const p = path.join(root, rel); return fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null; };
const del = (root, rel) => fs.rmSync(path.join(root, rel));
let FROM = 1;
/* one run of the sync: its exit code and what it printed */
function sync(...args) {
  const lines = [];
  const sha = String(FROM).padStart(40, '0');
  const code = run(args, { front: FRONT, ridhi: RIDHI, log: s => lines.push(s), from: `ridhi-apps dev test ${FROM}\ncommit ${sha}` });
  return { code, out: lines.join('\n') };
}
const record = () => JSON.parse(get(FRONT, 'SYNCED-FILES.json'));

try {
  /* Pricing-App as it is, and our copy of it (the copied test is written with its path fix already made, as the sync does) */
  const A = {
    'src/app/ORDER': 'core/a.js\ncore/b.js\n', 'src/app/core/a.js': 'const A = 1;\n', 'src/app/core/b.js': 'const B = 1;\n',
    'src/app/core/c.js': 'const C = 1;\n', 'src/index.html': '<html>v1</html>\n', 'src/styles.css': 'body{}\n',
    'public/index.html': 'BUILT BY PRICING-APP\n', 'public/p.html': '<p>v1</p>\n',
    'tests/x-test.js': "const p = require('path').join(__dirname, '..', '..', 'Pricing-API', 'Code.gs');\n",
    'tests/sellora-mine-test.js': 'PRICING-APP HAS A FILE WITH OUR NAME\n',
    'docs/d.md': 'doc v1\n',
  };
  for (const [k, v] of Object.entries(A)) put(PA, k, v);
  for (const [k, v] of Object.entries(A)) if (k !== 'public/index.html' && k !== 'tests/sellora-mine-test.js') put(FRONT, k, v);
  put(FRONT, 'tests/x-test.js', "const p = require('path').join((process.env.RIDHI_APPS || require('path').join(__dirname, '..', '..', '..', 'ridhi-apps')), 'Pricing-API', 'Code.gs');\n");
  put(FRONT, 'tests/sellora-mine-test.js', 'OUR OWN TEST\n');
  put(FRONT, 'SYNCED-FROM.txt', `Copied from ridhi-apps dev test 1\ncommit ${'1'.padStart(40, '0')}\n`);

  console.log('no record yet');
  let r = sync('--check');
  ok('without SYNCED-FILES.json the sync copies nothing (exit 2) and says how to get it back', r.code === 2 && /SYNCED-FILES\.json is missing/.test(r.out), r.out);
  r = sync('--copy');
  ok('…a --copy run too', r.code === 2 && get(FRONT, 'src/app/core/a.js') === A['src/app/core/a.js']);
  ok('status() is null without the record (the assemble test then skips its byte check)', status({ front: FRONT, ridhi: RIDHI }) === null);

  console.log('--init');
  put(FRONT, 'src/app/core/b.js', 'const B = 2; // ours\n');
  r = sync('--copy', '--init');
  ok('--init refuses while a copied file differs (we cannot tell who changed it)', r.code === 1 && /differs src\/app\/core\/b\.js/.test(r.out) && !get(FRONT, 'SYNCED-FILES.json'), r.out);
  put(FRONT, 'src/app/core/b.js', A['src/app/core/b.js']);
  r = sync('--copy', '--init');
  const rec0 = record();
  ok('--init on an in-step copy records every copied file as the base', r.code === 0 && Object.keys(rec0.files).length === 9, r.out + ' ' + Object.keys(rec0.files).join(','));
  ok('…with the commit from SYNCED-FROM.txt', rec0.from === '1'.padStart(40, '0'));
  ok('…but not public/index.html (built here) nor a sellora-* file', !('public/index.html' in rec0.files) && !Object.keys(rec0.files).some(k => /sellora-/.test(k)));
  ok('…the copied test is recorded as written here (with its path fix)', rec0.files['tests/x-test.js'] && /^[0-9a-f]{16}$/.test(rec0.files['tests/x-test.js']));
  r = sync('--check');
  ok('in step: --check exits 0', r.code === 0 && /in step with Pricing-App/.test(r.out), r.out);

  console.log('we change, make and remove files here; Pricing-App does not');
  put(FRONT, 'src/app/core/b.js', 'const B = 2; // ours\n');
  put(FRONT, 'src/app/sales/variation-calc.js', 'const VINS = 1;\n');
  put(FRONT, 'src/app/ORDER', 'core/a.js\ncore/b.js\nsales/variation-calc.js\n');
  del(FRONT, 'docs/d.md');
  r = sync('--check');
  ok('--check exits 0: nothing to copy, our own files are kept', r.code === 0 && /in step with Pricing-App \(plus 4 file\(s\) of our own, kept\)/.test(r.out), r.out);
  ok('…and it lists them: changed here, made here, removed here', /ours +src\/app\/core\/b\.js/.test(r.out) && /made +src\/app\/sales\/variation-calc\.js/.test(r.out) && /gone +docs\/d\.md/.test(r.out), r.out);
  const st = status({ front: FRONT, ridhi: RIDHI });
  ok('status(): our src files listed as ours, nothing to take, no clash', st && !st.take.length && !st.clash.length && st.ours.includes('src/app/core/b.js') && st.ours.includes('src/app/sales/variation-calc.js'), JSON.stringify(st));
  r = sync('--copy');
  ok('a --copy run keeps them all: changed file, new file, ORDER, removed doc', r.code === 0 && get(FRONT, 'src/app/core/b.js') === 'const B = 2; // ours\n'
    && get(FRONT, 'src/app/sales/variation-calc.js') === 'const VINS = 1;\n' && /variation-calc/.test(get(FRONT, 'src/app/ORDER')) && get(FRONT, 'docs/d.md') === null, r.out);
  ok('…and sellora-* is never touched, even when Pricing-App has a file of that name', get(FRONT, 'tests/sellora-mine-test.js') === 'OUR OWN TEST\n');
  ok('…and nothing copied means SYNCED-FROM.txt is not rewritten', /commit 0{39}1/.test(get(FRONT, 'SYNCED-FROM.txt')));

  console.log('Pricing-App changes other files');
  FROM = 2;
  put(PA, 'src/app/core/a.js', 'const A = 2; // Pricing-App\n');
  put(PA, 'src/app/core/n.js', 'const N = 1;\n');
  del(PA, 'src/app/core/c.js');
  put(PA, 'public/p.html', '<p>v2</p>\n');
  put(PA, 'public/index.html', 'BUILT BY PRICING-APP v2\n');
  put(PA, 'tests/x-test.js', "const p = require('path').join(__dirname, '..', '..', 'Pricing-API', 'Code.gs'); // v2\n");
  r = sync('--check');
  ok('--check exits 1 and lists what would be copied', r.code === 1 && /changed +src\/app\/core\/a\.js/.test(r.out) && /added +src\/app\/core\/n\.js/.test(r.out)
    && /removed +src\/app\/core\/c\.js/.test(r.out) && /5 file\(s\) changed in Pricing-App since the last copy — copy what you need BY HAND/.test(r.out), r.out);
  ok('…and copies nothing', get(FRONT, 'src/app/core/a.js') === A['src/app/core/a.js']);
  const before = JSON.stringify(record());
  r = sync();
  ok('SWITCHED OFF: a plain run refuses (exit 1), says so, and copies nothing', r.code === 1 && /switched off/.test(r.out) && /BY HAND/.test(r.out)
    && get(FRONT, 'src/app/core/a.js') === A['src/app/core/a.js'] && get(FRONT, 'src/app/core/n.js') === null && JSON.stringify(record()) === before, r.out);
  r = sync('--overwrite-page');
  ok('…--overwrite-page (the old copy that wiped the page edits) refuses too, and copies nothing', r.code === 1 && /--overwrite-page is gone/.test(r.out)
    && get(FRONT, 'src/app/core/a.js') === A['src/app/core/a.js'] && get(FRONT, 'src/app/core/b.js') === 'const B = 2; // ours\n', r.out);
  r = sync('--copy', '--overwrite-page');
  ok('…even next to --copy', r.code === 1 && get(FRONT, 'src/app/core/a.js') === A['src/app/core/a.js'], r.out);
  r = sync('--merged', 'src/app/core/b.js');
  ok('…--merged without --copy refuses too (it would copy the rest)', r.code === 1 && /switched off/.test(r.out) && JSON.stringify(record()) === before, r.out);
  r = sync('--copy');
  ok('a --copy run takes what only Pricing-App changed: changed, added, removed', r.code === 0 && get(FRONT, 'src/app/core/a.js') === 'const A = 2; // Pricing-App\n'
    && get(FRONT, 'src/app/core/n.js') === 'const N = 1;\n' && get(FRONT, 'src/app/core/c.js') === null && get(FRONT, 'public/p.html') === '<p>v2</p>\n', r.out);
  ok('…the copied test gets its path fix again', /process\.env\.RIDHI_APPS/.test(get(FRONT, 'tests/x-test.js')) && /\/\/ v2/.test(get(FRONT, 'tests/x-test.js')));
  ok('…public/index.html is never copied (it is built here)', get(FRONT, 'public/index.html') === null);
  ok('…and keeps every file of ours', get(FRONT, 'src/app/core/b.js') === 'const B = 2; // ours\n' && get(FRONT, 'src/app/sales/variation-calc.js') === 'const VINS = 1;\n'
    && get(FRONT, 'docs/d.md') === null && /variation-calc/.test(get(FRONT, 'src/app/ORDER')));
  const rec1 = record();
  ok('the record moves on: the new commit, the new files, and ours keep their old base', rec1.from === '2'.padStart(40, '0')
    && 'src/app/core/n.js' in rec1.files && !('src/app/core/c.js' in rec1.files) && rec1.files['src/app/core/b.js'] === rec0.files['src/app/core/b.js']
    && rec1.files['docs/d.md'] === rec0.files['docs/d.md'] && !('src/app/sales/variation-calc.js' in rec1.files), JSON.stringify(rec1));
  ok('…and SYNCED-FROM.txt names the commit copied', /commit 0{39}2/.test(get(FRONT, 'SYNCED-FROM.txt')));
  r = sync('--check');
  ok('in step again: --check exits 0', r.code === 0, r.out);

  console.log('both change the same file: a clash');
  FROM = 3;
  put(PA, 'src/app/core/b.js', 'const B = 3; // Pricing-App\n');
  put(PA, 'src/styles.css', 'body{color:red}\n');
  r = sync('--check');
  ok('--check exits 1 and names the clash', r.code === 1 && /clash +src\/app\/core\/b\.js/.test(r.out) && /NOTHING was copied/.test(r.out), r.out);
  ok('…without writing .sync-incoming', !fs.existsSync(path.join(FRONT, '.sync-incoming')));
  r = sync('--copy');
  ok('a --copy run copies NOTHING at all (not even the file only Pricing-App changed) and exits 1', r.code === 1
    && get(FRONT, 'src/app/core/b.js') === 'const B = 2; // ours\n' && get(FRONT, 'src/styles.css') === 'body{}\n', r.out);
  ok('…Pricing-App\'s version is put in .sync-incoming/ for a merge by hand', get(FRONT, '.sync-incoming/src/app/core/b.js') === 'const B = 3; // Pricing-App\n');
  ok('…and it says how to finish: --merged src/app/core/b.js', /--merged src\/app\/core\/b\.js/.test(r.out));
  ok('…the record and SYNCED-FROM.txt are unchanged', JSON.stringify(record()) === JSON.stringify(rec1) && /commit 0{39}2/.test(get(FRONT, 'SYNCED-FROM.txt')));
  put(FRONT, 'src/app/core/b.js', 'const B = 3; // ours, with Pricing-App\'s change\n');
  r = sync('--copy', '--merged', 'frontend\\src\\app\\core\\b.js');
  ok('--merged (any spelling of the path) then copies the rest and keeps our merged file', r.code === 0 && /merged by hand: src\/app\/core\/b\.js/.test(r.out)
    && get(FRONT, 'src/app/core/b.js') === 'const B = 3; // ours, with Pricing-App\'s change\n' && get(FRONT, 'src/styles.css') === 'body{color:red}\n', r.out);
  ok('….sync-incoming is cleared', !fs.existsSync(path.join(FRONT, '.sync-incoming')));
  r = sync('--check');
  ok('…in step again, b.js still ours', r.code === 0 && /ours +src\/app\/core\/b\.js/.test(r.out), r.out);
  r = sync('--copy', '--merged', 'src/app/core/nope.js');
  ok('--merged with a file that is not copied: refused (exit 2)', r.code === 2 && /no such copied file/.test(r.out));

  console.log('more clashes: a file made here and in Pricing-App; removed here, changed there');
  FROM = 4;
  put(PA, 'src/app/sales/variation-calc.js', 'PRICING-APP MADE ONE TOO\n');
  put(PA, 'docs/d.md', 'doc v2\n');
  r = sync('--copy');
  ok('a file made both here and in Pricing-App is a clash; ours is kept', r.code === 1 && /clash +src\/app\/sales\/variation-calc\.js/.test(r.out)
    && get(FRONT, 'src/app/sales/variation-calc.js') === 'const VINS = 1;\n', r.out);
  ok('a file removed here and changed in Pricing-App is a clash too (not put back)', /clash +docs\/d\.md/.test(r.out) && get(FRONT, 'docs/d.md') === null, r.out);
  del(PA, 'src/app/sales/variation-calc.js');
  put(PA, 'docs/d.md', 'doc v1\n');
  r = sync('--check');
  ok('when Pricing-App goes back, there is no clash any more', r.code === 0, r.out);

  console.log('ours changed, Pricing-App removed it');
  del(PA, 'src/app/core/b.js');
  r = sync('--copy');
  ok('a file changed here and removed in Pricing-App: a clash, and ours is not deleted', r.code === 1 && /clash +src\/app\/core\/b\.js/.test(r.out) && get(FRONT, 'src/app/core/b.js') !== null, r.out);
  ok('…nothing to put in .sync-incoming (Pricing-App has no file)', !fs.existsSync(path.join(FRONT, '.sync-incoming', 'src', 'app', 'core', 'b.js')));
  r = sync('--copy', '--merged', 'src/app/core/b.js');
  ok('…--merged keeps ours as a file made here', r.code === 0 && get(FRONT, 'src/app/core/b.js') !== null && !('src/app/core/b.js' in record().files), r.out);
  r = sync('--check');
  ok('…and it is listed as made here', r.code === 0 && /made +src\/app\/core\/b\.js/.test(r.out), r.out);

  console.log('the real record in this repo');
  const real = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'SYNCED-FILES.json'), 'utf8'));
  const keys = Object.keys(real.files);
  ok('frontend/SYNCED-FILES.json exists and names the same commit as SYNCED-FROM.txt',
    real.v === 1 && real.from && fs.readFileSync(path.join(__dirname, '..', 'SYNCED-FROM.txt'), 'utf8').includes('commit ' + real.from));
  ok(`…it has a fingerprint for each copied file (${keys.length}), only in the copied folders, never a sellora-* file nor public/index.html`,
    keys.length > 250 && keys.every(k => /^(src|public|tests|docs|design|templates)\//.test(k) && !/(^|\/)sellora-/.test(k) && k !== 'public/index.html')
    && Object.values(real.files).every(h => /^[0-9a-f]{16}$/.test(h)));
  ok('…in sorted order (small diffs)', keys.join('\n') === [...keys].sort().join('\n'));
  ok('.sync-incoming is not in git', /^frontend\/\.sync-incoming\/$/m.test(fs.readFileSync(path.join(__dirname, '..', '..', '.gitignore'), 'utf8')));
} finally {
  fs.rmSync(TMP, { recursive: true, force: true });
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
