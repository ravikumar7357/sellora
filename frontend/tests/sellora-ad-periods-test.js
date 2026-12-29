/* OUR OWN TEST: "Last week" and "This month" on Search Term Analysis, N-Gram Analysis and Placement (29 Dec 2026: the backend's
 * periods timer, backend/src/modules/ads/timers/windows.ts, writes their reports), and no "13 weeks" there. Over the real files:
 *   1. the reports are there, for this week's and this month's days: both buttons on, with their days, after 30 days, on the three
 *      pages; picking one is kept for the visit; Yesterday stays greyed and 13 weeks is gone;
 *   2. both hold days whose sales are still coming in: no negative and no pause (Search Term Analysis), no Raise or Lower
 *      (Placement), both brands, and the page says so; a review item says which window it came from;
 *   3. remembered, or picked on another Ads page: the page opens on it;
 *   4. not written yet by the backend: greyed "coming soon", 30 days stays; read after everything else ("loading…" meanwhile);
 *   5. a report for another week or month is never shown as this one: greyed "no figures yet"; on the 1st "from tomorrow";
 *   6. Campaigns and the Campaign builder keep their own five windows.
 *   node tests/sellora-ad-periods-test.js */
'use strict';
process.env.SELLORA_CLOCK_MONTH = '1';   // on the 1st the month has no day behind it: the run starts on the 2nd
require('./sellora-test-clock.js');   // the days below count back from today: no midnight while it runs
const { setup } = require('./ppc-history-test.js');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)) : '')); } };
const tick = () => new Promise(r => setImmediate(r));
const ticks = async n => { for (let i = 0; i < (n || 20); i++) await tick(); };
const CAL = ['stLastWeek', 'tgtLastWeek', 'plcLastWeek', 'stMonth', 'tgtMonth', 'plcMonth'];
const LATE = ['stD14', 'stD60', 'tgtD14', 'tgtD60', 'plcD14', 'plcD60'].concat(CAL);
// Today in Amazon's own date (Pacific), and n days before it.
const pt = n => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(new Date(Date.now() - n * 86400000));
const now = () => new Date(Date.now() + 5.5 * 3600000).toISOString().slice(0, 16).replace('T', ' ');   // a cache's time, India
// The days the two buttons mean today, by the server's own rule: the last full Sunday to Saturday; the 1st to yesterday.
const WD = new Date(pt(0) + 'T12:00:00Z').getUTCDay();
const LW = [pt(WD + 7), pt(WD + 1)], MO = [pt(0).slice(0, 8) + '01', pt(1)];
const DAYS = { lw: LW, month: MO }, NAME = { lw: 'Last week', month: 'This month' };

/* ---------- the caches: one campaign a brand, a term that only spends, a target, two placements ---------- */
const term = b => ({ ag: b + 'g1', cid: b + 'c1', cn: b + ' - Runner - Broad', agn: 'Runner', t: 'cheap plastic runner', kw: 'table runner', mt: 'BROAD', i: 9000, c: 300, sp: 240, o: 0, s: 0 });
const good = b => Object.assign(term(b), { t: 'cotton table runner', c: 200, sp: 60, o: 30, s: 900 });
const target = b => ({ ag: b + 'g1', cid: b + 'c1', cn: b + ' - Runner - Broad', agn: 'Runner', t: 'table runner', kid: b + 'k1', mt: 'BROAD', i: 20000, c: 500, sp: 300, o: 30, s: 900 });
const place = b => [{ cid: b + 'c1', cn: b + ' - Runner - Broad', p: 'Top of Search on-Amazon', i: 5000, c: 400, sp: 150, o: 40, s: 1600 },
  { cid: b + 'c1', cn: b + ' - Runner - Broad', p: 'Other on-Amazon', i: 3000, c: 400, sp: 200, o: 0, s: 0 }];
