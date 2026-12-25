/* OUR OWN TEST (never touched by the sync): the oldest week of the ad report is not cut short in the weekly store (24 Dec 2026), over the real files in
 * tests/ads-audit-test.js's sandbox, with the stand-in database of tests/ads-weekly-save-test.js and made-up figures.
 *   node tests/ads-weekly-oldest-week-test.js
 * The nightly ad report holds the last 93 days, so its first week starts in the middle, a day later every night. Product Performance wrote that part over
 * the whole week in the store: every ad week older than about 13 weeks ended as one Saturday (ads/ppc-organic.js wNightly).
 * Every product here has the same made-up ads on every day, so a whole week is always 7 days of them. What it checks:
 *   1. 45 nights in a row, two brands: every whole week stays whole, also once it is out of the report; all other weeks are the report's own;
 *   2. a new store; one last saved five weeks ago; one last saved 13 weeks ago, in the middle of a week; a week saved only in part before;
 *   3. a brand whose report starts a month later than the other's, and one with no report at all;
 *   4. a brand that begins its ads, or begins again after 14 weeks: its first weeks take the ad sales Amazon adds later; one that stops them;
 *   5. Refresh by hand, 2 to 26 weeks, the reports coming in in both orders, and the night after it: what is asked from Amazon, and the weeks. */
'use strict';
const { database, open, turn, copy } = require('./ads-weekly-save-test.js');

let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + (typeof extra === 'string' ? extra : JSON.stringify(extra) || '').slice(0, 700) : '')); } };
const add = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const sunday = d => add(d, -new Date(d + 'T00:00:00Z').getUTCDay());
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/* ---------- made-up ads: product i has (i + 1) clicks, 7 × (i + 1) $ of ads, one order and 70 $ of ad sales a day ---------- */
const P = [['B0AAAAAAA0', 'SP'], ['B0AAAAAAA1', 'SP'], ['B0AAAAAAA2', 'SP'], ['B0CCCCCCC0', 'CPC'], ['B0CCCCCCC1', 'CPC']];
// what Amazon's report of these days says for one brand, per product and week
const report = (brand, from, to) => { const d = {}; P.forEach(([a, b], i) => { if (b !== brand) return; const w = d[a] = {}; for (let x = from; x <= to; x = add(x, 1)) { const c = w[sunday(x)] || (w[sunday(x)] = [0, 0, 0, 0, 0]); c[1] += i + 1; c[2] += 7 * (i + 1); c[3] += 1; c[4] += 70; } }); return d; };
const night = (today, more) => ({ at: today + ' 06:02', d: Object.assign({ SP: report('SP', add(today, -93), add(today, -1)), CPC: report('CPC', add(today, -93), add(today, -1)) }, more) });
const DAYS = (n, i) => ({ clicks: n * (i + 1), spend: n * 7 * (i + 1), adOrders: n, adSales: n * 70 });
// a store saved on a day: whole weeks back from it, the running one with the days it had; days: { week: how many days of it are in }
const saved = (day, weeks, days) => {
  const r = {};
  P.forEach(([a, brand], i) => { r[a] = { brand, weeks: {} }; for (let k = 0; k < weeks; k++) { const wk = add(sunday(day), -7 * k), n = days && days[wk] != null ? days[wk] : Math.min(7, (Date.parse(day) - Date.parse(wk)) / 864e5); r[a].weeks[wk] = Object.assign({ u: 3, rev: 30, sessions: 9, pv: 12 }, n ? DAYS(n, i) : {}); } });
  return { 'audit/weekly': { chunks: 1, n: P.length, weeks: [], at: '', adAt: '', nAt: { adsAsin: day + ' 06:02' }, doneWeeks: {}, pending: [], adDone: {}, check: null }, 'weeklyrows/0': { r } };
};
const at = (day, o) => ({ __now: Date.parse(day + 'T20:00:00Z'), ...o });
const rows = D => D.store['weeklyrows/0'].r;
// { week: how many days of ads the store has } for one product, from its spend; '3/5 …' when its other ad figures say something else
const held = (D, i) => Object.fromEntries(Object.entries(rows(D)[P[i][0]].weeks).filter(([, c]) => c.spend != null).sort().map(([w, c]) => { const n = c.spend / 7 / (i + 1); return [w, same([c.clicks, c.adOrders, c.adSales], [n * (i + 1), n, n * 70]) ? n : 'mixed ' + JSON.stringify(c)]; }));
const each = f => P.every((p, i) => f(i));
const oneNight = async (D, day, cache, name) => { const X = open(D, { adsAsin: cache }, { globals: at(day) }); await X.run(name || 'loadWeekly().then(() => wNightly())'); await turn(12); return X; };

