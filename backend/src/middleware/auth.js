import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { User } from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';

/** Requires a valid JWT in the httpOnly cookie and attaches the user to req.user. */
export async function requireAuth(req, _res, next) {
  const token = req.cookies?.[env.COOKIE_NAME];
  if (!token) return next(ApiError.unauthorized());

  let payload;
  try {
    payload = jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] });
  } catch {
    return next(ApiError.unauthorized('Session expired or invalid'));
  }

  const user = await User.findById(payload.sub);
  if (!user || !user.isActive || user.tokenVersion !== payload.tv) {
    return next(ApiError.unauthorized('Session expired or invalid'));
  }
  req.user = user;
  return next();
}

/** Role-based authorization; use after requireAuth. */
export const authorize = (...roles) => (req, _res, next) => {
  if (!req.user || !roles.includes(req.user.role)) return next(ApiError.forbidden());
  return next();
};
