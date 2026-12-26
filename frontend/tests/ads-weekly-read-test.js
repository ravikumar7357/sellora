/* OUR OWN TEST (never touched by the sync): the weekly store that did not load is never saved over (24 Dec 2026), over the real files in
 * tests/ads-audit-test.js's sandbox, with the made-up accounts and the stand-in database of tests/ads-weekly-save-test.js.
 *   node tests/ads-weekly-read-test.js
 * Product Performance reads the weekly store, folds last night's caches into it and saves the whole of it. When the read had failed, the page
 * held only what the caches reach back to, and that was saved: the older ad figures and sessions were gone for good (ads/ppc-organic.js).
 * What it checks:
 *   1. the read fails, comes back half, or a part of it is not there: the page has last night's figures, says so in words, and not one document
 *      is written; the next opening that reads it saves all of it, and says nothing;
 *   2. no store yet (a new account), a brand that is new in it, a new year: saved, as before;
 *   3. a slow read is waited for; a save asked for before it is there (Refresh) is refused, in words;
 *   4. two people at the same time, the read of one of them failing: the store ends as if the other had been alone;
 *   5. the read fails on one screen and works on the next: saved, no words left;
 *   6. Inventory Guard's call and PPC & Organic (the old view): nothing written either;
 *   7. an account that may not read the store: the page as before, no words, nothing written. */
'use strict';
const { account, database, open, turn, copy, kept, WEEKS, rnd } = require('./ads-weekly-save-test.js');

let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + (typeof extra === 'string' ? extra : JSON.stringify(extra) || '').slice(0, 700) : '')); } };
const SAYS = 'The saved weekly figures did not load, so older ad spend and sessions are missing here. Nothing was saved over them. Reload the page to try again.';
// …and Product Performance's own line since 26 Dec 2026: the same words, then why, and "Try again" in place of "Reload the page"
const LINE = new RegExp('<div class="px-warn"(?: role="alert")?>' + SAYS.replace(' Reload the page to try again.', '').replace(/\./g, '\\.') + ' The reason: [^<]+\\. <button[^>]*data-pkretry="ppcn"[^>]*>Try again</button></div>', 'g');
const boxes = html => (html.match(LINE) || []).length;
const offline = () => Object.assign(new Error('Failed to get document because the client is offline.'), { code: 'unavailable' });
const denied = () => Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' });
/** The database's reads with something wrong: bad(path) → an error to throw, 'gone' (the answer is "there is none"), or nothing. A whole collection is 'weeklyrows/*'. */
const reads = (D, bad, who, read) => {
  const real = D.names(who || 'a', read);
  return {
    getDoc: async p => { const s = await real.getDoc(p), b = bad(p); if (b === 'gone') return { id: s.id, exists: () => false, data: () => undefined }; if (b) throw b; return s; },
    getDocs: async c => { const s = await real.getDocs(c), b = bad(c + '/*'); if (b) throw b; const docs = s.docs.filter(x => bad(c + '/' + x.id) !== 'gone'); return { docs, forEach: f => docs.forEach(f) }; },
  };
};
const weekly = p => p === 'audit/weekly' || p.startsWith('weeklyrows/');
const drawn = X => /class="px-tw/.test(X.pane()) && !/Loading the PPC figures/.test(X.pane());
const cells = (store, f) => Object.keys(store).filter(p => p.startsWith('weeklyrows/')).reduce((n, p) => n + Object.values(store[p].r).reduce((m, r) => m + Object.values(r.weeks).filter(c => c[f] != null).length, 0), 0);

