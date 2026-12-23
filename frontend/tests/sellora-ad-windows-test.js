/* OUR OWN TEST: the 14 and 60 days of Search Term Analysis, N-Gram and Placement, once the backend writes their reports
 * (22 Dec 2026: the backend's windows timer, backend/src/modules/ads/timers/windows.ts). Checked here, over the real files:
 *   1. the six reports are read after everything else and only once: no page's first draw waits for them; the chips say
 *      "loading…" meanwhile, then switch on with their days; not written yet: "coming soon" as before;
 *   2. 14 or 60 days remembered: the page waits for them and opens on that window;
 *   3. a report that cannot be read: tried again by itself, then "could not be read", and again at the next opening;
 *   4. the two windows end yesterday, so no negative and no pause (Search Term Analysis), no Raise or Lower (Placement), both
 *      brands: 30 days stays the window to act on.
 *   node tests/sellora-ad-windows-test.js */
'use strict';
require('./sellora-test-clock.js');   // the days below count back from today: no midnight while it runs
const { setup } = require('./ppc-history-test.js');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + extra : '')); } };
const tick = () => new Promise(r => setImmediate(r));
const ticks = async n => { for (let i = 0; i < (n || 20); i++) await tick(); };
const SIX = ['stD14', 'stD60', 'tgtD14', 'tgtD60', 'plcD14', 'plcD60'];
// Today in Amazon's own date (Pacific), and n days before it.
const pt = n => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(new Date(Date.now() - n * 86400000));
const now = () => new Date(Date.now() + 5.5 * 3600000).toISOString().slice(0, 16).replace('T', ' ');   // a cache's time, India

/* ---------- the caches: one campaign a brand, a term that only spends, a target, two placements ---------- */
const term = b => ({ ag: b + 'g1', cid: b + 'c1', cn: b + ' - Runner - Broad', agn: 'Runner', t: 'cheap plastic runner', kw: 'table runner', mt: 'BROAD', i: 9000, c: 300, sp: 240, o: 0, s: 0 });
const good = b => Object.assign(term(b), { t: 'cotton table runner', c: 200, sp: 60, o: 30, s: 900 });
const target = b => ({ ag: b + 'g1', cid: b + 'c1', cn: b + ' - Runner - Broad', agn: 'Runner', t: 'table runner', kid: b + 'k1', mt: 'BROAD', i: 20000, c: 500, sp: 300, o: 30, s: 900 });
const place = b => [{ cid: b + 'c1', cn: b + ' - Runner - Broad', p: 'Top of Search on-Amazon', i: 5000, c: 400, sp: 150, o: 40, s: 1600 },
  { cid: b + 'c1', cn: b + ' - Runner - Broad', p: 'Other on-Amazon', i: 3000, c: 400, sp: 200, o: 0, s: 0 }];
