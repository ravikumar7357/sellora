/* OUR OWN TEST (never touched by the sync): SPEED of the 11 Advertising pages (22 Dec 2026), in a real browser (headless Chrome), on
 * the shared stand-ins (tests/sellora-ads-harness.js), made bigger in THIS process only: 60 campaigns, 60 targets and 120 search terms
 * more a brand, 60 rows of spend with no orders, 90 past discounts, the weekly store in 20 documents, the listing names in 6, and the
 * listing cache in 16 parts. Nothing is clicked that saves; every outside address is blocked.
 *   REQUESTS  how many the Overview makes until its figures are all in — opened from the Dashboard, and as the first page after the
 *             sign-in, where what every sign-in reads for the other screens (the listing sync, the Dashboard, the bell) used to run at
 *             the same time and now comes right after; that it no
 *             longer reads the listing names, Placement's reports, the weekly store piece by piece or the review list twice;
 *   ROWS      every page opens with at most 25 rows a table, a pager (or "Show 25 more") under the ones with more, and the totals
 *             and counts still those of every row; the next page is the next 25;
 *   LEAVE     a page left is empty (its tables, charts and grids gone); coming back shows the same words, reads nothing again, and
 *             the suggestions that were open are open;
 *   no error on any page.
 * The numbers are printed as MEASURED lines (scripts/run-tests.js puts them on the CI run).
 * Without Chrome (or a Node without WebSocket): SKIP, exit 0 — except in CI (CI=true), where it is required.
 *   node tests/sellora-ads-speed-chrome-test.js */
'use strict';
const { canRun, start, sleep, add, ADS_PAGES, CACHE, PRODUCTS, TODAY, WEEKS } = require('./sellora-ads-harness.js');

let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + String(typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 600) : '')); } };

const why = canRun();
if (why) {
  if (process.env.CI) { console.log('  FAIL the real-browser check cannot run: ' + why + ' — it is required in CI'); console.log('\n0 passed, 1 failed'); process.exit(1); }
  console.log('  SKIP the real-browser check: ' + why);
  console.log('\n0 passed, 0 failed (skipped)');
  process.exit(0);
}

const PAGES = ADS_PAGES.concat([['camp', 'paneCamp', 'Campaigns']]);
const paneOf = t => PAGES.find(p => p[0] === t)[1];

