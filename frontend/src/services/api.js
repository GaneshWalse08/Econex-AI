import axios from 'axios';

/**
 * Single axios instance. withCredentials sends the httpOnly session cookie; the token is
 * never readable by JavaScript. Errors are normalised to { status, code, message, details }.
 */
export const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || '/api',
  withCredentials: true,
  timeout: 15000,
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
  return { status: 0, code: 'NETWORK_ERROR', message: 'Cannot reach the server. Is the backend running?' };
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
