import { ApiError } from '../utils/ApiError.js';

/**
 * Validates req[source] against a Zod schema. Parsed (coerced/trimmed) data is placed on
 * req.validated[source] (Express 5 makes req.query read-only, so we never overwrite it).
 */
export const validate = (schema, source = 'body') => (req, _res, next) => {
  const result = schema.safeParse(req[source] ?? {});
  if (!result.success) {
    const details = result.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message }));
    return next(ApiError.badRequest('Validation failed', details));
  }
  req.validated = { ...(req.validated ?? {}), [source]: result.data };
  return next();
};
