import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { EmptyState, ErrorState, LoadingState } from '../../components/feedback/States.jsx';
import PageIntro from '../../components/help/PageIntro.jsx';
import MixResult from '../../components/portfolio/MixResult.jsx';
import { LimitSelect as Select, SECTOR_LIMITS, STOCK_LIMITS, startLimits, StockChip, StockSearch } from '../../components/portfolio/PortfolioParts.jsx';
import { Card, CardHeader } from '../../components/ui/Card.jsx';
import { Disclosure } from '../../components/ui/CollapsibleCard.jsx';
import { CHOICES } from '../../content/portfolioReadings.js';
import { useAsync } from '../../hooks/useAsync.js';
import { investorService, recoService } from '../../services/reco.service.js';
import { portfolioService } from '../../services/portfolio.service.js';
import { watchlistService } from '../../services/watchlist.service.js';
import { cn } from '../../utils/cn.js';
import ImproveSaved from './ImproveSaved.jsx';

const ORDER = ['balanced_risk', 'min_risk', 'esg_tilt', 'equal'];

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

const MODES = [['improve', 'Improve my portfolio'], ['new', 'Build a new one']];

export default function OptimizerPage() {
  const [params, setParams] = useSearchParams();
  const list = useAsync(() => portfolioService.list(), []);
  const portfolios = list.data?.data?.portfolios ?? [];
  const saved = params.get('saved');
  const asked = saved ? 'improve' : params.get('mode');
  // Without a choice: someone with a saved portfolio sees what to improve, everyone else builds a first one.
  const mode = asked === 'improve' || asked === 'new' ? asked : portfolios.length ? 'improve' : 'new';
  const waiting = list.loading && asked !== 'new';
  return (
    <div className="space-y-6">
      <PageIntro page={mode === 'improve' ? 'improvePortfolio' : 'portfolioOptimizer'} title="Portfolio Optimizer">
        <p className="mt-1 text-xs text-slate-500">For learning, not investment advice. ECONEX never buys or sells for you.</p>
      </PageIntro>
      {waiting ? <LoadingState label="Loading your saved portfolios…" /> : (
        <>
          <div role="tablist" aria-label="What do you want to do?" className="grid max-w-md grid-cols-2 gap-1 rounded-xl border border-white/10 bg-ink-900 p-1">
            {MODES.map(([k, l]) => (
              <button key={k} type="button" role="tab" aria-selected={mode === k} onClick={() => setParams({ mode: k }, { replace: true })}
                className={cn('rounded-lg px-3 py-2 text-sm font-medium', mode === k ? 'bg-brand-500/20 text-brand-200' : 'text-slate-300 hover:text-white')}>
                {l}
              </button>
            ))}
          </div>
          {mode === 'new' && <NewPortfolio />}
          {mode === 'improve' && list.error && <ErrorState message={list.error.message} onRetry={list.reload} />}
          {mode === 'improve' && !list.error && (portfolios.length ? <ImproveSaved key={saved ?? 'any'} portfolios={portfolios} initialId={saved} /> : (
            <Card>
              <EmptyState title="No saved portfolios yet" description="Enter the shares you own, and ECONEX shows what you could improve." />
              <div className="flex flex-wrap justify-center gap-2">
                <Link to="/portfolios" className="rounded-lg bg-brand-500 px-4 py-2 text-sm font-semibold text-ink-950 hover:bg-brand-400">Enter my shares</Link>
                <button type="button" onClick={() => setParams({ mode: 'new' }, { replace: true })} className="rounded-lg border border-white/10 px-4 py-2 text-sm font-medium text-slate-200 hover:border-brand-500/50">Build a new one</button>
              </div>
            </Card>
          ))}
        </>
      )}
    </div>
  );
}

