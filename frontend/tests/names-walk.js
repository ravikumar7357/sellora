/* TEMPORARY, only on the side branch ads/names-pictures (never merged): every word a person sees on the Advertising pages, and pictures. */
'use strict';
const fs = require('fs'), path = require('path');
const { start, sleep, CACHE, YEST } = require('./sellora-ads-harness.js');
const MODE_ = process.argv[2] || 'text', PHONE = process.argv[3] === 'phone', TAG = process.argv[4] || 'x';
{
  const G = CACHE.adGroup.d.SP, E = CACHE.adEntities.d.SP, S = CACHE.stSettled.d.SP, lists = [CACHE.targeting.d.SP.rows, CACHE.tgtSettled.d.SP.rows].filter((x, i, l) => l.indexOf(x) === i);
  const camp = (cid, ag, name, sku, a, o, s, sp, c) => {
    G.rows.push({ ag, cid, a, sku, s, sp, c, o, i: c * 20, st: 'E' });
    G.groups[ag] = { a: [a] };
    [G.names, S.names, CACHE.targeting.d.SP.names, CACHE.tgtSettled.d.SP.names].forEach(n => { n[cid] = name; n[ag] = name; });
    E.cp[cid] = [name, 'ENABLED', 30, 'LEGACY_FOR_SALES', 0, 0, 0, 'MANUAL', '20260101'];
    E.ag[ag] = [cid, name, 0.75, 'ENABLED'];
  };
  camp('c5', 'a5', 'Ridhi · Runner · Exact', 'RUN-01', 'B0RUNNER01', 40, 900, 800, 700);
  camp('c6', 'a6', 'Ridhi · Runner · Best sellers', 'RUN-01', 'B0RUNNER01', 90, 4000, 240, 900);
  camp('c7', 'a7', 'Ridhi · Runner · Test', 'RUN-01', 'B0RUNNER01', 0, 0, 130, 300);
  const t = (term, cid, ag, c, sp, o, s) => ({ t: term, cid, ag, c, sp, o, s, i: c * 20, kw: 'long table runner', mt: 'EXACT' });
  S.rows.push(t('long table runner', 'c5', 'a5', 700, 800, 40, 900), t('table runner 72 inch', 'c6', 'a6', 900, 240, 90, 4000), t('dog runner', 'c5', 'a5', 90, 45, 0, 0));
  Object.assign(S, { dropped: 340, dropSpend: 121 });
  const kw = (ag, cid, text, c, sp, o, s) => ({ t: text, mt: 'EXACT', ag, cid, c, sp, o, s });
  lists.forEach(r => r.push(kw('a5', 'c5', 'long table runner', 700, 800, 40, 900), kw('a6', 'c6', 'table runner 72 inch', 900, 240, 90, 4000)));
  E.kw.push(['k5', 'a5', 'c5', 'long table runner', 'EXACT', 1.2, 'ENABLED', 0], ['k6', 'a6', 'c6', 'table runner 72 inch', 'EXACT', 0.4, 'ENABLED', 0]);
  CACHE.srchTerm = { at: CACHE.stSettled.at, d: { SP: JSON.parse(JSON.stringify(S)), CPC: JSON.parse(JSON.stringify(CACHE.stSettled.d.CPC)) } };
}
const at = new Date().toISOString();
const STORE = { 'stock/SP': { m: { 'RUN-01': 9000, 'NAP-01': 0, 'MAT-01': 400 }, rsv: { 'RUN-01': [0, 0] }, at }, 'stock/CPC': { m: { 'CPC-NAVY-18': 5000, 'CPC-OLIVE-18': 600 }, rsv: {}, at },
  'adsSettings/SP': { fallbackTgt: 30, fallbackBe: 45 } };   // CPC has no target: what is not sure yet shows too
