import { ArrowLeft, ExternalLink } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { DrawdownChart, MacdChart, RsiChart } from '../../charts/IndicatorCharts.jsx';
import PriceChart from '../../charts/PriceChart.jsx';
import ReturnsBars from '../../charts/ReturnsBars.jsx';
import DataFooter from '../../components/feedback/DataFooter.jsx';
import Explain from '../../components/help/Explain.jsx';
import PageIntro from '../../components/help/PageIntro.jsx';
import Term from '../../components/help/Term.jsx';
import { ErrorState, LoadingState } from '../../components/feedback/States.jsx';
import Change from '../../components/market/Change.jsx';
import Badge from '../../components/ui/Badge.jsx';
import { Card, CardHeader } from '../../components/ui/Card.jsx';
import { GLOSSARY } from '../../content/glossary.js';
import { performanceReading, quoteReading, riskReading } from '../../content/readings.js';
import { useLiveResource } from '../../hooks/useLiveResource.js';
import { stockService } from '../../services/stock.service.js';
import { formatNumber, formatPct, formatPrice, formatRatioPct, formatRupee, formatRupeeCompact } from '../../utils/format.js';

const RANGES = ['1M', '3M', '6M', '1Y', '3Y', '5Y', 'MAX'];

// Indicator glossary card: reuses the shared plain-language definitions.
const GLOSSARY_KEYS = [['SMA', 'sma'], ['EMA', 'ema'], ['RSI', 'rsi'], ['MACD', 'macd'], ['Bollinger Bands', 'bollinger'], ['ATR', 'atr'], ['Drawdown', 'drawdown'], ['Golden / death cross', 'crosses']];

/** Technicals, with a fallback to plain stored history if the ML service is unavailable. */
async function loadChart(symbol, range) {
  try {
    const t = await stockService.technicals(symbol, range);
    return { mode: 'technicals', ...t };
  } catch (err) {
    if (err.code !== 'ML_UNAVAILABLE' && err.code !== 'ML_SERVICE_ERROR') throw err;
    const h = await stockService.history(symbol, range);
    return { mode: 'history', data: { series: h.data.bars }, meta: h.meta, mlError: err.message };
  }
}

function Stat({ label, value, hint, term }) {
  return (
    <div className="flex justify-between gap-3 py-1.5 text-sm">
      <dt className="text-slate-400" title={hint}>{term ? <Term k={term}>{label}</Term> : label}</dt>
      <dd className="tabular-nums text-slate-100">{value}</dd>
    </div>
  );
}

