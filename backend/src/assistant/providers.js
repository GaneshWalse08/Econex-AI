import axios from 'axios';
import { env } from '../config/env.js';
import { AssistantUsage } from '../models/assistant.models.js';
import { logger } from '../utils/logger.js';

/**
 * The two free AI services, all through the same OpenAI-style request. Asked in the order below.
 *   Gemini  public questions only: Google may use free-plan text to improve its products, so nothing personal goes there.
 *           A second, older model has its own free allowance and steps in when the first is overloaded (it often is)
 *   Groq    backup for public questions, and the only one that may see a user's own data (and only if the user allows it)
 * Requests are counted per day in the database, so the free limits hold across restarts. Questions are never logged.
 */
const PROVIDERS = {
  gemini: { name: 'Google Gemini', url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', key: env.GEMINI_API_KEY, model: env.GEMINI_MODEL, limit: env.GEMINI_DAILY_LIMIT, personal: false },
  gemini2: { name: 'Google Gemini', url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', key: env.GEMINI_BACKUP_MODEL ? env.GEMINI_API_KEY : undefined, model: env.GEMINI_BACKUP_MODEL, limit: env.GEMINI_DAILY_LIMIT, personal: false },
  groq: { name: 'Groq', url: 'https://api.groq.com/openai/v1/chat/completions', key: env.GROQ_API_KEY, model: env.GROQ_MODEL, limit: env.GROQ_DAILY_LIMIT, personal: true },
};
const ORDER = ['gemini', 'gemini2', 'groq'];
/** Never follows a redirect, so a key can only go to the two addresses above. */
export const aiHttp = axios.create({ timeout: 12000, maxContentLength: 2e6, maxRedirects: 0 });
const paused = new Map(); // provider → time until which it is not asked again

export const today = (now = new Date()) => now.toISOString().slice(0, 10);

/** Takes one request from a daily allowance. False when the allowance is used up. */
export async function take(id, limit) {
  if (limit <= 0) return false;
  try {
    const r = await AssistantUsage.updateOne({ _id: id, used: { $lt: limit } }, { $inc: { used: 1 }, $setOnInsert: { at: new Date() } }, { upsert: true });
    return r.modifiedCount + r.upsertedCount > 0;
  } catch (err) {
    if (err.code === 11000) return false; // the document exists but is at its limit
    throw err;
  }
}

export async function status() {
  const day = today();
  const used = Object.fromEntries((await AssistantUsage.find({ _id: { $in: ORDER.map((p) => `${p}:${day}`) } }).lean()).map((u) => [u._id.split(':')[0], u.used]));
  return ORDER.map((id) => ({ id, name: PROVIDERS[id].name, configured: Boolean(PROVIDERS[id].key), model: PROVIDERS[id].key ? PROVIDERS[id].model : null, personal: PROVIDERS[id].personal,
    available: Boolean(PROVIDERS[id].key) && (used[id] ?? 0) < PROVIDERS[id].limit && !(paused.get(id) > Date.now()) }));
}

export const configured = (personal = false) => ORDER.some((p) => PROVIDERS[p].key && (!personal || PROVIDERS[p].personal));

/** How long to leave a provider alone after an error, in seconds. */
function pauseFor(err) {
  const code = err.response?.status;
  if (code === 429) return Math.min(3600, Math.max(5, Number(err.response.headers?.['retry-after']) || 60));
  if (code === 401 || code === 403 || code === 404) return 600; // wrong key, or a model that no longer exists
  return 20;
}

const SHORT_WAIT_S = 8; // Groq's limit per minute is small: a short wait is better than no AI answer
const waitOf = (err) => (err.response?.status === 429 ? Number(err.response.headers?.['retry-after']) || null : null);

async function send(p, body, mayWait) {
  const post = (data) => aiHttp.post(p.url, data, { headers: { Authorization: `Bearer ${p.key}`, 'Content-Type': 'application/json' } });
  try {
    return await post(body);
  } catch (err) {
    const wait = waitOf(err);
    if (mayWait && wait && wait <= SHORT_WAIT_S) {
      await new Promise((r) => { setTimeout(r, wait * 1000 + 200); });
      return post(body);
    }
    if (err.response?.status !== 400) throw err;
    const { reasoning_effort: _a, response_format: _b, ...plain } = body; // an option this model does not know
    return post(plain);
  }
}

/** Asks the first provider that is available. Returns {text, provider, name} or {text: null, why: 'no_key' | 'limit' | 'busy'}. */
export async function ask(messages, { personal = false, json = false, maxTokens = 1600, only = null } = {}) {
  const able = ORDER.filter((id) => PROVIDERS[id].key && (!personal || PROVIDERS[id].personal) && (!only || only === id));
  if (!able.length) return { text: null, why: 'no_key' };
  let why = 'limit';
  for (const id of able) {
    const p = PROVIDERS[id];
    if (paused.get(id) > Date.now()) { why = 'busy'; continue; }
    // eslint-disable-next-line no-await-in-loop
    if (!(await take(`${id}:${today()}`, p.limit))) continue;
    try {
      // eslint-disable-next-line no-await-in-loop
      const res = await send(p, { model: p.model, messages, temperature: 0.2, max_tokens: maxTokens, reasoning_effort: 'low', ...(json ? { response_format: { type: 'json_object' } } : {}) }, id === able.at(-1));
      const choice = res.data?.choices?.[0];
      const text = choice?.message?.content?.trim();
      if (text && choice.finish_reason !== 'length') return { text, provider: id, name: p.name };
      logger.warn('AI answer was empty or cut off', { provider: id, finish: choice?.finish_reason });
    } catch (err) {
      const seconds = pauseFor(err);
      paused.set(id, Date.now() + seconds * 1000);
      logger.warn('AI provider not available', { provider: id, status: err.response?.status ?? err.code ?? 'error', pausedSeconds: seconds });
    }
    why = 'busy';
  }
  return { text: null, why };
}

export function resetPauses() { paused.clear(); }
