/* OUR OWN TEST (never touched by the sync): "TRY AGAIN" ON EVERY ADVERTISING PAGE (26 Dec 2026), without a browser, over the real files and the made-up
 * accounts of ads-today-test.js and daypart-test.js. The same in a real browser: sellora-ads-retry-chrome-test.js.
 *   KIT       pkUnread (one sentence for each reason), pkUnreadWhy (a cache not written yet and a missing right are no failure), the button once at a time
 *   PAGES     Overview, Placement, Product Performance, Live vs Last Year, Dayparting, PPC History, Deal Calendar, Inventory Guard: a read fails → the reason in
 *             words and "Try again"; the connection is back → pressed, the figures are there and the words gone; "not collected yet" and "no right to it" as before
 *   node tests/ads-retry-test.js */
'use strict';
const fs = require('fs'), path = require('path');
const { app, settle, strip } = require('./ads-today-test.js');
const { CACHE } = require('./sellora-ads-harness.js');
const DP = require('./daypart-test.js');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 900) : '')); } };
const same = (name, a, b) => ok(name, JSON.stringify(a) === JSON.stringify(b), [a, b]);
const NET = 'Sellora could not reach the database — check your internet connection and try again';
const offline = () => Object.assign(new Error('Failed to get document because the client is offline.'), { code: 'unavailable' });
const denied = () => Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' });
const src = f => fs.readFileSync(path.join(__dirname, '..', 'src', 'app', f), 'utf8');
const retries = html => [...String(html).matchAll(/data-pkretry="([\w-]+)"/g)].map(m => m[1]);

// A page whose reads can be cut: net.bad(name) → an error for that cache or document, or nothing. Its lines hold what is added to them, as in a browser.
function cut(o) {
  o = o || {};
  const net = { bad: () => null, asked: [] }, C = app(Object.assign({ files: ['core/save-errors.js'].concat(o.files || []) }, o.app || {}));
  C.window.removeEventListener = () => {};
  const ba = C.baCall, gd = C.getDoc;
  C.baCall = async p => { const n = p.cache || Object.keys(p).map(k => k + ':' + p[k]).join(','); net.asked.push(n); const e = net.bad(n); if (e) throw e; return ba(p); };
  C.getDoc = async r => { net.asked.push(r.path); const e = net.bad(r.path); if (e) throw e; return gd(r); };
  C.getDocs = async c => { const n = (c && c.path) || 'adsActions'; net.asked.push(n); const e = net.bad(n); if (e) throw e; return { docs: [] }; };
  const $ = C.$;
  ['tMsg', 'yoyMsg', 'dMsg', 'yoyPnote', 'yoyTrendNote'].forEach(id => { const el = $(id); let more = ''; Object.defineProperty(el, 'textContent', { get: () => el.words || '', set: v => { el.words = v; more = ''; } }); el.insertAdjacentHTML = (w, h) => { more += h; }; el.all = () => (el.words || '') + more; });
  return Object.assign(C, { net, again: async id => { C.run(`pkTryAgain('${id}')`); await settle(120); } });
}
const down = () => offline();

