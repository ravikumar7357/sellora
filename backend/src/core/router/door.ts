/* THE SAME DOOR AS Pricing-API/Code.gs — GET and POST on "/" and "/exec", answered the way doGet / doPost answer.
 *
 * GET  1. API_KEY not set → "API_KEY is not set on the backend."     2. ?key wrong → "Unauthorized." (+ " (no key sent)")
 *      3. a diagnostic route while DEBUG_ROUTES ≠ 1 → "Diagnostic routes are switched off (Script Property DEBUG_ROUTES)."
 *      4. the route (route-key.ts) → its handler, or 501 { ok:false, error:"not ported yet" }
 * POST 1. body not JSON → "Body was not JSON." (JSON that is not an object is taken as Code.gs takes it: a number or a
 *      string has no key → "Unauthorized."; null → the same TypeError text Apps Script answers)   2. ?creator=order → its
 *      handler or 501, before any key (Creator Setu has its own key in the body)   3. WRITE_KEY (else API_KEY) not set /
 *      wrong → as Code.gs   4. writerOf(idToken): logged as Code.gs logs it ("POST <action> by <email>");
 *      REQUIRE_SIGNIN = 1 refuses a write with no signed-in person   5. idToken removed from the body   6. the route →
 *      handler, "Unknown POST action." or 501.
 * A ROUTE THAT NEEDS A RIGHT OF ITS OWN ("Apply at Amazon": core/auth/route-rights.ts) is refused to anyone without it, before
 * the route is even looked for, GET or POST.
 * AUTH_PROVIDER=none (a PC only, docs/providers.md): every POST is refused first, with SAVING_OFF; GETs are unchanged.
 * Like Code.gs every answer is HTTP 200 with ok:true/false — except 501 for a route not ported yet. A handler that throws
 * answers { ok:false, error } cut to 300 characters (GET) / 400 (POST), as Code.gs does.
 * A GET route marked `etag` (a cache read) answers with an ETag, and 304 Not Modified when the browser has that answer
 * already (core/http/fast.ts). */
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Config } from '../config/env.ts';
import type { Writer } from '../auth/writer-of.ts';
import { NOT_PORTED_BODY, errorBody, statusOf } from '../lib/errors.ts';
import { isPrepared, prepared, sendWithEtag } from '../http/fast.ts';
import { SAVING_OFF } from '../auth/who-is.ts';
import { rightRefusal } from '../auth/route-rights.ts';
import { hideSecrets } from '../lib/logger.ts';
import type { Registry } from './registry.ts';
import type { Services } from '../services.ts';
import { askedBy } from '../amazon/calls.ts';
import { DEBUG_ROUTES, routeKeyGet, routeKeyPost, type Query } from './route-key.ts';

export interface DoorDeps {
  config: Config;
  registry: Registry;
  writerOf: (idToken: unknown) => Promise<Writer>;
  services: Services;
}

const PATHS = ['/', '/exec'];

function flatQuery(q: unknown): Query {
  const out: Query = {};
  for (const [k, v] of Object.entries((q ?? {}) as Record<string, unknown>)) out[k] = Array.isArray(v) ? String(v[0] ?? '') : v == null ? undefined : String(v);
  return out;
}

