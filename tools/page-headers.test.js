/* THE HEADERS THE PAGE IS SERVED WITH (frontend/nginx.conf; 24 Dec 2026). Runs with the other tools/*.test.js.
 * An nginx part (location) with an add_header of its own loses every add_header above it, so what must stand on every answer
 * has to stand in every such part. CI's docker job asks the running container too (.github/workflows/ci.yml). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const conf = readFileSync(new URL('../frontend/nginx.conf', import.meta.url), 'utf8').split('\n').filter(l => !/^\s*#/.test(l)).join('\n');
const NOTE = `add_header Content-Security-Policy-Report-Only "frame-ancestors 'self'" always;`;

/** Each part: its name, and the add_header lines that are its own (not those of the parts inside it). */
function parts() {
  const open = [], out = [];
  for (const line of conf.split('\n').map(l => l.trim())) {
    if (line.endsWith('{')) { const p = { name: line.slice(0, -1).trim(), own: [] }; open.push(p); out.push(p); }
    else if (line === '}') open.pop();
    else if (line.startsWith('add_header ')) open.at(-1).own.push(line);
  }
  assert.equal(open.length, 0, 'every { has its }');
  return out;
}

test('Sellora inside another site\'s page is noted on every answer: the line stands in every part that has headers of its own', () => {
  const list = parts(), withOwn = list.filter(p => p.own.length);
  assert.deepEqual(list.map(p => p.name).filter(n => n === 'server'), ['server']);
  assert.ok(withOwn.some(p => p.name === 'server'), 'the general headers');
  assert.ok(withOwn.length > 1, 'the parts with a cache rule');
  for (const p of withOwn) assert.equal(p.own.filter(l => l === NOTE).length, 1, p.name);
});

test('it is only noted: no header here blocks anything', () => {
  assert.doesNotMatch(conf, /Content-Security-Policy(?!-Report-Only)/i);
  assert.doesNotMatch(conf, /X-Frame-Options/i);
});
