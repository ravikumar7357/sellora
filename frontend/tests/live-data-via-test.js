/* LIVE VS LAST YEAR THROUGH THE BACKEND (17 Dec 2026). node tests/live-data-via-test.js
 * public/live-data.js asks the app's window.LIVE_DATA_VIA first (new Sellora: ?route=live:page, after sign-in) and never
 * sends the public key then; when it answers null (not on the new backend, or the public live.html) the old way is used. */
const fs = require('fs'), path = require('path'), vm = require('vm');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('  PASS ' + n); } else { fail++; console.log('  FAIL ' + n + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'live-data.js'), 'utf8');
function make(via) {
  const fetched = [];
  const ctx = { window: {}, Date, Math, JSON, Promise, Object, Array, String, Number, Set,
    fetch: async (u, init) => { fetched.push([u, init.headers.apikey]); return { ok: true, status: 200, text: async () => JSON.stringify({ ok: true, day: '2026-12-17', src: 'anon' }) }; } };
  if (via) ctx.window.LIVE_DATA_VIA = via;
  vm.createContext(ctx);
  vm.runInContext(SRC, ctx);
  return { L: ctx.window.LiveData, fetched };
}
(async () => {
  {
    const asked = [];
    const { L, fetched } = make((day, days) => { asked.push([day, days]); return Promise.resolve({ ok: true, day: '2026-12-17', src: 'backend' }); });
    const pd = await L.load('2026-12-17');
    ok('new Sellora: through the backend (live:page), the day and 800 days', pd.src === 'backend' && JSON.stringify(asked) === JSON.stringify([['2026-12-17', 800]]), asked);
    ok('…and nothing sent to Supabase with the public key', fetched.length === 0, fetched);
  }
  {
    const { L } = make(() => Promise.resolve({ ok: false, error: 'Unauthorized.' }));
    let err = '';
    try { await L.load('2026-12-17'); } catch (e) { err = String(e.message); }
    ok('the backend refusing: a clear error, never the public key as a fallback', /Unauthorized/.test(err), err);
  }
  {
    const { L, fetched } = make(() => null);
    const pd = await L.load('2026-12-17');
    ok('not on the new backend (the hook answers null): the old way', pd.src === 'anon' && fetched.length === 1);
  }
  {
    const { L, fetched } = make(null);
    const pd = await L.load('2026-12-17');
    ok('the public live.html (no hook): the old way', pd.src === 'anon' && fetched.length === 1);
  }
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
