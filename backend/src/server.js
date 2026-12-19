import http from 'node:http';
import { env } from './config/env.js';
import { connectDB, disconnectDB } from './config/db.js';
import { connectRedis, disconnectRedis } from './config/redis.js';
import { createApp } from './app.js';
import { startEodCatchUp, startMarketJobs, stopMarketJobs } from './jobs/marketJobs.js';
import { closeSockets, initSockets } from './sockets/index.js';
import { logger } from './utils/logger.js';

async function main() {
  await connectDB(env.MONGODB_URI, { dnsServers: env.DNS_SERVERS, maxPoolSize: env.MONGO_POOL });
  await connectRedis();

  const app = createApp();
  const server = http.createServer(app);
  initSockets(server);
  server.listen(env.PORT, () => logger.info(`ECONEX API listening on :${env.PORT} (${env.NODE_ENV})`));
  await startMarketJobs();
  startEodCatchUp();

  const shutdown = async (signal) => {
    logger.info(`${signal} received, shutting down`);
    await stopMarketJobs().catch(() => {});
    await closeSockets();
    server.close(async () => {
      await Promise.all([disconnectDB(), disconnectRedis()]);
      process.exit(0);
    });
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main().catch((err) => {
  logger.error('Failed to start server', { message: err.message });
  process.exit(1);
});