(async () => {
  process.exitCode = 1;                                       // a page that never opens ends this process early: that is a failure too
  const A = account(7, 230, 25);                              // 255 products: 5 documents (4 the night before)
  const sound = database(A.docs, { open: true }), S = open(sound, A.caches);
  await S.run('ensurePpcn()');
  await turn(20);
  const whole = kept(sound.store), before = JSON.stringify(A.docs);   // the store a sound opening leaves; the store of the night before
  const none = database({}, { open: true }), N = open(none, A.caches);
  await N.run('ensurePpcn()');
  await turn(20);
  const nightOnly = N.pane();                                 // the page that has nothing but last night's caches

  console.log('== 1. the read failed, or came back half ==');
  for (const [name, bad] of [
    ['nothing of it can be read', p => weekly(p) && offline()],
    ['audit/weekly is read, its products are not', p => p.startsWith('weeklyrows/') && offline()],
    ['the list of products fails, and then one of the four documents', p => (p === 'weeklyrows/*' || p === 'weeklyrows/2') && offline()],
    ['one of the four documents is answered with "there is none"', p => p === 'weeklyrows/1' && 'gone'],
    ['an error of the database\'s own', p => p === 'audit/weekly' && new Error('ERP data 500: canceling statement due to statement timeout')],
  ]) {
    const D = database(A.docs, { open: true }), X = open(D, A.caches, { globals: reads(D, bad) });
    await X.run('ensurePpcn()');
    await turn(20);
    ok(`${name}: not one document is written, the store is as it was`, D.log.length === 0 && JSON.stringify(D.store) === before, D.log.map(x => x.p));
    ok('…the page is drawn with last night\'s figures, and says once, in words, what is missing', drawn(X) && boxes(X.pane()) === 1 && X.pane().replace(LINE, '') === nightOnly, [drawn(X), boxes(X.pane()), (X.pane().match(/<div class="px-warn.*?<\/div>/) || [''])[0]]);
    ok('…nothing asks before the tab is closed', !X.asks());
    const Y = open(D, A.caches, { who: 'b' });
    await Y.run('ensurePpcn()');
    await turn(20);
    ok('…the next opening reads it, saves all of it and says nothing', kept(D.store) === whole && drawn(Y) && !Y.pane().includes('did not load'));
  }
  {
    const D = database(A.docs, { open: true }), X = open(D, A.caches, { globals: reads(D, p => p === 'weeklyrows/*' && offline()) });
    await X.run('ensurePpcn()');
    await turn(20);
    ok('only the list of products fails, every document comes on its own: that is a sound read, saved as before', kept(D.store) === whole && !X.pane().includes('did not load'));
    ok('(what it is about: the store holds ad figures and sessions that last night\'s caches do not have)', cells(sound.store, 'spend') > cells(none.store, 'spend') + 500 && cells(sound.store, 'sessions') > cells(none.store, 'sessions') + 500,
      [cells(sound.store, 'spend'), cells(none.store, 'spend'), cells(sound.store, 'sessions'), cells(none.store, 'sessions')]);
  }

  console.log('== 2. nothing saved yet ==');
  {
    ok('a new account: the first store is saved, whole, and the page says nothing', none.store['audit/weekly'].n === 255 && none.log.length === 6 && !N.pane().includes('did not load'), none.log.length);
    const docs = copy(A.docs);
    Object.keys(docs).filter(p => p.startsWith('weeklyrows/')).forEach(p => { Object.keys(docs[p].r).forEach(a => { if (docs[p].r[a].brand === 'CPC') delete docs[p].r[a]; }); });
    const D = database(docs, { open: true }), X = open(D, A.caches);
    await X.run('ensurePpcn()');
    await turn(20);
    const brands = Object.keys(D.store).filter(p => p.startsWith('weeklyrows/')).flatMap(p => Object.values(D.store[p].r).map(r => r.brand));
    ok('a brand the store does not know yet: saved, next to the other one', D.log.length === 6 && ['SP', 'CPC'].every(b => brands.filter(x => x === b).length === A.P.filter(p => p.b === b).length), brands.length);
    const E = database(sound.store, { open: true }), c = copy(A.caches), wk = '2027-01-03';
    c.weekly.at = c.dailyAsin.at = '2027-01-05 05:12';
    Object.values(c.weekly.rows.SP).forEach(r => { r[wk] = [4, 40.5]; });
    const Y = open(E, c, { now: '2027-01-05T14:00:00Z' });
    await Y.run('ensurePpcn()');
    await turn(20);
    const m = E.store['audit/weekly'];
    ok('a new year: its first week is saved, and last year\'s ad figures and sessions stay', m.weeks[m.weeks.length - 1] === wk && m.at === '2027-01-05 05:12' && Object.values(E.store['weeklyrows/0'].r).some(r => r.weeks[wk] && r.weeks[wk].rev === 40.5)
      && cells(E.store, 'spend') === cells(sound.store, 'spend') && cells(E.store, 'sessions') === cells(sound.store, 'sessions'), [m.weeks.slice(-2), m.at]);
  }

  console.log('== 3. a slow read ==');
  {
    for (const [name, bad, good] of [['it comes in the end', () => null, true], ['it fails in the end', p => weekly(p) && offline(), false]]) {
      const D = database(A.docs, { open: true }), waits = [], X = open(D, A.caches, { globals: reads(D, bad, 'a', () => new Promise(r => { waits.push(r); })) });
      let over = false;
      X.run('ensurePpcn()').then(() => { over = true; });
      await turn(40);
      const why = await X.run('saveWeekly()').then(() => 'saved', e => e.message);
      ok(`${name}: until then the page waits, and a save (Refresh) is refused, in words`, !over && D.log.length === 0 && /did not load, and saving now would wipe what is in it — reload the page and try again$/.test(why), why);
      for (let i = 0; i < 400 && !(over && !waits.length); i++) { waits.splice(0).forEach(f => f()); await turn(2); }
      await turn(20);
      ok('…' + (good ? 'then last night goes in and all of it is saved, once' : 'then the page says so, and nothing is written'),
        over && drawn(X) && (good ? kept(D.store) === whole && D.log.length === 6 && !X.pane().includes('did not load') : JSON.stringify(D.store) === before && boxes(X.pane()) === 1), [over, D.log.length]);
    }
  }

  console.log('== 4. two at the same time, the read of one of them failing ==');
  {
    const bad = [], B = account(8, 130, 12), one = database(B.docs, { open: true });   // 142 products: 3 documents
    await open(one, B.caches).run('ensurePpcn()');
    await turn(20);
    for (let s = 1; s <= 60; s++) {
      const R = rnd(s * 977), D = database(B.docs), waits = [], read = () => new Promise(r => { waits.push(r); });
      const kind = [p => weekly(p) && offline(), p => p.startsWith('weeklyrows/') && offline(), p => p === 'weeklyrows/1' && 'gone'][s % 3];
      const X = open(D, B.caches, { globals: reads(D, kind, 'a', read) }), Y = open(D, B.caches, { who: 'b', read });
      const start = R(40), first = R(2);                       // who opens first, and after how many steps the other one does
      const go = [() => X.run('ensurePpcn()'), () => Y.run('ensurePpcn()')], runs = [go[first]()];
      for (let i = 0; i < 4000; i++) {
        if (i === start) runs.push(go[1 - first]());
        await turn(1);
        const all = [...waits.map((f, n) => [waits, n]), ...D.held.map((f, n) => [D.held, n])];
        if (!all.length) { if (runs.length > 1) { await turn(4); if (!waits.length && !D.held.length) break; } continue; }
        const [list, n] = all[R(all.length)];
        list.splice(n, 1)[0]();
      }
      await Promise.all(runs);
      if (kept(D.store) !== kept(one.store) || D.log.some(x => x.who === 'a') || boxes(X.pane()) !== 1 || Y.pane().includes('did not load')) bad.push(s);
    }
    ok('60 ways of mixing them: the store is the one the other leaves alone, and only the one it failed for is told', !bad.length, bad);
  }

  console.log('== 5. it fails on one screen and works on the next ==');
  {
    let down = true;
    const D = database(A.docs, { open: true }), X = open(D, A.caches, { globals: reads(D, p => down && weekly(p) && offline()) });
    await X.run('loadWeekly()');                                // the Overview, the Campaign builder … ask for it too
    ok('the first read failed: a save now is refused', await X.run('saveWeekly()').then(() => false, () => true) && D.log.length === 0);
    down = false;
    await X.run('ensurePpcn()');
    await turn(20);
    ok('…Product Performance reads it again: last night goes in, all of it is saved, no words left', kept(D.store) === whole && !X.pane().includes('did not load'));
  }

  console.log('== 6. the other two that fold the night in ==');
  {
    const D = database(A.docs, { open: true }), X = open(D, A.caches, { globals: Object.assign({ TAB_NOW: 'invguard' }, reads(D, p => weekly(p) && offline())) });
    await X.run('loadWeekly()');
    ok('Inventory Guard\'s call: the units of last night are there, nothing is written', await X.run('wNightly()') === '2026-12-24 05:12' && (await turn(20), D.log.length === 0) && X.run('Object.keys(WDAY.rows).length') > 200);
    const E = database(A.docs, { open: true }), Y = open(E, A.caches, { globals: Object.assign({ TAB_NOW: 'weekly' }, reads(E, p => weekly(p) && offline())) });
    await Y.run('ensureWeekly()');
    await turn(20);
    ok('PPC & Organic (the old view): its message line says it, in red, nothing is written', Y.C.els.wMsg.textContent === SAYS && Y.C.els.wMsg.className === 'err' && E.log.length === 0, Y.C.els.wMsg.textContent);
  }

  console.log('== 7. an account that may not read it ==');
  {
    const D = database(A.docs), X = open(D, A.caches, { globals: reads(D, p => weekly(p) && denied()) });
    await X.run('ensurePpcn()');
    await turn(20);
    ok('the page of last night\'s figures, as before, without a word about it, and nothing is written', X.pane() === nightOnly && D.log.length === 0 && !D.held.length);
  }

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
