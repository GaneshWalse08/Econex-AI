import { Queue, Worker } from 'bullmq';
import { env } from '../config/env.js';
import { bullConnection, getRedis } from '../config/redis.js';
import { mlClient } from '../integrations/mlService.client.js';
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

export async function stopMarketJobs() {
  await worker?.close();
  await queue?.close();
}
