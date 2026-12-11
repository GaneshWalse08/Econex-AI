import { env } from '../config/env.js';
import * as authService from '../services/auth.service.js';
import { ok } from '../utils/respond.js';

function cookieOptions() {
  return {
    httpOnly: true, // not readable by JavaScript → mitigates token theft via XSS
    secure: env.isProd, // HTTPS-only in production
    sameSite: 'lax', // blocks cross-site POSTs (CSRF) while allowing top-level navigation
    path: '/',
    maxAge: 24 * 60 * 60 * 1000,
  };
}

function setSession(res, user) {
  res.cookie(env.COOKIE_NAME, authService.signToken(user), cookieOptions());
}

export async function register(req, res) {
  const user = await authService.registerUser(req.validated.body);
  setSession(res, user);
  return ok(res, { user: user.toPublic() }, undefined, 201);
}

export async function login(req, res) {
  const user = await authService.loginUser(req.validated.body);
  setSession(res, user);
  return ok(res, { user: user.toPublic() });
}

export async function logout(_req, res) {
  const { maxAge, ...opts } = cookieOptions();
  res.clearCookie(env.COOKIE_NAME, opts);
  return ok(res, { loggedOut: true });
}

export async function me(req, res) {
  return ok(res, { user: req.user.toPublic() });
}
