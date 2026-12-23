/* TEMPORARY, side branch only: pictures of Search Term Analysis with made-up figures, printed in the log. Never merged. */
'use strict';
const { start, sleep, CACHE } = require('./sellora-ads-harness.js');
{
  const S = CACHE.stSettled.d.SP, lists = [CACHE.targeting.d.SP.rows, CACHE.tgtSettled.d.SP.rows].filter((x, i, l) => l.indexOf(x) === i), G = CACHE.adGroup.d.SP, E = CACHE.adEntities.d.SP;
  const camp = (cid, ag, name, sku, a, o, s, sp, c) => {
    G.rows.push({ ag, cid, a, sku, s, sp, c, o, i: c * 20, st: 'E' });
    G.groups[ag] = { a: [a] };
    [G.names, S.names, CACHE.targeting.d.SP.names, CACHE.tgtSettled.d.SP.names].forEach(n => { n[cid] = name; n[ag] = name; });
    E.cp[cid] = [name, 'ENABLED', 30, 'LEGACY_FOR_SALES', 0, 0, 0, 'MANUAL', '20260101'];
    E.ag[ag] = [cid, name, 0.75, 'ENABLED'];
  };
  camp('c5', 'a5', 'Ridhi · Runner · Exact', 'RUN-01', 'B0RUNNER01', 132, 4300, 1335, 1600);
  camp('c6', 'a6', 'Ridhi · Runner · Best sellers', 'RUN-01', 'B0RUNNER01', 90, 4000, 240, 900);
  const t = (term, cid, ag, c, sp, o, s, kw, mt) => ({ t: term, cid, ag, c, sp, o, s, i: c * 20, kw, mt });
  S.rows.push(t('long table runner', 'c5', 'a5', 700, 798, 40, 900, 'long table runner', 'EXACT'), t('table runner 72 inch', 'c6', 'a6', 900, 240, 90, 4000, 'table runner 72 inch', 'EXACT'),
    t('linen napkins set of 6', 'c5', 'a5', 420, 210, 60, 3000, 'linen napkins set', 'EXACT'), t('glass runner', 'c5', 'a5', 260, 182, 0, 0, 'glass runner', 'EXACT'), t('ridhi table runner', 'c3', 'a3', 60, 24, 12, 480, 'runner', 'PHRASE'),
    t('burlap runner', 'c5', 'a5', 120, 96, 14, 400, 'burlap runner', 'EXACT'));
  Object.assign(S, { dropped: 340, dropSpend: 121 });
  const g = (text, mt, cid, ag, c, sp, o, s) => ({ t: text, mt, cid, ag, c, sp, o, s, i: c * 20 });
  lists.forEach(l => l.push(g('long table runner', 'EXACT', 'c5', 'a5', 706, 800, 40, 900), g('table runner 72 inch', 'EXACT', 'c6', 'a6', 902, 240, 90, 4000), g('linen napkins set', 'EXACT', 'c5', 'a5', 424, 212, 60, 3000),
    g('glass runner', 'EXACT', 'c5', 'a5', 262, 183, 0, 0), g('burlap runner', 'EXACT', 'c5', 'a5', 121, 97, 14, 400), g('asin="B0OTHER999"', 'TARGETING_EXPRESSION', 'c2', 'a2', 90, 45, 2, 60)));
  E.kw.push(['k5', 'a5', 'c5', 'long table runner', 'EXACT', 1.2, 'ENABLED', 0], ['k6', 'a6', 'c6', 'table runner 72 inch', 'EXACT', 0.3, 'ENABLED', 0], ['k7', 'a5', 'c5', 'linen napkins set', 'EXACT', 0.55, 'ENABLED', 0], ['k8', 'a5', 'c5', 'glass runner', 'EXACT', 0.8, 'ENABLED', 0], ['k9', 'a5', 'c5', 'burlap runner', 'EXACT', 0.8, 'ENABLED', 0]);
  CACHE.srchTerm = { at: CACHE.stSettled.at, d: { SP: JSON.parse(JSON.stringify(S)), CPC: JSON.parse(JSON.stringify(CACHE.stSettled.d.CPC)) } };
}
const at = new Date().toISOString();
const STORE = { 'stock/SP': { m: { 'RUN-01': 9000, 'NAP-01': 4000, 'MAT-01': 400 }, rsv: { 'RUN-01': [0, 0] }, at }, 'stock/CPC': { m: { 'CPC-NAVY-18': 5000, 'CPC-OLIVE-18': 600 }, rsv: {}, at },
  'adsSettings/SP': { fallbackTgt: 30, fallbackBe: 45 }, 'adsSettings/CPC': { fallbackTgt: 30, fallbackBe: 45 } };
