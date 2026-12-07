/* Start the backend: read the settings (a bad one stops the start, naming it — never its value), listen, stop cleanly. */
import { loadConfig, describeConfig, ConfigError } from './core/config/env.ts';
import { buildServer } from './server.ts';

async function main(): Promise<void> {
  let config;
  try {
    config = loadConfig();
  } catch (e) {
    console.error(e instanceof ConfigError ? e.message : String(e));
    process.exit(1);
  }
  const app = await buildServer(config);
  app.log.info({ settings: describeConfig(config) }, 'settings read (names only)');
  if (!config.API_KEY) app.log.warn('API_KEY is not set: every GET will answer "API_KEY is not set on the backend." (as Code.gs does)');

  const stop = async (signal: string) => {
    app.log.info({ signal }, 'stopping');
    await app.close();
    process.exit(0);
  };
  process.on('SIGTERM', () => void stop('SIGTERM'));
  process.on('SIGINT', () => void stop('SIGINT'));

  await app.listen({ host: config.HOST, port: config.PORT });
}

void main();
