import { getSystemHealth } from '../services/health.service.js';

export async function health(_req, res) {
  const report = await getSystemHealth();
  // 200 even when degraded: the API itself is alive; callers read report.status.
  res.status(200).json({ success: true, data: report });
}
