/* OUR OWN TEST (never touched by the sync): PHRASES ALREADY BLOCKED AT AMAZON are looked up by their place, a campaign or an ad group
 * (25 Dec 2026, src/app/ads/search-terms.js staEnt and staNegAtAmazon), over the real files in the stub page of ppc-history-test.js.
 * Before, every search term was compared with every blocked phrase of the brand: with a big account the Overview stood still for seconds.
 *   RULES    which phrases block a term, and where: whole words, in order, in the same campaign or ad group, whatever the signs and capitals;
 *   SAME     a big made-up account (tests/sellora-ads-big-account.js): the same answers as by the slow way, written out below;
 *   WORK     no term is compared with more phrases than its own campaign and ad group hold.
 *   node tests/ads-blocked-words-test.js */
'use strict';
const { setup } = require('./ppc-history-test.js');
const { CACHE, PRODUCTS } = require('./sellora-ads-harness.js');
const { grow, FULLEST } = require('./sellora-ads-big-account.js');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + JSON.stringify(extra).slice(0, 600) : '')); } };
const page = () => setup({ names: ['ST', 'STS', 'STA_SET_DEF', 'staModel', 'staEnt', 'staNegAtAmazon', 'staTermNegated'], ctx: { WEEKLY: { rows: {}, weeks: [] }, wWeekDone: () => true, wTitle: () => '' } });

console.log('== RULES ==');
{
  const { C } = page();
  const neg = (lvl, cid, ag, text, how) => [lvl, 'n1', cid, ag, text, how || 'NEGATIVE_PHRASE'];
  C.ST.ent = { at: '', d: { SP: { kw: [], tg: [], cp: {}, ag: {}, neg: [
    neg('cp', 'c1', '', 'red lamp'), neg('cp', 'c1', '', 'Bath-Mat!'), neg('ag', 'c1', 'a1', 'blue'), neg('cp', 'c2', '', 'vase'), neg('cp', 77, '', 'tray'),
    neg('cp', 'c1', '', 'green rug', 'NEGATIVE_EXACT'), neg('cp', 'c1', '', 'asin="b0made0001"', 'ASIN_SAME_AS'), neg('cp', 'c4', '', '灯')] }, CPC: { kw: [], tg: [], cp: {}, ag: {} } } };
  const at = (where, term, kind) => C.staNegAtAmazon('SP', where, term, kind || 'nx');
  ok('a blocked phrase blocks every term that holds it, words in order', at('cp|c1', 'red lamp') && at('cp|c1', 'big red lamp for kids') && !at('cp|c1', 'lamp red') && !at('cp|c1', 'red big lamp'));
  ok('…whole words only', !at('cp|c1', 'red lamps') && !at('cp|c1', 'scared lamp') && !at('ag|a1', 'blueberry bowl'));
  ok('…whatever the signs and capitals, on both sides', at('cp|c1', 'soft bath mat') && at('cp|c1', 'Soft BATH-mat, grey'));
  ok('…in its own place only: not another campaign, not the ad group for the campaign\'s', !at('cp|c2', 'red lamp') && !at('ag|a1', 'red lamp') && at('ag|a1', 'blue vase') && !at('cp|c1', 'blue vase') && at('cp|c2', 'blue vase'));
  ok('…a campaign whose number came as a number is found too', at('cp|77', 'tea tray') === true);
  ok('a place with nothing blocked: false, not "not known"', at('cp|c9', 'red lamp') === false && C.staNegAtAmazon('CPC', 'cp|c1', 'red lamp', 'nx') === false);
  ok('…"not known" (null) only while Amazon\'s record is not read', C.staNegAtAmazon('XX', 'cp|c1', 'red lamp', 'nx') === null);
  ok('an exact one blocks that term alone', at('cp|c1', 'Green rug') && !at('cp|c1', 'green rug large'));
  ok('asked for the phrase itself: only the very same phrase', at('cp|c1', 'red lamp', 'np') && !at('cp|c1', 'big red lamp', 'np') && !at('cp|c2', 'red lamp', 'np'));
  ok('a product (an ASIN) by its own line', at('cp|c1', 'B0MADE0001', 'na') && !at('cp|c1', 'B0MADE0002', 'na'));
  ok('a phrase without a letter of ours meets a term without one, as before, and no other', at('cp|c4', '灯') && !at('cp|c4', 'red lamp'));
}

