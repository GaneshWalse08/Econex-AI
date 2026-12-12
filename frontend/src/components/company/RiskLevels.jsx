import { formatNumber, formatPrice } from '../../utils/format.js';
import InfoTip from './InfoTip.jsx';

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const signed = (v, d = 1) => (isNum(v) ? `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(d)}%` : '—');
const volWord = (v) => (!isNum(v) ? null : v < 20 ? 'Calm for a single share' : v < 35 ? 'Medium' : 'Very bumpy');

function Tile({ label, value, sub, tip }) {
  return (
    <div className="rounded-lg border border-white/5 bg-ink-900/60 px-4 py-3">
      <p className="flex items-center gap-1.5 text-xs text-slate-400">{label}<InfoTip title={label}>{tip}</InfoTip></p>
      <p className="mt-1 text-lg font-semibold tabular-nums text-slate-100">{value}</p>
      {sub && <p className="text-[11px] text-slate-500">{sub}</p>}
    </div>
  );
}

function Levels({ title, levels, now, tip, tone }) {
  return (
    <div className="rounded-lg border border-white/5 bg-ink-900/60 px-4 py-3">
      <p className="mb-2 flex items-center gap-1.5 text-xs text-slate-400">{title}<InfoTip title={title}>{tip}</InfoTip></p>
      {levels?.length ? (
        <ul className="space-y-1.5">
          {levels.map((l) => (
            <li key={l} className="flex justify-between text-sm tabular-nums">
              <span className="text-slate-100">₹{formatPrice(l)}</span>
              <span className={tone}>{signed((l / now - 1) * 100)} from today</span>
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-slate-500">None found in the last 120 trading days.</p>}
    </div>
  );
}

/** How bumpy the price has been, how far it has fallen, and nearby price levels, each with its method. */
export default function RiskLevels({ risk, levels, now }) {
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Tile label="Volatility, last 1 year" value={isNum(risk.realizedVol1yPct) ? `${formatNumber(risk.realizedVol1yPct, 1)}%` : '—'}
          sub={volWord(risk.realizedVol1yPct) && `${volWord(risk.realizedVol1yPct)} · NIFTY 50 is usually 10–20%`}
          tip="How much the price swings, as a yearly %: the standard deviation of daily (log) returns over the last year × √252. Higher = bigger ups and downs." />
        <Tile label="Volatility, last 20 days" value={isNum(risk.realizedVol20dPct) ? `${formatNumber(risk.realizedVol20dPct, 1)}%` : '—'}
          sub={isNum(risk.realizedVol20dPct) && isNum(risk.realizedVol1yPct) ? (risk.realizedVol20dPct > risk.realizedVol1yPct ? 'Bumpier than its 1-year normal' : 'Calmer than its 1-year normal') : null}
          tip="The same measure over only the last 20 trading days (about a month), to show whether the price is currently calmer or bumpier than usual." />
        <Tile label="Average daily move" value={isNum(risk.atr14) ? `₹${formatPrice(risk.atr14)}` : '—'}
          sub={isNum(risk.atr14Pct) ? `${formatNumber(risk.atr14Pct, 1)}% of today’s price` : null}
          tip="Average True Range over 14 days: the typical gap between a day’s high and low (including overnight jumps). A rough guide to how much the price moves in one day." />
        <Tile label="Biggest fall, last 1 year" value={signed(risk.maxDrawdown1yPct)}
          sub="From a peak to the lowest point after it"
          tip="Maximum drawdown over the last 252 trading days: the largest drop from any high to a later low, using closing prices." />
        <Tile label="Below its highest price" value={signed(risk.currentDrawdownPct)}
          sub="Today vs the highest close in our data"
          tip="Current drawdown: today’s close ÷ the highest close so far − 1. 0% means the share is at its best price ever (in our data)." />
        <Tile label="52-week high / low" value={isNum(risk.high52w) ? `₹${formatPrice(risk.high52w)} / ₹${formatPrice(risk.low52w)}` : '—'}
          sub={isNum(risk.high52w) && isNum(now) ? `Today is ${signed((now / risk.high52w - 1) * 100)} from the high` : null}
          tip="Highest and lowest daily price over the last 252 trading days." />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Levels title="Support levels (below today)" levels={levels.support} now={now} tone="text-loss"
          tip="Recent ‘floor’ prices: daily lows that were the lowest of the 5 days on each side, in the last 120 trading days, below today’s price. A rule of thumb, not a prediction." />
        <Levels title="Resistance levels (above today)" levels={levels.resistance} now={now} tone="text-gain"
          tip="Recent ‘ceiling’ prices: daily highs that were the highest of the 5 days on each side, in the last 120 trading days, above today’s price. A rule of thumb, not a prediction." />
      </div>
      <p className="text-[11px] text-slate-500">Support and resistance: {levels.method}. Heuristic levels from past prices, not predictions or advice.</p>
    </div>
  );
}
