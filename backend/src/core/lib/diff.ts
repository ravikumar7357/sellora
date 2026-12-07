/* Compare two JSON answers (Apps Script's and the new backend's) for tools/parity.ts and the golden-file tests.
 * Pure: no I/O. Numbers may differ by `tolerance` (relative), and fields named in `ignore` (at any depth) are skipped —
 * for things that change on every call, like a timestamp. */

export interface Difference { path: string; a: unknown; b: unknown; why: 'missing in new' | 'extra in new' | 'type' | 'value' | 'length' }
export interface DiffOptions { ignore?: string[]; tolerance?: number; max?: number }

const kind = (v: unknown) => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v);

export function diffJson(a: unknown, b: unknown, opts: DiffOptions = {}): Difference[] {
  const ignore = new Set(opts.ignore ?? []), tol = opts.tolerance ?? 0, max = opts.max ?? 200;
  const out: Difference[] = [];
  const walk = (x: unknown, y: unknown, path: string): void => {
    if (out.length >= max) return;
    const kx = kind(x), ky = kind(y);
    if (kx !== ky) { out.push({ path, a: x, b: y, why: 'type' }); return; }
    if (kx === 'array') {
      const ax = x as unknown[], ay = y as unknown[];
      if (ax.length !== ay.length) out.push({ path: path + '.length', a: ax.length, b: ay.length, why: 'length' });
      for (let i = 0; i < Math.min(ax.length, ay.length); i++) walk(ax[i], ay[i], `${path}[${i}]`);
      return;
    }
    if (kx === 'object') {
      const ox = x as Record<string, unknown>, oy = y as Record<string, unknown>;
      for (const k of Object.keys(ox)) {
        if (ignore.has(k)) continue;
        if (!(k in oy)) out.push({ path: `${path}.${k}`, a: ox[k], b: undefined, why: 'missing in new' });
        else walk(ox[k], oy[k], `${path}.${k}`);
      }
      for (const k of Object.keys(oy)) if (!ignore.has(k) && !(k in ox)) out.push({ path: `${path}.${k}`, a: undefined, b: oy[k], why: 'extra in new' });
      return;
    }
    if (kx === 'number' && tol > 0) {
      const nx = x as number, ny = y as number;
      if (Math.abs(nx - ny) <= tol * Math.max(1, Math.abs(nx), Math.abs(ny))) return;
    }
    if (x !== y) out.push({ path, a: x, b: y, why: 'value' });
  };
  walk(a, b, '$');
  return out;
}

const short = (v: unknown) => { const s = JSON.stringify(v); return s === undefined ? 'undefined' : s.length > 80 ? s.slice(0, 77) + '...' : s; };

export function describe(diffs: Difference[]): string {
  return diffs.map(d => `  ${d.path}: ${d.why} — Apps Script ${short(d.a)} · new ${short(d.b)}`).join('\n');
}
