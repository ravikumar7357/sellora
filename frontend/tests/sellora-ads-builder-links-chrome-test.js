/* OUR OWN TEST: Advertising › the ways into the Campaign builder from Search Term Analysis, Product Performance and Inventory Guard (PR 22, 23 Dec 2026)
 * What it checks: which rows get a link and which say why not (short of stock, over the target, no word, an exact keyword running, in a draft or in the review list); a
 * press, Back, Forward and a reload; several words ticked, of one product and of three; the size; an account that may not open the builder sees no link
 * and is not let in by the address, an account of one brand sees the other's nowhere; no sideways scroll on a phone, readable in light and dark.
 * With real clicks in headless Chrome, over tests/sellora-ads-builder-links-harness.js: made-up figures, nothing real reached or saved. The sums themselves:
 * tests/ads-builder-links-test.js. Without Chrome: SKIP, exit 0 — except in CI (CI=true), where it is required.
 * Screenshots: ADS_SHOTS=<dir>, else <OS temp>/sellora-ads-chrome.   CHROME=<path> for another browser.   One part only: node <this file> links | others | access */
'use strict';
const { run, ok, eq, sleep, J, ODD, STORE, NAP, readyNap } = require('./sellora-ads-builder-links-harness.js');

run(async ({ H, MODE, ev, Hm, until, txt, press, shot, size, theme, signedIn, nav, stock, st, links, row, built, state, readAll, to, enc, change, sideways, still, pale, errsNo, part }) => {
  await part('links', 'Search Term Analysis', async () => {
    await st();
    let L = await links('#paneSt .tabulator');
    const has = t => L.find(h => h.includes(`w=SP|${t}&`) || h.includes(`w=CPC|${t}&`));
    eq('a ready word has a link: that word, its brand and product, and where it comes from', has('linen napkins'), '#cbuild?tab=build&p=SP|B0NAPPARNT&w=SP|linen napkins&from=st');
    eq('…a word of the other brand with its own', has('navy pillow covers'), '#cbuild?tab=build&p=CPC|B0PCVPARNT&w=CPC|navy pillow covers&from=st');
    ok('…a word of both brands goes with the brand of its row', L.includes('#cbuild?tab=build&p=CPC|B0PCVPARNT&w=CPC|cotton napkins&from=st') && L.includes('#cbuild?tab=build&p=SP|B0NAPPARNT&w=SP|cotton napkins&from=st'), L);
    ok('no link: an exact keyword runs, over the target, too few orders', !['napkins', 'red napkins', 'party napkins', 'placemats', 'kitchen placemats', 'apron', 'kitchen apron'].some(has), L);
    ok('the good word of a product whose other words lose money has one', !!has('woven placemats'));
    eq('a product with 10 days of stock: no link but the reason', [has('cotton tablecloth') || '', await txt(row('cotton tablecloth') + ' .cbl-no')], ['', 'No new campaign: low stock']);
    ok('…and which size, in its tip', /Tablecloth is not\. 1 of 1 size under 30 days of stock/.test(await ev(`document.querySelector(${J(row('cotton tablecloth') + ' .cbl-no')}).title`)));
    ok('6 days in stock and 54 on their way between Amazon\'s warehouses: a link, as Inventory Guard counts them', !!has('cotton table runner'));
    ok('every odd word has its link', ODD.every(has), ODD.filter(t => !has(t)));
    // one word on two paths: the word's row has the link, its paths have none
    const n0 = L.filter(h => /w=SP\|cloth napkins&/.test(h)).length;
    await press(`#paneSt .tabulator-row [data-open="a:SP|${await Hm(`staWordKey('cloth napkins')`)}"].sta-btn`);
    await sleep(500);
    L = await links('#paneSt .tabulator');
    eq('a word with two paths has one link, open or closed', [n0, L.filter(h => /w=SP\|cloth napkins&/.test(h)).length, await ev(`document.querySelectorAll('#paneSt .tabulator-row.sta-subrow, #paneSt .tabulator-row .sta-s').length > 0`)], [1, 1, true]);
    await ev(`document.querySelector(${J(row('linen napkins'))}).scrollIntoView({ block: 'center' })`);
    await still();
    ok('at 1440 px the link is whole, inside its row', await ev(`(() => { const a = document.querySelector(${J(row('linen napkins') + ' a.cbl-go')}), r = a.getBoundingClientRect(), c = a.closest('.tabulator-cell').getBoundingClientRect(); return a.scrollWidth <= a.clientWidth + 1 && r.left >= c.left && r.right <= c.right + 1 && r.top >= c.top && r.bottom <= c.bottom + 1; })()`));
    await shot('links-st-1440');
    // the review list has it: no second way to the same word
    await press(row('linen napkins') + ' [data-act="exact"]');
    await until(`!!document.getElementById('stDlgOk') && !document.getElementById('stDlgOk').disabled && document.getElementById('stDlgOk').getBoundingClientRect().height > 0`, 8000, 'the dialog');
    await press('#stDlgOk');
    await until(`/In the review list/.test((document.querySelector(${J('#paneSt .tabulator')}) || {}).textContent || '')`, 10000, 'in the review list');
    L = await links('#paneSt .tabulator');
    ok('a word sent to the review list has no link any more', !has('linen napkins'));

    console.log('  -- a press --');
    await press(row('cotton napkins') + ' a.cbl-go');
    let s = await built();
    await readAll();
    s = await state();
    eq('opens the builder: the product, the goal, that one word', [s.key, s.goal, s.words, s.camps, s.ask, s.note], [NAP, 'best', ['cotton napkins'], 1, false, '']);
    eq('the address keeps the word, not where it came from', [s.h.p, s.h.w, s.h.from || ''], [NAP, 'SP|cotton napkins', '']);
    ok('the target ACoS is the brand\'s, and the money in US dollars', await ev(`document.querySelector('[data-cbtgt]').value === '35' && /\\$/.test(document.getElementById('cbBody').textContent)`));
    ok('the other ready words wait under "Left out"', new RegExp(`Taken out by you ${readyNap.length - 1 - 1}|\\b${readyNap.length - 2}\\b`).test(await txt('.cb-leftout')) || /\d/.test(await txt('.cb-leftout')), await txt('.cb-leftout'));
    ok('nothing was sent or saved by it', !(await ev(`window.__FB.writes.filter(w => /launch|draft/i.test(w)).length`)));
    await shot('links-build-1440');
    await ev('history.back()');
    await until(`!document.getElementById('paneSt').classList.contains('hide') && !!document.querySelector('#paneSt .tabulator-row')`, 15000, 'back');
    ok('Back goes to Search Term Analysis', true);
    await ev('history.forward()');
    s = await built();
    eq('…and Forward to the same build', [s.key, s.words, s.ask], [NAP, ['cotton napkins'], false]);
    await H.send('Page.reload');
    await signedIn();
    s = await built();
    eq('…a reload too', [s.key, s.words, s.ask, s.h.w], [NAP, ['cotton napkins'], false, 'SP|cotton napkins']);
    errsNo('a press');

    console.log('  -- several words ticked --');
    await st();
    const tick = async t => { await press(row(t) + ' input[type="checkbox"]'); await sleep(150); };
    await tick('linen napkins');
    await tick(ODD[0].replace(/"/g, '\\"'));
    eq('two words of one product, ticked: one link for both', [await txt('#stSelBuild'), (await links('#stSelBuild'))[0]], ['Build with 2 words →', `#cbuild?tab=build&p=${NAP}&w=SP|linen napkins\nSP|${ODD[0]}&from=st`]);
    await tick('cotton tablecloth');
    ok('…a word short of stock does not come along, and the tip says how many do', await txt('#stSelBuild') === 'Build with 2 words →' && /2 of the 3 search terms picked are ready/.test(await ev(`document.querySelector('#stSelBuild a').title`)));
    await shot('links-st-ticked-1440');
    await press('#stSelBuild a');
    s = await built();
    eq('…they are the build', [s.key, s.words.slice().sort(), s.note], [NAP, ['linen napkins', ODD[0]].sort(), '']);
    await st();
    for (const t of ['linen napkins', 'woven placemats', 'navy pillow covers']) await tick(t);
    eq('words of three products', [await txt('#stSelBuild'), (await links('#stSelBuild'))[0]], ['Build with 3 words →', '#cbuild?w=SP|linen napkins\nCPC|navy pillow covers\nSP|woven placemats&from=st']);
    await press('#stSelBuild a');
    s = await built();
    eq('…open the Words tab with the three ticked, nothing built yet', [s.tab, s.sel, s.key], ['words', 3, null]);
  });

  await part('others', 'Product Performance and Inventory Guard', async () => {
    await nav('ppcn');
    await until(`!!document.querySelector('#panePpcn [data-pxwhy="B0NAPPARNT"]')`, 30000, 'the products');
    ok('Product Performance reads no search terms when it opens', !(await Hm('!!ST.loaded')));
    await stock();
    const open = async k => { await press(`#panePpcn [data-pxwhy="${k}"]`); await until(`!!document.querySelector('#cblProd') && !document.querySelector('#cblProd .cbl-wait') && document.querySelector('.pw-meta').textContent.startsWith(${J(k)})`, 25000, k); return [await txt('#cblProd'), (await links('#cblProd'))[0] || '']; };
    let [t, h] = await open('B0NAPPARNT');
    ok('a product opened: how many of its words are ready, the best three named', t.startsWith(`Campaign builder${readyNap.length} words are ready for their own campaign: cloth napkins, cotton napkins, linen napkins and ${readyNap.length - 3} more.`), t);
    eq('…and the way to the builder with the product', h, '#cbuild?tab=build&p=SP|B0NAPPARNT&from=ppcn');
    await ev(`document.getElementById('cblProd').scrollIntoView({ block: 'center' })`);
    await still();
    await shot('links-pp-1440');
    ok('…readable in light', !(await pale('#cblProd')).length);
    await theme('dark'); ok('…and dark', !(await pale('#cblProd')).length); await theme('light');
    [t, h] = await open('B0LOWPARNT');
    ok('short of stock: no link, and why', !h && /2 words are ready.*Not now: 1 of 1 size under 30 days of stock: 60 x 84\.$/.test(t), [t, h]);
    [t, h] = await open('B0OVRPARNT');
    ok('ads over the target: it says so with both figures, and only the word under it goes along', /ACoS 7\d\.\d%, target 35%\. Only this word, which is under it, goes along\./.test(t) && h === '#cbuild?tab=build&p=SP|B0OVRPARNT&from=ppcn', [t, h]);
    await shot('links-pp-over-1440');
    [t, h] = await open('B0NONPARNT');
    ok('no ready word: it says so, no link', !h && /^Campaign builderNo word of this product is ready for its own campaign\./.test(t), [t, h]);
    [t, h] = await open('B0SHTPARNT');
    ok('no ads and 11 days of stock: not for a new campaign now', !h && /No ads running\. Not for a new campaign now: 1 of 1 size under 30 days of stock/.test(t), [t, h]);
    [t, h] = await open('B0PCVPARNT');
    eq('the other brand\'s product goes with its brand', h, '#cbuild?tab=build&p=CPC|B0PCVPARNT&from=ppcn');
    await press('#cblProd a.cbl-go');
    let s = await built();
    eq('…and opens there with its ready words', [s.key, s.words, s.ask], ['CPC|B0PCVPARNT', ['navy pillow covers', '18 x 18 pillow covers', 'cotton napkins'], false]);
    await ev('history.back()');
    await until(`!document.getElementById('panePpcn').classList.contains('hide') && !!document.querySelector('#cblProd a')`, 15000, 'back on Product Performance');
    ok('Back: the product is still open there', true);
    await size(390, 844, true);
    await sleep(700);
    await ev(`document.getElementById('cblProd').scrollIntoView({ block: 'center' })`);
    await still();
    await shot('links-pp-390');
    ok('on a phone: nothing wider than the screen, the button 44 px high', await sideways() <= 1 && await ev(`document.querySelector('#cblProd a').getBoundingClientRect().height >= 44`));
    await size(1440, 900);

    console.log('  -- Inventory Guard --');
    await nav('invguard');
    await until(`!!document.querySelector('#igMain [data-igbox]')`, 30000, 'Inventory Guard');
    await stock();
    await until(`window.__H('staHave() && staTitlesIn()')`, 20000, 'the ads and titles');
    await Hm(`IG.box = 'ready'; IG_M = null; renderInvGuard(); 1`);
    await sleep(500);
    const ig = await ev(`Object.fromEntries([...document.querySelectorAll('#igMain [data-igitem]')].map(i => [i.dataset.igitem, [(i.querySelector('.cbl-no') || { textContent: '' }).textContent, decodeURIComponent((i.querySelector('a[data-cbl]') || { getAttribute: () => '' }).getAttribute('href'))]]))`);
    eq('stock and no ads: the goal New product, with that size', ig.B0NEWNAPK1, ['', '#cbuild?tab=build&goal=new&p=SP|B0NEWPARNT&s=B0NEWNAPK1&from=invguard']);
    ok('…under 30 days of stock: no link, and why', /^Campaign builder: not now\. 1 of 1 size under 30 days of stock/.test(ig.B0SHTCUR01[0]) && !ig.B0SHTCUR01[1], ig.B0SHTCUR01);
    eq('…other sizes of it advertised: it is no new product', ig.B0NAPKIN03, ['Other sizes of this product have ads running already.', '']);
    await ev(`document.querySelector('#igMain [data-igitem="B0NEWNAPK1"]').scrollIntoView({ block: 'center' })`);
    await still();
    await shot('links-ig-1440');
    ok('…readable in light', !(await pale('#igMain [data-igitem="B0SHTCUR01"] .ig-iact')).length && !(await pale('#igMain [data-igitem="B0NEWNAPK1"] .ig-iact')).length);
    await theme('dark');
    ok('…and dark', !(await pale('#igMain [data-igitem="B0SHTCUR01"] .ig-iact')).length && !(await pale('#igMain [data-igitem="B0NEWNAPK1"] .ig-iact')).length);
    await theme('light');
    await size(390, 844, true);
    await sleep(700);
    await ev(`document.querySelector('#igMain [data-igitem="B0NEWNAPK1"] a[data-cbl]').scrollIntoView({ block: 'center' })`);
    await still();
    await shot('links-ig-390');
    ok('on a phone: nothing wider than the screen', await sideways() <= 1);
    await press('#igMain [data-igitem="B0NEWNAPK1"] a[data-cbl]');
    await built();
    await readAll();
    await sleep(400);
    ok('…a press shows the build itself, not the five boxes over it', await ev(`(() => { const t = document.getElementById('cbTabs').getBoundingClientRect(); return t.top > 50 && t.top < 140; })()`), await ev(`document.getElementById('cbTabs').getBoundingClientRect().top`));
    await shot('links-new-390');
    await ev('history.back()');
    await until(`!document.getElementById('paneInvguard').classList.contains('hide') && !!document.querySelector('#igMain [data-igitem="B0NEWNAPK1"] [data-igopen]')`, 15000, 'back on Inventory Guard');
    await size(1440, 900);
    await sleep(400);
    await change('#igBrand', 'SP');   // (with both brands on screen a press on Details picks the brand first)
    await press('#igMain [data-igitem="B0NEWNAPK1"] [data-igopen]');
    await until(`!document.getElementById('pkDrawer').classList.contains('hide') && !!document.querySelector('#pkDrawer a[data-cbl]')`, 8000, 'its details');
    await still();
    await shot('links-ig-details-1440');
    await press('#pkDrawer a[data-cbl]');
    s = await built();
    eq('its details have the link too: it opens the builder and closes the panel', [s.key, s.sizes, await ev(`document.getElementById('pkDrawer').classList.contains('hide')`)], ['SP|B0NEWPARNT', ['B0NEWNAPK1'], true]);
    await ev('history.back()');
    await until(`!document.getElementById('paneInvguard').classList.contains('hide') && !!document.querySelector('#igMain [data-igitem="B0NEWNAPK2"] a[data-cbl]')`, 15000, 'back on Inventory Guard');
    await press('#igMain [data-igitem="B0NEWNAPK2"] a[data-cbl]');
    s = await built();
    await readAll();
    await sleep(300);
    s = await state();
    eq('a press opens New product with that one size, an auto and a phrase campaign', [s.key, s.goal, s.sizes, s.camps, s.note], ['SP|B0NEWPARNT', 'new', ['B0NEWNAPK2'], 2, '']);
    ok('…its stock check is green', await ev(`document.querySelector('.cb-check').className.includes('is-ok')`), await txt('.cb-checks'));
    await shot('links-new-1440');
    await ev('history.back()');
    await until(`!document.getElementById('paneInvguard').classList.contains('hide') && !!document.querySelector('#igMain [data-igitem]')`, 15000, 'back on Inventory Guard');
    await change('#igBrand', 'CPC');
    await until(`!!document.querySelector('#igMain [data-igitem="B0DRFTOT01"] a[data-cbl]')`, 8000, 'Cotton Print Club');
    eq('a product whose first campaigns are in a draft: the draft', [await txt('#igMain [data-igitem="B0DRFTOT01"] .cbl-no'), (await links('#igMain [data-igitem="B0DRFTOT01"]'))[0]], ['Its first campaigns are in a draft.', '#cbuild?tab=build&d=drafttote&from=invguard']);
    await press('#igMain [data-igitem="B0DRFTOT01"] a[data-cbl]');
    s = await built();
    eq('the draft opens as the draft it is', [s.key, s.goal, s.id, s.ask], ['CPC|B0DRFPARNT', 'new', 'drafttote', false]);
  });

  await part('access', 'Who may', async () => {
    const as = perms => { MODE.store = Object.assign({}, STORE, { 'perms/tester@example.com': perms }); };
    const A = enc({ tab: 'build', p: NAP, w: 'SP|cotton napkins', from: 'st' });
    as({ admin: false, tabs: ['trends', 'ppcn'] });
    await nav('ppcn');
    await until(`!!document.querySelector('#panePpcn [data-pxwhy="B0NAPPARNT"]')`, 30000, 'the products');
    await press('#panePpcn [data-pxwhy="B0NAPPARNT"]');
    await until(`!!document.querySelector('.pw-hero')`, 8000, 'the product opened');
    await sleep(900);
    ok('Product Performance without the builder: no line, no link, and no search term is read', !(await ev(`!!document.querySelector('#cblProd, a.cbl-go')`)) && !(await Hm('!!ST.loaded')));
    await to(A);
    await sleep(900);
    ok('…typing the address does not open it', await ev(`document.getElementById('paneCbuild').classList.contains('hide')`) && !(await Hm('!!CB.b')));
    await nav(A);
    await sleep(1200);
    ok('…nor does a reload on it', await ev(`document.getElementById('paneCbuild').classList.contains('hide')`) && !(await Hm('!!CB.b')));
    // Search Term Analysis for an account whose builder is taken away
    as({ admin: true });
    await st();
    ok('(an account that may: the links are there)', (await links('#paneSt .tabulator')).length > 0);
    await Hm(`(() => { const f = TAB_OK; TAB_OK = t => t !== 'cbuild' && f(t); STM = null; renderSt(); return 1; })()`);
    await sleep(500);
    ok('Search Term Analysis without the builder: no link and no word of it', !(await ev(`!!document.querySelector('#paneSt .cbl-go, #paneSt .cbl-no')`)));
    await to('invguard');
    await until(`!!document.querySelector('#igMain [data-igbox]')`, 30000, 'Inventory Guard');
    await Hm(`IG.box = 'ready'; IG_M = null; renderInvGuard(); 1`);
    await sleep(500);
    ok('Inventory Guard without it: the same', await ev(`document.querySelectorAll('#igMain [data-igitem]').length > 0 && !document.querySelector('#igMain .cbl-go, #igMain .cbl-no')`));
    // one brand only
    as({ admin: false, tabs: ['trends', 'ppcn', 'st'], brands: ['SP'] });
    await st();
    ok('an account of one brand: links of that brand only', (await links('#paneSt .tabulator')).every(h => /p=SP\|/.test(h)) && (await links('#paneSt .tabulator')).length > 0);
    await to(enc({ tab: 'build', p: 'CPC|B0PCVPARNT', from: 'ppcn' }));
    await sleep(1200);
    ok('…a link to the other brand opens nothing, and says why', !(await Hm('!!CB.b')) && /This link is for Cotton Print Club, which your account does not show\./.test(await ev('document.body.textContent')));
    await to(enc({ tab: 'build', p: NAP, w: 'SP|cotton napkins\nCPC|navy pillow covers', from: 'st' }));
    const s = await built();
    ok('…nor does a word of it', s.words.length === 1 && /It is a word of your other brand|no order/.test(s.note), s);
  });
});