/* ---------------- the stand-ins, made bigger ---------------- */
const MORE = 60, r2 = v => Math.round(v * 100) / 100;
for (const b of ['SP', 'CPC']) {
  const ag = CACHE.adGroup.d[b], st = CACHE.stSettled.d[b], ent = CACHE.adEntities.d[b], tg = CACHE.targeting.d[b], ts = CACHE.tgtSettled.d[b], P = PRODUCTS.filter(p => p[0] === b);
  for (let i = 0; i < MORE; i++) {
    const cid = `x${b}${i}`, a = `y${b}${i}`, name = `${b} - Extra ${String(i).padStart(2, '0')}`, p = P[i % P.length], sp = r2(40 - i * 0.5);
    ag.rows.push({ ag: a, cid, a: p[1], sku: p[2], s: r2(sp * 2.4), sp, c: 60, o: 4, i: 1200, st: 'E' });
    ag.groups[a] = { a: [p[1]] };
    ag.names[cid] = name; ag.names[a] = 'Group ' + i;
    st.names[cid] = name; st.names[a] = 'Group ' + i;
    ent.cp[cid] = [name, 'ENABLED', 25, 'LEGACY_FOR_SALES', 0, 0, 0, 'MANUAL', '20260101'];
    ent.ag[a] = [cid, 'Group ' + i, 0.75, 'ENABLED'];
    [0, 1].forEach(k => st.rows.push({ t: `made up term ${b.toLowerCase()} ${String(i * 2 + k).padStart(3, '0')}`, cid, ag: a, c: 30, sp: r2(sp / 2), o: k ? 0 : 4, s: k ? 0 : r2(sp * 2.4), i: 600, kw: 'extra', mt: 'BROAD' }));
    const target = { t: 'extra', mt: 'BROAD', ag: a, cid, c: 60, sp, o: 4, s: r2(sp * 2.4) };
    tg.rows.push(target);
    if (ts.rows !== tg.rows) ts.rows.push(target);
    CACHE.plcSettled.d[b].rows.push({ cid, cn: name, p: 'Top of Search on-Amazon', i: 1200, c: 60, sp, o: 4, s: r2(sp * 2.4) });
    CACHE.placement.d[b].worst.push({ cn: name, cid, p: 'Other on-Amazon', c: 30, sp: r2(300 - i) });
  }
}
const now = Date.now(), IST = ms => new Date(ms + 5.5 * 3600e3).toISOString().slice(0, 16).replace('T', ' ');
const PARTS = { listings: { SP: [], CPC: [] }, catalog: { SP: [], CPC: [] } };
for (const b of ['SP', 'CPC']) for (let i = 0; i < 4; i++) {
  PARTS.listings[b].push(`lmListings_${b}_1_${i}`);
  PARTS.catalog[b].push(`lmCatalog_${b}_1_${i}`);
  const mine = PRODUCTS.filter((p, k) => p[0] === b && k % 4 === i);
  CACHE[`lmListings_${b}_1_${i}`] = { items: Object.fromEntries(mine.map(p => [p[2], { sku: p[2], asin: p[1], b, as: p[2] === 'NAP-01' ? 'BUYABLE' : 'BUYABLE,DISCOVERABLE', t: p[3], iss: [], readAt: now - 3600e3, img: {}, va: {}, bl: [], hl: [] }])) };
  CACHE[`lmCatalog_${b}_1_${i}`] = { items: Object.fromEntries(mine.map(p => [p[1], { asin: p[1], t: p[3], img: {}, pa: [], kids: [], vals: {}, readAt: now - 3600e3 }])) };
}
CACHE.lmMeta = { v: 2, kind: 'full', startedAt: IST(now - 5400e3), finishedAt: IST(now - 3600e3), counts: {}, lastFull: { finishedAt: IST(now - 3600e3), brands: ['SP', 'CPC'], gaveUp: [] }, parts: PARTS };
const STORE = { 'audit/weekly': { weeks: WEEKS, at: 'x', chunks: 20, n: 1200 }, 'audit/costs': { c: {}, at: '' },
  'health/SP': { at: '', chunks: 4 }, 'health/CPC': { at: '', chunks: 2 },
  'adsActions/one': { v: 1, brand: 'SP', kind: 'bid', status: 'review', at: now - 86400e3, up: 1, term: 'table runner', cid: 'c1', ag: 'a1', bid: { from: 0.9, to: 0.8 } } };
for (let i = 0; i < 20; i++) STORE['weeklyrows/' + i] = { r: {} };
PRODUCTS.forEach(([b, a, , , sales, units], i) => { STORE['weeklyrows/' + i].r[a] = { brand: b, weeks: Object.fromEntries(WEEKS.slice(4, 25).map(w => [w, { units: units * 7, revenue: sales * 7, spend: r2(sales * 0.9) }])) }; });
for (const [b, n] of [['SP', 4], ['CPC', 2]]) for (let i = 0; i < n; i++) {
  STORE[`healthrows/${b}_${i}`] = { r: PRODUCTS.filter((p, k) => p[0] === b && k % n === i).map(p => ({ s: p[2], i: p[1], p: p[1].slice(0, 7) + 'PAR', n: p[3], nf: 1, q: 200, st: 'Active', ch: 'AMAZON_NA' })) };
}
STORE['audit/deals'] = { at: 'x', hdaMin: 0, hda: Array.from({ length: 90 }, (_, i) => ({ id: 'h' + i, asin: PRODUCTS[i % 5][1], s: add(TODAY, -20 - i), e: add(TODAY, -14 - i), t: 'PED', v: 30 })) };

