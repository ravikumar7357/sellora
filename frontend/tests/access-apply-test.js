/* OUR OWN TEST (never touched by the sync): the "Apply at Amazon" permission stays in a person's access record (24 Dec 2026), in a
 * sandbox on stand-ins (no backend, no Firebase, no Amazon).   node tests/access-apply-test.js
 * The Access page writes a person's whole record (perms/<email>) on every save. It had no box for adsApply, so any save dropped it.
 * Covers:
 *   1. Settings → Access (core/access-design.js): a box for it on Sellora's side; saving other boxes keeps it, unticking it takes it
 *      away; removing somebody's Sellora access takes it too; a person who has it no longer counts as "exactly" a role without it
 *   2. the ERP's side of the same file: no box there, and a save there keeps it as it was
 *   3. the old form (core/settings.js Save access, out of sight): what it has no box for is kept, for that person only
 *   4. the page reads it back (core/access.js) and names the two Amazon calls as the backend's check does
 * With real clicks in a browser: tests/sellora-settings-chrome-test.js. The backend's check: backend/test/apply-right.test.ts. */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + JSON.stringify(extra) : '')); } };
const eq = (name, got, want) => ok(name, JSON.stringify(got) === JSON.stringify(want), { got, want });
const read = p => fs.readFileSync(path.join(__dirname, '..', p), 'utf8').replace(/\r\n/g, '\n');
const cut = (s, a, b) => { const i = s.indexOf(a), j = s.indexOf(b, i); if (i < 0 || j < 0) throw new Error('not found in the source: ' + (i < 0 ? a : b)); return s.slice(i, j); };

const AX = read('src/app/core/access-design.js');
// the page's own code for one side: the boxes and rights, what a record holds, and the record a save writes
const side = name => new Function('ACX_SIDE', 'ACX_DEPTS', 'ACX_ROLES_DOC', 'FACTORY_SECTIONS',
  cut(AX, 'const OWNER_EMAIL', '/* ==== ACCESS BY ROLE — the page ====') + cut(AX, 'function acxRecord(', 'const acxCanEdit')
  + '\nreturn { RIGHTS, SIDE_RIGHT, personAccess, sameAccess, accessDiff, acxRecord, acxBare };')(name, [], null, []);
const REC = { admin: false, approve: false, tabs: ['st', 'plc'], replTabs: ['fgi'], repl: false, brands: ['SP'], prod: false, fgiEntry: true, adsApply: true, selloraRole: '__special', accessRole: 'fgstore' };

console.log('== 1. Settings → Access, Sellora\'s side ==');
{
  const S = side('sellora'), had = S.personAccess(REC);
  ok('there is a box for it, among Sellora\'s extra rights', S.RIGHTS.some(([k, l]) => k === 'adsApply' && /^Apply at Amazon/.test(l)) && S.SIDE_RIGHT('adsApply'));
  ok('a person who has it is shown with it', had.rights.includes('adsApply'), had);
  const more = Object.assign({}, had, { sellora: had.sellora.concat('trends') });
  const rec = S.acxRecord(REC, more, '__special');
  eq('one more screen ticked and saved: it is still there, and so is everything else', [rec.adsApply, rec.tabs, rec.replTabs, rec.fgiEntry, rec.brands, rec.accessRole], [true, ['st', 'plc', 'trends'], ['fgi'], true, ['SP'], 'fgstore']);
  eq('unticked and saved: gone', S.acxRecord(REC, Object.assign({}, had, { rights: had.rights.filter(k => k !== 'adsApply') }), '__special').adsApply, false);
  const none = Object.assign({}, REC, { adsApply: undefined });
  eq('somebody without it never gets it by a save', S.acxRecord(none, S.personAccess(none), '__special').adsApply, false);
  eq('ticked for somebody new: saved as exactly true (what the page and the backend read)', S.acxRecord(null, { admin: false, sellora: ['st'], erp: [], rights: ['adsApply'] }, '__special').adsApply, true);
  const gone = S.acxRecord(REC, { admin: false, sellora: [], erp: [], rights: [] }, '');
  eq('Remove Sellora access takes it away; the ERP half stays', [gone.adsApply, gone.tabs, gone.replTabs, gone.fgiEntry], [false, [], ['fgi'], true]);
  ok('a record holding only this right is not "nothing left" (it would be deleted)', !S.acxBare(S.acxRecord(null, { admin: false, sellora: [], erp: [], rights: ['adsApply'] }, '')));
  const role = { admin: false, sellora: ['st', 'plc'], erp: [], rights: [] };
  ok('a role without it is not a match for a person with it, and the comparison names it', !S.sameAccess(had, role) && S.accessDiff(had, role).plus.some(([, k]) => k === 'adsApply'));
  eq('an admin\'s record keeps the field as it was', S.acxRecord(Object.assign({}, REC, { admin: true }), { admin: true, sellora: [], erp: [], rights: [] }, 'owneradmin').adsApply, true);
}

