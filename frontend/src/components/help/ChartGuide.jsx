import { BookOpen } from 'lucide-react';
import { chartColors } from '../../charts/theme.js';
import {
  bollingerReading, ohlcReading, RANGE_WORDS, rangeReading, smaReading, smaSummary, trendReading,
} from '../../content/readings.js';
import { useBeginnerMode } from '../../hooks/useBeginnerMode.js';

const RANGE_ORDER = ['1M', '3M', '6M', '1Y', '3Y', '5Y', 'MAX'];
const SMA_COLORS = { 20: chartColors.series[0], 50: chartColors.series[1], 200: chartColors.series[2] };

/** Two labelled example candles: the single hardest thing for a beginner to read. */
function CandleDiagram() {
  const g = chartColors.gain;
  const r = chartColors.loss;
  const t = { fill: '#cbd5e1', fontSize: 10 };
  return (
    <svg viewBox="0 0 280 130" className="h-auto w-full max-w-[280px]" role="img"
      aria-label="Example: a green candle where the price closed higher than it opened, and a red candle where it closed lower. The thin lines show the day's high and low.">
      {/* green candle */}
      <line x1="55" y1="12" x2="55" y2="112" stroke={g} strokeWidth="2" />
      <rect x="43" y="32" width="24" height="58" rx="3" fill={g} />
      <text x="72" y="14" {...t}>High (top of line)</text>
      <text x="72" y="36" {...t}>Close (end of day)</text>
      <text x="72" y="92" {...t}>Open (start of day)</text>
      <text x="72" y="114" {...t}>Low (bottom of line)</text>
      <text x="40" y="128" fill={g} fontSize="10">Green = up day</text>
      {/* red candle */}
      <line x1="225" y1="18" x2="225" y2="106" stroke={r} strokeWidth="2" />
      <rect x="213" y="34" width="24" height="50" rx="3" fill={r} />
      <text x="208" y="38" {...t} textAnchor="end">Open</text>
      <text x="208" y="86" {...t} textAnchor="end">Close</text>
      <text x="200" y="128" fill={r} fontSize="10">Red = down day</text>
    </svg>
  );
}

function Section({ title, children }) {
  return (
    <div className="rounded-lg bg-ink-900/60 p-3">
      <h3 className="mb-1.5 text-sm font-semibold text-slate-100">{title}</h3>
      <div className="space-y-1.5 text-xs leading-relaxed text-slate-300">{children}</div>
    </div>
  );
}

/**
 * “How to read this chart”: a beginner guide under the price chart that explains every part of it
 * USING THIS COMPANY’S CURRENT NUMBERS (time range, O/H/L/C, each SMA value, Bollinger, colours).
 * Open by default in beginner mode, collapsed otherwise.
 */
export default function ChartGuide({ rows, range, hasIndicators }) {
  const [beginner] = useBeginnerMode();
  const last = rows?.at(-1);
  if (!last) return null;
  const summary = hasIndicators ? smaSummary(last) : null;
  const bb = hasIndicators ? bollingerReading(last) : null;

  return (
    <details key={String(beginner)} open={beginner} className="mt-4 rounded-xl border border-sky-400/15 bg-sky-400/[0.04] p-4" data-testid="chart-guide">
      <summary className="flex cursor-pointer select-none items-center gap-2 text-sm font-medium text-sky-300 hover:text-sky-200">
        <BookOpen className="size-4" aria-hidden /> How to read this chart
      </summary>
      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <Section title="1. What am I looking at?">
          <p>{rangeReading(range, rows)}</p>
          {trendReading(rows) && <p>{trendReading(rows)}</p>}
        </Section>

        <Section title="2. The time buttons (1M, 3M, 6M, 1Y, 3Y, 5Y, MAX)">
          <p>They choose how far back the chart goes. You are now on <span className="font-semibold text-sky-300">{range}</span>.</p>
          <ul className="space-y-0.5">
            {RANGE_ORDER.map((k) => (
              <li key={k} className={k === range ? 'font-semibold text-sky-300' : ''}>
                <span className="inline-block w-9 tabular-nums">{k}</span>= {RANGE_WORDS[k]}
              </li>
            ))}
          </ul>
          <p className="text-slate-400">Short ranges show recent detail. Long ranges show the big picture.</p>
        </Section>

        <Section title="3. Reading one candle (one day)">
          <CandleDiagram />
          <p className="text-slate-400">The thick part (body) is between the opening and closing price. The thin line shows the highest and lowest price of that day.</p>
        </Section>

        <Section title="4. The numbers above the chart (O · H · L · C · Vol)">
          {ohlcReading(last) && <p>{ohlcReading(last)}</p>}
          <p className="text-slate-400">Move your mouse over the chart (or touch it) to see these numbers for any other day.</p>
        </Section>

        {hasIndicators && (
          <Section title="5. The coloured lines (SMA 20, SMA 50, SMA 200)">
            <p>SMA means “simple moving average”: the average price over the last few days. It smooths out the daily ups and downs so you can see the general direction. The number next to each SMA button is today’s value of that line.</p>
            <ul className="space-y-1">
              {[20, 50, 200].map((n) => (
                <li key={n} className="flex gap-2">
                  <span className="mt-1.5 h-0.5 w-3 shrink-0 rounded" style={{ background: SMA_COLORS[n] }} aria-hidden />
                  <span>{smaReading(last, n)}</span>
                </li>
              ))}
            </ul>
            {summary && <p className="font-medium text-slate-200">{summary}</p>}
            <p className="text-slate-400">Click an SMA button above the chart to show or hide that line.</p>
          </Section>
        )}

        {hasIndicators && (
          <Section title="6. The dashed lines (Bollinger bands)">
            <p>Turn them on with the “Bollinger bands” button. They draw a “normal high” and a “normal low” around the 20-day average. Most days the price stays between them. When prices get jumpy, the gap gets wider.</p>
            {bb && <p>{bb}</p>}
          </Section>
        )}

        <Section title={hasIndicators ? '7. Other things on the chart' : '5. Other things on the chart'}>
          <ul className="ml-4 list-disc space-y-1">
            <li>The bars at the very bottom show <span className="text-slate-100">volume</span>: how many shares were traded each day. Green bar = the price closed the same or higher than the day before; red = it closed lower.</li>
            <li>The coloured box on the right edge shows the <span className="text-slate-100">latest price</span>, and the dotted line across the chart marks the same price.</li>
            <li>The numbers on the right side are prices in ₹; the dates run along the bottom.</li>
            <li>The small “TV” logo belongs to TradingView, the company that made the chart tool. It is not part of the data.</li>
          </ul>
        </Section>
      </div>
      <p className="mt-3 text-xs text-slate-400"><span className="text-amber-300">Be careful: </span>this chart shows the past. Nobody can reliably tell the future price from it.</p>
    </details>
  );
}
