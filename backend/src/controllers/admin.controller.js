import { triggerMarketJob } from '../jobs/marketJobs.js';
import { mlClient } from '../integrations/mlService.client.js';
import { DataSource } from '../models/market.models.js';
import { ok } from '../utils/respond.js';

export async function triggerJob(req, res) {
  const result = await triggerMarketJob(req.validated.params.job);
  return ok(res, { job: req.validated.params.job, ...result }, undefined, 202);
}

export async function dataSources(_req, res) {
  const [sources, ingest] = await Promise.all([
    DataSource.find({}, { _id: 0 }).sort({ source: 1 }).lean(),
    mlClient.ingestStatus().catch(() => null),
  ]);
  return ok(res, { sources, ingest });
}
