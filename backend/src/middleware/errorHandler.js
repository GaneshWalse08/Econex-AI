import mongoose from 'mongoose';
import { ApiError } from '../utils/ApiError.js';
import { logger } from '../utils/logger.js';
import { env } from '../config/env.js';

export function notFound(req, _res, next) {
  next(ApiError.notFound(`Route not found: ${req.method} ${req.originalUrl}`));
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, _next) {
  let error = err;

  if (err?.type === 'entity.parse.failed') error = ApiError.badRequest('Malformed JSON body');
  else if (err?.type === 'entity.too.large') error = new ApiError(413, 'PAYLOAD_TOO_LARGE', 'Request body too large');
  else if (err instanceof mongoose.Error.ValidationError) {
    error = ApiError.badRequest('Validation failed', Object.values(err.errors).map((e) => ({ field: e.path, message: e.message })));
  } else if (err instanceof mongoose.Error.CastError) error = ApiError.badRequest(`Invalid ${err.path}`);
  else if (err?.code === 11000) error = ApiError.conflict('Resource already exists');

  if (!(error instanceof ApiError)) {
    logger.error('Unhandled error', { message: err?.message, stack: env.isProd ? undefined : err?.stack, path: req.originalUrl });
    error = new ApiError(500, 'INTERNAL_ERROR', 'Something went wrong');
  }

  const body = { success: false, error: { code: error.code, message: error.message } };
  if (error.details) body.error.details = error.details;
  res.status(error.status).json(body);
}
