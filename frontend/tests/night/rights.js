/* NIGHT CHECK, NEVER MERGED: what each kind of account sees, with the database's own rules (firestore.rules of the page) played back. node rights.js 1/3 */
'use strict';
const fs = require('fs'), path = require('path'), L = require('./lib.js');
const [me, of] = (process.argv[2] || '1/1').split('/').map(Number), sleep = ms => new Promise(r => setTimeout(r, ms));
const WHO = {
  'accounts (Overview, no Search Term Analysis)': { tabs: ['age', 'profit', 'sales', 'trends'] },
  'Overview only, an old copy of the lists in this browser': { tabs: ['trends'], old: { SP: { fallbackTgt: 30 }, CPC: { fallbackTgt: 45 } } },
  'Overview and Product Performance': { tabs: ['trends', 'weekly'] },
  'Product Performance and Listing Audit': { tabs: ['weekly', 'audit'] },
  'Search Term Analysis only': { tabs: ['st'] },
  'Placement only': { tabs: ['plc'] },
  'ads person, Ridhi only': { tabs: ['st', 'audit', 'weekly', 'trends', 'plc', 'deals', 'health', 'age', 'opt', 'img', 'lerr'], brands: ['SP'] },
  'Listing Audit only': { tabs: ['audit'] },
  'Sales only': { tabs: ['sales'] },
}; const NAMES = Object.keys(WHO).filter((n, i) => i % of === me - 1);
// the rules of the collections the Advertising pages and Settings read (rule by rule, as written in the rules file)
const RULES = tabs => `window.__RULES = (op, p) => { const T = ${JSON.stringify(tabs)}, can = (...t) => t.some(x => T.includes(x)), c = p.split('/')[0], d = p.split('/')[1];
  const any = can('new','link','age','health','lrules','kw','ba','weekly','trends','deals','sales','plaudit','shop','st','plc','profit','sa','opt','img','lerr','basket');
  if (c === 'perms') return op === 'r' && d === 'tester@example.com'; if (c === 'config') return op === 'r' && d !== 'accessRoles' && any; if (c === 'settings') return op === 'r' ? any || can('audit') : can('new'); if (c === 'history') return any;
  if (c === 'age') return can('age', 'health'); if (c === 'health' || c === 'healthrows') return can('health'); if (c === 'listingrules') return can('health', 'lrules'); if (c === 'imgsnap' || c === 'imgrows') return can('img', 'lerr'); if (c === 'stock') return op === 'r' ? can('health', 'age', 'shop') : can('health', 'age');
  if (c === 'audit') return can('audit') || (d === 'weekly' && can('weekly', 'profit')) || (d === 'weeklylog' && can('weekly')) || (d === 'trends' && can('trends')) || (d === 'costs' && can('profit')) || (d === 'deals' && can('deals'));
  if (c === 'weeklyrows') return can('weekly', 'profit', 'audit'); if (c === 'dealrows') return can('deals', 'audit'); if (c === 'auditmanual' || c === 'auditlaunch') return can('audit'); if (c === 'parentnames') return can('health', 'audit', 'bsr'); if (c === 'bsr' || c === 'bsrweeks') return can('bsr'); if (c === 'salesanalysis' || c === 'sarows') return can('sa', 'audit');
  if (['adsActions', 'adsSettings', 'adsDaypart', 'adsHourly'].includes(c)) return can('st', 'audit'); if (c === 'reimbCases' || c === 'reimbData') return can('reimb', 'audit'); return false; };`;
