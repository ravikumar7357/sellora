/* TEMPORARY, only on the side branch ui/new-logo-pictures (never merged): the page before the new logo (OLD, opened twice, so a screen that
 * differs from itself is not blamed on us) and after it (NEW), side by side in a real browser.
 *   node logo-walk.js diff <page|ads> <pc|phone> <newRef>     whole window, light and dark: every pixel outside the logo itself the same?
 *   node logo-walk.js pics <pc|phone> <light|dark> <newRef> <tag>   pictures, printed as @@PIC lines (with the real fonts) */
'use strict';
const fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
const [WHAT, ...A] = process.argv.slice(2);
const OLD = '26031d66936568afa9239a6227c2fe33ffdfcaa8', ROOT = path.resolve(__dirname, '..', '..');
const sh = (c, a, o) => { try { return cp.execFileSync(c, a, Object.assign({ cwd: ROOT, encoding: 'utf8', stdio: 'pipe' }, o)); } catch (e) { throw new Error(c + ' ' + a.join(' ') + ': ' + String(e.stderr || e.message).slice(-400)); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const tree = (ref, name) => { const d = path.join(os.tmpdir(), 'wt-' + name + process.pid); sh('git', ['fetch', '--no-tags', '--depth=1', 'origin', ref]); const id = sh('git', ['rev-parse', 'FETCH_HEAD']).trim(); sh('git', ['worktree', 'add', '--detach', d, id]); sh(process.execPath, ['frontend/scripts/assemble.js'], { cwd: d }); console.log(`@@TREE ${name} ${ref} ${id}`); return d; };
const up = async (d, h, o) => { for (let i = 0; ; i++) { try { return await require(path.join(d, 'frontend/tests', h)).start(o); } catch (e) { if (i > 3) throw e; await sleep(2000); } } };
const VAR = 'sellora-variation-harness.js', ADSH = 'sellora-ads-harness.js';
const CSS = `*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}#sellFx,#paneDash canvas{visibility:hidden!important}`;
const LOGO = '.side .brandtile,.side .brandname,#paneDash .dash-logo,#loginView .silogo,#loginView .signin h1';
const STILL = `(() => { if (!document.getElementById('stillCss')) document.head.insertAdjacentHTML('beforeend', '<style id="stillCss">${CSS}</style>');
  const t = document.getElementById('pkToast'); if (t) t.classList.add('hide'); window.scrollTo(0, 0);
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), re = /\\b\\d{4}-\\d{2}-\\d{2}T[\\d:.]+Z?|\\b\\d{1,2}:\\d{2}(:\\d{2})?( ?[AP]M)?\\b|\\b\\d+\\.\\ds\\b|\\b(\\d+|an?|a few) (sec|min|hour)\\w* ago\\b|just now/gi;
  while (w.nextNode()) { const v = w.currentNode.nodeValue, p = w.currentNode.parentElement; if (p && /^(SCRIPT|STYLE)$/.test(p.tagName)) continue; if (re.test(v)) w.currentNode.nodeValue = v.replace(re, '0'); re.lastIndex = 0; } })()`;
const RECTS = `[...document.querySelectorAll(${JSON.stringify(LOGO)})].filter(e => e.getClientRects().length).map(e => { const r = e.getBoundingClientRect(); return [Math.floor(r.left + scrollX) - 1, Math.floor(r.top + scrollY) - 1, Math.ceil(r.right + scrollX) + 1, Math.ceil(r.bottom + scrollY) + 1]; })`;
const DIFF = (a, b, m) => `(async () => { const im = s => new Promise((r, j) => { const i = new Image(); i.onload = () => r(i); i.onerror = j; i.src = 'data:image/png;base64,' + s; });
  const [x, y] = [await im(${JSON.stringify(a)}), await im(${JSON.stringify(b)})], M = ${JSON.stringify(m)}; if (x.width !== y.width || x.height !== y.height) return { size: x.width + 'x' + x.height + ' / ' + y.width + 'x' + y.height, n: -1, logo: 0 };
  const px = i => { const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(i, 0, 0); return g.getImageData(0, 0, i.width, i.height).data; };
  const p = px(x), q = px(y); let n = 0, logo = 0, l = 1e9, t = 1e9, r = 0, d = 0; for (let k = 0; k < p.length; k += 4) if (Math.abs(p[k] - q[k]) + Math.abs(p[k + 1] - q[k + 1]) + Math.abs(p[k + 2] - q[k + 2]) > 12) { const X = (k / 4) % x.width, Y = Math.floor(k / 4 / x.width); if (M.some(z => X >= z[0] && X <= z[2] && Y >= z[1] && Y <= z[3])) { logo++; continue; } n++; l = Math.min(l, X); r = Math.max(r, X); t = Math.min(t, Y); d = Math.max(d, Y); }
  return { n, logo, at: n ? [l, t, r, d].join(',') : '' }; })()`;
const LOGIN = `(() => { document.getElementById('appView').classList.add('hide'); document.getElementById('bootView').classList.add('hide'); document.getElementById('loginView').classList.remove('hide'); })()`;
const BACK = `(() => { document.getElementById('loginView').classList.add('hide'); document.getElementById('appView').classList.remove('hide'); })()`;
const setTheme = (h, t) => h.ev(`document.documentElement.setAttribute('data-theme', ${JSON.stringify(t)})`);
const enter = async h => { await h.send('Page.navigate', { url: h.BASE + '/' }); await h.signedIn(); };

async function diff(kind, dev, ref) {
  const o = tree(OLD, 'old'), n = tree(ref, 'new'), H = kind === 'ads' ? ADSH : VAR;
  const ADS = require(path.join(n, 'frontend/tests', ADSH)).ADS_PAGES.map(p => p[0]).concat('camp', 'budgets', 'today', 'cbuild');
  const { SCREENS } = require(path.join(n, 'frontend/tests/sellora-theme-audit.js'));
  const hs = [await up(o, H, { out: '/tmp/o1' }), await up(o, H, { out: '/tmp/o2' }), await up(n, H, { out: '/tmp/n' })], all = f => Promise.all(hs.map(f)), PHONE = dev === 'phone';
  await all(h => h.size(PHONE ? 390 : 1440, PHONE ? 844 : 900, PHONE)); await all(enter); await sleep(3000);
  const list = (await hs[2].Hm(SCREENS)).filter(s => ADS.includes(s.tab) === (kind === 'ads'));
  let same = 0, bad = 0, self = 0;
  const compare = async name => {
    for (const th of ['light', 'dark']) {
      await all(h => setTheme(h, th)); await all(h => h.ev(STILL)); await sleep(450);
      const png = async h => { const c = (await h.send('Page.getLayoutMetrics')).result.cssContentSize; return (await h.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width: c.width, height: Math.min(c.height, 4000), scale: 1 } })).result.data; };
      let a, b;
      for (let i = 0; i < 2; i++) { const p = await all(png), m = (await all(h => h.ev(RECTS))).flat(); a = await hs[2].ev(DIFF(p[0], p[2], m)); b = await hs[2].ev(DIFF(p[0], p[1], m)); if (!a.n) break; await sleep(1500); }
      const w = !a.n ? 'SAME' : b.n ? 'SELF' : 'DIFFERENT'; if (w === 'SAME') same++; else if (w === 'SELF') self++; else bad++;
      console.log(`@@D ${w} ${kind} ${dev} ${th} ${name} | logo pixels ${a.logo}${a.n ? ' | ' + JSON.stringify(a) + ' | old against old ' + JSON.stringify(b) : ''}`);
    }
    await all(h => setTheme(h, 'light'));
  };
  const step = async (name, f) => { try { await f(); } catch (e) { bad++; console.log(`@@E ${name} | ${String(e.message).slice(0, 300)}`); } };
  for (const s of list) await step(s.tab, async () => {
    await all(async h => { await h.Hm(`showTab(${JSON.stringify(s.tab)})`); await h.until(`!document.getElementById(${JSON.stringify(s.pane)}).classList.contains('hide')`, 8000).catch(() => {}); }); await sleep(kind === 'ads' ? 3500 : 1800);
    await compare(s.tab);
  });
  if (PHONE) await step('drawer', async () => { await all(h => h.ev(`document.getElementById('hambBtn').click()`)); await sleep(600); await compare('drawer'); await all(h => h.ev(`document.getElementById('navClose').click()`)); });
  else await step('folded', async () => { await all(h => h.ev(`document.getElementById('navMini').click()`)); await sleep(600); await compare('folded'); });
  if (kind === 'page') {
    await step('sign-in', async () => { await all(h => h.ev(LOGIN)); await sleep(500); await compare('sign-in'); await all(h => h.ev(BACK)); });
    const N = hs[2];
    for (const s of ['.side .brandtile', '.side .brandname']) await step('click ' + s, async () => { if (PHONE) { await N.ev(`document.getElementById('hambBtn').click()`); await sleep(500); } else if (!(await N.ev(`document.querySelector('.side .brandname').getClientRects().length`))) { await N.ev(`document.getElementById('navMini').click()`); await sleep(500); }
      await N.Hm(`showTab('sales')`).catch(() => {}); await sleep(500); if (PHONE) { await N.ev(`document.getElementById('appView').classList.remove('navshut')`); await sleep(400); } await N.click(s); await sleep(600); console.log(`@@C click on ${s}: Dashboard ${await N.ev(`!document.getElementById('paneDash').classList.contains('hide')`)}`); });
    console.log('@@C icons ' + JSON.stringify(await N.ev(`Promise.all([...document.querySelectorAll('link[rel="icon"],link[rel="apple-touch-icon"]')].map(l => new Promise(r => { const i = new Image(); i.onload = () => r([l.rel, l.getAttribute('href'), i.naturalWidth]); i.onerror = () => r([l.rel, l.getAttribute('href'), 'FAILED']); i.src = l.href; })))`)));
  }
  const errs = hs.map(h => [...new Set(h.errs)]);
  console.log(`@@DONE ${kind} ${dev}: ${list.length} screens, ${same} pictures the same, ${self} differ from themselves, ${bad} different; new page errors: ${errs[2].filter(x => !errs[0].includes(x)).join(' ; ').slice(0, 400) || 'none'}`);
  hs.forEach(h => h.stop());
}

