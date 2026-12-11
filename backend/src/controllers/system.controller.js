import { mlClient } from '../integrations/mlService.client.js';
import { ok } from '../utils/respond.js';

/** Proxies the ML model registry status (which models exist, versions, training dates). */
export async function modelStatus(_req, res) {
  const data = await mlClient.modelStatus();
  return ok(res, data);
}
