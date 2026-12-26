/* OUR OWN TEST (never touched by the sync): SPEED of the Advertising pages (22 Dec 2026), without a browser, over the real files
 * in stub pages. The same things in a real browser: tests/sellora-ads-speed-chrome-test.js.
 *   PAGES    25 rows a page: the pager's words, a table's page kept while its filters stay and back to the first when they change;
 *   LEAVE    a page left is emptied, its grids dropped, and it may not draw until it opens again; nothing for the other screens;
 *   WEEKLY   PPC & Organic's store: its row documents in ONE request; one by one only what the list does not hold; callers share;
 *   FIRST    what the person is not waiting for (the listing sync, the newest listing statuses) starts once the Advertising page
 *            on screen has its figures, at once on any other screen, after 20 seconds at most;
 *   SHARED   the load every page shares leaves Placement's two reports to Placement; the review list is read once.
 *   TODAY    the Overview's sums ask what day it is once, not once for every day held (24 Dec 2026), and give the same periods.
 *   node tests/sellora-ads-speed-test.js */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const { setup } = require('./ppc-history-test.js');
const APP = path.join(__dirname, '..', 'src', 'app');
const read = f => fs.readFileSync(path.join(APP, f), 'utf8');

let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + JSON.stringify(extra).slice(0, 400) : '')); } };

// The files given, in a page of their own: `base` is what the check supplies, any other name they reach for is a do-nothing stub.
function box(files, base, extra) {
  const src = files.map(read).join('\n;\n') + '\n;' + (extra || '');
  const stub = () => new Proxy(function () {}, { get: (t, k) => (k === 'then' ? undefined : k === Symbol.toPrimitive ? () => '' : stub()), apply: () => stub(), construct: () => stub() });
  const miss = [];
  for (let i = 0; i < 300; i++) {
    const g = Object.assign({ console: { log() {}, warn() {}, error() {}, info() {} }, setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {} }, base);
    miss.forEach(n => { if (!(n in g)) g[n] = stub(); });
    const ctx = vm.createContext(g);
    try { vm.runInContext(src, ctx); return code => vm.runInContext(code, ctx); } catch (e) {
      const m = /^([\w$]+) is not defined/.exec(e.message);
      if (!m || miss.includes(m[1])) throw e;
      miss.push(m[1]);
    }
  }
  throw new Error('too many missing names');
}

