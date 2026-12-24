#!/usr/bin/env node
/* THE FILES THAT COME LATER (24 Dec 2026): src/app/LATER names the files of src/app/ORDER that are NOT in the page when it
 * opens. The build (scripts/assemble.js) joins them into one file beside the page, public/sellora-later-<fingerprint>.js, and
 * the page fetches and runs it when the first Advertising page opens (src/app/ads/ads-code.js).
 *
 * ONE SCOPE STAYS ONE SCOPE. The app is one module: any file may use any other file's top-level names. That stays true:
 *   - in the page, every top-level name of the later files is declared, empty ("var a, b, c;"), so the files that stay can
 *     name them exactly as before; they are filled when the later file runs;
 *   - the later file runs INSIDE the page's module (a direct eval in sxLaterRun, a function the build adds to the module), so
 *     it reads and writes the module's names exactly as before. A separate <script> or import() could not: a module's names
 *     are not visible from outside it, and the server's build (vendor/erp-data/build.js) swaps the Firestore functions
 *     inside the module, which the later files must get too;
 *   - so that there is ONE variable for each name and not two, the later file's own top-level "const / let / var / class"
 *     lose their keyword here ("const A = 1;" becomes ";     A = 1;": an assignment to the page's A, same line, same
 *     column). Its top-level functions stay as they are written (they must exist before any line runs, as in a module) and
 *     are handed to the page's names in the later file's first line (sxLaterFns).
 * WHAT A LATER FILE MAY NOT DO (the build stops, with the file and the line): import or export; assign to the name of one of
 * its own top-level functions; a "var" inside a block or a loop at the top level.
 *
 * THE PARSER is Node's own acorn (node --expose-internals, as tests/global-names-test.js uses it): no package to install.
 * This process is started again with that flag when it does not have it.
 *
 *   node scripts/later.js            what would come later: the files, the bytes, the names
 * Used by scripts/assemble.js: laterFiles, laterChunk. */
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto'), cp = require('child_process');

const FRONT = path.join(__dirname, '..');
const sha = t => crypto.createHash('sha256').update(t, 'utf8').digest('hex');

/** The later files, in the order src/app/ORDER gives them. `ordered`: every app file in join order (assemble.js appFiles). */
function laterFiles(src, ordered) {
  const f = path.join(src, 'app', 'LATER');
  if (!fs.existsSync(f)) return [];
  const listed = fs.readFileSync(f, 'utf8').split(/\r?\n/).map(l => l.trim()).filter(l => l && !l.startsWith('#'));
  const dup = listed.filter((x, i) => listed.indexOf(x) !== i), missing = listed.filter(x => !ordered.includes(x));
  if (dup.length || missing.length)
    throw new Error('src/app/LATER does not match src/app/ORDER: '
      + [dup.length && 'listed twice ' + dup.join(', '), missing.length && 'not in ORDER ' + missing.join(', ')].filter(Boolean).join('; '));
  return ordered.filter(x => listed.includes(x));
}

/* ---------------- the parser ---------------- */
function acorn() {
  try { return require('internal/deps/acorn/acorn/dist/acorn'); } catch { return null; }
}
/** The names a binding pattern declares. */
function patNames(p, out) {
  if (!p) return out;
  if (p.type === 'Identifier') out.push(p.name);
  else if (p.type === 'ObjectPattern') p.properties.forEach(q => patNames(q.type === 'RestElement' ? q.argument : q.value, out));
  else if (p.type === 'ArrayPattern') p.elements.forEach(e => patNames(e, out));
  else if (p.type === 'RestElement') patNames(p.argument, out);
  else if (p.type === 'AssignmentPattern') patNames(p.left, out);
  return out;
}
/** Every node under `node`, depth first; `fn(node, inFunction)` returns false to stay out of a node's children. */
function walk(node, fn, inFn) {
  if (!node || typeof node.type !== 'string') return;
  if (fn(node, !!inFn) === false) return;
  const deeper = inFn || /^(FunctionDeclaration|FunctionExpression|ArrowFunctionExpression)$/.test(node.type);
  for (const k of Object.keys(node)) {
    if (k === 'type' || k === 'start' || k === 'end' || k === 'loc') continue;
    const v = node[k];
    if (Array.isArray(v)) v.forEach(x => walk(x, fn, deeper));
    else if (v && typeof v.type === 'string') walk(v, fn, deeper);
  }
}

