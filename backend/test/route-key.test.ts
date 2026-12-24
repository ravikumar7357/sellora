/* Route names: the backend's (route-key.ts), Code.gs's own order, and the page's switch must all agree. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';
import vm from 'node:vm';
import { GET_ORDER, POST_ORDER, routeKeyGet, routeKeyPost, type Query } from '../src/core/router/route-key.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
/* the copy of today's router in this repo (backend/apps-script/Code.gs, taken from ridhi-apps/Pricing-API) */
const CODE_GS = join(HERE, '..', 'apps-script', 'Code.gs');
const SWITCH = join(HERE, '..', '..', 'frontend', 'runtime', 'backend-switch.js');

const CASES: [string, string, Record<string, unknown> | null, string][] = [
  ['GET', 'lh=poll&brand=CPC&id=1', null, 'lh:poll'],
  ['GET', 'key=k&children=B0X', null, 'children'],
  ['GET', 'asin=B0X', null, 'asin'],
  ['GET', '', null, 'asin'],
  ['GET', 'ads=act', null, 'asin'],
  ['GET', 'ads=ppcFetch&id=9', null, 'ads:ppcFetch'],
  ['GET', 'cache=adEntities', null, 'cache=adEntities'],
  ['GET', 'cache=lmListings_SP_0_1', null, 'cache=lmListings_SP_0_1'],
  ['GET', 'cacheState=1', null, 'cacheState'],
  ['GET', 'inv=1&ping=1', null, 'inv'],
  ['GET', 'ping=1&children=x', null, 'ping'],
  ['GET', 'sales30=chunk&book=1', null, 'sales30:chunk'],
  ['GET', 'sales30=1', null, 'sales30'],
  ['GET', 'listing=review&asin=B0', null, 'listing:review'],
  ['GET', 'shoptest=1', null, 'shoptest'],
  ['GET', 'route=lh:poll&cache=x', null, 'lh:poll'],
  ['POST', 'creator=order', { lfix: 'patch' }, 'POST ?creator=order'],
  ['POST', '', { lfix: 'patch' }, 'POST lfix:patch'],
  ['POST', '', { mail: 'po', limg: 'patch' }, 'POST mail:po'],
  ['POST', '', { listing: 'review' }, 'POST listing:review'],
  ['POST', '', { ai: 'sales_insight' }, 'POST ai:sales_insight'],
  ['POST', '', { nope: 1 }, 'POST unknown'],
  ['POST', '', { ads: 'apply', calls: [] }, 'POST ads:apply'],   // new Sellora's own (POST_NEW), after everything Code.gs names
  ['POST', '', { ads: 'undo' }, 'POST ads:undo'],
  ['POST', '', { ads: 'ppcFetch' }, 'POST unknown'],
  ['POST', '', { ads: 'apply', lfix: 'patch' }, 'POST lfix:patch'],
  ['POST', 'route=lfix:patch', {}, 'POST lfix:patch'],
];

const toQuery = (s: string): Query => Object.fromEntries(new URLSearchParams(s));

test('route names', () => {
  for (const [m, qs, b, want] of CASES) {
    const got = m === 'GET' ? routeKeyGet(toQuery(qs)) : routeKeyPost(toQuery(qs), b ?? {});
    assert.equal(got, want, `${m} ?${qs} ${JSON.stringify(b)}`);
  }
});

/* Read Code.gs's doGet / doPost the way a person would: every `if (p.x === 'v')` / `if (p.x)` in order. */
function codeGsOrder(fn: 'doGet' | 'doPost'): string[] {
  const code = readFileSync(CODE_GS, 'utf8');
  const i = code.indexOf(`function ${fn}(`);
  let d = 0, j = code.indexOf('{', i);
  const st = j;
  for (; j < code.length; j++) { if (code[j] === '{') d++; else if (code[j] === '}' && !--d) break; }
  const out: string[] = [];
  for (const ln of code.slice(st, j).split('\n')) {
    const m = /^\s*if \((.+?)\)\s*(\{|return)/.exec(ln);
    if (!m) continue;
    const cond = m[1]!;
    let mm: RegExpExecArray | null;
    if ((mm = /^p\.(\w+) === '([^']+)'$/.exec(cond))) out.push(`${mm[1]}:${mm[2]}`);
    else if ((mm = /^p\.(\w+)$/.exec(cond))) out.push(mm[1]!);
    else if (/^p\.cache && typeof ADS_TABS/.test(cond)) out.push('cache');
  }
  return [...new Set(out)];
}

test('GET_ORDER and POST_ORDER are Code.gs\'s order (re-read Code.gs when this fails)', { skip: !existsSync(CODE_GS) && 'backend/apps-script/Code.gs not here' }, () => {
  /* doGet's first line handles the four diagnostic routes together: `if (p.shoptest || p.propnames || …)`, then one by one. */
  assert.deepEqual(codeGsOrder('doGet'), [...GET_ORDER]);
  assert.deepEqual(codeGsOrder('doPost'), [...POST_ORDER]);
});

test('the page\'s switch names every route the same way', { skip: !existsSync(SWITCH) && 'frontend not here' }, () => {
  const window: Record<string, unknown> = { fetch: () => Promise.resolve(), location: { href: 'http://localhost/' }, SELLORA_BACKEND: { routes: {} } };
  vm.runInContext(readFileSync(SWITCH, 'utf8'), vm.createContext({ window, URL, URLSearchParams, JSON, String, Object }));
  const rk = window.SELLORA_ROUTE_KEY as (m: string, q: URLSearchParams, b: unknown) => string;
  for (const [m, qs, b, want] of CASES) assert.equal(rk(m, new URLSearchParams(qs), b), want, `${m} ?${qs}`);
  /* and on every single route, alone */
  for (const k of GET_ORDER) {
    const c = k.indexOf(':'), qs = c < 0 ? `${k}=1` : `${k.slice(0, c)}=${k.slice(c + 1)}`;
    assert.equal(rk('GET', new URLSearchParams(qs), null), routeKeyGet(toQuery(qs)), qs);
  }
  for (const k of POST_ORDER) {
    const [a, v] = k.split(':');
    assert.equal(rk('POST', new URLSearchParams(''), { [a!]: v }), routeKeyPost({}, { [a!]: v }), k);
  }
});
