import { useState } from 'react';
import { useSearchParams } from 'react-router';
import DataFooter from '../../components/feedback/DataFooter.jsx';
import { ErrorState, LoadingState } from '../../components/feedback/States.jsx';
import PageIntro from '../../components/help/PageIntro.jsx';
import { CompareTable, HoldingsTable, LimitSelect as Select, PastTest, SECTOR_LIMITS, STOCK_LIMITS, SavePortfolio, SectorMix, StockChip, StockSearch } from '../../components/portfolio/PortfolioParts.jsx';
import { Card, CardHeader } from '../../components/ui/Card.jsx';
import CollapsibleCard, { Disclosure } from '../../components/ui/CollapsibleCard.jsx';
import { leftOutReading, marketReading, mixReading } from '../../content/portfolioReadings.js';
import { useAsync } from '../../hooks/useAsync.js';
import { investorService, recoService } from '../../services/reco.service.js';
import { portfolioService } from '../../services/portfolio.service.js';
import { watchlistService } from '../../services/watchlist.service.js';
import { cn } from '../../utils/cn.js';
import { formatDateIST } from '../../utils/format.js';
import ImproveSaved from './ImproveSaved.jsx';

const ORDER = ['equal', 'min_risk', 'balanced_risk', 'esg_tilt'];

/** Shortcuts: start from the Module 8 list or from the watchlist. */
function Starters({ onPick }) {
  const [busy, setBusy] = useState(null);
  const [note, setNote] = useState(null);
  const load = async (which) => {
    setBusy(which); setNote(null);
    try {
      if (which === 'reco') {
        const r = await recoService.list();
        if (!r.data) setNote('Create your investor profile first (Investor Profile page).');
        else onPick(r.data.methods.hybrid.map((i) => ({ symbol: i.symbol, name: i.name })));
      } else {
        const r = await watchlistService.list();
        if (!r.data.items.length) setNote('Your watchlist is empty.');
        else onPick(r.data.items.map((i) => ({ symbol: i.symbol, name: i.quote?.name ?? null })));
      }
    } catch (e) { setNote(e.message); } finally { setBusy(null); }
  };
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      <span className="text-slate-400">Or start from:</span>
      <button type="button" disabled={Boolean(busy)} onClick={() => load('reco')} className="rounded-lg border border-white/10 px-3 py-1.5 text-slate-200 hover:border-brand-500/50 disabled:opacity-50">{busy === 'reco' ? 'Loading…' : 'My recommendations'}</button>
      <button type="button" disabled={Boolean(busy)} onClick={() => load('watch')} className="rounded-lg border border-white/10 px-3 py-1.5 text-slate-200 hover:border-brand-500/50 disabled:opacity-50">{busy === 'watch' ? 'Loading…' : 'My watchlist'}</button>
      {note && <span role="status" className="text-amber-300">{note}</span>}
    </div>
  );
}

function Results({ res, amount, settings }) {
  const [chosen, setChosen] = useState('balanced_risk');
  const r = res.data;
  const mix = r.methods[chosen]?.holdings ? r.methods[chosen] : r.methods.equal;
  const notes = leftOutReading(r, r.names);
  return (
    <>
      {notes.length > 0 && <ul className="space-y-1 rounded-xl border border-amber-400/20 bg-amber-400/[0.05] px-4 py-2.5 text-xs text-amber-200">{notes.map((n) => <li key={n}>{n}</li>)}</ul>}
      <Card>
        <CardHeader title="Four ways to split your money" subtitle="Choose one; the shares to buy are below" explain="portfolioCompare" />
        <CompareTable result={r} order={ORDER} chosen={mix.method} onChoose={setChosen} />
        <p className="mt-3 text-xs leading-relaxed text-slate-300">{mixReading(mix, amount)}</p>
      </Card>
      <Card>
        <CardHeader title={`What to buy: ${mix.label}`} explain="portfolioHoldings" />
        <HoldingsTable mix={mix} sectors={r.sectors} />
        <Disclosure className="mt-4" title="Money per business type"><SectorMix sectors={mix.facts.sectors} /></Disclosure>
        <div className="mt-5 border-t border-white/5 pt-4">
          <SavePortfolio key={mix.method} mix={mix} method={mix.method} source="optimizer" settings={settings} defaultName={`${mix.label}, ${formatDateIST(r.pricesAsOf)}`} />
        </div>
        <DataFooter source="Yahoo Finance prices; ESG scores from BRSR filings" asOf={r.pricesAsOf} />
      </Card>
      <CollapsibleCard title="Market conditions used" explain="portfolioMarket" reading={marketReading(r.market)} />
    </>
  );
}

const MODES = [['new', 'New portfolio'], ['improve', 'Improve a saved portfolio']];

