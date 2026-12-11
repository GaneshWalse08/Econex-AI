import { RefreshCw } from 'lucide-react';
import { useAsync } from '../hooks/useAsync.js';
import { systemService } from '../services/system.service.js';
import { formatDateTimeIST } from '../utils/format.js';
import { ErrorState, LoadingState } from './feedback/States.jsx';
import Badge from './ui/Badge.jsx';
import { Card, CardHeader } from './ui/Card.jsx';

const labels = { api: 'API gateway (Express)', mongodb: 'MongoDB', mlService: 'ML service (FastAPI)', redis: 'Redis cache & jobs (optional)' };

/** Live dependency status from GET /api/health — real data, no placeholders. */
export default function SystemHealthCard() {
  const { data, error, loading, reload } = useAsync(() => systemService.health(), []);

  return (
    <Card>
      <CardHeader
        title="Platform status"
        subtitle="Live check of every service the app depends on"
        explain="platformStatus"
        action={
          <button onClick={reload} className="rounded-lg p-1.5 text-slate-400 hover:bg-white/5 hover:text-white" aria-label="Refresh status">
            <RefreshCw className="size-4" />
          </button>
        }
      />
      {loading && <LoadingState label="Checking services…" />}
      {error && <ErrorState message={error.message} onRetry={reload} />}
      {data && (
        <>
          <ul className="divide-y divide-white/5">
            {Object.entries(data.services).map(([key, svc]) => (
              <li key={key} className="flex items-center justify-between py-2.5 text-sm">
                <span className="text-slate-300">{labels[key] ?? key}</span>
                <span className="flex items-center gap-2">
                  {svc.latencyMs != null && <span className="text-xs text-slate-500">{svc.latencyMs} ms</span>}
                  <Badge tone={svc.status === 'up' ? 'success' : 'danger'}>{svc.status}</Badge>
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-[11px] text-slate-500">Checked {formatDateTimeIST(data.checkedAt)} IST</p>
        </>
      )}
    </Card>
  );
}
