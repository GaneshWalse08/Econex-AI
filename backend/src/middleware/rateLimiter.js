import { rateLimit } from 'express-rate-limit';
import { env } from '../config/env.js';

// Off in tests, except the tests of the limits themselves.
const skip = () => env.isTest && process.env.TEST_RATE_LIMITS !== 'on';

const handler = (_req, res) =>
  res.status(429).json({ success: false, error: { code: 'RATE_LIMITED', message: 'Too many requests, please try again later.' } });

export const globalLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 300,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip,
  handler,
});

/** Stricter limit for credential endpoints to slow brute-force attempts. */
export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip,
  handler,
});

/** Wrong passwords per account, whatever the address they come from: guessing from many computers is slowed down too. */
export const accountLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req) => `account:${req.validated.body.email}`,
  skipSuccessfulRequests: true,
  skip,
  handler,
});

/** Assistant questions: each one can use a free AI request, so the limit is per signed-in user. */
export const assistantLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req) => String(req.user._id),
  skip,
  handler: (_req, res) =>
    res.status(429).json({ success: false, error: { code: 'RATE_LIMITED', message: 'That was many questions in one minute. Please wait a moment.' } }),
});

/** Endpoints that run ML models on request (CPU-heavy): a tighter per-client limit. */
export const mlLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip,
  handler,
});
