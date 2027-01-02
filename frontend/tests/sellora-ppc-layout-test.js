/* OUR OWN TEST: Sellora's PPC layout (runtime/ppc-layout.js + ppc-layout.css), laid over the Advertising pages by
 * scripts/assemble.js.
 *   1. its pure helpers (freshness level, the target ACoS line, the "not judged" sentences, placeholders);
 *   2. THE CONTRACT WITH THE PAGE: every id, class and sentence the layout finds the page by is still in frontend/src. An
 *      edit to src/ (or a fix copied over from Pricing-App) that renames one fails here, instead of quietly leaving a
 *      control where the layout cannot find it;
 *   3. it is safe to inline: a classic script that parses, no "</script" / "</style", none of the build's root paths, and
 *      every CSS rule under html.sx-on (so the off switch, 'sellora.layout' = 'classic', leaves the page exactly as it was).
 *   node tests/sellora-ppc-layout-test.js */
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process');

const FRONT = path.join(__dirname, '..');
const JS = path.join(FRONT, 'runtime', 'ppc-layout.js'), CSS = path.join(FRONT, 'runtime', 'ppc-layout.css');
const L = require(JS);
const { ROOT_PATHS } = require('../scripts/assemble.js');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + extra : '')); } };
const eq = (name, got, want) => ok(name, JSON.stringify(got) === JSON.stringify(want), `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);

console.log('== 1. the helpers ==');
['—', '-', '$0', '$0.00', '0', '0%', '— / —', '— · —', '  —  '].forEach(t => ok(`placeholder: "${t}"`, L.isPlaceholder(t)));
['$1,234', '12', '0.5%', 'Both brands', '', '— 3'].forEach(t => ok(`not a placeholder: "${t}"`, !L.isPlaceholder(t)));
eq('days from 14 Dec to 16 Dec', L.ageDays('2026-12-14', '2026-12-16'), 2);
eq('no day → null', L.ageDays('', '2026-12-16'), null);
eq('"14 Dec" on 16 Dec 2026 → 2026-12-14', L.dayFromTxt('14 Dec', '2026-12-16'), '2026-12-14');
eq('"31 Dec" on 2 Jan 2027 → the year before', L.dayFromTxt('31 Dec', '2027-01-02'), '2026-12-31');
eq('words that are not a day → ""', L.dayFromTxt('none', '2026-12-16'), '');
// the page's own limit (ads-numbers.js ADS_ASOF_OLD = 2): over it, or no day, is red — the old strip's red
eq('fresh: sales end yesterday, ads the day before → green', L.brandLevel('2026-12-15', '2026-12-14', '2026-12-16', 2), 'green');
eq('getting stale: sales a day older than usual → amber', L.brandLevel('2026-12-14', '2026-12-14', '2026-12-16', 2), 'amber');
eq('out of date: sales 3 days old → red', L.brandLevel('2026-12-13', '2026-12-14', '2026-12-16', 2), 'red');
eq('out of date: ads 3 days old → red', L.brandLevel('2026-12-15', '2026-12-13', '2026-12-16', 2), 'red');
eq('out of date: no sales day at all → red', L.brandLevel('', '2026-12-14', '2026-12-16', 2), 'red');
eq('the worst level wins: green + amber → amber', L.worst(['green', 'amber']), 'amber');
eq('…red beats waiting', L.worst(['wait', 'red', 'green']), 'red');
eq('…waiting beats green', L.worst(['green', 'wait']), 'wait');
eq('…nothing → none (the dot is hidden)', L.worst([]), 'none');
eq('a count in the page\'s words', L.numIn('1,234 term rows not judged: no target.'), 1234);
const SR = (a, b) => [{ name: 'Ridhi', day: '1 Jan', at: '1 Jan, 14:05', old: false }, Object.assign({ name: 'CPC', day: '31 Dec', at: '31 Dec, 09:10', old: false }, b || {})].slice(a || 0);
eq('a stock page\'s dot: both reports fresh, each brand\'s day', L.stockState(SR()), { level: 'green', words: 'Stock report is fresh', days: 'Ridhi 1 Jan, CPC 31 Dec' });
eq('…one over a week old', L.stockState(SR(0, { old: true })).level + ': ' + L.stockState(SR(0, { old: true })).words, 'amber: Stock report is old');
eq('…one missing', L.stockState(SR(0, { at: '', day: '' })), { level: 'amber', words: 'A stock report is missing', days: 'Ridhi 1 Jan, CPC none' });
eq('…one that could not be read: red, and told apart from none', L.stockState(SR(0, { at: '', day: '', lost: true })), { level: 'red', words: 'A stock report could not be read', days: 'Ridhi 1 Jan, CPC not read' });
eq('…none at all, or still being read: never green', [L.stockState(SR(1, { at: '', day: '' })).words, L.stockState(null).level, L.stockState(SR(), true).level], ['No stock report yet', 'wait', 'wait']);
eq('the target line, with the page\'s counts', L.tgtLineText(2, 46), 'Set target ACoS for 2 brands · 46 term rows not judged');
eq('…one of each', L.tgtLineText(1, 1), 'Set target ACoS for 1 brand · 1 term row not judged');
eq('…a page that does not count rows (N-Gram, Placement)', L.tgtLineText(2, null), 'Set target ACoS for 2 brands');
['No target ACoS: profit not judged', 'Hold · No target ACoS: profit not judged', 'Has orders · not judged (no target)',
  'Has orders · not judged (no target): 3 orders at ACoS 41%, no target ACoS for Ridhi']
  .forEach(t => ok(`"Not judged" chip for: ${t}`, L.isNotJudged(t)));
['Hold · Too early: about 92 more clicks to tell', 'Selling', 'Not judged yet: new'].forEach(t => ok(`no chip for: ${t}`, !L.isNotJudged(t)));
ok('the Overview\'s nightly lines go to the dot', ['Up to date — nightly run of 15 Dec', 'Brought in nightly run of 15 Dec. Sales data ends 12 Dec — the nightly job may be stuck.', 'Nothing new from last night\'s run — showing what was stored.'].every(L.isNightlyMsg));
ok('…its other messages stay on the page', !L.isNightlyMsg('Could not load the campaign figures'));
// a line under a figure, cut to a few words (22 Dec 2026): all of it when short, else its first clause that says something
eq('a short line stays whole', L.shortLine('0 raise · 0 lower'), '0 raise · 0 lower');
eq('…a long one: its first clause', L.shortLine('$190 spend in 8 search terms, each counted once · 3 no sales, 0 over break-even.'), '$190 spend in 8 search terms');
eq('…or the first one that is short', L.shortLine('One product reached through several targets · $109 of overlap cost, all provisional (no target ACoS).'), '$109 of overlap cost');
eq('…never the end of a sentence, never one word', L.shortLine('Approve, then download as an Amazon bulk file.'), '');
eq('…nothing when no clause is short', L.shortLine('Needs a target ACoS to judge what sells under target.'), '');
eq('the first parts of a line of figures', L.firstParts('4 products run out · spend at risk $1,134 · sales at risk $6,962 · inbound would fix 0 if it arrives in time', 3), '4 products run out · spend at risk $1,134 · sales at risk $6,962');
eq('the chip of a window still coming in', L.winChip('Last 7 days, 14 – 20 Dec: sales still coming in.'), 'Sales still coming in');
eq('…of a 14- or 60-day window', L.winChip("14 days, 7 – 20 Dec: its last days' sales are not all in."), "Its last days' sales are not all in");
ok('what could not be read or done stays on the page', ['Could not read the history: no answer', 'No decisions yet: they need the 7-day placement reports', 'Nothing to export.', 'Pick a From date on or before the To date.', '✗ Could not read'].every(L.isBadMsg) && !L.isBadMsg('Decisions judged on settled days, 14 Nov – 13 Dec'));
ok('a page that says it is loading counts as loading', ['Loading the search terms…', 'Asking Amazon…', "Bringing in last night's figures…"].every(L.isBusyMsg) && !L.isBusyMsg('Up to date'));

console.log('== 2. the contract with the page (frontend/src) ==');
const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith('.js') ? [path.join(d, e.name)] : []));
const HTML = fs.readFileSync(path.join(FRONT, 'src', 'index.html'), 'utf8');
const APP = walk(path.join(FRONT, 'src', 'app')).map(f => fs.readFileSync(f, 'utf8')).join('\n');
const SRC = HTML + '\n' + APP;
const layJs = fs.readFileSync(JS, 'utf8'), layCss = fs.readFileSync(CSS, 'utf8');
// every #id the pages' table names: in the markup (id="…"), or made by the app (the id as a string)
const ids = new Set();
const collect = v => {
  if (typeof v === 'string') (v.match(/#[A-Za-z][\w-]*/g) || []).forEach(x => ids.add(x.slice(1)));
  else if (Array.isArray(v)) v.forEach(collect);
  else if (v && typeof v === 'object') Object.values(v).forEach(collect);
};
collect(L.PAGES);
const missingIds = [...ids].filter(id => !HTML.includes(`id="${id}"`) && !new RegExp(`['"\`]${id}['"\`]`).test(APP));
ok(`every id the layout moves or reads is still on the page (${ids.size} ids)`, ids.size > 60 && !missingIds.length, missingIds.join(', '));
ok('every Ads tab the layout knows is in the Ads menu (#grpAds data-tabs) or named on another menu\'s heading (data-ads: Inventory Guard; data-look: Inventory Age), and every one has a layout',
  (() => { const m = /id="grpAds"[^>]*data-tabs="([^"]+)"/.exec(HTML) || /data-tabs="([^"]+)"[^>]*id="grpAds"/.exec(HTML); const more = [...HTML.matchAll(/<button class="navgrp"[^>]*>/g)].flatMap(x => [...x[0].matchAll(/ data-(?:ads|look)="([^"]+)"/g)].flatMap(y => y[1].split(',')));
    const tabs = m ? m[1].split(',').concat(more).filter(t => t !== 'weekly') : [];
    return tabs.length > 5 && tabs.every(t => L.PAGES[t]) && Object.keys(L.PAGES).every(t => tabs.includes(t)); })());
// the classes, attributes and words it finds the page's pieces by
const PIECES = [
  ['the controls card', 'pk-controls'], ['a labelled field and its name', 'sta-fld'], ['', 'sta-lab'], ['the no-target banners', 'sta-tgtwarns'],
  ['', 'sta-tgtwarn'], ['…and their count', 'sta-tgtwarn-n'], ['…and their Set button', 'data-settgt'], ['the "Data as of" strip', 'ads-asofs'],
  ['the data line', 'pk-dline'], ['the "Also read" row', 'adt-asof'], ['Dayparting\'s data line', 'dp-dataline'], ['the date notes on cards', 'pk-scope'],
  ['greyed range chips', 'pk-roff'], ['the "Coming" footer', 'pk-foot'], ['the "soon" buttons', 'pk-coming'], ['saved views', 'pk-views'],
  ['the verdict\'s reason', 'sta-why'], ['the next step\'s hold', 'sta-hold'], ['the tables\' scroll boxes', 'sta-wrap'], ['', 'xlwrap'], ['', 'px-tw'],
  ['Product Performance\'s bar', 'px-toolbar'], ['…its quick filters', 'px-row2'], ['…its date bar', 'px-hbar'], ['…its dates in words', 'px-rlabel'],
  ['…its note', 'px-note'], ['…its busy pill', 'px-busy'], ['…its stale pill', 'px-stale'], ['…its Download', 'data-px="csv"'], ['…its old view link', 'data-px="old"'],
  ['the profile menu (UI 6)', 'id="profMenu"'], ['the top bar\'s test pill slot (UI 6)', 'id="envSlot"'], ['the Guide', 'id="guideBtn"'], ['Sign out', 'id="logoutBtn"'],
  ['the page title', 'id="pageTitle"'], ['the top bar', 'class="topbar"'], ['the Demo data switches', 'data-dpdemo'], ['', 'data-igdemo'],
  ['the notes\' places (22 Dec 2026): a card\'s line under its name', '<div class="tt"><b'], ['', 'sta-warnline'], ['', 'sta-winnote'], ['', 'plx-tags'], ['', 'ig-both'], ['', 'ig-lost'], ['', 'dp-both'], ['', 'dp-empty'],
  ['', 'adh-notes'], ['', 'adh-srcs'], ['', 'adx-cmiss'], ['', 'adx-ch-sub'], ['', 'yoy-sec-sub'], ['', 'camps-split'], ['', 'sta-stat-p'], ['', 'sta-bline'],
  ['the locked Apply buttons\' marks', 'pk-locked'], ['', 'is-locked'], ['', 'dp-locked'], ['', 'plx-apply'], ['', "'Waiting for: '"], ['Product Performance\'s view and parent', 'px-view'], ['', 'id="pxPar"'],
  ['the page kit\'s explainer', 'data-pkhow'], ['the kit\'s header', 'data-pkhead'], ['the export to Excel', 'pkExportBtn'],
];
PIECES.forEach(([what, s]) => ok(`the page still has ${what || s} (${s})`, SRC.includes(s)));
// UI 6 (the sidebar): the layer's Developer setting goes into the page's own profile menu, above Sign out; its sticky bars
// and pinned table headers measure the pinned top bar (main > .topbar), not the old menu bar across the top (.side)
ok('the Developer setting is a row of the profile menu (#profMenu), put before Sign out',
  /const menu = \$\('profMenu'\), out = \$\('logoutBtn'\)/.test(layJs) && /menu\.insertBefore\(dev, out\)/.test(layJs) && !/sx-acct-btn/.test(layJs));
ok('…and the layer no longer builds an account menu of its own (no .sx-acct button, menu or who line in its CSS)',
  !/\.sx-acct(?:-btn|-menu|-who)?\b(?!-dev)/.test(layCss) && /#profMenu \.sx-acct-dev/.test(layCss));
ok('the sticky bars and pinned headers measure the top bar (main > .topbar), never the sidebar',
  /q\('#appView \.main > \.topbar'\)/.test(layJs) && !/q\('\.side'\)/.test(layJs) && !/\.side \.navgrp/.test(layCss));
ok('the TEST LINK pill is found in the top bar\'s slot too (#envSlot)', /\$\('envSlot'\)/.test(layJs));
const WORDS = [
  ["the no-target sentence (search-terms.js STA_NOTGT)", "const STA_NOTGT = 'Has orders · not judged (no target)'"],
  ['the no-target hold (search-terms.js r.hold)', "r.hold = 'No target ACoS: profit not judged'"],
  ['the banner\'s count, in term rows', 'term row${unjudged[b] === 1 ? \'\' : \'s\'} not judged: no target.'],
  ["the Overview's nightly lines (placement.js tNightlyWords)", "${behind || miss ? 'Brought in' : 'Up to date —'} nightly run of"], ['', "Nothing new from last night's run"],
  ['…and their error look (account-trends.js tMsg)', "m.className = bad ? 'err' : 'muted'"],
  ['"may be stuck"', 'the nightly job may be stuck'], ['the greyed chips\' words', "'coming soon'"], ['', "'no figures yet'"],
  ["the test site's note (Inventory Guard)", 'This is the test site'],
];
WORDS.forEach(([what, s]) => ok(`the page still says ${what || JSON.stringify(s)}`, SRC.includes(s), JSON.stringify(s)));
ok('the ERP data preview\'s pill still starts "TEST LINK · " (vendor/erp-data/layer.js)',
  fs.readFileSync(path.join(FRONT, 'vendor', 'erp-data', 'layer.js'), 'utf8').includes("'TEST LINK · "));
// the names the build's read-only hook reads (scripts/assemble.js LAYOUT_HOOK): top-level in the app's one module
[['TAB_NOW', 'var'], ['auth', 'const'], ['ADS_ASOF', 'const'], ['ADS_ASOF_OLD', 'const'], ['sdToday', 'function'], ['PK_PAGES', 'const'], ['STA_LOADING', 'let'], ['PX', 'let'], ['staApplySteps', 'function'], ['pkGridPin', 'function']]
  .forEach(([n, k]) => ok(`the hook's ${n} is still a top-level ${k} of the app`, new RegExp(`^${k} ${n}\\b`, 'm').test(APP)));
ok('last night\'s dates keep their shape: ADS_ASOF.bars maps an element id to { brands, … }',
  /bars: new Map\(\)/.test(APP) && /ADS_ASOF\.bars\.set\(id, \{ brands:/.test(APP) && /d\[b\] = \{ sales: .*, ads: /.test(APP));
ok('PK_PAGES still gives each page t (title), q (question), how and soon', /PK_PAGES = \{/.test(APP) && /\bt: '/.test(APP) && /\bq: '/.test(APP) && /\bhow: /.test(APP) && /\bsoon: \[/.test(APP));

console.log('== 3. safe to inline in the page ==');
ok('ppc-layout.js has no "</script"', !/<\/script/i.test(layJs));
ok('ppc-layout.css has no "</style"', !/<\/style/i.test(layCss));
ok('neither holds one of the build\'s root paths (ROOT_PATHS counts them in the whole page)',
  ROOT_PATHS.every(([from, to]) => !layJs.includes(from) && !layJs.includes(to) && !layCss.includes(from) && !layCss.includes(to)));
ok('no address that starts at the domain\'s root (src="/ or href="/)', !/(?:src|href)="\/(?!\/)/.test(layJs + layCss));
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sellora-layout-'));
  const f = path.join(dir, 'layout.js');
  fs.writeFileSync(f, layJs);
  const r = cp.spawnSync(process.execPath, ['--check', f], { encoding: 'utf8' });
  fs.rmSync(dir, { recursive: true, force: true });
  ok('ppc-layout.js parses as a classic script', r.status === 0, (r.stderr || '').split('\n').slice(0, 4).join(' '));
}
ok('…and declares nothing global: one function run at once (the page\'s classic scripts share one scope)',
  /^(?:\s*\/\*[\s\S]*?\*\/)*\s*\(function \(\) \{/.test(layJs) && /\}\)\(\);\s*$/.test(layJs));
ok('…and never writes the page\'s data: no fetch, no Firestore, no storage but its own two keys and the first choice of columns (never over one the person made)',
  !/\bfetch\(|XMLHttpRequest|firestore|setDoc|updateDoc|addDoc/i.test(layJs)
  && [...layJs.matchAll(/store\((['A-Z_a-z.]+)/g)].every(m => ["'sellora.layout'", 'DEV_KEY', 'k', "'sellora.cols.'"].includes(m[1]))
  && /if \(store\('sellora\.cols\.' \+ p\) == null\) store\('sellora\.cols\.' \+ p, /.test(layJs) && /const DEV_KEY = 'sellora\.dev'/.test(layJs));
{
  // every selector of every rule (at-rules' insides included, keyframe steps excepted) starts with html.sx-on
  const css = layCss.replace(/\/\*[\s\S]*?\*\//g, '');
  const bad = [];
  // a selector list cut at its top-level commas (not those inside :is( … ) or :not( … ))
  const split = h => { const out = []; let d = 0, cur = ''; for (const c of h) { if (c === '(') d++; if (c === ')') d--; if (c === ',' && !d) { out.push(cur); cur = ''; } else cur += c; } out.push(cur); return out; };
  let i = 0, depth = 0;
  const frames = [];
  while (i < css.length) {
    const open = css.indexOf('{', i), close = css.indexOf('}', i);
    if (open < 0 && close < 0) break;
    if (close >= 0 && (open < 0 || close < open)) { depth--; if (frames.length && frames[frames.length - 1] === depth) frames.pop(); i = close + 1; continue; }
    const head = css.slice(i, open).trim();
    if (head.startsWith('@')) { if (/^@keyframes/.test(head)) frames.push(depth); }
    else if (!frames.length) split(head).map(s => s.trim()).filter(Boolean).forEach(s => { if (!s.startsWith('html.sx-on')) bad.push(s); });
    depth++;
    i = open + 1;
  }
  ok('every CSS rule is under html.sx-on: with the layout off, none of it applies', depth === 0 && !bad.length, bad.slice(0, 5).join(' | '));
}

console.log('== 4. Data notes and the same names (UI review, 21 Dec 2026) ==');
{
  const rd = f => fs.readFileSync(path.join(FRONT, 'src', 'app', 'ads', f), 'utf8');
  ok('the layer asks who is an admin on every pass (window.__sxAdmin, from ads-numbers.js, reads ME.admin)',
    /function dataNotes\(t, pane\)/.test(layJs) && /dataNotes\(curTab\(\), pane\)/.test(layJs) && /__sxAdmin[^]*ME\.admin === true/.test(rd('ads-numbers.js')));
  ok('…the developer notes are hidden on the page for everyone, the Data notes button for anyone not an admin',
    /:is\(#campsMsg \.camps-note,#campsMsg \.sta-dash\[title\*="side run"\],\.sta-smallline\):not\(\.sx-copy \*\)\{display:none !important\}/.test(layCss)
    && /html\.sx-on:not\(\.sx-admin\) \.sx-notes\{display:none !important\}/.test(layCss));
  ok('…the Demo data buttons never in the bar while off (an admin has them in Data notes)', /html\.sx-on body\.sx-ads \.sx-bar :is\(#dpDemoBtn,#igDemoBtn\)\[aria-pressed="false"\]/.test(layCss) && /DEMO_BTN = \{ daypart: '#dpDemoBtn', invguard: '#igDemoBtn' \}/.test(layJs));
  ok('…Data notes is an item of the ⋯ menu, its pop-up beside the menu (22 Dec 2026)', /menu\.appendChild\(b\);\s*more\.appendChild\(pop\);/.test(layJs) && /btn\('sx-notes sx-notes-btn'/.test(layJs));
  ok('…the notes it hides are still the page\'s own (Campaigns\' portfolio note, the small-terms line)', /class="camps-note"/.test(rd('campaigns.js')) && /side run/.test(rd('campaigns.js')) && /class="sta-smallline"/.test(rd('search-terms.js')));
  ok('ACoS and TACoS spelled so on the Overview\'s tiles and chart', /\['tacos', 'tacos', 'TACoS', 0\]/.test(rd('ads-charts.js')) && /ACoS &amp; TACoS<\/text>/.test(rd('ads-charts.js')) && !/'TACOS'|>TACOS|TACOS</.test(rd('ads-charts.js')));
  ok('…and ACoS in Placement\'s table header', />ACoS<\/th>/.test(rd('placement.js')) && !/>ACOS<\/th>/.test(rd('placement.js')));
  ok('Overview: "Out of stock, still spending" links to Inventory Guard\'s list, a link only (no write)', /class="adt-sk-see" href="#invguard\?box=oos/.test(rd('ads-health.js')));
}

console.log('== 5. a locked "Apply to Amazon" shows, with its lock (vishesh, 26 Dec 2026: "you can lock it, but dont hide it") ==');
{
  const css = layCss.replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = css.split('}').filter(r => /pk-apply|data-igact="apply"|data-dpamz|plx-apply|stDlgApply|stRlApply/.test(r.slice(0, r.lastIndexOf('{'))));
  ok('no rule hides an Apply button; one gives the shut ones their look wherever they stand, one the same in the dark bar of ticked rows', rules.length === 3 && !/display:none|visibility|opacity:0/.test(rules.join(''))
    && rules.filter(r => /^\s*html\.sx-on body\.sx-ads button\.pk-apply\.is-locked\.is-locked\[disabled\]\{/.test(r)).length === 1 && rules.filter(r => /\.sta-selbar button\.pk-apply\.is-locked/.test(r)).length === 1, rules.join(' | '));
  ok('…nor the script (it only reads the locks, for the ⓘ)', !/pk-apply|data-dpamz|stDlgApply|stRlApply/.test(layJs));
  const kit = fs.readFileSync(path.join(FRONT, 'src', 'app', 'core', 'page-kit.js'), 'utf8');
  ok('why it is locked stands beside it in a few plain words; the steps it waits for are behind the ⓘ', /const pkLockWhy = \(locked, use = '[^']+'\) => `<b class="pk-lwhy">/.test(kit) && /\.pk-lsteps\{display:none\}/.test(css) && /buttons are locked\.'/.test(layJs) && /' They wait for: '/.test(layJs) && !/open by themselves once it can/.test(layJs));
}

console.log('== 6. Product Performance\'s bar with the dates goes by a class (25 Dec 2026, speed) ==');
{
  // As `.px-toolbar:has(>.sx-dates)>.px-tb>*` Chrome checked the whole page again for each cell any table drew: over a second on Search Term Analysis.
  const css = layCss.replace(/\/\*[\s\S]*?\*\//g, '');
  ok('no rule asks with :has() whether the bar holds the dates', !/\.px-toolbar[^{},]*:has\(/.test(css));
  ok('…the rules of its two rows go by .has-dates, as on every other page', (css.match(/\.px-toolbar\.has-dates/g) || []).length === 7);
  ok('…which is set right where the dates are put on the bar', /bar\.classList\.add\('has-dates'\);[^\n]*\n\s*bar\.appendChild\(row\);/.test(layJs));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
