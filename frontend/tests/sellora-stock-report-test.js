/* INVENTORY AGE, "Refresh both brands" (24 Dec 2026): Amazon's stock report is shared for 30 minutes (backend: modules/inventory/share.ts).
 * The real Refresh handler and saveAgeCache, cut out of src/app/inventory/inventory-age.js and run against a stub page:
 *   the snapshot wears the time Amazon was asked, on the page and as saved; a shared report is named in the message line; an answer
 *   without a time (old Apps Script) is stamped now, as before; a brand that fails is said, and the other one still lands.
 *   node tests/sellora-stock-report-test.js */
const fs = require('fs'), path = require('path');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra === undefined ? '' : ' — ' + JSON.stringify(extra))); } };

const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'inventory', 'inventory-age.js'), 'utf8').replace(/\r\n/g, '\n');
const cut = (from, to) => { const a = src.indexOf(from), b = src.indexOf(to, a); if (a < 0 || b < 0) throw new Error('not found: ' + from); return src.slice(a, b); };
const code = cut('async function saveAgeCache(', '// Called when the tab opens') + cut("$('ageGo').onclick = async () => {", '// Toolbar events');

/** One press of Refresh. create: what the backend answers to age:create, per brand (an Error = the call fails). */
async function press(create) {
  const S = { saved: {}, msg: null, draws: 0, polls: [], go: { disabled: false, textContent: 'Refresh both brands', innerHTML: '' } };
  const AGE = { SP: null, CPC: null };
  const env = {
    AGE, AGE_LOADED: false, BRAND_NAME: { SP: 'Ridhi', CPC: 'CPC' }, db: {},
    $: () => S.go, doc: (db, c, id) => c + '/' + id, serverTimestamp: () => 'SERVER TIME',
    setDoc: async (ref, data) => { S.saved[ref] = data; },
    ageMsg: (t, bad) => { S.msg = { t, bad: !!bad }; }, renderAge: () => { S.draws++; },
    setTimeout: f => f(),                                                             // no waiting between two polls
    baCall: async q => {
      if (q.age === 'create') { const a = create[q.brand]; if (a instanceof Error) throw a; return a; }
      S.polls.push(q.brand + ' ' + q.id);
      return { status: 'done', ageCols: ['inv-age-0-to-90-days'], rows: [{ sku: q.brand + '-1', available: 5, age: { 'inv-age-0-to-90-days': 5 } }] };
    },
  };
  new Function(...Object.keys(env), code)(...Object.values(env));
  const t0 = Date.now();
  await S.go.onclick();
  return { ...S, AGE, t0, t1: Date.now() };
}
const near = (r, d) => d instanceof Date && d.getTime() >= r.t0 && d.getTime() <= r.t1;

(async () => {
  const at = '2026-12-24T06:40:00.000Z', at2 = '2026-12-24T06:41:00.000Z';
  const hm = iso => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

  let r = await press({ SP: { ok: true, reportId: 'R1', brand: 'SP', at }, CPC: { ok: true, reportId: 'R2', brand: 'CPC', at: at2 } });
  ok('a new report: each brand wears the time Amazon was asked', r.AGE.SP.at.toISOString() === at && r.AGE.CPC.at.toISOString() === at2);
  ok('…saved with that same time', r.saved['age/SP'].at.toISOString() === at && r.saved['age/CPC'].at.toISOString() === at2);
  ok('…each brand\'s own report was read, and drawn', r.polls.join() === 'SP R1,CPC R2' && r.draws === 2, r.polls);
  ok('…nothing to say, and the button is back', r.msg.t === '' && !r.msg.bad && !r.go.disabled && r.go.textContent === 'Refresh both brands', r.msg);

  r = await press({ SP: { ok: true, reportId: 'R1', brand: 'SP', at, shared: true }, CPC: { ok: true, reportId: 'R2', brand: 'CPC', at: at2 } });
  ok('a shared report: the message names its time and its brand only, not in red', r.msg.t.includes(`the report of ${hm(at)} (Ridhi).`) && !/CPC/.test(r.msg.t) && !r.msg.bad, r.msg);
  ok('…and the page shows that time', r.AGE.SP.at.toISOString() === at);
  r = await press({ SP: { ok: true, reportId: 'R1', at, shared: true }, CPC: { ok: true, reportId: 'R2', at: at2, shared: true } });
  ok('both shared: both times', r.msg.t.includes(`${hm(at)} (Ridhi) and ${hm(at2)} (CPC)`), r.msg);

  r = await press({ SP: { ok: true, reportId: 'R1', brand: 'SP' }, CPC: { ok: true, reportId: 'R2', brand: 'CPC', at: 'soon' } });
  ok('no time, or one that is no time: now, and saved with the server\'s time, as before', near(r, r.AGE.SP.at) && near(r, r.AGE.CPC.at) && r.saved['age/SP'].at === 'SERVER TIME' && r.saved['age/CPC'].at === 'SERVER TIME');

  r = await press({ SP: new Error('no answer'), CPC: { ok: true, reportId: 'R2', at: at2, shared: true } });
  ok('one brand fails: said in red, with the other one\'s shared report', r.msg.bad && r.msg.t.startsWith('Ridhi: no answer') && r.msg.t.includes(`${hm(at2)} (CPC)`) && r.AGE.SP === null && !!r.AGE.CPC, r.msg);
  r = await press({ SP: { ok: false, error: 'SP-API 429 QuotaExceeded' }, CPC: { ok: true, reportId: 'R2', at: at2 } });
  ok('Amazon\'s quota used up: the same words as before', r.msg.bad && r.msg.t.startsWith('Amazon’s report quota is used up'), r.msg);

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
