import { useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import BenchmarkChart from '../../components/company/BenchmarkChart.jsx';
import DataFooter from '../../components/feedback/DataFooter.jsx';
import { ErrorState, LoadingState } from '../../components/feedback/States.jsx';
import PageIntro from '../../components/help/PageIntro.jsx';
import Badge from '../../components/ui/Badge.jsx';
import { Card, CardHeader } from '../../components/ui/Card.jsx';
import { Disclosure } from '../../components/ui/CollapsibleCard.jsx';
import { GOALS, METHODS, SOURCE, pct } from '../../content/portfolioReadings.js';
import { useAsync } from '../../hooks/useAsync.js';
import { portfolioService } from '../../services/portfolio.service.js';
import { cn } from '../../utils/cn.js';
import { formatDateIST, formatNumber, formatRupee } from '../../utils/format.js';
import { HoldingsEditor } from './MyPortfoliosPage.jsx';

const rupees = (v) => (typeof v === 'number' ? `₹${formatNumber(v, 0)}` : '—');
const signed = (v) => (typeof v === 'number' ? `${v > 0 ? '+' : ''}${pct(v, 1)}` : '—');
const tone = (v) => (typeof v !== 'number' ? 'text-slate-400' : v > 0 ? 'text-gain' : v < 0 ? 'text-loss' : 'text-slate-300');
const WORDS = { stock: 'Your portfolio', market: 'Same money in' };

/** The saved holdings and the NIFTY 50 as one rebased chart (both start at the same value). */
function Track({ p }) {
  const t = p.track;
  if (!t) return <p className="text-xs text-slate-400">The history could not be loaded right now. The shares and today’s value above are still correct.</p>;
  if (t.series.length < 2) return <p className="text-xs text-slate-400">Saved on {formatDateIST(p.startedOn)}. The chart starts after the next trading day closes.</p>;
  const start = t.series[0].value;
  const data = {
    lines: [{ symbol: 'portfolio', name: p.name, role: 'stock', changePct: 100 * t.change }, { symbol: 'nifty', name: 'NIFTY 50', role: 'market', changePct: 100 * t.niftyChange }],
    points: t.series.map((s) => ({ date: s.date, portfolio: (100 * s.value) / start, nifty: (100 * s.nifty) / start })),
  };
  const diff = t.change - t.niftyChange;
  return (
    <>
      <BenchmarkChart data={data} words={WORDS} base={start} />
      <p className="mt-2 text-xs text-slate-300">
        Since {formatDateIST(t.series[0].date)}: your portfolio {signed(t.change)}, the NIFTY 50 {signed(t.niftyChange)}, so it did {pct(Math.abs(diff), 1)} {diff >= 0 ? 'better' : 'worse'} than the market in this time.
        {t.series.length < 60 && ' That is a short time: a few weeks say very little.'}
      </p>
      {t.missing?.length > 0 && <p className="mt-1 text-xs text-amber-300">No price history for: {t.missing.join(', ')}. They are left out of the line.</p>}
    </>
  );
}

function Edit({ p, onSaved }) {
  const [name, setName] = useState(p.name);
  const [rows, setRows] = useState(p.holdings.map((h) => ({ symbol: h.symbol, name: h.name, shares: h.shares })));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const changed = JSON.stringify(rows.map(({ symbol, shares }) => [symbol, shares])) !== JSON.stringify(p.holdings.map((h) => [h.symbol, h.shares]));
  const save = async (e) => {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      const body = { ...(name !== p.name && { name }), ...(changed && { holdings: rows.map(({ symbol, shares }) => ({ symbol, shares })) }) };
      onSaved(await portfolioService.update(p._id, body));
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  };
  return (
    <form onSubmit={save} className="space-y-4">
      <label className="block max-w-xs">
        <span className="mb-1 block text-xs text-slate-400">Name</span>
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60}
          className="w-full rounded-lg border border-white/10 bg-ink-900 px-3 py-2 text-sm text-slate-100 focus:border-brand-500 focus:outline-none" />
      </label>
      <HoldingsEditor rows={rows} setRows={setRows} />
      {changed && <p className="text-xs text-amber-300">Changing the shares starts the record again from the latest closing prices, so old and new results are never mixed.</p>}
      <button type="submit" disabled={busy || !name.trim() || !rows.length || rows.some((r) => r.shares < 1) || (!changed && name === p.name)}
        className="rounded-lg bg-brand-500 px-4 py-2 text-sm font-semibold text-ink-950 hover:bg-brand-400 disabled:opacity-50">
        {busy ? 'Saving…' : 'Save changes'}
      </button>
      {error && <p role="alert" className="text-xs text-loss">{error}</p>}
    </form>
  );
}

