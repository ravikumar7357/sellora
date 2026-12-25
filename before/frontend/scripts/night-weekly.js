/* LAST NIGHT'S FIGURES, FOLDED INTO THE WEEKLY STORE BY THE SERVER (25 Dec 2026, the timer `weeksave`).
 *
 * WHY: the weekly store (audit/weekly and weeklyrows/0, 1, 2 …: units, sales, ads and sessions of every product, a week each) was filled by
 * whoever opened Product Performance, PPC & Organic, Inventory Guard or Parent Listing Review first in the morning. That page folded the
 * night in and saved the whole of it. Now the server does it before anybody is there, and the pages find nothing new to save.
 *
 * NO RULE IS WRITTEN HERE. The page's own loadWeekly(), wNightly() and saveWeekly() (src/app/ads/ppc-organic.js) run in the page without a
 * screen of night-run.js. What they save stays in this process and is handed to the backend, which writes it (backend/src/modules/ads/timers/
 * week-save.ts). Only three things are decided here:
 *   - a store that is not whole is left alone: a document that is missing, or fewer products than audit/weekly counts, ends the run;
 *   - a report that is not newer than the one that is in already is left out, so figures never go back a night;
 *   - THE LOOK-OVER (weeklyWrong): what came out is held against what was there. Every product, week and figure must be as it was, unless a new
 *     report has that week. One that is not, and nothing is saved.
 * Tested by tests/ads-week-save-test.js. */
'use strict';
const { page } = require('./night-run.js'), { nightVersion } = require('./night-version.js');

/** The three nightly reports the store is made of, and the figures each one brings. */
const REPORTS = { weekly: ['u', 'rev'], adsAsin: ['clicks', 'spend', 'adOrders', 'adSales'], sessions: ['sessions', 'pv', 'bbv'] };
// (dailyAsin, adsAsinDay: the page reads them in the same go, into memory only. Not needed here: never asked for, "nothing cached")
const MAY = { CACHES: /^(weekly|adsAsin|sessions|dailyAsin|adsAsinDay)$/, DOCS: /^(audit\/weekly|weeklyrows\/\d+)$/, LISTS: /^weeklyrows$/, NONE: /^audit\/weeklylog$/ };
const figures = (name, c) => (name === 'weekly' ? c.rows : c.d) || {};
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** What is wrong with the new store, '' when nothing is. was, is: { meta, rows }; news: the new reports by name (null: not a new one). */
function weeklyWrong(was, is, news) {
  // the weeks each new report has: 'SP|2026-12-20' for the whole brand, 'B0…|2026-12-20' for one product
  const has = {}, ofField = {}, held = new Set((((news.weekly || {}).check || {}).bad || []).map(x => x.brand + '|' + x.wk));
  for (const [name, fields] of Object.entries(REPORTS)) {
    has[name] = new Set();
    fields.forEach(f => { ofField[f] = name; });
    if (news[name]) Object.entries(figures(name, news[name])).forEach(([b, products]) => Object.entries(products || {}).forEach(([a, weeks]) => Object.keys(weeks || {}).forEach(w => {
      if (name === 'weekly' && held.has(b + '|' + w)) return;          // a week that did not pass the night's cross-check stays as it was
      if (name !== 'sessions') has[name].add(b + '|' + w);             // (sessions are written product by product, never cleared for a brand)
      has[name].add(a + '|' + w);
    })));
  }
  const free = (f, a, b, w) => { const s = has[ofField[f]]; return !!s && (s.has(b + '|' + w) || s.has(a + '|' + w)); };
  for (const [a, old] of Object.entries(was.rows)) {
    const now = is.rows[a];
    if (!now) return 'a product is gone: ' + a;
    for (const k of new Set([...Object.keys(old), ...Object.keys(now)])) if (k !== 'weeks' && !same(old[k], now[k]) && !(k === 'brand' && !old.brand)) return 'a product changed its ' + k + ': ' + a;
    for (const w of Object.keys(old.weeks || {})) if (!(now.weeks || {})[w]) return 'a week is gone: ' + a + ' ' + w;
  }
  for (const [a, now] of Object.entries(is.rows)) {
    const old = (was.rows[a] || {}).weeks || {};
    for (const [w, cell] of Object.entries(now.weeks || {})) {
      const before = old[w] || {};
      for (const f of new Set([...Object.keys(before), ...Object.keys(cell)])) if (before[f] !== cell[f] && !free(f, a, now.brand, w)) return 'a figure changed that no new report has: ' + a + ' ' + w + ' ' + f;
    }
  }
  const m0 = was.meta, m = is.meta;
  if (m.n !== Object.keys(is.rows).length || !(m.n >= Object.keys(was.rows).length)) return 'the count of products is wrong';
  for (const k of ['pending', 'adDone']) if (!same(m0[k] || (k === 'pending' ? [] : {}), m[k])) return 'audit/weekly changed its ' + k;
  if (Object.keys(m0.doneWeeks || {}).some(k => !(k in m.doneWeeks))) return 'a week that was collected is no longer marked';
  for (const name of Object.keys(REPORTS)) if ((m.nAt || {})[name] !== (news[name] ? news[name].at : (m0.nAt || {})[name])) return 'the stamp of ' + name + ' is wrong';
  return '';
}

