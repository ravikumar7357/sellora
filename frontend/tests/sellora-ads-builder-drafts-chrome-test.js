/* OUR OWN TEST: Advertising › Campaign builder, A SAVED DRAFT OPENED ANOTHER DAY (24 Dec 2026), in a real browser (headless Chrome), with real clicks.
 * What it checks: a draft of the goal Rivals and one of Best words, saved, then opened under Launched after the figures have changed (more pages and words pass,
 * a word has reached 10 orders): the same pages and words, the same campaigns, the same budget; the card under Launched and the build say the same; the line over
 * the build says how many pass now that did not then; "see New since saved" lists them, with the keyboard on that list; Add takes one in. Light, dark and on a
 * phone: nothing wider than the screen, every word readable.
 * Over tests/sellora-ads-builder-links-harness.js: made-up figures, an in-memory Firebase, every outside address blocked. Nothing real is reached or saved. The sums
 * themselves, every goal and the older drafts: tests/ads-builder-drafts-test.js. Without Chrome: SKIP, exit 0 — except in CI (CI=true), where it is required.
 * Screenshots: ADS_SHOTS=<dir>, else <OS temp>/sellora-ads-chrome.   CHROME=<path> for another browser.   One part only: node <this file> rivals | best */
'use strict';
const { run, ok, eq, sleep, J, NAP } = require('./sellora-ads-builder-links-harness.js');

