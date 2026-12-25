/* OUR OWN TEST (never touched by the sync): SEARCH TERMS AND TARGETING, TWO CARDS on Search Term Analysis (23 Dec 2026), in a real browser
 * (headless Chrome), on the shared stand-ins (tests/sellora-ads-harness.js) with a few keywords and product targets more. The sums and
 * the rules behind them: tests/sellora-ads-two-cards-test.js.
 *   CARDS  the first thing on the page: two cards side by side, the same height, five figures each, none cut off;
 *   PRESS  a card opens its own tabs, line, boxes and table; the address keeps it; back again, with the mouse and with the keyboard;
 *   TICKS  ticked keywords are let go when the other card opens;
 *   LINKS  an old "By target" link opens Targeting;
 *   LOOK   light and dark: no text under 12 px, every one 4.5:1; from a wide screen to a phone nothing past the side, no figure cut.
 * Everything saved goes to the in-memory stand-in; every outside address is blocked; nothing is sent to Amazon.
 * ADS_SHOTS=<folder>: where its pictures go. */
'use strict';
const { canRun, start, sleep, CACHE } = require('./sellora-ads-harness.js');

let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 900) : '')); } };
const why = canRun();
if (why) {
  if (process.env.CI) { console.log('  FAIL the real-browser check cannot run: ' + why + ' — it is required in CI'); console.log('\n0 passed, 1 failed'); process.exit(1); }
  console.log('  SKIP the real-browser check: ' + why);
  console.log('\n0 passed, 0 failed (skipped)');
  process.exit(0);
}

/* ---------------- the stand-ins, with a target of every kind and small search terms ---------------- */
{
  const S = CACHE.stSettled.d.SP, lists = [CACHE.targeting.d.SP.rows, CACHE.tgtSettled.d.SP.rows].filter((x, i, l) => l.indexOf(x) === i);
  const t = (term, cid, ag, c, sp, o, s, kw, mt) => ({ t: term, cid, ag, c, sp, o, s, i: c * 20, kw, mt });
  S.rows.push(t('linen napkins set of 6', 'c1', 'a1', 420, 210, 60, 3000, 'linen napkins set', 'EXACT'), t('glass runner', 'c1', 'a1', 260, 182, 0, 0, 'glass runner', 'EXACT'), t('ridhi table runner', 'c3', 'a3', 60, 24, 12, 480, 'runner', 'PHRASE'));
  Object.assign(S, { dropped: 340, dropSpend: 121 });
  const g = (text, mt, cid, ag, c, sp, o, s) => ({ t: text, mt, cid, ag, c, sp, o, s, i: c * 20 });
  lists.forEach(l => l.push(g('linen napkins set', 'EXACT', 'c1', 'a1', 424, 212, 60, 3000), g('glass runner', 'EXACT', 'c1', 'a1', 262, 183, 0, 0), g('asin="B0OTHER999"', 'TARGETING_EXPRESSION', 'c2', 'a2', 90, 45, 2, 60)));
  const E = CACHE.adEntities.d.SP;
  E.kw.push(['k7', 'a1', 'c1', 'linen napkins set', 'EXACT', 0.6, 'ENABLED', 0], ['k8', 'a1', 'c1', 'glass runner', 'EXACT', 0.8, 'ENABLED', 0]);
  CACHE.srchTerm = { at: CACHE.stSettled.at, d: { SP: JSON.parse(JSON.stringify(S)), CPC: JSON.parse(JSON.stringify(CACHE.stSettled.d.CPC)) } };
}
const STORE = { 'adsSettings/SP': { fallbackTgt: 30, fallbackBe: 45 }, 'adsSettings/CPC': { fallbackTgt: 30, fallbackBe: 45 } };
const J = JSON.stringify;

