/* NIGHT CHECK, NEVER MERGED: the Advertising pages of this branch and of main: width, cut words, pale words, Excel and CSV files, keyboard. node ads.js 1/4 */
'use strict';
const fs = require('fs'), path = require('path'), L = require('./lib.js');
const [me, of] = (process.argv[2] || '1/1').split('/').map(Number), sleep = ms => new Promise(r => setTimeout(r, ms));
const PAGES = ['trends', 'today', 'camp', 'ppcn', 'st', 'ngram', 'plc', 'cbuild', 'budgets', 'daypart', 'invguard', 'ppch', 'deals', 'yoy'].filter(t => !process.env.ONLY || process.env.ONLY.split(',').includes(t)).filter((t, i) => i % of === me - 1);
// words whose box is smaller than they are, and hidden: what a person cannot read without a tip
const CUT = pane => `(() => { const W = document.documentElement.clientWidth, out = []; document.querySelectorAll('#${pane} *, #sideNav *').forEach(e => { if (!e.getClientRects().length || !e.firstChild) return; const own = [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()); if (!own) return; const s = getComputedStyle(e), r = e.getBoundingClientRect(); if (s.visibility !== 'visible' || r.width < 2 || r.height < 2 || e.closest('.sr-only')) return;
  const t = e.textContent.replace(/\\s+/g, ' ').trim().slice(0, 50), n = e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/\\s+/).slice(0, 2).join('.') : '');
  if (s.overflowX !== 'visible' && s.display !== 'inline' && e.scrollWidth > e.clientWidth + 1) out.push('CUT ' + n + ' "' + t + '"');
  let c = e.parentElement; while (c && getComputedStyle(c).overflowX === 'visible') c = c.parentElement; if (c && c !== document.body && c !== document.documentElement) { const b = c.getBoundingClientRect(); if ((r.right > b.right + 2 || r.left < b.left - 2) && c.scrollWidth > c.clientWidth + 1) out.push('OUTSIDE ' + n + ' "' + t + '" in ' + c.tagName.toLowerCase() + (c.id ? '#' + c.id : '') + '.' + String(c.className).split(' ')[0] + ' ' + s.overflowX); }
  else if (r.right > W + 2 && r.left < W) out.push('PAST THE WINDOW ' + n + ' "' + t + '"'); }); return [...new Set(out)]; })()`;
