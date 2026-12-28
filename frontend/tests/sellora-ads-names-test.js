/* OUR OWN TEST (never touched by the sync): THE NAMES ON THE ADVERTISING PAGES (PR 11 of the plan, 23 Dec 2026). Vishesh gave a photo with
 * the names to use; this holds the pages to it, over the real files in the stub page ads-audit-test.js uses.
 *   PHOTO    Search Term Analysis's tabs, boxes and links, and N-Gram Analysis's boxes, carry the photo's names;
 *   WORDS    no page says an old name again: a scan of the page and of every Advertising file, comments left out;
 *   KEPT     what a person saved or built on the old names still works: views, links, the CSV's words, the Excel sheets' names.
 * "Compare with" and its days: tests/sellora-ads-side-test.js. Seen on the page, a phone too: tests/sellora-ads-look-chrome-test.js.
 *   node tests/sellora-ads-names-test.js */
'use strict';
// The words below have no year in them, and Sellora leaves the year out only in that year itself: today is 17 December 2026 here.
globalThis.Date = require('./sellora-test-clock.js').shifted(Date, Date.parse('2026-12-17T14:00:00Z') - Date.now());
const fs = require('fs'), path = require('path');
const { setup } = require('./ppc-history-test.js');
const { stAccount, strip } = require('./ads-audit-test.js');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 900) : '')); } };
const SRC = path.join(__dirname, '..', 'src'), ADS = path.join(SRC, 'app', 'ads');
const HTML = fs.readFileSync(path.join(SRC, 'index.html'), 'utf8');

const NAMES = ['ST', 'STS', 'STA_SET_DEF', 'staSetView', 'staStSet', 'renderSt', 'renderNg', 'NGS', 'ngSetCls', 'ngCsvLines', 'NG_CSV_COLS', 'staXlSpec', 'ngXlSpec', 'adsStakeChips', 'adsWinTxt',
  'getLast: () => NG_LAST', 'getView: () => [ST_VIEW, ST_SUB]'];
const { C, $ } = setup({ names: NAMES, ngram: true, ctx: { WEEKLY: { rows: {}, weeks: [] }, wWeekDone: () => true, wTitle: () => '', pfCostOf: () => null } });
stAccount(C.ST, C.STS, C.STA_SET_DEF);
C.STS.stamp++;
$('stBrand').value = $('ngBrand').value = 'ALL';
$('paneSt').classList.remove('hide');
$('paneNgram').classList.remove('hide');
const boxes = id => $(id).innerHTML.split('data-box="').slice(1).map(h => { const t = strip('<i ' + h).trim(), go = /<div class="sta-go"><span>([^<]*) →/.exec(h); return [h.slice(0, h.indexOf('"')), t, go ? go[1] : '']; });
const boxOf = (id, k) => boxes(id).find(b => b[0] === k) || [k, '', ''];

console.log('== PHOTO: the names it gives ==');
{
  const seg = /id="stViewSeg"[\s\S]*?<\/div>/.exec(HTML)[0], tabs = Object.fromEntries([...seg.matchAll(/data-v="(\w+)"[^>]*>([^<]+)</g)].map(m => [m[1], m[2].trim()]));
  ok('the tabs: Burning Money, Worth Scaling, Competing Paths, All Terms, Campaign × Product', tabs.burn === 'Burning Money' && tabs.scale === 'Worth Scaling' && tabs.paths === 'Competing Paths' && tabs.all === 'All Terms' && tabs.cp === 'Campaign × Product', tabs);
  ok('Targeting\'s own tabs say it the same way: Burning Money, Worth Scaling, All Targets', tabs.waste === 'Burning Money' && tabs.tscale === 'Worth Scaling' && tabs.tall === 'All Targets', tabs);
  C.staSetView('all');
  C.renderSt();
  const [b, s, p] = ['burn', 'scale', 'paths'].map(k => boxOf('stBoxes', k));
  ok('the boxes have the tabs\' names', /^Burning Money /.test(b[1]) && /^Worth Scaling /.test(s[1]) && /^Competing Paths /.test(p[1]), [b, s, p]);
  ok('…and say what to do in the photo\'s words: Reduce / Pause, Scale Up, Consolidate Overlaps', b[2] === 'Reduce / Pause' && (!s[2] || s[2] === 'Scale Up') && (!p[2] || p[2] === 'Consolidate Overlaps') && [b, s, p].filter(x => x[2]).length >= 2, [b[2], s[2], p[2]]);
  ok('the money: Potential Budget Recovery, in the Search terms card', /<small>Potential Budget Recovery<\/small>/.test($('stParts').innerHTML));
  ok('Actions at a Glance stands over the boxes of Search Term Analysis and N-Gram Analysis', (HTML.match(/>Actions at a Glance </g) || []).length === 2);
  C.staSetView('waste');
  C.renderSt();
  const t = boxOf('stBoxes', 'waste'), u = boxOf('stBoxes', 'tscale');
  ok('Targeting: the same names and words', /^Burning Money /.test(t[1]) && (!t[2] || t[2] === 'Reduce / Pause') && /^Worth Scaling /.test(u[1]) && (!u[2] || u[2] === 'Scale Up'), [t, u]);
  C.renderNg();
  const n = boxOf('ngBoxes', 'waste'), w = boxOf('ngBoxes', 'winner');
  ok('N-Gram Analysis: Burning Money and Worth Scaling, with Reduce / Pause and Harvest the best term (the old words, back with the new look)', /^Burning Money /.test(n[1]) && (!n[2] || n[2] === 'Reduce / Pause') && /^Worth Scaling /.test(w[1]) && (!w[2] || w[2] === 'Harvest the best term'), [n, w]);
}