let H = null;
(async () => {
  H = await start();
  const { ev, Hm, until, MODE, LOG } = H;
  MODE.store = STORE;
  MODE.lists = true;
  const asked = async () => ({ net: LOG.map(l => l.q.cache || l.q.route || Object.entries(l.q).filter(([k]) => !/token|key/i.test(k)).map(x => x.join('=')).join('&')), docs: JSON.parse(await ev('JSON.stringify(window.__FB.reads)')) });
  // wait until the page asks for nothing more for 2 seconds (20 s at most)
  const quiet = async () => { let n = -1, t = Date.now(); const t0 = t; while (Date.now() - t0 < 20000) { const a = await asked(), m = a.net.length + a.docs.length; if (m !== n) { n = m; t = Date.now(); } else if (Date.now() - t > 2000) break; await sleep(150); } };
  const go = async t => { await ev(`location.hash = '#${t}'`); await until(`!document.getElementById('${paneOf(t)}').classList.contains('hide') && !document.querySelector('#${paneOf(t)} .adl')`, 30000, t + ' open'); await sleep(700); };

  // The Overview is complete: no loading screen, its campaigns drawn, no suggestion "still loading" (nor the money at stake).
  const READY = `(() => { const p = document.getElementById('paneTrends'), h = document.getElementById('tHealth'); return !p.classList.contains('hide') && !p.querySelector('.adl') && !!document.querySelector('#tCamp .adx-crow')
    && !!h.textContent && !/still loading|running the checks/i.test(h.textContent) && !document.querySelector('#tStake .adh-skel'); })()`;
  // Every request until then, and until the page asks for nothing more. first: the first page after the sign-in; else from the Dashboard.
  const overview = async first => {
    await H.send('Page.navigate', { url: 'about:blank' });
    await sleep(300);
    LOG.length = 0;
    await H.send('Page.navigate', { url: H.BASE + (first ? '/#trends' : '/#dash') });
    await H.signedIn();
    if (!first) { await quiet(); LOG.length = 0; await ev('window.__FB.reads.length = 0'); await ev(`location.hash = '#trends'`); }
    const t0 = Date.now();
    await until(READY, 40000, 'the Overview complete');
    const ms = Date.now() - t0, a = await asked();
    await quiet();
    const b = await asked();
    return { net: a.net, docs: a.docs, all: a.net.concat(a.docs), later: b.net.length + b.docs.length - a.net.length - a.docs.length, ms };
  };
  const count = (r, re) => r.all.filter(x => re.test(x)).length;
  const say = (what, r) => console.log(`  MEASURED Overview ${what} (made-up data): ${r.all.length} requests until it is complete, ${r.net.length} to the backend and ${r.docs.length} to the document store (${r.later} more after it) · listing names and saved listing reads ${count(r, /^health|^history\/lcache/)}, listing cache ${count(r, /^lm/)}, weekly store ${count(r, /^weeklyrows|^audit\/weekly/)}, review list ${count(r, /^adsActions/)}, Placement's reports ${count(r, /^plc/)}`);

  console.log('== REQUESTS: the Overview ==');
  await H.fresh();
  const D = await overview(false);
  say('opened from the Dashboard', D);
  const S = await overview(true);
  say('opened first after sign-in', S);
  for (const [what, r, max] of [['from the Dashboard', D, 30], ['first after sign-in', S, 40]]) {
    ok(`${what}: at most ${max} requests until it is complete`, r.all.length <= max, [r.all.length, r.net.join(' '), r.docs.join(' ')].join(' | '));
    ok('…none for the listing names, the listing sync or Placement\'s reports', count(r, /^health|^history\/lcache|^plc/) === 0, r.all.filter(x => /^health|^history\/lcache|^plc/.test(x)));
    ok('…the weekly store\'s 20 documents in one request, the review list once', count(r, /^weeklyrows/) <= 1 && count(r, /^adsActions/) === 1, r.docs);
    // (the stock too, twice here only: the new Sellora keeps that answer for some minutes, core/stock-doc.js, and this stand-in is not it)
    const twice = r.all.filter((x, i, l) => l.indexOf(x) !== i && !/^(stock|history)\//.test(x));
    ok('…nothing asked for twice', twice.length === 0, twice);
  }
  ok('…the listing cache is not read before the page is complete', count(S, /^lm/) === 0, S.net);
  ok('the listing sync still starts, right after the page', S.later > 10, S.later);
  ok('Ads on a listing Amazon has taken out of search is found: from the statuses kept from the last visit, then from the newest', await Hm(`ADSH.list().some(x => x.id === 'sup' && x.st === 'found')`), await Hm(`JSON.stringify(ADSH.list().map(x => [x.id, x.st]))`));

  console.log('\n== ROWS: 25 at a time ==');
  // the rows the page's own tables hold (never the hidden tables of the other views), the biggest table, and every element.
  // Placement's decisions (plxTable) are left out: 25 campaigns a page there, each with its placements under it, as before.
  const rows = t => ev(`(() => { const p = document.getElementById('${paneOf(t)}'); const l = [...p.querySelectorAll('table')].filter(x => x.id !== 'plxTable' && !x.closest('.tabulator, .hide, details:not([open]), [hidden]')).map(x => [x.id || x.className, [...x.tBodies].reduce((s, b) => s + [...b.rows].filter(r => !/tot/.test(r.className)).length, 0)]);
    return { all: l.reduce((s, x) => s + x[1], 0), most: l.sort((a, b) => b[1] - a[1])[0] || ['', 0], els: p.querySelectorAll('*').length }; })()`);
  const seen = {};
  for (const [t] of PAGES) {
    if (t !== 'trends') await go(t);
    if (t === 'deals') { await ev(`document.getElementById('dModeHda').click()`); await sleep(500); }
    seen[t] = await rows(t);
  }
  console.log('  MEASURED rows drawn in the biggest table of each page: ' + PAGES.map(([t, , name]) => `${name} ${seen[t].most[1]}`).join(', '));
  console.log('  MEASURED page parts drawn: ' + PAGES.map(([t, , name]) => `${name} ${seen[t].els}`).join(', '));
  const over = PAGES.filter(([t]) => t !== 'trends' && t !== 'yoy' && t !== 'daypart' && seen[t].most[1] > 27).map(([t]) => [t, seen[t].most]);
  ok('no page opens with more than 25 rows in a table (and its totals)', over.length === 0, over);
  const kept = await ev(`JSON.stringify(${JSON.stringify(PAGES)}.map(p => [p[0], document.getElementById(p[1]).querySelectorAll('*').length]))`);
  await go('camp');
  const foot = await ev(`document.getElementById('campsFoot').textContent.replace(/\\s+/g, ' ')`);
  const first = await ev(`[...document.querySelectorAll('#campsTable tbody tr')].map(r => r.cells[0].textContent.trim())`);
  ok('Campaigns: "Rows 1–25 of N rows · 25 a page"', /Rows 1–25 of \d+ rows · 25 a page/.test(foot), foot);
  if (/data-pkpg/.test(await ev(`document.getElementById('campsFoot').innerHTML`))) {
    await H.click('#campsFoot [data-pkpg="1"]:last-child');
    await sleep(600);
    const second = await ev(`[...document.querySelectorAll('#campsTable tbody tr')].map(r => r.cells[0].textContent.trim())`);
    ok('…Next: the next 25, none of the first ones', /Rows 26–50 of/.test(await ev(`document.getElementById('campsFoot').textContent`)) && second.filter(x => !/^(Total|All)/.test(x)).every(x => !first.includes(x)), [first.slice(0, 4), second.slice(0, 4)]);
  } else ok('…Next: the next 25', false, 'no pager');
  await go('plc');
  await ev(`document.querySelector('[data-fold="plc-nightly"]').open = true`);   // a fold since PR 18
  await sleep(300);
  const pw = () => ev(`(() => { const t = document.getElementById('plcWorst'), p = document.getElementById('plcWorstPg'); return { n: t.tBodies[0].rows.length, pg: p ? p.textContent : '' }; })()`);
  let w = await pw();
  ok('Placement, spend with no orders: 25 rows and its pager', w.n === 25 && /Rows 1–25 of 122/.test(w.pg), w);
  if (w.pg) { await H.click('#plcWorstPg [data-pkpg="4"]'); await sleep(400); w = await pw(); }
  ok('…its last page: every row can be reached (22 left)', w.n === 22 && /Rows 101–122 of 122/.test(w.pg), w);
  await go('st');
  ok('Search Term Analysis: 25 rows a page to start with, 50, 100 and 250 to choose', await ev(`document.getElementById('stSize').value`) === '25' && await ev(`[...document.getElementById('stSize').options].map(o => o.textContent).join()`) === '25,50,100,250');
  ok('…its totals row counts every term, not the 25', await Hm(`staGridTot().n`) > 200, await Hm(`staGridTot().n`));
  await go('trends');
  const camps = () => ev(`document.querySelectorAll('#tCamp .adx-crow').length`);
  const c0 = await camps();
  if (await ev(`!!document.querySelector('#tCamp .adx-more')`)) await H.click('#tCamp .adx-more');
  await sleep(300);
  ok('Overview, Campaign performance: 8 campaigns, then 25 more at a press', c0 === 8 && await camps() === 33, [c0, await camps()]);

  console.log('\n== LEAVE: a page left is emptied, and comes back as it was ==');
  // the words of the parts that are emptied, without the times that move on ("3 min ago", "19:42")
  const words = t => ev(`(() => { const ids = (${JSON.stringify(PARTS_OF())})['${t}'] || []; const els = ids.length ? ids.map(i => document.getElementById(i)).filter(Boolean) : [document.getElementById('${paneOf(t)}')];
    return els.map(e => { const w = document.createTreeWalker(e, 4), o = []; while (w.nextNode()) { const x = w.currentNode; if (x.data.trim() && !x.parentElement.closest('style, script, .tabulator, .pkg')) o.push(x.data.trim()); } return o.join(' '); }).join(' | ').replace(/\\s+/g, ' ').replace(/\\d+ (s|sec|min|h|hours?|minutes?) ago/g, '').replace(/\\d\\d?:\\d\\d(:\\d\\d)?( [AP]M)?/g, ''); })()`);
  await ev(`(() => { const d = document.querySelector('#tHealth details'); if (d) d.open = true; const f = document.querySelector('#tHealth details.adh-f'); if (f) f.open = true; })()`);
  await sleep(300);
  const openNow = () => ev(`[...document.querySelectorAll('#tHealth details.adh-f[open]')].map(d => d.dataset.f).join()`);
  const op = await openNow();
  const sizes = {}, again = [], differ = [];
  await go('st');   // the campaign list opened further above starts short again
  await go('trends');
  for (const [t, , name] of PAGES) {
    await go(t);
    if (t === 'trends') await ev(`(() => { const f = document.querySelector('#tHealth details.adh-f'); if (f) f.open = true; })()`);
    await quiet();
    const w0 = await words(t);
    await go('camp' === t ? 'st' : 'camp');
    sizes[t] = await ev(`(() => { const p = document.getElementById('${paneOf(t)}'); return { els: p.querySelectorAll('*').length, rows: p.querySelectorAll('tbody tr').length, grids: p.querySelectorAll('.tabulator').length }; })()`);
    const at = await asked();
    await go(t);
    await sleep(900);
    // (left out: the listing sync's own beat, and BSR Audit's daily snapshot, 30 s after the sign-in whatever page is open: its ranks, lh=bsr, as its bsrweeks; Product Performance's questions this stand-in has no answer to, so it asks again)
    const b = await asked(), extra = b.net.slice(at.net.length).concat(b.docs.slice(at.docs.length)).filter(x => !/^history\/|^bsrweeks\/|^matchBiz$|^matchAds$|^parents=|^lh=bsr&/.test(x));
    if (extra.length && t !== 'ppch') again.push([name, extra]);   // PPC History reads the shared list again on purpose when its copy is a minute old
    const w1 = await words(t);
    if (w0 !== w1) { let i = 0; while (w0[i] === w1[i]) i++; differ.push([name, w0.slice(Math.max(0, i - 40), i + 60), w1.slice(Math.max(0, i - 40), i + 60)]); }
    if (t === 'trends') ok('the suggestion that was open is open again', !!op && await openNow() === op, [op, await openNow()]);
  }
  ok('every page left: no table row and no grid stays behind', PAGES.every(([t]) => t === 'yoy' || (sizes[t].rows <= 3 && !sizes[t].grids)), sizes);
  ok('…coming back reads nothing again', again.length === 0, again);
  ok('…and shows the same words', differ.length === 0, differ);
  await go('camp');
  await ev(`location.hash = '#dash'`);
  await sleep(800);
  const left = JSON.parse(await ev(`JSON.stringify(${JSON.stringify(PAGES)}.map(p => document.getElementById(p[1]).querySelectorAll('*').length))`)).reduce((a, x) => a + x, 0);
  console.log(`  MEASURED page parts still held after all 11 pages were opened and left: ${left} (each page while open: ${JSON.parse(kept).map(x => x.join(' ')).join(', ')})`);
  ok('no error on any page', !H.errs.length, H.errs.slice(0, 4).join(' | '));
})().catch(e => { fail++; console.log('  FAIL the check stopped: ' + (e && e.stack || e)); }).finally(() => {
  if (H) H.stop();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
});

// What each page draws that is emptied when it is left (src/app/ads/ads-leave.js ADS_PARTS, read from the file).
function PARTS_OF() {
  try {
    const s = require('fs').readFileSync(require('path').join(__dirname, '..', 'src', 'app', 'ads', 'ads-leave.js'), 'utf8');
    return new Function(s.slice(s.indexOf('const ADS_PARTS'), s.indexOf('};', s.indexOf('const ADS_PARTS')) + 2) + ' return ADS_PARTS;')();
  } catch { return {}; }
}