export async function door(app: FastifyInstance, deps: DoorDeps): Promise<void> {
  const { config, registry, services } = deps;

  /* Code.gs's POSTs arrive as text/plain (no CORS preflight); application/json is taken too. Both are read as text.
   * 16 MB, as server.ts: a 10 MB picture for limg:upload is ≈ 13.4 MB of base64. */
  app.addContentTypeParser(['text/plain', 'application/json'], { parseAs: 'string', bodyLimit: 16 * 1024 * 1024 },
    (_req, body, done) => done(null, body));

  const answer = async (reply: FastifyReply, route: string, who: Writer | null, run: () => Promise<unknown>, max: number, req?: FastifyRequest) => {
    reply.header('x-sellora-route', route);
    const no = await rightRefusal(route, who, services.rights);
    if (no) return reply.code(200).send({ ok: false, error: no });
    const h = registry.find(route);
    if (!h) return reply.code(501).send(NOT_PORTED_BODY);
    try {
      const out = await askedBy('route:' + route, run);   // its Amazon calls are noted under its name
      if (req && (isPrepared(out) || h.etag)) return sendWithEtag(req, reply, isPrepared(out) ? out : prepared(JSON.stringify(out)));
      return reply.code(200).send(out);
    } catch (err) {
      const status = statusOf(err);
      return reply.code(status === 501 ? 501 : 200).send(errorBody(err, max));
    }
  };

  const onGet = async (req: FastifyRequest, reply: FastifyReply) => {
    const q = flatQuery(req.query);
    if (!config.API_KEY) return reply.send({ ok: false, error: 'API_KEY is not set on the backend.' });
    const sent = String(q.key ?? '').trim();
    if (sent !== config.API_KEY) return reply.send({ ok: false, error: 'Unauthorized.' + (sent ? '' : ' (no key sent)') });
    const route = routeKeyGet(q);
    if ((DEBUG_ROUTES as readonly string[]).includes(route) && config.DEBUG_ROUTES !== '1')
      return reply.send({ ok: false, error: 'Diagnostic routes are switched off (Script Property DEBUG_ROUTES).' });
    return answer(reply, route, null, () => registry.find(route)!.handle({ route, query: q, body: {}, who: null, config, log: req.log, services }), 300, req);
  };

  const onPost = async (req: FastifyRequest, reply: FastifyReply) => {
    if (config.AUTH_PROVIDER === 'none') return reply.send({ ok: false, error: SAVING_OFF });
    const q = flatQuery(req.query);
    let parsed: unknown;
    try {
      parsed = JSON.parse(typeof req.body === 'string' && req.body ? req.body : '{}');
    } catch {
      return reply.send({ ok: false, error: 'Body was not JSON.' });
    }
    /* Code.gs reads p.key straight away: null throws (its catch answers the TypeError's text, cut to 400), and a number,
     * a string or an array simply has no key. */
    if (parsed === null) return reply.send({ ok: false, error: "Cannot read properties of null (reading 'key')" });
    const body: Record<string, unknown> = typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Record<string, unknown> : {};
    if (q.creator === 'order' && !q.route) {
      const route = 'POST ?creator=order';
      return answer(reply, route, null, () => registry.find(route)!.handle({ route, query: q, body, who: null, config, log: req.log, services }), 400);
    }
    const wkey = config.WRITE_KEY ?? config.API_KEY;
    if (!wkey) return reply.send({ ok: false, error: 'WRITE_KEY / API_KEY is not set on the backend.' });
    if (String(body.key ?? '').trim() !== wkey) return reply.send({ ok: false, error: 'Unauthorized.' });
    const who = await deps.writerOf(body.idToken);
    const route = routeKeyPost(q, body);
    /* Code.gs: console.log('POST ' + act + ' by ' + (who.email || '(no signed-in person: ' + who.why + ')')) */
    req.log.info({ route }, 'POST ' + route.replace(/^POST /, '') + ' by ' + (who.email || '(no signed-in person: ' + who.why + ')'));
    if (!who.email && config.REQUIRE_SIGNIN === '1')
      return reply.send({ ok: false, error: 'Sign in again before saving — the backend could not confirm who you are (' + who.why + ').' });
    delete body.idToken;
    if (route === 'POST unknown') return reply.send({ ok: false, error: 'Unknown POST action.' });
    return answer(reply, route, who, () => registry.find(route)!.handle({ route, query: q, body, who, config, log: req.log, services }), 400);
  };

  for (const p of PATHS) {
    app.get(p, onGet);
    app.post(p, onPost);
  }

  /* A handler's own logs go through hideSecrets; this makes sure a thrown error's details never carry a key either. */
  app.setErrorHandler((e, req, reply) => {
    const err = e instanceof Error ? e : new Error(String(e));
    req.log.error({ err: hideSecrets({ message: err.message, code: (err as { code?: string }).code }) }, 'request failed');
    const status = (err as { statusCode?: number }).statusCode;
    reply.code(status && status >= 400 && status < 500 ? status : 500).send(errorBody(err));
  });
}
