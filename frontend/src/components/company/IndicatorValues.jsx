import Term from '../help/Term.jsx';
import { formatNumber, formatPct, formatPrice } from '../../utils/format.js';

/** Latest value of every indicator ECONEX computes, with its formula settings. */
export default function IndicatorValues({ latest, risk, close }) {
  if (!latest) return null;
  const vs = (v) => (v && close ? ` (${formatPct((close / v - 1) * 100, 1)} vs price)` : '');
  const rows = [
    ['sma20', 'SMA 20', 'Average close, last 20 days', latest.sma20 != null ? `₹${formatPrice(latest.sma20)}${vs(latest.sma20)}` : null],
    ['sma50', 'SMA 50', 'Average close, last 50 days', latest.sma50 != null ? `₹${formatPrice(latest.sma50)}${vs(latest.sma50)}` : null],
    ['sma200', 'SMA 200', 'Average close, last 200 days', latest.sma200 != null ? `₹${formatPrice(latest.sma200)}${vs(latest.sma200)}` : null],
    ['ema', 'EMA 12 / 26', 'Averages that weight recent days more', latest.ema12 != null ? `₹${formatPrice(latest.ema12)} / ₹${formatPrice(latest.ema26)}` : null],
    ['rsi', 'RSI 14', 'Speed of recent moves, 0–100', latest.rsi14 != null ? formatNumber(latest.rsi14, 1) : null],
    ['macd', 'MACD (12, 26, 9)', 'MACD line / signal line', latest.macd != null ? `${formatNumber(latest.macd, 2)} / ${formatNumber(latest.signal, 2)}` : null],
    ['bollinger', 'Bollinger (20, 2σ)', 'Normal low – normal high', latest.bbLower != null ? `₹${formatPrice(latest.bbLower)} – ₹${formatPrice(latest.bbUpper)}` : null],
    ['atr', 'ATR 14', 'Typical daily move', latest.atr14 != null ? `₹${formatPrice(latest.atr14)}` : null],
    ['momentum', 'Momentum (20-day)', 'Change vs 20 trading days ago', latest.roc20 != null ? formatPct(latest.roc20, 1) : null],
    ['realisedVol', 'Historical volatility', '20 days / 1 year, yearly rate', risk?.realizedVol20dPct != null
      ? `${formatNumber(risk.realizedVol20dPct, 1)}% / ${risk.realizedVol1yPct != null ? `${formatNumber(risk.realizedVol1yPct, 1)}%` : '—'}` : null],
  ];
  return (
    <div className="-mx-1 overflow-x-auto">
      <table className="w-full min-w-[480px] text-sm">
        <caption className="sr-only">Latest indicator values</caption>
        <thead>
          <tr className="text-left text-[11px] uppercase tracking-wide text-slate-500">
            <th className="px-1 py-1.5 font-medium">Indicator</th>
            <th className="px-1 py-1.5 font-medium">What it measures</th>
            <th className="px-1 py-1.5 text-right font-medium">Latest</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-white/5">
          {rows.map(([k, label, what, value]) => (
            <tr key={label}>
              <td className="px-1 py-1.5 text-slate-200"><Term k={k}>{label}</Term></td>
              <td className="px-1 py-1.5 text-xs text-slate-400">{what}</td>
              <td className="px-1 py-1.5 text-right tabular-nums text-slate-100">{value ?? <span className="text-slate-500">not enough history</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
