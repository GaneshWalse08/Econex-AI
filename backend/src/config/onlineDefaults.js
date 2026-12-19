// Settings of the public website. Imported first, so they are in place before config/env.js reads them. Values set by hand win.
const defaults = {
  NODE_ENV: 'production',
  JOBS_ENABLED: 'false', // GitHub Actions does the scheduled work (.github/workflows/online-*.yml)
  ML_SERVICE_TIMEOUT_MS: '30000', // the first call after a quiet time also starts the Python service
  ML_HEALTH_TIMEOUT_MS: '25000',
  MODEL_CACHE_DIR: '/tmp/search-model', // the only folder that can be written to
  MONGO_POOL: '5', // many short-lived copies of this server share the 500 connections of the free database
};
for (const [key, value] of Object.entries(defaults)) process.env[key] ||= value;
