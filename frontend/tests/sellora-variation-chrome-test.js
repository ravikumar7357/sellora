/* OUR OWN TEST: Sales → 1 · Overview → Variation Insights, the command centre (25 Dec 2026), in a real browser (headless Chrome) with real clicks.
 * The page, the stand-in backend and the in-memory Firebase: tests/sellora-variation-harness.js + sellora-variation-fixture.js. Every outside
 * address is blocked: nothing goes to Amazon, Supabase, Firebase, Claude or mail. The server and Chrome start here and stop at the end.
 * What it checks:
 *   the menu and the address · the first figures in under 1 s · at 1240 px with 10% wider fonts the bar is two rows and the menu whole · both stay in
 *   sight while scrolling · one section at a time, no new request, in the address and remembered · every section, both brands · the dates (quick picks,
 *   custom), compared with, change basis, metric · the filters with their counts · the Overview (cards, tiles, sales at
 *   risk, the line, what moved) · the monthly ad reports only on a click · nothing written.
 * The other sections and tools: tests/sellora-variation-sections-chrome-test.js.
 * The states (errors, nothing at all, old sources, no AI, a phone): tests/sellora-variation-states-chrome-test.js.
 * Without Chrome: SKIP, exit 0, except in CI (required there). Screenshots: VINS_SHOTS=<dir>, else <OS temp>/sellora-variation-chrome.
 *   node tests/sellora-variation-chrome-test.js */
'use strict';
const { sleep, sdSum, add, TODAY, YEST, LAST } = require('./sellora-variation-harness.js');
const { startVins, tools, check, usd } = require('./sellora-variation-fixture.js');
const { ok, eq, broke, done } = check();

const FAST = process.env.CI ? 3000 : 1000;
const SECS = ['overview', 'drilldown', 'colour', 'size', 'launch', 'inventory', 'compare', 'matrix', 'weekly'];
const HEADS = ['What to do now.', 'Drill-down.', 'Colour study.', 'Size study.', 'Launch.', 'Inventory & forecast.', 'Compare.', 'Matrix.', 'Weekly.'];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dayTxt = (a, b) => { const p = d => (+d.slice(8)) + ' ' + MON[+d.slice(5, 7) - 1]; return a.slice(0, 4) === b.slice(0, 4) ? p(a) + ' – ' + p(b) + ' ' + b.slice(0, 4) : p(a) + ' ' + a.slice(0, 4) + ' – ' + p(b) + ' ' + b.slice(0, 4); };
const mStart = d => d.slice(0, 7) + '-01', BOTH = ['SP', 'CPC'];
const lmEnd = add(mStart(TODAY), -1), lmFrom = mStart(lmEnd), pmEnd = add(lmFrom, -1), pmFrom = mStart(pmEnd), nd = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5) + 1;

