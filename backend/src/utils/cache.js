import { getRedis } from '../config/redis.js';

/**
 * Read-through cache. Uses Redis when connected, otherwise a bounded in-process Map
 * (dev/test fallback). Values are JSON. TTLs are chosen per data type by callers
 * (see docs/blueprint/07-backend-architecture.md §5).
 */
const memory = new Map();
const MAX_MEMORY_KEYS = 500;

export async function cacheGet(key) {
  const redis = getRedis();
  if (redis) {
    const raw = await redis.get(key).catch(() => null);
    return raw ? JSON.parse(raw) : null;
  }
  const hit = memory.get(key);
  if (!hit) return null;
  if (hit.expires < Date.now()) {
    memory.delete(key);
    return null;
  }
  return hit.value;
}

export async function cacheSet(key, value, ttlSec) {
  const redis = getRedis();
  if (redis) {
    await redis.set(key, JSON.stringify(value), 'EX', ttlSec).catch(() => {});
    return;
  }
  if (memory.size >= MAX_MEMORY_KEYS) memory.delete(memory.keys().next().value);
  memory.set(key, { value, expires: Date.now() + ttlSec * 1000 });
}

export async function getOrSet(key, ttlSec, loader) {
  const cached = await cacheGet(key);
  if (cached !== null) return cached;
  const value = await loader();
  if (value !== null && value !== undefined) await cacheSet(key, value, ttlSec);
  return value;
}

export async function delByPrefix(prefix) {
  const redis = getRedis();
  if (redis) {
    let cursor = '0';
    do {
      // eslint-disable-next-line no-await-in-loop
      const [next, keys] = await redis.scan(cursor, 'MATCH', `${prefix}*`, 'COUNT', 200);
      // eslint-disable-next-line no-await-in-loop
      if (keys.length) await redis.del(...keys);
      cursor = next;
    } while (cursor !== '0');
    return;
  }
  for (const k of memory.keys()) if (k.startsWith(prefix)) memory.delete(k);
}

export function clearMemoryCache() {
  memory.clear();
}
