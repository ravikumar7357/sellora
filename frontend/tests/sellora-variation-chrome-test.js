/* OUR OWN TEST (never touched by the sync): Sales → Variation Insights in a real browser (headless Chrome), with real clicks.
 * The stand-ins are in tests/sellora-variation-harness.js: the page as the Sellora build makes it (Sellora's PPC layout and
 * its read-only hook included, as people see it) WITHOUT the backend switch (the run stops if the switch is still there),
 * served by this process on 127.0.0.1 with a stand-in backend (made-up figures, every call logged) and an in-memory Firebase
 * (one admin test account). Every outside address is blocked (the motion libraries too, so the page's "never hidden" path is
 * what is checked): nothing goes to Amazon, Supabase, Firebase, Claude, mail or any other site. The server and Chrome are
 * started here and both stopped at the end.
 * What it checks: the page wears Sales Dashboard's Story look (its bar, its sections, its width); no "Data as of" strip, but
 * Refresh with "Last refreshed HH:MM", an orange dot and one short line when a source is out of date, every source on a click;
 * one long page with every section open, in order, and the jump row; every number as before (the headline, the cards, the
 * charts, the tables, the AI box, Month / Quarter, both brands); "Show more"; phone and dark; nothing saved.
 * Without Chrome (or a Node without WebSocket): SKIP, exit 0 — except in CI (CI=true), where it is required.
 * Screenshots: VINS_SHOTS=<dir>, else <OS temp>/sellora-variation-chrome.   CHROME=<path> for another browser.
 *   node tests/sellora-variation-chrome-test.js */
'use strict';
const fs = require('fs');
const { canRun, start, sleep, money, pad, add, sum, sdSum, weekOf, P, GAP, TODAY, LAST } = require('./sellora-variation-harness.js');

let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + String(extra).slice(0, 400) : '')); } };
const eq = (name, got, want) => ok(name, JSON.stringify(got) === JSON.stringify(want), 'got ' + JSON.stringify(got) + ', want ' + JSON.stringify(want));

/* ---------------- Chrome, or SKIP ---------------- */
const why = canRun();
if (why) {
  if (process.env.CI) { console.log('  FAIL the real-browser check cannot run: ' + why + ' — it is required in CI'); console.log('\n0 passed, 1 failed'); process.exit(1); }
  console.log('  SKIP the real-browser check: ' + why);
  console.log('\n0 passed, 0 failed (skipped)');
  process.exit(0);
}

const SECS = ['do', 'over', 'colours', 'sizes', 'cats', 'products', 'stock', 'table', 'checks'];
const TITLES = ['What to do now.', 'The overview.', 'Colours, explained.', 'Sizes, explained.', 'Categories, explained.', 'Products, explained.', 'Stock, explained.', 'Period by period.', 'Data checks.'];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

