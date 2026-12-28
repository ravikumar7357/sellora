/* OUR OWN TEST: Variation Insights when something is missing (25 Dec 2026), in headless Chrome on the stand-ins of sellora-variation-harness.js and
 * sellora-variation-fixture.js: the first load (a skeleton, never a blank area) · the backend failing (each section says so, "Try again" reads
 * again) · no figures at all · a source out of date (the orange dot, the list, its fix) · no AI · a kept view that no longer fits · a phone, light and dark ·
 * reduced motion. Nothing goes to Amazon, Supabase, Firebase, Claude or mail. The rest: tests/sellora-variation-chrome-test.js.
 *   node tests/sellora-variation-states-chrome-test.js */
'use strict';
process.env.SELLORA_CLOCK_MONTH = '1';   // on the 1st of a month the page opens on the month before, for which these stand-ins do have orders, also when they should have nothing: start on the 2nd then
const { sleep } = require('./sellora-variation-harness.js');
const { startVins, check, tools, MODE: FX } = require('./sellora-variation-fixture.js');

const { ok, eq, broke, done } = check();
const SECS = ['overview', 'drilldown', 'colour', 'size', 'launch', 'inventory', 'compare', 'matrix', 'weekly'];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

let H = null;
(async () => {
  H = await startVins({ out: process.env.VINS_SHOTS });
  const { MODE, STOCK, errs, send, ev, Hm, until, txt, click, shot, size, theme, fresh, signedIn, BASE } = H;
  const { drawn } = tools(H);
  const visit = async (url, clean) => { if (clean) await fresh(); else { await send('Page.navigate', { url: 'about:blank' }); await sleep(120); } await send('Page.navigate', { url: BASE + url }); await signedIn(); await drawn(); await sleep(200); };
  const every = async () => { const out = []; for (const id of SECS) { await ev(`document.querySelector('#vinsSide [data-v="sec|${id}"]').click()`); await sleep(120); out.push(await ev(`({ h: document.getElementById('vinsH').textContent, body: document.getElementById('vinsBody').innerText.replace(/\\s+/g, ' ').trim() })`)); } return out; };

  console.log('== the first load ==');
  await size(1240, 900);
  await send('Page.navigate', { url: BASE + '/' }); await signedIn();
  ok('a skeleton at once, never a blank area', await Hm(`(showTab('vins'), !!document.querySelector('#vinsBody .vins-skel'))`));
  await drawn();
  eq('fresh sources: no orange dot, no line', await ev(`!!document.querySelector('#vinsHead .vins-old-dot, #vinsHead .vins-stale')`), false);
  await click('#vinsHead .vins-when');
  const pop = await txt('#vinsPop');
  ok('"Last refreshed" lists every source, and the data checks', ['Catalogue', 'Weekly sales', 'Weekly ads', 'Sessions', 'Last 45 days', 'Stock', 'Sales Dashboard', 'Data checks'].every(n => pop.includes(n)) && /Total sales equal Sales Dashboard/.test(pop), pop);
  await click('#vinsPop .vins-pop-x');

  console.log('== the backend fails ==');
  FX.fail = true;
  await visit('/#vins/overview', true);
  const bad = await every();
  ok('every section says nothing could be read, with "Try again"', bad.every(x => /could be read/i.test(x.body) && /Try again/.test(x.body)), JSON.stringify(bad.filter(x => !/Try again/.test(x.body))));
  FX.fail = false;
  await ev(`document.querySelector('#vinsBody [data-v="refresh"]').click()`);
  await until(`!!document.querySelector('#vinsBody .sdx-kpi-v')`, 15000, 'the figures after Try again');
  ok('…Try again reads them', /^\$/.test(await txt('#vinsBody .sdx-kpi-v')) || /^\d/.test(await txt('#vinsBody .sdx-kpi-v')));

  console.log('== no figures at all ==');
  MODE.empty = true;
  await visit('/#vins/overview', true);
  const none = await every();
  ok('every section: its headline, a reason, never a made-up $0', none.every(x => x.h && x.body.length > 20 && !/\$0\b/.test(x.body) && !/NaN|undefined|Infinity/.test(x.body)), JSON.stringify(none.find(x => /\$0\b|NaN|undefined|Infinity/.test(x.body) || x.body.length <= 20)));
  await shot('5-empty');
  MODE.empty = false;

  console.log('== a source out of date: the stock saved 14 days ago ==');
  const old = Date.now() - 14 * 864e5, oldDay = new Date(old).getDate() + ' ' + MON[new Date(old).getMonth()], at = [STOCK['stock/SP'].at.seconds, STOCK['stock/CPC'].at.seconds];
  STOCK['stock/SP'].at.seconds = STOCK['stock/CPC'].at.seconds = Math.floor(old / 1000);
  await visit('/#vins/inventory', true);
  eq('an orange dot on Refresh and one short line', [await ev(`!!document.querySelector('#vinsHead [data-v="refresh"] .vins-old-dot')`), await txt('#vinsHead .vins-stale')], [true, `Stock is from ${oldDay}, refresh Inventory Age`]);
  await click('#vinsHead .vins-stale');
  ok('…a click says which source and how to fix it', /To fix: refresh Inventory Age\./.test(await txt('#vinsPop')) && (await ev(`document.querySelectorAll('#vinsPop li.is-old').length`)) === 1);
  [STOCK['stock/SP'].at.seconds, STOCK['stock/CPC'].at.seconds] = at;

  console.log('== no AI on this backend ==');
  MODE.ai = false;
  await visit('/#vins/overview', true);
  ok('no button; Sellora\'s own points stay', !(await ev(`!!document.querySelector('[data-v="ai"]')`)) && /AI is not set up/.test(await txt('.vins-ins-f')) && (await ev(`document.querySelectorAll('.vins-pts li').length`)) >= 3, await txt('.vins-ins'));
  MODE.ai = true;

  console.log('== a kept view that no longer fits ==');
  eq('an unknown brand, date pick, comparison or metric falls back to the usual ones', await Hm(`(() => { const v = vinsViewFix({ b: 'XX', p: 'nope', c: 'nope', m: 'nope' }); return [v.b, v.p, v.c, v.m, v.r]; })()`), ['ALL', 'mtd', 'prev', 's', 'day']);

  console.log('== a phone ==');
  await size(390, 844, true);
  await visit('/#vins/colour');
  for (const t of ['light', 'dark']) {
    await theme(t);
    const p = await ev(`(() => { const m = document.querySelector('.vins-menu'), on = m.querySelector('[aria-current]').getBoundingClientRect(), s = document.getElementById('vinsSec').getBoundingClientRect(); const mc = getComputedStyle(m); return { w: document.documentElement.scrollWidth, bare: /, 0\\)$|transparent/.test(mc.backgroundColor) && mc.borderTopWidth === '0px' && mc.boxShadow === 'none' && getComputedStyle(m.parentNode).borderTopWidth === '0px', row: getComputedStyle(m).display === 'flex' && m.getBoundingClientRect().height < 70, seen: on.left >= 0 && on.right <= 392, above: m.getBoundingClientRect().bottom <= s.top + 1, bar: getComputedStyle(document.getElementById('vinsBar')).position, bg: getComputedStyle(document.getElementById('vinsDots')).display }; })()`);
    ok(`${t}: no sideways scrolling; the menu is a pill row with no box over the section, the open one in sight; the bar scrolls away; a still background`, p.w <= 392 && p.row && p.bare && p.seen && p.above && p.bar === 'relative' && p.bg === 'none', JSON.stringify(p));
    await shot('6-phone-' + t, true);
  }
  const wide = [];
  for (const id of SECS) { await ev(`document.querySelector('#vinsSide [data-v="sec|${id}"]').click()`); await sleep(150); const w = await ev('document.documentElement.scrollWidth'); if (w > 392) wide.push(id + ' ' + w); }
  eq('no section is wider than the phone', wide, []);

  console.log('== reduced motion ==');
  await size(1240, 900);
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await visit('/#vins/overview');
  ok('the figures are simply there, the background still', /^\$\d/.test(await txt('.vins-kpi .sdx-kpi-v')) && await ev(`getComputedStyle(document.getElementById('vinsDots')).display === 'none' && !document.getElementById('vinsBody').getAnimations().length`));
  eq('no error on the page', errs, []);
})().catch(broke).finally(() => done(H));
