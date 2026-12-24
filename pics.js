/* NEVER MERGED (24 Dec 2026): the new sign-in screen of Sellora beside the design it was made from, its pictures, and "Keep me signed in" and
 * "Forgot password?" with Google's REAL sign-in kit. The page is the real build; Google's sign-in SERVER is played by this file (made-up
 * accounts), so nothing is signed in anywhere and no mail is sent. Fonts and the kit itself come from Google.   TREE=<checkout> node pics.js */
/* global WebSocket */
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), http = require('http'), cp = require('child_process');
const TREE = process.env.TREE, { assemble } = require(path.join(TREE, 'frontend', 'scripts', 'assemble.js'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
let bad = 0;
const ok = (n, c, x) => { if (!c) bad++; console.log((c ? '  PASS ' : '  FAIL ') + n + (c || x === undefined ? '' : ' — ' + JSON.stringify(x).slice(0, 700))); };
const eq = (n, a, b) => ok(n, JSON.stringify(a) === JSON.stringify(b), { got: a, want: b });
const page = assemble().replace(/<script>\/\* Sellora backend switch:[\s\S]*?<\/script>\n/g, '');
const design = fs.readFileSync(path.join(__dirname, 'design.html'), 'utf8');
const server = http.createServer((q, r) => { const p = q.url.split('?')[0]; r.setHeader('content-type', 'text/html; charset=utf-8');
  if (p === '/') return r.end(page); if (p === '/design') return r.end(design); if (p === '/blank') return r.end('<!doctype html><title>blank</title>'); r.statusCode = 404; r.end('no'); });
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const asked = [];
function google(url, post) {   // Google's sign-in server, played here
  const b = post ? JSON.parse(post) : {}, now = Math.floor(Date.now() / 1000);
  asked.push(url.replace(/^https:\/\/([^/]+).*\/(accounts:\w+|token).*/, '$2') + (b.requestType ? ' ' + b.requestType + ' ' + b.email : b.email ? ' ' + b.email : ''));
  if (/signInWithPassword/.test(url)) return b.password === 'right-one' ? [200, { localId: 'u1', email: b.email, displayName: '', idToken: [b64({ alg: 'none' }), b64({ iat: now, exp: now + 3600, auth_time: now, sub: 'u1', user_id: 'u1', firebase: { sign_in_provider: 'password' } }), 'x'].join('.'), refreshToken: 'r1', expiresIn: '3600', registered: true }] : [400, { error: { code: 400, message: 'INVALID_LOGIN_CREDENTIALS' } }];
  if (/accounts:lookup/.test(url)) return [200, { users: [{ localId: 'u1', email: 'asha@example.com', emailVerified: true, providerUserInfo: [{ providerId: 'password', email: 'asha@example.com', federatedId: 'asha@example.com', rawId: 'asha@example.com' }], lastLoginAt: String(now * 1000), createdAt: String(now * 1000) }] }];
  if (/sendOobCode/.test(url)) return b.email === 'nobody@example.com' ? [400, { error: { code: 400, message: 'EMAIL_NOT_FOUND' } }] : [200, { email: b.email }];
  return [404, { error: { code: 404, message: 'NOT_PLAYED' } }];
}
(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const BASE = 'http://127.0.0.1:' + server.address().port, PROF = fs.mkdtempSync(path.join(os.tmpdir(), 'p-'));
  const chrome = cp.spawn('/usr/bin/google-chrome', ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + PROF, '--no-first-run', '--disable-gpu', '--disable-dev-shm-usage', '--no-sandbox', '--window-size=1440,900', 'about:blank'], { stdio: 'ignore' });
  let port = 0; for (let i = 0; i < 300 && !port; i++) { await sleep(100); try { port = +fs.readFileSync(path.join(PROF, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch { /* not yet */ } }
  const v = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(); console.log(v.Browser);
  const ws = new WebSocket(v.webSocketDebuggerUrl); await new Promise(r => ws.addEventListener('open', r));
  let id = 0; const wait = new Map(), errs = [], refused = new Set();
  const raw = (sessionId, method, params) => new Promise(r => { const i = ++id; wait.set(i, r); ws.send(JSON.stringify({ id: i, method, params: params || {}, sessionId })); });
  ws.addEventListener('message', m => { const x = JSON.parse(m.data); if (x.id) { wait.get(x.id)(x); wait.delete(x.id); return; }
    if (x.method === 'Runtime.exceptionThrown') errs.push((x.params.exceptionDetails.exception || {}).description || x.params.exceptionDetails.text);
    if (x.method === 'Fetch.requestPaused') { const { requestId, request } = x.params, u = request.url;
      const cors = [{ name: 'access-control-allow-origin', value: '*' }, { name: 'access-control-allow-headers', value: '*' }, { name: 'access-control-allow-methods', value: '*' }, { name: 'content-type', value: 'application/json' }];
      if (/^https:\/\/(identitytoolkit|securetoken)\.googleapis\.com\//.test(u)) {
        if (request.method === 'OPTIONS') return raw(x.sessionId, 'Fetch.fulfillRequest', { requestId, responseCode: 204, responseHeaders: cors });
        const [code, body] = google(u, request.postData); return raw(x.sessionId, 'Fetch.fulfillRequest', { requestId, responseCode: code, responseHeaders: cors, body: Buffer.from(JSON.stringify(body)).toString('base64') });
      }
      if (u.startsWith(BASE) || /^data:|^https:\/\/(fonts\.googleapis\.com|fonts\.gstatic\.com|www\.gstatic\.com\/firebasejs)\//.test(u)) return raw(x.sessionId, 'Fetch.continueRequest', { requestId });
      refused.add(u.split('?')[0].slice(0, 90)); return raw(x.sessionId, 'Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' }); } });
  const tab = async () => {
    const t = (await raw(undefined, 'Target.createTarget', { url: 'about:blank' })).result.targetId, s = (await raw(undefined, 'Target.attachToTarget', { targetId: t, flatten: true })).result.sessionId;
    const send = (m, p) => raw(s, m, p);
    await send('Runtime.enable'); await send('Page.enable'); await send('Fetch.enable', { patterns: [{ urlPattern: '*' }] });
    const ev = async c => { const r = await send('Runtime.evaluate', { expression: c, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 400)); return r.result.result.value; };
    const until = async (c, what) => { for (let i = 0; i < 200; i++) { try { if (await ev(c)) return; } catch { /* not yet */ } await sleep(100); } throw new Error('timed out: ' + (what || c)); };
    const go = async u => { await send('Page.navigate', { url: 'about:blank' }); await sleep(80); await send('Page.navigate', { url: BASE + u }); };
    const size = (w, h, m, d) => send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: d || 1, mobile: !!m });
    const media = o => send('Emulation.setEmulatedMedia', { features: Object.entries(o).map(([name, value]) => ({ name, value })) });
    const shot = async (full, o) => { const p = Object.assign({ format: 'png' }, o); if (full) { const c = (await send('Page.getLayoutMetrics')).result.cssContentSize; Object.assign(p, { captureBeyondViewport: true, clip: { x: 0, y: 0, width: c.width, height: c.height, scale: 1 } }); } return (await send('Page.captureScreenshot', p)).result.data; };
    const login = () => until(`document.getElementById('loginView') && !document.getElementById('loginView').classList.contains('hide')`, 'the sign-in screen');
    const app = () => until(`!document.getElementById('appView').classList.contains('hide')`, 'the app');
    return { send, ev, until, go, size, media, shot, login, app, close: () => raw(undefined, 'Target.closeTarget', { targetId: t }) };
  };
  const pic = (name, data) => { for (let i = 0; i * 4000 < data.length; i++) console.log(`@@PIC ${name}|${i}|${data.slice(i * 4000, i * 4000 + 4000)}`); };
  const A = await tab();
  const fonts = () => A.ev(`document.fonts.ready.then(() => [...document.fonts].filter(f => f.status === 'loaded').map(f => f.family.replace(/"/g, '') + ' ' + f.weight).sort().filter((x, i, a) => a.indexOf(x) === i).join(', '))`);
  // two pictures of the same size: how many points differ, by how much at most, and where
  const diff = (a, b) => A.ev(`(async () => { const im = async d => { const i = new Image(); i.src = 'data:image/png;base64,' + d; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const x = c.getContext('2d'); x.drawImage(i, 0, 0); return [i.width, i.height, x.getImageData(0, 0, i.width, i.height).data]; };
    const [w, h, p] = await im(${JSON.stringify(a)}), [w2, h2, q] = await im(${JSON.stringify(b)}); if (w !== w2 || h !== h2) return { size: [w, h, w2, h2] };
    let n = 0, n24 = 0, most = 0, l = w, t = h, r = 0, bt = 0; for (let i = 0; i < p.length; i += 4) { const d = Math.max(Math.abs(p[i] - q[i]), Math.abs(p[i + 1] - q[i + 1]), Math.abs(p[i + 2] - q[i + 2])); if (d) { n++; if (d > 24) n24++; most = Math.max(most, d); const x = (i / 4) % w, y = Math.floor(i / 4 / w); l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); bt = Math.max(bt, y); } }
    return { of: w * h, differ: n, clearly: n24, most, where: n ? [l, t, r, bt] : null }; })()`);
  try {
    console.log('== 1. the design and the page, both standing still ==');
    for (const [w, h, m] of [[1440, 900], [1920, 1080], [1366, 768], [1024, 768], [390, 844, 1], [360, 640, 1]]) {
      const P = {};
      for (const [k, u] of [['design', '/design'], ['page', '/']]) {
        await A.media({ 'prefers-reduced-motion': 'reduce', 'prefers-color-scheme': 'light' }); await A.size(w, h, m); await A.go(u);
        if (k === 'page') await A.login(); else { await A.until(`document.querySelector('.card') && document.querySelector('[data-text=pwLabel]').textContent === 'Show'`); await sleep(200); await A.ev(`document.documentElement.className = 'still'`); }
        const f = await fonts(); await sleep(400); P[k] = await A.shot(true);
        P[k + 'Box'] = await A.ev(`[...document.querySelectorAll(${JSON.stringify(k === 'page' ? '.sicard, #loginView h1, #email, #pass, #passShow, #loginBtn, .sirow label, #resetLink' : '.card, h1, #email, #pass, #pw, [data-click=flip], [data-click=go], label[for=keep], a')})].map(e => { const b = e.getBoundingClientRect(); return [b.left, b.top, b.width, b.height].map(x => Math.round(x * 10) / 10).join(' '); })`);
        await A.ev(`document.querySelector(${JSON.stringify(k === 'page' ? '.siside' : '.side')}).style.visibility = 'hidden'`); await sleep(150); P[k + 'Art'] = await A.shot(true);
        if (w === 1440) console.log(`  (${k}: fonts used: ${f})`);
      }
      await A.go('/blank'); await sleep(150);
      const art = await diff(P.designArt, P.pageArt), all = await diff(P.design, P.page);
      console.log(`  ${w} × ${h}: the drawing alone ${JSON.stringify(art)}\n      all of it ${JSON.stringify(all)}`);
      ok(`${w} × ${h}: the drawing is the design's, point for point`, art.differ === 0 || (art.most <= 3), art);
      const off = P.pageBox.map((b, i) => Math.max(...b.split(' ').map((x, j) => Math.abs(x - P.designBox[i].split(' ')[j])))), far = Math.max(...off);
      ok(`${w} × ${h}: card, heading, boxes, buttons and words stand where the design has them (at most ${far} px off)`, P.pageBox.length === P.designBox.length && P.pageBox.length === 8 && far < 1, { off, page: P.pageBox, design: P.designBox });
      if (w === 1440 || w === 390) { pic(`compare-design-${w}.png`, P.design); pic(`compare-page-${w}.png`, P.page); }
    }
    console.log('== 1b. what the moving costs: the page\'s own thread, busy for how much of 6 seconds ==');
    for (const [name, u] of [['the design', '/design'], ['the page', '/']]) { await A.media({}); await A.size(1440, 900); await A.go(u); await sleep(2500); await A.send('Performance.enable');
      const get = async () => Object.fromEntries((await A.send('Performance.getMetrics')).result.metrics.map(m => [m.name, m.value])), a = await get(); await sleep(6000); const b = await get();
      console.log(`  ${name}: busy ${((b.TaskDuration - a.TaskDuration) / 6 * 100).toFixed(1)}%, layouts ${b.LayoutCount - a.LayoutCount}, styles ${b.RecalcStyleCount - a.RecalcStyleCount}`); }
    console.log('== 2. pictures ==');
    await A.media({ 'prefers-color-scheme': 'light' });
    const jpg = { format: 'jpeg', quality: 90 };
    await A.size(1440, 900); await A.go('/'); await A.login(); await fonts(); await sleep(9000); pic('1 Computer.jpg', await A.shot(false, jpg));
    await A.ev(`document.getElementById('email').value = 'asha@example.com'; document.getElementById('pass').value = 'wrong-one'; document.getElementById('loginBtn').click()`);
    await A.until(`!document.getElementById('loginErr').classList.contains('hide')`); await sleep(300); pic('3 Wrong password, computer.jpg', await A.shot(false, jpg));
    eq('a wrong password, with the real kit', await A.ev(`document.getElementById('loginErr').textContent`), 'Wrong email or password.');
    await A.size(390, 844, true, 2); await A.go('/'); await A.login(); await fonts(); await sleep(9000); pic('2 Phone.jpg', await A.shot(true, jpg));
    await A.ev(`document.getElementById('email').value = 'asha@example.com'; document.getElementById('resetLink').click()`); await A.until(`/on its way/.test(document.getElementById('loginErr').textContent)`); await sleep(300);
    pic('4 Forgot password, phone.jpg', await A.shot(true, jpg));
    eq('Forgot password? asks Google for one reset link to that address', asked.filter(x => /sendOobCode/.test(x)), ['accounts:sendOobCode PASSWORD_RESET asha@example.com']);
    await A.ev(`document.getElementById('email').value = 'nobody@example.com'; document.getElementById('resetLink').click()`); await A.until(`/nobody@example\\.com/.test(document.getElementById('loginErr').textContent)`);
    ok('…and says the same for an address with no account', /on its way/.test(await A.ev(`document.getElementById('loginErr').textContent`)));

    console.log('== 3. Keep me signed in, with the real kit, over tabs ==');
    const kept = T => T.ev(`(async () => { const idb = await new Promise(r => { const q = indexedDB.open('firebaseLocalStorageDb'); q.onerror = () => r(-1); q.onsuccess = () => { const d = q.result; if (!d.objectStoreNames.contains('firebaseLocalStorage')) { d.close(); return r(0); } const g = d.transaction('firebaseLocalStorage').objectStore('firebaseLocalStorage').getAll(); g.onsuccess = () => { d.close(); r(g.result.filter(x => /^firebase:authUser:/.test(x.fbase_key)).length); }; }; });
      const n = s => Object.keys(s).filter(k => /^firebase:authUser:/.test(k)).length; return { browser: idb + n(localStorage), tab: n(sessionStorage) }; })()`);
    const signIn = async (T, tick) => { await T.login(); await T.ev(`document.getElementById('keepIn').checked = ${tick}; document.getElementById('email').value = 'asha@example.com'; document.getElementById('pass').value = 'right-one'; document.getElementById('loginBtn').click()`); await T.app(); await sleep(500); };
    const signedIn = async T => { await T.until(`document.getElementById('bootView') && document.getElementById('bootView').classList.contains('hide')`); await sleep(300); return T.ev(`!document.getElementById('appView').classList.contains('hide')`); };
    await A.size(1440, 900); await A.go('/'); await signIn(A, true);
    eq('ticked: kept in the browser, not in the tab', await kept(A), { browser: 1, tab: 0 });
    let B = await tab(); await B.go('/'); ok('a second tab is signed in too', await signedIn(B)); await sleep(1500);
    ok('…and the first one still is', await A.ev(`!document.getElementById('appView').classList.contains('hide')`));
    await A.go('/'); ok('a reload keeps it', await signedIn(A));
    await A.ev(`document.getElementById('logoutBtn').click()`); await A.login(); await sleep(1500);
    ok('Sign out in one tab signs the other out, as before', await B.ev(`!document.getElementById('loginView').classList.contains('hide')`));
    await signIn(A, false);
    eq('not ticked: kept in the tab, nothing left in the browser', await kept(A), { browser: 0, tab: 1 });
    await A.go('/'); ok('a reload of that tab keeps it', await signedIn(A));
    eq('…still in the tab only', await kept(A), { browser: 0, tab: 1 });
    await B.go('/'); ok('another tab is NOT signed in', !(await signedIn(B)));
    ok('…and the first one still is', await A.ev(`!document.getElementById('appView').classList.contains('hide')`));
    await A.ev(`document.getElementById('logoutBtn').click()`); await A.login();
    eq('signed out: nothing kept anywhere', await kept(A), { browser: 0, tab: 0 });
    await signIn(A, true);
    eq('the same tab with the tick again: kept in the browser', await kept(A), { browser: 1, tab: 0 });
    await B.go('/'); ok('…a second tab is signed in too', await signedIn(B)); await sleep(1500);
    ok('…and the first one still is', await A.ev(`!document.getElementById('appView').classList.contains('hide')`));
    await A.ev(`document.getElementById('logoutBtn').click()`); await A.login();
    const C = await tab(); await C.go('/'); await signIn(C, false); await C.close();
    const D = await tab(); await D.go('/'); ok('not ticked, and the tab closed: the next one starts at the sign-in screen', !(await signedIn(D)));
    console.log('  asked of Google\'s server (played here): ' + [...new Set(asked)].join(' · '));
    console.log('  refused: ' + [...refused].slice(0, 12).join(' · ')); console.log('  page errors: ' + JSON.stringify([...new Set(errs)].slice(0, 5)));
  } catch (e) { bad++; console.log('ERR ' + (e && e.stack)); try { pic('stopped.jpg', await A.shot(false, { format: 'jpeg', quality: 60 })); } catch { /* none */ } }
  console.log(bad ? bad + ' FAILED' : 'ALL PASSED'); chrome.kill(); server.close(); setTimeout(() => process.exit(bad ? 1 : 0), 1500);
})();