export default function StockDetailsPage() {
  const { symbol: raw } = useParams();
  const symbol = decodeURIComponent(raw ?? '').toUpperCase();
  const [range, setRange] = useState('1Y');
  const detail = useLiveResource(() => stockService.detail(symbol), [symbol]);
  const chart = useLiveResource(() => loadChart(symbol, range), [symbol, range]);

  if (detail.loading) return <LoadingState label={`Loading ${symbol}…`} />;
  if (detail.error) return <ErrorState message={detail.error.message} onRetry={detail.reload} />;

  const { company, quote, fundamentals } = detail.data.data;
  const f = fundamentals?.metrics ?? {};
  const t = chart.data?.mode === 'technicals' ? chart.data.data : null;
  const rows = chart.data?.data.series ?? [];

  return (
    <div className="space-y-6">
      <Link to="/stocks" className="inline-flex items-center gap-1 text-sm text-slate-400 hover:text-slate-200"><ArrowLeft className="size-4" /> Stock explorer</Link>
      <PageIntro page="stockDetails" />

      <Card>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-semibold text-white">{company?.name ?? quote?.name ?? symbol}</h1>
              <Badge>NSE: {symbol}</Badge>
              {company?.sector && <Badge tone="success">{company.sector}</Badge>}
            </div>
            <p className="mt-1 text-sm text-slate-400">{[company?.industry, company?.country].filter(Boolean).join(' · ')}</p>
          </div>
          {quote && (
            <div className="text-right">
              <p className="text-3xl font-semibold tabular-nums text-white">₹{formatPrice(quote.last)}</p>
              <Change pct={quote.changePct} abs={quote.change} size="lg" />
              <p className="text-xs text-slate-500"><Term k="prevClose" align="right">Prev close</Term> ₹{formatPrice(quote.prevClose)} · <Term k="dayRange" align="right">Day</Term> {formatPrice(quote.dayLow)}–{formatPrice(quote.dayHigh)}</p>
            </div>
          )}
        </div>
        <Explain id="quoteHeader" reading={quoteReading(quote, t?.risk)} spacing="mt-4" />
        <DataFooter meta={detail.data.meta} />
      </Card>

      <Card>
        <CardHeader
          title="Price & technical indicators"
          subtitle="Daily candles with volume; toggle overlays above the chart"
          explain="priceChart"
          action={
            <div className="flex gap-1 rounded-lg bg-ink-900 p-1" role="group" aria-label="Time range">
              {RANGES.map((r) => (
                <button key={r} type="button" aria-pressed={range === r} onClick={() => setRange(r)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium ${range === r ? 'bg-brand-500/15 text-brand-300' : 'text-slate-400 hover:text-slate-200'}`}>{r}</button>
              ))}
            </div>
          }
        />
        {chart.loading && <LoadingState label="Loading chart…" />}
        {chart.error && <ErrorState message={chart.error.message} onRetry={chart.reload} />}
        {!chart.loading && !chart.error && (
          <>
            {chart.data.mode === 'history' && (
              <p className="mb-3 rounded-lg border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-xs text-amber-200">
                Indicators unavailable ({chart.data.mlError}). Showing stored price history only.
              </p>
            )}
            {t?.dataQuality?.warning && (
              <p role="note" className="mb-3 rounded-lg border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-xs text-amber-200">
                Data-quality warning: {t.dataQuality.warning}
              </p>
            )}
            <PriceChart rows={rows} />
            {t && (
              <div className="mt-6 grid gap-6 lg:grid-cols-3">
                <div><RsiChart rows={rows} /><Explain id="rsiChart" spacing="mt-2" /></div>
                <div><MacdChart rows={rows} /><Explain id="macdChart" spacing="mt-2" /></div>
                <div><DrawdownChart rows={rows} /><Explain id="drawdownChart" spacing="mt-2" /></div>
              </div>
            )}
            <DataFooter meta={chart.data.meta} />
          </>
        )}
      </Card>

      {t && (
        <div className="grid gap-6 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader title="Historical performance" subtitle="Total return on adjusted close; ≥1Y windows also show CAGR on hover" explain="performance" reading={performanceReading(t.performance, t.risk)} />
            <ReturnsBars performance={t.performance} />
            <div className="mt-6 border-t border-white/5 pt-5">
              <CardHeader title="What the indicators say now" subtitle="Plain-language description of the latest values. Not a forecast or advice." explain="signals" />
            </div>
            <ul className="space-y-2">
              {t.signals.map((s) => (
                <li key={s.indicator} className="rounded-lg bg-ink-900/60 px-3 py-2 text-sm">
                  <span className="font-medium text-slate-100">{s.indicator}</span> <span className="text-slate-300">{s.text}</span>
                </li>
              ))}
              {t.crossEvents.map((e) => (
                <li key={e.date} className="rounded-lg bg-ink-900/60 px-3 py-2 text-sm text-slate-300">
                  <span className="font-medium text-slate-100">{e.type === 'golden_cross' ? 'Golden cross' : 'Death cross'}</span> on {e.date}: {e.text}.
                </li>
              ))}
            </ul>
          </Card>
          <Card>
            <CardHeader title="Risk & levels" explain="risk" reading={riskReading(t.risk)} />
            <dl className="divide-y divide-white/5">
              <Stat term="realisedVol" label="Realised volatility (20d, ann.)" value={t.risk.realizedVol20dPct != null ? `${formatNumber(t.risk.realizedVol20dPct)}%` : '—'} />
              <Stat term="realisedVol" label="Realised volatility (1Y, ann.)" value={t.risk.realizedVol1yPct != null ? `${formatNumber(t.risk.realizedVol1yPct)}%` : '—'} />
              <Stat term="drawdown" label="Max drawdown (1Y)" value={formatPct(t.risk.maxDrawdown1yPct)} />
              <Stat term="drawdown" label="Current drawdown" value={formatPct(t.risk.currentDrawdownPct)} />
              <Stat term="week52" label="52-week range" value={`₹${formatPrice(t.risk.low52w)} – ₹${formatPrice(t.risk.high52w)}`} />
              <Stat term="support" label="Support (est.)" value={t.supportResistance.support.map(formatPrice).join(', ') || '—'} hint={t.supportResistance.method} />
              <Stat term="resistance" label="Resistance (est.)" value={t.supportResistance.resistance.map(formatPrice).join(', ') || '—'} hint={t.supportResistance.method} />
            </dl>
            <p className="mt-2 text-[11px] text-slate-500">Support/resistance: {t.supportResistance.method}. Heuristic levels, not predictions.</p>
          </Card>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader title="Key statistics" subtitle="Provider-aggregated, trailing basis" explain="keyStats" />
          {fundamentals ? (
            <dl className="divide-y divide-white/5">
              <Stat term="marketCap" label="Market cap" value={formatRupeeCompact(f.marketCap)} />
              <Stat term="revenue" label="Revenue (TTM)" value={formatRupeeCompact(f.revenue)} />
              <Stat term="netIncome" label="Net income (TTM)" value={formatRupeeCompact(f.netIncome)} />
              <Stat term="eps" label="EPS (TTM)" value={formatRupee(f.eps)} />
              <Stat term="pe" label="P/E" value={formatNumber(f.pe)} />
              <Stat term="pb" label="P/B" value={formatNumber(f.pb)} />
              <Stat term="roe" label="ROE" value={formatRatioPct(f.roe)} />
              <Stat term="debtToEquity" label="Debt / equity" value={f.debtToEquity != null ? formatNumber(f.debtToEquity / 100) : '—'} hint="Provider reports D/E in percent; shown here as a ratio" />
              <Stat term="currentRatio" label="Current ratio" value={formatNumber(f.currentRatio)} />
              <Stat term="operatingMargin" label="Operating margin" value={formatRatioPct(f.operatingMargin)} />
              <Stat term="netMargin" label="Net margin" value={formatRatioPct(f.netMargin)} />
              <Stat term="revenueGrowth" label="Revenue growth (YoY)" value={formatRatioPct(f.revenueGrowth)} />
              <Stat term="earningsGrowth" label="Earnings growth (YoY)" value={formatRatioPct(f.earningsGrowth)} />
              <Stat term="freeCashFlow" label="Free cash flow" value={formatRupeeCompact(f.freeCashFlow)} />
              <Stat term="dividendYield" label="Dividend yield (indicated)" hint="Indicated annual dividend per share ÷ current price, computed by ECONEX from provider rupee amounts" value={formatRatioPct(f.dividendYield, 2)} />
            </dl>
          ) : <p className="text-sm text-slate-500">No fundamentals stored for this company yet.</p>}
          <DataFooter source="Yahoo Finance key statistics" asOf={fundamentals?.asOf} asOfLabel="Fetched" freshness="EOD" note="ROCE and our own ratio calculations arrive in Phase 3" />
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader title="About the company" explain="about" />
          <p className="text-sm leading-relaxed text-slate-300">{company?.description ?? 'No description available.'}</p>
          {company?.website && (
            <a href={company.website} target="_blank" rel="noreferrer noopener" className="mt-3 inline-flex items-center gap-1 text-sm text-brand-400 hover:text-brand-300">
              Company website <ExternalLink className="size-3.5" />
            </a>
          )}
          <div className="mt-6 border-t border-white/5 pt-5">
            <CardHeader title="Indicator glossary" />
          </div>
          <dl className="grid gap-3 sm:grid-cols-2">
            {GLOSSARY_KEYS.map(([label, key]) => (
              <div key={key}><dt className="text-sm font-medium text-slate-200">{label}</dt><dd className="text-xs leading-relaxed text-slate-400">{GLOSSARY[key]}</dd></div>
            ))}
          </dl>
        </Card>
      </div>
    </div>
  );
}