let H = null;
(async () => {
  H = await start();
  const { ev, Hm, until, open, click, shot, size, theme, measure, send, errs, MODE, LOG, BASE } = H;
  MODE.store = STORE;
  const still = async () => { for (let i = 0; i < 20 && await ev(`document.getAnimations().some(a => a.playState === 'running' && a.effect && a.effect.getComputedTiming().iterations !== Infinity)`); i++) await sleep(120); };
  const see = () => ev(`(() => { const seen = e => !!e && e.getClientRects().length > 0, t = e => e.textContent.replace(/\\s+/g, ' ').trim(), P = document.getElementById('paneSt');
    return { on: [...P.querySelectorAll('#stParts [data-part].on')].map(e => e.dataset.part).join(), pressed: [...P.querySelectorAll('#stParts [data-part]')].map(e => e.getAttribute('aria-pressed')).join(),
      tabs: [...P.querySelectorAll('#stViewSeg [data-v]')].filter(seen).map(e => e.dataset.v).join(), tab: (P.querySelector('#stViewSeg .on') || { dataset: {} }).dataset.v, boxes: [...P.querySelectorAll('#stBoxes [data-box]')].filter(seen).map(e => e.dataset.box).join(),
      first: t(P.querySelector('#stTable thead th')), rows: P.querySelectorAll('#stTable tbody tr').length, title: t(document.getElementById('stTitle')), line: seen(document.getElementById('stSum')) ? t(document.getElementById('stSum')) : '', find: document.getElementById('stFilter').placeholder, hash: location.hash }; })()`);

  console.log('== CARDS ==');
  await open('st', 9000);
  await until(`!!document.querySelector('#stParts [data-part="tgt"] b') && !document.querySelector('#paneSt .adl')`, 20000, 'the two cards');
  await sleep(800);
  await still();
  const box = () => ev(`(() => { const W = document.documentElement.clientWidth; return [...document.querySelectorAll('#stParts [data-part]')].map(c => { const r = c.getBoundingClientRect(); return { p: c.dataset.part, x: Math.round(r.left), y: Math.round(r.top + scrollY), w: Math.round(r.width), h: Math.round(r.height), past: r.right > W + 1,
    figs: [...c.querySelectorAll('.sta-part-f > div')].map(d => { const s = d.querySelector('small'), b = d.querySelector('b'), dr = d.getBoundingClientRect(), o = [s, b].some(e => { const g = document.createRange(); g.selectNodeContents(e); const q = g.getBoundingClientRect(); return q.right > r.right - 8 || q.width > dr.width + 1; }); return { k: s.textContent.trim(), v: b.textContent.trim(), cut: o }; }) }; }); })()`);
  let b = await box(), s = await see();
  ok('two cards side by side, the same width and height, above the boxes and the table', b.length === 2 && b[0].p === 'term' && b[0].y === b[1].y && b[0].h === b[1].h && Math.abs(b[0].w - b[1].w) <= 1 && b[1].x > b[0].x + b[0].w
    && await ev(`document.getElementById('stParts').getBoundingClientRect().bottom < document.getElementById('stBoxes').getBoundingClientRect().top`), b);
  ok('five figures each, none cut off', b.every(c => c.figs.length === 5 && c.figs.every(f => !f.cut && f.v)) && b[0].figs.map(f => f.k).join('|') === 'Ad spend|Ad sales|ACoS|Orders|Potential Budget Recovery' && b[1].figs.map(f => f.k).join('|') === 'Ad spend|Ad sales|ACoS|Orders|Clicks', b.map(c => c.figs));
  ok('Search terms is open first: its tabs, its boxes, its table', s.on === 'term' && s.pressed === 'true,false' && s.tabs === 'burn,scale,paths,all,cp' && s.boxes === 'burn,scale,paths,rl' && /^Search term/.test(s.first) && /Branded/.test(s.line), s);
  await shot('two-cards-terms-light', true);

  console.log('\n== PRESS ==');
  await click('#stParts [data-part="tgt"]');
  await sleep(700);
  await still();
  let g = await see();
  ok('a press on Targeting: its tabs, its boxes, a table of keywords and targets', g.on === 'tgt' && g.pressed === 'false,true' && g.tabs === 'waste,tscale,tall,new,cp' && g.tab === 'tall' && g.boxes === 'waste,tscale,new,rl' && /^Keyword \/ target/.test(g.first) && g.title === 'Every keyword and target', g);
  ok('…its line is by match type, and the search asks for a keyword', /Exact/.test(g.line) && /Broad/.test(g.line) && /Products and categories/.test(g.line) && !/Branded/.test(g.line) && /^Keyword/.test(g.find), [g.line, g.find]);
  ok('…the address keeps it', /view=tall/.test(g.hash), g.hash);
  ok('…every keyword and target is in it, and no search term', await Hm(`ST_LAST.length === staModel().tgAll.length && ST_LAST.every(r => r.type === 'target')`));
  await shot('two-cards-targeting-light', true);
  for (const [v, first] of [['waste', 'Keyword / target'], ['tscale', 'Keyword / target'], ['new', ''], ['tall', 'Keyword / target']]) {
    await click(`#stViewSeg [data-v="${v}"]`);
    await sleep(500);
    g = await see();
    ok(`…its tab "${v}" opens and stays in the card`, g.tab === v && g.on === 'tgt' && (!first || g.first.startsWith(first)), g);
  }
  await click('#stBoxes [data-box="tscale"]');
  await sleep(500);
  g = await see();
  ok('a box opens its table', g.tab === 'tscale' && g.rows >= 1 && /worth scaling/i.test(g.title), g);
  await click('#stViewSeg [data-v="waste"]');
  await sleep(500);

  console.log('\n== TICKS ==');
  await click('#paneSt .pkg .tabulator-tableholder input[data-sel]');   // the table on screen (core/grid.js); #stTable is its hidden source
  await sleep(400);
  const bar = () => ev(`(() => { const e = document.getElementById('stSelBar'); return !e.classList.contains('hide') && e.getClientRects().length > 0; })()`);
  ok('a ticked keyword shows the bar', await Hm(`ST_SEL.size === 1 && [...ST_SEL.values()][0].type === 'target'`) && await bar(), await ev(`document.getElementById('stSelTxt').textContent`));
  await click('#stParts [data-part="term"]');
  await sleep(700);
  g = await see();
  ok('a press on Search terms: Burning money of the search terms (the same tab), and the tick is let go', g.on === 'term' && g.tab === 'burn' && !(await bar()) && /^Search term/.test(g.first), g);
  await ev(`document.querySelector('#stParts [data-part="tgt"]').focus()`);
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
  await sleep(700);
  ok('with the keyboard: Enter on Targeting opens it', (await see()).on === 'tgt');

  console.log('\n== LINKS ==');
  await H.fresh();
  await send('Page.navigate', { url: BASE + '/#st?view=burn&sub=target' });
  await H.signedIn();
  await until(`!!document.querySelector('#stParts [data-part="tgt"] b') && !document.querySelector('#paneSt .adl')`, 25000, 'the page from the old link');
  await sleep(600);
  g = await see();
  ok('an old link to Burning money "by target" opens Targeting', g.on === 'tgt' && g.tab === 'waste' && /^Keyword \/ target/.test(g.first), g);

  console.log('\n== LOOK ==');
  const fmt = l => l.slice(0, 6).map(x => `${x.sel} "${x.text}" ${x.size}px ${x.ratio}:1 (${x.color} on ${x.bg})`).join(' | ');
  for (const th of ['light', 'dark']) {
    await theme(th);
    for (const p of ['term', 'tgt']) {
      if ((await see()).on !== p) { await click(`#stParts [data-part="${p}"]`); await sleep(500); }
      await still();
      const m = [];
      for (const sel of ['#stParts', '#stSum', '#stBoxes', '#paneSt .pkg']) m.push(...await measure(sel));
      const small = m.filter(x => x.size < 12), low = m.filter(x => x.ratio != null && x.ratio < x.need);
      ok(`${th}, ${p === 'term' ? 'Search terms' : 'Targeting'} open: ${m.length} pieces of text, none under 12 px, every one 4.5:1`, m.length > 40 && !small.length && !low.length, fmt(small.concat(low)));
      if (th === 'dark') await shot('two-cards-' + p + '-dark', true);
    }
  }
  await theme('light');
  for (const [w, h] of [[1920, 992], [1280, 800], [1100, 900], [900, 900], [390, 844]]) {
    await size(w, h, w === 390);
    await sleep(700);
    b = await box();
    const wide = await ev(`document.documentElement.scrollWidth - document.documentElement.clientWidth`);
    ok(`${w} px wide: nothing past the side, no figure cut, the cards ${w > 1000 ? 'side by side' : 'as the width allows'}`, wide <= 1 && b.every(c => !c.past && c.figs.every(f => !f.cut)) && (w <= 1000 || b[0].y === b[1].y) && (w !== 390 || b[1].y > b[0].y), { wide, b });
    if (w === 390) {
      const tabs = await ev(`[...document.querySelectorAll('#stViewSeg .segbtn')].filter(e => e.getClientRects().length).map(e => { const r = e.getBoundingClientRect(), g = document.createRange(); g.selectNodeContents(e); const q = g.getBoundingClientRect(); return { t: e.textContent.trim(), in: r.left >= 16 && r.right <= document.documentElement.clientWidth - 16 && q.left >= r.left && q.right <= r.right, h: Math.round(r.height) }; })`);
      ok('…on a phone every tab is in view with its name whole, high enough for a finger', tabs.length === 5 && tabs.every(t => t.in && t.h >= 40), tabs);
    }
    if (w === 390 || w === 1280) { await ev('window.scrollTo(0, 0)'); await shot('two-cards-' + w, true); }
  }
  await size(1440, 900);

  ok('the backend was only read: nothing sent to Amazon', LOG.every(l => l.method === 'GET' && !/apply|upload|send/i.test(J(l.q))), LOG.filter(l => l.method !== 'GET').slice(0, 3));
  ok('no error on the page', !errs.length, errs.slice(0, 4).join(' | '));
  console.log('  (pictures in ' + H.OUT + ')');
})().catch(e => { fail++; console.log('  FAIL the check stopped: ' + (e && e.stack || e)); }).finally(() => {
  if (H) H.stop();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
});