let H = null;
(async () => {
  H = await startVins();
  const { LOG, errs, send, ev, Hm, until, txt, settle, click, shot, size, theme, signedIn, BASE } = H, { drawn, sec, choose, all, say, hash, tiles, still, chip, norm, visit } = tools(H);

  console.log('== the first visit: the menu, the address, the speed ==');
  await size(1240, 900);
  await send('Page.navigate', { url: BASE + '/' });
  await signedIn();
  await theme('light');
  eq('the Overview column: Sales Dashboard, then Variation Insights', await all('#secSales .navcol:first-of-type .nav', 'b => b.id'), ['tabSales', 'tabVins']);
  const log0 = LOG.length;
  const t0 = await Hm(`(async () => { const t = performance.now(); showTab('vins'); while (!document.querySelector('#vinsBody .sdx-kpi-v') && performance.now() - t < 20000) await new Promise(r => setTimeout(r, 10)); return Math.round(performance.now() - t); })()`);
  ok(`the first figures are on screen in under ${FAST / 1000} s (${t0} ms)`, t0 < FAST, t0);
  await drawn(); await still();
  eq('the page title', await txt('#pageTitle'), 'Variation Insights');
  ok('the address: #vins/overview, this month to date against the previous period, at a daily rate', /^#vins\/overview\?/.test(await hash()) && /b=ALL/.test(await hash()) && /p=mtd/.test(await hash()) && /c=prev/.test(await hash()) && /r=day/.test(await hash()), await hash());
  ok('opening the page does not ask Amazon for ad reports', !LOG.some(x => x.q.ads === 'ppcRange'));

  console.log('== 1240 px, fonts 10% wider: two rows, the whole menu, both stay in sight ==');
  await ev(`(() => { const s = document.createElement('style'); s.id = 'wide'; s.textContent = '#paneVins, #paneVins * { letter-spacing: .05em !important }'; document.head.appendChild(s); })()`);
  await sleep(200);
  const wide = await ev(`(() => { const bar = document.getElementById('vinsBar'), rows = [...bar.children], in1 = r => [...r.children].every(c => { const b = c.getBoundingClientRect(), a = r.getBoundingClientRect(); return b.left >= a.left - 1 && b.right <= a.right + 1 && b.top >= a.top - 1 && b.bottom <= a.bottom + 1; });
    const m = document.getElementById('vinsSide'); return { rows: rows.length, h: bar.offsetHeight, one: rows.every(in1), menu: [...m.querySelectorAll('.vins-m')].every(b => { const s = b.querySelector('span'); return s.scrollWidth <= s.clientWidth + 1 && b.getBoundingClientRect().bottom <= innerHeight; }), n: m.querySelectorAll('.vins-m').length, side: document.documentElement.scrollWidth <= innerWidth + 1,
      counts: [...bar.querySelectorAll('.vins-r2 .vins-dt b')].map(b => b.scrollWidth <= b.clientWidth + 1 ? b.textContent : 'CUT ' + b.textContent) }; })()`);
  ok('the bar is two rows, every control inside it', wide.rows === 2 && wide.one && wide.h <= 110, JSON.stringify(wide));
  ok('…every filter shows its whole count', wide.counts.length === 7 && wide.counts.every(c => /^All \(\d+\)$/.test(c)), wide.counts.join(' | '));
  ok('the menu: 9 sections, every name whole, inside the window; no sideways scrolling', wide.n === 9 && wide.menu && wide.side, JSON.stringify(wide));
  await ev('window.scrollTo(0, 700)'); await settle();
  const stick = await ev(`(() => { const top = navT => navT.getBoundingClientRect(), b = top(document.getElementById('vinsBar')), m = top(document.getElementById('vinsSide')); return { y: scrollY, bar: Math.round(b.top), bot: Math.round(b.bottom), menu: Math.round(m.top) }; })()`);
  ok('scrolled down 700 px: the bar is under the top bar, the menu under the bar', stick.y > 300 && stick.bar >= 0 && stick.bar <= 90 && stick.menu >= stick.bot && stick.menu <= stick.bot + 24, JSON.stringify(stick));
  await shot('1-scrolled-wide-fonts');
  await ev(`document.getElementById('wide').remove(); window.scrollTo(0, 0)`); await settle();

  console.log('== the menu: one section at a time, no new request, in the address, remembered ==');
  eq('two groups', await all('#vinsSide .vins-mcap'), ['Sections', 'Tools']);
  const heads = [], cards = [];
  for (const id of ['colour', 'overview']) await sec(id);                    // the monthly orders are read once, for the months side by side
  await until(`window.__H('!!(VINS.mon && VINS.mon.done)')`, 20000, 'the monthly orders');
  const n0 = LOG.length;
  for (const id of SECS) { await sec(id); heads.push(await txt('#vinsH')); cards.push([(await ev(`document.querySelectorAll('#vinsPane .vins-sec').length`)), await txt('#vinsSide [aria-current]'), (await hash()).split('?')[0], (await say()).length > 20].join()); }
  eq('each opens with its headline', heads, HEADS);
  ok('…one section on screen, its pill filled, its address, one sentence', cards.every((c, i) => c.startsWith('1,') && c.includes('#vins/' + SECS[i]) && c.endsWith('true')), cards.join(' | '));
  eq('…and none of the nine switches asked the backend for anything', LOG.slice(n0).filter(x => x.q.cache || x.q.sales || x.q.ads).length, 0);
  ok('the badges: colours, sizes, how many are out', /^Colour study ?\d+$/.test(await txt('[data-v="sec|colour"]')) && /^Size study ?\d+$/.test(await txt('[data-v="sec|size"]')) && /\d+ out$/.test(await txt('[data-v="sec|inventory"]')));
  ok('under the menu: products, parents, when it was read', /^11 child ASINs · \d+ parents · read \d\d:\d\d$/.test(await txt('.vins-read')), await txt('.vins-read'));
  await ev('history.back()'); await sleep(300);
  eq('Back opens the section before', await txt('#vinsH'), 'Matrix.');
  await visit('/#vins');
  eq('a new visit opens the last section again', await txt('#vinsH'), 'Matrix.');
  await visit('/#vins/size?b=SP&p=lm&c=prev&r=total&m=u');
  eq('a link opens its section and its choices', [await txt('#vinsH'), await ev(`[...document.querySelectorAll('#vinsBar [aria-pressed="true"]')].map(b => b.textContent).join('|')`), await txt('#vinsBar .vins-r1 .vins-dd b')], ['Size study.', 'Ridhi|vs previous|Total', 'Units']);

  console.log('== the dates, compared with, change basis, metric ==');
  await visit('/#vins/overview?b=ALL&p=lm&c=prev&r=day&m=s'); await still();
  const now = sdSum(BOTH, lmFrom, lmEnd), was = sdSum(BOTH, pmFrom, pmEnd), nN = nd(lmFrom, lmEnd), nW = nd(pmFrom, pmEnd);
  let T = await tiles();
  eq('Last month: Sales Dashboard\'s own total, the change at a daily rate', [T['Total sales'].v, norm(T['Total sales'].chip)], [usd(now), chip(now / nN, was / nW)]);
  ok('the button names the days and the pick', norm(await txt('.vins-dates')) === dayTxt(lmFrom, lmEnd) + ' · last month', await txt('.vins-dates'));
  await click('#vinsBar [data-v="r|total"]'); await still();
  T = await tiles();
  eq('Change basis Total: the plain totals compared', norm(T['Total sales'].chip), chip(now, was));
  ok('…and the page says so', / · total/.test(await txt('.vins-basis')), await txt('.vins-basis'));
  await click('#vinsBar [data-v="r|day"]');
  await click('#vinsBar .vins-dates');
  eq('the quick picks', await all('#vinsRange .vins-quick button'), ['This month to date', 'Last month', 'Last 7 days', 'Last 14 days', 'Last 30 days', 'Last 90 days', 'This quarter', 'Year to date']);
  await shot('2-dates');
  await click('#vinsRange [data-v="pick|d30"]'); await still();
  T = await tiles();
  const d30 = [add(YEST, -29), YEST], b30 = [add(YEST, -59), add(YEST, -30)];
  eq('Last 30 days against the 30 before', [T['Total sales'].v, norm(T['Total sales'].chip)], [usd(sdSum(BOTH, ...d30)), chip(sdSum(BOTH, ...d30), sdSum(BOTH, ...b30))]);
  ok('…ads per day: spend, ad sales, ACoS known; a cost going up would be red', /^\$/.test(T['Ad spend'].v) && /^\$/.test(T['Ad sales'].v) && /%$/.test(T.ACoS.v) && /%$/.test(T.TACoS.v), JSON.stringify(T['Ad spend']));
  eq('organic = total less ad sales', T['Organic sales'].v, usd(sdSum(BOTH, ...d30) - 30 * 153));
  await click('#vinsBar .vins-dates');
  await ev(`(() => { document.getElementById('vinsFrom').value = '${add(YEST, -9)}'; document.getElementById('vinsTo').value = '${add(YEST, -3)}'; })()`);
  await click('#vinsRange [data-v="datesok"]'); await still();
  eq('custom days', (await tiles())['Total sales'].v, usd(sdSum(BOTH, add(YEST, -9), add(YEST, -3))));
  ok('…kept in the address', (await hash()).includes('p=custom') && (await hash()).includes('from=' + add(YEST, -9)));
  await click('#vinsBar .vins-dates');
  await ev(`(() => { document.getElementById('vinsFrom').value = '${YEST}'; document.getElementById('vinsTo').value = '${add(YEST, -5)}'; })()`);
  await click('#vinsRange [data-v="datesok"]');
  ok('days the wrong way round: it says so and stays open', await ev(`!document.getElementById('vinsRange').hidden && !!document.querySelector('#vinsRange [role="alert"]')`));
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await sleep(120);
  ok('…Escape closes it', await ev(`document.getElementById('vinsRange').hidden`));
  await click('#vinsBar [data-v="c|none"]');
  T = await tiles();
  ok('No comparison: "—" with the reason, never 0', T['Total sales'].chip === '' && /No comparison chosen/.test(T['Total sales'].why), JSON.stringify(T['Total sales']));
  await click('#vinsBar .vins-dates'); await click('#vinsRange [data-v="pick|lm"]');
  await click('#vinsBar [data-v="c|yoy"]');
  await until(`window.__H('!!(VINS.mon && VINS.mon.done)')`, 20000, 'the monthly orders'); await still();
  const ly = d => (+d.slice(0, 4) - 1) + d.slice(4), lyEnd = add(mStart(add(ly(lmFrom), 32)), -1);
  T = await tiles();
  eq('Same period last year: the same month a year before', norm(T['Total sales'].chip), chip(now / nN, sdSum(BOTH, ly(lmFrom), lyEnd) / nd(ly(lmFrom), lyEnd)));
  await click('#vinsBar [data-v="c|prev"]');
  await choose('met', 'o');
  ok('Orders: known for a whole brand; per product it says why not', /^\d/.test((await tiles()).Orders.v) && /What moved.*(per product|orders)/i.test(await txt('#vinsBody > .sdx-card:last-child')), await txt('#vinsBody > .sdx-card:last-child'));
  await choose('met', 'sp'); await sec('colour');
  ok('Ad spend: months with no ad figures are "—" with the reason', await ev(`(() => { const c = [...document.querySelectorAll('#vinsT-colorHeat tbody td.vins-hc .vins-na')]; return c.length > 0 && c.every(x => x.textContent === '—' && x.title.length > 15); })()`));
  ok('…and offers Amazon\'s monthly ad reports, on a click only', !!(await txt('#vinsTop [data-v="admon"]')) && !LOG.some(x => x.q.ads === 'ppcRange'));
  await Hm('VINS_AD_POLL_MS.fill(120)');
  await click('#vinsTop [data-v="admon"]');
  await until(`window.__H('VINS.mon.ad.state === "done"')`, 20000, 'the monthly ad reports');
  ok('…asked once clicked', LOG.some(x => x.q.ads === 'ppcRange'));
  await choose('met', 's');

  console.log('== the filters, one brand and both ==');
  await visit('/#vins/drilldown?b=ALL&p=lm&c=prev&r=day&m=s');
  const names = await all('#vinsBar .vins-r2 .vins-dt');
  eq('seven filters, each with its count', names.map(n => n.replace(/\d+/, 'N')), ['Category', 'Sub-category', 'Launch', 'Parent', 'Colour family', 'Colour', 'Size'].map(n => n + ' · All (N)'));
  await choose('color', 'Blue');
  ok('Colour = Blue: the figures, the address and the other counts follow', (await hash()).includes('color=Blue') && (await txt('#vinsBar [data-vsel="cat"]').then(() => txt('#vinsBar .vins-r2 .vins-dt'))) === 'Category · All (1)', await txt('#vinsBar .vins-r2 .vins-dt'));
  await click('#vinsBar [data-v="reset"]');
  await ev(`(() => { const i = document.getElementById('vinsFind'); i.focus(); i.value = 'nav'; i.dispatchEvent(new Event('input', { bubbles: true })); })()`); await sleep(400);
  eq('Find colour "nav": only Navy Blue\'s products; the box keeps the focus', [await all('#vinsT-drill0 tbody tr:not(.tot) .vins-cut'), await ev(`document.activeElement.id`)], [['Pillow Cover'], 'vinsFind']);
  await click('#vinsBar [data-v="reset"]');
  const total = async b => { await click(`#vinsBar [data-v="b|${b}"]`); return ev(`[...document.querySelectorAll('#vinsT-drill0 tbody tr:not(.tot) .vins-cut')].map(x => x.textContent).join()`); };
  eq('Ridhi alone, CPC alone, both', [await total('SP'), await total('CPC'), await total('ALL')], ['Tablecloth,Napkins', 'Pillow Cover', 'Tablecloth,Pillow Cover,Napkins']);

  console.log('== Overview: cards, tiles, sales at risk, the line, what moved ==');
  await visit('/#vins/overview?b=ALL&p=lm&c=prev&r=day&m=s'); await still();
  ok('action cards: Restock and Dead stock at least, each with its number', (await all('.vins-card-l')).some(x => /Restock/.test(x)) && (await all('.vins-card-l')).some(x => /Dead stock/.test(x)), (await all('.vins-card')).join(' | '));
  eq('eight tiles', Object.keys(await tiles()), ['Total sales', 'Orders', 'Ad sales', 'Ad spend', 'Organic sales', 'Ad units', 'ACoS', 'TACoS']);
  ok('…each with its last 12 months: this period cyan, the one compared with purple', await ev(`(() => { const b = document.querySelector('.vins-kpi[data-k="s"] .vins-mini'), c = s => getComputedStyle(b.querySelector(s)).backgroundColor; return b.children.length === 12 && c('i.now') === 'rgb(6, 182, 212)' && c('i.cmp') === 'rgb(124, 92, 214)'; })()`));
  ok('Sales at risk: the value, the units, the ASINs out, the gaps', /^Sales at risk next 30 days ?\$/.test(await txt('.vins-risk')) && /ASINs? out/.test(await txt('.vins-risk')), await txt('.vins-risk'));
  eq('the line marks this period and the one compared with', await ev(`[document.querySelectorAll('.vins-plot .vins-dot.now').length, document.querySelectorAll('.vins-plot .vins-dot.cmp').length]`), [1, 1]);
  await visit(`/#vins/overview?b=ALL&p=custom&from=${LAST}&to=${add(LAST, 6)}&c=prev&r=day&m=s`);
  await choose('by.moved', 'color');
  ok('What moved in the last week, by colour: Blue up, Ivory down, each with a chip', (await all('.vins-mv.up')).some(x => /^Blue/.test(x)) && (await all('.vins-mv.down')).some(x => /^Ivory/.test(x)) && (await all('.vins-mv')).every(x => /[▲▼]/.test(x)), (await all('.vins-mv')).join(' | '));
  await click('.vins-card-main[data-v="card|restock"]');
  ok('the Restock card opens the stock, only its products; ✕ brings the rest back', (await txt('#vinsH')) === 'Inventory & forecast.' && /Showing only Restock \(\d+\)/.test(await txt('.vins-chips')), await txt('#vinsTop'));
  await click('.vins-chips .vins-chip');
  ok('…', !(await ev(`!!document.querySelector('.vins-chips')`)));

  console.log('== nothing written, no error ==');
  // history/… and bsrweeks/…: the app's own records at sign-in and in the background (tasks, Listing sync, BSR snapshot), not this screen's
  eq('no Firestore write', (await ev('window.__FB.writes')).filter(p => !p.startsWith('history/') && !p.startsWith('bsrweeks/')), []);
  eq('no POST either', LOG.slice(log0).filter(x => x.method !== 'GET').map(x => x.q.route), []);
  eq('no error on the page', errs, []);
})().catch(broke).finally(() => done(H));
