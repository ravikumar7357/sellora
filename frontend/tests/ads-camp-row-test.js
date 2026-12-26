/* OUR OWN TEST (never touched by the sync): A CAMPAIGN'S OWN ROW IN THE BULK FILE (26 Dec 2026, search-terms.js staCampRow), without a browser, over the real files and the made-up accounts of
 * tests/ads-today-test.js and tests/inv-guard-test.js. By Amazon's help such a row takes a campaign out of its portfolio when it has no Portfolio ID, and its end date away when it has none.
 *   ROW    both are in the row, from a read of the last 26 hours; not known, old, not on the list, not a date, already ended: no row, and why;
 *   ONE    no other place in the pages' code writes a Campaign Update row;
 *   READ   where both come from (adPortfolios, else the run by hand), and that nothing waits or stops when it is not there;
 *   FILE   pause, turn on, undo, the same file once more (also one from before this), and what the sheet holds;
 *   TODAY  the cards say what is left out and why, and Done lists it, so it can be paused in Amazon.
 *   node tests/ads-camp-row-test.js */
'use strict';
const fs = require('fs'), path = require('path');
const T = require('./ads-today-test.js'), G = require('./inv-guard-test.js');
const { start, settle, strip, STOCK, richer, J, app } = T;
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 900) : '')); } };
const same = (name, a, b) => ok(name, JSON.stringify(a) === JSON.stringify(b), [a, b]);
const clone = x => JSON.parse(JSON.stringify(x)), H = 3600000, ago = h => new Date(Date.now() - h * H).toISOString();
const APP = path.join(__dirname, '..', 'src', 'app');
const PF = '700000000000000123', END = '2031-01-31', WHY = ' A row without them would take it out of its portfolio or remove its end date.';
const base = (cid, state) => ({ 'Product': 'Sponsored Products', 'Entity': 'Campaign', 'Operation': 'Update', 'Campaign ID': cid, 'State': state });

