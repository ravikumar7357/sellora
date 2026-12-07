#!/usr/bin/env node
/* OWNERSHIP CHECK (runs in sellora-ci): every row of every table in docs/ownership.md that has an "Owner" column
 * must name an owner, and every "Status" must be one of AS / SHADOW / NEW / retire.
 *
 *   node tools/check-ownership.js                    checks docs/ownership.md
 *   node tools/check-ownership.js path/to/file.md    checks another file
 *
 * Exit 1 with the line numbers of every bad row. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));

const STATUSES = ['AS', 'SHADOW', 'NEW', 'retire'];

/* Split a markdown table row into cells; "\|" inside a cell is a literal bar, not a cell edge. */
export function cells(line) {
  const out = [];
  let cur = '';
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '\\' && line[i + 1] === '|') { cur += '|'; i++; continue; }
    if (ch === '|') { out.push(cur.trim()); cur = ''; continue; }
    cur += ch;
  }
  out.push(cur.trim());
  return out.slice(1, -1);   // a row starts and ends with "|"
}

/* Status cells may carry a short note after the word, e.g. "AS (not deployed)". The word must come first. */
const statusOk = s => STATUSES.some(w => s === w || s.startsWith(w + ' ') || s.startsWith(w + ' ('));
const strip = s => s.replace(/[*_`]/g, '').trim();

export function check(text) {
  const lines = text.split(/\r?\n/);
  const problems = [];
  let header = null, tables = 0, rows = 0, owned = 0;
  lines.forEach((line, i) => {
    if (!line.trim().startsWith('|')) { header = null; return; }
    const c = cells(line.trim());
    if (!header) { header = c.map(strip); if (header.includes('Owner')) tables++; return; }
    if (c.every(x => /^:?-{3,}:?$/.test(x))) return;   // the |---|---| line
    const oi = header.indexOf('Owner'), si = header.indexOf('Status');
    if (oi < 0) return;
    rows++;
    if (c.length !== header.length) problems.push(`line ${i + 1}: ${c.length} cells, the table has ${header.length} columns`);
    const owner = strip(c[oi] || '');
    if (!owner || /^[-—–?]+$/.test(owner)) problems.push(`line ${i + 1}: no Owner — ${strip(c[0] || '').slice(0, 60)}`);
    else owned++;
    if (si >= 0 && !statusOk(strip(c[si] || ''))) problems.push(`line ${i + 1}: Status "${strip(c[si] || '')}" is not one of ${STATUSES.join(' / ')}`);
  });
  return { problems, tables, rows, owned };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const file = process.argv[2] || path.join(HERE, '..', 'docs', 'ownership.md');
  const r = check(fs.readFileSync(file, 'utf8'));
  if (!r.tables) { console.error(`${file}: no table with an Owner column`); process.exit(1); }
  if (r.problems.length) {
    console.error(`${path.basename(file)}: ${r.problems.length} problem(s)\n  ` + r.problems.join('\n  '));
    process.exit(1);
  }
  console.log(`${path.basename(file)}: ${r.tables} tables, ${r.rows} rows, every row has an Owner and a valid Status`);
}
