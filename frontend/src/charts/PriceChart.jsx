import { CandlestickSeries, ColorType, CrosshairMode, HistogramSeries, LineSeries, LineStyle, createChart } from 'lightweight-charts';
import { useEffect, useRef, useState } from 'react';
import { formatIndianCompact, formatPrice } from '../utils/format.js';
import { chartColors } from './theme.js';

const OVERLAYS = [
  { key: 'sma20', label: 'SMA 20', color: chartColors.series[0], hint: 'Average closing price of the last 20 trading days (about 1 month)' },
  { key: 'sma50', label: 'SMA 50', color: chartColors.series[1], hint: 'Average closing price of the last 50 trading days (about 2½ months)' },
  { key: 'sma200', label: 'SMA 200', color: chartColors.series[2], hint: 'Average closing price of the last 200 trading days (about 10 months)' },
  { key: 'bb', label: 'Bollinger bands', color: chartColors.neutralBand, hint: 'A “normal high” and “normal low” around the 20-day average (±2 standard deviations)' },
];

const line = (rows, key) => rows.filter((r) => r[key] != null).map((r) => ({ time: r.date, value: r[key] }));

/**
 * Candlestick + volume (TradingView Lightweight Charts) with toggleable overlays and a
 * crosshair readout (the hover layer). Up/down candles use the validated gain/loss pair;
 * the readout states O/H/L/C numerically so colour never carries meaning alone.
 */
export default function PriceChart({ rows, height = 380 }) {
  const el = useRef(null);
  const [enabled, setEnabled] = useState({ sma20: false, sma50: true, sma200: true, bb: false });
  const [hover, setHover] = useState(null);
  const latest = rows.at(-1);

  useEffect(() => {
    if (!el.current || !rows.length) return undefined;
    const chart = createChart(el.current, {
      height,
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: 'transparent' }, textColor: chartColors.textMuted, fontSize: 11 },
      grid: { vertLines: { color: chartColors.grid }, horzLines: { color: chartColors.grid } },
      crosshair: { mode: CrosshairMode.Normal },
      rightPriceScale: { borderVisible: false },
      timeScale: { borderVisible: false },
    });
    const candles = chart.addSeries(CandlestickSeries, {
      upColor: chartColors.gain, downColor: chartColors.loss, borderVisible: false,
      wickUpColor: chartColors.gain, wickDownColor: chartColors.loss,
    });
    candles.setData(rows.map((r) => ({ time: r.date, open: r.open, high: r.high, low: r.low, close: r.close })));

    const volume = chart.addSeries(HistogramSeries, { priceScaleId: 'vol', priceFormat: { type: 'volume' }, lastValueVisible: false, priceLineVisible: false });
    chart.priceScale('vol').applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
    volume.setData(rows.map((r, i) => ({
      time: r.date, value: r.volume ?? 0,
      color: (i && r.close < rows[i - 1].close ? chartColors.loss : chartColors.gain) + '66',
    })));

    const addLine = (data, color, style = LineStyle.Solid) => {
      const s = chart.addSeries(LineSeries, { color, lineWidth: 2, lineStyle: style, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false });
      s.setData(data);
    };
    for (const o of OVERLAYS.slice(0, 3)) if (enabled[o.key]) addLine(line(rows, o.key), o.color);
    if (enabled.bb) {
      addLine(line(rows, 'bbUpper'), chartColors.neutralBand, LineStyle.Dashed);
      addLine(line(rows, 'bbLower'), chartColors.neutralBand, LineStyle.Dashed);
    }
    chart.timeScale().fitContent();

    const byDate = new Map(rows.map((r) => [r.date, r]));
    chart.subscribeCrosshairMove((p) => setHover(p?.time ? byDate.get(p.time) ?? null : null));
    return () => chart.remove();
  }, [rows, enabled, height]);

  const r = hover ?? latest;
  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
        {r && (
          <span className="tabular-nums text-slate-300" aria-live="polite">
            <span className="text-slate-500">{r.date}</span> · O {formatPrice(r.open)} · H {formatPrice(r.high)} · L {formatPrice(r.low)} · C <span className="text-slate-100">{formatPrice(r.close)}</span> · Vol {formatIndianCompact(r.volume)}
          </span>
        )}
      </div>
      <div className="mb-2 flex flex-wrap gap-2" role="group" aria-label="Chart overlays">
        {OVERLAYS.map((o) => (
          <button key={o.key} type="button" aria-pressed={enabled[o.key]} title={`${o.hint}. Click to ${enabled[o.key] ? 'hide' : 'show'}.`}
            onClick={() => setEnabled((e) => ({ ...e, [o.key]: !e[o.key] }))}
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs ring-1 ring-inset transition-colors ${enabled[o.key] ? 'bg-white/5 text-slate-100 ring-white/15' : 'text-slate-500 ring-white/5 hover:text-slate-300'}`}>
            <span className="h-0.5 w-3 rounded" style={{ background: o.color }} aria-hidden />{o.label}
            {enabled[o.key] && r?.[o.key === 'bb' ? 'bbUpper' : o.key] != null && (
              <span className="tabular-nums text-slate-400">{o.key === 'bb' ? `${formatPrice(r.bbLower)}–${formatPrice(r.bbUpper)}` : formatPrice(r[o.key])}</span>
            )}
          </button>
        ))}
      </div>
      <div ref={el} style={{ height }} role="img" aria-label="Candlestick price chart with volume" />
    </div>
  );
}
