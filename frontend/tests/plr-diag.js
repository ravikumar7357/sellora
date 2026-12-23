/* TEMPORARY, only on the side branch tmp/plr-diag (never merged): what Parent Performance's bar and column picker measure on GitHub's machine,
 * with the stand-in letters (as the test) and with the real Inter (as people see it). */
'use strict';
const os = require('os'), path = require('path');
const { start, sleep } = require('./sellora-variation-harness.js');
const FX = require('./sellora-plr-fixture.js');
const [FONT, TAG, WS] = process.argv.slice(2);
if (TAG === 'before') require('fs').copyFileSync(path.join(__dirname, 'before-styles.css'), path.join(__dirname, '..', 'src', 'styles.css'));
const sh = c => { try { return require('child_process').execSync(c, { encoding: 'utf8' }).trim(); } catch (e) { return String(e.message).slice(0, 200); } };
(async () => {
  const F = FX.build({ parents: 60, kids: 4 });
  const H = await start({ docs: F.docs, backend: F.backend, out: path.join(os.tmpdir(), 'plr-diag'), outside: FONT === 'inter' });
  const { send, ev, Hm, until, size, theme, signedIn, BASE } = H;
  if (FONT !== 'inter') console.log('@@F fc system-ui: ' + sh('fc-match system-ui') + ' | sans-serif: ' + sh('fc-match sans-serif') + ' | Inter: ' + sh('fc-match Inter') + ' | Segoe: ' + sh('fc-match "Segoe UI"') + ' | ' + sh('fc-list | wc -l') + ' files | ' + sh('google-chrome --version'));
  const settled = async () => { await until(`!!document.querySelector('#plTable tr.plr-row') && !document.getElementById('plTable').hasAttribute('aria-busy')`, 20000, 'the table'); await sleep(350); };
  await size(1366, 900);
  await send('Page.navigate', { url: BASE + '/' }); await signedIn();
  if (FONT === 'inter') console.log('@@F Inter loaded: ' + await ev(`(async () => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,400..600&family=Inter:opsz,wght@14..32,400..700&family=Libre+Caslon+Text:wght@400&display=swap'; document.head.append(l); await new Promise(r => { l.onload = r; l.onerror = r; setTimeout(r, 8000); }); await Promise.all(['400 16px Inter', '500 13px Inter', '600 16px Inter', '700 16px Inter'].map(f => document.fonts.load(f))); return [...document.fonts].filter(f => /Inter/.test(f.family) && f.status === 'loaded').length; })()`));
  await theme('light');
  await Hm(`showTab('plaudit')`); await settled();
  await send('DOM.enable'); await send('CSS.enable');
  const fontOf = async sel => { const d = await send('DOM.getDocument', { depth: 0 }); const n = await send('DOM.querySelector', { nodeId: d.result.root.nodeId, selector: sel }); const f = await send('CSS.getPlatformFontsForNode', { nodeId: n.result.nodeId }); return JSON.stringify((f.result || {}).fonts || f); };
  for (const s of ['#plViewSeg button', '#plPick', '#plType', '#plHead', '#plRefresh span', '#plJump button']) console.log('@@F ' + s + ' ' + await fontOf(s));
  const pic = async name => { const j = (await send('Page.captureScreenshot', { format: 'jpeg', quality: 80 })).result.data; let s = ''; for (let i = 0, k = 0; i < j.length; i += 6000, k++) s += `@@PIC ${TAG}-${FONT}-${name} ${k} ${j.slice(i, i + 6000)}\n`; process.stdout.write(s); };
  const bar = () => ev(`(() => { const b = document.getElementById('plBar'), cs = getComputedStyle(b), r = x => { const q = x.getBoundingClientRect(); return [Math.round(q.left * 10) / 10, Math.round(q.top - b.getBoundingClientRect().top), Math.round(q.width * 10) / 10]; };
    const kids = {}; for (const id of ['plViewSeg', 'plBrandSeg', 'plPeriod', 'plPick', 'plCmpSeg', 'plType', 'plCat', 'plFilter', 'plWbwBar']) { const e = document.getElementById(id); if (e && e.getClientRects().length) kids[id] = r(e); } kids.acts = r(b.querySelector('.plr-acts'));
    const inner = b.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight), row1 = ['plViewSeg', 'plBrandSeg', 'plPeriod', 'plCmpSeg'].filter(k => kids[k]).reduce((t, k, i) => t + kids[k][2] + (i ? 8 : 0), 0);
    return { h: b.offsetHeight, inner, row1: Math.round(row1), spare: Math.round(inner - row1), over: b.scrollWidth - b.clientWidth, sb: innerWidth - document.documentElement.clientWidth, kids }; })()`);
  const nav = () => ev(`(() => { const n = document.querySelector('#panePlaudit .vins-nav'), q = x => { const e = document.querySelector(x); if (!e) return null; const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top - n.getBoundingClientRect().top), Math.round(r.width), Math.round(r.height)]; }; return { navW: Math.round(n.clientWidth), navLeft: Math.round(n.getBoundingClientRect().left), jump: q('#plJump'), tools: q('#panePlaudit .plr-tools'), cols: q('#plCols') }; })()`);
  const picker = async w => {
    await ev(`document.getElementById('plColsPop').hidden && document.getElementById('plCols').click()`); await sleep(200);
    for (const s of ['[data-plr-col="u"]', '[data-plr-grp="ads"]', '[data-plr-cols="close"]']) {
      const x = await ev(`(() => { const e = document.querySelector('#plColsPop ${s}'); e.scrollIntoView({ block: 'center' }); const b = e.getBoundingClientRect(), p = document.getElementById('plColsPop').getBoundingClientRect(), X = b.left + b.width / 2, Y = b.top + b.height / 2, h = document.elementFromPoint(X, Y); return { at: [Math.round(X), Math.round(Y)], pop: [Math.round(p.left), Math.round(p.top), Math.round(p.right), Math.round(p.bottom)], hit: h === e ? 'the box itself' : h ? h.tagName + '#' + h.id + '.' + h.className + ' in ' + ((h.closest('[id]') || {}).id) : 'nothing', bar: Math.round(document.getElementById('plBar').getBoundingClientRect().bottom) }; })()`);
      console.log(`@@P ${TAG} ${FONT} ${w} ${s} ${JSON.stringify(x)}`);
    }
  };
  for (const w of WS.split(',').map(Number)) {
    await size(w, w < 500 ? 844 : 900, w < 500);
    for (const v of ['table', 'wbw']) for (const p of v === 'table' ? ['week', 'month', 'quarter', 'ytd', 'custom'] : ['week', 'month', 'quarter']) {
      await ev(`document.querySelector('#plViewSeg [data-plr-v="${v}"]').click()`); await ev(`document.querySelector('#plBar [data-plr-p="${p}"]').click()`); await sleep(p === 'week' ? 700 : 300);
      const b = await bar();
      console.log(`@@B ${TAG} ${FONT} ${w} ${v} ${p} h=${b.h} ${b.h < 130 ? 'two rows' : 'THREE ROWS'} inner=${b.inner} row1=${b.row1} spare=${b.spare} over=${b.over} sb=${b.sb} ${JSON.stringify(b.kids)}`);
      if (p === 'week' && FONT === 'inter' && w < 1700) { await ev('window.scrollTo(0, 0)'); await pic(`${w}-${v}`); }
    }
    await ev(`document.querySelector('#plViewSeg [data-plr-v="table"]').click()`); await ev(`document.querySelector('#plBar [data-plr-p="week"]').click()`); await sleep(700);
    console.log(`@@N ${TAG} ${FONT} ${w} ${JSON.stringify(await nav())}`);
    await picker(w);
    if (FONT === 'inter' && w < 1700) await pic(`${w}-picker`);
    if (w === 1366 && FONT === 'inter') { await theme('dark'); await pic(`${w}-picker-dark`); await theme('light'); }
    await ev(`document.getElementById('plColsPop').hidden || document.querySelector('#plColsPop [data-plr-cols="close"]').click()`);
  }
  console.log('@@DONE ' + FONT);
  H.stop(); await sleep(1500); process.exit(0);
})().catch(e => { console.log('@@E ' + (e.stack || e)); process.exit(1); });
