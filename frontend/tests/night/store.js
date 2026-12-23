/* NIGHT CHECK, NEVER MERGED: the browser's own store in a real browser: fine, slow, stuck, refused, full, and big copies on a slow computer; this branch against main. */
'use strict';
const L = require('./lib.js'), sleep = ms => new Promise(r => setTimeout(r, ms)), KIND = process.argv[2];
const PATCH = { fine: '', slow: `const g = IDBObjectStore.prototype.get; IDBObjectStore.prototype.get = function (k) { const f = {}, r = g.call(this, k); if (this.name !== 'c') return r; r.addEventListener('success', () => setTimeout(() => { f.result = r.result; f.onsuccess && f.onsuccess({ target: f }); }, 3000)); return f; };`,
  stuck: `IDBFactory.prototype.open = function () { return {}; };`, refused: `IDBFactory.prototype.open = function () { throw new DOMException('denied', 'SecurityError'); };`,
  full: `IDBObjectStore.prototype.put = function () { const f = { error: new DOMException('full', 'QuotaExceededError') }; setTimeout(() => f.onerror && f.onerror({ target: f }), 5); return f; };`, big: '',
  stuckcache: `const o = IDBFactory.prototype.open; IDBFactory.prototype.open = function (n, v) { return n === 'sellora-cache' ? {} : o.call(this, n, v); };`, stucklisting: `const o = IDBFactory.prototype.open; IDBFactory.prototype.open = function (n, v) { return n === 'selloraListingMatch' ? {} : o.call(this, n, v); };` };
const TIME = `(() => { window.__GETS = []; const g = IDBObjectStore.prototype.get; IDBObjectStore.prototype.get = function (k) { const t = performance.now(), r = g.call(this, k); if (this.name === 'c' && r.addEventListener) r.addEventListener('success', () => window.__GETS.push([String(k).split('|')[1], Math.round(performance.now() - t), r.result ? String(r.result.text || '').length : 0])); return r; }; })();`;
const PAGES = [['sales', '#paneSales'], ['salert', '#paneSalert'], ['vins', '#paneVins'], ['trends', '#paneTrends'], ['ngram', '#paneNgram'], ['ppcn', '#panePpcn'], ['st', '#paneSt'], ['deals', '#paneDeals'], ['daypart', '#paneDaypart'], ['health', '#paneHealth'], ['today', '#paneToday']];
async function run(which) {
  const T = L.harness(which); L.more(T.CACHE);
  if (KIND === 'big') for (const b of ['SP', 'CPC']) for (const c of ['stSettled', 'tgtSettled']) { const R = T.CACHE[c].d[b].rows, x = R[0]; for (let i = 0; i < 25000; i++) R.push(Object.assign({}, x, { t: x.t + ' word number ' + i, c: 3, sp: 1.2, o: 0, s: 0, i: 60 })); }
  const H = await T.start(), { ev, Hm, send, MODE, LOG, errs } = H, out = [];
  MODE.lists = true; MODE.store = Object.assign({}, L.STOCK, L.TGT); MODE.wait = () => 400;
  await H.fresh();
  if (KIND !== 'fine0') { await send('Page.navigate', { url: H.BASE + '/#ngram' }); await H.signedIn(); await sleep(KIND === 'big' ? 14000 : 7000); for (const [t] of PAGES.slice(0, 4)) { await ev(`location.hash = '#${t}'`); await sleep(2500); } }   // a first visit fills the store
  await send('Page.addScriptToEvaluateOnNewDocument', { source: (KIND === 'big' ? '' : PATCH[KIND]) + TIME });
  if (KIND === 'big') await send('Emulation.setCPUThrottlingRate', { rate: 6 });
  for (const [t, sel] of KIND === 'big' ? PAGES.filter(p => ['ngram', 'st', 'trends'].includes(p[0])) : PAGES.filter(p => p[0] === 'health')) {
    await send('Page.navigate', { url: 'about:blank' }); await sleep(200); LOG.length = 0; const t0 = Date.now(); await send('Page.navigate', { url: H.BASE + '/#' + t }); await H.signedIn();
    let last = '', still = 0, n = 0, first = 0; const cap = KIND === 'big' ? 45000 : 20000;
    while (Date.now() - t0 < cap) { const x = L.norm(await ev(`(document.querySelector('${sel}') || {}).innerText || ''`)); const busy = await ev(`!!document.querySelector('${sel} [aria-busy="true"], ${sel} .pk-loading, ${sel} .adx-cskel, .ads-load:not(.hide)')`); if (x === last && !busy && x.length > 300) { if (!still) first = Date.now() - t0; still++; } else still = 0; last = x; n = x.length; if (still > 6) break; await sleep(300); }
    await sleep(KIND === 'slow' ? 3500 : 500);
    out.push({ t, ms: still > 6 ? first : 'NEVER SETTLED', letters: n, asked: LOG.map(x => JSON.stringify(x.q)).sort(), text: L.norm(await ev(`(document.querySelector('${sel}') || {}).innerText || ''`)), stuck: await Hm(`typeof BA_IDB_STUCK === 'undefined' ? 'main' : BA_IDB_STUCK`), busy: still > 6 ? '' : await ev(`[...document.querySelectorAll('${sel} [aria-busy="true"], ${sel} .pk-loading, ${sel} .adx-cskel, .ads-load:not(.hide)')].map(e => e.id + '.' + e.className).slice(0, 4).join(' ') + ' :: ' + (document.querySelector('${sel}') || {}).innerText.slice(0, 160)`), bar: await ev(`!!document.getElementById('baNewer')`), gets: await ev('window.__GETS') });
  }
  out.errs = [...new Set(errs)].map(e => e.slice(0, 200)); H.stop(); return out;
}
(async () => {
  const a = await run('main'), b = await run('pr');   // one after the other: they are timed
  L.say(`== store: ${KIND} ==`);
  a.forEach((x, i) => { const y = b[i]; L.say(`${x.t}: ready after main ${x.ms} now ${y.ms}; backend calls main ${x.asked.length} now ${y.asked.length}${JSON.stringify(x.asked) === JSON.stringify(y.asked) ? ' the same' : ' DIFFERENT ' + JSON.stringify(y.asked.filter(q => !x.asked.includes(q))).slice(0, 300)}; words ${x.text === y.text ? 'the same' : 'differ'} (${x.letters}, ${y.letters}); newer bar ${x.bar} ${y.bar}; stuck flag ${y.stuck}${x.busy || y.busy ? ' BUSY main ' + JSON.stringify(x.busy) + ' now ' + JSON.stringify(y.busy) : ''}`);
    if (x.t === 'health' && x.text !== y.text) L.say('   HEALTH main:', x.text, '\n   HEALTH now:', y.text);
    if (KIND === 'big' || KIND === 'fine') L.say('   reads of the store [name, ms, letters] main', x.gets, 'now', y.gets); });
  L.say('errors main', a.errs.slice(0, 5), 'now', b.errs.slice(0, 5)); L.done('store-' + KIND); process.exit(0);
})().catch(e => { L.say('ERR', e.stack); L.done('store-' + KIND); process.exit(1); });
