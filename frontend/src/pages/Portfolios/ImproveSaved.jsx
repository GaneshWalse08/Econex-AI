import { X } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import DataFooter from '../../components/feedback/DataFooter.jsx';
import { EmptyState, ErrorState, LoadingState } from '../../components/feedback/States.jsx';
import { BeforeAfterTable, FrontierChart, KeepResult, OutcomesTable, SectorDonuts, TradesTable, WeakList } from '../../components/portfolio/ImproveParts.jsx';
import { LimitSelect, SECTOR_LIMITS, STOCK_LIMITS } from '../../components/portfolio/PortfolioParts.jsx';
import { Card, CardHeader } from '../../components/ui/Card.jsx';
import CollapsibleCard from '../../components/ui/CollapsibleCard.jsx';
import { GOALS, frontierReading, improveNotes, improveReading, marketReading } from '../../content/portfolioReadings.js';
import { useAsync } from '../../hooks/useAsync.js';
import { portfolioService } from '../../services/portfolio.service.js';
import { formatNumber } from '../../utils/format.js';

const NO_SWAPS = { add: [], drop: [] };
/** Take a share out (and optionally put another in). A share that was itself swapped in is simply taken back out. */
const without = (s, out, inn) => ({
  add: [...new Set([...s.add.filter((a) => a !== out), ...(inn ? [inn] : [])])],
  drop: s.add.includes(out) ? s.drop : [...new Set([...s.drop, out])],
});

function Results({ d, settings, swaps, onSwap, onDrop, busy }) {
  const notes = improveNotes(d);
  const amount = d.total;
  return (
    <>
      <Card>
        <CardHeader title="What this means" subtitle={`${d.portfolio.name} · goal: ${d.goalLabel}`} explain="improveVerdict" />
        <ul className="space-y-2 text-sm leading-relaxed text-slate-200">{improveReading(d).map((s) => <li key={s}>{s}</li>)}</ul>
        {notes.length > 0 && <ul className="mt-3 space-y-1 rounded-xl border border-amber-400/20 bg-amber-400/[0.05] px-4 py-2.5 text-xs text-amber-200">{notes.map((n) => <li key={n}>{n}</li>)}</ul>}
        {(swaps.add.length > 0 || swaps.drop.length > 0) && (
          <p className="mt-3 text-xs text-sky-200">Includes your changes: {[...swaps.drop.map((s) => `without ${d.names?.[s] ?? s}`), ...swaps.add.map((s) => `with ${d.names?.[s] ?? s}`)].join(', ')}.</p>
        )}
      </Card>
      <Card>
        <CardHeader title="Before and after" subtitle="Money per business type, and the past facts of each mix" explain="improveBeforeAfter" />
        <div className="grid gap-6 lg:grid-cols-2">
          <SectorDonuts before={d.before.facts?.sectors} after={d.after.facts.sectors} />
          <div className="self-start"><BeforeAfterTable before={d.before.facts} after={d.after.facts} /></div>
        </div>
      </Card>
      <Card>
        <CardHeader title="What to sell and buy" subtitle={`To reach “${d.goalLabel}” with ${`₹${formatNumber(amount, 0)}`}`} explain="improveTrades" />
        <TradesTable d={d} />
      </Card>
      <Card>
        <CardHeader title="Shares to look at" subtitle="Flagged by three fixed rules" explain="improveWeak" />
        <WeakList d={d} onSwap={onSwap} onDrop={onDrop} busy={busy} />
      </Card>
      <Card>
        <CardHeader title={`What ₹${formatNumber(amount, 0)} became in the past`} subtitle="Every past 1, 3 and 5-year period" explain="improveOutcomes" />
        <OutcomesTable outcomes={d.outcomes} amount={amount} />
      </Card>
      <CollapsibleCard title="Risk against past return (efficient frontier)" explain="improveFrontier" reading={frontierReading(d.frontier)}>
        <FrontierChart frontier={d.frontier} goal={d.goal} />
      </CollapsibleCard>
      <Card>
        <CardHeader title="Keep the result" />
        <KeepResult key={`${d.goal}-${d.generatedAt}`} d={d} settings={settings} />
        <DataFooter source="Yahoo Finance prices; ESG scores from BRSR filings" asOf={d.pricesAsOf} />
      </Card>
      <CollapsibleCard title="Market conditions used" explain="portfolioMarket" reading={marketReading(d.market)} />
    </>
  );
}

