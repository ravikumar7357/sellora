/* ONE-OFF CHECK, only on the branch ads/check-other-pages (never merged): every screen that is NOT Advertising, as it was before
 * the Advertising work (commit OLD) and as it is on this branch, side by side in a real browser: same words, same picture, same
 * calls to the backend. OLD is opened twice, so a screen that differs from itself (a clock, a random order) is not blamed on us. */
'use strict';
const fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
const OLD = 'ea50db666ef01c36c66a8e794ad1d988732ac875';
const NEWH = require('./sellora-variation-harness.js');
const ADS = require('./sellora-ads-harness.js').ADS_PAGES.map(p => p[0]).concat('camp', 'budgets', 'today', 'cbuild');
const { SCREENS } = require('./sellora-theme-audit.js');
const { canRun, sleep } = NEWH;
let passed = 0, fail = 0;
const ok = (n, c, x) => { if (c) { passed++; console.log('  PASS ' + n); } else { fail++; console.log('  FAIL ' + n + (x !== undefined ? ' — ' + String(x).slice(0, 1200) : '')); } };
const say = s => console.log('MEASURED ' + s);
const why = canRun();
if (why) { console.log((process.env.CI ? '  FAIL ' : '  SKIP ') + why); process.exit(process.env.CI ? 1 : 0); }

const ROOT = path.resolve(__dirname, '..', '..'), WT = path.join(os.tmpdir(), 'sellora-old');
const sh = (c, a, o) => { try { return cp.execFileSync(c, a, Object.assign({ cwd: ROOT, encoding: 'utf8', stdio: 'pipe' }, o)); } catch (e) { throw new Error(c + ' ' + a.join(' ') + ': ' + String(e.stderr || e.message).slice(-400)); } };

// words: the pane's text with clocks taken out ("3 minutes ago", "14:05:12")
const WORDS = pane => `(() => { const e = document.getElementById(${JSON.stringify(pane)}); if (!e) return null;
  return e.innerText.replace(/\\b\\d{4}-\\d{2}-\\d{2}T[\\d:.]+Z?/g, 'STAMP').replace(/\\b\\d+\\.\\ds\\b/g, 'SECS').replace(/\\b\\d{1,2}:\\d{2}(:\\d{2})?( ?[AP]M)?\\b/gi, 'T').replace(/\\b(\\d+|a few|an?) (sec(ond)?s?|min(ute)?s?|hours?) ago\\b/gi, 'AGO').replace(/just now/gi, 'AGO').replace(/[ \\t]+/g, ' ').trim(); })()`;
// how different two pictures are: pixels that differ, and where
const DIFF = (a, b) => `(async () => { const im = s => new Promise((r, j) => { const i = new Image(); i.onload = () => r(i); i.onerror = j; i.src = 'data:image/png;base64,' + s; });
  const [x, y] = [await im(${JSON.stringify(a)}), await im(${JSON.stringify(b)})]; if (x.width !== y.width || x.height !== y.height) return { size: x.width + 'x' + x.height + ' / ' + y.width + 'x' + y.height, n: -1 };
  const px = i => { const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(i, 0, 0); return g.getImageData(0, 0, i.width, i.height).data; };
  const p = px(x), q = px(y); let n = 0, l = 1e9, t = 1e9, r = 0, d = 0; for (let k = 0; k < p.length; k += 4) if (Math.abs(p[k] - q[k]) + Math.abs(p[k + 1] - q[k + 1]) + Math.abs(p[k + 2] - q[k + 2]) > 24) { n++; const X = (k / 4) % x.width, Y = Math.floor(k / 4 / x.width); l = Math.min(l, X); r = Math.max(r, X); t = Math.min(t, Y); d = Math.max(d, Y); }
  return { n, at: n ? [l, t, r, d].join(',') : '' }; })()`;
