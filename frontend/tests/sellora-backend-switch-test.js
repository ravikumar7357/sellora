/* OUR OWN TEST (never touched by the sync): the backend switch (config/backend.js + runtime/backend-switch.js).
 *   node tests/sellora-backend-switch-test.js */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');

const FRONT = path.join(__dirname, '..');
const CFG = fs.readFileSync(path.join(FRONT, 'config', 'backend.js'), 'utf8');
const RUN = fs.readFileSync(path.join(FRONT, 'runtime', 'backend-switch.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra ? ' — ' + extra : '')); } };

const AS = 'https://script.google.com/macros/s/AKfyc-test/exec';

/* A page with a recording fetch; `cfg` replaces window.SELLORA_BACKEND after config/backend.js ran (null = as shipped). */
function page(cfg) {
  const calls = [];
  const realFetch = function (...args) { calls.push({ args, self: this }); return Promise.resolve('answer'); };
  const window = { fetch: realFetch, location: { href: 'http://localhost:8081/' } };
  const ctx = vm.createContext({ window, URL, URLSearchParams, JSON, String, Object });
  vm.runInContext(CFG, ctx);
  if (cfg) window.SELLORA_BACKEND = cfg;
  vm.runInContext(RUN, ctx);
  return { window, calls, realFetch };
}

/* 1. As shipped (14 Dec 2026: default "new" for manual testing on the test server): EVERY Apps Script request goes to the
 *    new backend. The routes listed are the ones that passed parity (docs/ownership.md marks them NEW). */
const NEW = 'https://erp.ridhiblockprint.info/sellora/backend/exec';
const shipped = page(null);
const MOVED = ['asin', 'research', 'dd',   // G1, parity batch-3, 12 Dec 2026 (children waits for the ERP orders copy)
  'limg:get', 'lfix:get', 'lfix:schema', 'lfix:content', 'lfix:cat', 'lfix:comp',   // G6a, parity batch-7a, 12 Dec 2026
  'lh:content', 'lh:aplusasin', 'lh:aplusdoc', 'lh:bsr',   // G6b, parity batch-7b, 12 Dec 2026
  'ads:profiles', 'ads:ppcRange', 'ads:ppcStatus', 'ads:ppcFetch', 'traffic:create', 'traffic:status', 'traffic:fetch',   // G5, batch-6
  'live:page'];   // Live vs Last Year: made for new Sellora, never on Apps Script (2 Jan 2027)
ok('config/backend.js ships with default "new" (manual testing on the test server, 14 Dec 2026)', shipped.window.SELLORA_BACKEND.default === 'new');
ok('…only the routes that passed parity, and live:page, are listed: ' + MOVED.join(', '),
  JSON.stringify(Object.keys(shipped.window.SELLORA_BACKEND.routes).sort()) === JSON.stringify([...MOVED].sort())
  && MOVED.every(r => shipped.window.SELLORA_BACKEND.routes[r] === 'new'));
ok('…the new backend address is the droplet\'s, over https', shipped.window.SELLORA_BACKEND.newBackendUrl === NEW);
const u1 = new URL(AS); u1.searchParams.set('key', 'k'); u1.searchParams.set('lh', 'poll');
const init1 = { redirect: 'follow' };
shipped.window.fetch(u1, init1);
const s1 = new URL(String(shipped.calls[0].args[0]));
ok('as shipped, a route not listed (lh:poll) goes to the new backend with the same query and the same init',
  s1.origin + s1.pathname === NEW && s1.searchParams.get('lh') === 'poll' && s1.searchParams.get('key') === 'k' && shipped.calls[0].args[1] === init1);
const body = JSON.stringify({ key: 'w', lfix: 'patch', sku: 'X' });
shipped.window.fetch(AS, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body });
ok('…and so does a POST (lfix:patch), with the same body', String(shipped.calls[1].args[0]).startsWith(NEW) && shipped.calls[1].args[1].body === body);
shipped.window.fetch('https://firestore.googleapis.com/v1/x');
ok('a request to any other address goes through untouched', shipped.calls[2].args[0] === 'https://firestore.googleapis.com/v1/x');
ok('the real fetch is called on window (no "Illegal invocation")', shipped.calls.every(c => c.self === shipped.window));
const ua = new URL(AS); ua.searchParams.set('key', 'k'); ua.searchParams.set('asin', 'B0TEST');
shipped.window.fetch(ua);
const toNew = String(shipped.calls[shipped.calls.length - 1].args[0]);
ok('as shipped, an ASIN lookup goes to the new backend with the same query', toNew.startsWith(NEW + '?') && /asin=B0TEST/.test(toNew) && /key=k/.test(toNew));
const uc = new URL(AS); uc.searchParams.set('key', 'k'); uc.searchParams.set('children', 'B0P');
shipped.window.fetch(uc);
const toNewC = String(shipped.calls[shipped.calls.length - 1].args[0]);
ok('…and so does children (not listed: the default sends it)', toNewC.startsWith(NEW + '?') && /children=B0P/.test(toNewC));

/* 1b. The same routes with default "apps-script" (as before 14 Dec 2026): a route not listed goes to Apps Script untouched. */
const asDef = page(Object.assign({}, shipped.window.SELLORA_BACKEND, { default: 'apps-script' }));
asDef.window.fetch(u1, init1);
ok('default "apps-script": a GET to Apps Script goes to the real fetch with the SAME arguments (same objects)', asDef.calls.length === 1 && asDef.calls[0].args[0] === u1 && asDef.calls[0].args[1] === init1);
asDef.window.fetch(AS, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body });
ok('…a POST to Apps Script goes through untouched', asDef.calls[1].args[0] === AS && asDef.calls[1].args[1].body === body);
asDef.window.fetch(ua);
ok('…a listed route (asin) still goes to the new backend', String(asDef.calls[2].args[0]).startsWith(NEW + '?'));
asDef.window.fetch(uc);
ok('…and children goes to Apps Script', asDef.calls[3].args[0] === uc);
ok('…the real fetch is called on window (no "Illegal invocation")', asDef.calls.every(c => c.self === asDef.window));

