import { dbStatus } from '../config/db.js';
import { redisStatus } from '../config/redis.js';
import { mlClient } from '../integrations/mlService.client.js';

/** Aggregates dependency status. Never throws: a down dependency is reported, not raised. */
export async function getSystemHealth() {
  const started = Date.now();
  let ml;
  try {
    const res = await mlClient.health();
    ml = { status: res.status === 'ok' ? 'up' : 'degraded', version: res.version, latencyMs: Date.now() - started };
  } catch (err) {
    ml = { status: 'down', error: err.code ?? 'ML_UNAVAILABLE' };
  }

  const mongo = dbStatus();
  const services = {
    api: { status: 'up' },
    mongodb: { status: mongo === 'connected' ? 'up' : 'down', state: mongo },
    mlService: ml,
    // Redis is optional (in-memory cache fallback), so it never makes the API "degraded".
    redis: { status: redisStatus() === 'connected' ? 'up' : 'down', state: redisStatus(), optional: true },
  };
  const required = Object.values(services).filter((s) => !s.optional);
  const overall = required.every((s) => s.status === 'up') ? 'ok' : 'degraded';
  return { status: overall, services, checkedAt: new Date().toISOString() };
}