function NewPortfolio() {
  const profile = useAsync(() => investorService.get(), []);
  const [stocks, setStocks] = useState([]);
  const [keep, setKeep] = useState(new Set());
  const [amount, setAmount] = useState(null);
  const [limits, setLimits] = useState({}); // only what the user chose; the rest follows the number of companies
  const [run, setRun] = useState({ loading: false, error: null, data: null, body: null });
  const { maxStock, maxSector } = { ...startLimits(stocks.length), ...limits };
  const have = new Set(stocks.map((s) => s.symbol));
  const money = amount ?? profile.data?.data?.profile?.amount ?? 100000;
  const addMany = (list) => setStocks((cur) => [...cur, ...list.filter((s) => !cur.some((c) => c.symbol === s.symbol))].slice(0, 40));
  const remove = (symbol) => { setStocks((cur) => cur.filter((s) => s.symbol !== symbol)); setKeep((k) => { const n = new Set(k); n.delete(symbol); return n; }); };
  const build = async () => {
    const body = { symbols: stocks.map((s) => s.symbol), keep: [...keep], amount: money, maxStock, maxSector };
    setRun({ loading: true, error: null, data: null, body, own: Object.keys(limits).length > 0 });
    try { setRun({ loading: false, error: null, data: await portfolioService.optimize(body), body, own: Object.keys(limits).length > 0 }); } catch (e) { setRun({ loading: false, error: e.message, data: null, body }); }
  };
  return (
    <>
      <Card>
        <CardHeader title="1. Which companies?" subtitle={stocks.length ? `${stocks.length} chosen` : 'Choose at least 2'} />
        <div className="space-y-3">
          <StockSearch have={have} onAdd={(s) => addMany([s])} />
          <Starters onPick={addMany} />
          {stocks.length > 0 && (
            <ul className="flex flex-wrap gap-2" aria-label="Chosen shares">
              {stocks.map((s) => <StockChip key={s.symbol} stock={s} onRemove={() => remove(s.symbol)} />)}
            </ul>
          )}
          {stocks.length > 0 && <button type="button" onClick={() => { setStocks([]); setKeep(new Set()); }} className="text-xs text-slate-400 hover:text-white">Clear all</button>}
        </div>
      </Card>
      <Card>
        <CardHeader title="2. How much money?" />
        <label className="block max-w-xs">
          <span className="sr-only">Amount (₹)</span>
          <span className="flex items-center gap-2 rounded-lg border border-white/10 bg-ink-900 px-3 focus-within:border-brand-500">
            <span className="text-slate-400" aria-hidden>₹</span>
            <input type="number" min={1000} step={1000} value={money} onChange={(e) => setAmount(e.target.value === '' ? 0 : Number(e.target.value))} className="w-full bg-transparent py-2.5 text-base text-slate-100 focus:outline-none" />
          </span>
        </label>
        <Disclosure className="mt-4" title="More options (you can skip this)">
          <div className="grid max-w-xl gap-4 sm:grid-cols-2">
            <Select label="Most in one company" term="stockLimit" value={maxStock} options={STOCK_LIMITS} onChange={(v) => setLimits({ ...limits, maxStock: v })} />
            <Select label="Most in one business type" term="sectorLimit" value={maxSector} options={SECTOR_LIMITS} onChange={(v) => setLimits({ ...limits, maxSector: v })} />
          </div>
          {stocks.length > 0 && (
            <fieldset className="mt-4">
              <legend className="mb-2 text-xs text-slate-400">Companies that must be in it</legend>
              <div className="flex flex-wrap gap-x-4 gap-y-2">
                {stocks.map((x) => (
                  <label key={x.symbol} className="inline-flex items-center gap-1.5 text-xs text-slate-300">
                    <input type="checkbox" checked={keep.has(x.symbol)} className="accent-brand-500"
                      onChange={(e) => { const on = e.target.checked; setKeep((k) => { const n = new Set(k); if (on) n.add(x.symbol); else n.delete(x.symbol); return n; }); }} />{x.name ?? x.symbol}
                  </label>
                ))}
              </div>
            </fieldset>
          )}
        </Disclosure>
        <button type="button" onClick={build} disabled={stocks.length < 2 || money < 1000 || run.loading}
          className="mt-4 rounded-lg bg-brand-500 px-4 py-2.5 text-sm font-semibold text-ink-950 hover:bg-brand-400 disabled:opacity-50">
          {run.loading ? 'Building…' : 'Build my portfolio'}
        </button>
        {stocks.length < 2 && <p className="mt-2 text-xs text-slate-500">Choose at least 2 shares.</p>}
        {money < 1000 && <p className="mt-2 text-xs text-amber-300">The amount must be at least ₹1,000.</p>}
      </Card>
      {run.loading && <LoadingState label="Building your portfolio… (can take up to half a minute)" />}
      {run.error && <ErrorState message={run.error} onRetry={build} />}
      {run.data && <MixResult key={run.data.data.generatedAt} r={run.data.data} order={ORDER} start="balanced_risk" ownLimits={run.own} amount={run.body.amount} source="optimizer" nameFor={(m) => `My ${CHOICES[m].mix.toLowerCase()} portfolio`}
        settings={{ amount: run.body.amount, maxStock: run.body.maxStock, maxSector: run.body.maxSector, keep: run.body.keep }} />}
    </>
  );
}