run(async ({ H, ev, Hm, until, txt, press, shot, size, theme, built, readAll, to, enc, builder, sideways, still, pale, part }) => {
  // the mouse on something, without a click; is it on it?
  const hover = async sel => { const c = await ev(`(() => { const e = document.querySelector(${J(sel)}); e.scrollIntoView({ block: 'nearest' }); const b = e.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()`); await H.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: c.x, y: c.y }); await sleep(250); return ev(`document.querySelector(${J(sel)}).matches(':hover')`); };
  // what stands in the build: its words and pages, each campaign with its budget and what it holds, what is new since it was saved
  const see = () => Hm(`(() => { const X = cbBuild(cbModel()); return { w: X.words.map(w => w.t).sort(), p: X.pages.map(p => p.a), camps: X.camps.map(c => [c.key, c.bud, c.words.length + c.pages.length]), bud: X.bud, fresh: X.out.filter(o => o.why === 'newer').map(o => o.w.a || o.w.t).sort(), id: CB.b.id, changed: cblChanged(CB.b) }; })()`);
  const save = async () => { await press('[data-cbdraft]'); await until(`/Draft saved/.test(document.getElementById('pkToast').textContent) && window.__H('!CB.busy && !!CB.b.id')`, 10000, 'the draft saved'); };
  // the next day's figures: search terms of the napkins' auto campaign added (a row: [term, clicks, spend, orders, sales]), others changed; then the Launched tab
  const nextDay = (add, each) => Hm(`(() => { const R = ST.set.d.SP.rows; ${J(add)}.forEach(([t, c, sp, o, s]) => R.push({ t, cid: 'cAB0NAPPARNT', ag: 'aAB0NAPPARNT', c, sp, o, s, i: c * 24, kw: 'close-match', mt: 'TARGETING_EXPRESSION_PREDEFINED' }));
    (${each || '() => {}'})(R); STS.stamp = (STS.stamp || 0) + 1; STM = null; Object.keys(CB_STM).forEach(k => delete CB_STM[k]); CB.m = null; CB.b = null; CB.tab = 'launched'; renderBuilder(); return 1; })()`);
  const open = async id => {
    await ev(`(() => { const x = document.querySelector('#pkToast [data-pktoastx]'); if (x) x.click(); return 1; })()`);   // ("Draft saved" is yesterday's by now)
    await until(`!!document.querySelector('[data-lnddraft="${id}"]')`, 8000, 'the draft under Launched');
    const card = await ev(`document.querySelector('[data-lnddraft="${id}"]').closest('.lnd-d').textContent.replace(/\\s+/g, ' ')`);
    await press(`[data-lnddraft="${id}"]`);
    await built();
    await readAll();
    return card;
  };
  const typeIn = async v => { await ev(`document.querySelector('[data-cbtype]').value = ${J(v)}`); await press('[data-cbtypeadd]'); await sleep(300); };

  await part('rivals', 'Rivals: a draft saved with two pages, opened when five sell', async () => {
    await builder();
    await to(enc({ tab: 'build', goal: 'rivals', p: NAP }));
    await built();
    await readAll();
    await typeIn('B0RIVAL001 B0RIVAL002');
    const a = await see();
    eq('to begin with: the two pages typed, one campaign', [a.p, a.camps.length, a.fresh], [['B0RIVAL001', 'B0RIVAL002'], 1, []]);
    await save();
    const id = (await see()).id;
    await nextDay([100, 101, 102].map(i => ['b0rival' + i, 60, 15, 8, 300]));
    const card = await open(id);
    const b = await see();
    eq('opened with newer figures: the same two pages, the same campaign and budget, and nobody "changed" it', [b.p, b.camps, b.bud, b.changed, b.id], [a.p, a.camps, a.bud, false, id]);
    eq('…the three pages that sell now are not in it: they stand apart', b.fresh, ['B0RIVAL100', 'B0RIVAL101', 'B0RIVAL102']);
    ok('the card under Launched and the build say the same', new RegExp(`1 campaign, 2 pages · \\$${a.bud} a day`).test(card) && /^1 campaign\s*2 pages/.test((await txt('.cb-ch')).trim()), [card, await txt('.cb-ch')]);
    eq('the line over the build says so, in plain words', (await txt('.cb-since')).replace(/\s+/g, ' ').trim(), '3 pages pass now that did not when this draft was saved. They are not added: see New since saved.');
    ok('…and Left out has them under their own name', /New since saved\s*3/.test(await txt('.cb-leftout')), await txt('.cb-leftout'));
    await press('.cb-since [data-cbsee]');
    await until(`document.querySelectorAll('.cb-outl [data-cbadd]').length === 3`, 6000, 'the new pages listed');
    ok('"see New since saved" lists the three, each with Add, and the keyboard is on that list\'s own button', await ev(`document.activeElement === document.querySelector('.cb-leftout [data-cbleft="newer"]') && document.activeElement.getAttribute('aria-pressed') === 'true'`));
    await still();
    // under the mouse a button of Sellora is filled blue: a link button must not be, or its blue words are lost in it (1.2 to 1, as GitHub's first run showed)
    ok('readable in light, the link too with the mouse on it', await hover('.cb-since [data-cbsee]') && !(await pale('.cb-since')).length && !(await pale('.cb-leftout')).length, [await pale('.cb-since'), await pale('.cb-leftout')]);
    ok('…and the builder\'s other link button, Small test file', await hover('.cb-btns button.sta-linkbtn') && !(await pale('.cb-btns')).length, await pale('.cb-btns'));
    await hover('.cb-ch');
    await shot('drafts-rivals-next-day-1440', true); await shot('drafts-rivals-next-day-1440-view');
    await theme('dark');
    ok('…and dark', await hover('.cb-since [data-cbsee]') && !(await pale('.cb-since')).length && !(await pale('.cb-leftout')).length, [await pale('.cb-since'), await pale('.cb-leftout')]);
    await hover('.cb-ch');
    await shot('drafts-rivals-next-day-1440-dark', true); await shot('drafts-rivals-next-day-1440-dark-view');
    await size(390, 844, true);
    await sleep(600);
    await ev(`document.querySelector('.cb-since').scrollIntoView({ block: 'center' })`);
    await still();
    ok('on a phone: nothing wider than the screen, the line whole', await sideways() <= 1 && await ev(`(() => { const r = document.querySelector('.cb-since').getBoundingClientRect(); return r.left >= 0 && r.right <= document.documentElement.clientWidth + 1; })()`), await sideways());
    ok('…readable, dark', !(await pale('.cb-since')).length, await pale('.cb-since'));
    await shot('drafts-rivals-next-day-390-dark', true); await shot('drafts-rivals-next-day-390-dark-view');
    await theme('light');
    ok('…and light', !(await pale('.cb-since')).length, await pale('.cb-since'));
    await shot('drafts-rivals-next-day-390', true); await shot('drafts-rivals-next-day-390-view');
    await size(1440, 900);
    await sleep(300);
    await press('.cb-outl [data-cbadd]');
    const c = await see();
    eq('Add takes one of them in, by hand; the two others stay out', [c.p.length, c.fresh.length, c.changed], [3, 2, true]);
  });

  await part('best', 'Best words: the same campaigns and budget after a word reached 10 orders', async () => {
    await builder();
    await to(enc({ tab: 'build', p: NAP, from: 'ppcn' }));
    await built();
    await readAll();
    const a = await see();
    ok('to begin with: every ready word of the product, the strong ones alone and the others together', a.w.length > 20 && a.camps.length >= 3 && a.camps.some(c => c[0] === 'rest' && c[2] > 10), a.camps);
    await save();
    const id = (await see()).id;
    // "napkins color 01" has 15 orders the next day (10 give a word its own campaign), every word costs twice as much a day, and two more words pass
    await nextDay([['holiday napkins', 300, 90, 30, 900], ['everyday napkins', 200, 60, 12, 500]], `R => R.forEach(r => { if (/napkins/.test(r.t) && r.s > 0 && !/^(holiday|everyday)/.test(r.t)) { r.c *= 2; r.sp *= 2; r.o *= 2; r.s *= 2; } if (r.t === 'napkins color 01') { r.o += 9; r.s += 200; } })`);
    const card = await open(id);
    const b = await see();
    eq('the draft, opened: the same words in the same campaigns, each with the budget it was saved with', [b.w, b.camps, b.bud, b.changed], [a.w, a.camps, a.bud, false]);
    eq('…the two words that pass now stand apart', b.fresh, ['everyday napkins', 'holiday napkins']);
    ok('the card under Launched and the build say the same', new RegExp(`${a.camps.length} campaigns, ${a.w.length} words · \\$${a.bud} a day`).test(card) && Number(await ev(`document.querySelector('[data-cbtotal]').value`)) === a.bud, [card, await ev(`document.querySelector('[data-cbtotal]').value`)]);
    await ev(`document.querySelector('.cb-since').scrollIntoView({ block: 'center' })`);
    await still();
    await shot('drafts-best-next-day-1440', true); await shot('drafts-best-next-day-1440-view');
    await size(390, 844, true);
    await sleep(600);
    await ev(`document.querySelector('.cb-since').scrollIntoView({ block: 'center' })`);
    await still();
    ok('on a phone: nothing wider than the screen', await sideways() <= 1, await sideways());
    await shot('drafts-best-next-day-390', true); await shot('drafts-best-next-day-390-view');
    await size(1440, 900);
  });
});
