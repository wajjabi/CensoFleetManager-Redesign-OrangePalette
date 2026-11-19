import {serve} from '@hono/node-server';
import {loadConfig} from './config.js';
import {createPool, migrate} from './db.js';
import {createServices} from './services.js';
import {createApp} from './app.js';
import {startScheduler} from './scheduler.js';

const log = console;
const config = loadConfig(process.env, log);

let db;
if (config.databaseUrl) {
  db = createPool(config.databaseUrl);
} else if (config.production) {
  throw new Error('DATABASE_URL must be set when NODE_ENV=production');
} else {
  // Local development without Postgres: in-memory database (data is lost on restart).
  log.warn('[db] DATABASE_URL not set: using an in-memory pg-mem database');
  const {newDb} = await import('pg-mem').catch(() => {
    throw new Error('DATABASE_URL is not set and pg-mem is not installed (npm install --include=dev)');
  });
  const {Pool} = newDb().adapters.createPg();
  db = new Pool();
}

await migrate(db, log);
const services = createServices(config, log);
const app = createApp({db, config, services, log});
const stopScheduler = startScheduler({db, config, services, log});

const server = serve({fetch: app.fetch, port: config.port, hostname: '0.0.0.0'}, info => {
  log.info(`[server] listening on :${info.port}`);
});

const shutdown = signal => {
  log.info(`[server] ${signal} received, shutting down`);
  stopScheduler();
  server.close(() => db.end?.().finally(() => process.exit(0)));
  setTimeout(() => process.exit(0), 10_000).unref();
};
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
