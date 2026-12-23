/* TEMPORARY, only on the side branch ui/menu-everywhere-pictures (never merged): pictures of the left menu, made-up data, the real fonts.
 *   node menu-walk.js <pc|phone> <light|dark> */
'use strict';
const { start, sleep } = require('./sellora-variation-harness.js');
const [DEV, TH] = process.argv.slice(2), PHONE = DEV === 'phone';
const FONT = `(async () => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,400..600&family=Inter:opsz,wght@14..32,400..700&display=swap'; document.head.append(l); await new Promise(r => { l.onload = r; l.onerror = r; setTimeout(r, 8000); }); await Promise.all(['400 16px Inter', '500 16px Inter', '600 16px Inter', '700 16px Inter', '500 30px Fraunces'].map(f => document.fonts.load(f).catch(() => {}))); return document.fonts.check('16px Inter'); })()`;
const SEE = `(() => { const s = document.getElementById('sideNav'); return { bg: getComputedStyle(s).backgroundColor, over: s.scrollWidth - s.clientWidth, rows: [...s.querySelectorAll('.navsec.open .navcol-h, .navsec.open .nav')].filter(e => e.getClientRects().length).map(e => e.innerText.trim() + ' ' + Math.round(e.getBoundingClientRect().height) + (e.scrollWidth > e.clientWidth ? ' CUT' : '')) }; })()`;
(async () => {
  let H; for (let i = 0; ; i++) { try { H = await start({ out: '/tmp/menu', outside: true }); break; } catch (e) { if (i > 3) throw e; await sleep(2000); } }
  const { ev, Hm, send } = H;
  await send('Emulation.setDeviceMetricsOverride', { width: PHONE ? 390 : 1440, height: PHONE ? 844 : 900, deviceScaleFactor: PHONE ? 2 : 1, mobile: PHONE });
  await send('Page.navigate', { url: H.BASE + '/' }); await H.signedIn(); console.log('@@F Inter ' + await ev(FONT)); await sleep(4000);
  if (TH === 'dark') await ev(`document.getElementById('themeBtn').click()`);
  await Hm(`(() => { alFor = () => ({ ok: true, alerts: new Array(7).fill({}) }); AL.data = AL.data || {}; sbBadges(); return true; })()`).catch(e => console.log('@@E ' + e.message));
  const snap = async name => { await sleep(500); const j = (await send('Page.captureScreenshot', { format: 'jpeg', quality: 82 })).result.data; let s = ''; for (let i = 0, k = 0; i < j.length; i += 6000, k++) s += `@@PIC ${DEV}-${TH}-${name} ${k} ${j.slice(i, i + 6000)}\n`; process.stdout.write(s); console.log(`@@F ${DEV} ${TH} ${name} ` + JSON.stringify(await ev(SEE))); };
  const step = async (n, f) => { try { await f(); } catch (e) { console.log(`@@E ${n} | ${String(e.message).slice(0, 300)}`); } };
  const head = g => ev(`document.getElementById('grp${g}').classList.contains('open') || document.getElementById('grp${g}').click()`);
  if (PHONE) {
    await step('sales', async () => { await Hm(`showTab('sales')`); await sleep(2500); await ev(`document.getElementById('hambBtn').click()`); await sleep(700); await snap('sales'); await head('Listing'); await sleep(700); await snap('listing-from-sales'); });
    await step('claims', async () => { await Hm(`showTab('rbclaim')`); await sleep(1500); await ev(`document.getElementById('hambBtn').click()`); await sleep(700); await snap('claims'); });
  } else {
    for (const t of ['dash', 'sales', 'salert', 'health', 'pr', 'rbclaim', 'carousel', 'age']) await step(t, async () => { await Hm(`showTab('${t}')`); await sleep(2800); await snap(t); });
    await step('folded', async () => { await Hm(`showTab('health')`); await ev(`document.getElementById('navMini').click()`); await sleep(700); await head('Listing'); await sleep(500); await snap('folded'); await head('Sales'); await sleep(500); await snap('folded-sales'); await Hm(`showTab('dash')`); await sleep(1200); await snap('folded-dash'); });
  }
  console.log('@@DONE ' + H.errs.length + ' errors ' + H.errs.slice(0, 3).join(' ; ').slice(0, 400));
  await sleep(2500); H.stop(); process.exit(0);
})().catch(e => { console.log('@@E walk | ' + (e.stack || e)); process.exit(1); });
