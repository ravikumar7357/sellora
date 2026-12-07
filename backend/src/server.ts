/* The HTTP server: GET /health, CORS for the Sellora pages, and the same door as Code.gs (core/router/door.ts).
 * buildServer() makes it without listening and without starting any timer, so the tests drive it with app.inject().
 * Timers are started by index.ts only, and only when TIMERS = 1. */
import Fastify, { type FastifyInstance } from 'fastify';
import type { Config } from './core/config/env.ts';
import { corsOrigins, switches } from './core/config/env.ts';
import { createServices, type Services } from './core/services.ts';
import { coreRoutes } from './core/routes.ts';
import { createWriterOf, type Writer } from './core/auth/writer-of.ts';
import { door } from './core/router/door.ts';
import { Registry } from './core/router/registry.ts';
import { loggerOptions } from './core/lib/logger.ts';
import { MODULES, allRoutes } from './modules/index.ts';

export const VERSION = '0.2.0-stepB';

export interface ServerDeps {
  registry?: Registry;
  writerOf?: (idToken: unknown) => Promise<Writer>;
  dbConfigured?: boolean;
  services?: Services;
}

export async function buildServer(config: Config, deps: ServerDeps = {}): Promise<FastifyInstance> {
  const app = Fastify({
    logger: config.LOG_LEVEL === 'silent' ? false : loggerOptions(config.LOG_LEVEL),
    trustProxy: true,
    bodyLimit: 10 * 1024 * 1024,
  });
  const registry = deps.registry ?? new Registry([...coreRoutes, ...allRoutes()]);
  const services = deps.services ?? createServices(config, { logger: app.log });
  const writerOf = deps.writerOf ?? createWriterOf({
    webKey: config.FIREBASE_WEB_KEY,
    projectId: config.FIREBASE_PROJECT_ID,
    alwaysAllow: (config.AUTH_ALWAYS_ALLOW ?? '').split(','),
  });

  /* CORS: the pages call from their own address. Only the origins in CORS_ORIGINS get an answer they can read ("*" = any). */
  const origins = corsOrigins(config);
  app.addHook('onRequest', async (req, reply) => {
    const origin = req.headers.origin;
    if (origin && (origins.includes('*') || origins.includes(origin))) {
      reply.header('access-control-allow-origin', origins.includes('*') ? '*' : origin);
      reply.header('vary', 'Origin');
      reply.header('access-control-expose-headers', 'x-sellora-route');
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
    database: (deps.dbConfigured ?? Boolean(config.SUPABASE_URL && config.SUPABASE_SERVICE_KEY)) ? 'configured' : 'not configured',
    switches: switches(config),
    /* per part, the setting NAMES that are not set (never a value) */
    missing: services.missing,
  }));

  await app.register(door, { config, registry, writerOf, services });
  return app;
}