(async () => {
  const H = await start();
  H.MODE.store = STORE;
  const { ev, Hm, until, click, key, size, theme } = H;
  const pic = async (name, o) => {
    o = o || {};
    const so = { format: 'jpeg', quality: o.q || 80 };
    if (o.full) { await ev('window.scrollTo(0, 0)'); const h = await ev(`Math.max(900, Math.min(${o.max || 3000}, document.querySelector('.main').scrollHeight + 10))`); await size(o.w || 1440, h, o.w === 390); await sleep(900); }
    const s = (await H.send('Page.captureScreenshot', so)).result.data;
    if (o.full) { await size(o.w || 1440, 900, o.w === 390); await sleep(500); }
    for (let i = 0, j = 0; i < s.length; i += 6000, j++) console.log(`@@PIC ${name} ${j} ${s.slice(i, i + 6000)}`);
    console.log(`@@END ${name}`);
  };
  const step = async (name, f) => { try { await f(); } catch (e) { console.log('@@ERR ' + name + ' ' + String(e && e.message || e).slice(0, 300)); } };
  await size(1440, 900);
  await H.open('st', 9000);
  await sleep(2500);
  const TWO = await ev(`!!document.getElementById('stParts')`), T = TWO ? 'after' : 'before';
  await step('first', () => pic(T + '-1-first-screen'));
  await step('terms', () => pic(T + '-2-search-terms', { full: true }));
  if (TWO) {
    await step('targeting', async () => { await click('#stParts [data-part="tgt"]'); await sleep(900); await pic('after-3-targeting', { full: true }); });
    await step('scale', async () => { await click('#stViewSeg [data-v="tscale"]'); await sleep(700); await pic('after-4-targets-worth-scaling', { full: true }); });
    await step('waste', async () => { await click('#stViewSeg [data-v="waste"]'); await sleep(700); await pic('after-5-targets-burning', { full: true }); });
    await step('dark', async () => { await theme('dark'); await click('#stViewSeg [data-v="tall"]'); await sleep(700); await pic('after-6-dark-targeting', { full: true }); await click('#stParts [data-part="term"]'); await sleep(700); await pic('after-7-dark-terms', { full: true }); await theme('light'); });
    await step('why', async () => { await ev('window.scrollTo(0,0)'); const id = await ev(`(() => { const b = [...document.querySelectorAll('#paneSt .sx-i, #paneSt [data-sxnote], #paneSt .sx-info')].filter(e => e.getClientRects().length); if (b[0]) b[0].id = 'whyMe'; return b.map(e => e.className).join(' / ').slice(0, 300); })()`); console.log('@@NOTE ' + id); if (id) { await click('#whyMe'); await sleep(700); await pic('after-8-the-i'); await key('Escape'); } });
    for (const w of [1280, 1100, 900]) await step('w' + w, async () => { await size(w, 900); await sleep(700); await pic('after-w' + w, { full: true, w, max: 1500, q: 70 }); });
    await step('phone', async () => { await size(390, 844, true); await sleep(700); await pic('after-w390', { full: true, w: 390, max: 2600, q: 70 }); await size(1440, 900); });
  } else {
    await step('target', async () => { await Hm(`(() => { ST_VIEW = 'burn'; ST_SUB = 'target'; ST_PG = 0; renderSt(); })()`); await sleep(800); await pic('before-3-by-target', { full: true }); });
  }
  if (H.errs.length) H.errs.slice(0, 10).forEach(e => console.log('@@JSERR ' + e.slice(0, 300)));
  H.stop();
  await new Promise(done => process.stdout.write('@@DONE\n', done));
  await sleep(1500);
  process.exit(0);
})().catch(e => { console.log('@@ERR ' + (e && e.stack || e)); process.exit(1); });
