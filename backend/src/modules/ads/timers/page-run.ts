/* THE PAGE'S OWN CODE, RUN IN A PROCESS OF ITS OWN (24 Dec 2026, Vishesh: the lists made every night, today.ts).
 *
 * frontend/scripts/night-run.js loads the page's files without a screen and works out Today's list and the Campaign builder's ready words with
 * them, so the server never has rules of its own. This starts it and hands it what it asks for.
 *   A PROCESS OF ITS OWN, so the sums (some seconds) never hold up an answer of this backend, and a fault or too much memory ends that process
 *   and not this one. It gets less of the processor than this one, a limit of its own on memory, and is the first to go when the machine is short of it.
 *   NOTHING SECRET goes into it: an empty environment (its time zone alone), no address, no key. It may read the page's files and
 *   nothing else on the disk, write nowhere and start nothing (Node's --permission). It asks for things by name over the line between the
 *   two, one at a time; `answer` decides.
 * The same for last night's figures in the weekly store (25 Dec 2026, week-save.ts): runWeekly.
 * No import from outside Node here: frontend/tests/ads-night-test.js runs this very file too. */
import { fork } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { setPriority } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const PAGE_RUN_MS = 4 * 60_000;
export const PAGE_HEAP_MB = 400;
const HERE = dirname(fileURLToPath(import.meta.url));

/** Where the page's files are: /app/page in the image (backend/Dockerfile), frontend/ beside backend/ in the repository; null when they are in neither. */
export function pageDir(): string | null {
  return [join(HERE, '..', '..', '..', '..', 'page'), join(HERE, '..', '..', '..', '..', '..', 'frontend')]
    .find(d => existsSync(join(d, 'scripts', 'night-run.js')) && existsSync(join(d, 'src', 'app', 'ORDER'))) ?? null;
}
const VERSION = new Map<string, string>();
/** The version of the page's code there (frontend/scripts/night-version.js), read once: the files of an image never change. */
export function pageVersion(dir: string): string {
  let v = VERSION.get(dir);
  if (!v) VERSION.set(dir, v = (createRequire(import.meta.url)(join(dir, 'scripts', 'night-version.js')) as { nightVersion(front: string): string }).nightVersion(dir));
  return v;
}

export type PageAsk = 'cache' | 'stock' | 'doc' | 'list';
/** What it answers: the thing's JSON as text, null = there is none. Throwing ends the run: a list with a piece missing is not made. */
export type PageAnswer = (what: PageAsk, name: string) => Promise<string | null>;
/** One of the two caches as it is made (frontend/src/app/ads/night-list.js says what is in it). */
export interface PageList { v: string; when: number; at: string; tg: string; b: Record<string, Record<string, unknown>> }
interface RunFigures { v: string; asked: string[]; ms: number; rss: number; chars: number }
export interface PageRun extends RunFigures { today: PageList; words: PageList }
/** Last night folded into the weekly store (frontend/scripts/night-weekly.js): the documents to save, meta null when there is nothing newer; from: the
 *  stamp of each report that went in; was, n: the products before and after. */
export interface WeeklyRun extends RunFigures { from: Record<string, string>; was: number; n: number; meta: Record<string, unknown> | null; parts: Record<string, unknown>[] }

interface RunOpts { dir: string; answer: PageAnswer; tz?: string; timeoutMs?: number; heapMb?: number }
export const runPage = (o: RunOpts): Promise<PageRun> => inTurn(() => run<PageRun>(o, []));
export const runWeekly = (o: RunOpts): Promise<WeeklyRun> => inTurn(() => run<WeeklyRun>(o, ['weekly']));
/** One of these processes at a time: two of them at once, on the same ten-minute mark, could need more memory than the container has. */
let last: Promise<unknown> = Promise.resolve();
function inTurn<T>(start: () => Promise<T>): Promise<T> {
  const mine = last.then(start);
  last = mine.catch(() => undefined);
  return mine;
}

function run<T extends RunFigures>(o: RunOpts, args: string[]): Promise<T> {
  return new Promise((resolve, reject) => {
    const child = fork(join(o.dir, 'scripts', 'night-run.js'), args, {
      cwd: o.dir, env: { TZ: o.tz ?? 'Asia/Kolkata' }, serialization: 'advanced', stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
      execArgv: ['--max-old-space-size=' + (o.heapMb ?? PAGE_HEAP_MB), '--permission', '--allow-fs-read=' + join(o.dir, '*')],
    });
    let over = false, chars = 0, said = '', line = Promise.resolve();
    const end = (f: () => void) => { if (over) return; over = true; clearTimeout(timer); child.kill('SIGKILL'); f(); };
    const fail = (why: string) => end(() => reject(new Error(why)));
    const timer = setTimeout(() => fail('not finished after ' + Math.round((o.timeoutMs ?? PAGE_RUN_MS) / 1000) + ' seconds'), o.timeoutMs ?? PAGE_RUN_MS);
    if (child.pid) {
      try { setPriority(child.pid, 10); } catch { /* as it is */ }
      try { writeFileSync('/proc/' + child.pid + '/oom_score_adj', '900'); } catch { /* not Linux, or not allowed */ }
    }
    child.stderr?.on('data', (b: Buffer) => { said = (said + b.toString('utf8')).slice(-2000); });
    child.on('error', e => fail('could not start: ' + e.message));
    // (SIGKILL that is not ours, which has said its reason by then: the machine or its container ran out of memory, and this process is the first to go)
    child.on('exit', (code, sig) => fail(/heap out of memory|heap limit/i.test(said) ? 'it needed more memory than its limit'
      : sig === 'SIGKILL' ? 'the server ended it, most likely because it was short of memory (SIGKILL)' : 'ended early (' + (sig ?? code) + ')' + (said.trim() ? ': ' + said.trim().split('\n').slice(-1)[0]!.slice(0, 200) : '')));
    child.on('message', raw => {
      const m = raw as { ask?: number; what?: PageAsk; name?: string; done?: Omit<T, 'chars'>; failed?: string };
      if (m.done) { const r = m.done; end(() => resolve({ ...r, chars } as T)); return; }
      if (m.failed != null) { fail(m.failed); return; }
      if (typeof m.ask !== 'number') return;
      const to = m.ask;
      line = line.then(async () => {                       // one at a time: never two big reports in memory at once
        if (over) return;
        let back: { to: number; text?: string | null; err?: string };
        try { back = { to, text: await o.answer(m.what!, String(m.name)) }; chars += back.text?.length ?? 0; } catch (e) { back = { to, err: String(e instanceof Error ? e.message : e).slice(0, 300) }; }
        if (!over) child.send(back, () => undefined);
      });
    });
  });
}