const firstDiff = (a, b) => { const x = String(a).split('\n'), y = String(b).split('\n'); for (let i = 0; i < Math.max(x.length, y.length); i++) if (x[i] !== y[i]) return `line ${i + 1}: "${x[i]}" / "${y[i]}"`; return ''; };
const calls = log => [...new Set(log.map(l => l.method + ' ' + Object.entries(l.q).filter(([k]) => !/^(_|t|ts|cb)$/.test(k)).map(([k, v]) => k + '=' + v).sort().join('&')).map(x => x.replace(/\d{4}-\d{2}-\d{2}T[\d:.]+Z/g, 'STAMP')))].sort();

(async () => {
  fs.rmSync(WT, { recursive: true, force: true });
  if (process.env.CI) sh('git', ['fetch', '--no-tags', '--depth=1', 'origin', OLD]);
  sh('git', ['worktree', 'add', '--detach', WT, OLD]);
  sh(process.execPath, ['frontend/scripts/assemble.js'], { cwd: WT });
  // one clock for both: a second copy of the clock helper would see this process's moved Date, and leave main's pages on the real time
  require.cache[path.join(WT, 'frontend/tests/sellora-test-clock.js')] = require.cache[require.resolve('./sellora-test-clock.js')];
  const OLDH = require(path.join(WT, 'frontend/tests/sellora-variation-harness.js'));
  // the first Chrome of a fresh machine can take over the harness's 15 seconds: tried again
  const up = async (Hx, out) => { for (let i = 0; ; i++) { try { return await Hx.start({ out: path.join(os.tmpdir(), out) }); } catch (e) { if (i > 3) throw e; console.log('  (Chrome tried again: ' + e.message + ')'); await sleep(2000); } } };
  const hs = [await up(OLDH, 's-old1'), await up(OLDH, 's-old2'), await up(NEWH, 's-new')];
  try {
    const all = f => Promise.all(hs.map(f));
    const STILL = pane => `(() => { if (!document.getElementById('stillCss')) document.head.insertAdjacentHTML('beforeend', '<style id="stillCss">*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}</style>');
      const t = document.getElementById('pkToast'); if (t) t.classList.add('hide'); window.scrollTo(0, 0);
      const e = document.getElementById(${JSON.stringify(pane)}); if (!e) return null;
      const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT), re = /\\b\\d{4}-\\d{2}-\\d{2}T[\\d:.]+Z?|\\b\\d{1,2}:\\d{2}(:\\d{2})?( ?[AP]M)?\\b|\\b\\d+\\.\\ds\\b|\\b(\\d+|an?) (sec|min|hour)\\w* ago\\b|just now/gi;
      while (w.nextNode()) { const v = w.currentNode.nodeValue; if (re.test(v)) w.currentNode.nodeValue = v.replace(re, '0'); re.lastIndex = 0; }
      const r = e.getBoundingClientRect(); return { x: Math.max(0, r.left + scrollX), y: Math.max(0, r.top + scrollY), width: Math.max(1, Math.round(r.width)), height: Math.max(1, Math.min(Math.round(r.height), 5000)), scale: 1 }; })()`;
    const png = async (h, pane) => { const clip = await h.ev(STILL(pane)); await sleep(60); return (await h.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip })).result.data; };
    const round = async (label, only) => {
      const screens = (await hs[2].Hm(SCREENS)).filter(s => !ADS.includes(s.tab) && (!only || only.includes(s.tab)));
      const same = [], self = [], bad = [];
      for (const s of screens) {
        const ms = [];
        await all(async (h, i) => { const t0 = Date.now(); await h.Hm(`showTab(${JSON.stringify(s.tab)})`); await h.until(`!!document.getElementById(${JSON.stringify(s.pane)}) && !document.getElementById(${JSON.stringify(s.pane)}).classList.contains('hide')`, 8000).catch(() => {}); ms[i] = Date.now() - t0; });
        await sleep(2200);
        const w = await all(h => h.ev(WORDS(s.pane))), out = [];
        for (const dark of [false, true]) {
          await all(h => h.ev(`document.documentElement.setAttribute('data-theme', ${JSON.stringify(dark ? 'dark' : 'light')})`)); await sleep(500);
          const p = await all(h => png(h, s.pane));
          const a = p[0] === p[2] ? { n: 0 } : await hs[2].ev(DIFF(p[0], p[2])), b = p[0] === p[1] ? { n: 0 } : await hs[2].ev(DIFF(p[0], p[1]));
          if (a.n && !b.n) out.push((dark ? 'dark' : 'light') + ' picture ' + JSON.stringify(a)); else if (a.n) self.push(s.tab + (dark ? ' (dark)' : '') + ' ' + JSON.stringify(b) + ' vs new ' + JSON.stringify(a));
        }
        await all(h => h.ev(`document.documentElement.setAttribute('data-theme', 'light')`));
        if (w[0] !== w[2] && w[0] === w[1]) out.push('words ' + firstDiff(w[0], w[2])); else if (w[0] !== w[2]) self.push(s.tab + ' words ' + firstDiff(w[0], w[1]) + ' | new ' + firstDiff(w[0], w[2]));
        ok(`${label}: ${s.title} (#${s.tab}) is the same: words, light and dark picture [shown in ${ms.join(' / ')} ms, ${String(w[2] || '').length} letters]`, !out.length, out.join(' · '));
        (out.length ? bad : same).push(s.tab);
      }
      say(`${label}: ${same.length} of ${screens.length} screens the same: ${same.join(', ')}`);
      if (bad.length) say(`${label}: DIFFERENT: ${bad.join(', ')}`);
      await sleep(4000);
      const [a, , n] = hs.map(h => calls(h.LOG)), gone = a.filter(x => !n.includes(x)), more = n.filter(x => !a.includes(x)), sum = hs.map(h => h.LOG.length);
      say(`${label}: calls to the backend in the whole visit: before ${sum[0]} and ${sum[1]}, now ${sum[2]}; kinds ${a.length} / ${n.length}; no longer asked: ${gone.join(' , ') || 'none'}; new: ${more.join(' , ') || 'none'}`.slice(0, 1500));
      self.forEach(x => say(`${label}: differs from itself too: ${x.slice(0, 400)}`));
    };
    await all(async h => { await h.send('Page.navigate', { url: h.BASE + '/' }); await h.signedIn(); });
    await sleep(3000);
    await round('Opened normally');
    // Sellora opened straight on an Advertising page, then every other screen: nothing they need may be missing
    await all(async h => { await h.fresh(); h.LOG.length = 0; await h.send('Page.navigate', { url: h.BASE + '/#trends' }); await h.signedIn(); });
    say('opened on: ' + (await all(h => h.ev('location.hash'))).join(' / '));
    await sleep(24000);
    await round('Opened on Advertising first');
    // whole-window pictures, before and after, for the report: with the menu
    for (const tab of []) for (const [h, w] of [[hs[0], 'main'], [hs[2], 'new']]) {
      if (!(await h.Hm(`TABS.includes(${JSON.stringify(tab)})`).catch(() => false))) { say('no tab ' + tab); continue; }
      await h.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
      await h.Hm(`showTab(${JSON.stringify(tab)})`); await sleep(1500);
      const j = (await h.send('Page.captureScreenshot', { format: 'jpeg', quality: 72 })).result.data;
      for (let i = 0, k = 0; i < j.length; i += 6000, k++) console.log(`@@PIC same-${tab}-${w} ${k} ${j.slice(i, i + 6000).replace(/(.{4})/g, '$1.')}`);
    }
    const e = hs.map(h => [...new Set(h.errs)]);
    ok('no page error that was not there before', !e[2].some(x => !e[0].includes(x)), e[2].join(' | '));
  } finally { hs.forEach(h => h.stop()); }
})().catch(e => { fail++; console.log('  FAIL the check stopped: ' + (e && e.stack || e)); })
  .finally(() => { console.log(`\n${passed} passed, ${fail} failed`); try { sh('git', ['worktree', 'remove', '--force', WT]); } catch { /* a temp folder */ } process.exit(fail ? 1 : 0); });