const pack = (rows, from, to) => ({ at: now(), from, to, d: Object.fromEntries(['SP', 'CPC'].map(b => [b, { from, to, rows: rows(b) }])) });
const both = f => ({ at: now(), d: { SP: f('SP'), CPC: f('CPC') } });
const st = b => [term(b), good(b)], tg = b => [target(b)];
// days: { lw: [from, to], month: [from, to] } — the days the two reports hold (default: the ones the buttons mean today).
function caches(days) {
  const o = {
    srchTerm: both(b => ({ rows: st(b), from: pt(30), to: pt(1) })), targeting: both(b => ({ rows: tg(b), from: pt(30), to: pt(1) })), adGroup: both(b => ({ rows: [], groups: { [b + 'g1']: { a: ['B0' + b + '000001'] } } })),
    adEntities: both(b => ({ cp: { [b + 'c1']: [b + ' - Runner - Broad', 'ENABLED', 50, 'LEGACY_FOR_SALES', 20, 30, 10, 'MANUAL', 0] } })),
    stSettled: pack(st, pt(37), pt(8)), tgtSettled: pack(tg, pt(37), pt(8)), plcSettled: pack(place, pt(37), pt(8)),
    stRecent: pack(st, pt(7), pt(1)), tgtRecent: pack(tg, pt(7), pt(1)), plcRecent: pack(place, pt(7), pt(1)),
  };
  ['14', '60'].forEach(k => { o['stD' + k] = pack(st, pt(+k), pt(1)); o['tgtD' + k] = pack(tg, pt(+k), pt(1)); o['plcD' + k] = pack(place, pt(+k), pt(1)); });
  const D = Object.assign({}, DAYS, days);
  [['LastWeek', D.lw], ['Month', D.month]].forEach(([n, d]) => { o['st' + n] = pack(st, d[0], d[1]); o['tgt' + n] = pack(tg, d[0], d[1]); o['plc' + n] = pack(place, d[0], d[1]); });
  return o;
}
// The page over those caches. o: { none: caches not written, hold: a promise the late reports wait for, win: the window
// remembered on this device, days: the days the two reports hold, today: Amazon's date for the page, edit: D => change a cache }.
function page(o) {
  o = o || {};
  const D = caches(o.days), n = {}, asked = [], ss = {};
  if (o.edit) o.edit(D);
  const S = setup({ plc: true, ngram: true, names: ['ST', 'STA_WINS', 'ensureSt', 'ensureNgram', 'ensurePlc', 'staWin', 'staWinOn', 'staModel', 'staWinPick', 'staRangeAdopt', 'staStSet', 'staItem', 'staRlFigs', 'plxWinOn',
    'pkRangeGet', 'getLast: () => PLX_LAST', 'setWin: k => { STA_WIN = k; }', 'getWin: () => STA_WIN'], ctx: Object.assign({
    baCall: async q => {
      const k = q.cache;
      n[k] = (n[k] || 0) + 1;
      asked.push(k);
      if (LATE.includes(k) && o.hold) await o.hold;
      if (!D[k] || (o.none || []).includes(k)) throw new Error('nothing cached');
      return { ok: true, data: JSON.parse(JSON.stringify(D[k])) };
    },
    setTimeout: f => { Promise.resolve().then(f); return 0; },
    sessionStorage: { getItem: k => (k in ss ? ss[k] : null), setItem: (k, v) => { ss[k] = String(v); }, removeItem: k => { delete ss[k]; } },
  }, o.today ? { sdToday: () => o.today } : {}) });
  ['paneSt', 'paneNgram', 'panePlc'].forEach(id => S.$(id).classList.add('hide'));
  S.$('stBrand').value = 'ALL';
  S.$('plcBrand').value = 'ALL';
  if (o.win) S.C.setWin(o.win);
  const chip = (id, k) => (new RegExp(`<button[^>]*data-win="${k}"[^>]*>[\\s\\S]*?</button>`).exec(S.$(id).innerHTML) || [''])[0];
  const show = async (pane, run) => { ['paneSt', 'paneNgram', 'panePlc'].forEach(id => S.$(id).classList.toggle('hide', id !== pane)); await S.C[run](); };
  return Object.assign(S, { n, asked, D, chip, show, ss });
}
const deferred = () => { let res; const p = new Promise(r => { res = r; }); return { p, res }; };
const off = h => / disabled/.test(h);
const words = h => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const BARS = [['paneSt', 'ensureSt', 'stWin'], ['paneNgram', 'ensureNgram', 'ngWin'], ['panePlc', 'ensurePlc', 'plcWinSeg']];