const pack = (rows, from, to) => ({ at: now(), from, to, d: Object.fromEntries(['SP', 'CPC'].map(b => [b, { from, to, rows: rows(b) }])) });
const both = f => ({ at: now(), d: { SP: f('SP'), CPC: f('CPC') } });
function caches() {
  const st = b => [term(b), good(b)], tg = b => [target(b)];
  const o = {
    srchTerm: both(b => ({ rows: st(b), from: pt(30), to: pt(1) })), targeting: both(b => ({ rows: tg(b), from: pt(30), to: pt(1) })), adGroup: both(b => ({ rows: [], groups: { [b + 'g1']: { a: ['B0' + b + '000001'] } } })),
    adEntities: both(b => ({ cp: { [b + 'c1']: [b + ' - Runner - Broad', 'ENABLED', 50, 'LEGACY_FOR_SALES', 20, 30, 10, 'MANUAL', 0] } })),
    stSettled: pack(st, pt(37), pt(8)), tgtSettled: pack(tg, pt(37), pt(8)), plcSettled: pack(place, pt(37), pt(8)),
    stRecent: pack(st, pt(7), pt(1)), tgtRecent: pack(tg, pt(7), pt(1)), plcRecent: pack(place, pt(7), pt(1)),
  };
  ['14', '60'].forEach(k => { o['stD' + k] = pack(st, pt(+k), pt(1)); o['tgtD' + k] = pack(tg, pt(+k), pt(1)); o['plcD' + k] = pack(place, pt(+k), pt(1)); });
  return o;
}
// The page over those caches. o: { none: caches not written, fail: cache → how many first asks fail, hold: a promise the six wait
// for, win: the window remembered on this device }. asked: every cache asked for, in order; waits: the retry waits.
function page(o) {
  o = o || {};
  const D = caches(), n = {}, asked = [], waits = [];
  const S = setup({ plc: true, ngram: true, names: ['ST', 'ensureSt', 'ensureNgram', 'ensurePlc', 'staWin', 'staWinOn', 'staModel', 'staMoreFor', 'staWinPick', 'plxModel', 'plxWinOn', 'getLast: () => PLX_LAST',
    'setWin: k => { STA_WIN = k; }'], ctx: {
    baCall: async q => {
      const k = q.cache;
      n[k] = (n[k] || 0) + 1;
      asked.push(k);
      if (SIX.includes(k) && o.hold) await o.hold;
      if ((o.fail || {})[k] >= n[k]) throw new Error('The backend sent something that is not data: (HTTP 502)');
      if (!D[k] || (o.none || []).includes(k)) throw new Error('nothing cached');
      return { ok: true, data: JSON.parse(JSON.stringify(D[k])) };
    },
    setTimeout: (f, ms) => { if (ms >= 2000) waits.push(ms); Promise.resolve().then(f); return 0; },
  } });
  ['paneSt', 'paneNgram', 'panePlc'].forEach(id => S.$(id).classList.add('hide'));
  S.$('stBrand').value = 'ALL';
  S.$('plcBrand').value = 'ALL';
  if (o.win) S.C.setWin(o.win);
  const chip = (id, k) => (new RegExp(`<button[^>]*data-win="${k}"[^>]*>[\\s\\S]*?</button>`).exec(S.$(id).innerHTML) || [''])[0];
  return Object.assign(S, { n, asked, waits, D, chip });
}
const deferred = () => { let res; const p = new Promise(r => { res = r; }); return { p, res }; };
const off = h => / disabled/.test(h);

