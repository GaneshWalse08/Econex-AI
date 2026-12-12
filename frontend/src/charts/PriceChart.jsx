import { ColorType, CrosshairMode, HistogramSeries, LineSeries, createChart } from 'lightweight-charts';
import { useEffect, useRef, useState } from 'react';
import InfoTip from '../components/company/InfoTip.jsx';
import { formatIndianCompact, formatPrice } from '../utils/format.js';
import { chartColors } from './theme.js';

/** What can be switched on and off under the chart (fixed colour per line, never re-assigned). */
const LAYERS = [
  { key: 'price', label: 'Price', color: chartColors.series[0], tip: 'Closing price of each trading day, in ₹.' },
  { key: 'sma50', label: '50 DMA', color: chartColors.series[1], tip: '50-day moving average: the average closing price of the last 50 trading days (about 2½ months). Smooths out daily ups and downs.' },
  { key: 'sma200', label: '200 DMA', color: chartColors.series[2], tip: '200-day moving average: the average closing price of the last 200 trading days (about 10 months). Shows the long-term direction.' },
  { key: 'volume', label: 'Volume', color: chartColors.volume, tip: 'Number of shares traded each day (left scale). Tall bars = unusually busy days.' },
];

/**
 * Volume bars: daily up to ~1½ years; over longer ranges thousands of daily bars blur together, so
 * they are summed per week (up to ~6 years) or per month. Each bar is placed on the period's first day.
 */
function volumeBars(rows) {
  const withVol = rows.filter((r) => r.volume != null);
  const bucket = withVol.length > 1500 ? 'month' : withVol.length > 400 ? 'week' : 'day';
  if (bucket === 'day') return { bucket, bars: withVol.map((r) => ({ time: r.date, value: r.volume })) };
  const keyOf = (iso) => {
    const d = new Date(`${iso}T00:00:00Z`);
    if (bucket === 'month') return iso.slice(0, 7);
    const monday = new Date(d); monday.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
    return monday.toISOString().slice(0, 10);
  };
  const out = new Map();
  for (const r of withVol) {
    const k = keyOf(r.date);
    const b = out.get(k);
    if (b) b.value += r.volume; else out.set(k, { time: r.date, value: r.volume });
  }
  return { bucket, bars: [...out.values()] };
}

const points = (rows, key) => rows.filter((r) => r[key] != null).map((r) => ({ time: r.date, value: r[key] }));
const day = (iso) => new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(iso));

/**
 * Share price as a line, with daily volume as bars behind it (volume on the left scale, price on the
 * right), and optional 50- and 200-day moving averages. Hovering shows that day's numbers above the chart.
 */
export const DEFAULT_LAYERS = { price: true, sma50: false, sma200: false, volume: true };

/** `layers`/`onLayersChange` let the page keep the tick boxes when the range (and data) changes. */
export default function PriceChart({ rows, height = 380, layers: controlled, onLayersChange }) {
  const el = useRef(null);
  const [own, setOwn] = useState(DEFAULT_LAYERS);
  const on = controlled ?? own;
  const setOn = (fn) => (onLayersChange ? onLayersChange(fn(on)) : setOwn(fn));
  const vol = volumeBars(rows);
  const [hover, setHover] = useState(null);
  const hasSma = rows.some((r) => r.sma50 != null);
  const shown = LAYERS.filter((l) => hasSma || (l.key !== 'sma50' && l.key !== 'sma200'));

  useEffect(() => {
    if (!el.current || !rows.length) return undefined;
    const chart = createChart(el.current, {
      height,
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: 'transparent' }, textColor: chartColors.textMuted, fontSize: 11 },
      grid: { vertLines: { visible: false }, horzLines: { color: chartColors.grid } },
      crosshair: { mode: CrosshairMode.Magnet },
      rightPriceScale: { borderVisible: false, scaleMargins: { top: 0.08, bottom: 0.08 } },
      leftPriceScale: { visible: on.volume, borderVisible: false, scaleMargins: { top: 0.45, bottom: 0 } },
      // minBarSpacing below the 0.5px default so 10 years (≈2,500 days) fit the width instead of being cut off.
      timeScale: { borderVisible: false, minBarSpacing: 0.05 },
      handleScroll: false,
      handleScale: false,
    });
    if (on.volume) {
      const bars = chart.addSeries(HistogramSeries, {
        priceScaleId: 'left', color: chartColors.volume, lastValueVisible: false, priceLineVisible: false,
        priceFormat: { type: 'custom', formatter: (v) => formatIndianCompact(v), minMove: 1 },
      });
      bars.setData(vol.bars);
    }
    const line = (key, color, main) => {
      const s = chart.addSeries(LineSeries, {
        color, lineWidth: 2, priceLineVisible: main, lastValueVisible: main, crosshairMarkerVisible: main,
        priceFormat: { type: 'price', precision: 2, minMove: 0.01 },
      });
      s.setData(points(rows, key));
    };
    if (on.sma200) line('sma200', chartColors.series[2], false);
    if (on.sma50) line('sma50', chartColors.series[1], false);
    if (on.price) line('close', chartColors.series[0], true);
    chart.timeScale().fitContent();

    const byDate = new Map(rows.map((r) => [r.date, r]));
    chart.subscribeCrosshairMove((p) => setHover(p?.time ? byDate.get(p.time) ?? null : null));
    return () => chart.remove();
  }, [rows, on, height]);

  const r = hover ?? rows.at(-1);
  return (
    <div>
      {r && (
        <p className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs tabular-nums text-slate-400" aria-live="polite">
          <span className="text-slate-300">{day(r.date)}</span>
          <span>Price <span className="font-medium text-slate-100">₹{formatPrice(r.close)}</span></span>
          {on.sma50 && r.sma50 != null && <span>50 DMA <span className="text-slate-200">₹{formatPrice(r.sma50)}</span></span>}
          {on.sma200 && r.sma200 != null && <span>200 DMA <span className="text-slate-200">₹{formatPrice(r.sma200)}</span></span>}
          {r.volume != null && <span>Volume that day <span className="text-slate-200">{formatIndianCompact(r.volume)}</span></span>}
        </p>
      )}
      <div ref={el} style={{ height }} role="img" aria-label="Share price line chart with daily volume bars" />
      <div className="mt-3 flex flex-wrap items-center justify-center gap-x-6 gap-y-2" role="group" aria-label="Show or hide chart lines">
        {shown.map((l) => (
          <label key={l.key} className="inline-flex cursor-pointer items-center gap-2 text-sm text-slate-300">
            <input type="checkbox" checked={on[l.key]} onChange={() => setOn((o) => ({ ...o, [l.key]: !o[l.key] }))}
              className="size-4 cursor-pointer rounded border-white/20 bg-ink-900" style={{ accentColor: l.color }} />
            <span className="inline-flex items-center gap-1.5">
              {l.label}<InfoTip title={l.label}>{l.tip}</InfoTip>
            </span>
          </label>
        ))}
      </div>
      {on.volume && vol.bucket !== 'day' && (
        <p className="mt-1 text-center text-[11px] text-slate-500">Over this range each volume bar adds up one {vol.bucket} of trading, so the bars stay readable.</p>
      )}
    </div>
  );
}