const HOOK = `(() => { window.__FILES = []; const o = URL.createObjectURL.bind(URL); URL.createObjectURL = b => { const u = o(b); window.__FILES.push({ u, b, name: '' }); return u; }; const c = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () { const f = window.__FILES.find(x => x.u === this.href); if (f) { f.name = this.download || 'no name'; return; } return c.call(this); }; })()`;
async function visit(which) {
  const R = process.env.RICH ? L.rich(which) : null, T = R ? R.T : L.harness(which); if (!R) L.more(T.CACHE);
  const H = await T.start(), { ev, Hm, size, theme, send, MODE, open, errs } = H, got = {};
  if (R) R.X.reader(H); else { MODE.lists = true; MODE.store = Object.assign({}, L.STOCK, L.TGT); }
  await send('Page.addScriptToEvaluateOnNewDocument', { source: HOOK });
  await H.fresh(); await send('Page.navigate', { url: H.BASE + '/#dash' }); await H.signedIn();
  for (const t of PAGES) {
    const g = got[t] = { cut: {}, pale: {}, wide: {}, files: [] };
    try {
      await size(1440, 900); const pane = await open(t, 9000); await sleep(1500); g.pane = pane;
      for (const [n, w, h, m] of [['1440', 1440, 900, false], ['1100', 1100, 800, false], ['390', 390, 844, true], ['360', 360, 740, true]]) {
        await size(w, h, m); await sleep(900);
        g.wide[n] = await ev('document.documentElement.scrollWidth - document.documentElement.clientWidth'); g.cut[n] = await ev(CUT(pane));
        for (const th of n === '1440' || n === '390' ? ['light', 'dark'] : []) {
          await theme(th); const p = (await H.measure('#' + pane)).filter(x => x.ratio != null && x.ratio < x.need).map(x => `${x.text} ${x.sel} ${x.ratio}`); g.pale[n + th] = p;
          if (which === 'pr') { const q = await H.shot(`ads-${t}-${n}-${th}`, true); fs.copyFileSync(q, path.join(L.OUT, path.basename(q))); }
        }
        await theme('light');
      }
      await size(1440, 900); await sleep(500);
      // every download of the page, as its button makes it
      const ids = await ev(`[...document.querySelectorAll('#${pane} button')].filter(b => /download|export|excel|csv/i.test(b.id + ' ' + b.textContent + ' ' + (b.dataset.pkxl || '') + ' ' + (b.dataset.px || '')) && !b.disabled && !b.classList.contains('hide')).map((b, i) => { b.dataset.nc = i; return [i, (b.id || b.dataset.px || '') + ' ' + b.textContent.trim().slice(0, 30)]; })`);
      for (const [i, name] of ids) {
        await ev('window.__FILES.length = 0');
        await ev(`(() => { const b = document.querySelector('#${pane} [data-nc="${i}"]'); if (b) b.click(); })()`); await sleep(900);
        const fsx = JSON.parse(await ev(`(async () => { const o = []; for (const f of window.__FILES) { const a = new Uint8Array(await f.b.arrayBuffer()); let s = ''; for (let k = 0; k < a.length; k += 8192) s += String.fromCharCode(...a.subarray(k, k + 8192)); o.push([f.name, btoa(s)]); } return JSON.stringify(o); })()`));
        if (!fsx.length) { g.files.push([name, 'NO FILE']); await ev(`document.querySelectorAll('.modal:not(.hide) .sta-x').forEach(x => x.click())`); }
        for (const [fn, b64] of fsx) { const buf = Buffer.from(b64, 'base64'), z = buf.slice(0, 2).toString() === 'PK' ? L.unzip(buf) : null;
          if (z) { const names = [...(z['xl/workbook.xml'] || '').matchAll(/<sheet [^>]*name="([^"]*)"/g)].map(x => x[1]); const heads = Object.keys(z).filter(k => /worksheets\/sheet/.test(k)).sort().map(k => (z[k].match(/<row [\s\S]*?<\/row>/g) || []).slice(0, 40).map(r => [...r.matchAll(/<c [^>]*?(?:\/>|>([\s\S]*?)<\/c>)/g)].map(c => (c[1] || '').replace(/<[^>]+>/g, '')).join(' ; ')).join(' // ').slice(0, 4000)); g.files.push([name, fn, names.join(', '), heads]); } else g.files.push([name, fn, buf.length + ' bytes', [buf.toString('utf8').split('\n').slice(0, 4).join(' // ').slice(0, 1500)]]); }
      }
      // the keyboard: the target's button from Tab, Enter opens the box on the target, Escape, a change saved
      if (which === 'pr' && await ev(`!!document.querySelector('#${pane} .atg-set')`)) {
        const K = async (key, code, vk, text) => { await send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: vk, text }); await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk }); await sleep(250); };
        const act = () => ev(`(() => { const a = document.activeElement, s = a ? getComputedStyle(a) : {}; return a ? a.tagName + '#' + a.id + '.' + a.className + ' ring:' + (s.boxShadow !== 'none' || s.outlineStyle !== 'none') : 'none'; })()`);
        await ev(`(() => { const b = document.querySelector('#${pane} .atg-set'); const l = [...document.querySelectorAll('#${pane} button, #${pane} a[href], #${pane} select, #${pane} input, #${pane} [tabindex="0"], #${pane} summary')].filter(x => x.getClientRects().length && !x.disabled); const i = l.indexOf(b); if (i > 0) l[i - 1].focus(); else b.focus(); })()`);
        let hit = false; for (let i = 0; i < 6 && !hit; i++) { hit = await ev(`document.activeElement.classList.contains('atg-set')`); if (!hit) await K('Tab', 'Tab', 9); }
        const k = { reached: hit, on: await act() };
        await K('Enter', 'Enter', 13, '\r'); k.open = await ev(`!document.getElementById('stSet').classList.contains('hide')`); k.focus = await act();
        const tr = []; for (let i = 0; i < 14; i++) { await K('Tab', 'Tab', 9); tr.push(await ev(`!!document.activeElement.closest('#stSet')`)); } k.tabStaysInBox = tr.every(Boolean);
        await K('Escape', 'Escape', 27); k.escCloses = await ev(`document.getElementById('stSet').classList.contains('hide')`); k.after = await act();
        if (!k.escCloses) await ev(`document.getElementById('stSetX').click()`);
        g.keys = k;
      }
    } catch (e) { g.err = String(e && e.message).slice(0, 300); }
  }
  got.errs = [...new Set(errs)].map(e => e.slice(0, 300)); H.stop(); return got;
}
(async () => {
  const [a, b] = await Promise.all([visit('main'), visit('pr')]);
  for (const t of PAGES) {
    const x = a[t], y = b[t]; L.say(`== ${t} ==` + (y.err ? ' STOPPED ' + y.err : '') + (x.err ? ' (main stopped: ' + x.err + ')' : ''));
    L.say('  wider than the window: main', x.wide, 'now', y.wide);
    for (const n of Object.keys(y.cut)) { const nw = y.cut[n].filter(c => !(x.cut[n] || []).includes(c)); if (nw.length) L.say(`  cut at ${n}, not on main (${nw.length}):`, nw.slice(0, 12)); }
    for (const n of Object.keys(y.pale)) { const nw = y.pale[n].filter(c => !(x.pale[n] || []).includes(c)); if (nw.length) L.say(`  pale at ${n}, not on main (${nw.length}):`, nw.slice(0, 8)); }
    y.files.forEach((f, i) => { const m = x.files.find(q => q[0] === f[0]) || []; L.say('  FILE', f.slice(0, 3), m[2] !== f[2] || (m[1] || '') !== (f[1] || '') ? 'MAIN HAD ' + JSON.stringify(m.slice(1, 3)) : 'same sheets'); if (f[3] && m[3]) { const A = m[3].join(' // ').split(' // '), B = f[3].join(' // ').split(' // '), d = B.map((r, k) => [k, A[k], r]).filter(z => L.norm(z[1]) !== L.norm(z[2])); if (d.length || A.length !== B.length) L.say('    ROWS DIFFER', d.length, 'of', B.length, d.slice(0, 5).map(z => z.map(q => String(q).slice(0, 260)))); }
      if (f[3]) { fs.writeFileSync(path.join(L.OUT, `file-${t}-${i}-now.txt`), f[3].join('\n\n').replace(/ \/\/ /g, '\n')); if (m[3]) fs.writeFileSync(path.join(L.OUT, `file-${t}-${i}-main.txt`), m[3].join('\n\n').replace(/ \/\/ /g, '\n')); } });
    x.files.filter(f => !y.files.some(q => q[0] === f[0])).forEach(f => L.say('  FILE ONLY ON MAIN', f.slice(0, 3)));
    if (y.keys) L.say('  KEYBOARD', y.keys);
  }
  L.say('ERRORS not on main', b.errs.filter(e => !a.errs.includes(e)).slice(0, 10), 'main', a.errs.length, 'now', b.errs.length);
  L.done('ads-' + me); process.exit(0);
})().catch(e => { L.say('ERR', e.stack); L.done('ads-' + me); process.exit(1); });