(async () => {
  console.log('== 1. read after everything else, never in the way ==');
  {
    const hold = deferred();
    const A = page({ hold: hold.p });
    A.$('paneSt').classList.remove('hide');
    await A.C.ensureSt();
    ok('30 days: the page is drawn while the six are still on their way', A.C.ST.loaded && A.C.ST.extra && A.$('stTable').innerHTML.length > 200 && A.C.staWin() === '30');
    ok('…they were asked for last, after every report the page draws from', SIX.every(k => A.asked.indexOf(k) > A.asked.indexOf('plcRecent') && A.asked.indexOf(k) > A.asked.indexOf('srchTerm')), A.asked.join());
    ok('…and the 14 and 60 chips say "loading…", not "coming soon"', ['14', '60'].every(k => off(A.chip('stWin', k)) && /<small>loading…<\/small>/.test(A.chip('stWin', k))), A.chip('stWin', '14'));
    hold.res();
    await ticks();
    ok('they arrive: both chips switch on by themselves, with their days', ['14', '60'].every(k => !off(A.chip('stWin', k)) && A.C.staWinOn(k) && !/coming soon|loading/.test(A.chip('stWin', k))), A.chip('stWin', '14'));
    ok('…the tip says the last days\' sales are still coming in, and that 30 days (final figures) is the window to act on', /still coming in, so nothing is negated or paused from it: 30 days \(final figures\) is the window to act on/.test(A.chip('stWin', '60')), A.chip('stWin', '60'));
    ok('…the window in use stays 30 days', A.C.staWin() === '30');
    A.$('paneSt').classList.add('hide');
    A.$('paneNgram').classList.remove('hide');
    await A.C.ensureNgram();
    A.$('paneNgram').classList.add('hide');
    A.$('panePlc').classList.remove('hide');
    await A.C.ensurePlc();
    ok('N-Gram and Placement use the same ones: each read once', SIX.every(k => A.n[k] === 1), JSON.stringify(A.n));
    ok('…with both chips on there too', ['14', '60'].every(k => !off(A.chip('ngWin', k)) && !off(A.chip('plcWinSeg', k))), A.chip('plcWinSeg', '14'));
  }
  {
    const A = page({ none: SIX });
    A.$('paneSt').classList.remove('hide');
    await A.C.ensureSt();
    await ticks();
    ok('not written yet by the backend: greyed "coming soon" as before, no retry', ['14', '60'].every(k => off(A.chip('stWin', k)) && /<small>coming soon<\/small>/.test(A.chip('stWin', k))) && !A.waits.length && SIX.every(k => A.n[k] === 1), A.chip('stWin', '14'));
  }

  console.log('== 2. 14 or 60 days remembered: the page opens on it ==');
  for (const [k, pane, run, bar] of [['14', 'paneSt', 'ensureSt', 'stWin'], ['60', 'paneSt', 'ensureSt', 'stWin'], ['60', 'paneNgram', 'ensureNgram', 'ngWin'], ['14', 'panePlc', 'ensurePlc', 'plcWinSeg']]) {
    const A = page({ win: k });
    A.$(pane).classList.remove('hide');
    await A.C[run]();
    ok(`${pane.slice(4)}, ${k} days: opened on it, its chip lit`, A.C.staWin() === k && /aria-pressed="true"/.test(A.chip(bar, k)) && (pane !== 'panePlc' || A.C.getLast().win === k), A.chip(bar, k));
  }

  console.log('== 3. a report that cannot be read ==');
  {
    const A = page({ fail: { stD60: 2 } });
    A.$('paneSt').classList.remove('hide');
    await A.C.ensureSt();
    await ticks();
    ok('tried again by itself (2 s, then 4 s) until read, and only that one', A.n.stD60 === 3 && A.n.stD14 === 1 && A.waits.join() === '2000,4000' && !off(A.chip('stWin', '60')), JSON.stringify([A.n.stD60, A.n.stD14, A.waits]));
  }
  {
    const A = page({ fail: { stD60: 5 } });
    A.$('paneSt').classList.remove('hide');
    await A.C.ensureSt();
    await ticks(40);
    ok('a lasting failure: five tries, then the chip says "could not be read" (14 days is on)', A.n.stD60 === 5 && off(A.chip('stWin', '60')) && /could not be read/.test(A.chip('stWin', '60')) && !off(A.chip('stWin', '14')), A.chip('stWin', '60'));
    ok('…the page itself is there: its own reports were not read again', A.n.srchTerm === 1 && A.n.stSettled === 1 && A.$('stTable').innerHTML.length > 200);
    await A.C.ensureSt();
    await ticks();
    ok('…the next opening reads it again: on', A.n.stD60 === 6 && !off(A.chip('stWin', '60')));
  }

  console.log('== 4. both windows end yesterday: to look at, not to act on ==');
  for (const k of ['14', '60']) {
    const A = page({ win: k });
    A.$('paneSt').classList.remove('hide');
    await A.C.ensureSt();
    const rowsOf = (b, win) => A.C.staModel(b, win).rows;
    const neg = (b, win) => rowsOf(b, win).filter(r => r.next === 'neg').length;
    ok(`Search Term Analysis, ${k} days: figures for both brands, no negative from any of them`, ['SP', 'CPC'].every(b => rowsOf(b, k).length === 2 && !neg(b, k) && A.C.staModel(b, k).info[b].noNeg === true),
      JSON.stringify(['SP', 'CPC'].map(b => rowsOf(b, k).map(r => r.next))));
    ok('…while 30 days does suggest them, from the same figures', ['SP', 'CPC'].every(b => neg(b, '30') === 1), JSON.stringify(['SP', 'CPC'].map(b => rowsOf(b, '30').map(r => [r.next, r.hold, r.softNote]))));
    ok('…the note says so, with the way back to 30 days', !A.$('stWinNote').classList.contains('hide') && /its last days' sales are not all in/.test(A.$('stWinNote').innerHTML) && /data-win="30"/.test(A.$('stWinNote').innerHTML), A.$('stWinNote').innerHTML);
    A.$('paneSt').classList.add('hide');
    A.$('panePlc').classList.remove('hide');
    await A.C.ensurePlc();
    const P = A.C.getLast();
    ok(`Placement, ${k} days: both brands, no Raise or Lower: Watch, with the reason`, P.win === k && P.camps.length === 2 && P.rowsAll.every(r => r.dec !== 'raise' && r.dec !== 'lower') && P.rowsAll.some(r => r.dec === 'watch' && /still coming in/.test(r.why) && /switch to 30 days \(final figures\)/.test(r.why)),
      P.rowsAll.map(r => r.dec + ': ' + r.why).join(' | '));
    ok('…the note and the heading say it', !A.$('plcWinNote').classList.contains('hide') && new RegExp(`<b>${k} days, `).test(A.$('plcWinNote').innerHTML) && new RegExp(`^${k} days .*still coming in$`).test(A.$('plxWin').textContent), A.$('plxWin').textContent);
    ok('…the last 7 days are in the window already: no "+$ last 7 days" under the spend', !/last 7 days<\/small>/.test(A.$('plxTable').innerHTML) && !/not counted/.test(A.$('plxTable').innerHTML));
    A.C.setWin('30');
    await A.C.ensurePlc();
    const P30 = A.C.getLast();
    ok('30 days: Placement decides again, with the last 7 days under the spend', P30.win === '30' && P30.rowsAll.some(r => r.dec === 'lower' || r.dec === 'raise') && A.$('plcWinNote').classList.contains('hide') && /last 7 days<\/small>/.test(A.$('plxTable').innerHTML), P30.rowsAll.map(r => r.dec + ': ' + r.why).join(' | '));
  }

  console.log('== 5. 30 days (final figures), and 30 days to yesterday under More (22 Dec 2026) ==');
  {
    const A = page({ win: '30y' });
    A.$('paneSt').classList.remove('hide');
    await A.C.ensureSt();
    const words = k => A.chip('stWin', k).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    ok('two buttons: "30 days" (days 8–37 ago) on view, and "30 days to yesterday", the nightly report, under More', /^30 days settled /.test(words('30')) && !/data-more/.test(A.chip('stWin', '30')) && /^30 days to yesterday calendar /.test(words('30y')) && /data-more="2"/.test(A.chip('stWin', '30y')) && A.C.staWin() === '30y' && /aria-pressed="true"/.test(A.chip('stWin', '30y')), [words('30'), words('30y')]);
    ok('…figures for both brands, no negative from any of them, and the note leads back to the settled days', ['SP', 'CPC'].every(b => A.C.staModel(b, '30y').rows.length === 2 && !A.C.staModel(b, '30y').rows.some(r => r.next === 'neg') && A.C.staModel(b, '30y').info[b].noNeg === true)
      && /Switch to 30 days \(final figures\)/.test(A.$('stWinNote').innerHTML), A.$('stWinNote').innerHTML);
    A.$('paneSt').classList.add('hide');
    A.$('panePlc').classList.remove('hide');
    await A.C.ensurePlc();
    ok('Placement has no such report: it stays on the 30 days (final figures), with no button for it', A.C.getLast().win === '30' && !A.chip('plcWinSeg', '30y') && /aria-pressed="true"/.test(A.chip('plcWinSeg', '30')), A.$('plcWinSeg').innerHTML.slice(0, 400));
    const B = page({ none: SIX.concat('srchTerm', 'targeting') });
    B.$('paneSt').classList.remove('hide');
    await B.C.ensureSt().catch(() => {});
    ok('the nightly report not there: its button waits ("not read yet"), the settled days stay', off(B.chip('stWin', '30y')) && /not read yet/.test(B.chip('stWin', '30y')) && B.C.staWin() === '30', B.chip('stWin', '30y'));
  }

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.log('ERROR', e && e.stack); process.exit(1); });