async function pics(dev, th, ref, tag) {
  const PHONE = dev === 'phone', FONT = `(async () => { if (!document.getElementById('gf')) { const l = document.createElement('link'); l.id = 'gf'; l.rel = 'stylesheet'; l.href = 'https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,400..600&family=Inter:opsz,wght@14..32,400..700&family=Libre+Caslon+Text:wght@400&display=swap'; document.head.append(l); await new Promise(r => { l.onload = r; l.onerror = r; setTimeout(r, 8000); }); } await Promise.all(['400 16px Inter', '700 16px Inter', '600 16px Inter', '400 30px "Libre Caslon Text"', '500 30px Fraunces'].map(f => document.fonts.load(f).catch(() => {}))); return document.fonts.check('16px Inter'); })()`;
  const set = tag === 'both' ? [['new', tree(ref, 'new')]] : [['old', tree(OLD, 'old')], ['new', tree(ref, 'new')]];
  await Promise.all(set.map(async ([who, d]) => {
    const snap = async (h, name) => { await setTheme(h, th); await h.ev(STILL); await sleep(500); const j = (await h.send('Page.captureScreenshot', { format: 'jpeg', quality: 82 })).result.data; let s = ''; for (let i = 0, k = 0; i < j.length; i += 6000, k++) s += `@@PIC ${tag}-${dev}-${th}-${name}-${who} ${k} ${j.slice(i, i + 6000)}\n`; process.stdout.write(s); };
    const step = async (name, f) => { try { await f(); } catch (e) { console.log(`@@E ${who} ${name} | ${String(e.message).slice(0, 300)}`); } };
    const size = h => h.send('Emulation.setDeviceMetricsOverride', { width: PHONE ? 390 : 1440, height: PHONE ? 844 : 900, deviceScaleFactor: PHONE ? 2 : 1, mobile: PHONE });
    const h = await up(d, VAR, { out: '/tmp/p-' + who, outside: true });
    await size(h); await enter(h); console.log(`@@F ${who} Inter ${await h.ev(FONT)}`); await sleep(4000); await snap(h, 'dashboard');
    if (PHONE) await step('drawer', async () => { await h.ev(`document.getElementById('hambBtn').click()`); await sleep(700); await snap(h, 'menu'); await h.ev(`document.getElementById('navClose').click()`); });
    for (const t of ['sales', 'health', 'pr']) await step(t, async () => { const tabs = (await h.Hm(require(path.join(d, 'frontend/tests/sellora-theme-audit.js')).SCREENS)).map(s => s.tab); const use = tabs.includes(t) ? t : null; if (!use) { console.log(`@@F no tab ${t}: ${tabs.join(',')}`); return; } await h.Hm(`showTab('${use}')`); await sleep(2500); await snap(h, use); });
    if (!PHONE) await step('folded', async () => { await h.Hm(`showTab('sales')`).catch(() => {}); await h.ev(`document.getElementById('navMini').click()`); await sleep(700); await snap(h, 'folded'); });
    await step('sign-in', async () => { await h.ev(LOGIN); await sleep(500); await snap(h, 'signin'); });
    h.stop();
    const a = await up(d, ADSH, { out: '/tmp/a-' + who, outside: true });
    await size(a); await a.open('trends', 9000); await a.ev(FONT); await sleep(4000); await snap(a, 'advertising');
    if (PHONE && tag === 'both') { await a.ev(`document.getElementById('hambBtn').click()`); await sleep(700); await snap(a, 'advertising-menu'); }
    a.stop();
  }));
  console.log('@@DONE pics');
}
(WHAT === 'diff' ? diff(...A) : pics(...A)).then(() => sleep(3000)).then(() => process.exit(0), e => { console.log('@@E walk | ' + (e.stack || e)); process.exit(1); });
