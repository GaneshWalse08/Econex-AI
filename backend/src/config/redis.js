import Redis from 'ioredis';
import { env } from './env.js';
import { logger } from '../utils/logger.js';

let client = null;
let status = env.REDIS_URL ? 'connecting' : 'not_configured';

/**
 * Connects once at startup. If Redis is unreachable within 3 s the app continues without it
 * (in-memory cache, no scheduled jobs) instead of hanging on ioredis retries.
 */
export async function connectRedis() {
  if (!env.REDIS_URL) {
    logger.warn('REDIS_URL not set: using in-memory cache; scheduled jobs disabled');
    return null;
  }
  const candidate = new Redis(env.REDIS_URL, { lazyConnect: true, maxRetriesPerRequest: 2, connectTimeout: 3000 });
  candidate.on('error', () => {}); // surfaced via status; avoid unhandled error spam
  try {
    await candidate.connect();
    await candidate.ping();
    client = candidate;
    status = 'connected';
    client.on('ready', () => { status = 'connected'; });
    client.on('end', () => { status = 'disconnected'; });
    logger.info('Redis connected');
  } catch (err) {
    candidate.disconnect();
    status = 'unavailable';
    logger.warn(`Redis unavailable (${err.message}): using in-memory cache; scheduled jobs disabled`);
  }
  return client;
}

export const getRedis = () => client;
export const redisStatus = () => status;

/** Connection options for BullMQ (it requires maxRetriesPerRequest: null on its own connections). */
export const bullConnection = () => ({ url: env.REDIS_URL, maxRetriesPerRequest: null });

export async function disconnectRedis() {
  if (client) await client.quit().catch(() => {});
  client = null;
}