(async () => {
  console.log('== KIT ==');
  {
    const C = cut();
    same('one reason: said once, for all it kept away', C.run(`pkUnread([{ what: 'the sales', why: 'it took too long — try again' }, { what: 'the ad figures', why: 'it took too long — try again' }, { what: 'the sessions', why: 'it took too long — try again' }])`), 'The sales, the ad figures and the sessions could not be read: it took too long — try again.');
    same('two reasons: a sentence each; one without a reason is left out', C.run(`pkUnread([{ what: 'the sales', why: 'it took too long — try again' }, { what: 'the stock', why: '' }, { what: 'the ad figures', why: 'the backend is busy.' }])`), 'The sales could not be read: it took too long — try again. The ad figures could not be read: the backend is busy.');
    same('nothing: no words', C.run('pkUnread([])'), '');
    C.E = [offline(), new Error('nothing cached for "placement" yet'), denied(), 'permission-denied', 'unavailable', new Error('HTTP 500'), new TypeError('Failed to fetch')];
    same('why: a lost connection in words; a cache not written yet, or a missing right, is no failure', C.run('JSON.stringify(E.map(pkUnreadWhy))'), JSON.stringify([NET, '', '', '', NET, 'HTTP 500', NET]));
    C.run(`var runs = 0, go = null, B = { innerHTML: 'Try again', disabled: false, style: {}, dataset: {} }; pkRetry('x', () => { runs++; return new Promise(r => { go = r; }); }); pkTryAgain('x', B);`); await settle(5);
    same('pressed: "Loading…", and off', [C.run('B.textContent'), C.run('B.disabled')], ['Loading…', true]);
    ok('…drawn again meanwhile: the same', /disabled/.test(C.run(`pkRetryBtn('x', () => { runs++; })`)) && /Loading…/.test(C.run(`pkRetryBtn('x', () => { runs++; })`)));
    C.run(`pkTryAgain('x', B)`); await settle(5);
    same('…pressed twice: read once', C.run('runs'), 1);
    C.run('go()'); await settle(5);
    ok('…over: it can be pressed again', !/disabled/.test(C.run(`pkRetryBtn('x', () => { runs++; })`)));
  }

  console.log('\n== Placement ==');
  {
    const C = cut();
    C.run(`$('panePlc').classList.remove('hide')`);
    C.net.bad = n => (n === 'placement' ? new TypeError('Failed to fetch') : null);
    await C.run('ensurePlc()'); await settle(60);
    ok('the nightly spend could not be read: why, never "not collected yet"', new RegExp(NET).test(strip(C.els.plcChart.innerHTML)) && !/not collected/.test(C.els.plcChart.innerHTML) && retries(C.els.plcChart.innerHTML)[0] === 'plc', C.els.plcChart.innerHTML);
    ok('…and it is said over the table too, where it is seen', /The nightly spend by placement could not be read: Sellora could not reach/.test(strip(C.els.plcMsg.innerHTML)) && retries(C.els.plcMsg.innerHTML).includes('plc'), strip(C.els.plcMsg.innerHTML));
    C.net.bad = () => null; C.net.asked.length = 0;
    await C.again('plc');
    ok('Try again: read, the words are gone', C.net.asked.includes('placement') && !/could not/i.test(strip(C.els.plcMsg.innerHTML)) && !retries(C.els.plcChart.innerHTML).length, [C.net.asked, strip(C.els.plcMsg.innerHTML)]);
  }
  {
    const C = cut();
    C.run(`$('panePlc').classList.remove('hide')`);
    C.net.bad = n => (n === 'placement' ? new Error('nothing cached for "placement" yet') : null);
    await C.run('ensurePlc()'); await settle(60);
    ok('really not collected yet: the words of before', /has not collected placement data yet/.test(C.els.plcChart.innerHTML) && !retries(C.els.plcChart.innerHTML).length && !retries(C.els.plcMsg.innerHTML).length, C.els.plcChart.innerHTML);
  }
  {
    const C = cut();
    C.run(`$('panePlc').classList.remove('hide')`);
    C.net.bad = n => (/^plc/.test(n) ? new Error('Script timed out') : null);
    await C.run('ensurePlc()'); await settle(60);
    const t = C.els.plxTable.innerHTML;
    ok('the 7-day placement reports could not be read: the decisions say so, with "Try again"', /Could not load the placement decisions Amazon's 7-day placement reports.* could not be read: Script timed out\. Try again/.test(strip(t)) && !/once the Ads backend sends/.test(t), strip(t).slice(-300));
    ok('…and nothing says that an admin has to switch them on', !/admin switches on/.test(C.els.plcMsg.innerHTML), strip(C.els.plcMsg.innerHTML));
    C.net.bad = () => null;
    await C.again('plc');
    ok('Try again: the decisions are there', C.run('PLX_LAST.settled') && !/could not/i.test(strip(C.els.plcMsg.innerHTML)), strip(C.els.plcMsg.innerHTML));
  }

  console.log('\n== Overview ==');
  {
    const C = cut();
    C.run(`$('paneTrends').classList.remove('hide'); `);
    C.net.bad = down;
    await C.run('ensureTrends()'); await settle(100);
    const say = C.els.tMsg.all();
    ok('nothing could be read: what, why, once, and "Try again"', /could not be read: Sellora could not reach/.test(say) && say.split(NET).length === 2 && retries(say)[0] === 'trends' && !/Nothing new from/.test(say) && C.els.tMsg.className === 'err', say);
    ok('…and it does not say that it shows what was stored', !/[Ss]howing what was stored/.test(say) && /[Tt]he figures stored before, .*could not be read/.test(say), say);
    C.net.bad = () => null; C.net.asked.length = 0;
    await C.again('trends');
    ok('Try again: the stored figures and last night\'s are read at once, not after ten minutes', C.net.asked.includes('audit/trends') && C.net.asked.includes('daily') && !/could not/.test(C.els.tMsg.all()) && !retries(C.els.tMsg.all()).length, [C.net.asked, C.els.tMsg.all()]);
    C.net.bad = n => (n === 'ads' ? new Error('Script timed out') : null);
    await C.run('tNightlyShow()'); await settle(60);
    ok('only the ad figures failed: only they are named', /The ad figures could not be read: Script timed out\./.test(C.els.tMsg.all()) && retries(C.els.tMsg.all()).length === 1, C.els.tMsg.all());
    C.net.bad = n => (n === 'matchAds' ? new Error('Script timed out') : null);
    await C.run('tNightlyShow()'); await settle(60);
    ok('Amazon\'s own totals failed: said, and never "Up to date"', /Amazon's own totals could not be read: Script timed out\./.test(C.els.tMsg.all()) && !/Up to date/.test(C.els.tMsg.all()) && retries(C.els.tMsg.all()).length === 1, C.els.tMsg.all());
    C.net.bad = n => (n === 'ads' ? new Error('Script timed out') : null);
    await C.run('tNightlyShow()'); await settle(60);
    same('(Budgets still finds its own part)', C.run(`T_NIGHT_ERR.find(x => /^ad figures/.test(x))`), 'ad figures: Script timed out');
  }

  {
    const C = cut();
    C.run(`$('paneTrends').classList.remove('hide'); tNightly = async () => { TREND.d.SP = { '2026-12-25': new Array(T_LEN).fill(1) }; TREND.at = 'now'; T_NIGHT_ERR = []; T_NIGHT_BAD = []; T_NIGHT_RUN = Date.now(); return 'last night'; };`);
    C.net.bad = n => (n === 'audit/trends' ? offline() : null);
    await C.run('ensureTrends()'); await settle(100);
    const say = () => C.els.tMsg.all();
    ok('only the stored figures failed, last night\'s came in: still said, with "Try again"', /^Brought in nightly run/.test(say()) && /The figures stored before could not be read: Sellora could not reach/.test(say()) && retries(say())[0] === 'trends' && C.els.tMsg.className === 'err', say());
    C.net.bad = () => null; C.net.asked.length = 0;
    await C.again('trends');
    ok('…Try again: read, and nothing is said of it any more', C.net.asked.includes('audit/trends') && !/could not/.test(say()) && !retries(say()).length, [C.net.asked, say()]);
  }

  {
    // another page ran last night's figures a moment ago, and not all of it could be read
    const C = cut();
    C.run(`$('paneTrends').classList.remove('hide'); T_STORE_ERR = 'it took too long — try again'; T_NIGHT_RUN = Date.now(); T_SEEN = T_VISIT = sdToday();`);
    await C.run('ensureTrends()'); await settle(100);
    ok('another page read it a moment ago, and a part failed: said here too', /could not be read: it took too long/.test(C.els.tMsg.all()) && retries(C.els.tMsg.all())[0] === 'trends', C.els.tMsg.all());
  }

  console.log('\n== Product Performance ==');
  {
    const C = cut();
    C.run(`$('panePpcn').classList.remove('hide'); pxRender = () => {}; pxImages = pxCatFill = pxAmzFill = () => {}; TAB_NOW = 'ppcn'; W_BUSY = false;`);
    C.net.bad = n => (['adsAsin', 'sessions', 'v2_adsAsin'].includes(n) ? new TypeError('Failed to fetch') : null);
    await C.run('ensurePpcn()'); await settle(100);
    let w = C.run('pxUnreadHtml()');
    ok('last night\'s ad figures and sessions, and the ad units: named with the reason, and "Try again"', /^The ad figures, the sessions and the units sold by ads could not be read: Sellora could not reach/.test(strip(w)) && retries(w)[0] === 'ppcn', w);
    C.net.bad = () => null; C.net.asked.length = 0;
    await C.again('ppcn');
    ok('Try again: asked for at once, and nothing is said any more', ['adsAsin', 'sessions', 'v2_adsAsin'].every(n => C.net.asked.includes(n)) && C.run('pxUnreadHtml()') === '', [C.net.asked, C.run('pxUnreadHtml()')]);
    C.run(`W_UNREAD = 'The saved weekly figures did not load, so older ad spend and sessions are missing here. Nothing was saved over them. Reload the page to try again.'; W_UNREAD_WHY = 'it took too long — try again';`);
    w = strip(C.run('pxUnreadHtml()'));
    ok('the weekly store: its words, the reason and the button in place of "Reload the page"', /Nothing was saved over them\. The reason: it took too long — try again\. Try again$/.test(w) && !/Reload the page/.test(w), w);
    C.net.asked.length = 0;
    await C.again('ppcn');
    ok('…and it is read again', C.net.asked.includes('audit/weekly') && C.run('W_UNREAD') === '', C.net.asked);
    C.net.bad = n => (n === 'sessions' ? new Error('nothing cached for "sessions" yet') : null);
    C.run('W_NIGHT_RUN = 0; PXN.run = 0;'); await C.run('ensurePpcn()'); await settle(60);
    same('a cache that is not written yet is no failure', C.run('pxUnreadHtml()'), '');
  }

  console.log('\n== Live vs Last Year ==');
  {
    const C = cut({ files: ['sales/live-yoy.js'], app: { vals: { yoyMode: 'weekday', yoyDay: '', yoyFrom: '', yoyTo: '' } } });
    C.run(`$('paneYoy').classList.remove('hide'); yoyRender = () => {}; yoyRenderRange = () => {};`);
    C.net.bad = () => new TypeError('Failed to fetch');
    await C.run('yoyLoad()'); await settle(60);
    let t = C.els.yoyMsg.all();
    ok('both brands failed: one sentence, the reason once, and "Try again"', /^Ridhi's figures and CPC's figures could not be read: /.test(t) && t.split(NET).length === 2 && retries(t)[0] === 'yoy', t);
    C.net.bad = n => (/live:range/.test(n) ? null : null);
    const ba = C.baCall; C.baCall = async p => { C.net.asked.push(Object.values(p).join(',')); return p.live ? { ok: true } : ba(p); };
    C.net.asked.length = 0;
    await C.again('yoy');
    ok('Try again: asked for again, and the words are gone', C.net.asked.length >= 2 && !C.els.yoyMsg.all(), [C.net.asked, C.els.yoyMsg.all()]);
    // the run day by day, asked for again with other dates
    C.els.yoyFrom.value = '2026-12-01'; C.els.yoyTo.value = '2026-12-20';
    C.baCall = async () => { throw new Error('Script timed out'); };
    await C.run('yoyLoadRange(false)'); await settle(20);
    ok('other dates, and the run could not be read: said', /figures day by day could not be read: Script timed out\./.test(C.els.yoyMsg.all()) && retries(C.els.yoyMsg.all())[0] === 'yoy', C.els.yoyMsg.all());
    C.baCall = async () => ({ ok: true, dates: [], lyDates: [] });
    await C.again('yoy');
    same('…Try again: read, and the words are gone', C.els.yoyMsg.all(), '');
    C.run(`yoyMsg('Something else is wrong.', true)`); await C.run('yoyLoadRange(false)'); await settle(20);
    same('…another line is left as it is', C.els.yoyMsg.all(), 'Something else is wrong.');
    // two runs at the same time: only the newest speaks
    C.run(`yoyMsg('')`);
    C.baCall = () => (C.run('YOY_R_RUN') === first ? new Promise((r, x) => { late.push(x); }) : Promise.resolve({ ok: true, dates: [], lyDates: [] }));
    const late = [], first = C.run('YOY_R_RUN') + 1;
    C.run('yoyLoadRange(false)'); C.run('yoyLoadRange(false)'); await settle(10);
    late.forEach(x => x(new Error('Script timed out'))); await settle(10);
    same('an older run that fails after a newer one came in says nothing', [late.length, C.els.yoyMsg.all()], [2, '']);
    // a run that Refresh started, and other dates picked while it is on its way: the newer one counts, for the words and for the table
    let slow = true; const later = [];
    C.baCall = p => (p.live === 'range' && slow ? new Promise((r, x) => { later.push([r, x]); }) : Promise.resolve({ ok: true, dates: [p.from || ''], lyDates: [] }));
    C.run('YOY_BUSY = false; YOY_PD = null; yoyLoad()'); await settle(20);
    slow = false; C.els.yoyFrom.value = '2026-12-05';
    await C.run('yoyLoadRange(false)'); await settle(20);
    later[0][1](new Error('Script timed out')); later[1][0]({ ok: true, dates: ['old'], lyDates: [] }); await settle(40);
    same('…the older one fails or comes in later: no words, and the table keeps the newer dates', [C.els.yoyMsg.all(), C.run('JSON.stringify(Object.values(YOY_R).map(r => r.dates[0]))')], ['', '["2026-12-05","2026-12-05"]']);
    // one brand is missing, and wrong dates are picked and put right: the missing brand is still said
    C.baCall = async p => { if (p.live === 'yoy' && p.brand === 'CPC') throw new Error('Script timed out'); return { ok: true, dates: [], lyDates: [] }; };
    await C.run('yoyLoad()'); await settle(40);
    const missing = C.els.yoyMsg.all();
    C.els.yoyFrom.value = '2026-12-25'; await C.run('yoyLoadRange(false)');
    ok('dates the wrong way round: said', /^Pick a From date/.test(C.els.yoyMsg.all()), C.els.yoyMsg.all());
    C.els.yoyFrom.value = '2026-12-01'; await C.run('yoyLoadRange(false)'); await settle(20);
    ok('…put right: the brand that is missing is said again, with "Try again"', /^CPC's figures could not be read: Script timed out\./.test(missing) && C.els.yoyMsg.all() === missing && retries(missing)[0] === 'yoy', [missing, C.els.yoyMsg.all()]);
    // by product: one that fails is not asked for again by its own redraw
    let asks = 0;
    C.window.ProdReport = { render() {} };
    C.baCall = async () => { asks++; throw new Error('Script timed out'); };
    C.run(`YOY_PERIOD = 'products'; YOY_PROD = null; YOY_PROD_AT = 0; yoyRenderProducts();`); await settle(150);
    ok('By product: read once, then why and "Try again"', asks === 1 && /The report could not be read: Script timed out\./.test(C.els.yoyProd.innerHTML) && retries(C.els.yoyProd.innerHTML)[0] === 'yoy-prod', [asks, C.els.yoyProd.innerHTML]);
    C.baCall = async () => { asks++; return { ok: true, at: '1' }; };
    await C.again('yoy-prod');
    ok('…Try again reads it at once', asks === 2 && C.run('YOY_PROD_ERR') === '', asks);
    C.run(`YOY_PERIOD = 'day'`);
    C.baCall = async () => { throw new Error('Script timed out'); };
    C.run('YOY_HIST = null; YOY_HIST_AT = 0;'); await C.run('yoyLoadHist(true)'); C.run(`yoyHistNote('yoyPnote', 'The history')`);
    t = C.els.yoyPnote.all();
    ok('the history of the periods: the same', /^The history could not be read: Script timed out\./.test(t) && retries(t)[0] === 'yoy-hist', t);
    C.baCall = async () => ({ ok: true, d: {} });
    await C.again('yoy-hist');
    same('…read at once, not after ten minutes', C.run('YOY_HIST_ERR'), '');
  }

  console.log('\n== PPC History ==');
  {
    const C = cut();
    C.run(`$('panePpch').classList.remove('hide')`);
    C.net.bad = n => (n === 'adsActions' ? offline() : null);
    await C.run('ensurePpch()'); await settle(60);
    const msg = () => C.els.ppchMsg.innerHTML, tb = () => C.run('ppchEmpty(8, false, 0)');
    ok('the connection: not "needs its database rule"', !/database rule/.test(msg()), strip(msg()));
    ok('…the empty table says why, with "Try again", never "Nothing in this browser\'s copy"', /Could not load the changes/.test(strip(tb())) && !/browser's copy/.test(tb()) && retries(tb())[0] === 'ppch', strip(tb()));
    C.run(`ppchDataLine(3)`);
    ok('…with changes kept in this browser: the line over them says so', /The shared record could not be read: Sellora could not reach.*Below is what this browser has kept\. Try again/.test(strip(msg())) && retries(msg())[0] === 'ppch', strip(msg()));
    C.net.bad = () => null;
    await C.again('ppch');
    ok('Try again: read, not kept for a minute', /Shared: everyone/.test(strip(msg())) && !retries(msg()).length && /^No changes in the last/.test(strip(tb())), [strip(msg()).slice(0, 200), strip(tb())]);
    C.net.bad = n => (n === 'adsActions' ? denied() : null);
    C.run('PPCH.at = 0'); await C.run('ensurePpch()'); await settle(60);
    ok('the rule says no: the words of before, and no button', /needs its database rule/.test(msg()) && !retries(msg()).length && /needs its database rule/.test(tb()), strip(msg()));
  }

  console.log('\n== Deal Calendar ==');
  {
    const store = { 'dealrows/0': { r: [] }, 'dealrows/1': { r: [] } };
    const C = cut({ files: ['ads/deal-calendar.js'], app: { store: Object.assign(store, { 'audit/deals': { at: '2026-12-20', entries: [{ asin: 'B0RUNNER01' }], events: {}, plan: {} } }), globals: { H_UNREAD: {}, H_AGAIN: false, hLost: b => !!C.run(`H_UNREAD['${b}'] && !(HEALTH['${b}'] && HEALTH['${b}'].at)`), BSR_UNREAD: {}, D_PLAN: {}, D_HDA: [], D_HDA_MIN: 30, D_IMG: {}, renderDealsAny() {}, loadParentNames: async () => {}, loadHealthCache: async () => {}, loadBsrCache: async () => {}, BSR_LOADED: true, PNAME_LOADED: true } } });
    C.net.bad = n => (n === 'audit/deals' ? offline() : null);
    await C.run('ensureDeals()'); await settle(60);
    const t = C.els.dMsg.all();
    ok('the saved deals could not be read: why, that nothing can be saved meanwhile, and "Try again"', /^The saved deals could not be read: .*try again\. Nothing can be saved here until they are\./.test(t) && retries(t)[0] === 'deals' && C.els.dMsg.className === 'err', t);
    C.net.bad = () => null;
    await C.again('deals');
    ok('Try again: the deals are there, the words are gone', C.run('D_ENTRIES.length') === 1 && !C.els.dMsg.all(), C.els.dMsg.all());
    // the deals came, a part of the recommendations did not
    store['audit/deals'].chunks = 2;
    C.net.bad = n => (n === 'dealrows/1' ? offline() : null);
    C.run('D_ENTRIES = []; DEALS.at = ""; DEALS.recs = [];'); await C.run('ensureDeals()'); await settle(60);
    ok('a part of the recommendations failed: said, nothing can be saved', /^The saved deals could not be read: .*Nothing can be saved here until they are\./.test(C.els.dMsg.all()), C.els.dMsg.all());
    C.net.bad = () => null; C.net.asked.length = 0;
    await C.again('deals');
    ok('…Try again reads all of it again', C.net.asked.includes('dealrows/1') && !C.els.dMsg.all(), [C.net.asked, C.els.dMsg.all()]);
    // the lists behind its rows
    C.run(`var HWAS = HEALTH.SP; HEALTH.SP = null; H_UNREAD.SP = Object.assign(new Error('x'), { code: 'unavailable' }); BSR_UNREAD.SP = H_UNREAD.SP; dSayUnread();`);
    ok('Listing Health or the BSR snapshot failed: said here too', /^The products of Listing Health and the BSR snapshot could not be read: Sellora could not reach/.test(C.els.dMsg.all()), C.els.dMsg.all());
    C.run('H_LOADED = true; BSR_LOADED = true; pkReadAgain();');
    same('…and both are asked for again', C.run('[H_LOADED, BSR_LOADED].join()'), 'false,false');
    C.run('HEALTH.SP = Object.assign(HWAS, { at: new Date() }); delete BSR_UNREAD.SP; H_LOADED = true; BSR_LOADED = true; pkReadAgain();');
    ok('…a refresh of Listing Health has filled it since: nothing is said, and it is not read over that', C.run('pkListsBad().length === 0 && H_LOADED === true'));
    C.run('delete H_UNREAD.SP;');
    C.net.bad = n => (n === 'audit/deals' ? denied() : null);
    C.run('D_ENTRIES = []; DEALS.at = ""; DEALS.recs = [];'); await C.run('ensureDeals()'); await settle(60);
    same('a person who may not read them: nothing is said, as before', C.els.dMsg.all(), '');
  }

  console.log('\n== Dayparting ==');
  {
    const C = DP.app();
    C.run(src('core/save-errors.js'));
    C.run(`$('paneDaypart').classList.remove('hide'); DPX.loaded = false; DPX.where = '';`);
    const bad = { e: offline() };
    C.getDocs = async c => { if (bad.e) throw bad.e; return { docs: [] }; };
    await C.run('ensureDaypart()'); await settle(60);
    const line = () => C.els.dpDataLine.innerHTML, main = () => C.els.dpMain.innerHTML;
    ok('the connection: said as that; what is saved meanwhile stays here; "Try again"', /^Could not load the hourly uploads and the schedules Sellora could not reach.*What you save meanwhile stays .* only\. Try again/.test(strip(main())) && retries(main())[0] === 'daypart', strip(main()));
    ok('…never "Connect hourly data", nor the database\'s rules', !/Connect hourly data/.test(main()) && !/database rules/.test(line()) && /could not be read: Sellora/.test(strip(line())), [strip(main()), strip(line())]);
    bad.e = null;
    C.run(`pkTryAgain('daypart')`); await settle(120);
    ok('Try again: read, the shared copy is in use', C.run('DPX.where') === 'fs' && !retries(main()).length && !/could not be read/.test(line()) && /Connect hourly data/.test(main()), [C.run('DPX.where'), strip(line())]);
    // hours set while the shared schedule could not be read, then "Try again": they are laid over it, and a save keeps every hour of the shared one
    bad.e = offline(); C.run(`DPX.loaded = false; DPX.brand = 'SP'; DPX.draft = null;`);
    await C.run('ensureDaypart()'); await settle(60);
    C.run(`dpSetCell(0, 5, 'P'); dpSetCell(1, 9, 20);`);
    bad.e = null;
    C.getDocs = async c => ({ docs: c.c === 'adsDaypart' ? [{ data: () => ({ brand: 'SP', cells: { '1|9': -10, '2|3': 'P', '2|4': 15 }, cids: ['7'], mode: 'review', status: 'saved', trail: [] }) }] : [] });
    C.run(`pkTryAgain('daypart')`); await settle(120);
    same('hours set before the schedule could be read: over the shared one, not in its place', JSON.parse(C.run('JSON.stringify([DPX.draft.cells, DPX.draft.cids])')), [{ '1|9': 20, '2|3': 'P', '2|4': 15, '0|5': 'P' }, ['7']]);
    C.run(`dpSetCell(2, 3, '');`); C.run('dpDraftOn()');
    ok('…an hour taken off stays off', !C.run(`'2|3' in DPX.draft.cells`));
    // the campaigns: only the ticks set or taken off, over the shared list; "all of them" stays all of them
    const rows = JSON.stringify(DP.sample(() => [10, 5, 1, 2])), cidsAfter = (from, mine, shared) => C.run(`DPX.hourly.SP = { key: 'SP', brand: 'SP', rows: [] }; DPX.sched.SP = { cells: {}, cids: ${JSON.stringify(shared)}, trail: [] };
      DPX.draft = { brand: 'SP', cells: {}, cids: ${JSON.stringify(mine)}, from: { cells: {}, cids: ${JSON.stringify(from)} }, all: ['1', '2'] }; dpDraftOn(); JSON.stringify(DPX.draft.cids)`);
    same('one campaign unticked while only two were known: the shared list loses that one alone', cidsAfter(null, ['1'], ['1', '2', '3', '4']), '["1","3","4"]');
    same('…no tick touched: the shared list as it is', cidsAfter(null, null, ['3']), '["3"]');
    same('…all of them, and no tick touched: still all', cidsAfter(null, null, null), 'null');
    same('…one ticked on: added', cidsAfter(['1'], ['1', '2'], ['1', '9']), '["1","9","2"]');
    // an upload picked while the shared one was still being read is laid into what was read, not into nothing
    C.run(`DPX.draft = null; DPX.where = 'fs'; DPX.hourly = {}; var ROWS = ${rows}, SAVED = null; dpSaveHourly = async (b, r) => { SAVED = r; }; DPX.brand = 'SP';
      var DPX_GO; DPX.loading = new Promise(r => { DPX_GO = r; }).then(() => { DPX.hourly.SP = { key: 'SP', brand: 'SP', rows: ROWS }; DPX.loading = null; });
      DPX.up = { brand: 'SP', file: 'x', res: { ok: true, rows: [Object.assign({}, ROWS[0], { d: '2027-01-01' })], from: '', to: '', merge: { rows: [1] } } }; $('dpUpBody').querySelector = () => null; dpUpSave();`);
    await settle(10);
    ok('an upload saved while the shared one is being read waits for it', C.run('SAVED === null'));
    C.run('DPX_GO()'); await settle(30);
    same('…and keeps every hour that was there', [C.run('SAVED.length'), C.run('SAVED.some(r => r.d === "2027-01-01")')], [C.run('ROWS.length') + 1, true]);
    C.run('DPX.draft = null; DPX.sched = {}; DPX.hourly = {}; DPX.up = null;');
    C.getDocs = async c => { if (bad.e) throw bad.e; return { docs: [] }; };
    bad.e = denied(); C.run('DPX.loaded = false');
    await C.run('ensureDaypart()'); await settle(60);
    ok('the rules say no: the words of before', /needs its database rules/.test(line()) && !retries(line() + main()).length && !/Could not load/.test(main()), strip(line()));
  }

  console.log('\n== Inventory Guard ==');
  {
    const C = cut({ files: ['sales/sales-insight.js', 'ads/deal-calendar.js'], app: { store: { 'stock/SP': { m: { 'RUN-01': 0 }, a: { 'RUN-01': 'B0RUNNER01' }, rsv: { 'RUN-01': [0, 0] }, at: new Date().toISOString() }, 'stock/CPC': { m: {}, rsv: {}, at: new Date().toISOString() }, 'audit/deals': { events: { X: { start: '2026-12-27', end: '2026-12-28' } } } },
      globals: { D_PLAN: {}, D_HDA: [], D_HDA_MIN: 30, D_IMG: {}, AGE: { SP: { rows: [] }, CPC: { rows: [] } }, viCan: () => true, dashLoadAds: async () => {} } } });
    C.stockSnap = async b => C.getDoc({ path: 'stock/' + b });
    C.run(`$('paneInvguard').classList.remove('hide'); $('igBrand').value = 'SP'; IG.brand = 'SP'; IG.demoAsked = true;`);
    const main = () => C.els.igMain.innerHTML, open = async () => { C.run('ensureInvGuard()'); await C.run('IG.loading'); await settle(80); };
    C.net.bad = n => (n === 'audit/deals' || n === 'adsAsinDay' ? offline() : null);
    await open();
    ok('parts could not be read: named over the lists, with the reason and "Try again"; the lists are there', /The ad figures and the Deal Calendar could not be read: Sellora could not reach.*The lists below are made without it\. Try again/.test(strip(main())) && retries(main())[0] === 'invguard' && /ig-boxes/.test(main()), strip(main()).slice(0, 500));
    C.net.bad = () => null; C.net.asked.length = 0;
    await C.again('invguard');
    ok('Try again: those are read, and nothing is said any more', C.net.asked.includes('audit/deals') && C.net.asked.includes('adsAsinDay') && !retries(main()).length && C.run('IG.loaded') === true, [C.net.asked, strip(main()).slice(0, 300)]);
    // opened again without "Try again": what could not be read is asked for by itself
    C.run(`$('paneInvguard').classList.remove('hide'); VI.data = null; IG.loaded = false;`);
    C.net.bad = n => (n === 'stock/SP' ? offline() : null);
    await open();
    C.net.bad = () => null; C.net.asked.length = 0;
    await open();
    ok('the connection is back and the page is opened again: the stock is read, no button needed', C.net.asked.includes('stock/SP') && !retries(main()).length, [C.net.asked, strip(main()).slice(0, 200)]);
    C.net.asked.length = 0; await open();
    ok('…and not once more when all of it is there', !C.net.asked.includes('stock/SP') && !C.net.asked.includes('audit/deals'), C.net.asked);
    // a refresh has put the stock there since (the Forecast's foRsPut, Listing Health's refresh): it counts, and nothing older is read over it
    C.run(`VI.data = null; IG.loaded = false;`);
    C.net.bad = n => (n === 'stock/SP' ? offline() : null);
    await open();
    C.net.bad = () => null; C.net.asked.length = 0;
    C.run(`VI.data.days = 'as it was'; VI.data.stock.SP = { m: { 'RUN-01': 77 }, in: null, rsv: null, at: new Date().toISOString(), skuOf: { B0RUNNER01: ['RUN-01'] } }; renderInvGuard();`);
    ok('the stock came by a refresh: it is no longer said to be missing', !/The stock could not be read|Could not load the stock/.test(strip(main())) && /ig-boxes/.test(main()), strip(main()).slice(0, 300));
    await open();
    same('…and the next opening leaves it, and the days, as they are', [C.run(`VI.data.stock.SP.m['RUN-01']`), C.run('VI.data.days'), C.net.asked.includes('stock/SP')], [77, 'as it was', false]);
    C.run(`VI.data = null; IG.loaded = false;`);
    C.net.bad = n => (n === 'stock/CPC' ? offline() : null);
    await open();
    C.net.bad = () => null; C.net.asked.length = 0;
    C.run(`VI.data.stock.SP.m['RUN-01'] = 55; IG.loaded = false;`);
    await open();
    same('only the brand that is missing is read again', [C.run(`VI.data.stock.SP.m['RUN-01']`), C.run('!!VI.data.stock.CPC'), C.net.asked.filter(x => /^stock/.test(x)), C.run(`viStockLost('CPC')`)], [55, true, ['stock/CPC'], false]);
    C.run('VI.data = null; IG.loaded = false;'); await open();
    // the ad reports: their load keeps a failure to itself
    C.run(`IG.loaded = false; ST.loaded = false; ST.extra = false;`);
    C.net.bad = n => (['srchTerm', 'targeting', 'adGroup', 'adEntities'].includes(n) ? offline() : null);
    await open();
    ok('the ad reports could not be read: said, never only "0 products"', /The ad reports could not be read: Sellora could not reach/.test(strip(main())) && retries(main())[0] === 'invguard' && C.run('IG.loaded') === false, strip(main()).slice(0, 400));
    ok('…read aloud once, not again at every filter', !/role="alert"/.test(C.run('igUnreadHtml()')));
    C.net.bad = () => null; C.net.asked.length = 0;
    await C.again('invguard');
    ok('…Try again reads them', C.net.asked.includes('srchTerm') && !retries(main()).length, [C.net.asked, strip(main()).slice(0, 300)]);
    // the other brand's stock alone
    C.run('VI.data = null; IG.loaded = false;');
    C.net.bad = n => (n === 'stock/CPC' ? offline() : null);
    await open();
    ok('the other brand\'s stock failed: nothing is said about this one', !/The stock could not be read/.test(strip(main())) && /ig-boxes/.test(main()), strip(main()).slice(0, 300));
    C.run(`IG.brand = 'CPC'; renderInvGuard();`);
    ok('…on that brand it is', /Could not load the stock|The stock could not be read/.test(strip(main())) && retries(main())[0] === 'invguard', strip(main()).slice(0, 300));
    C.run(`IG.brand = 'ALL'; renderInvGuard();`);
    ok('…on both brands together: which one it is, and its own part says so too', /The stock of (CPC|Cotton Print Club) could not be read: Sellora/.test(strip(main())) && /Could not load the stock/.test(strip(main())) && !/No stock is saved/.test(main()), strip(main()).slice(0, 300));
    C.run(`IG.brand = 'ALL'; VI.data = null; IG.loaded = false;`);
    C.net.bad = n => (/^stock\//.test(n) ? offline() : null);
    await open();
    ok('…and both failed: one card', /^Could not load the stock Sellora could not reach.*Try again$/.test(strip(main())), strip(main()).slice(0, 300));
    C.run(`IG.brand = 'SP'; VI.data = null; IG.loaded = false;`);
    C.net.bad = n => (/^stock\//.test(n) ? offline() : null);
    await open();
    ok('the stock itself: "Could not load the stock", never "No stock is saved"', /^Could not load the stock Sellora could not reach.*Try again$/.test(strip(main())) && !/No stock is saved/.test(main()), strip(main()).slice(0, 300));
    C.net.bad = () => null;
    await C.again('invguard');
    ok('…Try again: the lists', /ig-boxes/.test(main()) && !retries(main()).length, strip(main()).slice(0, 300));
    C.run('VI.data = null; IG.loaded = false;');
    C.net.bad = n => (/^stock\//.test(n) ? denied() : null);
    await open();
    ok('a person who may not read the stock: the words of before', !retries(main()).length && /needs the stock data/.test(main()), strip(main()).slice(0, 300));
  }
  console.log('\n== Listing Health, read again from an Advertising page ==');
  {
    const lh = src('listing/listing-health.js').match(/^(const H_UNREAD|const hLost|let H_AGAIN).*$/gm).join('\n'), text = src('listing/listing-health-data.js');
    const load = text.slice(text.indexOf('async function loadHealthCache'), text.indexOf("// Write one brand's snapshot"));
    const snap = n => ({ at: { toDate: () => new Date(2026, 11, 25) }, rows: [n] }), said = () => C.run(`JSON.stringify(pkListsBad(true).map(x => x.what))`);
    const C = cut({ app: { store: { 'health/SP': snap('sp'), 'health/CPC': snap('cpc') } } });
    C.run(`${lh}\nvar unpackRow = r => r, hMsg = () => {}; BRAND_NAME = { SP: 'Ridhi', CPC: 'CPC' }; HEALTH.SP = HEALTH.CPC = null;\n${load}\n`);
    C.net.bad = n => (n === 'health/CPC' ? offline() : null);
    // this browser's ListingMatch copy fills a brand with no snapshot: rows, without the snapshot's time
    C.run(`lmEnsure = async () => {}; lmHealthApply = () => { if (!HEALTH.CPC) HEALTH.CPC = { at: null, rows: ['from the copy'] }; };`);
    await C.run('loadHealthCache()');
    same('one brand could not be read: said, though this browser\'s own copy gave it rows', said(), '["the products of Listing Health"]');
    // its refresh runs and holds more than what is saved
    C.run(`HEALTH.SP.more = 'answers of the refresh'; pkReadAgain();`); C.net.bad = () => null; C.net.asked.length = 0;
    same('…asked for again', C.run('H_LOADED'), false);
    await C.run('loadHealthCache()');
    same('…only that brand is read, and the other keeps what its refresh has found', [C.net.asked.filter(x => /^health/.test(x)), C.run('HEALTH.SP.more'), C.run('JSON.stringify(HEALTH.CPC.rows)'), said()], [['health/CPC'], 'answers of the refresh', '["cpc"]', '[]']);
    // a refresh fills the missing brand while it is being read again
    C.run(`HEALTH.CPC = null; H_UNREAD.CPC = new Error('x'); pkReadAgain();`);
    const gd = C.getDoc; C.getDoc = async r => { const s = await gd(r); C.run(`HEALTH.CPC = { at: new Date(), rows: ['refreshed'] }`); return s; };
    await C.run('loadHealthCache()'); C.getDoc = gd;
    same('…and one a refresh fills at that moment is not written over', C.run('JSON.stringify(HEALTH.CPC.rows)'), '["refreshed"]');
    C.net.asked.length = 0; await C.run('loadHealthCache()');
    same('Listing Health\'s own read is as it was: both brands', C.net.asked.filter(x => /^health/.test(x)), ['health/SP', 'health/CPC']);
  }
  void CACHE;

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); console.log(`\n${pass} passed, ${fail + 1} failed`); process.exit(1); });
