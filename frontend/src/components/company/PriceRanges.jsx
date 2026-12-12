import { formatPrice } from '../../utils/format.js';
import InfoTip from './InfoTip.jsx';

const ROWS = [
  ['1W', 'Past week'], ['1M', 'Past month'], ['3M', 'Past 3 months'], ['6M', 'Past 6 months'],
  ['52W', 'Past 52 weeks'], ['3Y', 'Past 3 years'], ['5Y', 'Past 5 years'], ['ALL', 'All available history'],
];
const day = (iso) => (iso ? new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(iso)) : '');

/** Low ●——— now ———● High, with the current price marked on the line. */
function RangeBar({ low, high, now }) {
  const pos = high > low && now != null ? Math.min(100, Math.max(0, ((now - low) / (high - low)) * 100)) : null;
  return (
    <div className="relative h-1.5 w-full rounded-full bg-white/10" aria-hidden>
      {pos != null && <div className="absolute inset-y-0 left-0 rounded-full bg-brand-500/50" style={{ width: `${pos}%` }} />}
      {pos != null && <span className="absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-ink-800 bg-white" style={{ left: `${pos}%` }} />}
    </div>
  );
}

function Row({ label, r, now, tip }) {
  const fromHigh = r && now != null && r.high ? (now / r.high - 1) * 100 : null;
  return (
    <div className="grid grid-cols-[8.5rem_5.5rem_1fr_5.5rem_4.5rem] items-center gap-3 py-2 text-sm">
      <span className="inline-flex items-center gap-1.5 text-slate-300">{label}{tip && <InfoTip title={label}>{tip}</InfoTip>}</span>
      {r ? (
        <>
          <span className="text-right tabular-nums text-slate-200">
            ₹{formatPrice(r.low)}{r.lowDate && <span className="block text-[10px] text-slate-500">{day(r.lowDate)}</span>}
          </span>
          <RangeBar low={r.low} high={r.high} now={now} />
          <span className="tabular-nums text-slate-200">
            ₹{formatPrice(r.high)}{r.highDate && <span className="block text-[10px] text-slate-500">{day(r.highDate)}</span>}
          </span>
          <span className="text-right text-xs tabular-nums text-slate-400" title="How far today’s price is below this period’s high">
            {fromHigh == null ? '' : fromHigh >= -0.05 ? 'at high' : `${fromHigh.toFixed(1).replace('-', '−')}%`}
          </span>
        </>
      ) : <span className="col-span-4 text-xs text-slate-500">Not enough price history for this period.</span>}
    </div>
  );
}

/**
 * Today's low/high and the lowest/highest prices over past periods, each with the day it happened
 * and where today's price sits between them. Prices are adjusted for splits and bonus issues.
 */
export default function PriceRanges({ ranges, quote }) {
  const now = quote?.last ?? null;
  const today = quote?.dayLow != null && quote?.dayHigh != null ? { low: quote.dayLow, high: quote.dayHigh } : null;
  return (
    <div>
      <div className="hidden grid-cols-[8.5rem_5.5rem_1fr_5.5rem_4.5rem] gap-3 border-b border-white/10 pb-2 text-[11px] uppercase tracking-wide text-slate-500 sm:grid">
        <span>Period</span><span className="text-right">Low</span><span className="text-center">Today’s price on the range</span><span>High</span><span className="text-right">vs high</span>
      </div>
      <div className="divide-y divide-white/5 overflow-x-auto">
        <Row label="Today" r={today} now={now} tip="Lowest and highest price of the latest trading session." />
        {ROWS.map(([k, label]) => (
          <Row key={k} label={label} r={ranges?.[k]} now={now}
            tip={k === 'ALL' ? 'Lowest and highest daily price in all the price history ECONEX has stored for this share.' : undefined} />
        ))}
      </div>
      <p className="mt-2 text-[11px] text-slate-500">Daily lows and highs, adjusted for splits and bonus shares. The white dot is today’s price (₹{formatPrice(now)}).</p>
    </div>
  );
}
