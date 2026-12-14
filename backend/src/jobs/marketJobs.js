import { Queue, Worker } from 'bullmq';
import { env } from '../config/env.js';
import { bullConnection, getRedis } from '../config/redis.js';
import { mlClient } from '../integrations/mlService.client.js';
import { MarketSnapshot } from '../models/market.models.js';
import { emitMarketUpdated } from '../sockets/index.js';
import { delByPrefix } from '../utils/cache.js';
import { logger } from '../utils/logger.js';

const QUEUE = 'econex-market';
const TZ = 'Asia/Kolkata';

/**
 * Schedules (IST). Yahoo data for NSE is delayed, so a 5-minute cadence during the session is
 * sufficient and polite to the provider. The second EOD run catches late-arriving closes.
 */
export const SCHEDULES = [
  { id: 'quotes-intraday', job: 'quotes', pattern: '*/5 9-15 * * 1-5' },
  { id: 'eod-close', job: 'eod', pattern: '45 15 * * 1-5' },
  { id: 'eod-evening', job: 'eod', pattern: '30 18 * * 1-5' },
  { id: 'history-monthly-rebuild', job: 'history_full', pattern: '0 7 1 * *' },
  { id: 'profiles-weekly', job: 'profiles', pattern: '0 8 * * 6' },
  // Annual statements change a few times a year (results season); weekly is plenty.
  { id: 'fundamentals-weekly', job: 'fundamentals', pattern: '30 8 * * 6' },
  // Re-scores ESG from whatever BRSR files are loaded (cheap; files are loaded manually via the ML CLI).
  { id: 'esg-score-weekly', job: 'esg_score', pattern: '0 9 * * 6' },
];

let queue = null;
let worker = null;

/** Runs one ingestion job via the ML service, then invalidates caches and notifies clients. */
export async function runMarketJob(job) {
  const res = await mlClient.ingest(job);
  if (res.status !== 'completed') throw new Error(res.error || `Job ${job} failed`);
  await Promise.all([delByPrefix('market:'), delByPrefix('stock:'), delByPrefix('stocks:'), delByPrefix('esg:')]);
  emitMarketUpdated({ job, at: new Date().toISOString() });
  return res;
}

export async function startMarketJobs() {
  if (!env.JOBS_ENABLED || !getRedis()) {
    logger.warn('Market jobs not scheduled (JOBS_ENABLED=false or Redis unavailable)');
    return false;
  }
  queue = new Queue(QUEUE, { connection: bullConnection() });
  for (const s of SCHEDULES) {
    // eslint-disable-next-line no-await-in-loop
    await queue.upsertJobScheduler(s.id, { pattern: s.pattern, tz: TZ }, {
      name: s.job,
      data: { job: s.job },
      opts: { attempts: 2, backoff: { type: 'exponential', delay: 60000 }, removeOnComplete: 50, removeOnFail: 100 },
    });
  }
  worker = new Worker(QUEUE, async (j) => runMarketJob(j.data.job), { connection: bullConnection(), concurrency: 1 });
  worker.on('completed', (j, r) => logger.info(`market job ${j.name} completed in ${r?.durationSec}s`));
  worker.on('failed', (j, err) => logger.error(`market job ${j?.name} failed: ${err.message}`));
  logger.info(`Market jobs scheduled: ${SCHEDULES.map((s) => `${s.id} [${s.pattern} ${TZ}]`).join(', ')}`);
  return true;
}

/** Manual trigger (admin). Uses the queue when available, otherwise runs in the background. */
export async function triggerMarketJob(job) {
  if (queue) {
    const j = await queue.add(job, { job }, { removeOnComplete: 50, removeOnFail: 100 });
    return { mode: 'queued', jobId: j.id };
  }
  runMarketJob(job).catch((err) => logger.error(`manual market job ${job} failed: ${err.message}`));
  return { mode: 'background' };
}

// ── End-of-day catch-up ───────────────────────────────────────────────────────
// The schedules above need Redis AND a backend that is running at 15:45 / 18:30 IST. If either was
// missing, that day's close was never loaded and nothing made up for it. This check runs inside the
// backend with or without Redis: at startup and every 10 minutes it compares the latest stored
// session with the latest weekday whose close should exist (after 16:00 IST), and runs the normal
// EOD job when the data is behind. Exchange holidays make the "expected" day one with no data, so
// each expected day is attempted at most twice.
const CATCHUP_EVERY_MS = 10 * 60 * 1000;
const READY_AFTER_MIN = 16 * 60; // 16:00 IST: after the 15:45 scheduled run had its chance
const MAX_ATTEMPTS = 2;
let catchupTimer = null;
const attempts = new Map();
let running = false;

/** IST calendar date (YYYY-MM-DD) of the latest weekday whose closing data should be available. */
export function expectedSessionDate(now = new Date()) {
  const ist = new Date(now.getTime() + 330 * 60 * 1000); // UTC+5:30, read with getUTC*
  const d = new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate()));
  if (ist.getUTCHours() * 60 + ist.getUTCMinutes() < READY_AFTER_MIN) d.setUTCDate(d.getUTCDate() - 1);
  while (d.getUTCDay() === 0 || d.getUTCDay() === 6) d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

export async function checkEodFreshness(now = new Date()) {
  if (running) return { action: 'busy' };
  const expected = expectedSessionDate(now);
  const latest = await MarketSnapshot.findOne({}, { _id: 0, sessionDate: 1 }).sort({ fetchedAt: -1 }).lean();
  const have = latest?.sessionDate ?? null;
  if (have && have >= expected) return { action: 'fresh', have, expected };
  const n = attempts.get(expected) ?? 0;
  if (n >= MAX_ATTEMPTS) return { action: 'gave_up', have, expected };
  attempts.set(expected, n + 1);
  running = true;
  logger.warn(`Market data is behind (latest session ${have ?? 'none'}, expected ${expected}): running EOD catch-up`);
  try {
    await runMarketJob('eod');
    logger.info('EOD catch-up completed');
    return { action: 'ran', have, expected };
  } catch (err) {
    logger.error(`EOD catch-up failed: ${err.message}`);
    return { action: 'failed', have, expected };
  } finally {
    running = false;
  }
}

export function startEodCatchUp() {
  if (!env.JOBS_ENABLED) return false;
  const tick = () => checkEodFreshness().catch((err) => logger.error(`EOD catch-up check failed: ${err.message}`));
  setTimeout(tick, 30 * 1000); // give the ML service a moment to start alongside the backend
  catchupTimer = setInterval(tick, CATCHUP_EVERY_MS);
  catchupTimer.unref?.();
  logger.info('EOD catch-up check active (every 10 min; runs the EOD job when the latest close is missing)');
  return true;
}

export async function stopMarketJobs() {
  clearInterval(catchupTimer);
  await worker?.close();
  await queue?.close();
}
