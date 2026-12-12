import { ArrowLeft, ExternalLink } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { DrawdownChart, MacdChart, RsiChart } from '../../charts/IndicatorCharts.jsx';
import PriceChart from '../../charts/PriceChart.jsx';
import ReturnsBars from '../../charts/ReturnsBars.jsx';
import DataFooter from '../../components/feedback/DataFooter.jsx';
import EsgCompanyCard from '../../components/esg/EsgCompanyCard.jsx';
import FinancialHealthCard from '../../components/fundamentals/FinancialHealthCard.jsx';
import ChartGuide from '../../components/help/ChartGuide.jsx';
import Explain from '../../components/help/Explain.jsx';
import PageIntro from '../../components/help/PageIntro.jsx';
import Term from '../../components/help/Term.jsx';
import { ErrorState, LoadingState } from '../../components/feedback/States.jsx';
import Change from '../../components/market/Change.jsx';
import Badge from '../../components/ui/Badge.jsx';
import { Card, CardHeader } from '../../components/ui/Card.jsx';
import { GLOSSARY } from '../../content/glossary.js';
import {
  drawdownReading, macdReading, performanceReading, quoteReading, RANGE_WORDS, riskReading, rsiReading, tenThousand,
} from '../../content/readings.js';
import { useLiveResource } from '../../hooks/useLiveResource.js';
import { stockService } from '../../services/stock.service.js';
import { formatDateIST, formatNumber, formatPct, formatPrice, formatRatioPct, formatRupee, formatRupeeCompact } from '../../utils/format.js';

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

/** One labelled number. `plain` = a short everyday meaning shown under the label. */
function Stat({ label, value, hint, term, plain }) {
  return (
    <div className="flex justify-between gap-3 py-1.5 text-sm">
      <dt className="text-slate-400" title={hint}>
        {term ? <Term k={term}>{label}</Term> : label}
        {plain && <span className="block text-[11px] leading-snug text-slate-500">{plain}</span>}
      </dt>
      <dd className="tabular-nums text-slate-100">{value}</dd>
    </div>
  );
}

const PERIOD_WORDS = { '1W': '1 week ago', '1M': '1 month ago', '3M': '3 months ago', '6M': '6 months ago', '1Y': '1 year ago', '3Y': '3 years ago', '5Y': '5 years ago', MAX: 'at the start of our data' };

