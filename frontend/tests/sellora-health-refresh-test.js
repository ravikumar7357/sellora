/* Listing Health's "Refresh both brands" (src/app/listing/listing-health-data.js): each batch of listings is asked of the
 * backend ONCE. The backend tries a busy Amazon 4 times in all (backend/test/amazon-try-again.test.ts); the page must not add
 * to that. The real file in a stub page; the backend is a stand-in. Nothing leaves this computer.
 *   node tests/sellora-health-refresh-test.js */
const fs = require('fs'), path = require('path'), vm = require('vm');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'listing', 'listing-health-data.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + String(extra).slice(0, 700) : '')); } };

const asin = n => 'B0' + String(n).padStart(8, '0');
const OLD = { title: 'Old title', titleLen: 9, images: 0, bullets: 1, descLen: 5 };
const NEW = { title: 'New title', titleLen: 9, images: 9, bullets: 5, descLen: 50 };

/** One refresh of 65 Ridhi listings (4 batches). `content(n, params)`: the backend's answer to the n-th content call. */
async function refresh(content) {
  const els = {}, asked = [], waits = [];
  const el = id => (els[id] = els[id] || { id, value: '', innerHTML: '', textContent: '', disabled: false, addEventListener() {}, classList: { contains: () => false, add() {}, remove() {}, toggle() {} } });
  const rows = Array.from({ length: 65 }, (_, i) => ({ sku: 'S-' + i, asin: asin(i), title: 'T' + i, channel: 'AMAZON_NA', status: 'Active', price: 1, qty: null, parent: '' }));
  const C = vm.createContext({
    console, Date, Promise, $: el, document: { querySelectorAll: () => [], addEventListener() {} },
    setTimeout: (go, ms) => { waits.push(ms || 0); setImmediate(go); return 0; }, clearTimeout() {},
    HEALTH: { SP: { rows: [{ ...rows[0], content: OLD, checked: 111 }] } }, H_LOADED: true, H_LAST_RUN: [],
    BRAND_NAME: { SP: 'Ridhi', CPC: 'CPC' }, H_BUNDLE_RE: /^BUNDLE/, H_FBA_RE: /AMAZON/, H_CONTENT_MAX: 1500, H_APLUS_MAX: 0, H_SWEEP_PAR: 3,
    stockSnap: async () => ({ exists: () => true, data: () => ({ m: {}, at: { toDate: () => new Date() } }) }),
    db: {}, doc: () => ({}), setDoc: async () => {}, serverTimestamp: () => 0, hMsg() {},
    baCall: async params => {
      if (params.lh === 'create') { if (params.brand === 'CPC') throw new Error('no listings here'); return { ok: true, reportId: 'r1' }; }
      if (params.lh === 'poll') return { ok: true, status: 'done', rows, total: rows.length };
      if (params.lh === 'content') { asked.push(params.asins); return content(asked.length, params); }
      return { ok: true, map: {} };
    },
  });
  vm.runInContext(SRC, C, { filename: 'listing-health-data.js' });
  vm.runInContext('hRedraw = () => {};', C);      // the drawing is not tested here
  await el('hGo').onclick();
  return { asked, waits, rows: C.HEALTH.SP.rows, done: !el('hGo').disabled };
}
const answer = params => ({ ok: true, content: Object.fromEntries(params.asins.split(',').map(a => [a, NEW])) });
const busy = () => { throw new Error('SP-API 429 on /catalog/2022-04-01/items :: QuotaExceeded'); };

(async () => {
  const good = await refresh((n, p) => answer(p));
  ok('all answered: 4 batches, 4 asks, every listing has its new content', good.asked.length === 4 && good.rows.length === 65 && good.rows.every(r => r.content.images === 9 && r.checked > 111), good.asked.length);

  const bad = await refresh(busy);
  ok('Amazon always busy: each batch is still asked once (the backend\'s 4 tries are all there is)', bad.asked.length === 4 && new Set(bad.asked).size === 4, bad.asked.length);
  ok('…the page adds no wait of its own to the content reads', String(bad.waits) === String(good.waits), bad.waits);
  ok('…a listing keeps the content it had, with its old date', bad.rows[0].content.title === 'Old title' && bad.rows[0].checked === 111);
  ok('…the refresh finishes and the button comes back', bad.done && bad.rows.every(r => r.tried === true));

  const refused = await refresh(() => ({ ok: false, error: 'x' }));
  ok('an answer that says ok:false is not asked again either', refused.asked.length === 4, refused.asked.length);

  const one = await refresh((n, p) => (n === 2 ? busy() : answer(p)));
  const lost = new Set(one.asked[1].split(','));
  ok('one batch fails: the other three are filled, that one is not asked twice', one.asked.length === 4 && one.rows.every(r => lost.has(r.asin) ? !r.content || r.content.title === 'Old title' : r.content.images === 9), one.asked.length);

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
