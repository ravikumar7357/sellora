/* NIGHT CHECK, NEVER MERGED: the links of the Advertising pages, the target's box from the keyboard, a Ridhi only account, pictures. node links.js <links|keys|ridhi|pics|picsdark> */
'use strict';
const L = require('./lib.js'), sleep = ms => new Promise(r => setTimeout(r, ms)), KIND = process.argv[2];
const boot = async (which, store) => { const T = L.harness(which); L.more(T.CACHE); const H = await T.start(); H.MODE.lists = true; H.MODE.store = Object.assign({}, L.STOCK, L.TGT, store || {}); await H.fresh(); await H.send('Page.navigate', { url: H.BASE + '/#trends' }); await H.signedIn(); return H; };
const K = async (H, key, code, vk, text) => { await H.send('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', key, code, windowsVirtualKeyCode: vk, text }); await H.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk }); await sleep(300); };
const ACT = `(() => { const a = document.activeElement; return a ? a.tagName + '#' + a.id + '.' + a.className : 'none'; })()`;
const RUN = {
  async links() {
    for (const w of ['main', 'pr']) {
      const H = await boot(w), { ev, open } = H; L.say('== links,', w);
      for (const t of ['today', 'trends', 'camp', 'st', 'ngram', 'plc', 'ppcn', 'invguard']) {
        await open(t, 9000); await sleep(1800); if (t === 'today') { await ev(`(b => b && b.click())(document.querySelector('[data-tdyall="1"]'))`); await sleep(500); }
        const p = 'pane' + t[0].toUpperCase() + t.slice(1), l = await ev(`[...new Set([...document.querySelectorAll('#${p} a[href]')].filter(a => a.getClientRects().length).map(a => a.getAttribute('href')))]`), bad = [], seen = [];
        for (const h of l.filter(x => x.startsWith('#')).slice(0, 14)) {
          if (t === 'today') { await open('today', 5000); await sleep(400); await ev(`(b => b && b.click())(document.querySelector('[data-tdyall="1"]'))`); await sleep(300); await H.click(`#${p} a[href="${h.replace(/"/g, '\\"')}"]`); } else await ev(`location.hash = ${JSON.stringify(h)}`);
          await sleep(1500); const at = await ev(`({ hash: location.hash, pane: [...document.querySelectorAll('.main [id^="pane"]')].filter(x => !x.classList.contains('hide') && x.getClientRects().length).map(x => x.id)[0] || '', n: (document.querySelector('.main').innerText || '').length })`);
          seen.push(h + ' > ' + at.pane); if (at.pane.toLowerCase() !== 'pane' + h.slice(1).split('?')[0] || at.n < 200) bad.push([h, at]);
        }
        L.say(`  ${t}: ${l.length} links`, bad.length ? 'WRONG ' + JSON.stringify(bad) : 'all open their page', seen.slice(0, 14));
      }
      await open('today', 9000); await sleep(1500); const n = await ev(`document.querySelectorAll('#paneToday [data-tdyadd]').length`); let okd = 0; for (let i = 0; i < Math.min(n, 8); i++) { await ev(`document.querySelectorAll('#paneToday [data-tdyadd]')[${i}].click()`); await sleep(700); if (await ev(`!!document.querySelector('#tdyDlg') && !document.querySelector('#tdyDlg').classList.contains('hide') && document.querySelector('#tdyDlg').innerText.length > 60`)) okd++; await K(H, 'Escape', 'Escape', 27); }
      L.say(`  Today's boxes: ${okd} of ${Math.min(n, 8)} open`, 'errors', H.errs.slice(0, 5)); H.stop();
    }
  },
  async keys() {
    const H = await boot('pr'), { ev, open } = H;
    for (const [t, s] of [['trends', '#tTgt'], ['today', '#tdyMain .atg-line'], ['camp', '#campsTgt'], ['ppcn', '#panePpcn .atg-line'], ['st', '#stTgt'], ['ngram', '#ngTgt'], ['plc', '#plcTgt'], ['invguard', '#igTgt']]) {
      await open(t, 9000); await sleep(1500); const g = { page: t };
      await ev(`document.querySelector('${s} .atg-set').focus()`); await K(H, 'Enter', 'Enter', 13, '\r'); g.opens = await ev(`!document.getElementById('stSet').classList.contains('hide')`); g.on = await ev(ACT); await K(H, 'Escape', 'Escape', 27); g.shut = await ev(`document.getElementById('stSet').classList.contains('hide')`); g.focusAfterEscape = await ev(ACT);
      await ev(`document.querySelector('${s} .atg-set').focus()`); await K(H, 'Enter', 'Enter', 13, '\r'); const was = await ev(`document.getElementById('stSetTgt').value`); await K(H, 'ArrowUp', 'ArrowUp', 38); g.changed = [was, await ev(`document.getElementById('stSetTgt').value`)];
      await ev(`document.getElementById('stSetOk').focus()`); await K(H, 'Enter', 'Enter', 13, '\r'); await sleep(1500); g.line = await ev(`document.querySelector('${s}').innerText.replace(/\\s+/g, ' ')`); g.focusAfterSave = await ev(ACT); g.stillOnPage = await ev('location.hash'); L.say('KEYS', g);
      await ev(`window.__H("adtSave('SP', 18, 40)")`); await sleep(300);
    }
    L.say('errors', H.errs.slice(0, 5)); H.stop();
  },
  async ridhi() {
    for (const w of ['main', 'pr']) { const H = await boot(w, { 'perms/tester@example.com': { admin: false, tabs: ['st', 'weekly', 'trends', 'plc', 'health', 'age'], brands: ['SP'] } }), { ev, open } = H;
      for (const t of ['camp', 'budgets', 'today', 'st', 'invguard', 'cbuild', 'ppch']) { await open(t, 9000); await sleep(2500); const p = 'pane' + t[0].toUpperCase() + t.slice(1); L.say(w, t, 'names of Cotton Print Club campaigns on the page', await ev(`[...new Set((document.getElementById('${p}').innerText.match(/CPC - [A-Za-z -]{3,24}/g) || []))]`), 'brand buttons', await ev(`[...document.querySelectorAll('#${p} .sx-bpill button')].filter(b => b.getClientRects().length).map(b => b.textContent.trim())`), 'line', await ev(`(document.querySelector('#${p} .atg-line') || {}).innerText || ''`)); } H.stop(); }
  },
  async pics(dark) {
    const H = await boot('pr'), { ev, open, size, theme } = H, tag = dark ? 'dark' : 'light';
    for (const t of ['trends', 'today', 'camp', 'ppcn', 'st', 'ngram', 'plc']) {
      await size(390, 844, true); await open(t, 9000); await sleep(1500); if (dark) await theme('dark'); await ev('scrollTo(0,0)'); await sleep(400);
      const p = 'pane' + t[0].toUpperCase() + t.slice(1); await ev(`(document.querySelector('#${p} .atg-line') || document.body).scrollIntoView({ block: 'center' })`); await sleep(400); await L.pic(H, `${t}-phone-${tag}`);
      if (t === 'trends') { await ev(`document.getElementById('tFirst') && document.getElementById('tFirst').scrollIntoView({ block: 'start' })`); await sleep(400); await L.pic(H, `${t}-phone-first-${tag}`); await size(1100, 800); await sleep(900); await ev(`(b => b && b.click())([...document.querySelectorAll('#paneTrends button, #paneTrends summary, #paneTrends a')].find(b => /^\\s*Review\\s*$/.test(b.textContent)))`); await sleep(900); await ev(`document.querySelectorAll('#tHealth details.adh-f').forEach((d, i) => { if (i < 1) d.open = true; }); (document.querySelector('#tHealth details.adh-f') || document.body).scrollIntoView({ block: 'start' })`); await sleep(500); await L.pic(H, `${t}-1100-review-${tag}`); }
      if (dark) await theme('light');
    }
    L.say('errors', H.errs.slice(0, 5)); H.stop();
  },
  async picsdark() { await RUN.pics(true); },
};
RUN[KIND]().then(() => { L.done('links-' + KIND); process.exit(0); }, e => { L.say('ERR', e.stack); process.exit(1); });
