/* TEMPORARY, only on the side branch ads/first-screens-pictures (never merged): pictures of the Advertising pages, and what does not fit.
 *   node look-walk.js <set> <pc|laptop|phone> <light|dark> <tag> */
'use strict';
const { start, sleep, CACHE, PRODUCTS, TODAY, YEST, WEEKS, DAILY, ADS, add } = require('./sellora-ads-harness.js');
const EX = require('./look-data.js')({ CACHE, PRODUCTS, TODAY, YEST, WEEKS, DAILY, ADS, add });
const [SET, DEV, THEME, TAG] = process.argv.slice(2);
const PHONE = DEV === 'phone';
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
const STORE = EX.STORE;
const SETS = { a: ['trends', 'today', 'st'], b: ['camp', 'ppcn', 'ngram', 'plc', 'budgets'], c: ['cbuild', 'invguard', 'daypart', 'deals', 'ppch', 'yoy'] };
SETS.f = ['ngram', 'plc', 'daypart', 'invguard', 'deals', 'yoy', 'ppch'];
SETS.all = [...SETS.a, ...SETS.b, ...SETS.c];
(async () => {
  const H = await start({ out: '/tmp/look' });
  const { ev, until, open, send, size, MODE } = H;
  MODE.store = STORE; MODE.lists = true; MODE.answer = EX.answer;
  await send('Page.addScriptToEvaluateOnNewDocument', { source: EX.boot });
  await H.fresh(); await send('Page.navigate', { url: H.BASE + '/#dash' }); await H.signedIn();
  const [W, HH] = PHONE ? [390, 844] : DEV === 'laptop' ? [1280, 800] : DEV === 'wide' ? [1920, 1000] : [1440, 900];
  await size(W, HH, PHONE);
  await ev(`localStorage.setItem('selloraNav','open')`).catch(() => {});
  const still = async () => { for (let i = 0; i < 25 && await ev(`document.getAnimations().some(a => a.playState === 'running' && a.effect && a.effect.getComputedTiming().iterations !== Infinity)`); i++) await sleep(120); };
  const pic = async (name, o = {}) => {
    await still(); await sleep(350);
    const so = { format: 'jpeg', quality: 72 };
    if (o.full) { const m = await send('Page.getLayoutMetrics'), c = m.result.cssContentSize; Object.assign(so, { captureBeyondViewport: true, clip: { x: 0, y: 0, width: c.width, height: Math.min(c.height, o.max || 2400), scale: 1 } }); }
    const j = (await send('Page.captureScreenshot', so)).result.data;
    for (let i = 0, k = 0; i < j.length; i += 6000, k++) console.log(`@@PIC ${TAG}-${DEV}-${THEME}-${name} ${k} ${j.slice(i, i + 6000).replace(/(.{4})/g, '$1.')}`);
  };
  const fit = async name => {
    const r = await ev(`(() => { const W = document.documentElement.clientWidth, seen = e => e.getClientRects().length > 0, out = [], nm = e => e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + '.' + String(e.className && e.className.baseVal === undefined ? e.className : '').trim().split(/\\s+/).slice(0, 2).join('.');
      if (document.documentElement.scrollWidth > W + 1) out.push('PAGE ' + document.documentElement.scrollWidth);
      document.querySelectorAll('.main table, .main .pkg').forEach(e => { if (!seen(e)) return; const t = e.matches('table') ? e : e.querySelector('.tabulator-tableholder') || e, rows = [...e.querySelectorAll('tbody tr, .tabulator-row')].filter(seen).slice(0, 6).map(x => Math.round(x.getBoundingClientRect().height)), cols = [...e.querySelectorAll('thead tr:last-child th, .tabulator-header .tabulator-col')].filter(seen).length; let box = t.parentElement; while (box && box !== document.body && !/(auto|scroll)/.test(getComputedStyle(box).overflowX)) box = box.parentElement;
        out.push('TABLE ' + nm(e) + ' cols ' + cols + ' rows ' + rows.join('/') + ' wide ' + t.scrollWidth + ' in ' + ((e.matches('table') ? e.parentElement : t).clientWidth) + (box && box !== document.body ? ' box ' + nm(box) : '')); });
      const bar = document.querySelector('.main>[id^="pane"]:not(.hide) .sx-bar, #panePpcn:not(.hide) .px-toolbar'); if (bar) out.push('BAR ' + Math.round(bar.getBoundingClientRect().height) + ' top ' + Math.round(bar.getBoundingClientRect().top + scrollY));
      document.querySelectorAll('.main *').forEach(e => { if (!seen(e) || e.closest('svg, .sta-wrap, .pk-tw, table, .hide, .sr-only, .pkg')) return; const s = getComputedStyle(e); if (![...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) return;
        const q = e.getBoundingClientRect(); if (q.width < 2) return; if (q.right > W + 1) out.push('PAST ' + nm(e) + ' ' + e.textContent.trim().slice(0, 40)); if (e.scrollWidth > e.clientWidth + 1 && s.overflow !== 'visible' && s.display !== 'inline') out.push('CUT ' + nm(e) + ' ' + e.textContent.trim().slice(0, 50)); });
      [...document.querySelectorAll('.pkg .tabulator-col-title, .pkg .pkg-h')].filter(e => seen(e) && (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 2)).slice(0, 8).forEach(e => out.push('HEAD ' + e.className + ' ' + e.textContent.trim() + ' ' + e.scrollWidth + '/' + e.clientWidth + ' ' + e.scrollHeight + '/' + e.clientHeight));
      if (innerWidth > 760) [...document.querySelectorAll('.pkg .pkg-c')].filter(e => seen(e) && e.scrollHeight > e.clientHeight + 3).slice(0, 8).forEach(e => out.push('TALL ' + e.className + ' ' + e.scrollHeight + '/' + e.clientHeight + ' ' + e.textContent.trim().slice(0, 40)));
      const sp = [...document.querySelectorAll('.pkg .pkg-span')].find(seen); if (sp) { const c = getComputedStyle(sp); out.push('SPAN ' + sp.className + ' w ' + c.width + ' cell ' + sp.parentElement.className + ' ' + getComputedStyle(sp.parentElement).overflow); }
      return [...new Set(out)].slice(0, 30); })()`);
    console.log(`@@F ${DEV} ${name} | ${r.join(' || ')}`);
  };
  const step = async (name, f) => { try { await f(); } catch (e) { console.log(`@@E ${name} | ${e.message.slice(0, 300)}`); } };
  const WAIT = { trends: 5000, today: 1500, st: 1500, ppcn: 3000, ppch: 2500, invguard: 2500, deals: 2000, yoy: 2000 };
  for (const t of SETS[SET] || SET.split(',')) await step(t, async () => {
    await ev('window.scrollTo(0, 0)').catch(() => {});
    await open(t, 9000);
    if (THEME === 'dark') await ev(`document.documentElement.getAttribute('data-theme') === 'dark' || (document.querySelector('.ldbtn[data-ld="dark"]') || document.getElementById('themeBtn')).click(), document.documentElement.getAttribute('data-theme')`);
    if (t === 'trends') await until(`document.querySelectorAll('#tBoxes .adx-box').length === 10`, 20000, 'boxes');
    if (t === 'today') await until(`!!document.querySelector('#tdyMain [data-tdyn]') && !document.querySelector('#paneToday .adl')`, 20000, 'today');
    if (t === 'st') await until(`!!document.querySelector('#stParts [data-part="tgt"] b') && !document.querySelector('#paneSt .adl')`, 20000, 'st');
    await ev(`(() => { const r = document.documentElement; if (innerWidth > 860 && r.classList.contains('sb-mini')) document.getElementById('navMini').click(); })()`).catch(() => {}); for (let i = 0; i < 40 && !PHONE && await ev(`document.getElementById('sideNav').getBoundingClientRect().width < 250`); i++) await sleep(150); await sleep(400);
    await ev(`document.getElementById('noSlide') || document.head.insertAdjacentHTML('beforeend', '<style id="noSlide">#sideNav,#sideNav *{transition:none!important}</style>')`);
    await sleep(WAIT[t] || 1500);
    await ev(`document.querySelectorAll('.adx-reveal').forEach(e => e.classList.add('is-in')), window.dispatchEvent(new Event('resize'))`); await sleep(500); await still();
    if (process.argv[6]) { await ev(`document.querySelectorAll('.main>[id^="pane"]:not(.hide) details.af-fold').forEach(d => { if (!d.open) d.querySelector('summary').click(); })`); await sleep(1500); }
    await fit(t);
    if (0) console.log('@@F ' + DEV + ' ROW ' + await ev(`(() => { const r = document.querySelector('.pkg .tabulator-row .plx-ctgt'); return r ? r.closest('.tabulator-row').outerHTML.slice(0, 1500) : 'none ' + (document.querySelector('.pkg .tabulator-row') || {}).outerHTML; })()`));
    await pic(t, { full: 1, max: PHONE ? 5200 : 3600 });
    if (t === 'trends') { await ev(`document.querySelector('#tStake .adt-sk-review') && document.querySelector('#tStake .adt-sk-review').click()`); await sleep(300); await ev(`document.getElementById('tStake').scrollIntoView({ block: 'center' })`); await pic('review'); await ev(`window.scrollTo(0,0)`); if (PHONE) { await ev(`document.querySelector('#paneTrends .sx-dmore-btn').click()`); await sleep(300); await pic('dates'); await ev(`document.body.click()`); } else { await ev(`document.querySelector('#paneTrends .sx-more-btn').click()`); await sleep(300); await pic('more'); await ev(`document.body.click()`); } }
    if (PHONE && t === 'trends') { await ev(`document.getElementById('hambBtn').click()`); await sleep(700); await pic('menu'); await ev(`document.getElementById('navClose').click()`); await sleep(400); }
  });
  console.log('@@DONE ' + H.errs.length + ' errors ' + H.errs.slice(0, 3).join(' ; ').slice(0, 500));
  await new Promise(r => process.stdout.write('\n', r)); await sleep(1500); H.stop(); process.exit(0);
})().catch(e => { console.log('@@E walk | ' + (e.stack || e)); process.exit(1); });