/** Improve a saved portfolio: choose it and a goal, see before and after, the trades, weak shares, past ranges and the frontier. */
export default function ImproveSaved({ initialId }) {
  const list = useAsync(() => portfolioService.list(), []);
  const [picked, setPicked] = useState(initialId ?? null);
  const [goal, setGoal] = useState('balanced_risk');
  const [maxStock, setMaxStock] = useState(0.2);
  const [maxSector, setMaxSector] = useState(0.4);
  const [extra, setExtra] = useState(0);
  const [swaps, setSwaps] = useState(NO_SWAPS);
  const [run, setRun] = useState({ loading: false, error: null, data: null, body: null });
  const portfolios = list.data?.data?.portfolios ?? [];
  const id = portfolios.some((p) => p._id === picked) ? picked : portfolios[0]?._id;

  const analyse = async (s = swaps) => {
    const body = { goal, maxStock, maxSector, extra, add: s.add, drop: s.drop };
    setSwaps(s);
    setRun((r) => ({ ...r, loading: true, error: null, body }));
    try { setRun({ loading: false, error: null, data: await portfolioService.improve(id, body), body }); } catch (e) { setRun({ loading: false, error: e.message, data: null, body }); }
  };
  const reset = () => { setSwaps(NO_SWAPS); setRun({ loading: false, error: null, data: null, body: null }); };

  if (list.loading) return <LoadingState label="Loading your saved portfolios…" />;
  if (list.error) return <ErrorState message={list.error.message} onRetry={list.reload} />;
  if (!portfolios.length) {
    return (
      <Card>
        <EmptyState title="No saved portfolios yet" description="Build one with “New portfolio”, take a Suggested Portfolio, or enter your own shares in My Portfolios. Then come back here to improve it." />
        <p className="mt-2 text-center text-xs"><Link to="/portfolios" className="text-sky-300 hover:text-sky-200">Go to My Portfolios</Link></p>
      </Card>
    );
  }
  const g = GOALS[goal];
  return (
    <>
      <Card>
        <CardHeader title="1. Portfolio and goal" explain="improvePick" />
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1 block text-xs text-slate-400">Saved portfolio</span>
            <select value={id} onChange={(e) => { setPicked(e.target.value); reset(); }} className="w-full rounded-lg border border-white/10 bg-ink-900 px-3 py-2 text-sm text-slate-100">
              {portfolios.map((p) => <option key={p._id} value={p._id}>{p.name} ({p.holdings.length} shares)</option>)}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-xs text-slate-400">Goal</span>
            <select value={goal} onChange={(e) => setGoal(e.target.value)} className="w-full rounded-lg border border-white/10 bg-ink-900 px-3 py-2 text-sm text-slate-100">
              {Object.entries(GOALS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
          </label>
        </div>
        <p className="mt-2 text-xs text-slate-400">{g.text}</p>
        {g.warn && <p className="mt-1 text-xs text-amber-300">{g.warn}</p>}
        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          <LimitSelect label="Most in one stock" term="stockLimit" value={maxStock} options={STOCK_LIMITS} onChange={setMaxStock} />
          <LimitSelect label="Most in one business type" term="sectorLimit" value={maxSector} options={SECTOR_LIMITS} onChange={setMaxSector} />
          <label className="block">
            <span className="mb-1 block text-xs text-slate-400">Add money (₹, optional)</span>
            <input type="number" min={0} step={1000} value={extra} onChange={(e) => setExtra(Math.max(0, Number(e.target.value) || 0))}
              className="w-full rounded-lg border border-white/10 bg-ink-900 px-3 py-2 text-sm text-slate-100 focus:border-brand-500 focus:outline-none" />
          </label>
        </div>
        {(swaps.add.length > 0 || swaps.drop.length > 0) && (
          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
            <span className="text-slate-400">Your changes:</span>
            {swaps.drop.map((s) => <span key={`d${s}`} className="rounded-full border border-loss/30 px-2.5 py-0.5 text-loss">without {s}</span>)}
            {swaps.add.map((s) => <span key={`a${s}`} className="rounded-full border border-gain/30 px-2.5 py-0.5 text-gain">with {s}</span>)}
            <button type="button" onClick={() => analyse(NO_SWAPS)} disabled={run.loading} className="inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-slate-400 hover:text-white">
              <X className="size-3.5" aria-hidden /> Undo changes
            </button>
          </div>
        )}
        <button type="button" onClick={() => analyse()} disabled={!id || run.loading}
          className="mt-4 rounded-lg bg-brand-500 px-4 py-2.5 text-sm font-semibold text-ink-950 hover:bg-brand-400 disabled:opacity-50">
          {run.loading ? 'Analysing…' : 'Analyse'}
        </button>
      </Card>
      {run.loading && <LoadingState label="Reading the price history and comparing the mixes… (up to half a minute)" />}
      {run.error && <ErrorState message={run.error} onRetry={() => analyse()} />}
      {run.data && !run.loading && (
        <Results d={run.data.data} swaps={swaps} busy={run.loading}
          settings={{ maxStock: run.body.maxStock, maxSector: run.body.maxSector }}
          onSwap={(out, inn) => analyse(without(swaps, out, inn))}
          onDrop={(out) => analyse(without(swaps, out))} />
      )}
    </>
  );
}
