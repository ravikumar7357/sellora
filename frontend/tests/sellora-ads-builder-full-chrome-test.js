/* OUR OWN TEST: Advertising › Campaign builder, the Full way (from 31 Dec 2026), in a real browser: a campaign set by hand, with real clicks and keys
 * What it checks: what Amazon took of a file, under Launched; a copy of a campaign, several campaigns, Quick's build opened here; several ad groups, a list pasted from Excel, negatives; products to target, the four automatic groups; products by search, words by typing, the bid of a square, Tab from field to field, a press right after typing, a date by hand; the draft, the file's rows; the page opened
 * again; nothing beside or under something else at 1760, 1440, 1280 and 900 px; on a phone one part at a time, the line at the bottom, the bid from below, big buttons; readable in light and dark.
 * With headless Chrome, over tests/sellora-ads-builder-links-harness.js: made-up figures, nothing real reached or saved. The sums: tests/ads-builder-full-page-test.js.
 * Without Chrome: SKIP, exit 0 — except in CI (CI=true), where it is required.
 * Screenshots: ADS_SHOTS=<dir>, else <OS temp>/sellora-ads-chrome.   CHROME=<path> for another browser.   One part only: node <this file> form | groups | targets | copy | took | phone */
'use strict';
const { run, ok, eq, sleep, J } = require('./sellora-ads-builder-links-harness.js');