/** Beginner view of past returns: what ₹10,000 invested earlier would be worth today. */
function TenThousandTable({ performance }) {
  const items = Object.keys(PERIOD_WORDS).filter((k) => performance?.[k]?.returnPct != null);
  if (!items.length) return null;
  const inr = (v) => `₹${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(v)}`;
  return (
    <div className="mt-4">
      <p className="mb-2 text-xs font-medium text-slate-300">If you had invested ₹10,000 … it would be worth about this today (dividends included):</p>
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {items.map((k) => {
          const v = tenThousand(performance[k].returnPct);
          return (
            <div key={k} className="rounded-lg bg-ink-900/60 px-3 py-2">
              <dt className="text-[11px] text-slate-400">{PERIOD_WORDS[k]}{k === 'MAX' && performance[k].from ? ` (${formatDateIST(`${performance[k].from}T12:00:00Z`)})` : ''}</dt>
              <dd className="tabular-nums text-sm text-slate-100">
                {inr(v)} <span className={v >= 10000 ? 'text-gain' : 'text-loss'}>{v >= 10000 ? '▲' : '▼'}</span>
              </dd>
            </div>
          );
        })}
      </dl>
      <p className="mt-2 text-[11px] text-slate-500">Past results only. They do not promise what will happen next.</p>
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
          subtitle="How the share price moved over time (one candle = one day)"
          explain="priceChart"
          action={
            <div className="flex gap-1 rounded-lg bg-ink-900 p-1" role="group" aria-label="Time range">
              {RANGES.map((r) => (
                <button key={r} type="button" aria-pressed={range === r} onClick={() => setRange(r)} title={`Show ${RANGE_WORDS[r]}`}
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
            <ChartGuide rows={rows} range={range} hasIndicators={!!t} />
            {t && (
              <div className="mt-6 grid gap-6 lg:grid-cols-3">
                <div><RsiChart rows={rows} /><Explain id="rsiChart" reading={rsiReading(rows.at(-1))} spacing="mt-2" /></div>
                <div><MacdChart rows={rows} /><Explain id="macdChart" reading={macdReading(rows.at(-1))} spacing="mt-2" /></div>
                <div><DrawdownChart rows={rows} /><Explain id="drawdownChart" reading={drawdownReading(rows.at(-1))} spacing="mt-2" /></div>
              </div>
            )}
            <DataFooter meta={chart.data.meta} />
          </>
        )}
      </Card>

      {t && (
        <div className="grid gap-6 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader title="Historical performance" subtitle="How much money invested earlier would have grown or shrunk (dividends included)" explain="performance" reading={performanceReading(t.performance, t.risk)} />
            <ReturnsBars performance={t.performance} />
            <TenThousandTable performance={t.performance} />
            <div className="mt-6 border-t border-white/5 pt-5">
              <CardHeader title="What the indicators say now" subtitle="The chart tools’ latest readings in plain sentences. Not a prediction or advice." explain="signals" />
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
              <Stat term="realisedVol" label="Volatility, last 1 month" plain="How bumpy the price was (yearly rate)" value={t.risk.realizedVol20dPct != null ? `${formatNumber(t.risk.realizedVol20dPct)}%` : '—'} />
              <Stat term="realisedVol" label="Volatility, last 1 year" plain="How bumpy the price was (yearly rate)" value={t.risk.realizedVol1yPct != null ? `${formatNumber(t.risk.realizedVol1yPct)}%` : '—'} />
              <Stat term="drawdown" label="Max drawdown (1Y)" plain="Biggest fall from a high in the last year" value={formatPct(t.risk.maxDrawdown1yPct)} />
              <Stat term="drawdown" label="Current drawdown" plain="How far below its best price it is now" value={formatPct(t.risk.currentDrawdownPct)} />
              <Stat term="week52" label="52-week range" plain="Lowest and highest price in the last year" value={`₹${formatPrice(t.risk.low52w)} – ₹${formatPrice(t.risk.high52w)}`} />
              <Stat term="support" label="Support (estimate)" plain="Recent “floor” prices where it bounced up" value={t.supportResistance.support.map(formatPrice).join(', ') || '—'} hint={t.supportResistance.method} />
              <Stat term="resistance" label="Resistance (estimate)" plain="Recent “ceiling” prices where it turned down" value={t.supportResistance.resistance.map(formatPrice).join(', ') || '—'} hint={t.supportResistance.method} />
            </dl>
            <p className="mt-2 text-[11px] text-slate-500">Support/resistance: {t.supportResistance.method}. Heuristic levels, not predictions.</p>
          </Card>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader title="Key statistics" subtitle="The company’s main money numbers, last 12 months (from Yahoo Finance)" explain="keyStats" />
          {fundamentals ? (
            <dl className="divide-y divide-white/5">
              <Stat term="marketCap" label="Market cap" plain="Value of the whole company" value={formatRupeeCompact(f.marketCap)} />
              <Stat term="revenue" label="Revenue (TTM)" plain="Total sales, last 12 months" value={formatRupeeCompact(f.revenue)} />
              <Stat term="netIncome" label="Net income (TTM)" plain="Profit after all costs, last 12 months" value={formatRupeeCompact(f.netIncome)} />
              <Stat term="eps" label="EPS (TTM)" plain="Profit for each single share" value={formatRupee(f.eps)} />
              <Stat term="pe" label="P/E" plain="₹ paid for each ₹1 of yearly profit" value={formatNumber(f.pe)} />
              <Stat term="pb" label="P/B" plain="Price compared with the company’s paper value" value={formatNumber(f.pb)} />
              <Stat term="roe" label="ROE" plain="Profit made on the owners’ money" value={formatRatioPct(f.roe)} />
              <Stat term="debtToEquity" label="Debt / equity" plain="Borrowing compared with owners’ money" value={f.debtToEquity != null ? formatNumber(f.debtToEquity / 100) : '—'} hint="Provider reports D/E in percent; shown here as a ratio" />
              <Stat term="currentRatio" label="Current ratio" plain="Can it pay its near-term bills? (above 1 = yes)" value={formatNumber(f.currentRatio)} />
              <Stat term="operatingMargin" label="Operating margin" plain="Business profit per ₹100 of sales" value={formatRatioPct(f.operatingMargin)} />
              <Stat term="netMargin" label="Net margin" plain="Final profit per ₹100 of sales" value={formatRatioPct(f.netMargin)} />
              <Stat term="revenueGrowth" label="Revenue growth (YoY)" plain="Sales compared with a year ago" value={formatRatioPct(f.revenueGrowth)} />
              <Stat term="earningsGrowth" label="Earnings growth (YoY)" plain="Profit compared with a year ago" value={formatRatioPct(f.earningsGrowth)} />
              <Stat term="freeCashFlow" label="Free cash flow" plain="Cash left after running costs and investments" value={formatRupeeCompact(f.freeCashFlow)} />
              <Stat term="dividendYield" label="Dividend yield" plain="Yearly cash paid to shareholders, as % of price" hint="Indicated annual dividend per share ÷ current price, computed by ECONEX from provider rupee amounts" value={formatRatioPct(f.dividendYield, 2)} />
            </dl>
          ) : <p className="text-sm text-slate-500">No fundamentals stored for this company yet.</p>}
          <DataFooter source="Yahoo Finance key statistics" asOf={fundamentals?.asOf} asOfLabel="Fetched" freshness="EOD" note="Provider figures, last 12 months. ECONEX’s own year-by-year ratios are in “Financial health”." />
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

      <FinancialHealthCard symbol={symbol} />
      <EsgCompanyCard symbol={symbol} />
    </div>
  );
}
