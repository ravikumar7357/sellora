/* OUR OWN TEST (never touched by the sync): THE LISTS MADE AT NIGHT (24 Dec 2026, PR 13): Today's list and the Campaign builder's ready words, made by the
 * server with the page's own code (scripts/night-run.js, src/app/ads/night-list.js, backend/src/modules/ads/timers/page-run.ts). Without a
 * browser, over the made-up accounts of ads-today-test.js and ads-builder-test.js. The same in a real browser: sellora-ads-night-chrome-test.js.
 *   SAME      the night's list and words are the page's own, line by line: every pick, with things snoozed and dismissed, with other targets, at
 *             five minutes to midnight and five past in California, at a month's end
 *   WHOLE     half a list is never made: a report that could not be read, a brand without figures, something new the page reads
 *   PAGE      Today and the Campaign builder open on the night's lists; an old, broken or foreign one leaves them exactly as before
 *   PEOPLE    what was snoozed, dismissed, launched or made again in the day stays, also when it was saved while the night's run was going
 *   PROCESS   started as the backend starts it: no key, no other file, its limits; a made-up account of about the real size
 * Nothing is sent anywhere.
 *   node tests/ads-night-test.js */
'use strict';
const fs = require('fs'), os = require('os'), path = require('path'), { pathToFileURL } = require('url');
const { app, settle, strip, richer, STOCK, J } = require('./ads-today-test.js');
const { caches: words } = require('./ads-builder-test.js');
const { nightRun, page: nightPage, CACHES, DOCS, LISTS } = require('../scripts/night-run.js');
const { nightFiles, nightVersion } = require('../scripts/night-version.js');
const FRONT = path.join(__dirname, '..'), V = nightVersion(FRONT), HOUR = 3600e3;
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 700) : '')); } };
const same = (name, a, b) => { const x = JSON.stringify(a), y = JSON.stringify(b); let i = 0; while (i < x.length && x[i] === y[i]) i++; ok(name, x === y, `${String(x).slice(Math.max(0, i - 80), i + 160)} … instead of … ${String(y).slice(Math.max(0, i - 80), i + 160)}`); };
const clone = x => JSON.parse(JSON.stringify(x)), text = x => (x === undefined ? null : JSON.stringify(x));

/* ---------- what the backend hands over: the caches, the stock and the documents of a made-up account ---------- */
const answers = (caches, store, more) => async (what, name) => {
  if (more) { const x = await more(what, name); if (x !== undefined) return x; }
  if (what === 'cache') return text(caches[name]);
  if (what === 'stock') { const d = store['stock/' + name]; return text(d ? { ok: true, brand: name, at: d.at, m: d.m, rsv: d.rsv, n: 1 } : { ok: true, brand: name, none: true }); }
  if (what === 'doc') return text(store[name]);
  return text(Object.entries(store).filter(([p]) => p.startsWith(name + '/')).map(([p, data]) => ({ id: p.split('/')[1], data })));
};
const night = (caches, store, o) => nightRun(Object.assign({ front: FRONT, ask: answers(caches, store, (o || {}).more) }, o || {}));
const clockOf = now => { const D = Date; return class extends D { constructor(...a) { if (a.length) super(...a); else super(now); } static now() { return now; } }; };

/* ---------- the open page: the sandbox of ads-today-test.js, with night-list.js in it ----------
 * o: { night: the two caches as the backend holds them, hold: true while the reports have not come in (some: a pattern of those that have), v: the page's version, … app()'s own } */
