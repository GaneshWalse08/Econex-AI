import { Link } from 'react-router';
import { EmptyState, ErrorState, LoadingState } from '../../components/feedback/States.jsx';
import PageIntro from '../../components/help/PageIntro.jsx';
import SystemHealthCard from '../../components/SystemHealthCard.jsx';
import Badge from '../../components/ui/Badge.jsx';
import { Card, CardHeader } from '../../components/ui/Card.jsx';
import { useAsync } from '../../hooks/useAsync.js';
import { systemService } from '../../services/system.service.js';

export default function SystemStatusPage() {
  const { data, error, loading, reload } = useAsync(() => systemService.models(), []);

  return (
    <div className="space-y-6">
      <PageIntro page="systemStatus" title="System status" />
      <div className="grid gap-6 lg:grid-cols-2">
        <SystemHealthCard />
        <Card>
          <CardHeader title="Model registry" subtitle="Models appear here only after training and evaluation" explain="modelRegistry" />
          {loading && <LoadingState />}
          {error && <ErrorState message={error.message} onRetry={reload} />}
          {data && data.count === 0 && <EmptyState title="No trained models yet" description={data.note} />}
          {data && data.count > 0 && <Link to="/models" className="text-xs text-sky-300 hover:text-sky-200">See how each model did in its test →</Link>}
          {data && data.count > 0 && (
            <ul className="divide-y divide-white/5 text-sm">
              {data.models.map((m) => (
                <li key={`${m.name}-${m.version}`} className="flex items-center justify-between py-2.5">
                  <span className="text-slate-200">{m.name} <span className="text-xs text-slate-500">v{m.version}</span></span>
                  <Badge tone={m.stage === 'production' ? 'success' : 'neutral'}>{m.stage}</Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
