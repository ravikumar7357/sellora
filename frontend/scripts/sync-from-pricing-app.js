#!/usr/bin/env node
/* SWITCHED OFF (16 Dec 2026): new Sellora owns its page now (decision "New Sellora owns its page (DevB)"). frontend/src,
 * frontend/public and frontend/tests are edited HERE, and a fix made later in ridhi-apps is copied over BY HAND.
 * A plain run therefore refuses: copying would overwrite the page edits made in this repo.
 *   node frontend/scripts/sync-from-pricing-app.js --check        still works: lists the files that differ from
 *                                                                  Pricing-App (handy when copying a fix by hand)
 *   node frontend/scripts/sync-from-pricing-app.js --overwrite-page   the old full copy. Do NOT use it unless both
 *                                                                  Vansh and Vishesh agreed: it wipes this repo's page edits.
 *
 * ONE-WAY COPY (how it worked until 16 Dec): ridhi-apps/Pricing-App (today's Sellora) → this repo's frontend/. Never writes anything in ridhi-apps.
 *
 *   node frontend/scripts/sync-from-pricing-app.js            copy, and print what changed
 *   node frontend/scripts/sync-from-pricing-app.js --check    only say what WOULD change; exit 1 if anything would
 *
 * WHERE ridhi-apps IS: the folder next to this repo (…/ridhi-apps beside …/sellora), or the path in RIDHI_APPS.
 * Pull ridhi-apps first (the branch you want to copy, usually devA or dev); the commit copied is written to
 * frontend/SYNCED-FROM.txt.
 *
 * What is copied (byte for byte, except the test path fixes below):
 *   Pricing-App/src/        → frontend/src/        (the app's source: page, styles, src/app/<group>/*.js, ORDER)
 *   Pricing-App/public/*    → frontend/public/     (every static page and file, NOT index.html: scripts/assemble.js builds it)
 *   Pricing-App/tests/      → frontend/tests/      (the test suites; files named sellora-* are ours and never touched)
 *   Pricing-App/docs/       → frontend/docs/       (Sellora's own notes: flat file, listing word rules, sales metrics)
 *   Pricing-App/design/     → frontend/design/
 *   Pricing-App/templates/  → frontend/templates/
 * NOT copied: Pricing-App's Firebase settings and database rules (firebase.json, .firebaserc, firestore.rules,
 * database.rules*.json, rules/). They belong to today's live Firebase project and are deployed from ridhi-apps only.
 *
 * A file that is gone from Pricing-App is removed from the copy too (inside those folders only).
 *
 * TEST PATH FIXES. A copied test that reads a file outside its own app — the Apps Script files (Pricing-API/*.gs),
 * firestore.rules, the rules draft, or ridhi-apps' git history — is pointed at the real one in ridhi-apps (read only).
 * Each fix is listed in REWRITES; the count of each is printed so a fix that stops matching is noticed. */
'use strict';
const fs = require('fs'), path = require('path'), cp = require('child_process');

const FRONT = path.join(__dirname, '..');
const RIDHI = process.env.RIDHI_APPS ? path.resolve(process.env.RIDHI_APPS) : path.join(FRONT, '..', '..', 'ridhi-apps');
const PA = path.join(RIDHI, 'Pricing-App');
const RECORD = path.join(FRONT, 'SYNCED-FROM.txt');

const IGNORE = new Set(['.last-assembled.sha256', 'deps.json', 'node_modules', '.DS_Store', 'Thumbs.db']);
const OURS = name => /^sellora-/.test(name);   // our own files inside a synced folder

/* [what it fixes, regex, replacement] — applied to tests/*.js only. */
/* Where ridhi-apps is, written INTO the copied tests (the same rule as above: RIDHI_APPS, else the folder next to this repo).
 * The tests sit in frontend/tests, so the folder next to this repo is __dirname/../../../ridhi-apps. */