function Delete({ id }) {
  const [sure, setSure] = useState(false);
  const [error, setError] = useState(null);
  const navigate = useNavigate();
  const remove = async () => {
    try { await portfolioService.remove(id); navigate('/portfolios'); } catch (e) { setError(e.message); }
  };
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      {!sure ? <button type="button" onClick={() => setSure(true)} className="rounded-lg border border-loss/40 px-3 py-1.5 text-loss hover:bg-loss/10">Delete this portfolio</button> : (
        <>
          <span className="text-slate-300">Delete it for good?</span>
          <button type="button" onClick={remove} className="rounded-lg bg-loss/80 px-3 py-1.5 font-semibold text-white hover:bg-loss">Yes, delete</button>
          <button type="button" onClick={() => setSure(false)} className="rounded-lg border border-white/10 px-3 py-1.5 text-slate-300">Cancel</button>
        </>
      )}
      {error && <p role="alert" className="w-full text-loss">{error}</p>}
    </div>
  );
}

export default function PortfolioDetailPage() {
  const { id } = useParams();
  const done = useLocation().state?.done;
  const res = useAsync(() => portfolioService.get(id), [id]);
  const [fresh, setFresh] = useState(null);
  const p = fresh?.data ?? res.data?.data;
  if (res.loading && !p) return <LoadingState label="Loading the portfolio…" />;
  if (res.error) return <div className="space-y-4"><ErrorState message={res.error.message} onRetry={res.reload} /><Link to="/portfolios" className="text-sm text-sky-300">← My Portfolios</Link></div>;
  if (!p) return null;
  return (
    <div className="space-y-6">
      <PageIntro page="myPortfolios" title={p.name}>
        <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-400">
          <Link to="/portfolios" className="text-sky-300 hover:text-sky-200">← My Portfolios</Link>
          <Badge>{SOURCE[p.source]}</Badge>
          {p.method && (GOALS[p.method] ?? METHODS[p.method]) && <span>{(GOALS[p.method] ?? METHODS[p.method]).label}</span>}
          <span>Followed since {formatDateIST(p.startedOn)}</span>
        </p>
        <Link to={`/portfolios/new?saved=${p._id}`} className="mt-3 inline-flex rounded-lg border border-brand-500/50 bg-brand-500/10 px-3 py-1.5 text-sm font-medium text-brand-200 hover:bg-brand-500/20">
          Improve this portfolio
        </Link>
      </PageIntro>
      {done && <p role="status" className="rounded-xl border border-gain/30 bg-gain/10 px-4 py-2.5 text-sm text-slate-100">{done}</p>}
      <div className="grid gap-4 sm:grid-cols-3">
        <Card><p className="text-xs text-slate-400">Worth today</p><p className="mt-1 text-2xl font-semibold tabular-nums text-white">{rupees(p.valueNow)}</p></Card>
        <Card><p className="text-xs text-slate-400">When saved</p><p className="mt-1 text-2xl font-semibold tabular-nums text-slate-200">{rupees(p.valueAtStart)}</p></Card>
        <Card><p className="text-xs text-slate-400">Change (prices only)</p><p className={cn('mt-1 text-2xl font-semibold tabular-nums', tone(p.change))}>{signed(p.change)}</p></Card>
      </div>
      <Card>
        <CardHeader title="Since you saved it, next to the NIFTY 50" explain="portfolioTrack" />
        <Track p={p} />
      </Card>
      <Card>
        <CardHeader title="Shares" />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-xs">
            <caption className="sr-only">Shares in this portfolio</caption>
            <thead>
              <tr className="text-[11px] text-slate-500">
                {['Company', 'Shares', 'Price when saved', 'Price now', 'Worth now', 'Change'].map((h, i) => <th key={h} className={cn('px-2 py-2 font-medium first:pl-0 last:pr-0', i ? 'text-right' : 'text-left')}>{h}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5 tabular-nums text-slate-200">
              {p.holdings.map((h) => (
                <tr key={h.symbol}>
                  <td className="py-2 pr-2"><Link to={`/stocks/${encodeURIComponent(h.symbol)}`} className="font-medium text-slate-100 hover:text-sky-200">{h.name ?? h.symbol}</Link><span className="block text-[11px] text-slate-500">{h.symbol}</span></td>
                  <td className="px-2 py-2 text-right">{formatNumber(h.shares, 0)}</td>
                  <td className="px-2 py-2 text-right">{formatRupee(h.priceAtStart)}</td>
                  <td className="px-2 py-2 text-right">{formatRupee(h.price)}</td>
                  <td className="px-2 py-2 text-right">{rupees(h.value)}</td>
                  <td className={cn('py-2 pl-2 text-right', tone(h.change))}>{signed(h.change)}</td>
                </tr>
              ))}
              {p.cash > 0 && <tr><td className="py-2 text-slate-400">Cash</td><td /><td /><td /><td className="px-2 py-2 text-right">{rupees(p.cash)}</td><td /></tr>}
            </tbody>
          </table>
        </div>
        <DataFooter source="Yahoo Finance end-of-day prices" asOf={p.track?.latest?.date} />
      </Card>
      <Card>
        <Disclosure heading="h2" title="Rename or change the shares" titleClass="text-sm font-semibold text-slate-100">
          <Edit key={p.updatedAt} p={p} onSaved={setFresh} />
        </Disclosure>
        <div className="mt-5 border-t border-white/5 pt-4"><Delete id={p._id} /></div>
      </Card>
    </div>
  );
}
