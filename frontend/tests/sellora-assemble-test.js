/* OUR OWN TEST (never touched by the sync): frontend builds the same page as Pricing-App, plus the backend switch and
 * Sellora's PPC layout (runtime/ppc-layout.*; its own test: tests/sellora-ppc-layout-test.js).
 *   node tests/sellora-assemble-test.js */
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process');
const { assemble, ROOT_PATHS, LAYOUT_HOOK } = require('../scripts/assemble.js');
const { status: syncStatus } = require('../scripts/sync-from-pricing-app.js');

const FRONT = path.join(__dirname, '..');
/* today's Sellora, only if it is there: ridhi-apps next to this repo, or RIDHI_APPS (the same rule as scripts/sync-from-pricing-app.js) */
const RIDHI = process.env.RIDHI_APPS ? path.resolve(process.env.RIDHI_APPS) : path.join(FRONT, '..', '..', 'ridhi-apps');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra ? ' — ' + extra : '')); } };

const plain = assemble({ plain: true });
const built = assemble();
// the same build with every file in the page (src/app/LATER left aside; tests/sellora-later-test.js checks what LATER changes)
const whole = assemble({ later: false });

/* 1. The plain page is Pricing-App's page, byte for byte — when the copy is in step with Pricing-App AND no page file
 *    (src/, public/) has been changed or made here. New Sellora owns its page since 16 Dec 2026, so once the page is
 *    edited here it differs on purpose: the check is skipped (that is expected), with the reason. */
