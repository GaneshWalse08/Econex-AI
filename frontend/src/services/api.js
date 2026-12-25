import axios from 'axios';

/**
 * Single axios instance. withCredentials sends the httpOnly session cookie; the token is
 * never readable by JavaScript. Errors are normalised to { status, code, message, details }.
 */
export const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || '/api',
  withCredentials: true,
  timeout: 60000, // after a quiet time the free servers need some seconds to start
});

/**
 * A page asked while the sign-in had already ended (it lasts 24 hours, or was ended on another device).
 * The answers of the sign-in calls themselves are left to their own forms.
 */
const signedOutListeners = new Set();
export function onSignedOut(fn) {
  signedOutListeners.add(fn);
  return () => signedOutListeners.delete(fn);
}
api.interceptors.response.use(undefined, (err) => {
  if (err?.response?.status === 401 && !String(err.config?.url ?? '').startsWith('/auth/')) signedOutListeners.forEach((fn) => fn());
  return Promise.reject(err);
});

export function normalizeError(err) {
  if (err?.response) {
    const e = err.response.data?.error ?? {};
    return {
      status: err.response.status,
      code: e.code ?? 'HTTP_ERROR',
      message: e.message ?? 'Request failed',
      details: e.details,
    };
  }
  return { status: 0, code: 'NETWORK_ERROR', message: 'Cannot reach the server. Please check your connection and try again in a minute.' };
}

/** Unwraps the { success, data } envelope. */
export async function request(promise) {
  try {
    const res = await promise;
    return res.data.data;
  } catch (err) {
    throw normalizeError(err);
  }
}

/** Like request() but keeps provenance: returns { data, meta } (meta = source/asOf/freshness). */
export async function requestWithMeta(promise) {
  try {
    const res = await promise;
    return { data: res.data.data, meta: res.data.meta ?? {} };
  } catch (err) {
    throw normalizeError(err);
  }
}