/* 1c. Live vs Last Year asks the new backend by name, whatever the default is: the page's own onNewBackend (core/stock-doc.js)
 *     and the line that hands public/live-data.js its way in (sales/brand-analytics.js), run on the file as shipped. */
const cut = (file, from, to) => {
  const t = fs.readFileSync(path.join(FRONT, 'src', 'app', file), 'utf8'), a = t.indexOf(from), b = t.indexOf(to, a);
  if (a < 0 || b < 0) throw new Error(file + ': "' + from + '" is not there any more');
  return t.slice(a, b + to.length);
};
for (const def of ['new', 'apps-script']) {
  const p = page(Object.assign({}, shipped.window.SELLORA_BACKEND, { default: def }));
  const asked = [];
  vm.runInContext(cut('core/stock-doc.js', 'function onNewBackend(route) {', '\n}') + '\n'
    + cut('sales/brand-analytics.js', 'window.LIVE_DATA_VIA = ', ': null);'),
  vm.createContext({ window: p.window, baCallNet: q => { asked.push(q); return Promise.resolve({ ok: true }); } }));
  const via = p.window.LIVE_DATA_VIA('2027-01-02', 10);
  ok(`default "${def}": Live vs Last Year asks Sellora's own backend (live:page)`, !!via && asked.length === 1
    && asked[0].route === 'live:page' && asked[0].day === '2027-01-02' && asked[0].days === 10, JSON.stringify(asked));
  p.window.fetch(AS + '?key=k&route=live:page&days=10');
  ok('…and the call goes to the new backend\'s address', String(p.calls[0].args[0]).startsWith(NEW + '?') && /route=live%3Apage/.test(String(p.calls[0].args[0])), String(p.calls[0].args[0]));
}

/* 2. A route set to "new" without an address still goes to Apps Script. */
const noAddr = page({ newBackendUrl: '', default: 'apps-script', routes: { 'lh:poll': 'new' } });
noAddr.window.fetch(u1);
ok('"new" without newBackendUrl → still Apps Script', noAddr.calls[0].args[0] === u1);

/* 3. Moving routes. */
const moved = page({ newBackendUrl: 'http://localhost:3000/exec', default: 'apps-script', routes: { 'lh:poll': 'new', 'cache=daily': 'new', 'POST lfix:patch': 'new' } });
moved.window.fetch(u1, init1);
const sent = new URL(String(moved.calls[0].args[0]));
ok('a moved GET goes to the new backend', sent.origin + sent.pathname === 'http://localhost:3000/exec');
ok('…with the same query (key included)', sent.searchParams.get('lh') === 'poll' && sent.searchParams.get('key') === 'k');
ok('…and the same init', moved.calls[0].args[1] === init1);
const u2 = new URL(AS); u2.searchParams.set('lh', 'create');
moved.window.fetch(u2.toString());
ok('a route not moved still goes to Apps Script', moved.calls[1].args[0] === u2.toString());
moved.window.fetch(AS + '?key=k&cache=daily');
ok('a moved cache route goes to the new backend', String(moved.calls[2].args[0]).startsWith('http://localhost:3000/exec?'));
moved.window.fetch(AS + '?key=k&cache=weekly');
ok('…another cache name does not', moved.calls[3].args[0] === AS + '?key=k&cache=weekly');
moved.window.fetch(AS, { method: 'POST', body });
ok('a moved POST (by its body) goes to the new backend with the same body', String(moved.calls[4].args[0]).startsWith('http://localhost:3000/exec') && moved.calls[4].args[1].body === body);
moved.window.fetch(AS, { method: 'POST', body: JSON.stringify({ key: 'w', limg: 'patch' }) });
ok('…another POST does not', moved.calls[5].args[0] === AS);
moved.window.fetch(AS, { method: 'POST', body: 'not json' });
ok('a POST whose body is not JSON goes through untouched', moved.calls[6].args[0] === AS);

/* 4. Route names (the backend's test checks the same names on its side). */
const rk = moved.window.SELLORA_ROUTE_KEY;
const q = s => new URLSearchParams(s);
const cases = [
  ['GET', 'lh=poll&brand=CPC', null, 'lh:poll'],
  ['GET', 'children=B0X', null, 'children'],
  ['GET', 'asin=B0X', null, 'asin'],
  ['GET', '', null, 'asin'],
  ['GET', 'ads=act', null, 'asin'],
  ['GET', 'cache=lmMeta', null, 'cache=lmMeta'],
  ['GET', 'inv=1&ping=1', null, 'inv'],
  ['GET', 'sales30=chunk', null, 'sales30:chunk'],
  ['GET', 'sales30=1', null, 'sales30'],
  ['GET', 'route=lh:poll&cache=x', null, 'lh:poll'],
  ['POST', 'creator=order', { lfix: 'patch' }, 'POST ?creator=order'],
  ['POST', '', { lfix: 'patch' }, 'POST lfix:patch'],
  ['POST', '', { listing: 'review' }, 'POST listing:review'],
  ['POST', '', { nope: 1 }, 'POST unknown'],
];
for (const [m, qs, b, want] of cases) ok(`route name: ${m} ?${qs} ${b ? JSON.stringify(b) : ''} → ${want}`, rk(m, q(qs), b) === want, rk(m, q(qs), b));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