/** o: { front, ask(what, name) → text or null, now }. → { v, from: { report: its stamp }, asked, was, n, meta, parts }: meta and parts are the
 *  documents to save, meta null when no report is newer than what is in the store. Throws when anything is missing or not as it should be. */
async function weeklyRun(o) {
  const v = nightVersion(o.front), asked = [], texts = new Map(), get = async (what, name) => { asked.push(what + ' ' + name); const t = await o.ask(what, name); texts.set(what + ' ' + name, t); return t == null ? null : JSON.parse(t); };
  // --- the store as it is, whole ---
  const meta = await get('doc', 'audit/weekly');
  if (!meta || !(meta.chunks > 0) || !(meta.n > 0)) throw new Error('there is no weekly store yet: the first one is made by a page');
  const docs = new Map(((await get('list', 'weeklyrows')) || []).map(x => [String(x.id), x.data])), was = { meta, rows: {} };
  for (let i = 0; i < meta.chunks; i++) {
    const d = docs.get(String(i));
    if (!d || !d.r) throw new Error('weeklyrows/' + i + ' of ' + meta.chunks + ' is not there, so nothing is saved over the store');
    Object.assign(was.rows, d.r);
  }
  const n = Object.keys(was.rows).length;
  if (n < meta.n) throw new Error('the store holds ' + n + ' products and should hold ' + meta.n + ', so nothing is saved over it');
  // --- the reports that are newer than what is in it (both stamps are the nightly run's own: 'yyyy-MM-dd HH:mm', India) ---
  const news = {}, from = {};
  for (const name of Object.keys(REPORTS)) {
    const c = await get('cache', name), at = String((c && c.at) || '');
    news[name] = at && at > String((meta.nAt || {})[name] || '') ? c : null;
    if (news[name]) from[name] = at; else texts.set('cache ' + name, null);
  }
  const nothing = { v, from, asked, was: n, n, meta: null, parts: [] };
  if (!Object.keys(from).length) return nothing;
  // --- the page's own code: read the store, fold the night in, save ---
  const given = new Set(), P = page({ front: o.front, now: o.now, may: MAY, ask: async (what, name) => {
    const k = what + ' ' + name, t = texts.get(k);
    if (given.has(k)) throw new Error('asked for a second time');   // (each thing is some MB and is let go of once it is handed over)
    if (texts.delete(k)) given.add(k);
    return t == null ? null : t;
  } });
  await P.run('loadWeekly().then(() => wNightly()).then(() => W_SAVE_LAST)');
  if (P.failed.size || P.missing.length) throw new Error('the page now reads ' + [...P.failed.values(), ...new Set(P.missing)].join(', ') + ': see frontend/scripts/night-weekly.js');
  P.run('WEEKLY = { weeks: [], rows: {} }');                // (what it saved is in P.kept: its own copy is not needed any more)
  const saved = path => { const t = P.kept.get(path); P.kept.delete(path); return t ? JSON.parse(t) : null; }, out = saved('audit/weekly');
  if (!out) return nothing;                                // (a new report without a single figure in it: the page saves nothing then either)
  const parts = Array.from({ length: out.chunks }, (_, i) => saved('weeklyrows/' + i));
  if (parts.some(d => !d || !d.r) || P.kept.size) throw new Error('the page\'s code did not save the store whole');
  out.by = 'server';                                       // (who saved it last: no person)
  const wrong = weeklyWrong(was, { meta: out, rows: Object.assign({}, ...parts.map(d => d.r)) }, news);
  if (wrong) throw new Error('nothing was saved, because ' + wrong);
  return { v, from, asked, was: n, n: out.n, meta: out, parts };
}
module.exports = { weeklyRun, weeklyWrong, REPORTS, MAY };
