#!/usr/bin/env node
/* THE PAGE'S CODE, READ BY ESLINT (part of `npm run lint`; 24 Dec 2026): the files of Advertising, Inventory and
 * Reimbursement (frontend/src/app/ads, inventory, reimb), for mistakes nobody means to make:
 *   - a name that exists nowhere (a spelling mistake: the page would stop there, and only when somebody gets to that line);
 *   - code that never runs (below a return, or a condition an earlier one already took);
 *   - the same key, case or argument twice, a const that is given a new value, a comparison that is never true.
 * No style rule: how the code looks is not its business. It reads, it changes nothing.
 *
 *   node tools/check-page-code.js      exit 1, with the file and line of each problem
 *
 * WHY NOT `eslint frontend/src`: all files of the page share ONE scope (src/app/ORDER), so a file by itself is full of names
 * that live in the others. Here they are joined exactly as the build joins them (frontend/scripts/assemble.js joinApp), read
 * once, and each problem is told with its own file and line. The other groups (core, listing, sales, research) are read
 * too, for their names, but nothing is said about them: to add one, put it in GROUPS. */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { Linter } from 'eslint';

const { appFiles, joinApp } = createRequire(import.meta.url)('../frontend/scripts/assemble.js');
const SRC = fileURLToPath(new URL('../frontend/src', import.meta.url));

export const GROUPS = ['ads', 'inventory', 'reimb'];

const RULES = ['no-undef', 'no-unreachable', 'no-dupe-else-if', 'no-duplicate-case', 'no-dupe-keys', 'no-dupe-args',
  'no-const-assign', 'no-func-assign', 'no-self-assign', 'no-self-compare', 'use-isnan', 'valid-typeof', 'no-unsafe-negation',
  'no-unsafe-finally'];

/* What the browser gives. Left out on purpose: the browser's own `name`, `event`, `status`, `top`, `parent`, `length`, … A file
 * that forgot to declare one of those would otherwise pass. A new one the page needs: add it here. */
const BROWSER = `window document console location history navigator performance localStorage sessionStorage indexedDB
  fetch URL URLSearchParams AbortController Blob File FileReader FormData Headers Response TextEncoder TextDecoder
  CompressionStream DecompressionStream crypto atob btoa structuredClone
  setTimeout clearTimeout setInterval clearInterval queueMicrotask requestAnimationFrame cancelAnimationFrame requestIdleCallback
  CSS Image Event CustomEvent KeyboardEvent MouseEvent IntersectionObserver MutationObserver PerformanceObserver ResizeObserver
  getComputedStyle matchMedia innerWidth innerHeight scrollX scrollY devicePixelRatio alert confirm prompt`;
/* What the page gets from outside src/app/. */
const PAGE = `LiveData
  sxLater sxLaterRun`;   // public/live-data.js; the lines the build adds for the files that come later (scripts/later.js)

const globals = Object.fromEntries((BROWSER + ' ' + PAGE).trim().split(/\s+/).map(n => [n, 'readonly']));

/** The joined code (with the build's "FILE:" lines) → [{ file, line, text }], the problems in `groups`. A line the browser could not
 * read at all is told whichever group it is in: then the whole page is dead. */
export function check(joined, groups = GROUPS) {
  const starts = [];
  joined.split('\n').forEach((l, i) => { const m = /^\/\* =+ FILE: src\/app\/(\S+) =+ \*\/\r?$/.exec(l); if (m) starts.push({ file: m[1], at: i + 1 }); });
  const found = new Linter().verify(joined, {
    languageOptions: { ecmaVersion: 'latest', sourceType: 'module', globals },
    linterOptions: { noInlineConfig: true, reportUnusedDisableDirectives: 'off' },
    rules: Object.fromEntries(RULES.map(r => [r, 'error'])),
  });
  return found.filter(m => m.ruleId || m.fatal).map(m => {   // the rest: "this comment has no effect"
    const s = starts.findLast(x => x.at < m.line) ?? { file: '?', at: 0 };
    return { file: s.file, line: m.line - s.at, text: m.message + (m.ruleId ? ' (' + m.ruleId + ')' : ''), dead: !!m.fatal };
  }).filter(p => p.dead || groups.includes(p.file.split('/')[0])).map(({ file, line, text }) => ({ file, line, text }));
}

/** The page as it is in this folder. */
export function checkPage() {
  const files = appFiles(SRC);
  return { files: files.filter(f => GROUPS.includes(f.split('/')[0])), problems: check(joinApp(files, SRC)) };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { files, problems } = checkPage();
  const lineOf = p => { try { return readFileSync(SRC + '/app/' + p.file, 'utf8').split('\n')[p.line - 1].trim().slice(0, 160); } catch { return ''; } };
  for (const p of problems) console.error(`frontend/src/app/${p.file}:${p.line}  ${p.text}\n    ${lineOf(p)}`);
  console.log(`the page's code: ${files.length} files of ${GROUPS.join(', ')} read, ${problems.length ? problems.length + ' to look at' : 'nothing to look at'}`);
  if (problems.length) {
    console.error('A name the browser or another script really gives? Add it to the list in tools/check-page-code.js.');
    process.exit(1);
  }
}
