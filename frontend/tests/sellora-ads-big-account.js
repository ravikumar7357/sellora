/* OUR OWN TEST HELPER (never touched by the sync; not a test itself): A BIG MADE-UP ACCOUNT for the Advertising pages. grow() makes the
 * small stand-in caches of tests/sellora-ads-harness.js as long as those of a big seller, in THIS process only: for each brand 500 more
 * campaigns with an ad group each, 9,000 more search terms, 1,500 more keywords and targets, 400 more products, and the phrases already
 * blocked at Amazon (12,000 for Ridhi, 22,000 for Cotton Print Club; most places hold a few, the fullest 250). Round sizes and words
 * from the lists below: nothing here is a real figure, name or search term. The same account on every run (a fixed seed).
 * Used by tests/ads-blocked-words-test.js (every answer the same as by the slow way) and tests/sellora-ads-big-account-chrome-test.js
 * (how long the page stands still). */
'use strict';

const CAMPS = 500, TERMS = 9000, TARGETS = 1500, ITEMS = 400, FULLEST = 250;
const BLOCKED = { SP: 12000, CPC: 22000 };
const COLOUR = ['red', 'blue', 'green', 'grey', 'white', 'black', 'yellow', 'pink', 'teal', 'gold', 'cream', 'brown'];
const KIND = ['cotton', 'linen', 'velvet', 'striped', 'plain', 'woven', 'printed', 'quilted', 'soft', 'heavy', 'washable', 'handmade', 'modern', 'rustic', 'small', 'large', 'long', 'wide'];
const THING = ['basket', 'lamp', 'mug', 'towel', 'blanket', 'curtain', 'rug', 'tray', 'apron', 'cushion', 'runner', 'napkins', 'pillow cover', 'bedspread', 'bath mat', 'coaster', 'bowl', 'vase'];
const REST = ['for kitchen', 'for the garden', 'set of 2', 'set of 6', '14 x 72', 'gift', 'for kids', "for mum's room", 'on sale', 'with lace', 'boho', 'extra-long', 'near me', '2 pack', 'xl', 'vintage'];

// The same numbers on every run (mulberry32).
function dice(seed) {
  let a = seed >>> 0;
  const next = () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return { next, int: n => Math.floor(next() * n), of: l => l[Math.floor(next() * l.length)] };
}
const r2 = v => Math.round(v * 100) / 100;

