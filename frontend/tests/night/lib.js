/* NIGHT CHECK, NEVER MERGED (24 Dec 2026): helpers. Everything is made up; the page runs on this machine only. */
'use strict';
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const ROOT = path.resolve(__dirname, '..', '..', '..');
const TREES = { pr: process.env.PR_TREE || ROOT, main: process.env.MAIN_TREE || path.join(ROOT, 'main') };
const OUT = path.join(ROOT, 'night-out'); fs.mkdirSync(OUT, { recursive: true });
// the harness of a tree, with a guard in its in-memory Firestore (window.__RULES(op, path) → false: refused, as the rules would)
function harness(which) {
  const f = path.join(TREES[which], 'frontend', 'tests', 'sellora-ads-harness.js');
  let s = fs.readFileSync(f, 'utf8');
  const g = "const guard = (o, p) => { window.__FB.tried = window.__FB.tried || []; if (window.__RULES && window.__RULES(o, p) === false) { window.__FB.tried.push(o + ' ' + p + ' REFUSED'); const e = new Error('Missing or insufficient permissions.'); e.code = 'permission-denied'; throw e; } };\n";
  const rep = (a, b) => { if (!s.includes(a)) throw new Error('harness changed: ' + a); s = s.replace(a, b); };
  rep('const LISTS =', g + 'const LISTS =');
  rep('export const getDoc = async ref => {', "export const getDoc = async ref => { guard('r', ref.path);");
  rep('export const getDocs = async c => {', "export const getDocs = async c => { guard('r', c.path + '/*');");
  rep('export const setDoc = async (ref, v, o) => {', "export const setDoc = async (ref, v, o) => { guard('w', ref.path);");
  rep('export const updateDoc = async (ref, v) => {', "export const updateDoc = async (ref, v) => { guard('w', ref.path);");
  // a transaction as Firestore's own: the writes go out after the function is done, and a refused one refuses the whole
  rep('export const runTransaction = async (db, fn) => fn({ get: getDoc, set: (r, v) => setDoc(r, v), update: (r, v) => setDoc(r, v, { merge: true }), delete: r => deleteDoc(r) });',
    'export const runTransaction = async (db, fn) => { const l = []; const out = await fn({ get: getDoc, set: (r, v) => { l.push(() => setDoc(r, v)); }, update: (r, v) => { l.push(() => setDoc(r, v, { merge: true })); }, delete: r => { l.push(() => deleteDoc(r)); } }); for (const f of l) await f(); return out; };');
  const t = path.join(path.dirname(f), '_night_harness.js');
  fs.writeFileSync(t, s);
  return require(t);
}
// the made-up account of the builder-links tests (77's own helper) over the guarded harness of a tree: { T, X } (X.reader(H): its readers)
function rich(which) {
  const T = harness(which), src = fs.readFileSync(path.join(ROOT, 'frontend', 'tests', 'sellora-ads-builder-links-harness.js'), 'utf8').replace("'./sellora-ads-harness.js'", "'./_night_harness.js'") + '\nmodule.exports.reader = reader; module.exports.LISTS = LISTS;';
  const t = path.join(TREES[which], 'frontend', 'tests', '_night_links.js'); fs.writeFileSync(t, src); return { T, X: require(t) };
}
const at = new Date().toISOString();
const STOCK = { 'stock/SP': { m: { 'RUN-01': 90000, 'NAP-01': 0, 'MAT-01': 4000 }, rsv: { 'NAP-01': [60, 0] }, at }, 'stock/CPC': { m: { 'CPC-NAVY-18': 50000, 'CPC-OLIVE-18': 6000 }, rsv: {}, at } };
const TGT = { 'adsSettings/SP': { fallbackTgt: 18, fallbackBe: 40 }, 'adsSettings/CPC': { fallbackTgt: 14, fallbackBe: 36 } };
// two more campaigns a brand, so that something is over, inside and under the targets
function more(CACHE) {
  for (const [b, sku, asin] of [['SP', 'RUN-01', 'B0RUNNER01'], ['CPC', 'CPC-NAVY-18', 'B0CPCNAVY1']]) {
    const G = CACHE.adGroup.d[b], E = CACHE.adEntities.d[b], S = CACHE.stSettled.d[b];
    [['x1', 'Middle', 640, 4000], ['x2', 'Low', 200, 4000], ['x3', 'High', 1640, 4000]].forEach(([k, n, sp, s]) => {
      const cid = 'c' + b + k, ag = 'a' + b + k, name = `${b} - ${n}`;
      G.rows.push({ ag, cid, a: asin, sku, s, sp, c: 700, o: 90, i: 14000, st: 'E' }); G.groups[ag] = { a: [asin] };
      [G.names, S.names, CACHE.targeting.d[b].names, CACHE.tgtSettled.d[b].names].forEach(m => { m[cid] = name; m[ag] = name; });
      E.cp[cid] = [name, 'ENABLED', 30, 'LEGACY_FOR_SALES', 0, 0, 0, 'MANUAL', '20260101']; E.ag[ag] = [cid, name, 0.75, 'ENABLED'];
      const kw = { t: n.toLowerCase() + ' word', mt: 'EXACT', ag, cid, c: 700, sp, o: 90, s };
      [...new Set([CACHE.targeting.d[b].rows, CACHE.tgtSettled.d[b].rows])].forEach(l => l.push(kw));
      E.kw.push(['k' + b + k, ag, cid, kw.t, 'EXACT', 0.9, 'ENABLED', 0]);
    });
  }
}
/* PNG (8 bit, RGB or RGBA, not interlaced) → { w, h, px } */
function png(buf) {
  let p = 8, w = 0, h = 0, ct = 0; const id = [];
  while (p < buf.length) { const n = buf.readUInt32BE(p), t = buf.toString('latin1', p + 4, p + 8), d = buf.subarray(p + 8, p + 8 + n); if (t === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); ct = d[9]; } if (t === 'IDAT') id.push(d); p += 12 + n; }
  const bpp = ct === 6 ? 4 : 3, raw = zlib.inflateSync(Buffer.concat(id)), st = w * bpp, out = Buffer.alloc(st * h);
  for (let y = 0; y < h; y++) { const f = raw[y * (st + 1)], r = y * (st + 1) + 1, o = y * st;
    for (let x = 0; x < st; x++) { const a = x >= bpp ? out[o + x - bpp] : 0, b = y ? out[o + x - st] : 0, c = x >= bpp && y ? out[o + x - st - bpp] : 0; let v = raw[r + x];
      if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1; else if (f === 4) { const q = a + b - c, pa = Math.abs(q - a), pb = Math.abs(q - b), pc = Math.abs(q - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      out[o + x] = v & 255; } }
  return { w, h, bpp, px: out };
}
// how many pixels differ, and the box they are in
function differ(a, b) {
  const A = png(a), B = png(b);
  if (A.w !== B.w || A.h !== B.h) return { n: -1, size: [A.w, A.h, B.w, B.h] };
  let n = 0, x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
  for (let i = 0; i < A.w * A.h; i++) { let d = 0; for (let k = 0; k < 3; k++) d = Math.max(d, Math.abs(A.px[i * A.bpp + k] - B.px[i * B.bpp + k])); if (d > 12) { n++; const x = i % A.w, y = (i / A.w) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } }
  return { n, box: n ? [x0, y0, x1, y1] : null };
}
/* a zip's files (what an .xlsx is) → { name: text } */
function unzip(buf) {
  const out = {}; let e = buf.length - 22; while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e--;
  if (e < 0) return null;
  let p = buf.readUInt32LE(e + 16); const n = buf.readUInt16LE(e + 10);
  for (let i = 0; i < n; i++) { const m = buf.readUInt16LE(p + 10), cs = buf.readUInt32LE(p + 20), nl = buf.readUInt16LE(p + 28), xl = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32), lo = buf.readUInt32LE(p + 42), name = buf.toString('utf8', p + 46, p + 46 + nl);
    const s = lo + 30 + buf.readUInt16LE(lo + 26) + buf.readUInt16LE(lo + 28), d = buf.subarray(s, s + cs); out[name] = (m === 8 ? zlib.inflateRawSync(d) : d).toString('utf8'); p += 46 + nl + xl + cl; }
  return out;
}
const norm = s => String(s || '').replace(/\s+/g, ' ').replace(/\b\d{1,2}:\d\d(:\d\d)?( ?[AP]M)?\b/gi, '<time>').replace(/\b(just now|\d+ (s|sec|min|h|seconds?|minutes?) ago)\b/g, '<ago>').trim();
// a picture in the log: small, for the person who reads it
const pic = async (H, name) => { const r = await H.send('Page.captureScreenshot', { format: 'jpeg', quality: 42 }), b = r.result.data; for (let i = 0; i * 3000 < b.length; i++) console.log(`@@PIC ${name} ${i} ${b.slice(i * 3000, i * 3000 + 3000)}`); };
const lines = [];
const say = (...a) => { const l = a.map(x => (typeof x === 'string' ? x : JSON.stringify(x))).join(' '); lines.push(l); console.log(l); };
const done = name => fs.writeFileSync(path.join(OUT, name + '.txt'), lines.join('\n') + '\n');
module.exports = { rich, pic, harness, STOCK, TGT, more, png, differ, unzip, norm, say, done, OUT, TREES };
