/* NIGHT CHECK, NEVER MERGED: the Lists & settings window and the lists read again behind an open page. node window.js <typing n/3|box|lost|switch> */
'use strict';
const L = require('./lib.js'), sleep = ms => new Promise(r => setTimeout(r, ms)), KIND = process.argv[2], [me, of] = (process.argv[3] || '1/1').split('/').map(Number);
const boot = async (which, src) => { const T = L.harness(which); L.more(T.CACHE); const H = await T.start(); H.MODE.lists = true; H.MODE.store = Object.assign({}, L.STOCK, { 'adsSettings/SP': { fallbackTgt: 18, fallbackBe: 40, brandTerms: ['ridhi'], blocked: ['cheap', 'free'] }, 'adsSettings/CPC': L.TGT['adsSettings/CPC'] });
  if (src) await H.send('Page.addScriptToEvaluateOnNewDocument', { source: src }); await H.fresh(); await H.send('Page.navigate', { url: H.BASE + '/' }); await H.signedIn(); await sleep(2500); return H; };
const put = (b, o) => `(() => { const S = window.__FB.STORE, d = Object.assign({}, S.get('adsSettings/${b}'), ${JSON.stringify(o)}); S.set('adsSettings/${b}', d); })()`;
const get = b => `JSON.stringify(window.__FB.STORE.get('adsSettings/${b}'))`;
const BOX = `(() => { const v = id => (document.getElementById(id) || {}).value, a = document.activeElement; return { open: !document.getElementById('stSet').classList.contains('hide'), tgt: v('stSetTgt'), be: v('stSetBe'), blocked: v('stSetBlock'), brand: v('stSetBrand'), note: document.getElementById('stSetNote').textContent, on: a ? a.tagName + '#' + a.id : '' }; })()`;
const LINE = s => `(() => { const e = document.querySelector('${s}'); return e && e.getClientRects().length ? e.innerText.replace(/\\s+/g, ' ') : 'NOT SHOWN'; })()`;
const RUN = {
  async typing() {
    const H = await boot('pr'), { ev, Hm, open } = H;
    const ALL = ['trends', 'today', 'camp', 'ppcn', 'st', 'ngram', 'plc', 'invguard', 'cbuild', 'daypart', 'budgets', 'weekly'].filter((x, i) => i % of === me - 1);
    for (const t of ALL) { const P = 'pane' + t[0].toUpperCase() + t.slice(1);
      await open(t, 9000).catch(e => L.say(t, 'open', e.message)); await sleep(3500);
      await ev(`(() => { const p = document.getElementById('${P}'); const c = [...p.querySelectorAll('table input[type=checkbox]')].filter(e => e.getClientRects().length).slice(0, 2); c.forEach(x => x.click()); })()`); await sleep(500);
      await ev(`(() => { const p = document.getElementById('${P}'); [...p.querySelectorAll('details:not([open]) > summary, table [aria-expanded="false"]')].filter(e => e.getClientRects().length).slice(0, 2).forEach(x => x.click()); })()`); await sleep(900);
      const has = await ev(`(() => { const e = [...document.querySelectorAll('#${P} input')].filter(e => e.getClientRects().length && /^(text|search|number|)$/.test(e.getAttribute('type') || '') && !e.disabled)[0]; if (!e) return ''; e.focus(); e.setAttribute('data-nc', '1'); return e.id || e.placeholder || e.outerHTML.slice(0, 80); })()`);
      if (has) { await H.send('Input.insertText', { text: /umber/.test(await ev(`document.activeElement.type`)) ? '3' : 'o' }); await sleep(1200); }
      await ev(`scrollTo(0, 700)`); await sleep(500);
      const SNAP = `(() => { const p = document.getElementById('${P}'), a = document.activeElement; return { y: Math.round(scrollY), h: p.scrollHeight, on: a.tagName + '#' + a.id, val: a.value, caret: a.selectionStart, ticks: [...p.querySelectorAll('input[type=checkbox]:checked')].filter(e => e.getClientRects().length).length, folds: p.querySelectorAll('details[open], [aria-expanded="true"]').length, same: !!document.querySelector('[data-nc]') }; })()`;
      const a = await ev(SNAP); await Hm('STS.at = 0; atgLoad(); 1'); await sleep(1500); const b = await ev(SNAP);
      const n = await Hm('STS.stamp || 0'); await ev(put('SP', { fallbackTgt: 14 + Math.floor(Math.random() * 1) + (n % 2 ? 6 : 2), blocked: ['cheap', 'free', 'w' + n] })); await Hm('STS.at = 0; atgLoad(); 1'); await sleep(2500); const c = await ev(SNAP), n2 = await Hm('STS.stamp || 0');
      const eq = (x, y) => JSON.stringify(x) === JSON.stringify(y);
      L.say(`${t}: search field ${has || 'none'}; read again, nothing changed: ${eq(a, b) ? 'the page did not move' : 'MOVED ' + JSON.stringify([a, b])}; a colleague's change (taken ${n2 > n}): ${eq(b, c) ? 'the same place' : 'was ' + JSON.stringify(b) + ' now ' + JSON.stringify(c)}`);
    }
    L.say('errors', [...new Set(H.errs)].slice(0, 6)); H.stop();
  },
  async box() {
    const H = await boot('pr'), { ev, Hm, open } = H, chg = async () => { await H.click('#tTgt .atg-set'); await sleep(300); };
    await open('trends', 9000); await sleep(2500);
    await ev(`(() => { window.__FB.writes.length = 0; })()`);
    // 1. the read is slow; the person stands in another field, nothing typed yet, when the colleague's change arrives
    await Hm(`(() => { const o = staSetFresh; window.__o = o; staSetFresh = () => new Promise(r => setTimeout(r, 1500)).then(o); return 1; })()`);
    await ev(put('SP', { blocked: ['cheap', 'free', 'plastic'] })); await chg(); await ev(`document.getElementById('stSetBlock').focus()`); L.say('1 before', await ev(BOX)); await sleep(2200); L.say('1 the change arrived, nothing typed', await ev(BOX)); await H.click('#stSetCancel');
    // 2. typed already
    await ev(put('SP', { blocked: ['cheap', 'free', 'plastic', 'vinyl'], ig: { low: 9 } })); await chg(); await ev(`(() => { const e = document.getElementById('stSetComp'); e.focus(); })()`); await H.send('Input.insertText', { text: 'solino' }); await sleep(2200); L.say('2 typed first', await ev(BOX), await ev(`document.getElementById('stSetComp').value`)); await H.click('#stSetOk'); await sleep(1500); L.say('2 saved', await ev(get('SP')), 'cpc', await ev(get('CPC')), await ev(BOX));
    // 3. refused: the write; the read; then allowed
    for (const op of ['w', 'r']) { await chg(); await sleep(1800); await ev(`(() => { const e = document.getElementById('stSetTgt'); e.value = '16'; window.__RULES = (o, p) => !(o === '${op}' && p.startsWith('adsSettings/')); })()`); const was = await ev(get('SP')); await H.click('#stSetOk'); await sleep(1200); L.say(`3 the ${op === 'w' ? 'write' : 'read'} refused`, await ev(BOX), 'document the same', was === await ev(get('SP')), 'line', await ev(LINE('#tTgt'))); await ev(`window.__RULES = null`); await H.click('#stSetCancel'); await sleep(300); }
    // 4. brand switched, then saved
    await chg(); await sleep(1800); await H.click('#stSetSeg [data-b="CPC"]'); await sleep(200); await ev(`document.getElementById('stSetTgt').value = '20'`); const sp = await ev(get('SP')); await H.click('#stSetOk'); await sleep(1500); L.say('4 Cotton Print Club saved', await ev(get('CPC')), 'Ridhi untouched', sp === await ev(get('SP')), await ev(LINE('#tTgt')), await ev(BOX));
    // 5. saved twice quickly, and nothing changed at all
    await chg(); await sleep(1800); await ev(`(() => { document.getElementById('stSetTgt').value = '16'; const b = document.getElementById('stSetOk'); b.click(); b.click(); })()`); await sleep(1500); L.say('5 Save pressed twice', await ev(get('SP')), await ev(BOX));
    await chg(); await sleep(1800); const q = JSON.parse(await ev(get('SP'))); await H.click('#stSetOk'); await sleep(1500); const z = JSON.parse(await ev(get('SP'))); delete q.up; delete z.up; delete q.by; delete z.by; L.say('5 Save with nothing changed: the document', JSON.stringify(q) === JSON.stringify(z) ? 'the same' : ['differs', q, z]);
    // 6. the page's own button, from Search Term Analysis; X; and after the background read
    await open('st', 9000); await sleep(2500); await ev(`document.getElementById('stSetBtn').focus()`); await ev(`document.getElementById('stSetBtn').click()`); await sleep(2000); await ev(`document.getElementById('stSetX').focus()`); await H.click('#stSetX'); L.say('6 closed by X', await ev(BOX));
    L.say('errors', [...new Set(H.errs)].slice(0, 6)); H.stop();
  },
  async lost() {
    const H = await boot('pr', `try { localStorage.setItem('staSettings', '{"SP":{"fallbackTgt":30},"CPC":{"fallbackTgt":45}}'); } catch (e) {} window.__RULES = (o, p) => !(p.startsWith('adsSettings/'));`), { ev, open } = H;
    const S = { trends: '#tTgt', camp: '#campsTgt', today: '#tdyMain .atg-line', ppcn: '#panePpcn .atg-line', st: '#stTgt', ngram: '#ngTgt', plc: '#plcTgt', invguard: '#igTgt' };
    for (const t of Object.keys(S)) { await open(t, 9000).catch(() => {}); await sleep(2500); L.say('refused:', t, await ev(LINE(S[t])), 'any 30% or 45% shown as a target', await ev(`/target[^.]{0,40}(30|45)%/i.test(document.querySelector('.main').innerText)`)); }
    await ev('window.__RULES = null');
    for (const t of ['trends', 'camp', 'trends', 'plc', 'today', 'trends']) { await open(t, 9000).catch(() => {}); await sleep(2500); L.say('allowed again, no reload:', t, await ev(LINE(S[t]))); }
    L.say('errors', [...new Set(H.errs)].slice(0, 6)); H.stop();
  },
  // the read fails for a moment only, while the Overview is the page on view
  async blip() {
    const H = await boot('pr', `window.__RULES = (o, p) => !(p.startsWith('adsSettings/'));`), { ev, open } = H; await open('trends', 9000); await sleep(2500); L.say('failed:', await ev(LINE('#tTgt'))); await ev('window.__RULES = null');
    for (const [t, s] of [['sales', '#x'], ['trends', '#tTgt'], ['camp', '#campsTgt'], ['trends', '#tTgt']]) { await open(t, 9000).catch(() => {}); await sleep(3500); L.say('works again, no reload:', t, await ev(LINE(s))); }
    H.stop();
    // Change on Today and the way in from Search Term Analysis's own menu: where the keyboard is after closing, as main does it
    for (const w of ['main', 'pr']) { const H2 = await boot(w); await H2.open('st', 9000); await sleep(3000); const m = await H2.ev(`(() => { const b = document.getElementById('stSetBtn'), p = b.closest('[role=menu], .pk-menu, .menu, details') || b.parentElement; return [b.getClientRects().length, p.className, p.id]; })()`); L.say(w, 'the button Lists & settings: on screen without a menu', m); H2.stop(); }
  },
  async switch() {
    for (const w of ['main', 'pr']) { const H = await boot(w), { ev, open } = H; await open('st', 9000); await sleep(2500); await ev(`document.getElementById('stSetBtn').click()`); await sleep(900); await ev(`document.getElementById('stSetComp').focus()`); await H.send('Input.insertText', { text: 'solino' }); await H.click('#stSetSeg [data-b="CPC"]'); await sleep(300); await H.click('#stSetSeg [data-b="SP"]'); await sleep(300); L.say(w, 'typed for Ridhi, other brand and back:', await ev(`document.getElementById('stSetComp').value`) || 'GONE'); H.stop(); }
    // a colleague's change behind an open Overview: is it ever read again there?
    const H = await boot('pr'), { ev, Hm, open } = H; await open('trends', 9000); await sleep(2500); await ev(put('SP', { fallbackTgt: 14 })); await Hm('STS.at = Date.now() - 3600000; 1');
    for (const t of ['camp', 'trends', 'st', 'plc', 'ngram', 'today', 'trends']) { await open(t, 9000); await sleep(2000); L.say('an hour later, a colleague saved 14%:', t, await ev(LINE({ trends: '#tTgt', camp: '#campsTgt', today: '#tdyMain .atg-line', st: '#stTgt', ngram: '#ngTgt', plc: '#plcTgt' }[t]))); }
    await Hm('STS.at = Date.now() - 3600000; 1'); await open('ppcn', 9000); await sleep(2500); L.say('Product Performance', await ev(LINE('#panePpcn .atg-line'))); H.stop();
  },
};
RUN[KIND]().then(() => { L.done('window-' + KIND + me); process.exit(0); }, e => { L.say('ERR', e.stack); process.exit(1); });