run(async ({ H, ev, Hm, until, txt, press, shot, size, theme, signedIn, readAll, builder, sideways, still, pale, part }) => {
  const key = async (k, code, vk, text) => { await H.send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, windowsVirtualKeyCode: vk, text }); await H.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk }); await sleep(120); };
  const enter = () => key('Enter', 'Enter', 13, '\r'), tab = () => key('Tab', 'Tab', 9), type = async t => { await H.send('Input.insertText', { text: t }); await sleep(60); };
  // into a field: a click, all of it picked, then typed
  const into = async (sel, t) => { await press(sel); await ev(`(e => { if (e.select) e.select(); })(document.activeElement)`); await type(t); };
  const F = () => Hm('(F => F && ({ camps: F.camps, id: F.id, mt: F.mt }))(CB.f)'), kw = async () => (await F()).camps[0].groups[0].kw, at = () => ev(`(a => a.id || Object.keys(a.dataset || {}).map(k => k + '=' + a.dataset[k]).join() || a.tagName)(document.activeElement)`);
  const box = sel => ev(`(e => { if (!e) return null; const b = e.getBoundingClientRect(); return { l: Math.round(b.left), r: Math.round(b.right), t: Math.round(b.top), b: Math.round(b.bottom), w: Math.round(b.width), h: Math.round(b.height) }; })(document.querySelector(${J(sel)}))`);
  const items = () => ev(`[...window.__FB.STORE].filter(([p, v]) => p.startsWith('adsActions/') && v.launch && v.launch.goal === 'full').map(([p, v]) => ({ status: v.status, n: v.launch.camps[0].n, bud: v.launch.camps[0].bud, why: v.why, rows: (v.bulkRows || []).map(r => r.Entity) }))`);
  // what lies over something else, or sticks out of its part: buttons, fields and words of the form
  const clash = () => ev(`(() => { const out = [], all = [...document.querySelectorAll('#cbBody .fu-part :is(button,input,select,textarea), #cbBody .fu-check :is(button,li,dl > div)')].filter(e => { const b = e.getBoundingClientRect(); const s = e.closest('.fu-cats'), q = s && s.getBoundingClientRect(); return b.width && b.height && !e.closest('.fu-ed') && !(q && (b.bottom > q.bottom || b.top < q.top)); });
    const B = all.map(e => [e, e.getBoundingClientRect(), e.closest('.fu-part, .fu-check').getBoundingClientRect()]), nm = e => (e.getAttribute('aria-label') || e.dataset.fu || e.textContent || e.className).trim().slice(0, 40);
    B.forEach(([e, b, p], i) => { if (b.left < p.left - 1 || b.right > p.right + 1) out.push(nm(e) + ' sticks out');
      for (let j = i + 1; j < B.length; j++) { const [f, c] = B[j]; if (e.contains(f) || f.contains(e)) continue; if (Math.min(b.right, c.right) - Math.max(b.left, c.left) > 2 && Math.min(b.bottom, c.bottom) - Math.max(b.top, c.top) > 2) out.push(nm(e) + ' on ' + nm(f)); } });
    return out.slice(0, 8); })()`);
  const full = async () => { await builder(); await press('#cbTabs [data-cbtab="build"]'); await press('[data-cbway="full"]'); await press('[data-fubrand="SP"]'); await readAll(); await until(`!!document.querySelector('#cbBody .fu')`, 8000, 'the form'); };

  await part('form', 'A campaign set by hand, on a computer', async () => {
    await full();
    eq('the parts of the form', await ev(`[...document.querySelectorAll('.fu-part .cb-h')].map(h => h.textContent.trim().replace(/\\s+/g, ' '))`), ['1Settings Ridhi', '2Ad group and products', '3Keyword targeting', '4Negative targeting Searches and products where your ad stays away', '5Campaign bidding strategy']);
    let m = await box('.fu-main'), c = await box('.fu-check');
    ok('the checks stand beside the form, from its top', c.l >= m.r && Math.abs(c.t - m.t) <= 2 && c.w >= 280, { m, c });
    ok('the boxes of the words are gone', !(await box('#cbBoxes')).h);
    await until(`window.__H('staTitlesIn()')`, 20000, 'the titles');
    await Hm('renderBuilder(); 1');
    await press('#fuQ');
    await type('natural 20');
    await until(`document.querySelectorAll('#fuHits .fu-fam').length === 1`, 4000, 'the search');
    ok('the search finds the product by the size\'s words', /1 of 3 sizes/.test(await txt('#fuHits')), await txt('#fuHits'));
    await press('[data-fuaddf="B0NAPPARNT"]');
    await into('#fuQ', '');
    await key('Backspace', 'Backspace', 8);
    await sleep(300);
    await press('[data-fuaddf="B0NAPPARNT"]');
    eq('one size, then the rest of the product', (await F()).camps[0].groups[0].prods.map(p => p.sku).sort(), ['NAP-NAT-20', 'NAP-SGE-20', 'NAP-WHT-20']);
    // the keywords, by the keyboard
    await press('#fuKw');
    await type('cloth napkins, linen napkins');
    await enter();
    eq('typed, Enter: both are in, the field is empty and ready for the next', [(await kw()).map(k => [k.t, Object.keys(k.b)]), await at(), await ev(`document.querySelector('#fuKw').value`)], [[['cloth napkins', ['phrase', 'exact']], ['linen napkins', ['phrase', 'exact']]], 'fuKw', '']);
    await type('napkins');
    await enter();
    await type('hand block print napkins for a wedding table');
    await enter();
    eq('…and on', (await kw()).length, 4);
    ok('a bid of what is paid now', (await kw())[0].b.exact > 0.5 && (await kw())[0].b.exact < 0.7, await kw());
    ok('the one that runs already is amber', await ev(`document.querySelector('[data-fusq="2|exact"]').classList.contains('is-run')`));
    // Tab from field to field: the page is drawn anew in between, and nothing is lost
    await into('[data-fu="n"]', 'Napkins by hand');
    await tab();
    const t1 = await at();
    await into('[data-fu="bud"]', '31');
    await tab();
    const t2 = await at();
    eq('Tab goes on to the next field, and what was typed is there', [t1, t2, (await F()).camps[0].n, (await F()).camps[0].bud], [t1 === 'fu=pf' ? 'fu=pf' : 'fu=start', 'fuauto=1', 'Napkins by hand', 31]);
    // a date by hand: its field is not drawn anew under it
    const D = new Date(Date.now() + 40 * 864e5).toISOString().slice(0, 10);
    await press('[data-fu="end"]');
    await ev(`window.__end = document.querySelector('[data-fu="end"]'); window.__end.focus(); window.__end.value = ${J(D)}; window.__end.dispatchEvent(new Event('change', { bubbles: true }))`);
    await sleep(200);
    ok('a date: taken over, and the field stays while it is typed', (await F()).camps[0].end === D && await ev(`window.__end.isConnected && document.activeElement === window.__end`));
    // a press right after typing: once is enough
    await into('[data-fu="plc-top"]', '25');
    await press('[data-fustrat="AUTO_FOR_SALES"]');
    eq('typed, then a press on another control: both count', [(await F()).camps[0].plc.top, (await F()).camps[0].strat], [25, 'AUTO_FOR_SALES']);
    await press('[data-fustrat="LEGACY_FOR_SALES"]');
    await into('[data-fu="gbid"]', '0.55');
    await press('[data-cbdraft]');
    await until(`[...window.__FB.STORE].some(([p, v]) => p.startsWith('adsActions/') && v.status === 'draft' && v.launch && v.launch.goal === 'full')`, 8000, 'the draft').catch(() => {});
    ok('…also "Save draft": the draft holds the last figure', (await items()).length === 1 && await ev(`[...window.__FB.STORE].find(([p, v]) => v.launch && v.launch.goal === 'full')[1].draft.f.camps[0].groups[0].bid`) === 0.55, await items());
    // the bid of a square
    await press('[data-fusq="0|exact"]');
    let e = await box('.fu-ed');
    ok('a bid opens at its square, whole on the screen, over the rows', e && e.l >= 0 && e.r <= 1440 && await ev(`(b => { const el = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return !!el && !!el.closest('.fu-ed'); })(document.querySelector('.fu-ed').getBoundingClientRect())`), e);
    eq('…its figure is picked, ready to type over', [await at(), await ev(`String(getSelection())`)], ['fuEd', (await kw())[0].b.exact.toFixed(2)]);
    await still();
    await shot('full-bid-1440');
    ok('…readable in light', !(await pale('.fu-ed')).length, await pale('.fu-ed'));
    await type('0.81');
    ok('…the most it can cost follows', (await txt('#fuEdMost')) === '$1.01', await txt('#fuEdMost'));
    await enter();
    eq('…Enter: it is the bid, the focus is back on its square', [(await kw())[0].b.exact, await at(), !!(await box('.fu-ed'))], [0.81, 'fusq=0|exact', false]);
    await press('[data-fusq="1|phrase"]');
    await press('[data-fued="out"]');
    ok('…taken out: an empty square', (await kw())[1].b.phrase === undefined);
    await press('[data-fuon="1|broad"]');
    ok('…another one switched on', (await kw())[1].b.broad > 0);
    // the look, at four widths
    for (const w of [1760, 1440, 1280, 900]) {
      await size(w, 900);
      await sleep(400);
      await still();
      const x = await clash();
      ok(`${w} px: nothing on something else, nothing sideways`, !x.length && await sideways() <= 1, [x, await sideways()]);
      await ev('scrollTo(0, 0)');
      await shot('full-' + w);
    }
    m = await box('.fu-main'); c = await box('.fu-check');
    ok('900 px: the checks stand under the form', c.t >= m.b && Math.abs(c.w - m.w) <= 2, { m, c });
    await size(1440, 900);
    await sleep(400);
    ok('readable in light', !(await pale('#cbBody')).length, await pale('#cbBody'));
    await theme('dark');
    ok('…and dark', !(await pale('#cbBody')).length, await pale('#cbBody'));
    await shot('full-dark-1440');
    await theme('light');
    await ev('scrollTo(0, document.documentElement.scrollHeight)');
    await sleep(300);
    c = await box('.fu-check');
    ok('at the end of the page the buttons are on screen', c.b <= 902 && (await box('[data-cbdo="file"]')).b <= 900, c);
    await press('[data-furows]');
    ok('every row of the file can be read', (await ev(`document.querySelectorAll('.fu-rowsec tbody tr').length`)) === Number(((await txt('.fu-rowsec h3')).match(/\d+/) || [])[0]), await txt('.fu-rowsec h3'));
    await shot('full-rows-1440');
    // opened again
    await into('[data-fu="gn"]', 'Core words');
    await tab();
    await sleep(700);
    await H.send('Page.reload'); await signedIn();
    await until(`!!document.querySelector('#cbBody .fu')`, 30000, 'the form again');
    ok('the page opened again: the form as it was typed, with when', (await F()).camps[0].groups[0].n === 'Core words' && (await F()).camps[0].bud === 31 && !!(await F()).id && /This is what you typed on/.test(await txt('.fu-from')), await F());
    // the file
    await Hm(`stockSnap('SP').then(() => cpLoadBasics()).then(() => { CP.stockAt = { SP: new Date(), CPC: new Date() }; return 1; })`);
    await readAll();
    await ev(`(() => { window.__files = []; const real = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () { if (this.download) window.__files.push(this.download); else real.call(this); }; })()`);
    await press('[data-cbdo="file"]');
    await until(`window.__files.length > 0 && !!document.querySelector('.cb-done')`, 20000, 'the file').catch(() => {});
    const it = await items();
    ok('Download bulk file: one file, the draft is the launch now, its rows as they were read', (await ev('window.__files')).length === 1 && it.length === 1 && it[0].status === 'exported' && it[0].bud === 31 && it[0].rows.filter(r => r === 'Keyword').length === 8 && it[0].rows.filter(r => r === 'Product Ad').length === 3 && it[0].rows.includes('Bidding Adjustment'), [await ev('window.__files'), it]);
    await shot('full-done-1440');
  });

  await part('groups', 'Several ad groups, a pasted list, negatives', async () => {
    const G = async () => (await F()).camps[0], paste = async (sel, t) => { await press(sel); await ev(`(() => { const d = new DataTransfer(); d.setData('text/plain', ${J(t)}); document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); })()`); await sleep(300); };
    await full();
    await until(`!!document.querySelector('[data-fuaddf="B0NAPPARNT"]')`, 20000, 'the products');
    await press('[data-fuaddf="B0NAPPARNT"]');
    // straight into the field of one line: its rows stay rows
    await paste('#fuKw', 'Keyword\tMatch type\tBid\ncloth napkins\texact\t0.71\nlinen napkins\tbroad\t0.40\ncotton napkins');
    eq('a list copied in Excel, pasted into the field: match type and bid come along', (await G()).groups[0].kw.map(k => [k.t, k.b.exact || 0, k.b.broad || 0, Object.keys(k.b).length]), [['cloth napkins', 0.71, 0, 1], ['linen napkins', 0, 0.4, 1], ['cotton napkins', (await G()).groups[0].kw[2].b.exact, 0, 2]]);
    await press('[data-fupaste]');
    eq('the box for a long list is ready to type in', await at(), 'fuList');
    await type('farmhouse napkins\ncloth napkins\n' + 'word '.repeat(11) + '\nred napkins');
    await until(`/3 go in/.test(document.querySelector('#fuPv').textContent)`, 4000, 'what the list would do');
    ok('…it says what would go in and what is too long', /1 is too long/.test(await txt('#fuPv')) && /Add 3 words/.test(await txt('#fuPv')), await txt('#fuPv'));
    await still();
    await shot('full-paste-1440');
    let x = await clash();
    ok('…beside the list, nothing on something else', !x.length, x);
    await press('[data-fupasted]');
    ok('…added; the long one stays to be shortened', (await G()).groups[0].kw.length === 5 && (await ev(`document.querySelector('#fuList').value`)).split(' ').length === 11, await G());
    await press('[data-fupaste]');
    await press('[data-funew]');
    eq('another ad group: on screen, its name ready to type', [await at(), await ev(`[...document.querySelectorAll('.fu-tab b')].map(b => b.textContent).join()`)], ['fu=gn', 'Ad group 1,Ad group 2']);
    await into('[data-fu="gn"]', 'White napkins');
    await press('[data-fusame]');
    await press('#fuKw');
    await type('white cloth napkins');
    await enter();
    eq('…its own products and words', (await G()).groups.map(g => [g.n, g.prods.length, g.kw.length]), [['Ad group 1', 3, 5], ['White napkins', 3, 1]]);
    // negatives
    await press('#fuNeg');
    await type('plastic, paper, farmhouse');
    await enter();
    await press('[data-funmt="negativeExact"]');
    await press('#fuNeg');
    await type('disposable napkins for a party');
    await enter();
    await press('[data-funw="g"]');
    await paste('#fuNegA', 'https://www.amazon.com/dp/B0RIVAL001\nB0RIVAL002');
    eq('negatives: of the whole campaign, and of the ad group', [(await G()).neg.map(n => n.mt.slice(8)), (await G()).groups.map(g => g.negA.length)], [['Phrase', 'Phrase', 'Phrase', 'Exact'], [0, 2]]);
    ok('a negative that stops a word of one\'s own is said', /The negative "farmhouse" stops a keyword of your own/.test(await txt('.fu-pts')), await txt('.fu-pts'));
    for (const w of [1440, 1280, 900]) {
      await size(w, 900);
      await sleep(400);
      await still();
      x = await clash();
      ok(`${w} px: nothing on something else, nothing sideways`, !x.length && await sideways() <= 1, [x, await sideways()]);
    }
    await size(1440, 900);
    await sleep(300);
    await press('[data-funw="c"]');
    await ev(`document.querySelector('.fu-tabs').scrollIntoView({ block: 'center' })`);
    await still();
    await shot('full-groups-1440');
    await ev(`document.querySelector('[data-fusec="neg"]').scrollIntoView({ block: 'center' })`);
    await shot('full-neg-1440');
    ok('readable in light', !(await pale('#cbBody')).length, await pale('#cbBody'));
    await theme('dark');
    ok('…and dark', !(await pale('#cbBody')).length, await pale('#cbBody'));
    await shot('full-neg-dark-1440');
    await theme('light');
    await size(390, 844, true);
    await sleep(500);
    ok('the window made as narrow as a phone: one part open at a time', (await ev(`document.querySelectorAll('.fu-part.is-open').length`)) === 1);
    for (const k of ['ag', 'neg']) {
      if (!(await ev(`document.querySelector('[data-fusec="${k}"]').classList.contains('is-open')`))) await press(`[data-fupart="${k}"]`);
      await still();
      x = await clash();
      ok(`on a phone, ${k === 'ag' ? 'the ad groups' : 'the negatives'}: nothing on something else, nothing sideways, big enough for a thumb`, !x.length && await sideways() <= 1 && !(await ev(`[...document.querySelectorAll('.fu-tab, .fu-part.is-open :is(.sta-linkbtn,.ghost,input)')].filter(b => b.offsetParent && b.getBoundingClientRect().height < 43).length`)), [x, await sideways()]);
      await shot('full-phone-' + k);
    }
    await size(1440, 900);
    await sleep(300);
  });

  await part('targets', 'Products to target, the four automatic groups', async () => {
    const G = async () => (await F()).camps[0].groups[0];
    await full();
    await until(`!!document.querySelector('[data-fuaddf="B0NAPPARNT"]')`, 20000, 'the products');
    await press('[data-fuaddf="B0NAPPARNT"]');
    await press('[data-fupt="1"]');
    await press('#fuPg');
    await type('B0RIVAL001, https://www.amazon.com/dp/B0RIVAL002');
    await enter();
    await press('[data-fupx="1|1"]');
    await press('[data-fusq="pg|1"]');
    await still();
    const e = await box('.fu-ed');
    ok('two products, one with those like it; its bid opens whole on the screen', (await G()).pages.map(p => p.a + (p.x ? '+' : '')).join() === 'B0RIVAL001,B0RIVAL002+' && e && e.l >= 0 && e.r <= 1440, [await G(), e]);
    await shot('full-targets-1440');
    await type('0.62');
    await enter();
    eq('…typed, Enter', [(await G()).pages[1].bid, await at()], [0.62, 'fusq=pg|1']);
    let x = await clash();
    ok('nothing on something else', !x.length, x);
    ok('readable in light', !(await pale('#cbBody')).length, await pale('#cbBody'));
    await press('[data-fuauto="1"]');
    eq('Automatic targeting: the four groups', await ev(`[...document.querySelectorAll('.fu-tgs.is-auto b')].map(b => b.textContent).join()`), 'Close match,Loose match,Substitutes,Complements');
    await press('.fu-sw[data-fuau="comp"]');
    await press('[data-fusq="au|close"]');
    await type('0.61');
    await enter();
    eq('…one switched off, one with a bid of its own; the file has the four rows', [(await G()).auto.map(a => [a.on, a.bid]), await ev(`[...document.querySelectorAll('.fu-file dl > div')].map(d => d.textContent).join()`)], [[[true, 0.61], [true, 0], [true, 0], [false, 0]], 'Campaigns1,Ad groups1,Product ads3,Product targets4']);
    for (const w of [1440, 1280, 900]) {
      await size(w, 900);
      await sleep(400);
      await still();
      x = await clash();
      ok(`${w} px: nothing on something else, nothing sideways`, !x.length && await sideways() <= 1, [x, await sideways()]);
    }
    await size(1440, 900);
    await sleep(300);
    await ev(`document.querySelector('[data-fusec="tgt"]').scrollIntoView({ block: 'center' })`);
    await still();
    await shot('full-auto-1440');
    await theme('dark');
    ok('readable in dark', !(await pale('#cbBody')).length, await pale('#cbBody'));
    await shot('full-auto-dark-1440');
    await theme('light');
    await size(390, 844, true);
    await sleep(500);
    await press('[data-fupart="tgt"]');
    for (const k of ['auto', 'targets']) {
      if (k === 'targets') { await press('[data-fupart="set"]'); await press('[data-fuauto=""]'); await press('[data-fupart="tgt"]'); }
      await still();
      x = await clash();
      ok(`on a phone, ${k === 'auto' ? 'the four groups' : 'the products'}: nothing on something else, nothing sideways`, !x.length && await sideways() <= 1, [x, await sideways()]);
      await ev(`document.querySelector('.fu-tgs').scrollIntoView({ block: 'center' })`);
      await shot('full-phone-' + k);
    }
    await size(1440, 900);
    await sleep(300);
  });

  await part('copy', 'A copy of a campaign, several campaigns, Quick opened in Full', async () => {
    await full();
    await press('#cbCopy');
    await until(`document.querySelectorAll('.fu-cps li').length > 1`, 8000, 'the campaigns');
    eq('Copy a campaign: the search is ready to type in', await at(), 'fuCq');
    let x = await clash();
    ok('the list of campaigns: nothing on something else, nothing sideways', !x.length && await sideways() <= 1, [x, await sideways()]);
    await shot('full-copy-1440');
    const first = await txt('.fu-cps li b');
    await type(first.slice(0, 40));
    await sleep(320);
    ok('…typed: it finds it', (await ev(`[...document.querySelectorAll('.fu-cps li b')].map(b => b.textContent)`)).includes(first));
    await press('.fu-cps li [data-fucopy]');
    let f = await F();
    ok('Copy: it stands in the form, paused, its name with a number, and the name has the focus', f.camps.length === 1 && f.camps[0].n === first + ' 2' && f.camps[0].state === 'paused' && f.camps[0].groups[0].prods.length > 0 && (await at()) === 'fu=n', [f.camps[0].n, first, await at()]);
    ok('…and it says what was copied', /Copied/.test(await txt('.fu-note')));
    await press('#cbCopy');
    await press('.fu-cps li:nth-child(2) [data-fucopy]');
    await press('[data-funewc]');
    f = await F();
    ok('a second one, and an empty one: three tabs, the empty one marked', f.camps.length === 3 && await ev(`document.querySelectorAll('.fu-camps .fu-tab').length`) === 3 && await ev(`document.querySelectorAll('.fu-camps .fu-tab.is-bad').length`) >= 1);
    await ev(`window.scrollTo(0, 0)`);
    x = await clash();
    ok('…nothing on something else', !x.length && await sideways() <= 1, [x, await sideways()]);
    await shot('full-camps-1440');
    await press('[data-fucgone]');
    await press('[data-fuci="0"]');
    ok('the empty one goes at once; a tab opens its campaign', (await F()).camps.length === 2 && await ev(`document.querySelector('[data-fu="n"]').value`) === first + ' 2');
    await theme('dark');
    await still();
    eq('everything can be read, in the dark too', await pale('#paneCbuild'), []);
    await shot('full-camps-dark-1440');
    await theme('light');
    await size(390, 844, true);
    await Hm('renderBuilder(); 1');
    await press('#cbCopy');
    x = await clash();
    ok('on a phone: the list and the tabs, nothing on something else, nothing sideways, big enough for a thumb', !x.length && await sideways() <= 1 && await ev(`[...document.querySelectorAll('.fu-copy button, .fu-camps button, #cbCopy, #cbAgain')].filter(b => b.offsetParent && b.getBoundingClientRect().height < 43).length`) === 0, [x, await sideways(), await ev(`[...document.querySelectorAll('.fu-copy button, .fu-camps button, #cbCopy, #cbAgain')].filter(b => b.offsetParent && b.getBoundingClientRect().height < 43).map(b => b.textContent + b.getBoundingClientRect().height)`)]);
    await ev(`window.scrollTo(0, 0)`);
    await shot('full-phone-copy');
    await size(1440, 900);
    // Quick
    await Hm(`fuForget(); CB.f = null; CB.way = 'quick'; CB.tab = 'build'; cbStart('SP|B0NAPPARNT'); renderBuilder(); 1`);
    await sleep(200);
    const n = await Hm('cbBuild(cbModel()).camps.length');
    ok('Quick has the button, beside Start again', n > 0 && (await txt('#cbToFull')) === (n > 1 ? `Open these ${n} in Full` : 'Open it in Full') && (await box('#cbToFull')).r <= (await box('#cbAgain')).l, [n, await txt('#cbToFull')]);
    await shot('full-from-quick-1440');
    await press('#cbToFull');
    ok('…pressed: its campaigns are in Full', (await F()).camps.length === n && /from Quick/i.test(await txt('.fu-note')));
    x = await clash();
    ok('…nothing on something else', !x.length && await sideways() <= 1, [x, await sideways()]);
    await shot('full-quick-in-full-1440');
    await Hm(`fuForget(); CB.f = null; 1`);
  });

  await part('took', 'What Amazon took of a file', async () => {
    await builder();
    await press('#cbTabs [data-cbtab="launched"]');
    await until(`!!document.querySelector('#cbBody .lnd')`, 20000, 'the Launched tab');
    // a launch by hand of two campaigns: the first one is at Amazon but for three rows, the second one is not
    await Hm(`(() => { const b = 'SP', rows = ST.ag[b].rows, p = rows[0], g = (n, words, pages) => ({ n, bid: 0.5, skus: [p.sku], asins: [p.a], words, pages, auto: [], neg: [{ t: 'paper', mt: 'negativePhrase' }], negA: [] }), day = lnfStart('');
      const c = (n, groups) => ({ n, state: 'paused', start: day, end: '', pf: '', bud: 10, auto: false, strat: 'LEGACY_FOR_SALES', plc: { top: 20, rest: 0, page: 0 }, neg: [], negA: [], words: [], skus: [], groups });
      const L = { v: 2, goal: 'full', pk: p.a, prod: 'Napkins', state: 'paused', start: day, tgt: 0, camps: [c('Napkins - spring launch - Manual', [g('Core words', ['cloth napkins', 'linen napkins', 'boho napkins'].flatMap(t => ['phrase', 'exact'].map(mt => ({ t, mt, bid: 0.6 }))), []), g('Rival pages', [], [{ a: 'B0RIVAL001', x: false, bid: 0.5 }, { a: 'B0RIVAL002', x: true, bid: 0.4 }])]), c('Napkins - spring launch - second', [g('Core words', [{ t: 'napkins', mt: 'broad', bid: 0.4 }], [])])] };
      const E = ST.ent.d[b], P = E.cp; P.z1 = ['Napkins - spring launch - Manual', 'PAUSED', 10, 'LEGACY_FOR_SALES', 20, 0, 0, 'MANUAL', Date.now()]; E.ag.z1a = ['z1', 'Core words', 0.5, 'ENABLED']; E.ag.z1b = ['z1', 'Rival pages', 0.5, 'ENABLED'];
      ['cloth napkins', 'linen napkins'].forEach((t, i) => ['PHRASE', 'EXACT'].forEach(m => E.kw.push(['z' + i + m, 'z1a', 'z1', t, m, 0.6, 'ENABLED', 0]))); E.tg.push(['zt', 'z1b', 'z1', 'asin="B0RIVAL001"', 0.5, 'ENABLED', 0]); ['z1a', 'z1b'].forEach(a => E.neg.push(['ag', 'n' + a, 'z1', a, 'paper', 'NEGATIVE_PHRASE'])); delete STA_ENTX[b];
      const it = lnfItem(b, L, 'x', { c: 0, sp: 0, o: 0, s: 0, win: '30d' }); Object.assign(it, { status: 'exported', trail: [], exportedAt: Date.now() - 864e5 }, staBulkKeep(lnfRows(L))); ST_RL.items.push(it); ST_RL.stamp = (ST_RL.stamp || 0) + 1; CB.m = null; renderBuilder(); return 1; })()`);
    ok('three rows are missing, and it says so beside the campaign', /3 of 16 rows are missing/.test(await txt('.lnd-tk')), await txt('.lnd-t'));
    ok('the other campaign of the file was not taken', /Not taken/.test(await txt('.lnd-t')) && /File with this one/.test(await txt('.lnd-t')));
    await press('.lnd-tk');
    ok('…pressed: the kinds of rows, in the file and at Amazon, and the missing ones by name', /boho napkins \(phrase\)/.test(await txt('.lnd-took')) && /B0RIVAL002 and products like it/.test(await txt('.lnd-took')) && /File with the 3 missing/.test(await txt('.lnd-took')), await txt('.lnd-took'));
    ok('nothing sideways, everything can be read', await sideways() <= 1 && !(await pale('#paneCbuild')).length, [await sideways(), await pale('#paneCbuild')]);
    await shot('full-took-1440');
    await theme('dark');
    await still();
    eq('…in the dark too', await pale('#paneCbuild'), []);
    await shot('full-took-dark-1440');
    await theme('light');
    await size(390, 844, true);
    await sleep(300);
    const w = await ev(`(e => { const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.right), [...e.querySelectorAll('td, li, button, th')].filter(x => { const q = x.getBoundingClientRect(); return q.width && (q.right > b.right + 1 || q.left < b.left - 1); }).length]; })(document.querySelector('.lnd-tkb'))`);
    ok('on a phone: it fits, nothing sideways', await sideways() <= 1 && w[0] >= 0 && w[1] <= 390 && w[2] === 0, [w, await sideways()]);
    await ev(`document.querySelector('.lnd-took').scrollIntoView({ block: 'center' })`);
    await shot('full-phone-took');
    await size(1440, 900);
    await sleep(300);
    await ev(`(() => { window.__files = []; const real = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () { if (this.download) window.__files.push(this.download); else real.call(this); }; })()`);
    await press('[data-lndmiss]');
    await until(`window.__files.length > 0`, 8000, 'the file').catch(() => {});
    ok('the file with the missing rows is downloaded', (await ev('window.__files')).length === 1 && /missing/.test((await ev('window.__files'))[0]), await ev('window.__files'));
  });

  await part('amazon', 'What Amazon would bid, and the categories it suggests', async () => {
    await full();
    // a stand-in for new Sellora's backend: nothing is asked anywhere
    await Hm(`(() => { window.__asks = []; onNewBackend = r => /^ads:/.test(r); if (!API || !API.url) API = { url: 'https://backend.test/', key: 'x' };
      const net = window.fetch; window.fetch = async (u, o) => { const route = new URL(String(u && u.url || u), location.href).searchParams.get('route') || ''; if (!/^ads:(bids|cats)$/.test(route)) return net.call(window, u, o); window.__asks.push(route); await new Promise(r => setTimeout(r, 300)); return new Response(JSON.stringify(answer(route, JSON.parse(o.body)))); };
      const answer = (route, q) => {
      if (route === 'ads:bids') return { ok: true, bids: q.list.filter(x => x.t !== 'napkins').map((x, i) => ({ k: x.k, t: x.t, lo: 0.52, mid: 0.71 + i / 50, hi: 1.12 })) };
      return { ok: true, cats: ['Cloth Napkins', 'Table Linens', 'Kitchen & Table Linens', 'Placemats', 'Tablecloths', 'Table Runners', 'Paper Napkins', 'Napkin Rings', 'Dish Cloths & Towels'].map((t, i) => ({ id: String(1063302 + i), t, path: 'Home & Kitchen > Kitchen & Dining > ' + t, n: i ? 24000 - i * 900 : 0 })) }; };
      const g = fuG(CB.f), p = ST.ag.SP.rows[0]; g.prods = [{ sku: p.sku, asin: p.a }]; fuAddKw(g, ['cloth napkins', 'linen napkins', 'napkins'], ['phrase', 'exact'], () => 0.6); CB.f.at = Date.now(); renderBuilder(); return 1; })()`);
    ok('nothing is asked by itself', (await ev('window.__asks.length')) === 0 && /Your bids stay as they are/.test(await txt('.fu-ask')));
    await press('[data-fuamz="ask"]');
    await until(`!!document.querySelector('.fu-am')`, 4000, 'the bids');
    ok('Amazon\'s figure stands under each bid', (await ev(`document.querySelectorAll('.fu-am').length`)) === 4 && /for 4 keywords\. It has no bid for 2/.test(await txt('.fu-ask')), await txt('.fu-ask'));
    eq('the bids are as they were', (await kw()).map(k => k.b), [{ phrase: 0.6, exact: 0.6 }, { phrase: 0.6, exact: 0.6 }, { phrase: 0.6, exact: 0.6 }]);
    ok('nothing sideways, nothing on top of another, everything can be read', await sideways() <= 1 && !(await clash()).length && !(await pale('#paneCbuild')).length, [await sideways(), await clash(), await pale('#paneCbuild')]);
    await ev(`document.querySelector('.fu-ask').scrollIntoView({ block: 'center' })`);
    await shot('full-amazon-1440');
    await press('[data-fusq="1|exact"]');
    ok('in the open bid: with its range', /Amazon suggests/.test(await txt('.fu-ed')) && /\$0\.52 to \$1\.12/.test(await txt('.fu-ed')), await txt('.fu-ed'));
    await press('[data-fuamz1]');
    await shot('full-amazon-bid-1440');
    await press('.fu-ed [data-fued="ok"]');
    eq('taken there: that bid alone', (await kw()).map(k => k.b.exact), [0.6, 0.77, 0.6]);
    await press('[data-fuamz="use"]');
    eq('Use them all', (await kw()).map(k => k.b), [{ phrase: 0.71, exact: 0.73 }, { phrase: 0.75, exact: 0.77 }, { phrase: 0.6, exact: 0.6 }]);
    await press('[data-fuamz="back"]');
    eq('…and back', (await kw()).map(k => k.b.exact), [0.6, 0.77, 0.6]);
    // categories
    await press('[data-fupt="1"]');
    await press('[data-fuct="1"]');
    await press('[data-fucask]');
    await until(`!!document.querySelector('.fu-cats')`, 4000, 'the categories');
    await press('[data-fucadd="1063302"]');
    await press('[data-fucadd="1063303"]');
    const pick = (s, v) => ev(`(e => { e.value = '${v}'; e.dispatchEvent(new Event('change', { bubbles: true })); })(document.querySelector('${s}'))`).then(() => sleep(300));
    await pick('[data-fu="cpr-0"]', '<');
    await into('[data-fu="cp-0"]', '20');
    await tab();
    await sleep(300);
    await pick('[data-fu="crt-0"]', '3');
    eq('two categories, one narrowed', (await F()).camps[0].groups[0].cats.map(x => [x.t, x.pr, x.p, x.r]), [['Cloth Napkins', '<', 20, 3], ['Table Linens', '', 0, 0]]);
    ok('…in the rows of the file', await Hm(`lnfRows(fuBuild().L).rows.some(r => r['Product Targeting Expression'] === 'category="1063302" price<20 rating>3')`));
    ok('nothing sideways, nothing on top of another, everything can be read', await sideways() <= 1 && !(await clash()).length && !(await pale('#paneCbuild')).length, [await sideways(), await clash(), await pale('#paneCbuild')]);
    await ev(`document.querySelector('.fu-cats').scrollIntoView({ block: 'center' })`);
    await shot('full-cats-1440');
    await theme('dark');
    await still();
    eq('…in the dark too', await pale('#paneCbuild'), []);
    await shot('full-cats-dark-1440');
    await theme('light');
    await size(390, 844, true);
    await sleep(400);
    if (!(await box('.fu-cats')).h) await press('[data-fupart="tgt"]');
    ok('on a phone: nothing sideways, nothing on top of another', await sideways() <= 1 && !(await clash()).length, [await sideways(), await clash()]);
    await ev(`document.querySelector('.fu-cats').scrollIntoView({ block: 'start' })`);
    await shot('full-phone-cats');
    await ev(`document.querySelector('.fu-ct').scrollIntoView({ block: 'center' })`);
    await shot('full-phone-cats2');
    await press('[data-fupt=""]');
    await ev(`document.querySelector('.fu-ask').scrollIntoView({ block: 'center' })`);
    await shot('full-phone-amazon');
    await size(1440, 900);
  });

  await part('phone', 'On a phone', async () => {
    await size(390, 844, true);
    await full();
    const open = () => ev(`[...document.querySelectorAll('.fu-part')].map(p => p.classList.contains('is-open') ? 1 : 0).join('')`);
    eq('one part is open, the others say what is in them', [await open(), /No keyword yet/.test(await txt('[data-fusec="tgt"]')), /no product yet/.test(await txt('[data-fusec="ag"]'))], ['10000', true, true]);
    ok('the line at the bottom: what it costs, and the way to the checks', (b => b && b.b <= 846 && b.b >= 800)(await box('.fu-bar')) && /a day/.test(await txt('.fu-bar')), await box('.fu-bar'));
    await shot('full-phone-settings');
    await press('[data-fupart="ag"]');
    await until(`!!document.querySelector('[data-fuaddf="B0NAPPARNT"]')`, 20000, 'the products');
    await press('[data-fuaddf="B0NAPPARNT"]');
    await shot('full-phone-products');
    ok('…small targets are big enough for a thumb', await ev(`[...document.querySelectorAll('.fu-part.is-open :is(button,input,select)')].filter(b => b.offsetParent && !b.closest('.seg') && b.getBoundingClientRect().height < 43).map(b => (b.getAttribute('aria-label') || b.textContent || b.id).slice(0, 30)).join()`) === '', await ev(`[...document.querySelectorAll('.fu-part.is-open :is(button,input,select)')].filter(b => b.offsetParent && !b.closest('.seg') && b.getBoundingClientRect().height < 43).map(b => [(b.getAttribute('aria-label') || b.textContent || b.id).slice(0, 30), Math.round(b.getBoundingClientRect().height)])`));
    await press('[data-fupart="tgt"]');
    eq('another part opens, the first closes', await open(), '00100');
    await press('#fuKw');
    await type('cloth napkins, napkins, hand block print napkins for a wedding table');
    await enter();
    await sleep(300);
    const x = await clash();
    ok('three squares under each word, nothing on something else, nothing sideways', !x.length && await sideways() <= 1 && await ev(`(r => { const q = [...r.querySelectorAll('.fu-sq')].map(b => b.getBoundingClientRect()); return q.length === 3 && q.every(b => Math.abs(b.top - q[0].top) < 2 && b.width > 90 && b.height >= 44); })(document.querySelector('.fu-kw tbody tr'))`), [x, await sideways()]);
    await shot('full-phone-words');
    await press('[data-fusq="1|exact"]');
    await still();
    const e = await box('.fu-ed'), hit = await ev(`(b => { const el = document.elementFromPoint(b.left + b.width / 2, b.bottom - 30); return !!el && !!el.closest('.fu-ed'); })(document.querySelector('.fu-ed').getBoundingClientRect())`);
    ok('a bid opens from below, over everything', e.l === 0 && e.r === 390 && Math.abs(e.b - 844) <= 1 && hit, [e, hit]);
    await shot('full-phone-bid');
    await press('[data-fustep="10"]');
    await press('.fu-ed [data-fued="ok"]');
    ok('…10% more, Done', (await kw())[1].b.exact === 0.77, await kw());
    await press('[data-fugo]');
    await sleep(300);
    ok('"Check and launch" leads to the checks', (await box('.fu-check')).t < 300, await box('.fu-check'));
    await shot('full-phone-check');
    ok('readable in light', !(await pale('#cbBody')).length, await pale('#cbBody'));
    await theme('dark');
    ok('…and dark', !(await pale('#cbBody')).length, await pale('#cbBody'));
    await shot('full-phone-dark');
    await theme('light');
    await size(1440, 900);
  });
});