(async () => {
  console.log('== PAGES: 25 rows at a time ==');
  {
    const { C, $ } = setup({ names: ['adsPage', 'adsPager', 'ADS_ROWS', 'pkPage', 'pkPager'] });
    ok('25 rows a page', C.ADS_ROWS === 25);
    ok('25 rows or fewer: no pager', C.pkPager(25, 0, 'rows', 25) === '' && C.pkPage(25, 0, 25).on === false);
    const P = C.adsPage('dDoneTable', 103, ['SP', '']);
    ok('103 rows: five pages, the first is rows 1–25', P.on && P.pages === 5 && P.from === 0 && P.to === 25, P);
    let drawn = 0;
    C.adsPager('dDoneTable', 103, 'finished deals', () => { drawn++; });
    const el = $('dDoneTablePg');
    ok('…its pager: "Rows 1–25 of 103 finished deals · 25 a page"', /Rows 1–25 of 103 finished deals · 25 a page/.test(el.innerHTML), el.innerHTML.slice(0, 200));
    el.onclick({ target: { closest: () => ({ dataset: { pkpg: '4' }, disabled: false }) } });
    const L = C.adsPage('dDoneTable', 103, ['SP', '']);
    ok('…a press on 5: drawn again, rows 101–103', drawn === 1 && L.page === 4 && L.from === 100 && L.to === 103, L);
    ok('…the same filters with fewer rows: the last page there is', C.adsPage('dDoneTable', 60, ['SP', '']).page === 2);
    ok('…another filter: back to the first page', C.adsPage('dDoneTable', 60, ['CPC', '']).page === 0);
    ok('the Reimbursement tables keep 500 a page (no size given)', C.pkPage(1203, 0).to === 500 && C.pkPage(500, 0).on === false);
  }

  console.log('\n== LEAVE: a page left is emptied ==');
  {
    const els = {}, dropped = [], left = [];
    const el = id => ({ id, innerHTML: `<b>${id}</b>`, contains: x => !!x && x.in === id });
    const $ = id => els[id] || (els[id] = el(id));
    const run = box(['ads/ads-leave.js'], { $, adsKit: f => { try { return f(); } catch { return undefined; } }, ADSX: { leave: () => left.push('charts') }, ADSH: { leave: () => left.push('suggestions') },
      pxLeave: () => left.push('ppcn'), pkgDrop: k => { dropped.push(k); }, PKG: { grids: { stTable: { t: null }, ngTable: { t: null } } } },
    'function adsLeft(page) { return !!(adsLeft.on && adsLeft.on[page]); } PKG.grids.stTable.t = $("stTable"); PKG.grids.ngTable.t = $("ngTable");');
    run(`adsPageTurn('', 'st')`);
    ok('the page opens: nothing is emptied', $('stTable').innerHTML !== '' && run(`adsLeft('st')`) === false);
    run(`adsPageTurn('st', 'trends')`);
    ok('Search Term Analysis left: its tables and boxes are empty, its grid dropped, no other', ['stTable', 'stBoxes', 'stSum', 'stParts'].every(id => $(id).innerHTML === '') && dropped.join() === 'stTable', dropped);
    ok('…it may not draw until it opens again', run(`adsLeft('st')`) === true && run(`adsLeft('trends')`) === false);
    run(`adsPageTurn('trends', 'health')`);
    ok('the Overview left for a Listing screen: emptied, after its open suggestions are noted', ['tBoxes', 'tHealth', 'tCamp', 'tSide'].every(id => $(id).innerHTML === '') && left.join() === 'charts,suggestions', left);
    run(`adsPageTurn('health', 'st')`);
    ok('…a Listing screen left: nothing of ours touched; Search Term Analysis may draw again', run(`adsLeft('st')`) === false && run(`adsLeft('trends')`) === true);
    const nav = read('core/nav.js');
    ok('every screen switch says so (nav.js showTab), before the new screen loads', nav.indexOf("adsPageTurn(changed ? prev : '', which)") > 0 && nav.indexOf("adsPageTurn(changed ? prev : '', which)") < nav.indexOf('ensureTrends()'));
    // every page of the Advertising menu is in the list, and every part named is an element of the page
    const html = fs.readFileSync(path.join(APP, '..', 'index.html'), 'utf8');
    const parts = JSON.parse(run('JSON.stringify(ADS_PARTS)'));
    ok('the 14 Advertising pages are listed (Budgets, Today and Campaign builder: 23 Dec 2026)', Object.keys(parts).sort().join() === 'budgets,camp,cbuild,daypart,deals,invguard,ngram,plc,ppch,ppcn,st,today,trends,yoy', Object.keys(parts));
    const none = Object.values(parts).flat().filter(id => !html.includes(`id="${id}"`));
    ok('…and every part named is there', none.length === 0, none);
  }

  console.log('\n== WEEKLY: the row documents in one request ==');
  {
    const make = (list, o) => {
      const asks = [], STORE = { 'audit/weekly': { weeks: ['2026-12-13'], at: 'x', chunks: 3 }, 'audit/weeklylog': { entries: [{ id: 1 }] },
        'weeklyrows/0': { r: { A: { weeks: {} } } }, 'weeklyrows/1': { r: { B: { weeks: {} } } }, 'weeklyrows/2': { r: { C: { weeks: {} } } }, 'weeklyrows/3': { r: { OLD: { weeks: {} } } } };
      const snap = p => ({ id: p.split('/')[1], exists: () => !!STORE[p], data: () => STORE[p] });
      const run = box(['ads/ppc-organic.js'], { db: {}, doc: (d, ...p) => p.join('/'), collection: (d, c) => c, getDoc: async p => { asks.push(p); return snap(p); },
        getDocs: async c => { asks.push(c + '/*'); if (o && o.fail) throw new Error('refused'); return { docs: list.map(i => snap(c + '/' + i)) }; } });
      return { run, asks };
    };
    let W = make([0, 1, 2, 3]);
    await W.run('Promise.all([loadWeekly(), loadWeekly()])');
    ok('three row documents: one request for all of them (3 in all, with the head and the change log), and two callers share it',
      W.asks.join() === 'audit/weekly,weeklyrows/*,audit/weeklylog', W.asks);
    ok('…every product is there; a document left over from a longer store is not used', W.run('Object.keys(WEEKLY.rows).join()') === 'A,B,C' && W.run('W_LOG.length') === 1, W.run('Object.keys(WEEKLY.rows).join()'));
    W = make([0, 2]);
    await W.run('loadWeekly()');
    ok('a document the list does not hold is read on its own', W.asks.includes('weeklyrows/1') && !W.asks.includes('weeklyrows/0') && W.run('Object.keys(WEEKLY.rows).join()') === 'A,B,C', W.asks);
    W = make([], { fail: true });
    await W.run('loadWeekly()');
    ok('the list refused: one by one, as before', W.run('Object.keys(WEEKLY.rows).join()') === 'A,B,C' && W.asks.filter(x => /weeklyrows\/\d/.test(x)).length === 3, W.asks);
  }

  console.log('\n== FIRST THINGS FIRST: what can wait, waits for the page ==');
  {
    const make = (tab, o) => {
      let t = 0;
      const S = Object.assign({ shown: false, sta: null, charts: false, health: false }, o);
      const jobs = [];
      const run = box(['ads/ads-loading.js'], { TAB_NOW: tab, STA_LOADING: null, STA_SURE: null, T_BUSY: false, ADSX: { busy: () => S.charts }, ADSH: { busy: () => S.health }, $: () => null,
        Date: Object.assign(function () {}, { now: () => t }), setTimeout: (f, ms) => { jobs.push([t + ms, f]); return 0; } });
      let at = -1;
      run('adsSettled')(() => S.now).then(() => { at = t; });
      const tick = async to => { while (jobs.length && jobs[0][0] <= to) { const [w, f] = jobs.shift(); t = w; f(); await null; await null; } t = to; await new Promise(r => setImmediate(r)); return at; };
      return { S, tick };
    };
    ok('another screen (the Dashboard, a Listing screen): at once', await make('dash').tick(0) === 0);
    let P = make('trends', { charts: true });
    ok('the Overview still reading its campaigns: not yet', await P.tick(3000) === -1);
    P.S.charts = false;
    P.S.health = true;
    ok('…nor while its suggestions are read', await P.tick(6000) === -1);
    P.S.health = false;
    const when = await P.tick(9000);
    ok('…right after them (a second of calm)', when > 6000 && when <= 7250, when);
    P = make('st', { health: true, charts: true });
    ok('the Overview\'s own reads do not hold another Advertising page', await P.tick(3000) > 0);
    P = make('trends', { charts: true });
    ok('a read that never ends: 20 seconds at most', await P.tick(19000) === -1 && await P.tick(21000) >= 20000);
    P = make('trends', { charts: true });
    await P.tick(3000);
    P.S.now = true;
    ok('…or somebody is waiting for it after all (the bell was pressed): at once', await P.tick(3500) > 0);
    ok('the Dashboard\'s figures, the bell\'s fixes and its tasks start after it too', /await adsSettled\(\);\s+dashPrefetch\(\);/.test(read('core/dashboard.js'))
      && /await adsSettled\(\(\) => FS\.open\)/.test(read('listing/fix-status.js')) && /await adsSettled\(\);[^\n]*\s+tkBellStart\(\)/.test(read('sales/tasks.js')));
    ok('the listing sync starts after it (core/auth.js)', /adsSettled\(\)[^\n]*\.then\(lyStart\)/.test(read('core/auth.js')));
  }

  console.log('\n== SHARED: what every page\'s load asks for ==');
  {
    const asks = [], lists = [], now = Date.now(), day = 86400e3;
    const docs = [{ id: 'old-open', status: 'approved', at: now - 90 * day }, { id: 'new-done', status: 'done', at: now - 5 * day }, { id: 'old-done', status: 'done', at: now - 90 * day }, { id: 'new-open', status: 'review', at: now - day }];
    const { C } = setup({ names: ['staLoad', 'staPlcLoad', 'staRlLoad', 'ST', 'staTitlesLoad', 'staTitlesIn'],
      getDocs: async c => { lists.push(c && c.c ? c.c : c); return { docs: docs.map(d => ({ id: d.id, data: () => d })) }; },
      ctx: { baCall: async q => { asks.push(q.cache); return { ok: true, data: { at: 'x', d: {} } }; }, H_LOADED: false, loadHealthCache: async () => { asks.push('titles'); },
        WEEKLY: { weeks: ['x'], rows: {} }, stockSnap: async () => ({ exists: () => false }) } });
    await C.staLoad();
    ok('the shared load: the three core reports, five more and the campaigns\' portfolios — not Placement\'s two, not the listing titles', asks.sort().join() === 'adEntities,adGroup,adPortfolios,side_adPortfolios,srchTerm,stRecent,stSettled,targeting,tgtRecent,tgtSettled', asks);
    ok('the review list is read once', lists.length === 1 && lists[0] === 'adsActions', lists);
    ok('…it keeps every open change and the last 60 days, newest first', C.ST_RL.items.map(x => x.id).join() === 'new-open,new-done,old-open', C.ST_RL.items.map(x => x.id));
    asks.length = 0;
    await Promise.all([C.staPlcLoad(), C.staPlcLoad()]);
    await C.staPlcLoad();
    ok('Placement asks for its two and the nightly budgets, once', asks.sort().join() === 'adBudgets,plcRecent,plcSettled' && !!C.ST.plc && !!C.ST.plcr, asks);
    asks.length = 0;
    await Promise.all([C.staTitlesLoad(), C.staTitlesLoad()]);
    ok('the listing titles: read once, when a page asks for them', asks.join() === 'titles', asks);
  }

  console.log('\n== TODAY: worked out once for a chart ==');
  {
    const day = n => new Date(Date.UTC(2026, 11, 24 - n)).toISOString().slice(0, 10), shift = (iso, n) => new Date(Date.parse(iso + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
    const days = (from, to) => Object.fromEntries(Array.from({ length: from - to + 1 }, (_, i) => [day(from - i), [100 + i, 5, 4, 900, 30, 12, 2, 40]]));
    let asked = 0;
    const page = (sp, cpc) => box(['ads/ads-numbers.js', 'ads/placement.js'], { sdToday: () => { asked++; return day(0); }, sdShift: shift, adBrands: () => ['SP', 'CPC'], tBrands: () => ['SP', 'CPC'], $: id => ({ id, value: id === 'tBrand' ? 'ALL' : '', classList: { contains: () => true, toggle() {}, add() {}, remove() {} }, addEventListener() {} }),
      TREND: { d: { SP: sp, CPC: cpc }, adFrom: day(60), adTo: day(1) }, T_LEN: 8, T_GRAN: 'day', T_I: { sales: 0, units: 1 } });
    const run = page(days(420, 0), days(420, 0)), of = (g, o) => { run(`T_GRAN = '${g}'`); asked = 0; const x = JSON.parse(run(`JSON.stringify(tSeries(${o}))`)); return Object.assign(x, { asked }); };
    const y = of('day', '{ n: 1 }');
    ok('"Yesterday" with 420 days held: asked once, not 420 times', y.asked === 1 && y.keys.join() === day(1), [y.asked, y.keys]);
    ok('…the last full week, month and quarter are the ones over', of('week', '{ n: 1 }').keys.join() === '2026-12-13' && of('month', '{ n: 1 }').keys.join() === '2026-11' && of('quarter', '{ n: 1 }').keys.join() === '2026-Q3', ['week', 'month', 'quarter'].map(g => of(g, '{ n: 1 }').keys));
    const late = page(days(420, 6), days(420, 0));                                       // Ridhi's sales end on Friday 18 December: "Yesterday" is the last day both have
    ok('…and a day or a week the sales do not reach is not full', late(`T_GRAN = 'day', tSeries({ n: 1 }).keys.join()`) === day(6) && late(`T_GRAN = 'week', tSeries({ n: 1 }).keys.join()`) === '2026-12-06', late(`T_GRAN = 'week', tSeries({ n: 1 }).keys.join()`));
  }
})().catch(e => { fail++; console.log('  FAIL the check stopped: ' + (e && e.stack || e)); }).finally(() => {
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
});
