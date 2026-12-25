// TEMPORARY, never merged. node compare.cjs a.json b.json : pictures (pixel by pixel) and styles.
const fs = require('fs'), zlib = require('zlib');
const png = f => { const b = fs.readFileSync(f); let i = 8, w, h, ch, d = []; while (i < b.length) { const n = b.readUInt32BE(i), t = b.toString('latin1', i + 4, i + 8), x = b.subarray(i + 8, i + 8 + n); if (t === 'IHDR') { w = x.readUInt32BE(0); h = x.readUInt32BE(4); ch = x[9] === 6 ? 4 : 3; } if (t === 'IDAT') d.push(x); i += 12 + n; }
  const r = zlib.inflateSync(Buffer.concat(d)), L = w * ch, o = Buffer.alloc(L * h); for (let y = 0; y < h; y++) { const f = r[y * (L + 1)]; for (let k = 0; k < L; k++) { const v = r[y * (L + 1) + 1 + k], a = k >= ch ? o[y * L + k - ch] : 0, u = y ? o[(y - 1) * L + k] : 0, c = y && k >= ch ? o[(y - 1) * L + k - ch] : 0; let p = 0; if (f === 1) p = a; else if (f === 2) p = u; else if (f === 3) p = (a + u) >> 1; else if (f === 4) { const q = a + u - c, A = Math.abs(q - a), B = Math.abs(q - u), C = Math.abs(q - c); p = A <= B && A <= C ? a : B <= C ? u : c; } o[y * L + k] = (v + p) & 255; } } return { w, h, ch, o }; };
const [A, B] = process.argv.slice(2, 4).map(f => JSON.parse(fs.readFileSync(f, 'utf8')));
const x_none = w => w === '[1000000000,1000000000 to -1,-1]';
let same = 0, differ = 0, els = 0;
for (const k of Object.keys(A.res)) {
  const a = A.res[k], b = B.res[k]; if (!b) { console.log('RESULT MISSING', k); differ++; continue; }
  let px = 0, where = ''; if (a.png !== b.png) { const p = png(a.f), q = png(b.f); if (p.w !== q.w || p.h !== q.h) px = `size ${p.w}x${p.h} / ${q.w}x${q.h}`; else { let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1; for (let y = 0; y < p.h; y++) for (let x = p.w > 1200 ? 258 : p.w >= 1100 ? 100 : 0; x < p.w; x++) { const i = (y * p.w + x) * p.ch; if (p.o[i] !== q.o[i] || p.o[i + 1] !== q.o[i + 1] || p.o[i + 2] !== q.o[i + 2]) { px++; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } } where = `[${x0},${y0} to ${x1},${y1}]`; } }
  const d = []; for (let i = 0; i < Math.max(a.fp.length, b.fp.length); i++) if (a.fp[i] !== b.fp[i]) d.push([a.fp[i], b.fp[i]]);
  els += a.fp.length;
  const pr = a.first.filter((x, i) => x !== b.first[i]).slice(0, 4).map((x) => x.slice(0, 160) + ' <> ' + (b.first.find(y => y.split(':')[0] === x.split(':')[0]) || '').slice(0, 160));
  if (px && x_none(where)) px = 0;
  if (px || d.length) { differ++; if (differ < 5 || px) console.log(`RESULT DIFFERS ${k}: ${px} pixels ${where}, ${d.length} of ${a.fp.length} elements`, JSON.stringify(d.slice(0, 1)).slice(0, 260), 'FIRST', JSON.stringify(pr).slice(0, 700)); } else same++;
}
console.log(`RESULT ${process.argv[4]}: ${same} the same, ${differ} differ, ${els} elements compared; bar ${[...new Set(Object.values(B.note))].join(' ')}; errors ${A.errs.length} ${B.errs.length} ${B.errs.slice(0, 2).join(' ')}`);
