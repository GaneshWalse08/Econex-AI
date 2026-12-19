import { env } from '../config/env.js';
import * as authService from '../services/auth.service.js';
import { closeSessions } from '../sockets/index.js';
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

async function setSession(res, user) {
  res.cookie(env.COOKIE_NAME, await authService.startSession(user), cookieOptions());
}

function clearSession(res) {
  const { maxAge, ...opts } = cookieOptions();
  res.clearCookie(env.COOKIE_NAME, opts);
}

export async function register(req, res) {
  const user = await authService.registerUser(req.validated.body);
  await setSession(res, user);
  return ok(res, { user: user.toPublic() }, undefined, 201);
}

export async function login(req, res) {
  const user = await authService.loginUser(req.validated.body);
  await setSession(res, user);
  return ok(res, { user: user.toPublic() });
}

export async function logout(req, res) {
  const sid = await authService.endSession(req.cookies?.[env.COOKIE_NAME]);
  if (sid) closeSessions([sid]);
  clearSession(res);
  return ok(res, { loggedOut: true });
}

/** Ends every login of this account, this one included. */
export async function logoutEverywhere(req, res) {
  const ids = await authService.endAllSessions(req.user);
  closeSessions(ids);
  clearSession(res);
  return ok(res, { loggedOut: true, sessions: ids.length });
}

export async function me(req, res) {
  return ok(res, { user: req.user.toPublic() });
}