export default function OptimizerPage() {
  const [params, setParams] = useSearchParams();
  const saved = params.get('saved');
  const mode = params.get('mode') === 'improve' || saved ? 'improve' : 'new';
  const setMode = (m) => setParams(m === 'improve' ? { mode: 'improve' } : {}, { replace: true });
  return (
    <div className="space-y-6">
      <PageIntro page={mode === 'improve' ? 'improvePortfolio' : 'portfolioOptimizer'} title="Portfolio Optimizer" />
      <p className="rounded-xl border border-amber-400/20 bg-amber-400/[0.05] px-4 py-2.5 text-xs text-amber-200">
        A tool for your own research, not investment advice. The mixes are built from past prices; nobody can promise a return. ECONEX never buys or sells for you.
      </p>
      <div role="tablist" aria-label="What to optimise" className="flex flex-wrap gap-2">
        {MODES.map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={mode === k} onClick={() => setMode(k)}
            className={cn('rounded-lg border px-4 py-2 text-sm font-medium', mode === k ? 'border-brand-500/60 bg-brand-500/15 text-brand-200' : 'border-white/10 text-slate-300 hover:border-white/25')}>
            {l}
          </button>
        ))}
      </div>
      {mode === 'improve' ? <ImproveSaved key={saved ?? 'any'} initialId={saved} /> : <NewPortfolio />}
      <CollapsibleCard title="How the methods were tested on 2018–2026" explain="portfolioTests"><PastTest /></CollapsibleCard>
    </div>
  );
}

function NewPortfolio() {
  const profile = useAsync(() => investorService.get(), []);
  const [stocks, setStocks] = useState([]);
  const [keep, setKeep] = useState(new Set());
  const [amount, setAmount] = useState(null);
  const [maxStock, setMaxStock] = useState(0.2);
  const [maxSector, setMaxSector] = useState(0.4);
  const [run, setRun] = useState({ loading: false, error: null, data: null, body: null });
  const have = new Set(stocks.map((s) => s.symbol));
  const money = amount ?? profile.data?.data?.profile?.amount ?? 100000;
  const addMany = (list) => setStocks((cur) => [...cur, ...list.filter((s) => !cur.some((c) => c.symbol === s.symbol))].slice(0, 40));
  const remove = (symbol) => { setStocks((cur) => cur.filter((s) => s.symbol !== symbol)); setKeep((k) => { const n = new Set(k); n.delete(symbol); return n; }); };
  const build = async () => {
    const body = { symbols: stocks.map((s) => s.symbol), keep: [...keep], amount: money, maxStock, maxSector };
    setRun({ loading: true, error: null, data: null, body });
    try { setRun({ loading: false, error: null, data: await portfolioService.optimize(body), body }); } catch (e) { setRun({ loading: false, error: e.message, data: null, body }); }
  };
  return (
    <>
      <Card>
        <CardHeader title="1. Choose the shares" subtitle={`${stocks.length} chosen (2 to 40)`} explain="portfolioPick" />
        <div className="space-y-3">
          <StockSearch have={have} onAdd={(s) => addMany([s])} />
          <Starters onPick={addMany} />
          {stocks.length > 0 && (
            <ul className="flex flex-wrap gap-2" aria-label="Chosen shares">
              {stocks.map((s) => <StockChip key={s.symbol} stock={s} onRemove={() => remove(s.symbol)} keep={keep.has(s.symbol)}
                onKeep={(on) => setKeep((k) => { const n = new Set(k); if (on) n.add(s.symbol); else n.delete(s.symbol); return n; })} />)}
            </ul>
          )}
          {stocks.length > 0 && <button type="button" onClick={() => { setStocks([]); setKeep(new Set()); }} className="text-xs text-slate-400 hover:text-white">Clear all</button>}
        </div>
      </Card>
      <Card>
        <CardHeader title="2. Amount and limits" explain="portfolioLimits" />
        <div className="grid gap-4 sm:grid-cols-3">
          <label className="block">
            <span className="mb-1 block text-xs text-slate-400">Amount (₹)</span>
            <input type="number" min={1000} step={1000} value={money} onChange={(e) => setAmount(e.target.value === '' ? 0 : Number(e.target.value))}
              className="w-full rounded-lg border border-white/10 bg-ink-900 px-3 py-2 text-sm text-slate-100 focus:border-brand-500 focus:outline-none" />
          </label>
          <Select label="Most in one stock" term="stockLimit" value={maxStock} options={STOCK_LIMITS} onChange={setMaxStock} />
          <Select label="Most in one business type" term="sectorLimit" align="right" value={maxSector} options={SECTOR_LIMITS} onChange={setMaxSector} />
        </div>
        <button type="button" onClick={build} disabled={stocks.length < 2 || money < 1000 || run.loading}
          className="mt-4 rounded-lg bg-brand-500 px-4 py-2.5 text-sm font-semibold text-ink-950 hover:bg-brand-400 disabled:opacity-50">
          {run.loading ? 'Building…' : 'Build portfolios'}
        </button>
        {stocks.length < 2 && <p className="mt-2 text-xs text-slate-500">Choose at least 2 shares.</p>}
        {money < 1000 && <p className="mt-2 text-xs text-amber-300">The amount must be at least ₹1,000.</p>}
      </Card>
      {run.loading && <LoadingState label="Reading 12 months of prices and building four mixes… (up to half a minute)" />}
      {run.error && <ErrorState message={run.error} onRetry={build} />}
      {run.data && <Results res={run.data} amount={run.body.amount} settings={{ amount: run.body.amount, maxStock: run.body.maxStock, maxSector: run.body.maxSector, keep: run.body.keep }} />}
    </>
  );
}
