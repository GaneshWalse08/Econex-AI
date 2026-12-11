import { Activity, CheckCircle2, CircleDashed } from 'lucide-react';
import { useSelector } from 'react-redux';
import { EmptyState } from '../../components/feedback/States.jsx';
import SystemHealthCard from '../../components/SystemHealthCard.jsx';
import { Card, CardHeader } from '../../components/ui/Card.jsx';
import { selectAuth } from '../../redux/slices/authSlice.js';

const roadmap = [
  { phase: 1, title: 'Foundation: auth, services, infrastructure', done: true },
  { phase: 2, title: 'Market intelligence: indices, movers, stock analytics' },
  { phase: 3, title: 'ESG intelligence: BRSR scoring, rankings, reliability' },
  { phase: 4, title: 'NLP: news sentiment & greenwashing analysis' },
  { phase: 5, title: 'ML/DL: forecasting, volatility, ESG prediction' },
  { phase: 6, title: 'Investor profiling & personalised recommendations' },
  { phase: 7, title: 'Portfolio maker, analyzer, optimizer, rebalancing' },
  { phase: 8, title: 'Macro events, retirement planner, AI assistant' },
];

export default function DashboardPage() {
  const { user } = useSelector(selectAuth);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-white">Hello, {user?.name?.split(' ')[0]}</h1>
        <p className="mt-1 text-sm text-slate-400">Your ECONEX AI workspace. Modules unlock as each development phase is completed and verified.</p>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Market overview" subtitle="NIFTY 50 · SENSEX · sector indices · movers" action={<Activity className="size-4 text-slate-500" />} />
          {/* Deliberately empty: no simulated market numbers are ever shown. */}
          <EmptyState
            title="Market data arrives in Phase 2"
            description="Index levels, gainers/losers and breadth will be loaded from the market data pipeline with source, timestamp and freshness labels."
          />
        </Card>
        <SystemHealthCard />
      </div>

      <Card>
        <CardHeader title="Build progress" subtitle="Each phase is integrated and tested before it is marked complete" />
        <ol className="grid gap-2 sm:grid-cols-2">
          {roadmap.map((r) => (
            <li key={r.phase} className="flex items-start gap-3 rounded-lg bg-ink-900/60 px-3 py-2.5 text-sm">
              {r.done ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-brand-400" /> : <CircleDashed className="mt-0.5 size-4 shrink-0 text-slate-600" />}
              <span className={r.done ? 'text-slate-200' : 'text-slate-400'}>
                <span className="mr-1.5 text-xs text-slate-500">P{r.phase}</span>{r.title}
              </span>
            </li>
          ))}
        </ol>
      </Card>
    </div>
  );
}