const LINES = `[...document.querySelectorAll('.atg-line, .sta-tgtwarn')].filter(e => e.getClientRects().length).map(e => e.innerText.replace(/\\s+/g, ' ').trim())`;
(async () => {
  const T = L.harness('pr'); L.more(T.CACHE);
  for (const name of NAMES) {
    const A = WHO[name], H = await T.start(), { ev, Hm, send, MODE, errs, size } = H;
    L.say(`\n== ${name} ==`);
    MODE.lists = true; MODE.store = Object.assign({}, L.STOCK, L.TGT, { 'perms/tester@example.com': { admin: false, tabs: A.tabs, brands: A.brands || [] } });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: RULES(A.tabs) + (A.old ? `try { if (location.protocol !== 'about:') localStorage.setItem('staSettings', ${JSON.stringify(JSON.stringify(A.old))}); } catch (e) {}` : '') });
    await H.fresh(); await send('Page.navigate', { url: H.BASE + '/' }); await H.signedIn(); await sleep(2500);
    const tabs = JSON.parse(await Hm(`JSON.stringify(TABS.filter(t => !$('tab' + capId(t)).classList.contains('hide')))`)); L.say('menu', tabs.join());
    for (const t of tabs.filter(x => ['trends', 'ppcn', 'today', 'camp', 'st', 'ngram', 'plc', 'cbuild', 'budgets', 'daypart', 'invguard'].includes(x))) {
      await ev(`location.hash = '#${t}'`); await sleep(6000);
      const p = 'pane' + t[0].toUpperCase() + t.slice(1), txt = String(await ev(`(document.getElementById('${p}') || {}).innerText || ''`)).replace(/\s+/g, ' ');
      L.say(`  ${t}: lines`, await ev(LINES), 'change button', await ev(`[...document.querySelectorAll('.atg-set, [data-settgt]')].filter(b => b.getClientRects().length).length`), 'stuck loading', await ev(`!!document.querySelector('#${p} .adx-cskel, #${p} .pk-loading') || /^Loading/.test(document.getElementById('${p}').innerText.trim())`), 'letters', txt.length);
      if (['trends', 'ppcn'].includes(t)) { const m = txt.match(/ACoS[^A-Z]{0,80}/g); L.say('    ACoS words', (m || []).slice(0, 4)); const q = await H.shot(`rights-${NAMES.indexOf(name) + me * 10}-${t}`); fs.copyFileSync(q, path.join(L.OUT, path.basename(q))); }
      // the target's box, if it can be opened: may both brands be changed, and what does a save do
      if (await ev(`!!document.querySelector('#${p} .atg-set')`) && !A.did) { A.did = 1; await H.click(`#${p} .atg-set`); await sleep(400); const brands = await ev(`[...document.querySelectorAll('#stSetSeg [data-b]')].filter(b => b.getClientRects().length && !b.disabled).map(b => b.dataset.b)`), note = await ev(`document.getElementById('stSetNote').textContent`);
        await ev(`document.getElementById('stSetTgt').value = '20'`); await ev('window.__FB.writes.length = 0'); await H.click('#stSetOk'); await sleep(1200); L.say('    the box: brands offered', brands, 'note', note, 'after Save 20: written', await ev('window.__FB.writes'), 'line', await ev(LINES), 'box shut', await ev(`document.getElementById('stSet').classList.contains('hide')`)); }
    }
    await ev(`location.hash = '#settings/ads'`); await sleep(2500);
    L.say('  Settings, Brands & ad targets:', String(await ev(`(() => { const s = document.querySelector('#setxMain > .setx-sec[data-sec="ads"]'); return s && s.getClientRects().length ? s.innerText : 'not shown'; })()`)).replace(/\s+/g, ' ').slice(0, 500), 'fields to type in', await ev(`[...document.querySelectorAll('#setxMain > .setx-sec[data-sec="ads"] input, #setxMain > .setx-sec[data-sec="ads"] select')].filter(e => e.getClientRects().length && !e.disabled && !e.readOnly).length`));
    L.say('  refused by the rules', [...new Set(await ev('window.__FB.tried || []'))].slice(0, 14)); L.say('  errors', [...new Set(errs)].map(e => e.slice(0, 180)).slice(0, 8)); errs.length = 0; H.stop(); await sleep(500);
  }
  L.done('rights-' + me); process.exit(0);
})().catch(e => { L.say('ERR', e.stack); L.done('rights-' + me); process.exit(1); });
