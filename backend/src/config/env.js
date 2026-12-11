import { z } from 'zod';

/**
 * Centralised, validated configuration. The process refuses to start with an
 * invalid configuration instead of failing later with a confusing error.
 */
const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(5000),
  MONGODB_URI: z.string().min(1).default('mongodb://127.0.0.1:27017/econex'),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  JWT_EXPIRES_IN: z.string().default('1d'),
  COOKIE_NAME: z.string().default('econex_token'),
  CLIENT_ORIGIN: z.string().default('http://localhost:5173'),
  ML_SERVICE_URL: z.string().url().default('http://localhost:8000'),
  ML_SERVICE_API_KEY: z.string().min(16, 'ML_SERVICE_API_KEY must be at least 16 characters'),
  ML_SERVICE_TIMEOUT_MS: z.coerce.number().int().positive().default(5000),
  BCRYPT_ROUNDS: z.coerce.number().int().min(4).max(15).default(12),
  // Optional comma-separated DNS servers for Node (fixes mongodb+srv SRV lookups on machines
  // where Node's resolver only sees 127.0.0.1). Example: 8.8.8.8,1.1.1.1
  DNS_SERVERS: z.string().optional(),
  // Phase 2: Redis (cache + BullMQ). Optional: without it the API uses an in-memory cache and
  // scheduled jobs are disabled (admin can still trigger ingestion manually).
  REDIS_URL: z.string().optional(),
  JOBS_ENABLED: z.enum(['true', 'false']).default('true').transform((v) => v === 'true'),
  ML_INGEST_TIMEOUT_MS: z.coerce.number().int().positive().default(15 * 60 * 1000),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  const issues = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
  // eslint-disable-next-line no-console
  console.error(`Invalid environment configuration:\n${issues}`);
  process.exit(1);
}

export const env = Object.freeze({
  ...parsed.data,
  isProd: parsed.data.NODE_ENV === 'production',
  isTest: parsed.data.NODE_ENV === 'test',
  clientOrigins: parsed.data.CLIENT_ORIGIN.split(',').map((s) => s.trim()),
});