(async () => {
  console.log('== 1. the reports are there: both buttons on, on the three pages ==');
  {
    const A = page();
    for (const [pane, run, bar] of BARS) {
      await A.show(pane, run);
      await ticks();
      const h = A.$(bar).innerHTML, name = pane.slice(4);
      ok(`${name}: Last week and This month are on, each with its report's own days`, ['lw', 'month'].every(k => !off(A.chip(bar, k)) && new RegExp(`^${NAME[k]} calendar `).test(words(A.chip(bar, k))) && new RegExp(`data-pkr="${k}"`).test(A.chip(bar, k))), [A.chip(bar, 'lw'), A.chip(bar, 'month')]);
      const order = ['7', '14', '30', 'lw', 'month', '60'].concat(bar === 'plcWinSeg' ? [] : ['30y']);
      ok('…after 30 days and before the two under More, which they are not', order.every((k, i) => i === 0 || h.indexOf(`data-win="${k}"`) > h.indexOf(`data-win="${order[i - 1]}"`)) && ['lw', 'month'].every(k => !/data-more/.test(A.chip(bar, k))), h.slice(0, 300));
      ok('…no 13 weeks; Yesterday is still greyed, saying why', !/13 weeks/.test(h) && (h.match(/pk-roff/g) || []).length === 1 && /^<button[^>]*pk-roff[^>]*title="Yesterday[^"]*not on this page: it reads Amazon&#39;s reports for 7, 14, 30 and 60 days, last week and this month"/.test(h), h.slice(0, 260));
    }
    ok('each of the twelve late reports was read once for the three pages', LATE.every(k => A.n[k] === 1), A.n);
    ok('the window in use is still 30 days: nothing switches by itself', A.C.staWin() === '30' && A.C.getLast().win === '30');
    await A.show('paneSt', 'ensureSt');
    A.C.staWinPick('lw');
    ok('picking Last week: in use, its button lit, kept for the visit\'s other Ads pages', A.C.staWin() === 'lw' && /aria-pressed="true"/.test(A.chip('stWin', 'lw')) && A.C.pkRangeGet() === 'lw', [A.chip('stWin', 'lw'), A.C.pkRangeGet()]);
    ok('…its tip says what it is and that 30 days (final figures) is the window to act on', /title="The last full week, Sunday to Saturday\. Its last days&#39; sales are still coming in, so nothing is negated or paused from it: 30 days \(final figures\) is the window to act on\."/.test(A.chip('stWin', 'lw')), A.chip('stWin', 'lw'));
  }

  console.log('== 2. both hold days whose sales are still coming in: to look at, not to act on ==');
  for (const k of ['lw', 'month']) {
    const A = page({ win: k });
    await A.show('paneSt', 'ensureSt');
    const rowsOf = (b, win) => A.C.staModel(b, win).rows;
    const neg = (b, win) => rowsOf(b, win).filter(r => r.next === 'neg').length;
    ok(`Search Term Analysis, ${NAME[k]}: figures for both brands over its days, no negative from any of them`, ['SP', 'CPC'].every(b => rowsOf(b, k).length === 2 && !neg(b, k) && A.C.staModel(b, k).info[b].noNeg === true
      && A.C.staModel(b, k).have[b].from === DAYS[k][0] && A.C.staModel(b, k).have[b].to === DAYS[k][1] && A.C.staModel(b, k).have[b].settled === false), ['SP', 'CPC'].map(b => [rowsOf(b, k).map(r => r.next), A.C.staModel(b, k).have[b]]));
    ok('…while 30 days does suggest them, from the same figures', ['SP', 'CPC'].every(b => neg(b, '30') === 1));
    ok('…the note says so, by the window\'s name, with the way back to 30 days', !A.$('stWinNote').classList.contains('hide') && new RegExp(`<b>${NAME[k]}, [^<]*: its last days' sales are not all in\\.</b>`).test(A.$('stWinNote').innerHTML) && /data-win="30"/.test(A.$('stWinNote').innerHTML), A.$('stWinNote').innerHTML);
    A.C.staModel();   // the page's own model, as drawn
    const item = A.C.staItem(A.C.staModel().rows[0], 'bid', {});
    ok('…a review item made from it says which window its figures are from', item.ev.win === k && new RegExp(' · ' + NAME[k].toLowerCase() + ' · ').test(A.C.staRlFigs(item)), [item.ev, A.C.staRlFigs(item)]);
    await A.show('paneNgram', 'ensureNgram');
    ok(`N-Gram Analysis, ${NAME[k]}: opened on it, its button lit, its note shown`, A.C.staWin() === k && /aria-pressed="true"/.test(A.chip('ngWin', k)) && !A.$('ngWinNote').classList.contains('hide') && new RegExp(`<b>${NAME[k]}, `).test(A.$('ngWinNote').innerHTML), A.$('ngWinNote').innerHTML);
    await A.show('panePlc', 'ensurePlc');
    const P = A.C.getLast();
    ok(`Placement, ${NAME[k]}: both brands over its days, no Raise or Lower: Watch, with the reason`, P.win === k && P.from === DAYS[k][0] && P.to === DAYS[k][1] && P.camps.length === 2 && P.rowsAll.every(r => r.dec !== 'raise' && r.dec !== 'lower')
      && P.rowsAll.some(r => r.dec === 'watch' && /still coming in/.test(r.why) && /switch to 30 days \(final figures\)/.test(r.why)), P.rowsAll.map(r => r.dec + ': ' + r.why).join(' | '));
    ok('…the note and the heading say it, by the window\'s name', !A.$('plcWinNote').classList.contains('hide') && new RegExp(`<b>${NAME[k]}, `).test(A.$('plcWinNote').innerHTML) && new RegExp(`^${NAME[k]} .*still coming in$`).test(A.$('plxWin').textContent), A.$('plxWin').textContent);
    ok('…no "+$ last 7 days" under the spend: the window holds some of them', !/last 7 days<\/small>/.test(A.$('plxTable').innerHTML));
    A.C.setWin('30');
    await A.C.ensurePlc();
    ok('30 days: Placement decides again', A.C.getLast().win === '30' && A.C.getLast().rowsAll.some(r => r.dec === 'lower' || r.dec === 'raise') && A.$('plcWinNote').classList.contains('hide'));
  }

  console.log('== 3. remembered, picked on another Ads page, or in a link: the page opens on it ==');
  for (const [k, pane, run, bar] of [['lw', 'paneSt', 'ensureSt', 'stWin'], ['month', 'paneSt', 'ensureSt', 'stWin'], ['month', 'paneNgram', 'ensureNgram', 'ngWin'], ['lw', 'panePlc', 'ensurePlc', 'plcWinSeg']]) {
    const A = page({ win: k });
    await A.show(pane, run);
    ok(`${pane.slice(4)}, ${NAME[k]} remembered: opened on it, its button lit`, A.C.staWin() === k && /aria-pressed="true"/.test(A.chip(bar, k)) && (pane !== 'panePlc' || A.C.getLast().win === k), A.chip(bar, k));
  }
  {
    const A = page();
    A.ss['sellora.adsRange'] = 'month';
    await A.show('paneSt', 'ensureSt');
    ok('This month picked on the Overview: Search Term Analysis opens on This month', A.C.staWin() === 'month' && /aria-pressed="true"/.test(A.chip('stWin', 'month')), A.C.getWin());
    A.ss['sellora.adsRange'] = '13w';
    ok('…13 weeks picked there is not a window here: the window stays', A.C.staRangeAdopt() === false && A.C.getWin() === 'month');
    A.C.staStSet({ win: 'lw' }, false);
    ok('a link or a saved view with win=lw: Last week', A.C.getWin() === 'lw');
    A.C.staStSet({ win: '13w' }, false);
    ok('…win=13w is ignored', A.C.getWin() === 'lw');
  }

  console.log('== 4. not written yet by the backend: greyed, and never in the way ==');
  {
    const A = page({ none: CAL, win: 'lw' });
    for (const [pane, run, bar] of BARS) {
      await A.show(pane, run);
      await ticks();
      ok(`${pane.slice(4)}: both greyed "coming soon", saying it needs the backend; the page shows 30 days`, ['lw', 'month'].every(k => off(A.chip(bar, k)) && /<small>coming soon<\/small>/.test(A.chip(bar, k)) && /coming soon \(needs the backend\)/.test(A.chip(bar, k)))
        && A.C.staWin() === '30' && !off(A.chip(bar, '14')), A.chip(bar, 'lw'));
    }
    ok('…asked for once each, no retry', CAL.every(k => A.n[k] === 1), A.n);
  }
  {
    const hold = deferred();
    const A = page({ hold: hold.p });
    A.$('paneSt').classList.remove('hide');
    await A.C.ensureSt();
    ok('30 days picked: the page is drawn while the late reports are on their way, the two buttons say "loading…"', A.$('stTable').innerHTML.length > 200 && ['lw', 'month'].every(k => off(A.chip('stWin', k)) && /<small>loading…<\/small>/.test(A.chip('stWin', k))), A.chip('stWin', 'lw'));
    ok('…they were asked for last, after every report the page draws from', CAL.every(k => A.asked.indexOf(k) > A.asked.indexOf('plcRecent') && A.asked.indexOf(k) > A.asked.indexOf('srchTerm')), A.asked.join());
    hold.res();
    await ticks();
    ok('they arrive: both switch on by themselves', ['lw', 'month'].every(k => !off(A.chip('stWin', k)) && A.C.staWinOn(k)), A.chip('stWin', 'lw'));
  }

  console.log('== 5. a report for other days is never shown as this week or this month ==');
  {
    // the week before last: as on a Sunday before that day's pass, or after nights the job did not run
    const A = page({ win: 'lw', days: { lw: [pt(WD + 14), pt(WD + 8)] } });
    for (const [pane, run, bar] of BARS) {
      await A.show(pane, run);
      await ticks();
      ok(`${pane.slice(4)}: the report held is the week before: Last week is greyed "no figures yet", saying when it comes; 30 days is shown`, off(A.chip(bar, 'lw')) && /<small>no figures yet<\/small>/.test(A.chip(bar, 'lw')) && /the report for these days is not in yet/.test(A.chip(bar, 'lw'))
        && A.C.staWin() === '30' && !off(A.chip(bar, 'month')) && (pane !== 'panePlc' || (A.C.getLast().win === '30' && !A.C.plxWinOn('lw'))), A.chip(bar, 'lw'));
    }
    ok('…the picked window is remembered, so it comes back by itself with its report', A.C.getWin() === 'lw' && !A.C.staWinOn('lw'));
  }
  {
    // a Sunday, minutes into that day's pass: the new week's search terms are in, its targets and placements not yet
    const old = [pt(WD + 14), pt(WD + 8)];
    const A = page({ win: 'lw', edit: D => { D.tgtLastWeek = pack(tg, old[0], old[1]); D.plcLastWeek = pack(place, old[0], old[1]); } });
    await A.show('paneSt', 'ensureSt');
    await ticks();
    ok('the week\'s search terms are in, its targets are still the week before: Last week waits for both, so no card is empty', off(A.chip('stWin', 'lw')) && /<small>no figures yet<\/small>/.test(A.chip('stWin', 'lw')) && A.C.staWin() === '30' && !A.C.staWinOn('lw'), A.chip('stWin', 'lw'));
    await A.show('panePlc', 'ensurePlc');
    ok('…and Placement waits for its own report', off(A.chip('plcWinSeg', 'lw')) && A.C.getLast().win === '30' && !A.C.plxWinOn('lw'), A.chip('plcWinSeg', 'lw'));
  }
  {
    // one brand's report could not be read last night: it still holds the week before
    const old = [pt(WD + 14), pt(WD + 8)];
    const A = page({ win: 'lw', edit: D => ['stLastWeek', 'tgtLastWeek', 'plcLastWeek'].forEach(n => Object.assign(D[n].d.CPC, { from: old[0], to: old[1], stale: true })) });
    await A.show('paneSt', 'ensureSt');
    const M = A.C.staModel('ALL', 'lw');
    ok('one brand\'s report is the week before: Last week is on with the other brand\'s days, and that brand shows no figures for it', A.C.staWin() === 'lw' && M.have.SP.terms === 2 && M.have.SP.from === LW[0] && M.have.CPC.terms === 0 && M.rows.every(r => r.brand === 'SP')
      && new RegExp('calendar').test(A.chip('stWin', 'lw')), [M.have.SP, M.have.CPC]);
    await A.show('panePlc', 'ensurePlc');
    ok('…on Placement too: only the brand whose report is last week\'s', A.C.getLast().win === 'lw' && A.C.getLast().camps.length === 1 && A.C.getLast().camps[0].brand === 'SP', A.C.getLast().camps.map(c => c.brand));
  }
  {
    // the 1st of next month, as Amazon counts it: the reports still hold this month's days
    const first = (() => { const d = new Date(pt(0).slice(0, 8) + '01T12:00:00Z'); d.setUTCMonth(d.getUTCMonth() + 1); return d.toISOString().slice(0, 10); })();
    const A = page({ win: 'month', today: first });
    for (const [pane, run, bar] of BARS) {
      await A.show(pane, run);
      await ticks();
      ok(`${pane.slice(4)}, on the 1st: This month is greyed "from tomorrow" (no day of it is over), never last month's figures; 30 days is shown`, off(A.chip(bar, 'month')) && /<small>from tomorrow<\/small>/.test(A.chip(bar, 'month')) && /today is the 1st, so no day of this month is over yet/.test(A.chip(bar, 'month'))
        && A.C.staWin() === '30' && !A.C.staWinOn('month') && !A.C.plxWinOn('month'), A.chip(bar, 'month'));
    }
  }
  {
    // the 2nd, before that day's pass: the report held is last month's
    const A = page({ days: { month: [(() => { const d = new Date(MO[0] + 'T12:00:00Z'); d.setUTCMonth(d.getUTCMonth() - 1); return d.toISOString().slice(0, 10); })(), pt(Number(pt(0).slice(8)) + 1)] } });
    await A.show('paneSt', 'ensureSt');
    await ticks();
    ok('the report held is last month\'s: This month is greyed "no figures yet"', off(A.chip('stWin', 'month')) && /<small>no figures yet<\/small>/.test(A.chip('stWin', 'month')) && !A.C.staWinOn('month') && !off(A.chip('stWin', 'lw')), A.chip('stWin', 'month'));
  }

  console.log('== 6. Campaigns and the Campaign builder keep their own windows ==');
  {
    const A = page();
    ok('their list of windows is unchanged: 7, 14, 30 and 60 days, 30 days to yesterday', A.C.STA_WINS.map(w => w.k).join() === '7,14,30,60,30y');
  }

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.log('ERROR', e && e.stack); process.exit(1); });