/**
 * Make the later file's text from the joined source of the later files.
 * → { body: the code to run inside the module, names: every top-level name it defines, fns: its top-level functions }
 * Throws (with file and line) on what a later file may not do.
 */
function transform(code, A) {
  const ast = A.parse(code, { ecmaVersion: 'latest', sourceType: 'module', locations: true });
  const where = n => {
    const before = code.slice(0, n.start), m = [...before.matchAll(/\/\* =+ FILE: (\S+) =+ \*\//g)].pop();
    const line = m ? before.slice(m.index).split('\n').length - 1 : n.loc.start.line;
    return (m ? m[1] : 'the later files') + ':' + line;
  };
  const names = [], fns = [], edits = [];   // edits: [at, removeLength, insert]
  for (const n of ast.body) {
    if (/^(Import|Export)/.test(n.type)) throw new Error(`${where(n)}: a file that comes later cannot ${n.type.startsWith('Import') ? 'import' : 'export'}`);
    if (n.type === 'FunctionDeclaration') { names.push(n.id.name); fns.push(n.id.name); continue; }
    if (n.type === 'ClassDeclaration') {
      names.push(n.id.name);
      edits.push([n.start, 0, `;${n.id.name} = `], [n.end, 0, ';']);
      continue;
    }
    if (n.type === 'VariableDeclaration') {
      const kw = code.slice(n.start, n.declarations[0].start);
      if (!/^(const|let|var)\s+$/.test(kw)) throw new Error(`${where(n)}: cannot read this declaration`);
      edits.push([n.start, kw.length, ';' + kw.slice(1).replace(/[^\s]/g, ' ')]);   // same length: lines and columns stay
      for (const d of n.declarations) {
        patNames(d.id, names);
        if (d.id.type === 'ObjectPattern') edits.push([d.start, 0, '('], [d.end, 0, ')']);   // "{ a } = x" alone would be a block
        if (d.id.type !== 'Identifier' && !d.init) throw new Error(`${where(n)}: a pattern with nothing to take from`);
      }
      continue;
    }
    // any other statement: a "var" in it would be a name of the module, which the page could not see any more
    walk(n, (x, inFn) => {
      if (inFn) return false;
      if (x.type === 'VariableDeclaration' && x.kind === 'var') throw new Error(`${where(x)}: "var" inside a block at the top level of a file that comes later (use let or const)`);
      return true;
    });
  }
  // a top-level function keeps its own name inside the later file: assigning to it would leave the page's name behind
  const isFn = new Set(fns);
  const target = (x, at) => {
    if (!x) return;
    if (x.type === 'Identifier') { if (isFn.has(x.name)) throw new Error(`${where(at)}: "${x.name}" is a function of a file that comes later and is assigned to`); return; }
    if (x.type === 'ObjectPattern') x.properties.forEach(q => target(q.type === 'RestElement' ? q.argument : q.value, at));
    else if (x.type === 'ArrayPattern') x.elements.forEach(e => target(e, at));
    else if (x.type === 'RestElement') target(x.argument, at);
    else if (x.type === 'AssignmentPattern') target(x.left, at);
  };
  walk(ast, x => {
    if (x.type === 'AssignmentExpression') target(x.left, x);
    else if (x.type === 'UpdateExpression') target(x.argument, x);
    else if ((x.type === 'ForInStatement' || x.type === 'ForOfStatement') && x.left.type !== 'VariableDeclaration') target(x.left, x);
    return true;
  });
  const twice = names.filter((x, i) => names.indexOf(x) !== i);
  if (twice.length) throw new Error('declared twice in the files that come later: ' + [...new Set(twice)].join(', '));
  let body = code;
  edits.sort((a, b) => b[0] - a[0] || b[1] - a[1]).forEach(([at, cut, put]) => { body = body.slice(0, at) + put + body.slice(at + cut); });
  return { body, names, fns };
}

const listOf = (names, width = 150) => {   // "a, b, c" on lines of about `width` characters
  const lines = [];
  let cur = '';
  for (const n of names) { if (cur && cur.length + n.length + 2 > width) { lines.push(cur); cur = ''; } cur += (cur ? ', ' : '') + n; }
  if (cur) lines.push(cur);
  return lines.join(',\n  ');
};

/**
 * The later file and what the page needs for it. `joined`: the later files as assemble.js joins them (with their FILE marks).
 * → { file, text, names, fns, section } — section: the lines the build adds to the end of the page's module.
 */
function laterChunk(joined, files) {
  const A = acorn();
  if (!A) {   // this process has no parser: the same work in one started with Node's own
    const r = cp.spawnSync(process.execPath, ['--expose-internals', __filename, '--chunk'], { input: JSON.stringify({ joined, files }), encoding: 'utf8', maxBuffer: 1 << 28 });
    if (r.status !== 0) throw new Error('the later files could not be built: ' + String(r.stderr || r.error || '').trim().split('\n').filter(l => !/^\s+at /.test(l)).slice(-3).join(' '));
    return JSON.parse(r.stdout);
  }
  const { body, names, fns } = transform(joined, A);
  if (/<\/script/i.test(joined)) throw new Error('a file that comes later contains "</script"');
  // The code that runs: one async function, so the page can wait for it and a top-level "await" in a later file still works.
  const run = `(async () => {\nsxLaterFns({ ${listOf(fns)} });\n${body}\n})()`;
  const print = sha(run).slice(0, 16);
  const mark = `/* sellora-later ${print} */`;
  const file = `sellora-later-${print}.js`;
  const text = `${mark}\n${run}\n//# sourceURL=${file}\n`;
  A.parse('"use strict";' + text, { ecmaVersion: 'latest', sourceType: 'script' });   // it must stand as a script: the build stops here if it does not
  const section = `
/* ${'#'.repeat(100)}
 * THE FILES THAT COME LATER (frontend/scripts/later.js): ${files.length} files of src/app/LATER are not in this page. They are in
 * ${file}, which is fetched and run here when the first Advertising page opens (src/app/ads/ads-code.js).
 * Their top-level names, empty until then ("var": a name the files above may read before this line is reached):
 * ${'#'.repeat(100)} */
var ${listOf(names)};
/* the later file's first line: its functions, into the names above */
function sxLaterFns(o) {
  ({ ${listOf(fns)} } = o);
}
/* runs the later file's text here, inside the module: it reads and writes the module's names as the files above do */
function sxLaterRun(code) { return eval(code); }
/* what to fetch, and how its first line must read (another version of the page has another fingerprint) */
function sxLater() { return { file: '${file}', mark: '${mark}', files: ${files.length}, bytes: ${Buffer.byteLength(text)} }; }
`;
  return { file, text, names, fns, section };
}

if (require.main === module) {
  if (process.argv.includes('--chunk')) {
    let raw = '';
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', d => { raw += d; });
    process.stdin.on('end', () => {
      try { const { joined, files } = JSON.parse(raw); process.stdout.write(JSON.stringify(laterChunk(joined, files))); } catch (e) { console.error(e.message); process.exitCode = 1; }
    });
  } else {
    const { appFiles, joinApp } = require('./assemble.js');
    const src = path.join(FRONT, 'src'), all = appFiles(src), later = laterFiles(src, all);
    if (!later.length) { console.log('src/app/LATER names no file: everything is in the page'); return; }
    const c = laterChunk(joinApp(later, src), later);
    console.log(`${later.length} of ${all.length} files come later: ${c.file}, ${(Buffer.byteLength(c.text) / 1024).toFixed(0)} KB, ${c.names.length} top-level names (${c.fns.length} functions)`);
    later.forEach(f => console.log('  ' + f));
  }
}
module.exports = { laterFiles, laterChunk, transform, patNames, walk, acorn };
