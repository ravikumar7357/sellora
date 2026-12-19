/* The HTTP server: GET /health, CORS for the Sellora pages, and the same door as Code.gs (core/router/door.ts).
 * Live updates: GET /events, /changes, /version (core/live/routes.ts). Fast answers on every request: compression,
 * ETag + 304 on cache reads, one timing line per request (core/http/fast.ts).
 * buildServer() makes it without listening and without starting any timer, so the tests drive it with app.inject().
 * Timers are started by index.ts only, and only when TIMERS = 1. */
import Fastify, { type FastifyInstance } from 'fastify';
import type { Config } from './core/config/env.ts';
import { corsOrigins, fillMode, providers, switches } from './core/config/env.ts';
import { createServices, type Services } from './core/services.ts';
import { coreRoutes } from './core/routes.ts';
import type { Writer } from './core/auth/writer-of.ts';
import { door } from './core/router/door.ts';
import { Registry } from './core/router/registry.ts';
import { loggerOptions } from './core/lib/logger.ts';
import { MODULES, allRoutes } from './modules/index.ts';
import { fastAnswers } from './core/http/fast.ts';
import { liveRoutes } from './core/live/routes.ts';
import { VERSION, type BuildInfo } from './core/live/version.ts';

export { VERSION };

export interface ServerDeps {
  registry?: Registry;
  /** Tests: a stand-in sign-in check. Otherwise services.whoIs (AUTH_PROVIDER). */
  writerOf?: (idToken: unknown) => Promise<Writer>;
  dbConfigured?: boolean;
  services?: Services;
  /** Tests: where log lines go (JSON lines), even when LOG_LEVEL is silent. */
  logStream?: { write(line: string): void };
  /** Tests: a quicker heartbeat on /events, a fixed /version. */
  heartbeatMs?: number;
  build?: () => BuildInfo;
}

export async function buildServer(config: Config, deps: ServerDeps = {}): Promise<FastifyInstance> {
  const app = Fastify({
    logger: deps.logStream ? { ...loggerOptions(config.LOG_LEVEL === 'silent' ? 'info' : config.LOG_LEVEL), stream: deps.logStream }
      : config.LOG_LEVEL === 'silent' ? false : loggerOptions(config.LOG_LEVEL),
    /* one timing line per request instead (core/http/fast.ts) */
    disableRequestLogging: true,
    trustProxy: true,
    /* 16 MB: limg:upload sends a picture of up to 10 MB as base64 text (≈ 13.4 MB) in one POST. Caddy (batch 0) must
     * let a body this big through too. The door's text parser (core/router/door.ts) has the same limit. */
    bodyLimit: 16 * 1024 * 1024,
  });
  const registry = deps.registry ?? new Registry([...coreRoutes, ...allRoutes()]);
  const services = deps.services ?? createServices(config, { logger: app.log });
  const writerOf = deps.writerOf ?? services.whoIs;

  /* CORS: the pages call from their own address. Only the origins in CORS_ORIGINS get an answer they can read ("*" = any). */
  const origins = corsOrigins(config);
  app.addHook('onRequest', async (req, reply) => {
    const origin = req.headers.origin;
    if (origin && (origins.includes('*') || origins.includes(origin))) {
      reply.header('access-control-allow-origin', origins.includes('*') ? '*' : origin);
      reply.header('vary', 'Origin');
      reply.header('access-control-expose-headers', 'x-sellora-route, etag');
    }
  });
  app.options('/*', async (req, reply) => {
    reply.header('access-control-allow-methods', 'GET, POST, OPTIONS');
    reply.header('access-control-allow-headers', String(req.headers['access-control-request-headers'] ?? 'content-type'));
    reply.header('access-control-max-age', '600');
    return reply.code(204).send();
  });

  app.get('/health', async () => ({
    ok: true,
    service: 'sellora-backend',
    version: VERSION,
    uptimeSec: Math.round(process.uptime()),
    routesPorted: registry.size,
    modules: MODULES.map(m => m.name),
    database: config.DATA_PROVIDER === 'memory' ? 'memory (DATA_PROVIDER=memory: nothing is kept after a restart)'
      : (deps.dbConfigured ?? Boolean(config.SUPABASE_URL && config.SUPABASE_SERVICE_KEY)) ? 'configured' : 'not configured',
    providers: providers(config),
    switches: switches(config),
    /* FILL_FROM_AMAZON (core/jobs/fill.ts): '1' = with TIMERS = 1 the jobs fill every cache from Amazon; else the kill switch */
    fill: fillMode(config),
    /* per part, the setting NAMES that are not set (never a value) */
    missing: services.missing,
  }));

  fastAnswers(app);
  await app.register(liveRoutes, {
    config, hub: services.live, writerOf,
    ...(deps.heartbeatMs ? { heartbeatMs: deps.heartbeatMs } : {}), ...(deps.build ? { build: deps.build } : {}),
  });
  await app.register(door, { config, registry, writerOf, services });
  return app;
}
