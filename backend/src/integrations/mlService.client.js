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
  health: () => call('get', '/ml/health', undefined, { timeout: 2500 }),
  modelStatus: () => call('get', '/ml/models/status'),
};
