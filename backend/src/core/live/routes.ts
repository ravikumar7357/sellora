/* LIVE UPDATES — the three routes the page will use after the freeze (docs/live-updates.md).
 *
 *   GET /events?key=&idToken=[&since=]   Server-Sent Events. One connection per open page. Sends only "this changed":
 *        data: {"topic":"cache:daily","brand":null,"at":"2026-12-07T10:00:00.000Z"}   (id: the same `at`)
 *        event: heartbeat   every 25 s, data {"at"}: keeps proxies from closing a quiet connection, lets the page see
 *                           a dead one
 *        event: reset       the page was away longer than the changes are kept (7 days), or missed too many: reload all
 *        retry: 3000        the browser reconnects 3 s after a drop, sending Last-Event-ID; the changes since then are
 *                           sent first, so nothing is missed (a change may come twice — harmless, never missing).
 *   GET /changes?key=&idToken=&since=<ISO time | ms>   the topics that changed at or after `since`, one line per topic
 *        and brand (the latest), oldest first: { ok, since, now, complete, changes: [{ topic, brand, at }] }.
 *        complete = false → too old or too many: reload everything. Next time ask with since = this answer's `now`.
 *   GET /version   { ok, version, commit, builtAt, startedAt } — no key: nothing private in it (like /health).
 *
 * THE SAME DOOR AS Code.gs: the read key (API_KEY) always; the signed-in person's Firebase ID token is checked as Code.gs
 * checks a POST's (writerOf), and a missing person is refused when REQUIRE_SIGNIN = 1. A browser's EventSource cannot send
 * headers, so both come as query values: the logs keep their NAMES only (core/lib/logger.ts safeUrl), never a value.
 * Refusals answer like the door: HTTP 200 { ok: false, error } — an EventSource then stops (it is not an event stream). */
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Config } from '../config/env.ts';
import type { Writer } from '../auth/writer-of.ts';
import { safeUrl } from '../lib/logger.ts';
import { KEEP_MS, type Change, type ChangeHub } from './changes.ts';
import { buildInfo, type BuildInfo } from './version.ts';

export interface LiveDeps {
  config: Config;
  hub: ChangeHub;
  writerOf: (idToken: unknown) => Promise<Writer>;
  /** Default 25 s. */
  heartbeatMs?: number;
  build?: () => BuildInfo;
  now?: () => Date;
}

/** How many stored changes one catch-up reads at most. */
export const CATCH_UP_MAX = 5000;

type Q = Record<string, string | undefined>;
const flat = (q: unknown): Q => Object.fromEntries(Object.entries((q ?? {}) as Record<string, unknown>)
  .map(([k, v]) => [k, Array.isArray(v) ? String(v[0] ?? '') : v == null ? undefined : String(v)]));

/** An ISO time or milliseconds since 1970 → a Date; anything else → null. */
export function parseSince(v: string | undefined): Date | null {
  const s = String(v ?? '').trim();
  if (!s) return null;
  const t = /^\d{10,}$/.test(s) ? Number(s) : Date.parse(s);
  return isNaN(t) ? null : new Date(t);
}

const wire = (c: Change) => ({ topic: c.topic, brand: c.brand, at: c.at });