console.log('== 1b. the brand a person sees in Advertising (perms.brands) ==');
{
  const S = side('sellora'), E = side('erp'), had = S.personAccess(REC), set = brands => S.acxRecord(REC, Object.assign({}, had, { brands }), '__special');
  eq('a brand picked is saved, "both" is saved as none', [set(['CPC']).brands, set([]).brands], [['CPC'], []]);
  const a = Object.assign({}, set(['CPC'])), b = Object.assign({}, REC, { selloraRole: '__special' });
  delete a.brands; delete b.brands; delete b.at; delete b.by;
  ok('…and nothing else in the record changes', Object.keys(b).every(k => JSON.stringify(a[k]) === JSON.stringify(b[k])), { a, b });
  eq('a box or role change that says nothing of brands keeps the brand', S.acxRecord(REC, had, 'someRole').brands, ['SP']);
  eq('the ERP\'s side never changes it', E.acxRecord(REC, Object.assign({}, E.personAccess(REC), { brands: ['CPC'] }), 'fgstore').brands, ['SP']);
  const P = new Function('DATA', 'esc', cut(AX, 'const ACX_BRANDS', 'function wireBrand') + "\nconst acxOld = email => DATA.people.find(p => p.email === email) || null;\nreturn { acxBrandOf, acxBrandHtml };")(
    { people: [{ email: 'one@example.com', brands: ['CPC'] }, { email: 'two@example.com', brands: ['SP', 'CPC'] }, { email: 'old@example.com' }] });
  eq('the panel reads the saved brand: one, both ticked, never set', ['one@example.com', 'two@example.com', 'old@example.com'].map(email => P.acxBrandOf({ email })), ['CPC', '', '']);
  ok('…and shows it picked', /<option value="CPC" selected>/.test(P.acxBrandHtml({ email: 'one@example.com' })) && /<option value="" selected>/.test(P.acxBrandHtml({ email: 'old@example.com' })));
}

console.log('== 2. the ERP\'s side of the same file ==');
{
  const E = side('erp'), a = E.personAccess(REC);
  ok('no box for it there: it is Sellora\'s to give', !E.SIDE_RIGHT('adsApply') && E.SIDE_RIGHT('fgiEntry') && !E.SIDE_RIGHT('approve'));
  const rec = E.acxRecord(REC, Object.assign({}, a, { erp: ['fgi', 'fba'], rights: ['fgiEntry'] }), 'fgstore');
  eq('a save there keeps it, and changes only the ERP half', [rec.adsApply, rec.replTabs, rec.tabs], [true, ['fgi', 'fba'], ['st', 'plc']]);
}

(async () => {
  console.log('== 3. the old form (Save access) ==');
  {
    const SRC = read('src/app/core/settings.js'), els = {}, saved = {};
    const $ = id => els[id] || (els[id] = { value: '', checked: false, textContent: '', querySelectorAll: () => [] });
    const ctx = vm.createContext({ $, console, Object, Set, String, document: { querySelectorAll: () => [] }, ACCESS_KEEP_TABS: ['shop'], FACTORY_SECTIONS: [], BRAND_NAME: {}, db: {},
      ME: { email: 'admin@example.com', admin: true }, ACCESS_ROWS: [Object.assign({ email: 'pat@example.com', accessView: true, bdCut: true, at: 'old', by: 'someone' }, REC), { email: 'sam@example.com', tabs: ['st'] }],
      doc: (_db, ...p) => p.join('/'), serverTimestamp: () => 'now', setDoc: async (p, v) => { saved[p] = v; }, permMirror: async (e, v) => { saved['mirror ' + e] = v; },
      fillAccessForm() {}, loadAccessList() {}, saveErrWords: e => String(e && e.message || e) });
    vm.runInContext(cut(SRC, "$('accessSave').onclick = async () => {", '/* ---------- the costing fields'), ctx);
    $('accessEmail').value = 'pat@example.com';
    await $('accessSave').onclick();
    const r = saved['perms/pat@example.com'] || {};
    eq('what the form has no box for is kept: this right, the Access viewer, a board button, the roles', [r.adsApply, r.accessView, r.bdCut, r.selloraRole, r.accessRole], [true, true, true, '__special', 'fgstore']);
    eq('…who saved and when are new, the e-mail is not written into the record, an unticked box is still off', [r.by, r.at, 'email' in r, r.fgiEntry], ['admin@example.com', 'now', false, false]);
    eq('…the factory database\'s copy gets it too', (saved['mirror pat@example.com'] || {}).adsApply, true);
    $('accessEmail').value = 'sam@example.com';
    await $('accessSave').onclick();
    ok('…and nobody else gets it', saved['perms/sam@example.com'] && !('adsApply' in saved['perms/sam@example.com']), saved['perms/sam@example.com']);
  }

  console.log('== 4. the page reads it back, and names the calls ==');
  {
    const AC = read('src/app/core/access.js');
    ok('core/access.js: exactly true, or an admin', /ME\.adsApply = data\.adsApply === true;/.test(AC) && /if \(ME\.admin\) \{[^}]*ME\.adsApply = true;/.test(AC));
    const window = { fetch: () => Promise.resolve(), location: { href: 'http://localhost/' }, SELLORA_BACKEND: { routes: {} } };
    vm.runInContext(read('runtime/backend-switch.js'), vm.createContext({ window, URL, URLSearchParams, JSON, String, Object }));
    const name = b => window.SELLORA_ROUTE_KEY('POST', new URLSearchParams(''), b);
    eq('Apply and Undo go out as ads:apply and ads:undo, the names the backend checks', [name({ ads: 'apply', calls: [] }), name({ ads: 'undo', calls: [] }), name({ ads: 'other' })], ['POST ads:apply', 'POST ads:undo', 'POST unknown']);
  }
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
