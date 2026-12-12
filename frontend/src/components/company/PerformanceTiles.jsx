import { formatPct } from '../../utils/format.js';

const ORDER = [['1W', '1 week'], ['1M', '1 month'], ['3M', '3 months'], ['6M', '6 months'], ['1Y', '1 year'], ['3Y', '3 years'], ['5Y', '5 years'], ['MAX', 'All history']];
const inr = (v) => `₹${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(v)}`;
const day = (iso) => new Intl.DateTimeFormat('en-IN', { month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(iso));

/**
 * Total return for each look-back period (adjusted close, so dividends and splits are included),
 * the yearly rate (CAGR) for a year or more, and what ₹10,000 invested then would be worth now.
 * Tiles instead of bars: one very long period (e.g. +470%) would otherwise flatten all the others.
 */
export default function PerformanceTiles({ performance }) {
  const items = ORDER.filter(([k]) => performance?.[k]?.returnPct != null);
  const missing = ORDER.filter(([k]) => performance?.[k] && performance[k].returnPct == null).map(([, l]) => l);
  return (
    <div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-8">
        {items.map(([k, label]) => {
          const p = performance[k];
          const up = p.returnPct >= 0;
          return (
            <div key={k} className="rounded-lg border border-white/5 bg-ink-900/60 px-3 py-2.5">
              <p className="text-[11px] text-slate-400">{label}</p>
              <p className={`text-base font-semibold tabular-nums ${up ? 'text-gain' : 'text-loss'}`}>{up ? '▲' : '▼'} {formatPct(p.returnPct, 1)}</p>
              <p className="text-[11px] tabular-nums text-slate-400">{p.annualizedPct != null && k !== '1Y' ? `${formatPct(p.annualizedPct, 1)} a year` : ' '}</p>
              <p className="mt-1 text-[11px] tabular-nums text-slate-500" title={p.from ? `Invested on ${p.from}` : undefined}>₹10,000 → <span className="text-slate-300">{inr(10000 * (1 + p.returnPct / 100))}</span></p>
              {k === 'MAX' && p.from && <p className="text-[10px] text-slate-500">since {day(p.from)}</p>}
            </div>
          );
        })}
      </div>
      {missing.length > 0 && <p className="mt-2 text-[11px] text-slate-500">Not shown (price history too short): {missing.join(', ')}</p>}
    </div>
  );
}