console.log('\n== SAME and WORK: a big made-up account ==');
{
  const made = grow(CACHE, PRODUCTS), { C, $ } = page(), fresh = { ok: true, at: new Date().toISOString(), err: {} };
  Object.assign(C.ST, { set: CACHE.stSettled, rec: CACHE.stRecent, ent: CACHE.adEntities, tset: CACHE.tgtSettled, tgts: CACHE.targeting.d, ag: CACHE.adGroup.d, terms: {}, loaded: true, extra: true,
    src: Object.fromEntries(['srchTerm', 'targeting', 'adGroup', 'adEntities', 'stSettled', 'stRecent', 'tgtSettled'].map(n => [n, fresh])) });
  ['SP', 'CPC'].forEach(b => { C.STS[b] = Object.assign({}, C.STA_SET_DEF[b], { fallbackTgt: 30, fallbackBe: 45 }); });
  Object.assign(C.STS, { where: 'fs', stamp: 1 });
  $('stBrand').value = 'ALL';

  // the slow way: every blocked phrase of the brand, one by one
  const clean = s => String(s).toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
  const slow = (b, where, term) => CACHE.adEntities.d[b].neg.some(n => {
    if (where !== (n[0] === 'cp' ? 'cp|' + n[2] : 'ag|' + n[3])) return false;
    return /PHRASE/.test(n[5]) ? ` ${clean(term)} `.includes(` ${clean(n[4])} `) : n[4].toLowerCase().trim() === term.toLowerCase().trim();
  });
  const some = b => CACHE.stSettled.d[b].rows.filter((r, i) => i % 12 === 0), wrong = [];
  let n = 0, yes = 0;
  ['SP', 'CPC'].forEach(b => some(b).forEach(r => ['cp|' + r.cid, 'ag|' + r.ag].forEach(w => { const a = C.staNegAtAmazon(b, w, r.t, 'nx'), s = slow(b, w, r.t); n++; if (s) yes++; if (a !== s) wrong.push([b, w, r.t, a, s]); })));
  ok(`${n} answers for one search term in twelve, each in its campaign and its ad group: the same as by the slow way (${yes} blocked)`, !wrong.length && yes > 100 && yes < n * 0.8, wrong.length ? wrong.slice(0, 5) : [yes, n]);

  let looked = 0, most = 0;
  ['SP', 'CPC'].forEach(b => C.staEnt(b).negBy.forEach(l => { l.some = function (f) { looked += this.length; most = Math.max(most, this.length); return Array.prototype.some.call(this, f); }; }));
  const t0 = Date.now(), M = C.staModel(), ms = Date.now() - t0, every = ['SP', 'CPC'].reduce((t, b) => t + 2 * CACHE.stSettled.d[b].rows.length * made[b].blocked, 0);
  console.log(`  MEASURED every verdict of ${M.rows.length} search terms and ${M.tgAll.length} keywords and targets: ${ms} ms`);
  ok('the model has every term, some of them already blocked at Amazon', M.rows.length > 18000 && M.rows.some(r => C.staTermNegated(r.brand, r, M.rlOpen) === 'Negative at Amazon') && M.rows.some(r => !C.staTermNegated(r.brand, r, M.rlOpen)));
  ok('no term was compared with more phrases than its own place holds', most === FULLEST && looked > 0, [most, FULLEST]);
  ok('…all together under a hundredth of every term with every phrase', looked < every / 100, [looked, every]);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
