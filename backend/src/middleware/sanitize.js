import { ApiError } from '../utils/ApiError.js';

/**
 * Rejects request bodies containing MongoDB operator keys ("$gt", "a.b") to prevent
 * NoSQL operator injection. Zod schemas are the primary defence; this is defence in depth.
 */
function hasForbiddenKey(value, depth = 0) {
  if (depth > 20 || value === null || typeof value !== 'object') return false;
  return Object.keys(value).some((k) => k.startsWith('$') || k.includes('.') || hasForbiddenKey(value[k], depth + 1));
}

export function rejectMongoOperators(req, _res, next) {
  if (hasForbiddenKey(req.body) || hasForbiddenKey(req.query)) {
    return next(ApiError.badRequest('Request contains forbidden keys'));
  }
  return next();
}
