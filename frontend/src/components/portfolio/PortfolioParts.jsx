import { Plus, Search, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { EmptyState, ErrorState, LoadingState } from '../feedback/States.jsx';
import Term from '../help/Term.jsx';
import { METHODS, pastReading, pct } from '../../content/portfolioReadings.js';
import { useAsync } from '../../hooks/useAsync.js';
import { useDebounce } from '../../hooks/useDebounce.js';
import { portfolioService } from '../../services/portfolio.service.js';
import { stockService } from '../../services/stock.service.js';
import { cn } from '../../utils/cn.js';
import { formatDateIST, formatNumber, formatRupee } from '../../utils/format.js';

const rupees = (v) => (typeof v === 'number' ? `₹${formatNumber(v, 0)}` : '—');
const TH = ({ children, left, className }) => <th className={cn('px-2 py-2 font-medium first:pl-0 last:pr-0', left ? 'text-left' : 'text-right', className)}>{children}</th>;
const TD = ({ children, left, className }) => <td className={cn('px-2 py-2 tabular-nums first:pl-0 last:pr-0', left ? 'text-left' : 'text-right', className)}>{children}</td>;

/** Search box: type a name or symbol, press Add. `have` is the set already chosen. */
export function StockSearch({ have, onAdd, max = 40 }) {
  const [text, setText] = useState('');
  const q = useDebounce(text.trim());
  const [results, setResults] = useState([]);
  const [error, setError] = useState(null);
  useEffect(() => {
    if (!q) { setResults([]); return undefined; }
    let live = true;
    stockService.list({ search: q, limit: 6, sort: 'marketCap', order: 'desc' })
      .then((r) => live && setResults(r.data.items)).catch((e) => live && setError(e.message));
    return () => { live = false; };
  }, [q]);
  const full = have.size >= max;
  return (
    <div>
      <label className="relative block max-w-md">
        <span className="sr-only">Search a company to add</span>
        <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-500" aria-hidden />
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Type a company name or symbol, e.g. Infosys or TCS" disabled={full}
          className="w-full rounded-lg border border-white/10 bg-ink-900 py-2.5 pl-9 pr-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-brand-500 focus:outline-none disabled:opacity-50" />
      </label>
      {full && <p className="mt-1 text-xs text-amber-300">At most {max} stocks.</p>}
      {q && !full && (
        <ul className="mt-2 max-w-md divide-y divide-white/5 rounded-lg border border-white/10 bg-ink-900" aria-label="Search results">
          {results.length === 0 && <li className="px-3 py-2 text-xs text-slate-500">No matching stock</li>}
          {results.map((r) => (
            <li key={r.symbol} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
              <span className="min-w-0"><span className="font-medium text-slate-100">{r.symbol}</span> <span className="text-xs text-slate-500">{r.name}</span></span>
              {have.has(r.symbol) ? <span className="text-xs text-slate-500">Added</span> : (
                <button type="button" onClick={() => { onAdd({ symbol: r.symbol, name: r.name }); setText(''); }} aria-label={`Add ${r.symbol}`}
                  className="inline-flex shrink-0 items-center gap-1 rounded-md bg-brand-500/15 px-2.5 py-1 text-xs font-medium text-brand-300 hover:bg-brand-500/25">
                  <Plus className="size-3.5" aria-hidden /> Add
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {error && <p role="alert" className="mt-2 text-sm text-loss">{error}</p>}
    </div>
  );
}

export const STOCK_LIMITS = [0.1, 0.15, 0.2, 0.25, 0.35, 0.5];
export const SECTOR_LIMITS = [0.25, 0.4, 0.6, 1];
const limitLabel = (v) => (v === 1 ? 'No limit' : `${Math.round(v * 100)}%`);

/** A limit as a dropdown, with its glossary term on the label. */
export function LimitSelect({ label: text, term, align, value, options, onChange }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs text-slate-400"><Term k={term} align={align}>{text}</Term></span>
      <select value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-full rounded-lg border border-white/10 bg-ink-900 px-3 py-2 text-sm text-slate-100">
        {options.map((o) => <option key={o} value={o}>{limitLabel(o)}</option>)}
      </select>
    </label>
  );
}

/** A chosen stock as a removable chip, optionally with a "Keep" switch. */
export function StockChip({ stock, onRemove, keep, onKeep }) {
  return (
    <li className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-ink-900 py-1 pl-3 pr-1 text-xs">
      <span className="text-slate-100" title={stock.name ?? stock.symbol}>{stock.symbol}</span>
      {onKeep && (
        <label className="inline-flex items-center gap-1 text-[11px] text-slate-400">
          <input type="checkbox" checked={keep} onChange={(e) => onKeep(e.target.checked)} className="accent-brand-500" />
          <Term k="keepStock" align="right">Keep</Term>
        </label>
      )}
      <button type="button" onClick={onRemove} aria-label={`Remove ${stock.symbol}`} className="rounded-full p-1 text-slate-400 hover:bg-white/10 hover:text-white">
        <X className="size-3.5" aria-hidden />
      </button>
    </li>
  );
}

const ROWS = [
  ['Ups and downs a year', 'upsAndDowns', (r) => pct(r.facts.volatility, 1)],
  ['Worst fall, last 3 years', 'worstFall', (r) => pct(r.facts.worstFall, 1)],
  ['ESG score', 'esgScore', (r) => (r.facts.esgScore == null ? '—' : `${r.facts.esgScore.toFixed(1)}${r.facts.esgCovered < 0.999 ? '*' : ''}`)],
  ['Stocks bought', null, (r) => r.holdings.length],
  ['Most in one stock', 'stockLimit', (r) => pct(Math.max(...r.holdings.map((h) => h.weight)), 1)],
  ['Cash left over', 'wholeShares', (r) => rupees(r.cash)],
];

/** The mixes side by side; the chosen column is highlighted. */
export function CompareTable({ result, order, chosen, onChoose }) {
  const cols = order.filter((m) => result.methods[m]);
  const partial = cols.some((m) => result.methods[m].facts?.esgCovered < 0.999);
  return (
    <div>
      <div role="radiogroup" aria-label="Choose a mix" className="mb-3 flex flex-wrap gap-2">
        {cols.map((m) => (
          <button key={m} type="button" role="radio" aria-checked={chosen === m} onClick={() => onChoose(m)} disabled={Boolean(result.methods[m].error)}
            className={cn('rounded-lg border px-3 py-1.5 text-xs font-medium disabled:opacity-40', chosen === m ? 'border-brand-500/60 bg-brand-500/15 text-brand-200' : 'border-white/10 text-slate-300 hover:border-white/25')}>
            {METHODS[m]?.label ?? m}
          </button>
        ))}
      </div>
      <p className="mb-3 text-xs text-slate-400">{METHODS[chosen]?.text}</p>
      {/* Scrolls sideways only on small screens: a scroll box would also clip the term pop-ups below the table. */}
      <div className="max-sm:overflow-x-auto">
        <table className={`w-full ${cols.length > 2 ? 'min-w-[480px]' : 'min-w-[280px]'} text-xs`}>
          <caption className="sr-only">The mixes compared</caption>
          <thead><tr className="text-[11px] text-slate-500"><TH left>From past prices</TH>{cols.map((m) => <TH key={m} className={chosen === m ? 'text-brand-300' : ''}>{METHODS[m]?.label ?? m}</TH>)}</tr></thead>
          <tbody className="divide-y divide-white/5">
            {ROWS.map(([label, term, fmt]) => (
              <tr key={label}>
                <TD left className="text-slate-300">{term ? <Term k={term}>{label}</Term> : label}</TD>
                {cols.map((m) => {
                  const r = result.methods[m];
                  return <TD key={m} className={chosen === m ? 'font-semibold text-slate-100' : 'text-slate-300'}>{r.error ? '—' : fmt(r)}</TD>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {partial && <p className="mt-1 text-[11px] text-slate-500">* Some shares have no ESG score; the score covers the others only.</p>}
      {cols.filter((m) => result.methods[m].error).map((m) => <p key={m} className="mt-1 text-xs text-amber-300">{METHODS[m].label}: {result.methods[m].error}</p>)}
    </div>
  );
}

/** Whole shares to buy for one mix. */
export function HoldingsTable({ mix, sectors = {} }) {
  const amount = mix.invested + mix.cash;
  const risk = mix.facts?.riskShare ?? {};
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[560px] text-xs">
        <caption className="pb-2 text-left text-slate-400">{formatRupee(amount)} split into whole shares at the latest closing prices</caption>
        <thead>
          <tr className="text-[11px] text-slate-500">
            <TH left>Company</TH><TH>Shares</TH><TH>Price</TH><TH>Amount</TH><TH>Of the money</TH><TH><Term k="riskShare" align="right">Of the risk</Term></TH>
          </tr>
        </thead>
        <tbody className="divide-y divide-white/5 text-slate-200">
          {mix.holdings.map((h) => (
            <tr key={h.symbol}>
              <TD left>
                <Link to={`/stocks/${encodeURIComponent(h.symbol)}`} className="font-medium text-slate-100 hover:text-sky-200">{h.name ?? h.symbol}</Link>
                <span className="block text-[11px] text-slate-500">{h.symbol}{sectors[h.symbol] ? ` · ${sectors[h.symbol]}` : ''}</span>
              </TD>
              <TD>{formatNumber(h.shares, 0)}</TD><TD>{formatRupee(h.price)}</TD><TD>{rupees(h.value)}</TD><TD>{pct(h.weight, 1)}</TD>
              <TD className="text-slate-400">{pct(risk[h.symbol], 0)}</TD>
            </tr>
          ))}
          <tr><TD left className="text-slate-400">Cash left over</TD><TD /><TD /><TD>{rupees(mix.cash)}</TD><TD>{pct(mix.cash / amount, 1)}</TD><TD /></tr>
        </tbody>
      </table>
      {mix.notBought?.length > 0 && <p className="mt-2 text-xs text-amber-300">Not bought, because one share costs more than its part of the money: {mix.notBought.join(', ')}. A larger amount would include them.</p>}
    </div>
  );
}

/** Share of the money per business type, as plain bars (one hue: it is a single measure). */
export function SectorMix({ sectors }) {
  return (
    <ul className="space-y-1.5" aria-label="Money per business type">
      {sectors.map((s) => (
        <li key={s.sector} className="grid grid-cols-[minmax(0,10rem)_1fr_3rem] items-center gap-3 text-xs">
          <span className="truncate text-slate-300" title={s.sector}>{s.sector}</span>
          <span className="h-2 rounded-full bg-white/5"><span className="block h-2 rounded-full bg-brand-500/70" style={{ width: `${Math.max(2, 100 * s.weight)}%` }} /></span>
          <span className="text-right tabular-nums text-slate-300">{pct(s.weight, 0)}</span>
        </li>
      ))}
    </ul>
  );
}

/** Name the mix and save it to My Portfolios. */
export function SavePortfolio({ mix, method, source, settings, defaultName }) {
  const [name, setName] = useState(defaultName);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const navigate = useNavigate();
  const save = async (e) => {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      const res = await portfolioService.create({ name, source, method, cash: mix.cash, settings, holdings: mix.holdings.map(({ symbol, shares }) => ({ symbol, shares })) });
      navigate(`/portfolios/${res.data._id}`);
    } catch (err) { setError(err.message); setBusy(false); }
  };
  return (
    <form onSubmit={save} className="flex flex-wrap items-end gap-2">
      <label className="block min-w-0 flex-1 sm:max-w-xs">
        <span className="mb-1 block text-xs text-slate-400">Name</span>
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} required
          className="w-full rounded-lg border border-white/10 bg-ink-900 px-3 py-2 text-sm text-slate-100 focus:border-brand-500 focus:outline-none" />
      </label>
      <button type="submit" disabled={busy || !name.trim()} className="rounded-lg bg-brand-500 px-4 py-2 text-sm font-semibold text-ink-950 hover:bg-brand-400 disabled:opacity-50">
        {busy ? 'Saving…' : 'Save to My Portfolios'}
      </button>
      {error && <p role="alert" className="w-full text-xs text-loss">{error}</p>}
      <p className="w-full text-[11px] text-slate-500">Saving keeps a record to follow. Nothing is bought.</p>
    </form>
  );
}

const PAST_ORDER = ['equal', 'min_risk', 'balanced_risk', 'max_sharpe', 'nifty50'];

/** The 2018–2026 test of the methods: a sentence, then the numbers. */
export function PastTest() {
  const res = useAsync(() => portfolioService.evaluation(), []);
  const d = res.data?.data;
  if (res.loading) return <LoadingState label="Loading the past test…" />;
  if (res.error) return <ErrorState message={res.error.message} onRetry={res.reload} />;
  if (!d) return <EmptyState title="Not tested yet" />;
  const by = Object.fromEntries(d.methods.map((m) => [m.model, m.results]));
  const periods = by.equal.all && by.equal.periods;
  return (
    <div className="space-y-4 text-xs text-slate-300">
      <p className="leading-relaxed">{pastReading(d)}</p>
      <div className="max-md:overflow-x-auto">
        <table className="w-full min-w-[620px] text-xs">
          <caption className="pb-2 text-left text-slate-400">{formatDateIST(d.info.from)} to {formatDateIST(d.info.to)}, rebuilt every month, after 0.2% trading costs</caption>
          <thead>
            <tr className="text-[11px] text-slate-500">
              <TH left>Method</TH><TH>A year</TH><TH><Term k="upsAndDowns" align="right">Ups and downs</Term></TH>
              <TH><Term k="returnPerRisk" align="right">Return per risk</Term></TH><TH><Term k="worstFall" align="right">Worst fall</Term></TH><TH>Traded a year</TH>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5 text-slate-200">
            {PAST_ORDER.filter((m) => by[m]).map((m) => {
              const a = by[m].all;
              return (
                <tr key={m}>
                  <TD left className="text-slate-100">{METHODS[m]?.label ?? m}</TD><TD>{pct(a.perYear, 1)}</TD><TD>{pct(a.volatility, 1)}</TD>
                  <TD>{a.returnPerRisk == null ? "—" : a.returnPerRisk.toFixed(2)}</TD><TD>{pct(a.worstFall, 1)}</TD><TD className="text-slate-400">{by[m].tradedPerYear == null ? '—' : pct(by[m].tradedPerYear, 0)}</TD>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {periods?.length > 0 && (
        <div className="max-md:overflow-x-auto">
          <table className="w-full min-w-[520px] text-xs">
            <caption className="pb-2 text-left text-slate-400">Ups and downs in each period: is the difference steady, or one lucky stretch?</caption>
            <thead><tr className="text-[11px] text-slate-500"><TH left>Method</TH>{periods.map((p) => <TH key={p.from}>{p.from.slice(0, 4)}–{p.to.slice(0, 4)}</TH>)}</tr></thead>
            <tbody className="divide-y divide-white/5 text-slate-200">
              {PAST_ORDER.filter((m) => by[m]).map((m) => (
                <tr key={m}><TD left className="text-slate-100">{METHODS[m]?.label ?? m}</TD>{by[m].periods.map((p) => <TD key={p.from}>{pct(p.volatility, 1)} · {pct(p.perYear, 1)} a year</TD>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <ul className="list-disc space-y-1 pl-4 text-[11px] text-amber-300/90">
        {d.notes.map((n) => <li key={n}>{n.replace("Today's list of companies is used for the past (survivorship bias)", 'Today’s list of companies is used for the past')}</li>)}
      </ul>
      <p className="text-[11px] text-slate-500">ESG-tilted is not in this test: ESG scores exist for FY26 only, so testing it on 2018 would look into the future. <Term k="survivorship">Why the past looks too good</Term>.</p>
    </div>
  );
}