const R = "(process.env.RIDHI_APPS || require('path').join(__dirname, '..', '..', '..', 'ridhi-apps'))";
const REWRITES = [
  ['Apps Script files (Pricing-API/*.gs)', /__dirname, '\.\.', '\.\.', 'Pricing-API'/g, `${R}, 'Pricing-API'`],
  ['firestore.rules', /__dirname, '\.\.', 'firestore\.rules'/g, `${R}, 'Pricing-App', 'firestore.rules'`],
  ['ROOT/firestore.rules', /path\.join\(ROOT, 'firestore\.rules'\)/g, `path.join(${R}, 'Pricing-App', 'firestore.rules')`],
  ['ROOT/../Pricing-API', /path\.join\(ROOT, '\.\.', 'Pricing-API'\)/g, `path.join(${R}, 'Pricing-API')`],
  ['database.rules.next.json', /__dirname, '\.\.', 'database\.rules\.next\.json'/g, `${R}, 'Pricing-App', 'database.rules.next.json'`],
  ['ridhi-apps root (git commands)', /path\.join\(__dirname, '\.\.', '\.\.'\)/g, `path.join(${R})`],
  /* a git command run from the test's own folder (or Pricing-App's) must run inside ridhi-apps, where its history is */
  ['git run from tests/ or Pricing-App/', /(execSync\((?:`|')git [^\n]*?\{ cwd: )(?:__dirname|ROOT)\b/g, (m, head) => head + R],
];

function walk(dir, rel = '') {
  if (!fs.existsSync(path.join(dir, rel))) return [];
  return fs.readdirSync(path.join(dir, rel), { withFileTypes: true }).flatMap(d => {
    if (IGNORE.has(d.name)) return [];
    const r = rel ? rel + '/' + d.name : d.name;
    return d.isDirectory() ? walk(dir, r) : [r];
  });
}

const counts = Object.fromEntries(REWRITES.map(r => [r[0], 0]));
function testText(buf) {
  let s = buf.toString('utf8');
  for (const [name, re, rep] of REWRITES) s = s.replace(re, (...m) => { counts[name]++; return typeof rep === 'function' ? rep(...m) : rep; });
  return Buffer.from(s, 'utf8');
}

/* One folder: source → target. `skip(rel)` leaves a source file out; `transform(rel, buf)` changes its bytes. */
function plan(srcDir, dstDir, { skip = () => false, transform = null } = {}) {
  const src = walk(srcDir).filter(r => !skip(r));
  const want = new Map(src.map(r => {
    const buf = fs.readFileSync(path.join(srcDir, r));
    return [r, transform ? transform(r, buf) : buf];
  }));
  const have = new Set(walk(dstDir).filter(r => !skip(r) && !OURS(path.posix.basename(r))));
  const ops = [];
  for (const [r, buf] of want) {
    const p = path.join(dstDir, r);
    if (!fs.existsSync(p)) ops.push({ op: 'added', p, buf, r });
    else if (!fs.readFileSync(p).equals(buf)) ops.push({ op: 'changed', p, buf, r });
  }
  for (const r of have) if (!want.has(r)) ops.push({ op: 'removed', p: path.join(dstDir, r), r });
  return ops;
}

function main() {
  const check = process.argv.includes('--check');
  if (!check && !process.argv.includes('--overwrite-page')) {
    console.error('The page sync is switched off (16 Dec 2026): new Sellora owns its page, and frontend/ is edited here.\n' +
      'Copy a ridhi-apps fix BY HAND instead. To only see what differs from Pricing-App: add --check.\n' +
      '(--overwrite-page forces the old full copy and WIPES this repo\'s page edits: only if Vansh and Vishesh agreed.)');
    process.exit(1);
  }
  if (!fs.existsSync(path.join(PA, 'src', 'app', 'ORDER'))) {
    console.error(`Pricing-App/src/app/ORDER not found in ${RIDHI} — clone ridhi-apps next to this repo, or set RIDHI_APPS.`);
    process.exit(2);
  }
  const groups = [
    ['src', plan(path.join(PA, 'src'), path.join(FRONT, 'src'))],
    ['public', plan(path.join(PA, 'public'), path.join(FRONT, 'public'), { skip: r => r === 'index.html' })],
    ['tests', plan(path.join(PA, 'tests'), path.join(FRONT, 'tests'), {
      transform: (r, buf) => (r.endsWith('.js') ? testText(buf) : buf),
    })],
    ['docs', plan(path.join(PA, 'docs'), path.join(FRONT, 'docs'))],
    ['design', plan(path.join(PA, 'design'), path.join(FRONT, 'design'))],
    ['templates', plan(path.join(PA, 'templates'), path.join(FRONT, 'templates'))],
  ];
  let total = 0;
  for (const [name, ops] of groups) {
    total += ops.length;
    const by = k => ops.filter(o => o.op === k);
    console.log(`${name}/: ${ops.length ? `${by('added').length} added, ${by('changed').length} changed, ${by('removed').length} removed` : 'no change'}`);
    for (const o of ops) console.log(`  ${o.op.padEnd(7)} ${name}/${o.r}`);
    if (check) continue;
    for (const o of ops) {
      if (o.op === 'removed') fs.rmSync(o.p);
      else { fs.mkdirSync(path.dirname(o.p), { recursive: true }); fs.writeFileSync(o.p, o.buf); }
    }
  }
  console.log('test path fixes: ' + Object.entries(counts).map(([k, n]) => `${k} ×${n}`).join(', '));
  if (check) {
    console.log(total ? `${total} file(s) differ from Pricing-App — the page is ours now: copy what you need BY HAND` : 'frontend/ is in step with Pricing-App');
    process.exit(total ? 1 : 0);
  }
  let from = '';
  try {
    const git = a => cp.execFileSync('git', a, { cwd: RIDHI, encoding: 'utf8' }).trim();
    from = `ridhi-apps ${git(['rev-parse', '--abbrev-ref', 'HEAD'])} ${git(['log', '-1', '--format=%h %cs %s'])}\ncommit ${git(['rev-parse', 'HEAD'])}`;
  } catch { from = 'ridhi-apps (git not readable)'; }
  /* line 2 "commit <sha>": CI checks out exactly this ridhi-apps commit for the copied tests */
  if (total || !fs.existsSync(RECORD)) fs.writeFileSync(RECORD, `Copied from ${from}\n`);
  console.log('copied from: ' + from);
  console.log(total ? `${total} file(s) copied or removed. Next: node frontend/scripts/assemble.js` : 'Already in step with Pricing-App — nothing copied.');
}

if (require.main === module) main();
module.exports = { REWRITES };