/** Make the caches big. CACHE: the harness's; PRODUCTS: its products [brand, ASIN, SKU, title, sales a day, units a day]. → what was added, a brand. */
function grow(CACHE, PRODUCTS) {
  const out = {};
  for (const b of ['SP', 'CPC']) {
    const R = dice(b === 'SP' ? 11 : 23), mine = PRODUCTS.filter(p => p[0] === b), d = n => CACHE[n].d[b];
    const ag = d('adGroup'), st = d('stSettled'), rec = d('stRecent'), ent = d('adEntities'), tg = d('targeting'), ts = d('tgtSettled'), plc = d('plcSettled');
    const words = () => [R.next() < 0.6 ? R.of(COLOUR) : '', R.next() < 0.7 ? R.of(KIND) : '', R.of(THING), R.next() < 0.6 ? R.of(REST) : ''].filter(Boolean).join(' ');

    // products: a copy of one of the brand's own, under an ASIN and a SKU of its own, selling a little
    const items = Array.from({ length: ITEMS }, (_, i) => [`B0${b === 'SP' ? 'S' : 'C'}BIG${String(i).padStart(4, '0')}`, `${b}-BIG-${i}`, mine[i % mine.length][1], r2(0.02 + R.next() * 0.2)]);
    ['weekly', 'adsAsin', 'sessions', 'dailyAsin'].forEach(n => {
      const all = n === 'weekly' ? CACHE.weekly.rows[b] : d(n);
      items.forEach(([asin, , like, k]) => { all[asin] = Object.fromEntries(Object.entries(all[like]).map(([w, v]) => [w, v.map(x => (Number.isInteger(x) ? Math.round(x * k) : r2(x * k)))])); });
    });

    // campaigns, an ad group each: every fourth an automatic one
    const camps = Array.from({ length: CAMPS }, (_, i) => {
      const cid = `9${b === 'SP' ? 1 : 2}${String(i).padStart(6, '0')}`, a = `8${b === 'SP' ? 1 : 2}${String(i).padStart(6, '0')}`, auto = i % 4 === 3, it = items[i % ITEMS], name = `${b} - Big ${String(i).padStart(3, '0')} - ${auto ? 'Auto' : 'Manual'}`;
      const sp = r2(5 + R.next() * 200), s = r2(sp * (1 + R.next() * 4));
      ag.rows.push({ ag: a, cid, a: it[0], sku: it[1], s, sp, c: Math.round(sp / 0.8), o: Math.round(s / 25), i: Math.round(sp * 60), st: 'E' });
      ag.groups[a] = { a: [it[0]] };
      ag.parent[it[0]] = 'B0PARENT' + String(i % 60).padStart(2, '0');
      [ag.names, st.names, ts.names, tg.names].forEach(n => { n[cid] = name; n[a] = 'Group ' + i; });
      ent.cp[cid] = [name, i % 9 === 8 ? 'PAUSED' : 'ENABLED', 25, 'LEGACY_FOR_SALES', i % 3 * 10, 0, 0, auto ? 'AUTO' : 'MANUAL', '20260101'];
      ent.ag[a] = [cid, 'Group ' + i, 0.75, 'ENABLED'];
      ['Top of Search on-Amazon', 'Other on-Amazon', 'Detail Page on-Amazon'].forEach(p => { const x = r2(sp * R.next() * 0.5); plc.rows.push({ cid, cn: name, p, i: Math.round(x * 60), c: Math.round(x / 0.8), sp: x, o: Math.round(x / 12), s: r2(x * 2.5) }); });
      return { cid, a, auto, kws: [] };
    });

    // keywords and targets
    for (let i = 0; i < TARGETS; i++) {
      const c = camps[i % CAMPS], auto = c.auto, t = auto ? ['close-match', 'loose-match', 'substitutes'][Math.floor(i / CAMPS) % 3] : words(), mt = auto ? 'TARGETING_EXPRESSION_PREDEFINED' : ['BROAD', 'PHRASE', 'EXACT'][R.int(3)];
      const clicks = R.int(120), sp = r2(clicks * (0.4 + R.next())), o = R.next() < 0.6 ? R.int(1 + clicks / 8) : 0;
      const row = { t, mt, ag: c.a, cid: c.cid, c: clicks, sp, o, s: r2(o * (12 + R.next() * 40)) };
      tg.rows.push(row);
      if (ts.rows !== tg.rows) ts.rows.push(row);
      if (auto) ent.tg.push([`t${b}${i}`, c.a, c.cid, t, 0.6, 'ENABLED', 0]);
      else ent.kw.push([`k${b}${i}`, c.a, c.cid, t, mt, 0.8, 'ENABLED', 0]);
      c.kws.push([t, mt]);
    }

    // search terms: one now and then is a product (an ASIN), and a word is often searched in more than one campaign
    const seen = new Set(), pool = Array.from({ length: TERMS / 2 }, words);
    while (seen.size < TERMS) {
      const c = R.of(camps), t = R.next() < 0.04 ? 'b0' + (R.int(9e7) + 1e7).toString(36).padStart(8, '0').slice(-8) : R.of(pool), k = c.a + '|' + t;
      if (seen.has(k)) continue;
      seen.add(k);
      const kw = R.of(c.kws), clicks = 3 + R.int(60), sp = r2(clicks * (0.4 + R.next())), o = R.next() < 0.45 ? 1 + R.int(clicks / 6) : 0;
      const row = { t, cid: c.cid, ag: c.a, c: clicks, sp, o, s: r2(o * (12 + R.next() * 40)), i: clicks * 20, kw: kw[0], mt: kw[1] };
      st.rows.push(row);
      if (seen.size % 3 === 0) rec.rows.push({ ag: c.a, t, c: Math.ceil(clicks / 4), sp: r2(sp / 4), o: Math.floor(o / 4), s: r2(row.s / 4), i: clicks * 5 });
    }

    // the phrases blocked at Amazon, for a campaign or for one ad group: the first campaign is the fullest place; then a few exact ones
    const block = (c, atCamp, text, how) => ent.neg.push([atCamp ? 'cp' : 'ag', `n${b}${ent.neg.length}`, c.cid, atCamp ? '' : c.a, text, how]);
    const phrase = () => { const w = words().split(' '), n = 2 + R.int(3), at = R.int(Math.max(1, w.length - n + 1)), t = w.slice(at, at + n).join(' '); return R.next() < 0.1 ? t.toUpperCase() : R.next() < 0.05 ? t + '!' : t; };
    for (let i = 0; i < FULLEST; i++) block(camps[0], true, phrase(), 'NEGATIVE_PHRASE');
    for (let i = FULLEST; i < BLOCKED[b]; i++) block(camps[1 + R.int(CAMPS - 1)], R.next() < 0.7, phrase(), 'NEGATIVE_PHRASE');
    for (let i = 0; i < 1000; i++) { const x = st.rows[st.rows.length - 1 - R.int(TERMS)]; ent.neg.push(i % 2 ? ['cp', `x${b}${i}`, x.cid, '', x.t, 'NEGATIVE_EXACT'] : ['ag', `x${b}${i}`, x.cid, x.ag, x.t, 'NEGATIVE_EXACT']); }
    out[b] = { camps: CAMPS, terms: TERMS, targets: TARGETS, items: ITEMS, blocked: BLOCKED[b] };
  }
  return out;
}

module.exports = { grow, CAMPS, TERMS, TARGETS, ITEMS, BLOCKED, FULLEST };
