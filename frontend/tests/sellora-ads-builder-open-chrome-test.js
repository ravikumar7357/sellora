/* OUR OWN TEST: Advertising › the Campaign builder opened by a link (PR 22, 23 Dec 2026)
 * What it checks: what arrives: a word with odd characters, many at once, words that are not ready, not known or of the other brand, a product or a size Sellora does not
 * know, the days, nonsense; a build or a draft that is open already is never replaced without asking (add, save, open, keep), nor while a launch is being sent; a page left
 * half loaded, two links before it is read, a read that fails.
 * With real clicks in headless Chrome, over tests/sellora-ads-builder-links-harness.js: made-up figures, nothing real reached or saved. The sums themselves:
 * tests/ads-builder-links-test.js. Without Chrome: SKIP, exit 0 — except in CI (CI=true), where it is required.
 * Screenshots: ADS_SHOTS=<dir>, else <OS temp>/sellora-ads-chrome.   CHROME=<path> for another browser.   One part only: node <this file> odd | builds | slow */
'use strict';
const { run, ok, eq, sleep, ODD, NAP, readyNap } = require('./sellora-ads-builder-links-harness.js');

run(async ({ H, MODE, ev, Hm, until, txt, press, shot, size, theme, fresh, signedIn, nav, built, state, readAll, to, enc, change, askTxt, drafts, builder, sideways, still, pale, errsNo, part }) => {
  await part('odd', 'What an address brings', async () => {
    await builder();
    for (const t of ODD) {
      await to(enc({ tab: 'build', p: NAP, w: 'SP|' + t, from: 'st' }));
      const s = await built();
      // a build a link opened and nobody touched, of another word of the same product: the question; without it here
      if (s.ask) await press('[data-cblask="open"]');
      const x = await state();
      eq(`"${t}" arrives letter for letter`, [x.key, x.words, x.note, x.h.w], [NAP, [t], '', 'SP|' + t]);
    }
    await to(enc({ tab: 'build', p: NAP, w: readyNap.map(t => 'SP|' + t).join('\n'), from: 'st' }));
    let s = await built();
    await press('[data-cblask="open"]');
    s = await state();
    eq(`${readyNap.length} words at once: every one, once`, [s.words.length, new Set(s.words).size, s.note], [readyNap.length, readyNap.length, '']);
    await H.send('Page.reload'); await signedIn(); s = await built();
    eq('…and after a reload', s.words.length, readyNap.length);
    await to(enc({ tab: 'build', p: 'SP|B0OVRPARNT', from: 'ppcn' }));
    s = await built();
    eq('a link to another product takes the place of a build nobody touched, without a question', [s.key, s.words, s.ask], ['SP|B0OVRPARNT', ['woven placemats'], false]);
    await to(enc({ tab: 'build', p: 'SP|B0NONPARNT', from: 'ppcn' }));
    s = await built();
    eq('a product with no ready word: an empty build that says so', [s.key, s.words, s.ask, /No word of this product is ready/.test(await txt('#cbBody'))], ['SP|B0NONPARNT', [], false, true]);
    await to(enc({ tab: 'build', p: NAP, w: 'SP|cotton napkins\nSP|red napkins\nSP|napkins\nSP|never seen before\nCPC|navy pillow covers\nSP|woven placemats\nXX|bad\nSP|', from: 'st' }));
    s = await built();
    eq('words that are not ready, not known, of the other brand or of another product stay out', s.words, ['cotton napkins']);
    ok('…and the page says which and why', /^5 of the 6 words did not come along:/.test(s.note) && /red napkins Its ACoS is over the target\./.test(s.note) && /napkins It has its own exact keyword/.test(s.note) && /never seen before It has no order in these days\./.test(s.note) && /navy pillow covers It is a word of your other brand\./.test(s.note) && /woven placemats Another product/.test(s.note), s.note);
    await shot('links-note-1440');
    ok('…the note reads well in light', !(await pale('.cbl-note')).length);
    await theme('dark');
    ok('…and dark', !(await pale('.cbl-note')).length);
    await theme('light');
    await to(enc({ tab: 'build', goal: 'new', p: 'SP|B0ZZZZZZZZ', from: 'invguard' }));
    await built();
    await readAll();
    await until(`!!document.querySelector('#cbBody .cbl-note')`, 8000, 'the note');
    s = await state();
    eq('a product Sellora does not know: no build, and it says so', [s.key, s.note], [null, 'Sellora does not know the product B0ZZZZZZZZ in Ridhi.']);
    await to(enc({ tab: 'build', goal: 'new', p: 'SP|b0newnapk2', from: 'invguard' }));
    s = await built();
    eq('a size typed for its product (small letters too): the product, with that size', [s.key, s.goal, s.sizes], ['SP|B0NEWPARNT', 'new', ['B0NEWNAPK2']]);
    await to(enc({ tab: 'build', goal: 'new', p: 'SP|B0NEWPARNT', s: 'B0PILLOW01', from: 'invguard' }));
    s = await built();
    ok('a size of another product: Sellora\'s own pick, and it says so', s.sizes.length === 2 && /not one of this product/.test(s.note), s);
    await to(enc({ tab: 'build', goal: 'nonsense', p: '<img src=x onerror=alert(1)>', w: '<b>x</b>', from: 'evil' }));
    s = await built();
    ok('an address with nonsense in it opens nothing and breaks nothing', s.key === 'SP|B0NEWPARNT' && !(await ev(`!!document.querySelector('#paneCbuild img[src="x"]')`)), s);
    await to(enc({ tab: 'build', p: NAP, w: 'SP|cotton napkins', win: '7', from: 'st' }));
    s = await built();
    ok('the days of the link are the days of the page', s.win === '7' && (await ev(`document.querySelector('#cbWin .on').dataset.cbwin`)) === '7', s);
  });

  await part('builds', 'A build that is open already', async () => {
    const A = enc({ tab: 'build', p: NAP, w: 'SP|cotton napkins', from: 'st' }), B2 = enc({ tab: 'build', p: NAP, w: 'SP|linen napkins', from: 'st' }), O = enc({ tab: 'build', p: 'CPC|B0PCVPARNT', from: 'ppcn' });
    await builder();
    await to(A);
    let s = await built();
    await to(A);
    s = await built();
    eq('the same link twice: the same build, no question', [s.words, s.ask], [['cotton napkins'], false]);
    await to(B2);
    s = await built();
    ok('another word of the same product: it asks', s.ask && s.words.length === 1 && s.words[0] === 'cotton napkins', s);
    await until(`/napkin.* opens .*napkin/i.test((document.querySelector('.cbl-ask') || {}).textContent || '')`, 15000, 'the products\' names').catch(() => {});
    ok('…in plain words', /^You have a build open: (Napkin|Cloth napkins) \(Ridhi\), Best words, not saved\.The link from Search Term Analysis opens (Napkin|Cloth napkins) \(Ridhi\), Best words, with “linen napkins”\.Add the word to my buildOpen it, without mineKeep mine$/.test(await askTxt()), await askTxt());
    await press('[data-cblask="add"]');
    s = await state();
    eq('Add: both words are in it, and in the address', [s.words.slice().sort(), s.ask, s.h.w], [['cotton napkins', 'linen napkins'], false, 'SP|cotton napkins\nSP|linen napkins']);
    await to(B2);
    s = await built();
    eq('…the same link again asks nothing', [s.words.length, s.ask], [2, false]);
    await change('[data-cbtotal]', '44');
    await to(O);
    s = await built();
    ok('a budget was typed: another product\'s link asks, and the build stands as it was', s.ask && s.key === NAP && s.total === 44 && s.words.length === 2, s);
    ok('…the question', /^You have a build open: (Napkin|Cloth napkins) \(Ridhi\), Best words, not saved\.The link from Product Performance opens Pillow covers? \(Cotton Print Club\), Best words\.Save mine as a draft, then open itOpen it, without mineKeep mine$/.test(await askTxt()), await askTxt());
    await ev('scrollTo(0, 0)');
    await still();
    await shot('links-ask-1440');
    ok('…readable in light', !(await pale('.cbl-ask')).length);
    await theme('dark');
    ok('…and dark', !(await pale('.cbl-ask')).length);
    await shot('links-ask-dark-1440');
    await size(390, 844, true);
    await sleep(600);
    await ev(`document.querySelector('.cbl-ask').scrollIntoView({ block: 'center' })`);
    await still();
    await shot('links-ask-dark-390');
    ok('…on a phone: nothing wider than the screen, each button 44 px high', await sideways() <= 1 && await ev(`[...document.querySelectorAll('.cbl-ask button')].every(b => b.getBoundingClientRect().height >= 44)`));
    await theme('light');
    await shot('links-ask-390');
    await size(1440, 900);
    await sleep(300);
    // by keyboard: it stands at the question, stays there when the page is drawn again, and goes on at the build after the answer
    const at = `(a => (a.closest('.cbl-ask') ? 'ask:' + (a.dataset.cblask || '') : a.dataset.cbtab ? 'tab:' + a.dataset.cbtab : a.tagName))(document.activeElement)`;
    const kb = [await ev(at)];
    await ev(`document.querySelector('[data-cblask="keep"]').focus()`);
    await ev(`window.__H('renderBuilder()') && 1`);
    kb.push(await ev(at));
    await H.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' });
    await H.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
    await sleep(200);
    kb.push(await ev(at));
    eq('by keyboard: at the question when it comes up, on its button when the page is drawn again, at the build after Enter', kb, ['ask:', 'ask:keep', 'tab:build']);
    s = await state();
    eq('Keep mine: nothing changed, and the address is its own again', [s.key, s.total, s.words.length, s.ask, s.h.p], [NAP, 44, 2, false, NAP]);
    await to(O);
    await built();
    await to('st');
    await until(`!document.getElementById('paneSt').classList.contains('hide')`, 8000, 'another page');
    await to('cbuild');
    s = await built();
    eq('the question left open, another page, back by the menu: the build is there, the question gone', [s.key, s.total, s.ask], [NAP, 44, false]);
    await to(O);
    await built();
    await press('[data-cblask="save"]');
    await until(`window.__H("CB.b && CB.b.key === 'CPC|B0PCVPARNT'")`, 8000, 'saved, then opened');
    s = await state();
    eq('Save mine, then open: a draft for the team, and the link\'s build', [(await drafts()).filter(d => d[0] === 'B0NAPPARNT'), s.key, s.id, s.ask, s.words.length], [[['B0NAPPARNT', 'best', 44]], 'CPC|B0PCVPARNT', '', false, 3]);
    // the draft opened again, untouched
    await press('#cbTabs [data-cbtab="launched"]');
    await until(`!!document.querySelector('[data-lnddraft]')`, 8000, 'the drafts');
    const id = await ev(`(() => { const x = [...window.__FB.STORE].find(([p, v]) => p.startsWith('adsActions/') && v.status === 'draft' && v.launch.pk === 'B0NAPPARNT'); return x[1].id || x[0].split('/')[1]; })()`);
    await press(`[data-lnddraft="${id}"]`);
    s = await built();
    eq('the draft opens as it was saved', [s.id, s.total, s.words.length], [id, 44, 2]);
    await to(O);
    s = await built();
    ok('a saved draft is open: it asks, and says that the draft stays', s.ask && /a saved draft\./.test(await askTxt()) && /Open it\. My draft stays under LaunchedKeep mine$/.test(await askTxt()), await askTxt());
    await press('[data-cblask="open"]');
    s = await state();
    eq('…opened: the draft is still there, as it was', [s.key, s.id, (await drafts()).filter(d => d[0] === 'B0NAPPARNT')], ['CPC|B0PCVPARNT', '', [['B0NAPPARNT', 'best', 44]]]);
    await to(enc({ tab: 'build', d: id, p: NAP, from: 'invguard' }));
    s = await built();
    eq('a link to the draft opens it', [s.id, s.ask], [id, false]);
    await change('[data-cbtotal]', '55');
    await to(O);
    s = await built();
    ok('the draft was changed: it says so', s.ask && /a draft with changes you did not save\./.test(await askTxt()), await askTxt());
    await press('[data-cblask="save"]');
    await until(`window.__H("CB.b && CB.b.key === 'CPC|B0PCVPARNT'")`, 8000, 'saved, then opened');
    eq('…saved into the same draft, then opened', (await drafts()).filter(d => d[0] === 'B0NAPPARNT'), [['B0NAPPARNT', 'best', 55]]);
    // a build begun by hand
    await press('#cbAgain');
    await press('#cbTabs [data-cbtab="words"]');
    await press('#cbTable [data-cbgo]');
    s = await built();
    const mine = s.key;
    await to(mine === NAP ? O : A);
    s = await built();
    ok('a build begun by hand, nothing changed in it yet: it asks too', s.ask && s.key === mine, s);
    await press('[data-cblask="open"]');
    s = await state();
    ok('Open it, without mine: the link\'s', !s.ask && s.key !== mine, s);
    errsNo('the questions');

    console.log('  -- while a launch is being sent, a failed save --');
    // (cotton and linen napkins are in the draft saved above: taken, so another word here)
    await to(A); s = await built(); if (s.ask) await press('[data-cblask="open"]');
    ok('a word that is in a draft by now does not come along, and the page says so', !(await state()).words.length && /cotton napkins/.test((await state()).note), await state());
    await to(enc({ tab: 'build', p: NAP, w: 'SP|napkins color 07', from: 'st' })); s = await built(); if (s.ask) await press('[data-cblask="open"]');
    await readAll();
    await change('[data-cbtotal]', '20');
    await until(`!document.querySelector('[data-cbdo="review"]').disabled`, 8000, 'the checks green');
    await ev('window.__FB.wait = 0');
    await Hm(`(() => { const f = staRlSave; window.__held = new Promise(r => { window.__go = r; }); staRlSave = async (...a) => { await window.__held; staRlSave = f; return f(...a); }; return 1; })()`);
    await press('[data-cbdo="review"]');
    await to(O);
    s = await Hm(`({ busy: CB.busy, key: CB.b && CB.b.key, link: !!CB.link })`);
    eq('a link while a launch is being sent waits', [s.busy, s.key, s.link], ['review', NAP, true]);
    await ev('window.__go()');
    s = await built();
    eq('…then opens, and the launch is in the review list', [s.key, s.ask, await ev(`[...window.__FB.STORE].filter(([p, v]) => p.startsWith('adsActions/') && v.kind === 'launch' && v.status === 'review').length`)], ['CPC|B0PCVPARNT', false, 1]);
    await change('[data-cbtotal]', '33');
    await to(enc({ tab: 'build', p: 'SP|B0OVRPARNT', from: 'ppcn' }));
    await built();
    await Hm(`(() => { window.__f = staRlSave; staRlSave = async () => { throw new Error('the save failed'); }; return 1; })()`);
    await press('[data-cblask="save"]');
    await sleep(600);
    s = await state();
    ok('the draft could not be saved: the build stays, and so does the question', s.ask && s.key === 'CPC|B0PCVPARNT' && s.total === 33, s);
    await Hm('staRlSave = window.__f; 1');
    await press('[data-cblask="keep"]');
    H.errs.splice(0);
  });

  await part('slow', 'A page left half loaded', async () => {
    MODE.wait = q => (q.cache ? 1500 : 0);
    const A = enc({ tab: 'build', p: NAP, w: 'SP|cotton napkins', from: 'st' });
    await nav(A);
    await until(`!document.getElementById('paneCbuild').classList.contains('hide')`, 15000, 'the pane');
    ok('while it loads the address is left as it is', /from=st/.test(await ev('location.hash')) && !(await Hm('!!CB.b')));
    await to('trends');
    await sleep(3500);
    ok('left while loading: nothing opens behind the other page', !(await Hm('!!CB.b')) && /^#trends/.test(await ev('location.hash')));
    await ev('history.back()');
    let s = await built();
    eq('Back: the link opens now', [s.key, s.words, s.ask], [NAP, ['cotton napkins'], false]);
    // reloaded, and a second link before the first is read
    await nav(A);
    await until(`!document.getElementById('paneCbuild').classList.contains('hide')`, 15000, 'the pane');
    await to(enc({ tab: 'build', p: 'CPC|B0PCVPARNT', from: 'ppcn' }));
    s = await built();
    eq('two links before the page is read: the second one, no question', [s.key, s.ask], ['CPC|B0PCVPARNT', false]);
    MODE.wait = null;
    await fresh();
    MODE.fail = true;
    await nav(A);
    await until(`!!document.querySelector('#cbBody [data-cbretry]')`, 60000, 'the read failed');
    ok('the read failed: it says so, and the link is not lost', /from=st/.test(await ev('location.hash')));
    MODE.fail = false;
    await press('#cbBody [data-cbretry]');
    s = await built();
    eq('Try again opens it', [s.key, s.words], [NAP, ['cotton napkins']]);
    H.errs.splice(0);
    // Product Performance: the search terms cannot be read
    await fresh();
    await nav('ppcn');
    await until(`!!document.querySelector('#panePpcn [data-pxwhy="B0NAPPARNT"]')`, 30000, 'the products');
    MODE.fail = true;
    await press('#panePpcn [data-pxwhy="B0NAPPARNT"]');
    await until(`!!document.querySelector('#cblProd [data-cblagain]')`, 60000, 'the line says so');
    ok('Product Performance: the words could not be read, and the page itself stands', /could not be read/.test(await txt('#cblProd')) && !!(await ev(`!!document.querySelector('.pw-hero')`)));
    MODE.fail = false;
    await press('#cblProd [data-cblagain]');
    await until(`!!document.querySelector('#cblProd a.cbl-go')`, 25000, 'read now');
    ok('…Try again reads them', true);
    H.errs.splice(0);
  });
});