console.log('\n== WORDS: the old names are gone from what a person reads ==');
{
  // comments out: what is left is code and the words on the page
  const bare = t => t.replace(/<!--[\s\S]*?-->/g, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/([;,{}()\]])\s+\/\/ .*$/gm, '$1');
  const pane = id => { const a = HTML.indexOf(`id="${id}"`); return a < 0 ? '' : HTML.slice(a, HTML.indexOf('id="pane', a + 20)); };
  const texts = fs.readdirSync(ADS).filter(f => f.endsWith('.js')).map(f => [f, bare(fs.readFileSync(path.join(ADS, f), 'utf8'))])
    .concat(['paneTrends', 'paneSt', 'paneNgram', 'panePlc'].map(id => [id, bare(pane(id))]));
  ok('the scan reads the Advertising files and panes', texts.length > 40 && texts.every(([, t]) => t.length > 100), texts.filter(([, t]) => t.length <= 100).map(x => x[0]));
  // [what must not come back, where it may stay and why]
  const OLD = [
    [/Burning money|Worth scaling\b(?!, and)|Competing paths|All terms\b/, []],
    [/Waste patterns|Winner patterns/, []],
    [/Money at stake/, ['ads-cards.js', 'ppc-new.js', 'search-terms.js']],   // the kit's own sentence, replaced here; Product Performance's own figure (sales lost too); the Excel column
    [/Top suggestion\b|Named below|Where to act|>Do first</, []],
    [/Same days? (last|4) |The day before|Last full week(?!')/, []],
    [/\bprovisional (lead|part)|· provisional|it provisional|all provisional/, []],
    [/settled (days|clicks|report|window)|Settled \$\{|30 days, settled/, ['ads-cards.js']],   // the kit's own sentence again
  ];
  OLD.forEach(([re, may]) => { const at = texts.filter(([f, t]) => re.test(t) && !may.includes(f)).map(([f, t]) => f + ': ' + t.slice(Math.max(0, t.search(re) - 40), t.search(re) + 60).replace(/\s+/g, ' ')); ok(`not said any more: ${re.source}`, !at.length, at); });
  ok('money still to confirm says so: "+ $109 to confirm", what it means in its tip', /\+ \$109 to confirm<\/span>/.test(C.adsStakeChips(109, 0)) && /title="To confirm: /.test(C.adsStakeChips(109, 0)) && !/provisional/i.test(C.adsStakeChips(109, 13)) && C.adsStakeChips(0, 0) === '', C.adsStakeChips(109, 13));
  ok('a window\'s days: "final figures 14 Oct–12 Nov", or the days alone', C.adsWinTxt('settled', '2026-10-14', '2026-11-12') === 'final figures 14 Oct–12 Nov' && C.adsWinTxt('calendar', '2026-11-23', '2026-11-29') === '23 Nov–29 Nov', [C.adsWinTxt('settled', '2026-10-14', '2026-11-12'), C.adsWinTxt('calendar', '2026-11-23', '2026-11-29')]);
}

console.log('\n== KEPT: what was saved or built on the old names ==');
{
  const at = v => { C.staStSet(Object.assign({ brand: 'ALL' }, v)); return C.getView().join(); };
  ok('saved views and old links of Search Term Analysis open what they opened', at({ view: 'burn', sub: 'word' }) === 'burn,word' && at({ view: 'scale' }).startsWith('scale') && at({ view: 'paths' }).startsWith('paths') && at({ view: 'all' }).startsWith('all'));
  const opts = [.../id="ngClass"[\s\S]*?<\/select>/.exec(HTML)[0].matchAll(/<option value="([\w-]*)">([^<]*)</g)].map(m => m[1] + '=' + m[2]).join('|');
  ok('N-Gram\'s classes keep their keys, so a saved view still picks its own', opts === '=Every classification|waste=Burning Money|waste-ns=Burning Money · no sales|waste-be=Burning Money · over break-even|winner=Worth Scaling|mixed=Mixed|need=Needs data', opts);
  C.renderNg();
  const rows = C.getLast(), csv = C.ngCsvLines(rows, C.NGS.min), cls = C.NG_CSV_COLS.indexOf('Classification'), kind = C.NG_CSV_COLS.indexOf('Waste kind');
  ok('the CSV keeps its columns and its words (Waste, Winner)', cls === 3 && kind > 0 && rows.length > 3 && csv.slice(1).every(l => !/Burning Money|Worth Scaling/.test(l)) && csv.some(l => /,Waste,/.test(l)), csv.slice(0, 3));
  C.staSetView('all');
  C.renderSt();
  const A = C.staXlSpec(), N = C.ngXlSpec();
  ok('the Excel sheet is still "All terms", its columns as they were', A.sheets[0].name === 'All terms' && A.sheets[0].cols.some(c => c.h === 'Money at stake') && A.sheets[0].cols.some(c => c.h === 'Money burned'), [A.sheets[0].name, A.sheets[0].cols.map(c => c.h)]);
  ok('…N-Gram\'s table too, and its note says which word is which', !!N && /Waste is Burning Money and Winner is Worth Scaling/.test(N.note) && N.sheets[0].rows.some(r => /^Waste · /.test(r[N.sheets[0].cols.findIndex(c => c.h === 'Classification')])) && !/Burning Money|Worth Scaling/.test(JSON.stringify(N.sheets[0].rows)), N && [N.note, N.sheets[0].rows.slice(0, 2)]);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