const NIGHT = ['ads/night-list.js'], BUILDER = ['ads/launch-file.js', 'ads/results-calc.js', 'ads/builder-calc.js', 'ads/builder-goals.js', 'ads/launched-calc.js', 'ads/builder.js', 'ads/launched.js', 'ads/builder-links.js'].filter(f => fs.existsSync(path.join(FRONT, 'src/app', f)));   // (builder-links: GitHub 77, once it is in)
function open(o) {
  o = Object.assign({ store: clone(STOCK), cache: richer() }, o);
  const gate = { p: null, go: null }, asked = [], wait = ms => new Promise(z => setTimeout(z, ms));
  // (late: the backend's address comes a moment after the page asks for it, as right after a sign-in; whoever waits looks every 20 ms, brand-analytics.js)
  let there = !o.late; if (o.late) setTimeout(() => { there = true; }, 10);
  const api = async () => { while (!there) await wait(20); };
  if (o.hold) gate.p = new Promise(r => { gate.go = r; });
  const files = (o.old ? BUILDER : BUILDER.concat(NIGHT)).concat(o.files2 || []), now = o.now ? { Date: clockOf(o.now) } : {};
  const C = app(Object.assign({}, o, { files, vals: Object.assign({ cbBrand: 'ALL' }, o.vals), globals: Object.assign({
    LR_FYP: { SP: null, CPC: null }, lmGet: () => null, lmSettled: async () => {}, pxImages: async () => {}, pxCatFill: async () => {}, pxCatOf: () => '', onNewBackend: () => true, baApiWait: api,
    baCallNet: async q => { if (o.late) await api(); asked.push(q.cache); const x = (o.night || {})[q.cache]; if (o.nightFails) throw new Error('timed out'); if (!x) throw new Error(`nothing cached for "${q.cache}" yet`); return { ok: true, name: q.cache, data: clone(x) }; },
    baCall: async p => { if (o.late) { await wait(12); await api(); } asked.push(p.cache); if (gate.p && !(o.some && o.some.test(p.cache))) await gate.p; if (o.cache[p.cache]) return { ok: true, data: clone(o.cache[p.cache]) }; throw new Error('nothing cached'); },
    getDocs: async c => { const p = String((c && c.path) || ''); return { docs: Object.entries(o.store).filter(([k]) => p && k.startsWith(p + '/')).map(([k, d]) => ({ id: k.split('/')[1], data: () => clone(d) })) }; },
  }, now, o.globals || {}) }));
  C.run(`window.SELLORA_NIGHT_V = ${JSON.stringify(o.v === undefined ? V : o.v)};`);
  return Object.assign(C, { nightAsked: asked, release: async () => { if (gate.go) gate.go(); gate.p = null; await settle(200); } });
}
const today = async o => { const C = open(o); C.run('$(\'paneToday\').classList.remove(\'hide\'); ensureToday();'); await settle(o.hold ? 40 : 200); return C; };
const builder = async o => { const C = open(Object.assign({ cache: words() }, o)); C.run('$(\'paneCbuild\').classList.remove(\'hide\'); ensureBuilder();'); await settle(o.hold ? 40 : 200); return C; };
const TDY = C => C.els.tdyMain.innerHTML, WAIT = C => ((/tdy-wait"[^>]*>([^<]*)</.exec(TDY(C)) || [])[1] || '').replace(/&#39;/g, '\''), lines = h => (h.match(/<article[\s\S]*?<\/article>|<div class="tdy-row"[\s\S]*?<\/div><\/div>/g) || []).map(strip);
const keep = (C, pick) => J(C, `(() => { TDY.brand = '${pick}'; TDY.R = null; const T = tdyMake(), H = TDY.H; return { day: sdToday(), data: H.at, from: H.win.from, to: H.win.to, na: H.na.length, u: ST.costs ? 1 : 0, s: ADSH.stockReady(), stake: Math.round(T.stake), list: tdyBrief(T) }; })()`);
const inCache = r => ({ adTodayList: r.today, adReadyWords: r.words });

if (require.main === module) (async () => {
  let slow = null;
  console.log('== SAME: the page\'s own list, line by line ==');
  {
    const C = await today({}), r = await night(richer(), clone(STOCK));
    for (const pick of ['ALL', 'SP', 'CPC']) same(`Today, ${pick === 'ALL' ? 'both brands' : pick}: the same ${r.today.b[pick].list.length} lines, money at stake and days`, r.today.b[pick], keep(C, pick));
    ok('…and there is something in it for every kind of line there is a figure for', r.today.b.ALL.list.length >= 9 && new Set(r.today.b.ALL.list.map(x => x.i)).size === r.today.b.ALL.list.length);
    ok('made by this version of the page, for the targets of now, dated from before its figures were read', r.v === V && r.today.v === V && r.today.tg === J(C, 'atgKey()') && Math.abs(Date.now() - r.today.when) < 60e3);
    // put away on Today and on Search Term Analysis: out of both
    const marks = J(C, `(() => { const now = Date.now() - 60000, k = r => mkId('st', r); return { [mkId('today', 'SP|lower')]: ['snooze', now, now + 6e8, 'Asha', 'today', 'SP', 'x', ''], [mkId('today', 'CPC|burn')]: ['dismiss', now, 0, 'Asha', 'today', 'CPC', 'x', 'none'],
      [k(TDY.T.list.find(a => a.id === 'scale').rows[0].at[0][1])]: ['dismiss', now, 0, 'Asha', 'st', 'SP', 'x', ''] }; })()`);
    const store = Object.assign(clone(STOCK), { 'history/adsmarks': { marks, up: 1 } }), M = await today({ store: clone(store) }), m = await night(richer(), clone(store));
    same('with a line snoozed, one dismissed and a word dismissed on another page: the same', ['ALL', 'SP', 'CPC'].map(p => m.today.b[p]), ['ALL', 'SP', 'CPC'].map(p => keep(M, p)));
    ok('…and those are out of it', !m.today.b.SP.list.some(x => x.i === 'lower') && m.today.b.ALL.list.find(x => x.i === 'scale').n === r.today.b.ALL.list.find(x => x.i === 'scale').n - 1, m.today.b.ALL.list);
    // other targets, one brand without one
    const tg = Object.assign(clone(STOCK), { 'adsSettings/SP': { fallbackTgt: 18, fallbackBe: 40 }, 'adsSettings/CPC': {} }), T = await today({ store: clone(tg) }), t = await night(richer(), clone(tg));
    same('with other targets, and one brand that has none: the same', ['ALL', 'SP', 'CPC'].map(p => t.today.b[p]), ['ALL', 'SP', 'CPC'].map(p => keep(T, p)));
    ok('…judged by those: another key, another list', t.today.tg !== r.today.tg && JSON.stringify(t.today.b.SP) !== JSON.stringify(r.today.b.SP));
    // every ACoS on and around the edges of the targets (14% and 16%: exactly on it, a hair over, three quarters of it, just under)
    const edge = [14, 14.04, 14.06, 10.5, 10.44, 13.9, 16, 16.04, 16.06, 12, 11.94, 15.99, 35, 25, 24.94], EC = richer(); let en = 0;
    for (const n of ['adGroup', 'srchTerm', 'targeting', 'stSettled', 'tgtSettled', 'stRecent', 'tgtRecent', 'plcSettled']) Object.values((EC[n] || {}).d || {}).forEach(x => (x.rows || []).forEach(r => { if (r.s > 0 && r.sp > 0) { r.s = Math.round(r.sp / edge[en % edge.length] * 1e4) / 100; en++; } }));
    const es = Object.assign(clone(STOCK), { 'adsSettings/SP': { fallbackTgt: 14, fallbackBe: 40 }, 'adsSettings/CPC': { fallbackTgt: 16, fallbackBe: 40 } }), EP = await today({ store: clone(es), cache: clone(EC) }), er = await night(clone(EC), clone(es));
    same(`${en} figures on the edges of the targets: the same lists`, ['ALL', 'SP', 'CPC'].map(p => er.today.b[p]), ['ALL', 'SP', 'CPC'].map(p => keep(EP, p)));
    // the document a person's visit keeps (history/adstoday) against the night's, whole: the targets' key in the very same form
    const bare = clone(STOCK); delete bare['adsSettings/SP']; delete bare['adsSettings/CPC'];
    const none = Object.assign(clone(bare), { 'adsSettings/SP': { brandTerms: ['ridhi'] }, 'adsSettings/CPC': {} }), half = Object.assign(clone(bare), { 'adsSettings/SP': { fallbackTgt: 17.5, fallbackBe: 40 } });
    for (const [what, st] of [['both brands with a target', clone(STOCK)], ['one brand without a target', clone(tg)], ['neither with one', none], ['a target of 17.5, and a brand never saved', half]]) {
      const store = clone(st), P = await today({ store }); await new Promise(z => setTimeout(z, 30)); await settle(20);
      const n = await night(richer(), clone(st)), kept = store['history/adstoday'] || {}, { when, by, ...rest } = kept;
      same(`${what}: what the page keeps and what the night makes are the same, the targets' key too (${n.today.tg})`, Object.assign({ tg: n.today.tg }, n.today.b.ALL), Object.assign({ tg: undefined }, rest));
      ok('…and the page goes by it', when > 0 && !!by && P.run(`NITE.today.d = ${JSON.stringify(n.today)}; !!niteToday('ALL')`) === true);
    }
  }
  {
    const st = { 'stock/SP': { at: new Date().toISOString(), m: { 'NAP-1': 900 }, rsv: {} }, 'stock/CPC': { at: new Date().toISOString(), m: { 'PIL-1': 800 }, rsv: {} }, 'adsSettings/SP': { brandTerms: ['ridhi'], fallbackTgt: 30, fallbackBe: 45 }, 'adsSettings/CPC': { brandTerms: ['ridhi'], fallbackTgt: 30, fallbackBe: 45 },
      'adsActions/x1': { id: 'x1', kind: 'exact', status: 'pending', brand: 'SP', term: 'cotton napkins', at: Date.now() - 1e6, up: 1, dest: { ag: 'nexact' } } };
    const C = await builder({ store: clone(st) }), r = await night(words(), clone(st)), N = J(C, 'NITE_W');
    const own = b => J(C, `(() => { const M = cbModel(), all = M.words.filter(w => w.brand === '${b}'); return { n: all.length, box: cbBoxes(all), ready: all.filter(w => !w.why).map(w => [w.key, w.t, w.o, w.c, w.sp, w.s, w.pk, w.box, w.kinds, w.offx ? 1 : 0, w.cps, w.tgt]) }; })()`);
    for (const b of ['SP', 'CPC']) same(`Campaign builder, ${b}: the same five boxes and ${r.words.b[b].words.length} ready words, every figure`, { n: r.words.b[b].n, box: r.words.b[b].box, ready: r.words.b[b].words.map(w => w.slice(0, 12)) }, own(b));
    ok('…with a word that waits in the review list left out of the ready ones, on both', N.length === 13 && r.words.b.SP.words.length >= 2 && !r.words.b.SP.words.some(w => w[1] === 'cotton napkins') && J(C, 'cbModel().words.find(w => w.t === \'cotton napkins\').why') === 'launch', r.words.b.SP.words.map(w => w[1]));
  }
  {
    // the last evening of November in California, and ten minutes on: the 1st of December, 13:25 in India
    const base = richer(), T0 = J(open({}), 'sdToday()'), days = Math.round((Date.parse('2026-11-30') - Date.parse(T0)) / 864e5);
    const move = x => JSON.parse(JSON.stringify(x).replace(/\b(20\d\d-\d\d-\d\d)(?=[T"])/g, d => new Date(Date.parse(d) + days * 864e5).toISOString().slice(0, 10)));
    const C0 = move(base), S0 = move(STOCK);
    for (const [now, day, say] of [['2026-12-01T07:55:00Z', '2026-11-30', 'five minutes to midnight on the last of November'], ['2026-12-01T08:05:00Z', '2026-12-01', 'five past midnight, the first of December']]) {
      const at = Date.parse(now); Object.values(C0).forEach(c => { if (c.at) c.at = new Date(at - 2 * HOUR).toISOString(); });
      const C = await today({ now: at, cache: clone(C0), store: clone(S0) }), r = await night(clone(C0), clone(S0), { now: () => at });
      same(`${say} in California: the same list as the page then`, ['ALL', 'SP', 'CPC'].map(p => r.today.b[p]), ['ALL', 'SP', 'CPC'].map(p => keep(C, p)));
      ok(`…its day by Amazon's clock is ${day}`, r.today.b.ALL.day === day && r.today.when === at, r.today.b.ALL.day);
    }
    // the clocks change (1 November 2026, 2 AM in California): no hour is lost or counted twice
    for (const now of ['2026-11-01T08:30:00Z', '2026-11-01T09:30:00Z', '2026-11-02T07:59:00Z', '2026-11-02T08:01:00Z']) {
      const at = Date.parse(now), r = await night(clone(C0), clone(S0), { now: () => at }), want = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(at);
      ok(`around the change of the clocks (${now}): the day is ${want}`, r.today.b.ALL.day === want, r.today.b.ALL.day);
    }
  }
  {
    // the listing cache: a listing out of Amazon's search is a line of its own, and each product's type its name
    const C = richer(), st = clone(STOCK), IST = t => new Date(t + 5.5 * HOUR).toISOString().slice(0, 16).replace('T', ' '), now = Date.now();
    const rec = (sku, asin, as, more) => Object.assign({ sku, asin, as, pt: 'TABLE_RUNNER', sp: ['size'], t: 'A runner', bl: ['one', 'two'], d: 'words', kw: 'words', hl: ['x'], img: { MAIN: 'https://m.media-amazon.com/images/I/1.jpg' }, va: {}, iss: [], readAt: now - HOUR }, more || {});
    const cat = { finishedAt: IST(now - HOUR), kind: 'full', v: 2, parts: { listings: { SP: ['lmListings_SP_1_0'], CPC: ['lmListings_CPC_1_0'] }, catalog: { SP: ['lmCatalog_SP_1_0'] } }, aplus: { SP: { tab: 'lmAplus_SP' } }, lastFull: { finishedAt: IST(now - HOUR), brands: ['SP', 'CPC'], gaveUp: [] } };
    Object.assign(C, { lmMeta: cat, lmListings_SP_1_0: { items: { 'RUN-01': rec('RUN-01', 'B0RUNNER01', 'BUYABLE'), 'NAP-01': rec('NAP-01', 'B0NAPKIN01', 'BUYABLE,DISCOVERABLE') } }, lmListings_CPC_1_0: { items: { 'CPC-NAVY-18': rec('CPC-NAVY-18', 'B0CPCNAVY1', 'BUYABLE,DISCOVERABLE') } } });
    const r = await night(C, st), bare = clone(C);
    ['SP', 'CPC'].forEach(b => Object.values(bare[`lmListings_${b}_1_0`].items).forEach(x => ['bl', 'd', 'kw', 'hl', 'img'].forEach(k => { delete x[k]; })));
    const s = r.today.b.ALL.list.find(x => x.i === 'sup'), q = await night(bare, st);
    ok('a listing out of Amazon\'s search is a line of its own, and that check is no longer missing', !!s && s.n === 1 && s.b === 'SP' && r.today.b.ALL.na === 1, r.today.b.ALL);
    ok('a product is named by what it is', r.words.b.SP.words.every(w => /^(Table runner|B0)/.test(w[12])) && r.words.b.SP.words.some(w => w[12] === 'Table runner'), r.words.b.SP.words);
    ok('Amazon\'s catalogue pages and the A+ are not asked for', !r.asked.some(a => /lmCatalog|lmAplus/.test(a)), r.asked.join(', '));
    // (withoutTexts: with the texts in the cache or not, the same)
    same('without the listings\' texts and pictures: the same lists', [r.today.b, r.words.b], [q.today.b, q.words.b]);
    const gone = async (f, w) => { const x = clone(C); f(x); try { await night(x, st); return 'made'; } catch (e) { return w.test(e.message) ? 'none' : e.message; } };
    same('a part of the listing cache is missing for a moment, or one brand\'s: no list; no listing cache at all: made without that check, as the page', [await gone(x => { x.lmMeta.parts.listings.SP.push('lmListings_SP_2_1'); }, /listing statuses: 1 of 3 cache parts/), await gone(x => { delete x.lmListings_CPC_1_0; }, /listing statuses: /), await gone(x => { delete x.lmMeta; }, /x/)], ['none', 'none', 'made']);
  }

  console.log('== WHOLE: half a list is never made ==');
  {
    const no = async (name, why, more, C, st) => { let e = ''; try { await night(C || richer(), st || clone(STOCK), { more }); } catch (x) { e = x.message; } ok(name, why.test(e), e || 'made one'); };
    const down = re => (w, n) => { if (re.test(w + ' ' + n)) throw new Error('database down'); };
    // (this one asks again for 20 seconds, as the page does: it runs beside all the checks that follow)
    slow = no('the search terms could not be read: no list', /could not read .*cache srchTerm: database down/, down(/^cache srchTerm$/));
    await Promise.all([
      no('the targets could not be read: no list', /could not read doc adsSettings\/SP: database down/, down(/^doc adsSettings\/SP$/)),
      no('what is snoozed could not be read: no list', /could not read doc history\/adsmarks: database down/, down(/^doc history\/adsmarks$/)),
      no('the review list could not be read: no list', /could not read list adsActions: database down/, down(/^list adsActions$/)),
      no('the stock could not be read: no list (the page would leave its checks out)', /could not read stock CPC: database down/, down(/^stock CPC$/)),
      no('the unit costs could not be read: no list', /could not read doc audit\/costs: database down/, down(/^doc audit\/costs$/)),
      no('the listing statuses could not be read: no list', /could not read doc imgsnap\/SP: database down/, down(/^doc imgsnap\/SP$/)),
    ]);
    let n = 0;
    const r = await night(richer(), clone(STOCK), { more: (w, x) => { if (x === 'stSettled' && ++n === 1) throw new Error('a hiccup'); } });
    ok('a report read at the second try is fine', r.today.b.ALL.list.length === 9 && n === 2, r.today.b.ALL);
    // the page starts to read something new: said by name, never left out
    const P = nightPage({ front: FRONT, ask: async () => null });
    await P.run('getDoc(doc(db, \'adsSettings\', \'NEW\')).catch(() => 0)'); await P.run('baCallNet({ cache: \'brandNew\' }).catch(() => 0)'); await P.run('getDocs(collection(db, \'reimbCases\')).catch(() => 0)');
    same('anything not on its lists is refused, and named', P.missing, ['the document adsSettings/NEW', 'the backend\'s cache brandNew', 'the collection reimbCases']);
    await P.run('setDoc(doc(db, \'history\', \'adsmarks\'), { marks: { a: [\'snooze\', 1, 2] } }, { merge: true })');
    ok('what its code saves stays in it: read back there, and nothing goes out but the read before it', JSON.parse(await P.run('getDoc(doc(db, \'history\', \'adsmarks\')).then(s => JSON.stringify(s.data()))')).marks.a[2] === 2 && P.asked.join() === 'doc history/adsmarks', P.asked);
  }
  {
    const late = richer(); delete late.adGroup.d.CPC; delete late.stSettled.d.CPC; delete late.srchTerm.d.CPC;
    const r = await night(late, clone(STOCK));
    ok('one brand\'s reports did not come: only the other brand\'s lists are made, and none for both together', Object.keys(r.today.b).join() === 'SP' && Object.keys(r.words.b).join() === 'SP', [Object.keys(r.today.b), Object.keys(r.words.b)]);
    const old = richer(); [old.srchTerm, old.stSettled].forEach(c => { c.at = new Date(Date.now() - 40 * HOUR).toISOString(); });
    const o = await night(old, clone(STOCK)), C = await today({ cache: clone(old) });
    same('search terms from two nights ago: the list is still the page\'s own', o.today.b.ALL, keep(C, 'ALL'));
    ok('…and no word is called ready', !Object.keys(o.words.b).length);
  }

  console.log('== PAGE: opening on the night\'s lists ==');
  const N = inCache(await night(richer(), clone(STOCK)));
  {
    const C = await today({ night: N, hold: true }), h = TDY(C);
    ok('Today opens on it while the reports are read, and says so', /9 things/.test(strip(h)) && /^Reading last night's figures… This is the list of \d+ \w+, \d\d:\d\d\.$/.test(WAIT(C)) && J(C, 'TDY.st') === 'loading', WAIT(C));
    ok('…to look at: its buttons come with the figures', (h.match(/data-tdyoff/g) || []).length > 0 && (h.match(/data-tdyoff="\w+" data-id="\w+"(?! disabled)/g) || []).length === 0);
    ok('…and the menu\'s count is there', C.badge.n === 9, C.badge);
    C.run('$(\'tdyBrand\').value = \'SP\'; renderToday();');
    ok('one brand picked: that brand\'s own list, at once', strip(TDY(C)).startsWith(`${N.adTodayList.b.SP.list.length} things`) && lines(TDY(C)).length >= 5, strip(TDY(C)).slice(0, 80));
    C.run('$(\'tdyBrand\').value = \'ALL\'; renderToday();');
    const was = lines(TDY(C)).map(x => x.replace(/, FC transfer not known/, ''));
    C.run('var T0 = STS.SP.fallbackTgt; STS.SP.fallbackTgt = 12; STS.stamp++; renderToday();');
    ok('a target is changed while it is on the screen: the night\'s list goes, the page waits for its figures', !/things? to do/.test(strip(TDY(C))) && C.run('niteToday(\'ALL\')') === null, strip(TDY(C)).slice(0, 80));
    C.run('STS.SP.fallbackTgt = T0; STS.stamp++; renderToday();');
    await C.release();
    same('the figures are in: the same lines, now with their buttons', lines(TDY(C)).map(x => x.replace(/, FC transfer not known/, '')), was);
    ok('…live', J(C, 'TDY.st') === 'ready' && !WAIT(C) && !/disabled/.test(TDY(C).replace(/data-tdychip="\w*" aria-pressed="false" disabled/g, '')));
  }
  {
    // the backend never answers about the night's list: the menu's count and the Overview's card go on without it
    const waits = [], C = open({ files2: ['ads/ads-cards.js'], globals: { setTimeout: (f, ms) => { waits.push(ms); return setTimeout(f, 0); } } });
    C.run('var come, came = 0; NITE.today.p = new Promise(r => { come = r; }); NITE.today.t = Date.now();');
    await C.run('niteSoon(\'today\', () => { came++; })');
    ok('the backend never answers about it: who can do without it waits three seconds, no longer', waits.join() === '3000' && C.run('came') === 0, waits);
    C.run('come();'); await settle(5);
    ok('…and draws again when the answer comes after all', C.run('came') === 1);
    C.run('came = 0; NITE.today.p = Promise.resolve();'); await C.run('niteSoon(\'today\', () => { came++; })'); await new Promise(z => setTimeout(z, 20));
    ok('…once is enough when it came in time', C.run('came') === 0);
    ok('…that is the count in the menu and the Overview\'s card; no page waits for its answer', ['today.js', 'ads-cards.js', 'builder.js'].every(f => !/await niteLoad|await Promise\.all\(\[niteLoad/.test(fs.readFileSync(path.join(FRONT, 'src/app/ads', f), 'utf8')))
      && /niteSoon\('today', ovcFirstAgain\)/.test(fs.readFileSync(path.join(FRONT, 'src/app/ads/ads-cards.js'), 'utf8')) && !/niteLoad\(/.test(fs.readFileSync(path.join(FRONT, 'src/app/ads/ads-cards.js'), 'utf8')));
  }
  {
    // an account with one brand
    const one = await today({ night: N, hold: true, brands: ['CPC'], vals: { tdyBrand: 'CPC' } });
    ok('an account with one brand opens on that brand\'s list, and its menu counts that', strip(TDY(one)).startsWith(`${N.adTodayList.b.CPC.list.length} things`) && one.badge.n === N.adTodayList.b.CPC.list.length, [strip(TDY(one)).slice(0, 60), one.badge]);
    const less = clone(N); less.adTodayList.b.CPC.list.pop();
    const live1 = await today({ night: less, hold: true, brands: ['CPC'], vals: { tdyBrand: 'CPC' } }), n1 = live1.badge.n;
    await live1.release();
    ok('…and once its figures are in, the menu counts what the page says', n1 === N.adTodayList.b.CPC.list.length - 1 && live1.badge.n === J(live1, 'TDY.T.list.length') && live1.badge.n === n1 + 1, [n1, live1.badge]);
    ok('…and is never shown the list of both', one.run('niteToday(\'ALL\')') === null && one.run('niteToday(\'SP\')') === null && !/"SP/.test(J(one, 'niteToday(\'CPC\')').list.map(x => x.b).join()));
  }
  {
    // the break-even in Lists & settings is changed after the night: a term over it is cut back, so the list may be another
    const be = Object.assign(clone(STOCK), { 'adsSettings/SP': Object.assign(clone(STOCK['adsSettings/SP'] || {}), { fallbackBe: 22 }) }), when = N.adTodayList.when + HOUR / 2, own = { 'history/adstoday': Object.assign(clone(N.adTodayList.b.ALL), { when, by: 'Asha', tg: N.adTodayList.tg }) };
    for (const [what, more] of [['the night\'s list', {}], ['nor one a visit kept', own]]) {
      const C = await today({ night: N, hold: true, store: Object.assign(clone(be), clone(more)), files2: ['ads/ads-cards.js'] });
      ok(`another break-even since: ${what} is not opened on, here or on the Overview; the menu\'s count stays`, !/things? to do/.test(strip(TDY(C))) && J(C, `(() => { OVC.asked = 'in'; const F = ovcFirstOf('ALL'); return !!(F && /made/.test(F.when)); })()`) === false && J(C, '(tdyBadge(), 1)') && C.badge.n === 9, [strip(TDY(C)).slice(0, 80), C.badge]);
    }
    const n = await night(richer(), clone(be)), C = await today({ night: inCache(n), hold: true, store: clone(be) });
    ok('…and the next night\'s is', n.today.tg !== N.adTodayList.tg && /things? to do/.test(strip(TDY(C))), [n.today.tg, N.adTodayList.tg]);
    ok('a break-even that nobody typed follows from the target: the key is the target\'s alone', !/\//.test((await night(richer(), Object.assign(clone(STOCK), { 'adsSettings/SP': { fallbackTgt: 14 }, 'adsSettings/CPC': { fallbackTgt: 16 } }))).today.tg));
  }
  {
    // unit costs are saved: a list made with them is for who may see them
    const wk = n => { const d = new Date(Date.now() - (n * 7 + 7) * 864e5); d.setUTCDate(d.getUTCDate() - d.getUTCDay()); return d.toISOString().slice(0, 10); }, weeks = [4, 3, 2, 1].map(wk), as = { B0RUNNER01: 'SP', B0NAPKIN01: 'SP', B0CPCNAVY1: 'CPC' };
    const cst = Object.assign(clone(STOCK), { 'audit/costs': { c: Object.fromEntries(Object.keys(as).map(a => [a, { c: 9 }])), at: '2026-12-01 10:00' }, 'audit/weekly': { weeks, at: 'x', chunks: 1, doneWeeks: {} },
      'weeklyrows/0': { r: Object.fromEntries(Object.entries(as).map(([a, brand]) => [a, { brand, weeks: Object.fromEntries(weeks.map(w => [w, { u: 70, rev: 1750, spend: 200 }])) }])) } });
    const n = inCache(await night(richer(), clone(cst))), L = n.adTodayList.b, ST0 = clone(STOCK);
    ok('a list made with unit costs says so, one made without them too', ['ALL', 'SP', 'CPC'].every(p => L[p].u === 1 && N.adTodayList.b[p].u === 0) && JSON.stringify(L.ALL.list) !== JSON.stringify(N.adTodayList.b.ALL.list), [L.ALL.list, N.adTodayList.b.ALL.list]);
    const see = async (me, o) => { const C = await today(Object.assign({ night: n, hold: true, me, store: clone(ST0), files2: ['ads/ads-cards.js'] }, o)); C.run('tdyBadge();'); return [/things? to do/.test(strip(TDY(C))), J(C, '[\'ALL\', \'SP\', \'CPC\'].map(p => { OVC.asked = \'in\'; const F = ovcFirstOf(p); return !!(F && /made/.test(F.when)); })'), C.badge.n, C]; };
    // (it is made with the FBA stock too, as every night's list: the account must be one that may read that as well, 24 Dec 2026)
    for (const [who, me, want] of [['no right to them', { admin: false, tabs: ['st', 'trends', 'health'] }, false], ['the Profit right', { admin: false, tabs: ['st', 'profit', 'health'] }, true], ['the Audit right', { admin: false, tabs: ['st', 'audit', 'age'] }, true],
      ['the Profit right, but not the right to the stock', { admin: false, tabs: ['st', 'profit'] }, false], ['an admin', { admin: true }, true]]) {
      const x = await see(me);
      ok(`${who}: ${want ? 'opens on it' : 'does not open on it, for any brand, here or on the Overview, and waits for its own figures'}; the menu says how many things there are`, x[0] === want && x[1].every(y => y === want) && x[2] === L.ALL.list.length, x.slice(0, 3));
      if (!want) { const C = x[3]; await C.release(); const P = await today({ me, store: clone(ST0) }); same('…which are then those it has without the night\'s list', [J(C, 'TDY.st'), lines(TDY(C))], ['ready', lines(TDY(P))]); }
    }
    ok('a night without unit costs is for everybody who may read the stock', (await see({ admin: false, tabs: ['st', 'trends', 'health'] }, { night: N }))[0] && (await see({ admin: false, tabs: ['st', 'trends', 'age'] }, { night: N }))[0]);
    {
      // the night's list names products out of stock and running low: an account that may not read the stock does not open on it, here or on the Overview
      const me = { admin: false, tabs: ['st', 'trends'] }, x = await see(me, { night: N }), C = x[3];
      ok('…and not for one that may not: it waits for its own figures, for any brand; the menu still says how many things there are', N.adTodayList.b.ALL.s === 1 && x[0] === false && x[1].every(y => y === false) && x[2] === N.adTodayList.b.ALL.list.length, x.slice(0, 3));
      await C.release();
      const P = await today({ me, store: clone(ST0) });
      same('…which are then those it has without the night\'s list, with no stock check in them', [J(C, 'TDY.st'), lines(TDY(C)), /out-of-stock|Restock/.test(strip(TDY(C)))], ['ready', lines(TDY(P)), false]);
    }
    // the list a visit keeps, for both brands: the same rule, also with the night's switched off
    const kept = (u, s) => ({ store: Object.assign(clone(STOCK), { 'history/adstoday': Object.assign(clone(L.ALL), { u, s, when: n.adTodayList.when + 1000, by: 'Asha', tg: n.adTodayList.tg }) }), night: {} }), no = { admin: false, tabs: ['st', 'trends', 'health'] };
    ok('a list that a visit kept with unit costs: not for an account without the right, one that does not say neither; made without them it is', !(await see(no, kept(1, 1)))[0] && !(await see(no, kept(undefined, 1)))[0] && (await see(no, kept(0, 1)))[0] && (await see({ admin: true }, kept(1, 1)))[0] && (await see({ admin: true }, kept(undefined, undefined)))[0]);
    const dry = { admin: false, tabs: ['st', 'profit'] };
    ok('…and one kept with the FBA stock: not for an account that may not read the stock, one that does not say neither; made without it, it is', !(await see(dry, kept(0, 1)))[0] && !(await see(dry, kept(0, undefined)))[0] && (await see(dry, kept(0, 0)))[0] && (await see(no, kept(0, 1)))[0]);
    const D = open({ store: clone(STOCK), night: n });
    ok('one made without them, from the same reports, does not stand before the night\'s made with them, for who may see them', D.run(`NITE.today.d = ${JSON.stringify(n.adTodayList)}; STS.where = 'fs'; STS.SP = ${JSON.stringify(STOCK['adsSettings/SP'] || {})}; STS.CPC = ${JSON.stringify(STOCK['adsSettings/CPC'] || {})}; TDY.saved = ${JSON.stringify(Object.assign(clone(L.ALL), { u: 0, when: n.adTodayList.when + 1000, by: 'x', tg: n.adTodayList.tg }))}; tdyKept('ALL').night`) === 1);
  }
  {
    // the Overview's Actions at a Glance: the same list as Today opens on
    const C = await today({ night: N, hold: true, files2: ['ads/ads-cards.js'] }), of = p => J(C, `(() => { OVC.asked = 'in'; const F = ovcFirstOf('${p}'); return F && { list: F.list.map(x => [x.id, x.n, x.v]), of: F.of, when: F.when }; })()`);
    for (const p of ['ALL', 'SP']) same(`the Overview's Actions at a Glance, ${p}: the night's list too, in the same order`, (of(p) || {}).list, N.adTodayList.b[p].list.map(x => [x.i, x.n, x.v]));
    ok('…with the day and time it was made', /^Today's list, made \d+ \w+ at \d\d:\d\d$/.test(of('ALL').when), of('ALL').when);
  }
  // what the page looks like without the night's lists: the page as it was before this file (o.old), at each moment
  const looks = async o => { const C = await today(o), a = TDY(C) + '|' + WAIT(C) + '|' + (C.badge.n || 0); await C.release(); return [a, TDY(C) + '|' + WAIT(C) + '|' + C.badge.n + '|' + C.badge.words, C.writes.join()]; };
  {
    const before = await looks({ old: true, hold: true }), day = Date.now() - 10 * HOUR, mine = Object.assign(clone(STOCK), { 'history/adstoday': { when: day, day: 'x', by: 'Asha', data: 'y', tg: N.adTodayList.tg, from: '', to: '', na: 0, stake: 700, list: [{ i: 'burn', n: 3, v: 70, b: 'SP', t: 'No order in 30 days~bad' }] } });
    const before2 = await looks({ old: true, hold: true, store: clone(mine) });
    ok('(before this, the page waited, or opened on the list a person\'s visit left)', !/things? to do/.test(before[0]) && /1 thing/.test(before2[0]));
    const odd = f => { const x = clone(N); f(x.adTodayList, x); return x; }, cases = {
      'the switch is off (nothing cached)': {}, 'the backend does not answer': { nightFails: true, night: N },
      'made more than 36 hours ago': { night: odd(d => { d.when -= 37 * HOUR; }) }, 'made for other targets': { night: odd(d => { d.tg = '1|10-20|10-20'; }), count: 1 },
      'made by another version of the page': { night: odd(d => { d.v = 'aaaaaaaaaaaaaaaa'; }) }, 'a page that does not know its own version': { night: odd(d => { d.v = ''; }), v: '' },
      'no list in it': { night: odd(d => { d.b.ALL.list = null; }) }, 'a kind of line this page does not know': { night: odd(d => { d.b.ALL.list[0].i = 'zzz'; }) }, 'a figure that is not one': { night: odd(d => { d.b.ALL.list[0].v = null; d.b.ALL.stake = 'x'; }) },
      'not an object': { night: { adTodayList: 'x' } }, 'cut off': { night: odd(d => { delete d.b; }) }, 'dated in the future': { night: odd(d => { d.when += HOUR; }) },
    };
    for (const [name, o] of Object.entries(cases)) {
      const { count, ...x } = o, a = await looks(Object.assign({ hold: true }, x)), b = await looks(Object.assign({ hold: true, store: clone(mine) }, x));
      const cut = l => (count ? [l[0].replace(/\|\d+$/, ''), l[1], l[2]] : l);      // (its count alone is used, as with the kept list: today.js tdyBadge)
      ok(`${name}: Today is exactly as before, with and without a kept list`, JSON.stringify([cut(a), cut(b)]) === JSON.stringify([cut(before), cut(before2)]), [a[0].slice(-120), before[0].slice(-120), b[0].slice(-60), before2[0].slice(-60)]);
    }
  }
  {
    const W = words(), st = { 'adsSettings/SP': { brandTerms: ['ridhi'], fallbackTgt: 30, fallbackBe: 45 }, 'adsSettings/CPC': { brandTerms: ['ridhi'], fallbackTgt: 30, fallbackBe: 45 } }, B = inCache(await night(W, clone(st)));
    const show = C => ({ boxes: strip(C.els.cbBoxes.innerHTML), rows: (C.els.cbBody.innerHTML.match(/<tr class="cb-row[\s\S]*?<\/tr>/g) || []).map(strip), msg: C.els.cbMsg.textContent || '' });
    const C = await builder({ night: B, hold: true, store: clone(st) }), a = show(C);
    ok('the Campaign builder opens on the boxes and the ready words, and says of when', a.rows.length === B.adReadyWords.b.SP.words.length + B.adReadyWords.b.CPC.words.length && /^Reading last night's figures… These are the words of \d+ \w+, \d\d:\d\d\.$/.test(a.msg), a);
    ok('its words were asked for before any report', C.nightAsked[0] === 'adReadyWords' && C.nightAsked.length > 3, C.nightAsked);
    const late = [await builder({ night: B, hold: true, late: true, store: clone(st) }), await today({ night: N, hold: true, late: true })]; await new Promise(z => setTimeout(z, 90)); await settle(40);
    ok('…also when the page opens before the backend\'s address is known, on both pages', ['adReadyWords', 'adTodayList'].every((k, i) => { const l = late[i].nightAsked, at = l.indexOf(k); return at >= 0 && at < 5 && at < l.indexOf('srchTerm') && l.length > 8; }), late.map(x => x.nightAsked));
    const H = await builder({ night: B, hold: true, some: /^(srchTerm|targeting|adGroup)$/, store: clone(st) });
    ok('the first reports are in, the others not yet: it still stands on the night\'s words, not on half the figures', H.run('staHave()') && JSON.stringify(show(H)) === JSON.stringify(a), show(H));
    await H.release(); ok('…and then on the live ones', H.run('CB.ready') === true && H.els.cbMsg.innerHTML === '' && show(H).rows.length === a.rows.length, show(H));
    ok('…without a button that works before the figures are in', C.run('CB_NIGHT') === true && /cbNightDraw[\s\S]*?querySelectorAll\('\[data-cbgo\], \[data-cbtick\], \[data-cball\]'\)\.forEach\(x => \{ x\.disabled = true; \}\)/.test(fs.readFileSync(path.join(FRONT, 'src/app/ads/builder.js'), 'utf8')));
    C.run('CB.q = \'dinner\'; renderBuilder();');
    ok('…and can be searched', show(C).rows.length === 1 && /dinner napkins/.test(show(C).rows[0]), show(C).rows);
    C.run('CB.q = \'\'; CB.box = \'find\'; renderBuilder();');
    ok('…another box: its words come with the figures', !show(C).rows.length && /Loading/.test(C.els.cbBody.innerHTML) && show(C).boxes === a.boxes);
    C.run('CB.box = \'ready\'; renderBuilder();');
    await C.release();
    const z = show(C);
    same('the figures are in: the same boxes and the same words', [z.boxes, z.rows], [a.boxes, a.rows]);
    ok('…and the note is gone', !C.els.cbMsg.innerHTML, C.els.cbMsg.innerHTML);
    // an address that picks a product: with a ready word, without one (all its words wait in the review list), and one that does not exist
    const few = J(C, `(() => { const M = cbModel(), p = M.prods.filter(x => x.n).sort((x, y) => x.n - y.n)[0]; return { key: p.key, words: M.words.filter(w => !w.why && w.brand + '|' + w.pk === p.key).map(w => w.t) }; })()`);
    const gone = Object.assign(clone(st), Object.fromEntries(few.words.map((t, k) => ['adsActions/y' + k, { id: 'y' + k, kind: 'exact', status: 'approved', brand: few.key.split('|')[0], term: t, at: Date.now(), up: 1, dest: { ag: 'nexact' } }])));
    for (const [what, pf, store] of [['a product picked in the address: its words alone', few.key, st], ['…one without a ready word: it stays picked, and no other product\'s words stand there', few.key, gone], ['…one that does not exist: no words either', 'SP|B0NOSUCH00', st]]) {
      const at = async o => { const P = open(Object.assign({ cache: words(), store: clone(store) }, o)); P.run(`location.hash = '#cbuild?p=${encodeURIComponent(pf)}'; $('paneCbuild').classList.remove('hide'); ensureBuilder();`); await settle(o.hold ? 40 : 200); return P; };
      const off = await at({}), P = await at({ night: B, hold: true }), on = show(P).rows, opts = P.els.cbPf.innerHTML, was = J(P, 'CB.pf'), full = pf === few.key && store === st;
      ok(what, was === pf && opts.includes(`value="${pf}"`) && on.length === (full ? few.words.length : 0) && (full || /No word matches these filters/.test(P.els.cbBody.innerHTML)), [was, on, opts.slice(0, 200)]);
      await P.release();
      same('…then the page is what it is without the night\'s words', [J(P, 'CB.pf'), show(P).rows, P.els.cbPf.innerHTML], [J(off, 'CB.pf'), show(off).rows, off.els.cbPf.innerHTML]);
      if (store === gone) ok('…with the product still picked', J(off, 'CB.pf') === pf && !show(off).rows.length);
    }
    // a launch made in the day takes its word, a build address goes its own way
    const key = B.adReadyWords.b.SP.words[0], day = Object.assign(clone(st), { 'adsActions/x9': { id: 'x9', kind: 'exact', status: 'approved', brand: 'SP', term: key[1], at: Date.now(), up: 1, dest: { ag: 'nexact' } } });
    const D = await builder({ night: B, hold: true, store: day }), d = show(D);
    ok('a word that went into the review list this morning is not called ready', d.rows.length === a.rows.length - 1 && !d.rows.some(x => x.startsWith(key[1] + ' ')), [key[1], d.rows]);
    ok('…and the box counts one less', d.boxes.includes(`Ready to launch i ${a.rows.length - 1} `) || strip(d.boxes).includes(` ${a.rows.length - 1} `), d.boxes.slice(0, 120));
    await D.release(); same('…as the live page then says', show(D).rows, d.rows);
    // ACoS on and around the target of 30%, and the whole of each row, colours too
    const EW = words(), raw = P => (P.els.cbBody.innerHTML.match(/<tr class="cb-row[\s\S]*?<\/tr>/g) || []).map(x => x.replace(/ disabled/g, '')); let k = 0;
    for (const n of ['stSettled', 'srchTerm']) Object.values(EW[n].d).forEach(x => x.rows.forEach(r => { if (r.s > 0 && r.o >= 3) { r.s = Math.round(r.sp / [30, 30.04, 29.96, 30.06, 22.5][k % 5] * 1e4) / 100; k++; } }));
    const EB = inCache(await night(EW, clone(st))), E = await builder({ night: EB, hold: true, cache: EW, store: clone(st) }), e1 = [show(E).boxes, raw(E)];
    await E.release();
    same(`words exactly on their target, a hair over and under: the same ${e1[1].length} rows, letter for letter`, e1, [show(E).boxes, raw(E)]);
    // a product with a unit cost: judged by its own target, which only an account that may see the costs gets
    const wk = n => { const d = new Date(Date.now() - (n * 7 + 7) * 864e5); d.setUTCDate(d.getUTCDate() - d.getUTCDay()); return d.toISOString().slice(0, 10); }, weeks = [4, 3, 2, 1].map(wk);
    const cst = Object.assign(clone(st), { 'audit/costs': { c: { B0NAPKIN01: { c: 5 }, B0NAPKIN02: { c: 5 } }, at: '2026-12-01 10:00' }, 'audit/weekly': { weeks, at: 'x', chunks: 1, doneWeeks: {} },
      'weeklyrows/0': { r: Object.fromEntries(['B0NAPKIN01', 'B0NAPKIN02'].map(a => [a, { brand: 'SP', weeks: Object.fromEntries(weeks.map(w => [w, { u: 70, rev: 1750, spend: 200 }])) }])) } });
    const cr = await night(W, clone(cst)), NP = nightPage({ front: FRONT, ask: answers(W, clone(cst)) }), own = JSON.parse(await NP.run('niteMake().then(() => JSON.stringify([\'B0NAPKIN01\', \'B0NAPKIN02\'].map(a => [a, ADSX.lines(a).tgt])))'));
    ok('(two products have a unit cost, so a target of their own)', own.every(x => x[1] > 5 && x[1] < 60 && Math.round(x[1]) !== 30), own);
    const napk = cr.words.b.SP.words.filter(w => w[12] !== undefined && w[11] === 0);
    ok('the night judges their words by it, and does not write the target down', cr.words.b.SP.u === 1 && cr.words.b.CPC.u === 0 && napk.length > 0 && !cr.words.b.SP.words.some(w => own.some(x => w.includes(Math.round(x[1] * 10) / 10))), [cr.words.b.SP.words, own]);
    const lines2 = `ADSX.lines = (l => a => (${JSON.stringify(Object.fromEntries(own))}[a] ? { perDay: 10, tgt: ${JSON.stringify(Object.fromEntries(own))}[a], be: 45 } : l(a)))(ADSX.lines || (() => ({ perDay: 0, tgt: null, be: null })));`, see = async me => {
      const P = open({ cache: words(), night: inCache(cr), hold: true, store: clone(st), globals: { ME: Object.assign({ email: 'asha.verma@example.com' }, me) } });
      if (me.admin || me.tabs.includes('profit')) P.run(lines2);
      P.run('$(\'paneCbuild\').classList.remove(\'hide\'); ensureBuilder();'); await settle(40);
      const x = show(P); await P.release(); return [x, show(P)];
    };
    const [n1, l1] = await see({ admin: false, tabs: ['st', 'profit'] }), bid = r => r.map(x => x.replace(/ (\$[\d.]+|…) Build$/, ''));
    ok('an account with the Profit right opens on them, those start bids to come', n1.rows.length === cr.words.b.SP.words.length + cr.words.b.CPC.words.length && n1.rows.some(x => /… Build$/.test(x)) && n1.rows.some(x => /\$\d+\.\d\d Build$/.test(x)), n1.rows);
    same('…the same words, orders, sales, ACoS and campaigns as when the figures are in', [n1.boxes, bid(n1.rows)], [l1.boxes, bid(l1.rows)]);
    ok('…now with every start bid', l1.rows.every(x => /\$\d+\.\d\d Build$/.test(x)), l1.rows);
    const [n2, l2] = await see({ admin: false, tabs: ['st'] });
    ok('an account without it waits for its own figures, as before, and never sees a list judged by unit costs', !n2.rows.length && l2.rows.length > 0, n2);
    const one = await builder({ night: B, hold: true, store: clone(st), brands: ['CPC'], vals: { cbBrand: 'CPC' } });
    ok('an account with one brand sees that brand\'s words alone', show(one).rows.length === B.adReadyWords.b.CPC.words.length && show(one).rows.every(x => /Cotton Print Club/.test(x)), show(one).rows);
    // exactly as before
    const lk = async o => { const P = await builder(Object.assign({ hold: true, store: clone(st) }, o)), x = [P.els.cbBoxes.innerHTML, P.els.cbBody.innerHTML, P.els.cbMsg.innerHTML + P.els.cbMsg.textContent]; await P.release(); return JSON.stringify([x, P.els.cbBoxes.innerHTML, P.els.cbBody.innerHTML, P.els.cbMsg.innerHTML, P.writes]); };
    const was = await lk({ old: true }), odd = f => { const x = clone(B); f(x.adReadyWords); return { night: x }; };
    for (const [name, o] of Object.entries({ 'the switch is off': {}, 'the backend does not answer': { night: B, nightFails: true }, 'too old': odd(x => { x.when -= 37 * HOUR; }), 'other targets': odd(x => { x.tg = 'x'; }), 'another version': odd(x => { x.v = 'x'; }), 'one brand missing': odd(x => { delete x.b.CPC; }),
      'a word cut short': odd(x => { x.b.SP.words[0].pop(); }), 'a word without a cost': odd(x => { x.b.SP.words[0][4] = null; }), 'a box missing': odd(x => { delete x.b.SP.box.win; }), 'words that are no list': odd(x => { x.b.SP.words = 'x'; }) })) ok(`${name}: the Campaign builder is exactly as before`, await lk(o) === was);
  }

  console.log('== PEOPLE: what was done in the day stays ==');
  {
    const id = J(open({}), '[mkId(\'today\', \'SP|lower\'), mkId(\'today\', \'SP|burn\'), mkId(\'today\', \'CPC|burn\')]'), t = N.adTodayList.when;
    const mark = (at, act) => [act || 'snooze', at, act === 'dismiss' ? 0 : at + 6e8, 'Asha', 'today', 'SP', 'x', ''], kinds = C => J(C, 'tdyKept(\'ALL\') ? tdyBriefLeft(tdyKept(\'ALL\').list, tdyKept(\'ALL\').when, mkOf).map(x => x.i) : []');
    const at = async marks => { const C = await today({ night: N, hold: true, store: Object.assign(clone(STOCK), { 'history/adsmarks': { marks, up: 1 } }) }); return [kinds(C), TDY(C), C]; };
    const [a, h] = await at({ [id[0]]: mark(t + 5000), [id[1]]: mark(t + 6000, 'dismiss') });
    ok('snoozed since the night: gone from the night\'s list; a line of two brands stays while one of them still has it', !a.includes('lower') && a.includes('burn') && !/data-tdy="lower"/.test(h), a);
    ok('…dismissed for both brands: gone too', !(await at({ [id[1]]: mark(t + 6000, 'dismiss'), [id[2]]: mark(t + 7000, 'dismiss') }))[0].includes('burn'));
    // every line of both brands, put away for one of them since: what is left, its figures, its tags and its place are what the page says once its figures are in
    const two = N.adTodayList.b.ALL.list.filter(x => x.b.includes(',')), bare = C => lines(TDY(C)).map(x => x.replace(/, FC transfer not known/, '')), odd2 = [], heads = [];
    for (const x of two) for (const b of x.b.split(',')) {
      const mid = J(open({}), `mkId('today', '${b}|${x.i}')`), P = await today({ night: N, hold: true, store: Object.assign(clone(STOCK), { 'history/adsmarks': { marks: { [mid]: mark(t + 5000) }, up: 1 } }) });
      P.run('TDY.all = true; renderToday();');
      const l = bare(P), hd = /\$[\d,]+ at stake/.test(strip(TDY(P))), sum = J(P, `!!TDY_KINDS['${x.i}'].stake`); heads.push([x.i, hd, sum, /things to do · … at stake/.test(strip(TDY(P)))]);
      await P.release();
      if (JSON.stringify(l) !== JSON.stringify(bare(P)) || l.length !== 9) odd2.push([x.i, b, l, bare(P)]);
    }
    ok(`each of the ${two.length} lines of both brands, put away for one: the other's count and money are left, in the place it then has`, two.length >= 3 && !odd2.length, odd2);
    ok('…the money at stake is left out of the headline when it was part of it, and stays when it was not', heads.some(x => x[2]) && heads.some(x => !x[2]) && heads.every(x => x[1] === !x[2]), heads);
    ok('…left out, its place is kept ("… at stake"), so that no row moves on a phone when it comes with the figures', heads.every(x => x[3] === x[2]), heads);
    ok('…as it is when a whole line is put away', !/\$[\d,]+ at stake/.test(strip(h)) && /… at stake/.test(strip(h)) && /\$[\d,]+ at stake/.test(strip((await at({}))[1])) && /\$[\d,]+ at stake/.test(strip((await at({ [id[0]]: mark(t - 5000) }))[1])), strip(h).slice(0, 60));
    ok('a kept list from before the two were kept apart: that line stays as it was', J(open({}), `tdyBriefLeft([{ i: 'burn', n: 3, v: 70, b: 'SP,CPC', t: 'x' }], 5, (p, k) => (k === 'SP|burn' ? ['snooze', 9] : null))`)[0].n === 3);
    // saved while the night's run was going: after its first moment, before its end
    let done = 0; const store = clone(STOCK), during = await night(richer(), store, { more: async (w, n) => { if (n === 'plcRecent') { await new Promise(r => setTimeout(r, 30)); done = Date.now(); store['history/adsmarks'] = { marks: { [id[0]]: mark(done) }, up: done }; } } });
    ok('(a line is snoozed while the night\'s run is going, after it read what is snoozed)', during.today.b.ALL.list.some(x => x.i === 'lower') && done >= during.today.when);
    const C = await today({ night: inCache(during), hold: true, store: clone(store) });
    ok('snoozed in the middle of the night\'s run: it stays away', !kinds(C).includes('lower') && C.badge.n === 8, [kinds(C), C.badge]);
    // a person made the list again after the night, and before it
    const own = (when, o) => Object.assign(clone(STOCK), { 'history/adstoday': Object.assign({ when, day: N.adTodayList.b.ALL.day, by: 'Asha', data: 'later reports', tg: N.adTodayList.tg, from: '', to: '', na: 0, stake: 5, list: [{ i: 'burn', n: 2, v: 5, b: 'SP', t: '' }] }, o) });
    const pick = async s => { const P = await today({ night: N, hold: true, store: s }); return J(P, 'tdyKept(\'ALL\').list.length'); };
    ok('a person\'s visit made a newer list: the page opens on that one', await pick(own(t + HOUR)) === 1);
    ok('…an older one: on the night\'s', await pick(own(t - HOUR)) === 9);
    ok('…a newer one from the same reports by an account that could not read the stock: on the night\'s, which is fuller', await pick(own(t + HOUR, { data: N.adTodayList.b.ALL.data, na: 6 })) === 9);
    const L = await today({ night: N, store: clone(STOCK) });
    await new Promise(r => setTimeout(r, 30)); await settle(20);
    ok('the page still keeps its own list where it always did, and writes neither of the night\'s', L.writes.join() === 'history/adstoday' && same2(J(L, 'tdyBrief(TDY.T)'), N.adTodayList.b.ALL.list), L.writes);
    ok('each is asked for once a visit, of the backend itself', L.nightAsked.filter(x => /^ad(TodayList|ReadyWords)$/.test(x)).join() === 'adTodayList', L.nightAsked);
  }

  console.log('== PROCESS: as the backend starts it ==');
  {
    const TS = path.join(FRONT, '..', 'backend', 'src'), { runPage, pageDir, pageVersion } = await import(pathToFileURL(path.join(TS, 'modules', 'ads', 'timers', 'page-run.ts')));
    ok('it finds the page\'s files beside it, and their version', pageDir() === path.join(FRONT) || path.resolve(pageDir()) === path.resolve(FRONT), pageDir());
    const r = await runPage({ dir: pageDir(), answer: answers(richer(), clone(STOCK)) }), mine = await night(richer(), clone(STOCK));
    same('the same lists come out of the process', [r.today.b, r.words.b, r.asked.slice().sort()], [mine.today.b, mine.words.b, mine.asked.slice().sort()]);
    ok(`…of version ${V}, as the built page says of itself`, r.v === V && pageVersion(pageDir()) === V && require('../scripts/assemble.js').assemble().includes(`window.SELLORA_NIGHT_V = '${V}';`));
    ok('a page built to match Pricing-App has no such line', !require('../scripts/assemble.js').assemble({ plain: true }).includes('window.SELLORA_NIGHT_V = '));
    // the two lists of what may be read, here and in the backend, are the same
    const src = f => fs.readFileSync(path.join(TS, f), 'utf8'), docs = src('core/db/page-docs.ts'), tick = src('modules/ads/timers/today.ts');
    ok('the backend hands over exactly what this may ask for', docs.includes(`PAGE_DOC = ${DOCS};`) && docs.includes(`PAGE_LIST = ${LISTS};`) && tick.includes(`TL_CACHE_OK = ${CACHES};`), [String(DOCS), String(LISTS), String(CACHES)]);
    // what a process started so can reach
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'night-')); fs.mkdirSync(path.join(dir, 'scripts'));
    fs.writeFileSync(path.join(dir, 'package.json'), '{}');
    fs.writeFileSync(path.join(dir, 'scripts', 'night-run.js'), `const t = f => { try { f(); return 'yes'; } catch (e) { return e.code || 'no'; } }, fs = require('fs');
      process.send({ failed: JSON.stringify({ env: Object.keys(process.env).filter(k => k !== 'NODE_CHANNEL_FD' && !/^NODE_CHANNEL|^__CF/.test(k)), out: t(() => fs.readFileSync(${JSON.stringify(__filename)})), mine: t(() => fs.readFileSync(__filename)), write: t(() => fs.writeFileSync(__dirname + '/x', 'x')), run: t(() => require('child_process').execFileSync('id')), tz: Intl.DateTimeFormat().resolvedOptions().timeZone }) });`);
    process.env.SUPABASE_SERVICE_KEY_TEST = 'not a real one';
    let x = null; try { await runPage({ dir, answer: async () => null }); } catch (e) { try { x = JSON.parse(e.message); } catch { x = e.message; } }
    ok('it is given no setting of the backend\'s, its time zone alone', x && String(x.env) === 'TZ' && /Calcutta|Kolkata/.test(x.tz), x);
    ok('…reads the page\'s files and no other, writes nothing, starts nothing', x && x.mine === 'yes' && x.out === 'ERR_ACCESS_DENIED' && x.write === 'ERR_ACCESS_DENIED' && x.run === 'ERR_ACCESS_DENIED', x);
    fs.writeFileSync(path.join(dir, 'scripts', 'night-run.js'), 'setInterval(() => {}, 1000);');
    let e = ''; await runPage({ dir, answer: async () => null, timeoutMs: 700 }).catch(y => { e = y.message; });
    ok('one that never ends is ended', /not finished after 1 seconds/.test(e), e);
    fs.writeFileSync(path.join(dir, 'scripts', 'night-run.js'), 'const a = []; for (;;) a.push(new Array(1000).fill({}));');
    e = ''; await runPage({ dir, answer: async () => null, heapMb: 30 }).catch(y => { e = y.message; });
    ok('one that needs too much memory ends by itself, and the backend goes on', /more memory than its limit/.test(e), e);
    fs.writeFileSync(path.join(dir, 'scripts', 'night-run.js'), 'process.exit(7);');
    e = ''; await runPage({ dir, answer: async () => null }).catch(y => { e = y.message; });
    ok('one that breaks off says so', /ended early \(7\)/.test(e), e);
    fs.writeFileSync(path.join(dir, 'scripts', 'night-run.js'), 'process.kill(process.pid, \'SIGKILL\');');
    e = ''; await runPage({ dir, answer: async () => null }).catch(y => { e = y.message; });
    ok('…one that the server ends for want of memory says that', /short of memory \(SIGKILL\)/.test(e), e);
    fs.rmSync(dir, { recursive: true });
    // an account of about the real size
    const big = grow(richer(), 650), t0 = Date.now(), b = await runPage({ dir: pageDir(), answer: answers(big, clone(STOCK)) }), n = big.stSettled.d.SP.rows.length + big.stSettled.d.CPC.rows.length;
    ok(`${n.toLocaleString('en-US')} search terms: ${b.asked.length} reads, ${(b.chars / 1e6).toFixed(0)} MB, ${((Date.now() - t0) / 1000).toFixed(1)} s, ${b.rss} MB of memory`, b.today.b.ALL.list.length >= 8 && b.asked.length < 50 && Date.now() - t0 < 60e3 && b.rss < 700, b.today.b.ALL.list.length);
    ok('…and what is kept stays small', JSON.stringify(b.today).length < 20e3 && JSON.stringify(b.words).length < 1e6, [JSON.stringify(b.today).length, JSON.stringify(b.words).length]);
  }
  ok('every file of the page counts in its version', nightFiles(path.join(FRONT, 'src', 'app')).includes('ads/night-list.js') && /^[0-9a-f]{16}$/.test(V));
  await slow;
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.log('FAIL the test itself stopped: ' + (e && e.stack)); process.exit(1); });
const same2 = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/* k copies of the small account, each with its own campaigns and words */
function grow(C, k) {
  const out = clone(C), W = ['red', 'blue', 'green', 'large', 'small', 'round', 'cotton', 'linen', 'kitchen', 'dining', 'outdoor', 'party', 'farmhouse', 'rustic', 'modern', 'floral', 'striped', 'checked', 'christmas', 'spring', 'white', 'black', 'navy', 'beige'];
  const word = i => W[i % 24] + ' ' + W[(i * 7 + 3) % 24] + (i >= 24 ? ' ' + W[(i / 24 | 0) % 24] : '') + (i >= 576 ? ' ' + W[(i / 576 | 0) % 24] : ''), id = (x, i) => x + '_' + i, as = (a, i) => a.slice(0, 6) + String(i % 1000).padStart(4, '0');
  const names = (o, to, i) => Object.entries(o || {}).forEach(([x, n]) => { to[id(x, i)] = n + ' ' + i; });
  for (const b of ['SP', 'CPC']) for (let i = 1; i < k; i++) {
    for (const n of ['srchTerm', 'stSettled', 'stRecent', 'targeting', 'tgtSettled']) { const S = C[n].d[b], O = out[n].d[b]; if (!S) continue; S.rows.forEach(r => O.rows.push(Object.assign({}, r, { ag: id(r.ag, i), t: /match|^asin/.test(r.t) ? r.t : r.t + ' ' + word(i) }, r.cid ? { cid: id(r.cid, i) } : {}))); names(S.names, O.names, i); }
    const G = C.adGroup.d[b], O = out.adGroup.d[b], E = C.adEntities.d[b], F = out.adEntities.d[b], P = C.plcSettled.d[b];
    G.rows.forEach(r => O.rows.push(Object.assign({}, r, { cid: id(r.cid, i), ag: id(r.ag, i), a: as(r.a, i), sku: r.sku + '-' + i })));
    Object.entries(G.groups).forEach(([g, x]) => { O.groups[id(g, i)] = { a: x.a.map(a => as(a, i)) }; }); names(G.names, O.names, i); Object.entries(G.parent || {}).forEach(([a, p]) => { O.parent[as(a, i)] = as(p, i % 200); });
    E.kw.forEach(x => F.kw.push([id(x[0], i), id(x[1], i), id(x[2], i), x[3] + ' ' + word(i), ...x.slice(4)])); E.tg.forEach(x => F.tg.push([id(x[0], i), id(x[1], i), id(x[2], i), ...x.slice(3)]));
    Object.entries(E.cp).forEach(([c, x]) => { F.cp[id(c, i)] = [x[0] + ' ' + i, ...x.slice(1)]; }); Object.entries(E.ag).forEach(([g, x]) => { F.ag[id(g, i)] = [id(x[0], i), ...x.slice(1)]; });
    if (P) P.rows.forEach(r => out.plcSettled.d[b].rows.push(Object.assign({}, r, { cid: id(r.cid, i), cn: r.cn + ' ' + i })));
  }
  return out;
}
module.exports = { answers, grow };
