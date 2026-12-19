import { existsSync } from 'node:fs';

// Settings of the public website. Imported first, so they are in place before config/env.js reads them. Values set by hand win.
const defaults = {
  NODE_ENV: 'production',
  JOBS_ENABLED: 'false', // GitHub Actions does the scheduled work (.github/workflows/online-*.yml)
  ML_SERVICE_TIMEOUT_MS: '30000', // the first call after a quiet time also starts the Python service
  ML_HEALTH_TIMEOUT_MS: '25000',
  MONGO_POOL: '5', // many short-lived copies of this server share the 500 connections of the free database
};
// The search model comes with the site (vercel.json, scripts/fetchModel.mjs). Without it, it is downloaded to the only folder that
// can be written to, which takes about 17 seconds at the first question.
if (!existsSync(new URL('../../.cache/models/Xenova', import.meta.url))) defaults.MODEL_CACHE_DIR = '/tmp/search-model';
for (const [key, value] of Object.entries(defaults)) process.env[key] ||= value;