if (TAG === 'pics' || PHONE) STORE['adsSettings/CPC'] = { fallbackTgt: 30, fallbackBe: 45 };
(async () => {
  const H = await start({ out: '/tmp/names' });
  const { ev, until, open, click, send, size, MODE } = H;
  MODE.store = STORE;
  await size(PHONE ? 390 : 1440, PHONE ? 844 : 900, PHONE);
  const still = async () => { for (let i = 0; i < 25 && await ev(`document.getAnimations().some(a => a.playState === 'running' && a.effect && a.effect.getComputedTiming().iterations !== Infinity)`); i++) await sleep(120); };
  const TEXT = sel => `(() => { const r = document.querySelector(${JSON.stringify(sel)}) || document.body, seen = e => e.getClientRects().length > 0;
    const lines = r.innerText.split('\\n').map(x => x.replace(/\\s+/g, ' ').trim()).filter(Boolean);
    const tips = [...r.querySelectorAll('[title], [aria-label], [placeholder]')].filter(seen).flatMap(e => [e.title && 'TIP ' + e.title, e.getAttribute('aria-label') && 'ARIA ' + e.getAttribute('aria-label'), e.placeholder && 'HINT ' + e.placeholder]).filter(Boolean).map(x => x.replace(/\\s+/g, ' ').trim());
    const opts = [...r.querySelectorAll('select')].filter(seen).map(s => 'LIST ' + [...s.options].map(o => o.textContent.trim()).join(' | '));
    return [...new Set(lines)].concat([...new Set(tips)], [...new Set(opts)]); })()`;
  const say = async (name, sel) => { if (MODE_ !== 'text') return; for (const l of await ev(TEXT(sel || '.main'))) console.log(`@@T ${name} | ${l}`); };
  const pic = async (name, o = {}) => {
    if (MODE_ !== 'pics') return;
    await still(); await sleep(350);
    const so = { format: 'jpeg', quality: 78 };
    if (o.full) { const m = await send('Page.getLayoutMetrics'), c = m.result.cssContentSize; Object.assign(so, { captureBeyondViewport: true, clip: { x: 0, y: 0, width: c.width, height: Math.min(c.height, o.max || 2600), scale: 1 } }); }
    const j = (await send('Page.captureScreenshot', so)).result.data;
    for (let i = 0, k = 0; i < j.length; i += 6000, k++) console.log(`@@PIC ${TAG}-${PHONE ? 'phone' : 'pc'}-${name} ${k} ${j.slice(i, i + 6000)}`);
  };
  // on a phone: what goes past the side, and words cut off
  const fit = async name => {
    const r = await ev(`(() => { const W = document.documentElement.clientWidth, seen = e => e.getClientRects().length > 0, out = [];
      if (document.documentElement.scrollWidth > W + 1) out.push('PAGE ' + document.documentElement.scrollWidth);
      document.querySelectorAll('.main *').forEach(e => { if (!seen(e) || e.closest('svg, .sta-wrap, .pk-tw, table, .hide, .sr-only')) return; const s = getComputedStyle(e); if (![...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) return;
        const q = e.getBoundingClientRect(); if (q.width < 2) return; if (q.right > W + 1 && !e.closest('[style*="overflow"], .seg, .segs')) out.push('PAST ' + e.className + ' ' + e.textContent.trim().slice(0, 50)); if (e.scrollWidth > e.clientWidth + 1 && s.overflow !== 'visible' && s.display !== 'inline') out.push('CUT ' + e.tagName + '.' + e.className + ' ' + e.textContent.trim().slice(0, 60)); });
      return [...new Set(out)].slice(0, 25); })()`);
    console.log(`@@F ${PHONE ? 'phone' : 'pc'} ${name} | ${r.length ? r.join(' || ') : 'fits'}`);
  };
  const all = async (name, sel, o) => { await say(name, sel); await pic(name, o); await fit(name); };
  const step = async (name, f) => { try { await f(); } catch (e) { console.log(`@@E ${name} | ${e.message.slice(0, 300)}`); } };
  await step('trends', async () => {
    await open('trends', 9000); await sleep(1500); await until(`document.querySelectorAll('#tBoxes .adx-box').length === 10`, 20000, 'boxes'); await sleep(3500);
    await all('overview-yesterday', null, { full: 1, max: 3600 });
    await step('overview compare', async () => { await ev(`(() => { const s = document.getElementById('tCmpSel'); s.value = 'w4'; s.dispatchEvent(new Event('change', { bubbles: true })); document.getElementById('tSide').scrollIntoView({ block: 'center' }); })()`); await sleep(900); await all('overview-compare-month', '#tSide'); });
    for (const k of ['7', '14', '30', 'month', 'lm', 'lw', '13w']) await step('range ' + k, async () => { await H.Hm(`tRangePick(${JSON.stringify(k)})`); await sleep(900); await say('overview-' + k, '#paneTrends'); if (MODE_ === 'pics' && k === '7') { await ev(`document.getElementById('tSide').scrollIntoView({ block: 'center' })`); await pic('overview-compare-7'); } });
    await H.Hm(`tRangePick('y')`); await sleep(500);
    await step('health open', async () => { await ev(`(() => { const b = document.querySelector('#tHealth .adh-bar, #tHealth button[aria-expanded="false"]'); if (b) b.click(); })()`); await sleep(1200); await say('overview-recommendation', '#tHealth'); await ev(`document.getElementById('tHealth').scrollIntoView({ block: 'start' })`); await pic('overview-recommendation'); await fit('overview-recommendation'); });
  });
  await step('today', async () => { await open('today', 9000); await until(`!!document.querySelector('#tdyMain [data-tdyn]') && !document.querySelector('#paneToday .adl')`, 20000, 'today'); await sleep(800); await ev(`(() => { const b = document.querySelector('#tdyMain [data-tdyall="1"]'); if (b) b.click(); })()`); await sleep(500); await all('today', null, { full: 1 }); });
  await step('st', async () => {
    await ev('window.scrollTo(0, 0)'); await open('st', 9000); await until(`!!document.querySelector('#stParts [data-part="tgt"] b') && !document.querySelector('#paneSt .adl')`, 20000, 'st'); await sleep(1200);
    await all('st-all', null, { full: 1, max: 3000 });
    for (const v of ['burn', 'scale', 'paths', 'cp', 'waste', 'tscale', 'tall', 'new']) await step('st ' + v, async () => {
      if (v === 'waste') { await click('#stParts [data-part="tgt"]'); await sleep(700); }
      await click(`#stViewSeg [data-v="${v}"]`); await sleep(900); await ev(`document.getElementById('stBoxes').scrollIntoView({ block: 'start' })`); await all('st-' + v); if (v === 'paths' || v === 'waste') { await ev(`document.getElementById('stViewSeg').scrollIntoView({ block: 'center' })`); await pic('st-tabs-' + v); } });
    await step('st word', async () => { await click('#stParts [data-part="term"]'); await sleep(600); await click('#stViewSeg [data-v="burn"]'); await sleep(500); await click('#stBurnSeg [data-s="word"]'); await sleep(700); await say('st-burn-word'); });
    await step('st plan', async () => { await click('#stPlanBtn'); await sleep(2500); await say('st-plan', '#staModals'); await pic('st-plan'); await H.key('Escape'); await sleep(400); });
  });
  for (const [t, wait] of [['ngram', 1500], ['plc', 1500], ['ppcn', 3000], ['camp', 1500], ['budgets', 1500], ['cbuild', 1500], ['ppch', 2500], ['daypart', 1500], ['invguard', 2500], ['deals', 2000], ['yoy', 2000]]) await step(t, async () => { await ev('window.scrollTo(0, 0)'); await open(t, 9000); await sleep(wait); await still(); await all(t, null, { full: 1 }); });
  if (MODE_ === 'text' && !PHONE) for (const t of ['trends', 'st', 'ngram', 'plc', 'ppcn', 'camp', 'today', 'invguard', 'daypart', 'ppch', 'budgets', 'cbuild', 'yoy', 'deals']) await step('help ' + t, async () => { await open(t, 5000); await sleep(600); await ev(`(() => { const b = document.querySelector('.sx-help-btn, .sx-hdr button[aria-label*="How"], .sx-hdr .sx-i'); if (b) b.click(); })()`); await sleep(700); await say('help-' + t, '.sx-drawer:not([hidden])'); await H.key('Escape'); await sleep(300); });
  console.log('@@DONE ' + H.errs.length + ' errors ' + H.errs.slice(0, 3).join(' ; ').slice(0, 500));
  H.stop(); process.exit(0);
})().catch(e => { console.log('@@E walk | ' + (e.stack || e)); process.exit(1); });
