/* ================= CORE · AD TARGETS: each brand's target ACoS and break-even ACoS, read and saved for Settings =================
 * Screens: Settings → Brands & ad targets (core/settings-page.js).
 * Does: reads and saves the SAME Firestore document, in the same shape, as Advertising → Search Terms → Lists & settings
 * (ads/search-terms.js staSetLoad / staSetSave / staSetOk, which this file does not touch): adsSettings/{brand}, brand SP (Ridhi)
 * or CPC, fields fallbackTgt and fallbackBe (a number above 0, or null when blank), plus up (ms) and by (e-mail) on every save.
 * Search Terms writes the whole document on a save, so this one does too: it reads the document first and keeps every other
 * field as it is (the brand terms, the word lists, Inventory Guard's thresholds), changing only the two targets.
 *   The same check as Search Terms before a save: both given and break-even not above the target → refused, nothing written.
 *   A database that refuses (permission-denied: the adsSettings rule not yet in the live Firebase rules) → the words
 *   ADT_DENIED, never the raw error. Search Terms then keeps its lists in this browser (staSettings); this file only READS
 *   that copy, to show what Search Terms shows on this computer, and never writes it.
 *   After a save, a Search Terms page already loaded in this tab is given the new values (its STS), so both screens agree.
 * Main functions: adtLoad, adtSave, adtCheck, adtDenied. */

const ADT_BRANDS = ['SP', 'CPC'];
const ADT_LOCAL = 'staSettings';     // Search Terms' copy in this browser when the database refuses (ads/search-terms.js STA_SET_LOCAL)
const ADT_DENIED = 'Saving is not allowed yet: ask Ravi to add the adsSettings rule';
// Was this the database saying no (Firestore permission-denied)?
const adtDenied = e => /permission[-_ ]?denied|insufficient permissions|missing or insufficient/i.test(String((e && (e.code || e.message)) || e || ''));
// A typed value the way Search Terms keeps it: a number above 0, else null (blank).
const adtNum = v => { const n = Number(v); return v !== '' && v != null && n > 0 && isFinite(n) ? n : null; };

/** Both brands' targets: { where: 'fs' | 'local', err, SP: { tgt, be, up, by } | null, CPC: … }. where 'local' = the database refused
 *  to read (err says why) and the values are this browser's copy (Search Terms' staSettings), or null when it has none. */
async function adtLoad(brands) {
  const list = (brands && brands.length ? brands : ADT_BRANDS).filter(b => ADT_BRANDS.includes(b));
  const out = { where: 'fs', err: '', denied: false };
  const pick = d => (d ? { tgt: adtNum(d.fallbackTgt), be: adtNum(d.fallbackBe), up: Number(d.up) || 0, by: String(d.by || '') } : null);
  try {
    for (const b of list) {
      const snap = await getDoc(doc(db, 'adsSettings', b));
      out[b] = pick(snap.exists() ? snap.data() : null);
    }
  } catch (e) {
    out.where = 'local';
    out.denied = adtDenied(e);
    out.err = String((e && (e.code || e.message)) || e || 'the database did not answer');
    let loc = {};
    try { loc = JSON.parse(localStorage.getItem(ADT_LOCAL) || '{}') || {}; } catch (x) { loc = {}; }
    list.forEach(b => { out[b] = pick(loc[b] || null); });
  }
  return out;
}

/** Search Terms' check (staSetOk): '' when fine, else the words to show. */
function adtCheck(tgt, be) {
  const t = adtNum(tgt), e = adtNum(be);
  return t && e && e <= t ? 'Break-even must be above the target.' : '';
}

/** Save one brand's two targets into adsSettings/{brand}, every other field kept. Returns the saved targets { tgt, be, up, by }.
 *  Throws Error(ADT_DENIED) when the database refuses, Error(<the check's words>) when the check fails. */
async function adtSave(b, tgt, be) {
  if (!ADT_BRANDS.includes(b)) throw new Error('Unknown brand');
  const bad = adtCheck(tgt, be);
  if (bad) throw new Error(bad);
  try {
    const snap = await getDoc(doc(db, 'adsSettings', b));
    const cur = snap.exists() ? snap.data() : {};
    // the whole document, as Search Terms writes it (JSON round trip: no undefined, plain values only)
    const clean = JSON.parse(JSON.stringify(Object.assign({}, cur, {
      fallbackTgt: adtNum(tgt), fallbackBe: adtNum(be), up: Date.now(), by: String((typeof ME !== 'undefined' && ME.email) || '') })));
    await setDoc(doc(db, 'adsSettings', b), clean);
    // a Search Terms page already loaded in this tab: the same values there (its lists over its defaults, as staSetLoad does)
    try {
      if (typeof STS !== 'undefined' && STS && STS.where === 'fs' && typeof STA_SET_DEF !== 'undefined') {
        STS[b] = Object.assign({}, STA_SET_DEF[b], clean);
        STS.stamp = (STS.stamp || 0) + 1;
      }
    } catch (e) { /* Search Terms not loaded yet: it reads the document when it opens */ }
    return { tgt: clean.fallbackTgt, be: clean.fallbackBe, up: clean.up, by: clean.by };
  } catch (e) {
    if (adtDenied(e)) throw new Error(ADT_DENIED);
    throw new Error(typeof saveErrWords === 'function' ? saveErrWords(e) : String((e && e.message) || e));
  }
}