(async () => {
  process.exitCode = 1;                                       // a page that never opens ends this process early: that is a failure too

  console.log('== 1. 45 nights in a row ==');
  {
    const first = '2026-11-10', D = database(saved(first, 20), { open: true }), short = [], other = [];
    for (let n = 1; n <= 45; n++) {
      const day = add(first, n), cache = night(day), X = await oneNight(D, day, cache, n % 9 ? '' : 'ensurePpcn()');   // (every ninth through Product Performance itself)
      const cut = sunday(add(day, -93));
      each(i => { const h = held(D, i); Object.entries(h).forEach(([w, k]) => { if (w < sunday(day) && k !== 7) short.push([day, P[i][0], w, k]); }); return true; });
      P.forEach(([a, b]) => Object.entries(cache.d[b][a]).forEach(([w, v]) => { const c = rows(D)[a].weeks[w]; if (w !== cut && !same([c.clicks, c.spend, c.adOrders, c.adSales], v.slice(1))) other.push([day, a, w]); }));
      if (X.C.els.panePpcn && !/class="px-tw/.test(X.pane()) && !(n % 9)) other.push('page');
    }
    ok('every whole week still has its seven days of ads: in the report, cut by it, and long out of it', !short.length && Object.keys(held(D, 0)).length >= 26, short.slice(0, 4));
    ok('…every other week is what the report says, the running one too', !other.length, other.slice(0, 4));
    ok('…units, sales and sessions are as they were', each(i => Object.entries(rows(D)[P[i][0]].weeks).every(([w, c]) => w > sunday(first) || (c.u === 3 && c.rev === 30 && c.sessions === 9 && c.pv === 12))));
  }

  console.log('== 2. a new store, an old one, a week that was there only in part ==');
  {
    const day = '2026-12-24', cut = sunday(add(day, -93)), inIt = (Date.parse(add(cut, 7)) - Date.parse(add(day, -93))) / 864e5;   // 5 days of it are in tonight's report
    ok('(tonight\'s report holds 5 days of its first week)', inIt === 5 && cut === '2026-09-20', [cut, inIt]);
    const N = database({}, { open: true });
    await oneNight(N, day, night(day));
    ok('a new store takes all of the report, the cut week too', each(i => same(Object.values(held(N, i)), [5, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7, 4])), held(N, 0));
    for (let n = 1; n <= 4; n++) await oneNight(N, add(day, n), night(add(day, n)));
    ok('…and four nights later that week has not lost a day more', each(i => held(N, i)[cut] === 5), held(N, 0));

    const O = database(saved(add(day, -35), 20), { open: true });
    await oneNight(O, day, night(day));
    ok('last saved five weeks ago: every week since is in, and the older ones are whole', each(i => Object.entries(held(O, i)).every(([w, n]) => n === (w === sunday(day) ? 4 : 7))), held(O, 0));

    const M = database(saved(add(cut, 2), 20), { open: true });     // saved on the Tuesday of the week that is the cut one tonight: two days of it
    await oneNight(M, day, night(day));
    ok('last saved 13 weeks ago, two days into that week: the report has more of it, so the report\'s goes in', each(i => { const h = held(M, i); return h[cut] === 5 && h[add(cut, -7)] === 7 && h[add(cut, 7)] === 7; }), held(M, 0));

    for (const [was, now] of [[1, 5], [4, 5], [5, 5], [6, 6]]) {
      const H = database(saved(day, 20, { [cut]: was }), { open: true });
      await oneNight(H, day, Object.assign(night(day), { at: day + ' 07:00' }));
      ok(`${was} day${was === 1 ? '' : 's'} of the cut week in the store, 5 in the report: ${now} after it`, each(i => held(H, i)[cut] === now), held(H, 0));
    }
    const G = database(saved(day, 20), { open: true }), c = Object.assign(night(day), { at: day + ' 07:00' });
    delete c.d.SP[P[2][0]][cut];                                     // had ads on the first days of that week only
    await oneNight(G, day, c);
    ok('a product that had ads only on the days before the report keeps them', held(G, 2)[cut] === 7 && held(G, 1)[cut] === 7, held(G, 2));
  }

  console.log('== 3. two brands, two reports ==');
  {
    const day = '2026-12-23', late = add(day, -62);                  // the oldest of the three parts of one brand's report did not come
    const D = database(saved(add(day, -1), 20), { open: true });
    await oneNight(D, day, night(day, { CPC: report('CPC', late, add(day, -1)) }));
    ok('one brand\'s report starts a month later, in the middle of a week: its weeks and the other\'s stay whole', new Date(late + 'T00:00:00Z').getUTCDay() !== 0 && each(i => Object.entries(held(D, i)).every(([w, n]) => n === (w === sunday(day) ? 3 : 7))), [held(D, 0), held(D, 3)]);
    const E = database(saved(add(day, -1), 20), { open: true }), before = copy(rows(E));
    await oneNight(E, day, night(day, { CPC: {} }));
    ok('no report for one brand: its figures are as they were, the other\'s are in', same(rows(E)[P[3][0]], before[P[3][0]]) && held(E, 0)[sunday(day)] === 3 && before[P[0][0]].weeks[sunday(day)].spend === 14, held(E, 0));
  }

  console.log('== 4. a brand that begins its ads, or stops them ==');
  {
    // Amazon adds ad sales and orders for 14 days after a click: a day `age` days back has min(age, 14) / 14 of them, and its last cents of spend go after 3
    const NEW = ['B0CCCCCCC0', 'B0CCCCCCC1'], cents = x => Math.round(x * 100) / 100;
    const ads = (today, from, to) => { const d = {}; NEW.forEach((a, i) => { const w = d[a] = {}; for (let x = from > add(today, -93) ? from : add(today, -93); x < today && x <= to; x = add(x, 1)) { const c = w[sunday(x)] || (w[sunday(x)] = [0, 0, 0, 0, 0]), n = Math.min(14, (Date.parse(today) - Date.parse(x)) / 864e5); c[1] += 2; c[2] += 5 * (i + 1) + (n < 4 ? 0.25 : 0); c[3] += n / 14; c[4] += 28 * n / 14; } }); return d; };
    const final = (from, to, i) => { const w = {}; for (let x = from; x <= to; x = add(x, 1)) { const c = w[sunday(x)] || (w[sunday(x)] = [0, 0, 0, 0]); c[0] += 2; c[1] += 5 * (i + 1); c[2] += 1; c[3] += 28; } return w; };
    const run = async (first, from, to, nights, every, store) => {
      const D = database(store || {}, { open: true }), wrong = [];
      let day = first;
      for (let n = 0; n <= nights; n += every) { day = add(first, n); await oneNight(D, day, night(day, { CPC: ads(day, from, to) })); }
      NEW.forEach((a, i) => Object.entries(final(from, to < day ? to : add(day, -1), i)).forEach(([w, v]) => {
        const c = (rows(D)[a] || { weeks: {} }).weeks[w] || {}, whole = Date.parse(day) - Date.parse(w) > 21 * 864e5;     // (every day of it is settled)
        if (whole && !same([c.clicks, c.spend, c.adOrders, c.adSales].map(cents), v.map(cents))) wrong.push([a, w, [c.clicks, c.spend, c.adOrders, c.adSales], v]);
      }));
      return wrong;
    };
    const wrong = [], again = [], stops = [];
    for (let k = 0; k < 7; k++) for (const every of [1, 3]) {
      const from = add('2026-08-02', k);                              // its ads begin on every day of the week
      wrong.push(...await run(from, from, '2027-12-31', 120, every));
      const S = saved(add(from, -100), 6);                            // it had ads until 14 weeks ago
      again.push(...await run(add(from, -99), from, '2027-12-31', 99 + 60, every, S));
      stops.push(...await run(add(from, -1), add(from, -40), add(from, 17), 130, every));
    }
    ok('a brand\'s first ads, on every day of a week, opened every day or every third: every week ends as Amazon\'s final figures, the first one too', !wrong.length, wrong.slice(0, 3));
    ok('…and so when they begin again after 14 weeks without any', !again.length, again.slice(0, 3));
    ok('a brand that stops its ads: its last weeks stay whole while the report moves past them', !stops.length, stops.slice(0, 3));
  }

  console.log('== 5. Refresh by hand ==');
  {
    // Amazon, made up: a report per question; `newestLast`: the newest one is ready only after the others were taken
    const amazon = newestLast => { const A = { asked: [], call: async q => {
      if (q.weekly) return { ok: true, books: 2, asins: {}, done: true, read: 0, lastRow: 0 };
      if (q.ads === 'ppcRange') { A.asked.push({ brand: q.brand, s: q.start, e: q.end }); return { reportId: 'r' + A.asked.length }; }
      const j = A.asked[Number(q.id.slice(1)) - 1], rest = A.asked.filter(x => x.brand === j.brand && x.s < j.s);
      if (q.ads === 'ppcStatus') return { ready: !newestLast || rest.every(x => x.got) };
      j.got = true;
      return { asins: report(j.brand, j.s, j.e) };
    } }; return A; };
    const refresh = async (D, day, weeks, A) => { const X = open(D, {}, { globals: at(day, { TAB_NOW: 'weekly', __ask: A.call }) }); X.run(`setTimeout = f => { Promise.resolve().then(f); return 0; }; tCall = __ask; baCall = async () => { throw new Error('no sessions'); }; $('wScope').value = '${weeks}'`); await X.run('loadWeekly()'); await X.run('weeklyRefresh()'); await turn(20); return X; };
    const wrong = [], asked = [], after = [];
    for (let k = 0; k < 7; k++) for (const weeks of [2, 4, 13, 26]) for (const newestLast of [false, true]) {
      const day = add('2026-12-17', k), D = database(saved(day, 26), { open: true }), A = amazon(newestLast);     // a Thursday to a Wednesday
      P.forEach(([a]) => { delete rows(D)[a].weeks[sunday(day)].spend; });
      await refresh(D, day, weeks, A);
      const whole = (tag, list) => each(i => { Object.entries(held(D, i)).forEach(([w, n]) => { if (w < sunday(day) && n !== 7) list.push([tag, day, weeks, newestLast, w, n]); }); return true; });
      whole('refresh', wrong);
      for (const b of ['SP', 'CPC']) {
        const s = A.asked.filter(x => x.brand === b).sort((x, y) => (x.s < y.s ? -1 : 1)), far = add(day, -93);
        const starts = s.every(x => x.s === sunday(x.s)), long = s.every(x => (Date.parse(x.e) - Date.parse(x.s)) / 864e5 < 31), chain = s.every((x, i) => (i ? x.s === add(s[i - 1].e, 1) : true)) && s[s.length - 1].e === add(day, -1);
        const back = s[0].s === (add(sunday(day), -7 * (weeks - 1)) >= far ? add(sunday(day), -7 * (weeks - 1)) : sunday(far) === far ? far : add(sunday(far), 7));
        if (!(starts && long && chain && back && s.length <= 4)) asked.push([day, weeks, b, s.map(x => x.s + '..' + x.e)]);
      }
      const next = add(day, 1);
      await oneNight(D, next, night(next));
      each(i => { Object.entries(held(D, i)).forEach(([w, n]) => { if (w < sunday(next) && n !== 7) after.push([day, weeks, w, n]); }); return true; });
    }
    ok('2, 4, 13 and 26 weeks, on every day of the week, the reports in both orders: every whole week has its seven days, none twice', !wrong.length, wrong.slice(0, 4));
    ok('…asked from Amazon: whole weeks from a Sunday on, 31 days at most, every day up to yesterday once, never more than 93 days back, at most 4 a brand', !asked.length, asked.slice(0, 3));
    ok('…and so they are after the next night', !after.length, after.slice(0, 4));

    const day = '2026-12-23', D = database(saved(day, 26), { open: true });
    D.store['audit/weekly'].pending = [{ brand: 'SP', start: '2026-09-22', end: '2026-10-21', id: 'r1', asked: Date.parse(day + 'T12:00:00Z') }];
    const A = amazon(false);
    A.asked.push({ brand: 'SP', s: '2026-09-22', e: '2026-10-21' });
    const X = open(D, {}, { globals: at(day, { TAB_NOW: 'weekly', __ask: A.call }) });
    X.run('tCall = __ask');
    await X.run('loadWeekly()');
    ok('a report asked for earlier that starts inside a week: that week stays whole, it is not added to it', await X.run('wCollect(1, false)') === 1 && (await turn(12), held(D, 0)['2026-09-20'] === 7 && held(D, 0)['2026-09-27'] === 7), held(D, 0));
  }

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