export async function liveRoutes(app: FastifyInstance, deps: LiveDeps): Promise<void> {
  const { config, hub } = deps;
  const now = deps.now ?? (() => hub.now());
  const heartbeatMs = deps.heartbeatMs ?? 25_000;
  const build = deps.build ?? (() => buildInfo(config));
  const open = new Set<() => void>();

  /* app.close() would wait for every open stream: end them first. */
  app.addHook('preClose', async () => { for (const end of [...open]) end(); });

  const letIn = async (q: Q): Promise<{ error: string } | { who: Writer }> => {
    if (!config.API_KEY) return { error: 'API_KEY is not set on the backend.' };
    const sent = String(q.key ?? '').trim();
    if (sent !== config.API_KEY) return { error: 'Unauthorized.' + (sent ? '' : ' (no key sent)') };
    const who = await deps.writerOf(q.idToken);
    if (!who.email && config.REQUIRE_SIGNIN === '1')
      return { error: 'Sign in again — the backend could not confirm who you are (' + who.why + ').' };
    return { who };
  };

  /** The changes since `since`, and whether that is all of them. */
  const catchUp = async (since: Date): Promise<{ rows: Change[]; complete: boolean }> => {
    const rows = await hub.since(since, CATCH_UP_MAX);
    return { rows, complete: since.getTime() >= now().getTime() - KEEP_MS && rows.length < CATCH_UP_MAX };
  };

  app.get('/version', async (_req, reply) => {
    reply.header('cache-control', 'no-store').header('x-sellora-route', 'version');
    return { ok: true, ...build() };
  });

  app.get('/changes', async (req, reply) => {
    reply.header('cache-control', 'no-store').header('x-sellora-route', 'changes');
    const q = flat(req.query);
    const gate = await letIn(q);
    if ('error' in gate) return { ok: false, error: gate.error };
    const since = parseSince(q.since);
    if (!since) return { ok: false, error: 'since is missing or not a time (an ISO time, or milliseconds since 1970).' };
    const at = now();
    let got;
    try { got = await catchUp(since); } catch (e) { return { ok: false, error: String(e instanceof Error ? e.message : e).slice(0, 300) }; }
    const latest = new Map<string, Change>();
    for (const c of got.rows) { const k = c.topic + ' ' + (c.brand ?? ''); latest.delete(k); latest.set(k, c); }
    const changes = [...latest.values()].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0)).map(wire);
    return { ok: true, since: since.toISOString(), now: at.toISOString(), complete: got.complete, changes };
  });

  app.get('/events', async (req: FastifyRequest, reply) => {
    reply.header('x-sellora-route', 'events');
    const q = flat(req.query);
    const gate = await letIn(q);
    if ('error' in gate) return reply.header('cache-control', 'no-store').send({ ok: false, error: gate.error });

    const lastId = req.headers['last-event-id'];
    const since = parseSince(Array.isArray(lastId) ? lastId[0] : lastId) ?? parseSince(q.since);
    reply.hijack();
    const res = reply.raw;
    const headers: Record<string, string> = {};
    for (const [k, v] of Object.entries(reply.getHeaders())) if (v !== undefined) headers[k] = String(v);
    res.writeHead(200, {
      ...headers,
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      'x-accel-buffering': 'no',
    });
    const opened = Date.now();
    let sent = 0, ended = false, replaying = since !== null;
    const pending: Change[] = [];
    const write = (text: string) => { if (!ended && !res.destroyed && !res.writableEnded) res.write(text); };
    const send = (c: Change) => { sent++; write(`id: ${c.at}\ndata: ${JSON.stringify(wire(c))}\n\n`); };
    write('retry: 3000\n\n');

    const unsubscribe = hub.subscribe(c => { if (replaying) pending.push(c); else send(c); });
    const beat = setInterval(() => write(`event: heartbeat\ndata: ${JSON.stringify({ at: now().toISOString() })}\n\n`), heartbeatMs);
    const end = () => {
      if (ended) return;
      ended = true;
      clearInterval(beat);
      unsubscribe();
      open.delete(end);
      if (!res.writableEnded) res.end();
      req.log.info({ url: safeUrl(req.url), ms: Date.now() - opened, sent }, 'live connection closed');
    };
    open.add(end);
    req.raw.on('close', end);
    req.log.info({ url: safeUrl(req.url), who: gate.who.email ?? '(no signed-in person: ' + gate.who.why + ')', catchUp: since !== null }, 'live connection opened');

    if (since) {
      const done = new Set<string>();
      try {
        const got = await catchUp(since);
        if (!got.complete) write(`event: reset\ndata: ${JSON.stringify({ at: now().toISOString() })}\n\n`);
        else for (const c of got.rows) { done.add(c.id ?? c.at + c.topic); send(c); }
      } catch {
        write(`event: reset\ndata: ${JSON.stringify({ at: now().toISOString() })}\n\n`);
      }
      replaying = false;
      for (const c of pending.splice(0)) if (!done.has(c.id ?? c.at + c.topic)) send(c);
    }
  });
}
