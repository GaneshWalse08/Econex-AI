import { X } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { EmptyState, ErrorState, LoadingState } from '../../components/feedback/States.jsx';
import PageIntro from '../../components/help/PageIntro.jsx';
import { StockSearch } from '../../components/portfolio/PortfolioParts.jsx';
import Badge from '../../components/ui/Badge.jsx';
import { Card, CardHeader } from '../../components/ui/Card.jsx';
import { Disclosure } from '../../components/ui/CollapsibleCard.jsx';
import { METHODS, SOURCE, pct } from '../../content/portfolioReadings.js';
import { useAsync } from '../../hooks/useAsync.js';
import { portfolioService } from '../../services/portfolio.service.js';
import { cn } from '../../utils/cn.js';
import { formatDateIST, formatNumber } from '../../utils/format.js';

const rupees = (v) => (typeof v === 'number' ? `₹${formatNumber(v, 0)}` : '—');

/** Rows of share + number of shares; used to create a portfolio and to change one. */
export function HoldingsEditor({ rows, setRows }) {
  const have = new Set(rows.map((r) => r.symbol));
  return (
    <div className="space-y-3">
      <StockSearch have={have} onAdd={(s) => setRows([...rows, { symbol: s.symbol, name: s.name, shares: 1 }])} />
      {rows.length > 0 && (
        <ul className="divide-y divide-white/5 rounded-lg border border-white/10" aria-label="Shares in the portfolio">
          {rows.map((r, i) => (
            <li key={r.symbol} className="flex items-center gap-3 px-3 py-2 text-sm">
              <span className="min-w-0 flex-1"><span className="font-medium text-slate-100">{r.symbol}</span> <span className="text-xs text-slate-500">{r.name}</span></span>
              <label className="flex items-center gap-2 text-xs text-slate-400">
                Shares
                <input type="number" min={1} step={1} value={r.shares} aria-label={`Number of ${r.symbol} shares`}
                  onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, shares: Math.max(0, Math.floor(Number(e.target.value) || 0)) } : x)))}
                  className="w-24 rounded-lg border border-white/10 bg-ink-900 px-2 py-1.5 text-right text-sm text-slate-100 focus:border-brand-500 focus:outline-none" />
              </label>
              <button type="button" onClick={() => setRows(rows.filter((_, j) => j !== i))} aria-label={`Remove ${r.symbol}`} className="rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white">
                <X className="size-4" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function CreateOwn({ full }) {
  const [name, setName] = useState('');
  const [rows, setRows] = useState([]);
  const [cash, setCash] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const navigate = useNavigate();
  const ok = name.trim() && rows.length > 0 && rows.every((r) => r.shares >= 1);
  const save = async (e) => {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      const res = await portfolioService.create({ name, source: 'manual', cash, holdings: rows.map(({ symbol, shares }) => ({ symbol, shares })) });
      navigate(`/portfolios/${res.data._id}`);
    } catch (err) { setError(err.message); setBusy(false); }
  };
  if (full) return <p className="text-xs text-amber-300">You have saved the maximum number of portfolios. Delete one to add another.</p>;
  return (
    <form onSubmit={save} className="space-y-4">
      <label className="block max-w-xs">
        <span className="mb-1 block text-xs text-slate-400">Name</span>
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="e.g. My long-term shares"
          className="w-full rounded-lg border border-white/10 bg-ink-900 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-brand-500 focus:outline-none" />
      </label>
      <HoldingsEditor rows={rows} setRows={setRows} />
      <label className="block max-w-xs">
        <span className="mb-1 block text-xs text-slate-400">Cash kept aside (₹, optional)</span>
        <input type="number" min={0} step={100} value={cash} onChange={(e) => setCash(Math.max(0, Number(e.target.value) || 0))}
          className="w-full rounded-lg border border-white/10 bg-ink-900 px-3 py-2 text-sm text-slate-100 focus:border-brand-500 focus:outline-none" />
      </label>
      <button type="submit" disabled={!ok || busy} className="rounded-lg bg-brand-500 px-4 py-2 text-sm font-semibold text-ink-950 hover:bg-brand-400 disabled:opacity-50">
        {busy ? 'Saving…' : 'Save portfolio'}
      </button>
      {error && <p role="alert" className="text-xs text-loss">{error}</p>}
      <p className="text-[11px] text-slate-500">ECONEX records the latest closing price of each share as the starting point. Nothing is bought.</p>
    </form>
  );
}

function Row({ p }) {
  const up = p.change > 0;
  return (
    <li>
      <Link to={`/portfolios/${p._id}`} className="group flex flex-wrap items-center gap-x-4 gap-y-1 py-3">
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-slate-100 group-hover:text-sky-200">{p.name}</span>
          <span className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
            <Badge>{SOURCE[p.source]}</Badge>
            {p.method && METHODS[p.method] && <span>{METHODS[p.method].label}</span>}
            <span>{p.holdings.length} shares · followed since {formatDateIST(p.startedOn)}</span>
          </span>
        </span>
        <span className="text-right">
          <span className="block text-sm font-semibold tabular-nums text-slate-100">{rupees(p.valueNow)}</span>
          <span className={cn('block text-[11px] tabular-nums', p.change == null ? 'text-slate-500' : up ? 'text-gain' : p.change < 0 ? 'text-loss' : 'text-slate-400')}>
            {p.change == null ? 'price missing' : `${up ? '+' : ''}${pct(p.change, 1)} since saved`}
          </span>
        </span>
      </Link>
    </li>
  );
}

export default function MyPortfoliosPage() {
  const res = useAsync(() => portfolioService.list(), []);
  const d = res.data?.data;
  return (
    <div className="space-y-6">
      <PageIntro page="myPortfolios" title="My Portfolios" />
      <Card>
        <CardHeader title="Saved portfolios" subtitle={d ? `${d.portfolios.length} of ${d.max}` : undefined} />
        {res.loading && <LoadingState label="Loading your portfolios…" />}
        {res.error && <ErrorState message={res.error.message} onRetry={res.reload} />}
        {d && d.portfolios.length === 0 && (
          <div className="text-center">
            <EmptyState title="No saved portfolios yet" description="Build one with the optimizer, start from a suggestion, or enter your own below." />
            <div className="flex flex-wrap justify-center gap-2">
              <Link to="/portfolios/new" className="rounded-lg bg-brand-500 px-4 py-2 text-sm font-semibold text-ink-950 hover:bg-brand-400">Portfolio Optimizer</Link>
              <Link to="/portfolios/suggested" className="rounded-lg border border-white/10 px-4 py-2 text-sm font-medium text-slate-200 hover:border-brand-500/50">Suggested Portfolios</Link>
            </div>
          </div>
        )}
        {d && d.portfolios.length > 0 && (
          <>
            <ul className="divide-y divide-white/5">{d.portfolios.map((p) => <Row key={p._id} p={p} />)}</ul>
            <p className="mt-2 text-[11px] text-slate-500">“Since saved” compares today’s prices with the prices on the day it was saved. Dividends are not included here; they are on each portfolio’s page.</p>
          </>
        )}
      </Card>
      <Card>
        <Disclosure heading="h2" title="Create a portfolio yourself" note="Enter shares you own or want to follow" titleClass="text-sm font-semibold text-slate-100">
          <CreateOwn full={d && d.portfolios.length >= d.max} />
        </Disclosure>
      </Card>
    </div>
  );
}
