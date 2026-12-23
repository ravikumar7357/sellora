/* OUR OWN TEST (never touched by the sync): the colour tokens, read from the source (no browser).
 *   1. styles.css's three lists: light (:root), dark (:root[data-theme="dark"], the sun / moon choice) and the copy for a
 *      computer set to dark (@media (prefers-color-scheme:dark) :root:not([data-theme="light"])). The two dark lists are
 *      identical, and every light token that holds a colour has a dark value (a token that only points at another one,
 *      like --warn: var(--act), follows it and needs none).
 *   2. The same for every screen's own palette written for dark twice (Sales Dashboard's --sx-*, Sales Alerts' --al-*, …):
 *      whatever `:root[data-theme="dark"] X { … }` says, the prefers-color-scheme copy for X says too.
 *   3. Fixed colours (#hex, rgb(), hsl() written outside a token definition) can go down but never up: styles.css, the PPC
 *      layer (runtime/ppc-layout.css), and the Advertising pages' code (src/app/ads/*.js). A new colour is a token with a
 *      light and a dark value. The counts are printed, with each fixed colour found.
 *   node tests/sellora-theme-tokens-test.js */
'use strict';
const fs = require('fs'), path = require('path');

let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + String(extra).slice(0, 900) : '')); } };
const FRONT = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(FRONT, f), 'utf8');
const CSS = read('src/styles.css');