let H = null;
(async () => {
  H = await start();
  const { OUT, LAYOUT, LOG, MODE, STOCK, errs, blocked, send, ev, Hm, until, txt, settle, box, click, hover, shot, size, theme, fresh, signedIn } = H;
  const BASE = H.BASE;
  const loaded = () => until(`!!document.querySelector('#vinsPane .vins-kpis, #vinsPane .vins-why')`, 20000, 'Variation Insights drawn');
  const inView = id => ev(`(() => { const h = document.getElementById('vinsH-${id}'), b = document.getElementById('vinsBar').getBoundingClientRect().bottom, t = h.getBoundingClientRect().top; return t >= b - 2 && t <= b + 140; })()`);
  const reopen = async () => { await send('Page.navigate', { url: 'about:blank' }); await sleep(200); await send('Page.navigate', { url: BASE + '/#vins' }); await signedIn(); await loaded(); await sleep(300); };

  console.log('== the menu: Sales → 1 · Overview, right after Sales Dashboard ==');
  await send('Page.navigate', { url: BASE + '/' });
  await signedIn();
  await theme('light');
  eq('the Overview column: Sales Dashboard, then Variation Insights', await ev(`[...document.querySelector('#secSales .navcol').querySelectorAll('button.nav')].map(b => b.id + ':' + b.textContent)`),
    ['tabSales:Sales Dashboard', 'tabVins:Variation Insights']);
  ok('…and the Sales menu lists it (data-tabs), so it opens with the Sales Dashboard right', /(^|,)vins(,|$)/.test(await ev(`document.getElementById('grpSales').dataset.tabs`)));
  const writes0 = await ev('window.__FB.writes.length'), log0 = LOG.length;
  await click('#grpSales');
  await click('#tabVins');
  await until(`!document.getElementById('paneVins').classList.contains('hide')`, 8000, 'the pane shown');
  await loaded();
  await sleep(1200);                                  // the motion's "never hidden" net has had its second
  eq('the page title', await txt('#pageTitle'), 'Variation Insights');
  ok('the address says #vins', (await ev('location.hash')) === '#vins', await ev('location.hash'));
  ok('Sellora\'s PPC layout is on (as people see the page) and leaves this Sales screen alone: the bar, the jump row and the foot show',
    LAYOUT && await ev(`document.documentElement.classList.contains('sx-on') && !document.body.classList.contains('sx-ads')
      && ['#vinsBar', '#vinsPane .vins-jump', '#vinsFoot .sdx-foot'].every(s => { const e = document.querySelector(s); return e && e.getClientRects().length > 0; })`),
    await ev(`JSON.stringify({ layout: ${LAYOUT}, on: document.documentElement.className, ads: document.body.classList.contains('sx-ads') })`));

  console.log('== Sales Dashboard\'s look: its bar, its sections, its width ==');
  const look = await ev(`(() => { const bar = document.getElementById('vinsBar'), main = document.querySelector('#vinsPane .sdx-main'), h = document.getElementById('vinsH-over'), c = getComputedStyle(bar);
    return { bar: bar.classList.contains('sdx-bar') && c.position === 'sticky', segs: document.querySelectorAll('#vinsBar .sdx-seg').length, max: getComputedStyle(main).maxWidth,
      w: Math.round(main.getBoundingClientRect().width), h: parseFloat(getComputedStyle(h).fontSize), cards: document.querySelectorAll('#vinsPane .sdx-card').length,
      page: getComputedStyle(document.body).backgroundColor }; })()`);
  ok('the bar is Sales Dashboard\'s (sticky, its pill groups: brand, period, compare)', look.bar && look.segs === 3, JSON.stringify(look));
  ok('…the same page width (1200 px at most) and big section titles on rounded cards', look.max === '1200px' && look.w <= 1200 && look.h >= 32 && look.cards >= 15, JSON.stringify(look));
  ok('…and the same soft page colour behind it', look.page === 'rgb(245, 245, 247)', look.page);

  console.log('== no "Data as of" strip: Refresh, "Last refreshed", the orange dot only when a source is old ==');
  ok('no "DATA AS OF" strip anywhere on the screen', await ev(`!/data as of/i.test(document.getElementById('vinsPane').innerText) && !document.querySelector('#vinsPane .pk-dline, #vinsDl')`));
  ok('Refresh, with "Last refreshed HH:MM" beside it', (await txt('#vinsBar [data-vact="refresh"]')) === 'Refresh' && /^Last refreshed \d\d:\d\d$/.test(await txt('#vinsBar .vins-when')), await txt('#vinsBar .vins-when'));
  ok('every source fresh: no orange dot, no line', !(await ev(`!!document.querySelector('#vinsBar .vins-old-dot, #vinsBar .vins-stale')`)));
  await click('#vinsBar .vins-when');
  const pop = await txt('#vinsPop');
  ok('a click on "Last refreshed" lists every source with its time, and says nothing is saved', await ev(`!document.getElementById('vinsPop').hidden`)
    && ['Catalogue', 'Weekly sales', 'Weekly ads', 'Sessions', 'Last 45 days', 'Stock', 'Sales Dashboard'].every(n => pop.includes(n + ' ')) && /up to date/.test(pop) && /Nothing on this screen is saved/.test(pop), pop);
  await click('#vinsPop .vins-pop-x');
  ok('…✕ closes it', await ev(`document.getElementById('vinsPop').hidden`));

  console.log('== one long page: every section open, in order, no tabs ==');
  const secs = await ev(`[...document.querySelectorAll('#vinsPane .vins-sec')].map(s => ({ id: s.dataset.sec, shown: !s.hidden && s.getClientRects().length > 0, title: s.querySelector('.sdx-h').textContent,
    sub: s.querySelector('.sdx-sub').textContent.trim().length, body: s.querySelector('.vins-body').children.length }))`);
  eq('nine sections, in the order asked: What to do now → Overview → Colours → Sizes → Categories → Products → Stock → Period table → Data checks', secs.map(s => s.id), SECS);
  ok('…every one open: shown, with a subtitle and its cards (nothing folded, no tabs)', secs.every(s => s.shown && s.sub > 10 && s.body > 0)
    && !(await ev(`!!document.querySelector('#vinsPane [role="tab"], #vinsPane details:not([open]), #vinsPane [data-vtab]')`)), JSON.stringify(secs));
  eq('…each with its big title', secs.map(s => s.title), TITLES);
  eq('the jump row names every section', await ev(`[...document.querySelectorAll('#vinsPane .vins-jump button')].map(b => b.dataset.vjump)`), SECS);
  const still = await ev(`[...document.querySelectorAll('#vinsPane .sdx-h, #vinsPane .sdx-sub, #vinsPane .vins-body, #vinsPane .vins-bt > i')].filter(e => { const c = getComputedStyle(e); return c.opacity !== '1' || c.visibility !== 'visible' || (c.transform !== 'none' && !/matrix\\(1, 0, 0, 1, 0, 0\\)/.test(c.transform)); }).length`);
  ok('NEVER HIDDEN: with the motion libraries blocked, every title, subtitle, card and bar is shown as drawn', still === 0, still + ' elements hidden or moved');
  ok('…the libraries were asked for (jsDelivr) and blocked, like every outside address: nothing left this computer',
    blocked.length > 0 && blocked.every(u => !u.startsWith(BASE)) && blocked.some(u => /cdn\.jsdelivr\.net\/npm\/gsap/.test(u)), blocked.join(' '));

  console.log('== the headline: Sales Dashboard\'s total, the split under it, the gap shown ==');
  const wkFrom = LAST, wkTo = add(LAST, 6), split = sum(P, p => weekOf(p, LAST)[0]);
  const sdAll = sdSum(['SP', 'CPC'], wkFrom, wkTo);
  eq('Both: Sales Dashboard\'s total for the last complete week', await txt('#vinsPane .vins-kpi-main .vins-kpi-v'), money(sdAll));
  const sub = await txt('#vinsPane .vins-kpi-main .vins-kpi-s');
  ok('…the gap is on screen: $120 not split by product, and what the products add up to', sub.includes(money(GAP) + ' (') && /not split by product/.test(sub) && sub.includes(money(split)), sub);
  const trendNote = await txt('#vinsSec-over .vins-take');
  ok('…the trend\'s note says its line is the products, with Sales Dashboard\'s total beside it', trendNote.includes('The products add up to ' + money(split)) && trendNote.includes('Sales Dashboard: ' + money(sdAll)), trendNote);
  ok('…the window is named', /Sales · \w{3} \d+–/.test(await txt('#vinsPane .vins-kpi-main .vins-kpi-l')), await txt('#vinsPane .vins-kpi-main .vins-kpi-l'));
  eq('sparklines, as Sales Dashboard\'s: Sales, Units and Ad spend (Stock has none)', await ev(`[...document.querySelectorAll('#vinsPane .vins-kpi')].map(k => k.querySelector('.vins-kpi-l').textContent.split(' ·')[0] + ':' + !!k.querySelector('.sdx-spark svg path'))`),
    ['Sales:true', 'Units:true', 'Ad spend:true', 'Stock:false']);

  console.log('== What to do now: the action cards ==');
  const kinds = await ev(`[...document.querySelectorAll('#vinsPane .vins-cards [data-vcard]')].map(b => b.dataset.vcard)`);
  eq('six cards, most urgent first: Restock, Ad money wasted, Shrinking, Dead stock, Growing, Add a size', kinds, ['restock', 'waste', 'shrink', 'dead', 'grow', 'size']);
  const cardTxt = await ev(`[...document.querySelectorAll('#vinsPane .vins-card-main')].map(b => b.innerText.replace(/\\s+/g, ' ').trim())`);
  const pct = v => (Math.abs(v) >= 0.1 ? Math.round(v * 100) + '%' : (v * 100).toFixed(1) + '%');
  const redTxt = pct(150 / 280) + ' of ad spend, ' + pct(200 / 5180) + ' of sales';     // Both: Red's $150 of $280 ads, $200 of $5,180 sales
  ok('each with the number behind it', /Restock Sage Green Square Tablecloth 60 x 90 \(Ridhi\) 21 days left, sells 1\.4\/day/.test(cardTxt[0]) && cardTxt[1].includes(redTxt)
    && /340 units, no sale in 30 days/.test(cardTxt[3]) && /Ivory 70 Round/.test(cardTxt[5]), cardTxt.join(' | '));
  ok('…and a one-line takeaway under them', /^6 things to act on, most urgent first\./.test(await txt('#vinsSec-do .vins-do .vins-take')), await txt('#vinsSec-do .vins-do .vins-take'));
  await shot('1-laptop-light', true);
  await shot('1b-laptop-light-top');
  await click('#vinsPane [data-vcard="restock"]');
  eq('a click on Restock filters to it (the filter shows in the bar)…', await txt('#vinsBar .vins-chip'), 'Restock (1) ✕');
  ok('…and jumps to Stock: its title just under the bar', await inView('stock'));
  eq('…the Stock table shows that one product', await ev(`[...document.querySelectorAll('#vinsSec-stock .vins-table tbody tr')].map(r => r.cells[0].textContent)`), ['Sage Green Square Tablecloth 60 x 90 (Ridhi)']);
  await shot('2-laptop-restock-clicked');
  await click('#vinsPane [data-vcard="restock"]');
  ok('a second click puts everything back', !(await ev(`!!document.querySelector('#vinsPane .vins-chip')`)));
  await click('#vinsPane [data-vcard="waste"]');
  eq('Ad money wasted: Colours, on Red', [await inView('colours'), await txt('#vinsBar .vins-chip')], [true, 'Colour: Red ✕']);
  await click('#vinsBar .vins-chip-all');

  console.log('== the charts: numbers on hover, a click filters in place ==');
  await Hm(`document.querySelectorAll('#vinsSec-over .vins-hit')[vinsCtx(VS.D, vinsState()).w.last].setAttribute('data-test', 'win')`);
  await hover('#vinsPane [data-test="win"]');
  const tip = await txt('#vinsTip');
  ok('hover on the last complete week: its figures in a tip', await ev(`!document.getElementById('vinsTip').hidden`) && tip.includes('Sales ' + money(split)), tip);
  ok('…and the crosshair moves there', (await ev(`document.querySelector('#vinsSec-over .vins-xh').getAttribute('visibility')`)) === 'visible');
  await shot('3-laptop-hover-tip');
  const blue = '#vinsSec-colours .vins-bars .vins-bar[data-f="color|Blue"]';
  await box(blue);
  await settle();
  const y0 = await ev(`document.getElementById('vinsSec-colours').getBoundingClientRect().top`);
  await click(blue);
  const y1 = await ev(`document.getElementById('vinsSec-colours').getBoundingClientRect().top`);
  eq('a click on Blue filters everything: the filter in the bar', await txt('#vinsBar .vins-chip'), 'Colour: Blue ✕');
  ok('…in place: the Colours section stays where it was on screen', Math.abs(y1 - y0) <= 4, y0 + ' → ' + y1);
  ok('…and the "In view" figure is Blue\'s ($1,780)', (await ev(`[...document.querySelectorAll('#vinsPane .vins-kpi')].map(k => k.textContent).find(t => /In view/.test(t)) || ''`)).includes('$1,780'));
  await click('#vinsBar .vins-chip-all');
  const sec = {};
  for (const k of ['colours', 'sizes', 'cats', 'products', 'stock', 'table']) {
    sec[k] = await ev(`(() => { const s = document.getElementById('vinsSec-${k}'), b = s.querySelector('.vins-bar'); return { charts: s.querySelectorAll('.vins-chart').length,
      takes: [...s.querySelectorAll('.vins-take')].filter(p => p.textContent.trim()).length, first: b ? b.getAttribute('aria-label') : '' }; })()`);
  }
  ok('every section draws its charts, each section with a takeaway', Object.values(sec).every(v => v.charts >= 1 && v.takes >= 1), JSON.stringify(sec));
  eq('Colours: Blue first, $1,780', sec.colours.first, 'Blue: $1,780');
  eq('Sizes: 60 x 90 first, $2,980', sec.sizes.first, '60 x 90: $2,980');
  eq('Categories: Tablecloth first, $3,780', sec.cats.first, 'Tablecloth: $3,780');
  ok('the colour × size grid marks the size to add (Ivory 70 Round)', await ev(`[...document.querySelectorAll('#vinsSec-sizes .vins-heat tbody tr')].some(r => /Ivory/.test(r.cells[0].textContent) && [...r.cells].some(c => c.classList.contains('add')))`));
  await box('#vinsH-sizes');
  await shot('4-laptop-sizes');
  eq('Period table: the window column\'s Total is the products\' sum', await ev(`(() => { const t = document.querySelector('#vinsSec-table .vins-ptable tr.tot td.win'); return t ? t.textContent : null; })()`), money(split));

  console.log('== long lists: the top 10, then "Show more" ==');
  const rows = () => ev(`document.querySelectorAll('#vinsSec-products .vins-table tbody tr').length`);
  eq('Every product: the top 10, and "Show more (1)"', [await rows(), await txt('#vinsPane [data-vopen="t-products"]')], [10, 'Show more (1)']);
  await click('#vinsPane [data-vopen="t-products"]');
  eq('…a click shows all 11, and "Show less"', [await rows(), await txt('#vinsPane [data-vopen="t-products"]')], [11, 'Show less']);
  await click('#vinsPane [data-vopen="t-products"]');
  eq('…and folds back to 10', await rows(), 10);
  await click('#vinsPane [data-vsort="products|u"]');
  ok('a table heading still sorts (Units, highest first)', /Units ▼/.test(await txt('#vinsSec-products .vins-table thead')) && await ev(`(() => { const u = [...document.querySelectorAll('#vinsSec-products .vins-table tbody tr')].map(r => +r.cells[6].textContent.replace(/,/g, '')); return u.every((v, i) => !i || u[i - 1] >= v); })()`));

  console.log('== the jump row ==');
  await ev('window.scrollTo(0, 0)');
  await click('#vinsPane [data-vjump="table"]');
  ok('Jump to → Period table: its title lands just under the bar', await inView('table'));
  await click('#vinsPane [data-vjump="do"]');
  ok('Jump to → What to do: back up to the top (the first section: the page is at the very top, or its title just under the bar)', await ev('scrollY') < 2 || await inView('do'));

  console.log('== Week vs last year: greyed out, with the reason ==');
  const yoy = await ev(`(() => { const b = document.querySelector('#vinsBar [data-vc="yoy"]'); return { dis: b.disabled, t: b.title }; })()`);
  ok('vs last year is disabled for Week, and its tip says why', yoy.dis && /26 weeks/.test(yoy.t), JSON.stringify(yoy));
  ok('…the reason is on screen too (the Overview\'s subtitle)', /Month or Quarter only \(26 weeks kept\)/.test(await txt('#vinsSub-over')), await txt('#vinsSub-over'));

  console.log('== one brand and both ==');
  await click('#vinsBar [data-vb="SP"]');
  eq('Ridhi: Sales Dashboard\'s Ridhi total', await txt('#vinsPane .vins-kpi-main .vins-kpi-v'), money(sdSum(['SP'], wkFrom, wkTo)));
  await click('#vinsBar [data-vb="CPC"]');
  eq('CPC: its total', await txt('#vinsPane .vins-kpi-main .vins-kpi-v'), money(sdSum(['CPC'], wkFrom, wkTo)));
  ok('…which matches its products exactly', /Matches Sales Dashboard/.test(await txt('#vinsPane .vins-kpi-main .vins-kpi-s')));
  await click('#vinsBar [data-vb="ALL"]');

  console.log('== ✨ Insights: the price before the click, Claude only on a click ==');
  const aiBtn = await txt('#vinsPane [data-vact="ai"]');
  ok('the button shows the price first', /^✨ Ask AI · about \$0\.00\d$/.test(aiBtn), aiBtn);
  ok('nothing was asked of Claude before the click', !LOG.some(x => x.q.route === 'ai:variation_insight'));
  ok('Sellora\'s own points are there without AI (3–6)', await ev(`(() => { const n = document.querySelectorAll('#vinsPane .vins-pts li').length; return n >= 3 && n <= 6; })()`));
  await click('#vinsPane [data-vact="ai"]');
  await until(`/Written by Claude/.test(document.querySelector('#vinsPane .vins-ins-f').textContent)`, 8000, 'Claude\'s points');
  const asks = LOG.filter(x => x.q.route === 'ai:variation_insight');
  ok('one POST to ?route=ai:variation_insight, with the brand and the findings only', asks.length === 1 && asks[0].method === 'POST' && asks[0].body.ai === 'variation_insight' && asks[0].body.brand === 'ALL'
    && Array.isArray(asks[0].body.facts.findings) && asks[0].body.facts.findings.length >= 3 && asks[0].body.idToken === 'tok', JSON.stringify(asks[0] && asks[0].body).slice(0, 300));
  ok('Claude\'s points are shown', /Stand-in Claude/.test(await txt('#vinsPane .vins-pts')));
  ok('…with the month\'s AI spend', /AI used this month: \$1\.25 of \$80/.test(await txt('#vinsPane .vins-ins-f')), await txt('#vinsPane .vins-ins-f'));
  await box('#vinsPane .vins-ins');
  await shot('5-laptop-ai-insights');

  console.log('== Month and Quarter (the monthly orders, the monthly ad reports) ==');
  await Hm('VINS_AD_POLL_MS.fill(150)');
  await click('#vinsBar [data-vg="month"]');
  await until(`window.__H('!!(VINS.mon && VINS.mon.done && VINS.mon.ad.state === "done")')`, 20000, 'the months and their ad reports');
  await sleep(200);
  const lastMonth = (() => { const m = TODAY.slice(0, 7), t = +m.slice(0, 4) * 12 + +m.slice(5, 7) - 2; return Math.floor(t / 12) + '-' + pad(t % 12 + 1); })();
  const mEnd = add(TODAY.slice(0, 7) + '-01', -1);                       // the last day of the last complete month
  const mSd = sdSum(['SP', 'CPC'], lastMonth + '-01', mEnd);
  eq('Month: Sales Dashboard\'s total for the last complete month', await txt('#vinsPane .vins-kpi-main .vins-kpi-v'), money(mSd));
  ok('…the chunk walk was read in 2 calls per brand', LOG.filter(x => x.q.sales === 'chunk').length === 4);
  await click('#vinsBar [data-vc="yoy"]');
  const lySd = sdSum(['SP', 'CPC'], (+lastMonth.slice(0, 4) - 1) + lastMonth.slice(4) + '-01', (+mEnd.slice(0, 4) - 1) + mEnd.slice(4));
  const chg = mSd / lySd - 1, chgTxt = (chg >= 0 ? '+' : '−') + (Math.abs(chg) >= 0.1 ? Math.round(Math.abs(chg) * 100) : (Math.abs(chg) * 100).toFixed(1)) + '%';
  ok('Month vs last year: the change against the same month last year', (await txt('#vinsPane .vins-kpi-main .vins-kpi-c')).startsWith(chgTxt + ' vs last year'), await txt('#vinsPane .vins-kpi-main .vins-kpi-c') + ' (want ' + chgTxt + ')');
  await box('#vinsH-over');
  await shot('6-laptop-month-vs-last-year');
  await click('#vinsBar [data-vg="quarter"]');
  ok('Quarter draws (Sales Dashboard\'s total or the split)', /^\$[\d,]+$/.test(await txt('#vinsPane .vins-kpi-main .vins-kpi-v')), await txt('#vinsPane .vins-kpi-main .vins-kpi-v'));
  await click('#vinsBar [data-vg="week"]');
  eq('back to Week: vs last year falls back to vs previous', await ev(`document.querySelector('#vinsBar [data-vc="prev"]').getAttribute('aria-pressed')`), 'true');

  console.log('== speed: a click redraws in well under a second ==');
  const tDraw = await Hm('(() => { const t = performance.now(); VS.open.x = !VS.open.x; vinsDraw(); return performance.now() - t; })()');
  const tModel = await Hm('(() => { const t = performance.now(); VS.ver++; vinsDraw(); return performance.now() - t; })()');
  console.log(`  (a redraw ${Math.round(tDraw)} ms; with the model rebuilt ${Math.round(tModel)} ms)`);
  ok('a redraw under 300 ms, a rebuild of the model under 1 s', tDraw < 300 && tModel < 1000, tDraw + ' / ' + tModel);

  console.log('== Refresh and Download Excel ==');
  const nWk = LOG.filter(x => x.q.cache === 'weekly').length;
  await click('#vinsBar [data-vact="refresh"]');
  await until(`window.__H('!VINS.busy')`, 10000, 'the refresh');
  ok('Refresh reads the caches again from the backend', LOG.filter(x => x.q.cache === 'weekly').length === nWk + 1);
  ok('…and "Last refreshed" still shows the time', /^Last refreshed \d\d:\d\d$/.test(await txt('#vinsBar .vins-when')), await txt('#vinsBar .vins-when'));
  await click('#vinsBar [data-pkxl="vins"]');
  await sleep(800);
  const xl = fs.readdirSync(OUT).filter(f => /^Sellora_VariationInsights_.*\.xlsx$/.test(f));
  ok('Download Excel writes the workbook (Sellora_VariationInsights_…xlsx)', xl.length >= 1, fs.readdirSync(OUT).join(', '));

  console.log('== laptop dark, phone light and dark ==');
  await theme('dark');
  await ev('window.scrollTo(0, 0)');
  await sleep(300);
  ok('dark: the page behind is Sales Dashboard\'s dark', (await ev('getComputedStyle(document.body).backgroundColor')) === 'rgb(10, 15, 30)', await ev('getComputedStyle(document.body).backgroundColor'));
  await shot('7-laptop-dark', true);
  await shot('7b-laptop-dark-top');
  await theme('light');
  await size(390, 844, true);
  await sleep(400);
  await Hm(`typeof setNavOpen === 'function' && setNavOpen(false, false); const t = document.getElementById('pkToast'); if (t) t.classList.add('hide'); vinsDraw();`);
  await sleep(300);
  ok('phone: no sideways scrolling (the tables scroll in their own box)', await ev('document.documentElement.scrollWidth <= 392'), await ev('document.documentElement.scrollWidth'));
  ok('phone: one column — the cards stack, and so do the charts side by side on a laptop', await ev(`(() => { const one = s => { const c = [...document.querySelectorAll(s)]; return c.length > 1 && c[1].getBoundingClientRect().top > c[0].getBoundingClientRect().bottom - 2; };
    return one('#vinsPane .vins-card') && one('#vinsSec-colours .sdx-split > .vins-chart'); })()`));
  ok('phone: a number box left alone on its row fills the row', await ev(`(() => { const k = [...document.querySelectorAll('#vinsPane .vins-kpi')], l = k[k.length - 1]; return k.length % 2 === 0 || Math.abs(l.getBoundingClientRect().width - l.parentElement.getBoundingClientRect().width) < 2; })()`),
    await ev(`(() => { const k = [...document.querySelectorAll('#vinsPane .vins-kpi')], l = k[k.length - 1]; return k.length + ' boxes; last ' + Math.round(l.getBoundingClientRect().width) + ' of ' + Math.round(l.parentElement.getBoundingClientRect().width) + ' px'; })()`));
  ok('phone: the background stays still (no moving lines or dots)', await ev(`['#paneVins .sdx-lines', '#vinsDots'].every(s => [...document.querySelectorAll(s)].every(e => getComputedStyle(e).display === 'none'))`));
  await shot('8-phone-light', true);
  await ev('window.scrollTo(0, 0)');
  await shot('8b-phone-light-top');
  await theme('dark');
  await shot('9-phone-dark', true);
  await theme('light');
  await size(1366, 900);

  console.log('== this screen saves nothing and changes nothing ==');
  // history/lsync_state: the Listing sync's own record, written by that screen's background run (listing/listing-bf.js), not this one.
  // bsrweeks/…: the BSR daily snapshot's lock and day (listing/bsr-audit.js bsrDailyStart), a background job of the BSR screen that
  // starts 30 s after sign-in in any screen — a run that takes a little longer reaches it; it is not this screen's.
  const others = p => p === 'history/lsync_state' || p.startsWith('bsrweeks/');
  eq('no Firestore write since the screen opened (other than the Listing sync\'s and the BSR daily snapshot\'s own background records)', (await ev('window.__FB.writes')).slice(writes0).filter(p => !others(p)), []);
  const posts = LOG.slice(log0).filter(x => x.method !== 'GET');
  eq('the only POST is the ✨ Ask AI click', posts.map(x => x.q.route), ['ai:variation_insight']);

  console.log('== a source out of date: the stock saved 14 days ago ==');
  const old = Date.now() - 14 * 864e5, oldDay = new Date(old).getDate() + ' ' + MON[new Date(old).getMonth()];
  STOCK['stock/SP'].at.seconds = STOCK['stock/CPC'].at.seconds = Math.floor(old / 1000);
  await reopen();
  ok('an orange dot on Refresh (and its tip says one source is out of date)', await ev(`!!document.querySelector('#vinsBar [data-vact="refresh"] .vins-old-dot')`)
    && /1 source is out of date/.test(await ev(`document.querySelector('#vinsBar [data-vact="refresh"]').title`)));
  eq('…and one short line under it', await txt('#vinsBar .vins-stale'), `Stock is from ${oldDay}, refresh Inventory Age`);
  await click('#vinsBar .vins-stale');
  const li = await ev(`[...document.querySelectorAll('#vinsPop .vins-src li')].map(l => l.className + ':' + l.querySelector('b').textContent)`);
  ok('…full details on a click: Stock marked out of date, with its time and its fix; the rest up to date', li.includes('is-old:Stock') && li.filter(x => x.startsWith('is-old')).length === 1
    && /Stock \d+ \w{3}, \d\d:\d\d · out of date \(over 36 h old\)/.test(await txt('#vinsPop')) && /To fix: refresh Inventory Age\./.test(await txt('#vinsPop')), li.join(' | ') + ' — ' + (await txt('#vinsPop')));
  await shot('11-laptop-stock-out-of-date');
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await sleep(150);
  ok('…Escape closes it', await ev(`document.getElementById('vinsPop').hidden`));
  STOCK['stock/SP'].at.seconds = STOCK['stock/CPC'].at.seconds = Math.floor(Date.now() / 1000) - 3 * 3600;

  console.log('== AI off: the box works without it ==');
  MODE.ai = false;
  await fresh();
  await send('Page.navigate', { url: BASE + '/#vins' });
  await signedIn();
  await loaded();
  await sleep(300);
  ok('no ✨ Ask AI button', !(await ev(`!!document.querySelector('#vinsPane [data-vact="ai"]')`)));
  ok('…Sellora\'s own points, and it says AI is not set up', /AI is not set up/.test(await txt('#vinsPane .vins-ins-f')) && (await ev(`document.querySelectorAll('#vinsPane .vins-pts li').length`)) >= 3,
    (await txt('#vinsPane .vins-ins-f')) + ' | points: ' + (await txt('#vinsPane .vins-pts')));

  console.log('== empty data ==');
  MODE.empty = true;
  await fresh();
  await send('Page.navigate', { url: BASE + '/#vins' });
  await signedIn();
  await loaded();
  ok('no figures: it says so, no headline, the other sections hidden, no crash', /No weekly figures came back/.test(await txt('#vinsPane .vins-why')) && !(await ev(`!!document.querySelector('#vinsPane .vins-kpis')`))
    && (await ev(`[...document.querySelectorAll('#vinsPane .vins-sec')].filter(s => !s.hidden).map(s => s.dataset.sec).join()`)) === 'do', await txt('#vinsPane'));
  await shot('10-empty');

  console.log('== page errors ==');
  eq('no error on the page', errs, []);
})().catch(e => { fail++; console.log('  FAIL ' + (e && e.stack || e)); }).finally(() => {
  if (H) H.stop();
  console.log(`\n${pass} passed, ${fail} failed`);
  setTimeout(() => process.exit(fail ? 1 : 0), 300);
});
