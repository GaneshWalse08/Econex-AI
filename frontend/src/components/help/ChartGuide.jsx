import { BookOpen } from 'lucide-react';
import { chartColors } from '../../charts/theme.js';
import {
  ohlcReading, RANGE_WORDS, rangeReading, smaReading, smaSummary, trendReading,
} from '../../content/readings.js';
import { useBeginnerMode } from '../../hooks/useBeginnerMode.js';

const RANGE_ORDER = ['1M', '6M', '1Y', '3Y', '5Y', '10Y', 'MAX'];
const SMA_COLORS = { 50: chartColors.series[1], 200: chartColors.series[2] };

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

        <Section title="2. The time buttons (1M, 6M, 1Yr, 3Yr, 5Yr, 10Yr, Max)">
          <p>They choose how far back the chart goes. You are now on <span className="font-semibold text-sky-300">{range}</span>.</p>
          <ul className="space-y-0.5">
            {RANGE_ORDER.map((k) => (
              <li key={k} className={k === range ? 'font-semibold text-sky-300' : ''}>
                <span className="inline-block w-9 tabular-nums">{k}</span>= {RANGE_WORDS[k]}
              </li>
            ))}
          </ul>
          <p className="text-slate-400">Short ranges show recent detail. Long ranges show the big picture. The box next to the buttons shows how much the price changed over the range and, for a year or more, the yearly rate (CAGR).</p>
        </Section>

        <Section title="3. The line and the bars">
          <p>The <span style={{ color: chartColors.series[0] }}>blue line</span> is the price of one share at the end of each trading day (right-hand scale, in ₹).</p>
          <p>The light bars behind it are the <span className="text-slate-100">volume</span>: how many shares changed hands that day (left-hand scale; L = lakh, Cr = crore). A very tall bar marks an unusually busy day, often after news or results.</p>
        </Section>

        <Section title="4. The numbers above the chart">
          {ohlcReading(last) && <p>{ohlcReading(last)}</p>}
          <p className="text-slate-400">Move your mouse over the chart (or touch it) to see the price, averages and volume for any other day.</p>
        </Section>

        {hasIndicators && (
          <Section title="5. 50 DMA and 200 DMA (tick boxes under the chart)">
            <p>DMA means “day moving average”: the average closing price over the last 50 or 200 trading days. It smooths out the daily ups and downs so you can see the general direction. Tick a box to draw that line.</p>
            <ul className="space-y-1">
              {[50, 200].map((n) => (
                <li key={n} className="flex gap-2">
                  <span className="mt-1.5 h-0.5 w-3 shrink-0 rounded" style={{ background: SMA_COLORS[n] }} aria-hidden />
                  <span>{smaReading(last, n)}</span>
                </li>
              ))}
            </ul>
            {summary && <p className="font-medium text-slate-200">{summary}</p>}
          </Section>
        )}

        <Section title={hasIndicators ? '6. Other things on the chart' : '5. Other things on the chart'}>
          <ul className="ml-4 list-disc space-y-1">
            <li>The coloured box on the right edge shows the <span className="text-slate-100">latest price</span>, and the dotted line across the chart marks the same price.</li>
            <li>Prices are on the right side, volume on the left side, and the dates run along the bottom.</li>
            <li>The small “TV” logo belongs to TradingView, the company that made the chart tool. It is not part of the data.</li>
            <li>More tools (RSI, MACD, Bollinger bands, risk) are in “Technical details” below.</li>
          </ul>
        </Section>
      </div>
      <p className="mt-3 text-xs text-slate-400"><span className="text-amber-300">Be careful: </span>this chart shows the past. Nobody can reliably tell the future price from it.</p>
    </details>
  );
}