(async () => {
  console.log('== ROW ==');
  {
    const C = app(), set = x => C.run(`ST.pf = ${JSON.stringify(x)}`), row = (cid, state, b) => J(C, `staCampRow('${b || 'SP'}', '${cid}', '${state || 'paused'}')`);
    const day = d => new Date(Date.now() + d * 24 * H).toISOString().slice(0, 10);
    const P = at => ({ at, d: { SP: { at, pf: {}, cp: { c1: PF, c2: PF }, end: { c1: END, c2: '', c3: END, c4: '', c5: day(-3), c6: 'soon', c7: day(3) } } } });
    const no = (why, x) => ({ skip: `${why}: ${x || 'pause it'} in Campaign Manager.${WHY}`, hand: 1 });
    same('never read: no row, and why', [row('c1'), row('c1', 'enabled')], [no('Its portfolio and end date are not read yet'), no('Its portfolio and end date are not read yet', 'turn it on')]);
    set(P(ago(2)));
    same('in a portfolio, with an end date: both are in the row', row('c1'), { row: Object.assign(base('c1', 'paused'), { 'Portfolio ID': PF, 'End Date': '20310131' }) });
    same('…turned on again: the same two', row('c1', 'enabled'), { row: Object.assign(base('c1', 'enabled'), { 'Portfolio ID': PF, 'End Date': '20310131' }) });
    same('only a portfolio, only an end date, or neither: just that, there is nothing else to lose', [row('c2'), row('c3'), row('c4')],
      [{ row: Object.assign(base('c2', 'paused'), { 'Portfolio ID': PF }) }, { row: Object.assign(base('c3', 'paused'), { 'End Date': '20310131' }) }, { row: base('c4', 'paused') }]);
    same('one that is not on Amazon\'s list, or whose end date is no date: no row', [row('c9'), row('c6')], Array(2).fill(no('Its portfolio and end date were not in Amazon\'s last list')));
    same('the other brand, not read: no row', row('c1', 'paused', 'CPC'), no('Its portfolio and end date are not read yet'));
    ok('one that has ended: no row either, and why; one that ends in three days has its row', /^It ended on \d+ \w+: change it in Campaign Manager\.$/.test(row('c5').skip) && row('c7').row['End Date'] === day(3).replace(/-/g, ''), [row('c5'), row('c7')]);
    set(P(ago(25.5)));
    const yes = !!row('c1').row;
    set(P(ago(26.5)));
    same('25 and a half hours old: used. 26 and a half: no row', [yes, row('c1')], [true, no('Its portfolio and end date were read over 26 hours ago')]);
    const old = P(ago(1)); delete old.d.SP.end; set(old);
    same('portfolios without end dates, as the server kept them until 26 Dec 2026: no row', row('c1'), no('Its portfolio and end date are not read yet'));
    same('no campaign ID: no row', row(''), { skip: 'No campaign ID on record.' });
  }

  console.log('\n== ONE ==');
  {
    const all = fs.readdirSync(APP).filter(d => fs.statSync(path.join(APP, d)).isDirectory()).flatMap(d => fs.readdirSync(path.join(APP, d)).filter(f => f.endsWith('.js')).map(f => [d + '/' + f, fs.readFileSync(path.join(APP, d, f), 'utf8')]));
    const at = all.flatMap(([f, s]) => s.split('\n').filter(l => /['"]?Entity['"]?\s*:\s*['"]Campaign['"]/.test(l)).map(l => [f, /Operation['"]?\s*:\s*['"]Update/.test(l) ? 'Update' : 'other']));
    same('only staCampRow writes a Campaign Update row', at.filter(x => x[1] === 'Update'), [['ads/search-terms.js', 'Update']]);
    ok('…the others make new campaigns (Operation Create)', at.length === 3 && at.filter(x => x[1] === 'other').map(x => x[0]).sort().join() === 'ads/inv-guard.js,ads/launch-file.js', at);
  }

  console.log('\n== READ ==');
  {
    const at = ago(3), d = n => ({ at, d: { SP: { at, cp: {}, end: { [n]: '' } } } }), got = async cache => { const C = app({ cache }); await C.run('staPfLoad()'); return [J(C, `ST.pf ? Object.keys(ST.pf.d.SP.end)[0] : null`), C.asked.filter(x => /Portfolios$/.test(x)).join()]; };
    same('the server\'s own read; without it, the run by hand; without either: not known, and no error', [await got({ adPortfolios: d('live'), side_adPortfolios: d('hand') }), await got({ side_adPortfolios: d('hand') }), await got({})],
      [['live', 'adPortfolios'], ['hand', 'adPortfolios,side_adPortfolios'], [null, 'adPortfolios,side_adPortfolios']]);
    const N = require('../scripts/night-run.js'), back = fs.readFileSync(path.join(__dirname, '..', '..', 'backend', 'src', 'modules', 'ads', 'timers', 'today.ts'), 'utf8'), may = new RegExp((/TL_CACHE_OK = \/(.*)\/;/.exec(back) || [])[1] || '^$');
    ok('the server\'s run of Today may read both, on both sides', ['adPortfolios', 'side_adPortfolios'].every(n => N.CACHES.test(n) && may.test(n)));
  }

  console.log('\n== FILE ==');
  {
    const X = G.app();
    G.fixture(X);
    X.run(fs.readFileSync(path.join(APP, 'ads', 'launch-file.js'), 'utf8'));
    X.run(`FILES = []; staBulkFiles = async (pairs, tag) => { FILES.push({ tag, rows: pairs.map(p => p.row) }); }; staRlMove = async (x, from, p) => { Object.assign(x, p); return ''; }; ppchNeedPerson = async () => {}; staRlDraw = () => {}; renderSt = () => {};
      IT = (act, cid, more) => Object.assign(pkStateItem('SP', { cid, cn: 'Camp ' + cid }, act, { reason: 'overview' }), { id: act + cid }, more || {});`);
    const both = { 'Portfolio ID': '700000000000001', 'End Date': '20270131' };
    same('what Today, the Overview and the details panels make (page kit), paused and turned on: both kept', [J(X, `staBulkRow(IT('pause-cp', 'CP1')).row`), J(X, `staBulkRow(IT('enable-cp', 'CP1')).row`)],
      [Object.assign(base('CP1', 'paused'), both), Object.assign(base('CP1', 'enabled'), both)]);
    same('its undo: both kept', J(X, `staUndoRow(IT('pause-cp', 'CP1')).row`), Object.assign(base('CP1', 'enabled'), both));
    X.run(`ST.pf.d.SP.end.L1 = '2031-06-30'; ST.pf.d.SP.cp.L1 = '${PF}'; ST.pf.d.SP.end.L2 = ''; L = { kind: 'launch', brand: 'SP', cids: ['L1', 'L2'], launch: { camps: [{ n: 'New one' }, { n: 'New two' }] } };
      E = { cp: { L1: ['New one', 'PAUSED'], L2: ['New two', 'PAUSED'] } };`);
    same('a launch\'s undo: each of its campaigns with its own', J(X, `lnfUndoRows(L, E).rows`), [Object.assign(base('L1', 'paused'), { 'Portfolio ID': PF, 'End Date': '20310630' }), base('L2', 'paused')]);
    ok('…one of them not known: none of them, and why', J(X, `(() => { delete ST.pf.d.SP.end.L2; const u = lnfUndoRows(L, E); ST.pf.d.SP.end.L2 = ''; return u; })()`).skip.startsWith('Its portfolio and end date were not in Amazon\'s last list'));
    same('a new campaign that Inventory Guard made: its undo too', J(X, `(() => { const E0 = { cp: { L1: ['Made up auto', 'ENABLED'] } }; return igUndoRow({ brand: 'SP', kind: 'stock', stock: { act: 'create', create: { name: 'Made up auto' } } }, E0).rows; })()`),
      [Object.assign(base('L1', 'paused'), { 'Portfolio ID': PF, 'End Date': '20310630' })]);
    // the same file once more: one from before this (its kept row has neither), and one whose campaign is on no list any more
    const oldRow = cid => ({ 'Product': 'Sponsored Products', 'Entity': 'Campaign', 'Operation': 'Update', 'Campaign ID': cid, 'State': 'paused' });
    X.run(`ST_RL.items = [IT('pause-cp', 'CP1', { batch: 'f1', status: 'exported', bulk: ${JSON.stringify(oldRow('CP1'))} }), IT('pause-cp', 'GONE', { batch: 'f1', status: 'exported', bulk: ${JSON.stringify(oldRow('GONE'))} }),
      IT('pause-cp', 'GONE', { id: 'g2', batch: 'f2', status: 'exported', bulk: ${JSON.stringify(oldRow('GONE'))} })];`);
    await X.run(`staRedownload('f1')`);
    same('Download again, a file from before: the row is made anew, with both', J(X, 'FILES.pop()'), { tag: 'again', rows: [Object.assign(base('CP1', 'paused'), both)] });
    ok('…and the one that can\'t be is left out, said', /1 left out — Camp GONE: Its portfolio and end date were not in/.test(strip(X.els.stRlSel.innerHTML)), X.els.stRlSel.innerHTML);
    await X.run(`staRedownload('f2')`);
    ok('nothing left for the file: no file, and why', J(X, 'FILES.length') === 0 && /^Not downloaded — Camp GONE: /.test(strip(X.els.stRlSel.innerHTML).trim()), X.els.stRlSel.innerHTML);
    // a placement's row is a row of its own
    const plc = J(X, `staBulkRow({ kind: 'plc', brand: 'SP', cid: 'CP1', plc: { bulk: 'Placement Top', to: 20, from: 10, strategy: '' } }).row`);
    ok('a placement\'s row is not a campaign\'s: as it was', plc.Entity === 'Bidding Adjustment' && !('Portfolio ID' in plc) && !('End Date' in plc), plc);
    const LC = fs.readFileSync(path.join(APP, 'listing', 'listing-content.js'), 'utf8');
    X.run(LC.slice(LC.indexOf('const LC_CRC'), LC.indexOf('};', LC.indexOf('const lcColName')) + 2));      // (the sheet's own writer)
    const xml = Buffer.from(J(X, `(() => { const r = staCampRow('SP', 'L1', 'paused').row; return Array.from(staXlsx('Sponsored Products Campaigns', [STA_BULK_COLS, STA_BULK_COLS.map(c => r[c] == null ? '' : r[c])])); })()`)).toString('utf8');
    const col = n => String.fromCharCode(65 + J(X, 'STA_BULK_COLS').indexOf(n));
    ok('in the sheet: the Portfolio ID and the end date as text, every digit there, each in its own column', new RegExp(`r="${col('Portfolio ID')}2" t="inlineStr"[^>]*><is><t[^>]*>${PF}</t>`).test(xml) && new RegExp(`r="${col('End Date')}2" t="inlineStr"[^>]*><is><t[^>]*>20310630</t>`).test(xml),
      xml.slice(xml.indexOf('<row r="2"'), xml.indexOf('<row r="2"') + 700));
  }

  console.log('\n== TODAY ==');
  {
    const kinds = async cache => {
      const C = await start({ store: clone(STOCK), cache });
      C.run('TDY.all = true; renderToday()');
      const part = id => strip((C.els.tdyMain.innerHTML.split(/(?=<article )|(?=<div class="tdy-row")/).find(x => x.includes(`data-tdy="${id}"`)) || '')).replace(/\s+/g, ' ');
      const ch = async id => JSON.parse(await C.run(`tdyChanges(TDY.T.list.find(a => a.id === '${id}')).then(x => JSON.stringify({ go: x.go.map(y => [y.it.stock.act, y.it.cid, staRlBulk(y.it).row['Portfolio ID'] || '', staRlBulk(y.it).row['End Date'] || '']), by: x.by.map(y => [y.stock.act, y.cid]), no: x.no.map(y => y[0]) }))`));
      return { pause: await ch('pause'), oos: await ch('oosSpend'), card: part('pause'), oosCard: part('oosSpend'), hand: J(C, `tdyCanHand(TDY.T.list.find(a => a.id === 'pause'))`) };
    };
    const know = richer();
    Object.assign(know.adPortfolios.d.SP.cp, { c7: PF });
    Object.assign(know.adPortfolios.d.SP.end, { c8: END });
    const A = await kinds(know);
    same('both known: the campaign without a sale and the two without stock are ready, with what they must keep', [A.pause.go, A.oos.go.filter(x => x[0] === 'pause-cp')], [[['pause-cp', 'c7', PF, '']], [['pause-cp', 'c2', '', ''], ['pause-cp', 'c8', '', '20310131']]]);
    const none = richer(); delete none.adPortfolios;
    const B = await kinds(none);
    ok('not known: neither is ready, each says why', !B.pause.go.length && !B.oos.go.some(x => x[0] === 'pause-cp') && [B.pause, B.oos].every(x => x.no.some(w => w === `Its portfolio and end date are not read yet: pause it in Campaign Manager.${WHY}`)), [B.pause, B.oos]);
    ok('…the card says so in a few words', /no fresh read of the portfolio and end date, so pause in Amazon/.test(B.card), B.card);
    ok('…and Done lists both, to tick once they are paused in Amazon', B.hand === true && B.pause.by.join() === 'pause-cp,c7' && B.oos.by.some(x => x.join() === 'pause-cp,c8'), [B.hand, B.pause.by, B.oos.by]);
  }

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.log('  FAIL the check stopped: ' + (e.stack || e)); process.exit(1); });