const noComments = s => s.replace(/\/\*[\s\S]*?\*\//g, '');
// the declarations of the first block whose selector is exactly `sel` (after `from`), as { name: value } for custom properties
function block(css, sel, from = 0) {
  const i = css.indexOf(sel + '{', from) >= 0 ? css.indexOf(sel + '{', from) : css.indexOf(sel + ' {', from);
  if (i < 0) return null;
  const open = css.indexOf('{', i);
  let depth = 1, j = open + 1;
  for (; j < css.length && depth; j++) { if (css[j] === '{') depth++; else if (css[j] === '}') depth--; }
  const body = css.slice(open + 1, j - 1), vars = {};
  for (const d of body.split(';')) { const m = d.match(/^\s*(--[\w-]+)\s*:\s*([\s\S]+?)\s*$/); if (m) vars[m[1]] = m[2].replace(/\s+/g, ' '); }
  return { vars, at: i, end: j };
}
const COLOUR = /#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?)\(/;
const diff = (a, b) => Object.keys(Object.assign({}, a, b)).filter(k => a[k] !== b[k]).map(k => `${k}: ${a[k] || '(none)'} / ${b[k] || '(none)'}`);

console.log('== 1. the three lists at the top of styles.css ==');
const css = noComments(CSS);
const light = block(css, ':root'), dark = block(css, ':root[data-theme="dark"]');
const mq = css.indexOf('@media (prefers-color-scheme:dark)'), os = block(css, ':root:not([data-theme="light"])', mq);
ok('all three lists are there', !!(light && dark && os && mq >= 0 && os.at > mq));
const lightN = Object.keys(light.vars).length, darkN = Object.keys(dark.vars).length;
console.log(`  (light: ${lightN} tokens, dark: ${darkN})`);
ok('the dark list and the copy for a computer set to dark are identical (the same names, the same values)', !diff(dark.vars, os.vars).length, diff(dark.vars, os.vars).join(' · '));
const noDark = Object.keys(light.vars).filter(k => COLOUR.test(light.vars[k]) && !(k in dark.vars));
ok('every light token that holds a colour has a dark value', !noDark.length, noDark.join(', '));
const extra = Object.keys(dark.vars).filter(k => !(k in light.vars));
ok('…and no dark token is missing from the light list', !extra.length, extra.join(', '));
ok('the new dark-mode tokens are in all three lists', ['--shade', '--pic-bg', '--on-bad', '--heat', '--story-page', '--series-1', '--deal-ped'].every(k => k in light.vars && k in dark.vars && k in os.vars));
ok('--faint reads 4.5:1 on white in light (it was #8592A6, 3.2:1)', light.vars['--faint'] === '#5F6B80', light.vars['--faint']);

console.log('== 2. every screen\'s own palette: its two dark lists are identical ==');
const owns = [...css.matchAll(/:root\[data-theme="dark"\]\s+([^{]+?)\s*\{/g)].map(m => m[1]).filter(s => !/^body/.test(s));
let checkedOwn = 0;
for (const sel of [...new Set(owns)]) {
  const a = block(css, `:root[data-theme="dark"] ${sel}`);
  if (!a || !Object.keys(a.vars).length) continue;
  const b = block(css, ':root:not([data-theme="light"]) ' + sel.replace(/:root\[data-theme="dark"\]/g, ':root:not([data-theme="light"])'));
  checkedOwn++;
  ok(`${sel}: the prefers-color-scheme copy says what the dark list says`, !!b && !diff(a.vars, b.vars).length, b ? diff(a.vars, b.vars).join(' · ') : 'no copy for a computer set to dark');
}
ok('the screens\' own palettes were found and checked', checkedOwn >= 6, checkedOwn);

console.log('== 2b. the menu\'s own colours (runtime/ppc-layout.css 18.): on every page, apart from the Advertising pages\' ==');
{
  const lay = noComments(read('runtime/ppc-layout.css')), at = lay.indexOf('html.sx-on{--sm-bg');
  const l = block(lay, 'html.sx-on', at), d = block(lay, 'html.sx-on[data-theme="dark"]', at), o = block(lay, 'html.sx-on:not([data-theme="light"])', at);
  ok('the menu has its light list, its dark list and the copy for a computer set to dark, the two dark ones identical', at >= 0 && !!(l && d && o) && !diff(d.vars, o.vars).length, d && o ? diff(d.vars, o.vars).join(' · ') : 'missing');
  // the same in both themes on purpose: the page on view (royal blue, white words, lime) and the two drawings
  const both = ['--sm-on', '--sm-onw', '--sm-lime', '--sm-onlime', '--sm-arrows', '--sm-chev'], lost = Object.keys(l.vars).filter(k => !(k in d.vars) && !both.includes(k));
  ok('…every colour of it that changes in the dark has its dark value; it holds the menu\'s names only', !lost.length && Object.keys(l.vars).concat(Object.keys(d.vars)).every(k => k.startsWith('--sm-')), lost.join(', '));
  ok('…and no rule of the menu waits for an Advertising page, nor does an Advertising page set the menu\'s colours', !/body\.sx-ads[^{}]*#(?:sideNav|secAds)/.test(lay) && !/body\.sx-ads\s*\{[^}]*--sm-/.test(lay));
}

console.log('== 3. fixed colours can go down, never up ==');
// a fixed colour: #hex, rgb(), hsl() in a declaration that is not a token definition (`--name: …`)
function fixedCss(src) {
  const found = [];
  noComments(src).split(/[;{}]/).forEach(d => {
    if (/^\s*--[\w-]+\s*:/.test(d)) return;
    for (const m of d.matchAll(/#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?)\([^)]*\)/g)) found.push(m[0] + ' in ' + d.trim().slice(0, 90));
  });
  return found;
}
function fixedJs(src) {
  const found = [];
  src.split('\n').forEach((l, i) => {
    const code = l.replace(/\/\/.*$/, '').replace(/^\s*\*.*$/, '');
    for (const m of code.matchAll(/['"`(:,\s]#[0-9a-fA-F]{3}(?:[0-9a-fA-F]{3})?\b|\brgba?\(\s*\d/g)) found.push((i + 1) + ': ' + m[0].trim());
  });
  return found;
}
// The most each may hold. Lower a number when a colour goes; never raise one (make a token instead).
const MOST = { 'src/styles.css': 0, 'runtime/ppc-layout.css': 0, 'src/app/ads/*.js': 0 };
const ADS = fs.readdirSync(path.join(FRONT, 'src/app/ads')).filter(f => f.endsWith('.js'));
const found = {
  'src/styles.css': fixedCss(CSS),
  'runtime/ppc-layout.css': fixedCss(read('runtime/ppc-layout.css')),
  'src/app/ads/*.js': ADS.flatMap(f => fixedJs(read('src/app/ads/' + f)).map(x => f + ':' + x)),
};
for (const [f, list] of Object.entries(found)) {
  console.log(`  (${f}: ${list.length} fixed colour(s), at most ${MOST[f]})`);
  ok(`${f}: no more fixed colours than before (${MOST[f]})`, list.length <= MOST[f], list.slice(0, 12).join(' | '));
}
const grads = (noComments(CSS) + noComments(read('runtime/ppc-layout.css'))).match(/(?:linear|radial|conic)-gradient\([^;{}]*/g) || [];
const fixedGrads = grads.filter(g => COLOUR.test(g));
console.log(`  (gradients: ${grads.length}, built from tokens: ${grads.length - fixedGrads.length})`);
ok('every gradient is built from tokens', !fixedGrads.length, fixedGrads.slice(0, 5).join(' | '));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
