import axios from 'axios';
import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';

/**
 * The ONLY module that talks to the Python ML service. Every request carries the shared
 * internal key; the ML service rejects calls without it. Failures are converted into a
 * 503 ML_UNAVAILABLE ApiError so pages can degrade gracefully.
 */
export const mlHttp = axios.create({
  baseURL: env.ML_SERVICE_URL,
  timeout: env.ML_SERVICE_TIMEOUT_MS,
  headers: { 'X-Internal-Key': env.ML_SERVICE_API_KEY, 'Content-Type': 'application/json' },
});

async function call(method, url, data, config = {}) {
  try {
    const res = await mlHttp.request({ method, url, data, ...config });
    return res.data;
  } catch (err) {
    if (err.response) {
      const detail = err.response.data?.detail ?? err.response.data;
      throw new ApiError(err.response.status >= 500 ? 502 : err.response.status, 'ML_SERVICE_ERROR', 'ML service returned an error', detail);
    }
    throw ApiError.unavailable('ML_UNAVAILABLE', 'ML service is unreachable');
  }
}

export const mlClient = {
  health: () => call('get', '/ml/health', undefined, { timeout: env.ML_HEALTH_TIMEOUT_MS }),
  modelStatus: () => call('get', '/ml/models/status'),
  technicals: (symbol, range) => call('post', '/ml/stocks/technicals', { symbol, range }, { timeout: 20000 }),
  // Ingestion can take minutes (full history rebuild); only background jobs call this.
  ingest: (job) => call('post', `/ml/ingest/market/${job}`, undefined, { timeout: env.ML_INGEST_TIMEOUT_MS }),
  esgMethodology: () => call('get', '/ml/esg/methodology'),
  ingestStatus: () => call('get', '/ml/ingest/market/status'),
  // Module 5: models run on CPU; the first call also loads them, so it can take a while.
  greenwashingCheck: (text, symbol) => call('post', '/ml/greenwashing/check', { text, symbol: symbol ?? null }, { timeout: 60000 }),
  // Module 8: ranks the stored stock features for one set of answers (no user data beyond the answers).
  recommend: (profile, limit = 10) => call('post', '/ml/recommend', { profile, limit }, { timeout: 20000 }),
  // Module 6: the first call loads the sentiment model.
  // Module 9: building reads 4 years of prices for every stock, so it can take several seconds.
  portfolioOptimize: (body) => call('post', '/ml/portfolio/optimize', body, { timeout: 60000 }),
  portfolioSuggest: (body) => call('post', '/ml/portfolio/suggest', body, { timeout: 60000 }),
  portfolioDrafts: () => call('get', '/ml/portfolio/drafts', undefined, { timeout: 60000 }),
  portfolioTrack: (body) => call('post', '/ml/portfolio/track', body, { timeout: 30000 }),
  portfolioImprove: (body) => call('post', '/ml/portfolio/improve', body, { timeout: 60000 }),
  newsSentiment: (text, company) => call('post', '/ml/news/sentiment', { text, company: company ?? null }, { timeout: 60000 }),
};
