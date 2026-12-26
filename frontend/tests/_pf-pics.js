// TEMPORARY, never merged: pictures of a whole campaign that can't go in the bulk file.
'use strict';
const { start, sleep, CACHE } = require('./sellora-ads-harness.js');
(async () => {
  const H = await start(), { ev, Hm, until, open, click, shot, size, theme, MODE, errs } = H;
  const at = new Date().toISOString(), none = { 'RUN-01': [0, 0], 'NAP-01': [0, 0], 'MAT-01': [0, 0], 'CPC-NAVY-18': [0, 0], 'CPC-OLIVE-18': [0, 0] };
  MODE.store = { 'stock/SP': { m: { 'RUN-01': 0, 'NAP-01': 9000, 'MAT-01': 900 }, rsv: none, at, a: { 'RUN-01': 'B0RUNNER01', 'NAP-01': 'B0NAPKIN01', 'MAT-01': 'B0MAT00001' } },
    'stock/CPC': { m: { 'CPC-NAVY-18': 0, 'CPC-OLIVE-18': 900 }, rsv: none, at, a: { 'CPC-NAVY-18': 'B0CPCNAVY1', 'CPC-OLIVE-18': 'B0CPCOLIV1' } },
    'adsSettings/SP': { fallbackTgt: 30, fallbackBe: 45 }, 'adsSettings/CPC': { fallbackTgt: 30, fallbackBe: 45 } };
  const keep = CACHE.adPortfolios; delete CACHE.adPortfolios;
  await H.fresh();
  await H.send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.__STOCK_TIME = true;' });
  await open('invguard', 20000);
  await until(`window.__H("IG.brand === 'ALL' && !!IG_M && !!IG_M.cards && igTicked().filter(o => o.r.act === 'pause-cp').length === 2 && ST_RL.where === 'fs'")`, 30000, 'stock and ads');
  await H.settle();
  await Hm(`IG.box = 'camp'; renderInvGuard(); 1`);
  await sleep(400);
  const see = sel => ev(`(e => { if (e) e.scrollIntoView({ block: 'center' }); return !!e; })(document.querySelector('${sel}'))`);
  console.log('card', await see('.ig-dowhat'), await ev(`[...document.querySelectorAll('.ig-dowhat')].map(x => x.innerText + ' | ' + Math.round(x.getBoundingClientRect().width)).join(' || ')`));
  await sleep(200); await shot('pf-guard-1440');
  await theme('dark'); await see('.ig-dowhat'); await shot('pf-guard-1440-dark'); await theme('light');
  await size(390, 844, true); await sleep(500); await see('.ig-dowhat'); await shot('pf-guard-390');
  console.log('wide', await ev('document.documentElement.scrollWidth + "/" + document.documentElement.clientWidth'));
  await size(1440, 900); await sleep(300);
  await Hm(`igBulk(igTicked()).then(m => { IG.msg = m; igActBar(); }); 1`); await sleep(900);
  console.log('answer', await ev(`document.getElementById('igSel').innerText`)); await shot('pf-guard-answer');
  await open('today', 9000);
  await until(`!!document.querySelector('#tdyMain [data-tdyn]') && window.__H('tdyCounted(TDY.T)')`, 20000, 'today');
  await ev(`(b => b && b.click())(document.querySelector('#tdyMain [data-tdyall="1"]'))`); await sleep(400);
  await see('#tdyMain [data-tdy="oosSpend"]'); await shot('pf-today-1440', true);
  await size(390, 844, true); await sleep(400); await see('#tdyMain [data-tdy="oosSpend"]'); await shot('pf-today-390');
  await size(1440, 900);
  await ev(`document.querySelector('#tdyMain [data-tdyhand="oosSpend"]').click()`); await sleep(900); await shot('pf-today-done');
  CACHE.adPortfolios = keep;
  console.log('errors', JSON.stringify(errs.slice(0, 3)));
  H.stop(); process.exit(0);
})().catch(e => { console.log('  FAIL ' + String((e && e.stack) || e)); process.exit(1); });
