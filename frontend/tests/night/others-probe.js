/* NIGHT CHECK, NEVER MERGED: every page outside Advertising, this branch against main: words, looks, requests. node others.js 1/6 */
'use strict';
const fs = require('fs'), path = require('path'), L = require('./lib.js');
const [me, of] = (process.argv[2] || '1/1').split('/').map(Number), sleep = ms => new Promise(r => setTimeout(r, ms));
const ADS = ['trends', 'ppcn', 'yoy', 'st', 'camp', 'ngram', 'plc', 'daypart', 'budgets', 'ppch', 'deals', 'invguard', 'today', 'cbuild', 'weekly'];
const LOOKS = [['light', 1440, 900, false], ['dark', 1440, 900, false], ['phone', 390, 844, true], ['phone-dark', 390, 844, true]];
async function visit(which) {
  const T = L.harness(which); L.more(T.CACHE);
  const H = await T.start(), { ev, Hm, size, theme, send, MODE, LOG, errs } = H, got = {};
  MODE.lists = true; MODE.store = Object.assign({}, L.STOCK, L.TGT);
  // the page as its build has it, with the night's lists switched off on the server
  if (process.env.NIGHT) await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.SELLORA_BACKEND = { newBackendUrl: location.origin + '/exec', default: 'old', routes: { 'cache=adTodayList': 'new', 'cache=adReadyWords': 'new' } }; window.SELLORA_NIGHT_V = 'abc';` });
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }, { name: 'prefers-color-scheme', value: 'light' }] });
  await H.fresh(); await send('Page.navigate', { url: H.BASE + '/#dash' }); await H.signedIn(); await sleep(1500);
  let tabs = (process.env.ONLY && process.env.ONLY.split(',')) || JSON.parse(await Hm(`JSON.stringify(TABS.filter(t => !HIDDEN_TABS.includes(t)))`)).filter(t => !ADS.includes(t)).concat(['settings/profile', 'settings/access', 'settings/ads', 'settings/data', 'settings/ai']);
  got.tabs = tabs.join(); tabs = tabs.filter((t, i) => i % of === me - 1); got.pages = {};
  for (const t of tabs) {
    // a page opened by itself, as from a link: what it asks for belongs to it alone
    await H.fresh(); LOG.length = 0; await send('Page.navigate', { url: H.BASE + '/#' + t }); await H.signedIn(); await sleep(3500);
    const p = got.pages[t] = { req: LOG.map(x => x.method + ' ' + JSON.stringify(x.q)).sort(), reads: (JSON.parse(await ev('JSON.stringify(window.__FB.reads)'))).slice().sort(), text: {}, shot: {}, wide: {} };
    for (const [n, w, h, m] of LOOKS) {
      await size(w, h, m); await theme(n.includes('dark') ? 'dark' : 'light'); await ev('document.activeElement && document.activeElement.blur(); scrollTo(0,0)'); await sleep(500);
      p.text[n] = L.norm(await ev('document.body.innerText'));
      p.wide[n] = await ev('document.documentElement.scrollWidth - document.documentElement.clientWidth');
      const r = await send('Page.captureScreenshot', { format: 'png' }); p.shot[n] = Buffer.from(r.result.data, 'base64');
      if (n === 'light') p.css = await ev(`(() => { const b = document.querySelector('#paneSt .sx-bpill button.on'); if (!b) return 'no button'; const c = getComputedStyle(b), r = b.getBoundingClientRect(); return JSON.stringify({ shadow: c.boxShadow, bg: c.backgroundColor, tr: c.transitionProperty + ' ' + c.transitionDuration, y: r.top, h: r.height, x: r.left, focus: document.activeElement && document.activeElement.tagName, hover: b.matches(':hover'), anim: document.getAnimations().length }); })()`);
      if (n === 'light') p.probe = await ev(`JSON.stringify([[320,152],[334,152],[350,152],[334,140],[334,165]].map(([x, y]) => document.elementsFromPoint(x, y).slice(0, 3).map(e => e.tagName + '#' + e.id + '.' + String(e.className).slice(0, 60) + ' [' + (e.textContent || '').replace(/\\s+/g, ' ').slice(0, 50) + '] ' + JSON.stringify(e.getBoundingClientRect().toJSON ? Object.values(e.getBoundingClientRect().toJSON()).slice(0, 4).map(Math.round) : ''))))`);
    }
    await theme('light'); await size(1440, 900);
  }
  got.errs = [...new Set(errs)]; H.stop(); return got;
}
const cp = require('child_process');
if (process.argv[3]) { visit(process.argv[3]).then(g => { fs.writeFileSync(path.join(L.OUT, `_v-${me}-${process.argv[3]}.json`), JSON.stringify(g, (k, v) => (v && v.type === 'Buffer' ? 'b64:' + Buffer.from(v.data).toString('base64') : v))); process.exit(0); }, e => { console.log('ERR', e.stack); process.exit(1); }); } else
(async () => {
  // each tree in a process of its own, so that each has the whole stand-in clock to itself
  const one = w => new Promise((r, j) => cp.spawn(process.execPath, [__filename, process.argv[2], w], { stdio: 'inherit' }).on('exit', c => { if (c) return j(new Error(w + ' stopped')); r(JSON.parse(fs.readFileSync(path.join(L.OUT, `_v-${me}-${w}.json`), 'utf8'), (k, v) => (typeof v === 'string' && v.startsWith('b64:') ? Buffer.from(v.slice(4), 'base64') : v))); }));
  const [a, b] = await Promise.all([one('main'), one('pr')]);
  L.say('TABS the same list: ' + (a.tabs === b.tabs), b.tabs);
  let bad = 0;
  const count = l => l.reduce((m, x) => { m[x] = (m[x] || 0) + 1; return m; }, {});
  for (const t of Object.keys(a.pages)) {
    const x = a.pages[t], y = b.pages[t], out = [];
    for (const [n] of LOOKS) {
      if (x.text[n] !== y.text[n]) { let i = 0; while (x.text[n][i] === y.text[n][i]) i++; out.push(`${n} WORDS main "${x.text[n].slice(Math.max(0, i - 40), i + 80)}" now "${y.text[n].slice(Math.max(0, i - 40), i + 80)}"`); }
      const d = L.differ(x.shot[n], y.shot[n]);
      if (n === 'light') { L.say('CSS main ' + x.css); L.say('CSS now  ' + y.css); }
      if (d.n) { for (const [w, b] of [['main', x.shot[n]], ['now', y.shot[n]]]) { const s64 = Buffer.from(b).toString('base64'); const put = str => { const bb = Buffer.from(str + '\n'); let o = 0; while (o < bb.length) { try { o += fs.writeSync(1, bb, o); } catch (e) { if (e.code !== 'EAGAIN') throw e; } } }; for (let i = 0; i * 3000 < s64.length; i++) put(`@@PIC ${t}-${n}-${w} ${i} ${s64.slice(i * 3000, i * 3000 + 3000)}`); }
        out.push(`${n} LOOKS ${JSON.stringify(d)}`); fs.writeFileSync(path.join(L.OUT, `${t.replace('/', '-')}-${n}-main.png`), x.shot[n]); fs.writeFileSync(path.join(L.OUT, `${t.replace('/', '-')}-${n}-now.png`), y.shot[n]); }
      if (x.wide[n] !== y.wide[n]) out.push(`${n} WIDTH ${x.wide[n]} now ${y.wide[n]}`);
    }
    const cx = count(x.req.concat(x.reads)), cy = count(y.req.concat(y.reads)), ks = [...new Set([...Object.keys(cx), ...Object.keys(cy)])].filter(k => cx[k] !== cy[k]);
    if (ks.length) out.push('REQUESTS ' + ks.map(k => `${k}: main ${cx[k] || 0} now ${cy[k] || 0}`).join('; ').slice(0, 900));
    if (out.length) bad++;
    L.say(`${out.length ? 'DIFF' : 'SAME'} ${t} (${y.text.light.length} letters, ${y.req.length} backend, ${y.reads.length} database) ${out.join(' | ')}`);
  }
  const E = l => l.map(e => e.slice(0, 200)).sort().join('\n');
  L.say('ERRORS the same: ' + (E(a.errs) === E(b.errs)), a.errs.length, b.errs.length, b.errs.filter(e => !a.errs.includes(e)).slice(0, 5));
  L.say('PAGES THAT DIFFER ' + bad); L.done('others-' + me); process.exit(0);
})().catch(e => { L.say('ERR', e.stack); L.done('others-' + me); process.exit(1); });
