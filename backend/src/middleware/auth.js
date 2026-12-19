import { env } from '../config/env.js';
import { userFromToken } from '../services/auth.service.js';
import { ApiError } from '../utils/ApiError.js';

/** Requires a valid JWT in the httpOnly cookie and attaches the user to req.user. */
export async function requireAuth(req, _res, next) {
  const token = req.cookies?.[env.COOKIE_NAME];
  if (!token) return next(ApiError.unauthorized());

  const found = await userFromToken(token);
  if (!found) return next(ApiError.unauthorized('Session expired or invalid'));
  req.user = found.user;
  return next();
}

/** Role-based authorization; use after requireAuth. */
export const authorize = (...roles) => (req, _res, next) => {
  if (!req.user || !roles.includes(req.user.role)) return next(ApiError.forbidden());
  return next();
};