const st = syncStatus();
const paPage = path.join(RIDHI, 'Pricing-App', 'public', 'index.html');
const mine = st ? st.ours.filter(k => /^(src|public)\//.test(k)) : [];
if (st && !st.take.length && !st.clash.length && !mine.length && fs.existsSync(paPage)) {
  ok('the page made here (without the switch) is byte for byte Pricing-App/public/index.html', plain === fs.readFileSync(paPage, 'utf8'));
} else if (!st) {
  console.log('  SKIP the byte-for-byte check: no ridhi-apps beside this repository (nothing here needs it)');
} else if (st.take.length || st.clash.length) {
  console.log('  SKIP the byte-for-byte check: the copy is not in step with Pricing-App (run node frontend/scripts/sync-from-pricing-app.js --check)');
} else {
  console.log(`  SKIP the byte-for-byte check: ${mine.length} page file(s) changed or made here (ours, kept by the sync), e.g. ${mine.slice(0, 3).join(', ')}`);
}

/* 2. The built page = the plain page + the PPC layout + one switch script before </head> + our banner. */
const sw = built.match(/<script>\/\* Sellora backend switch:[\s\S]*?<\/script>\n/g) || [];
ok('the built page has exactly one backend-switch script', sw.length === 1, sw.length + ' found');
ok('…placed just before </head>', sw.length === 1 && built.indexOf(sw[0]) + sw[0].length === built.indexOf('</head>'));
ok('…and it comes before the app\'s module script', sw.length === 1 && built.indexOf(sw[0]) < built.indexOf('<script type="module"'));
/* the PPC layout: its stylesheet and its classic script, once, just before the switch; its read-only hook ends the module */
const lay = built.match(/<style>\/\* Sellora PPC layout: frontend\/runtime\/ppc-layout\.css \*\/\n[\s\S]*?<\/style>\n<script>\/\* Sellora PPC layout: frontend\/runtime\/ppc-layout\.js \*\/\n[\s\S]*?<\/script>\n/g) || [];
ok('the built page has the PPC layout once (its stylesheet, then its script)', lay.length === 1, lay.length + ' found');
ok('…just before the backend switch, so the switch stays the last thing in <head>', lay.length === 1 && sw.length === 1 && built.indexOf(lay[0]) + lay[0].length === built.indexOf(sw[0]));
ok('…with runtime/ppc-layout.css and .js as they are on disk',
  lay.length === 1 && lay[0].includes(fs.readFileSync(path.join(FRONT, 'runtime', 'ppc-layout.css'), 'utf8'))
  && lay[0].includes(fs.readFileSync(path.join(FRONT, 'runtime', 'ppc-layout.js'), 'utf8')));
const modAt = built.indexOf('<script type="module"'), modEnd = built.indexOf('</script>', modAt);
ok('the layout\'s read-only hook (window.__sxApp) is in the page once, at the very end of the app\'s module',
  built.split(LAYOUT_HOOK).length - 1 === 1 && built.indexOf(LAYOUT_HOOK) + LAYOUT_HOOK.length === modEnd);
ok('…one expression on lines of its own: it declares no name in the module\'s one scope',
  /^\n\/\*[^\n]*\*\/\n;\(\(\) => \{/.test(LAYOUT_HOOK) && LAYOUT_HOOK.endsWith('})();\n'));
ok('the plain page (Pricing-App\'s) has no layout and no hook', !plain.includes('Sellora PPC layout') && !plain.includes('__sxApp'));
const strip = s => s.replace(/<!-- =+\n {5}GENERATED FILE[\s\S]*?=+ -->/, '<!--banner-->');
/* the build writes the root paths relative (ROOT_PATHS); undo that to compare with the plain page */
const unroot = s => ROOT_PATHS.reduce((t, [from, to]) => t.split(to).join(from), s);
ok('apart from the layout, the switch, the banner and the relative paths, the built page (with every file in it) is the plain page',
  strip(unroot(whole.replace(sw[0] || '', '').replace(lay[0] || '', '').replace(LAYOUT_HOOK, ''))) === strip(plain));
ok('…and the page as built differs from that one only inside the app\'s module (the files that come later)',
  built.slice(0, built.indexOf('<script type="module"')).replace(/it is the \d+ files/, '') === whole.slice(0, whole.indexOf('<script type="module"')).replace(/it is the \d+ files/, '')
  && built.slice(built.indexOf(LAYOUT_HOOK)) === whole.slice(whole.indexOf(LAYOUT_HOOK)));

/* 2b. No address in the built page starts at the domain's root: under /sellora/ it would ask the ERP's site (404). */
for (const [from, to, want] of ROOT_PATHS) {
  ok(`built page: no ${from} left`, !built.includes(from));
  ok(`built page: ${to} found ${want}×`, built.split(to).length - 1 >= want);
}
ok('built page: no src="/ or href="/ address (other than //…)', !/(?:src|href)="\/(?!\/)/.test(built));
ok('the banner says where the source is (frontend/src)', /The real, grouped source: frontend\/src\//.test(built));

/* 3. public/index.html is what the build makes. */
const pub = path.join(FRONT, 'public', 'index.html');
ok('public/index.html is what scripts/assemble.js makes', fs.existsSync(pub) && fs.readFileSync(pub, 'utf8') === built, 'run node scripts/assemble.js');

/* 4. Every script in the page parses (a broken one takes the whole single-file page down). */
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sellora-page-'));
const scripts = [...built.matchAll(/<script(?: type="module")?>([\s\S]*?)<\/script>/g)];
let parsed = 0;
scripts.forEach((m, i) => {
  const isModule = m[0].startsWith('<script type="module"');
  const f = path.join(dir, `s${i}.${isModule ? 'mjs' : 'js'}`);
  fs.writeFileSync(f, m[1]);
  const r = cp.spawnSync(process.execPath, ['--check', f], { encoding: 'utf8' });
  if (r.status === 0) parsed++; else console.log(r.stderr.split('\n').slice(0, 5).join('\n'));
});
fs.rmSync(dir, { recursive: true, force: true });
ok(`every inline script in the page parses (${parsed}/${scripts.length})`, scripts.length >= 2 && parsed === scripts.length);

/* 5. The build stands alone: no Replenish-App, no shared/, no meera/. */
const src = fs.readFileSync(path.join(FRONT, 'scripts', 'assemble.js'), 'utf8');
ok('scripts/assemble.js reads nothing from Replenish-App, shared/ or meera/', !/require\([^)]*(Replenish-App|shared|meera)/.test(src) && !/'\.\.', '\.\.'/.test(src));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
