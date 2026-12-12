import { ArrowLeft, ExternalLink, ListChecks } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { DrawdownChart, MacdChart, RsiChart } from '../../charts/IndicatorCharts.jsx';
import PriceChart, { DEFAULT_LAYERS } from '../../charts/PriceChart.jsx';
import ReturnsBars from '../../charts/ReturnsBars.jsx';
import FinancialStatements from '../../components/company/FinancialStatements.jsx';
import InfoTip from '../../components/company/InfoTip.jsx';
import KeyPoints from '../../components/company/KeyPoints.jsx';
import KeyRatios from '../../components/company/KeyRatios.jsx';
import PeerTable from '../../components/company/PeerTable.jsx';
import ProsCons from '../../components/company/ProsCons.jsx';
import SectionNav from '../../components/company/SectionNav.jsx';
import Shareholding from '../../components/company/Shareholding.jsx';
import EsgCompanyCard from '../../components/esg/EsgCompanyCard.jsx';
import DataFooter from '../../components/feedback/DataFooter.jsx';
import { ErrorState, LoadingState } from '../../components/feedback/States.jsx';
import FinancialHealthCard from '../../components/fundamentals/FinancialHealthCard.jsx';
import ChartGuide from '../../components/help/ChartGuide.jsx';
import Explain from '../../components/help/Explain.jsx';
import PageIntro from '../../components/help/PageIntro.jsx';
import Term from '../../components/help/Term.jsx';
import Change from '../../components/market/Change.jsx';
import Badge from '../../components/ui/Badge.jsx';
import { Card, CardHeader } from '../../components/ui/Card.jsx';
import { drawdownReading, macdReading, performanceReading, quoteReading, RANGE_WORDS, riskReading, rsiReading } from '../../content/readings.js';
import { useLiveResource } from '../../hooks/useLiveResource.js';
import { stockService } from '../../services/stock.service.js';
import { formatNumber, formatPct, formatPrice } from '../../utils/format.js';

const RANGES = ['1M', '6M', '1Y', '3Y', '5Y', '10Y', 'MAX'];
const RANGE_LABEL = { '1Y': '1Yr', '3Y': '3Yr', '5Y': '5Yr', '10Y': '10Yr', MAX: 'Max' };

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

/** Price change over the shown range, and its yearly rate (CAGR) when the range is a year or longer. */
function rangeChange(rows) {
  const first = rows.find((r) => r.close != null);
  const last = rows.at(-1);
  if (!first || !last?.close) return null;
  const change = last.close / first.close - 1;
  const years = (new Date(last.date) - new Date(first.date)) / (365.25 * 86400000);
  return { change, cagr: years >= 0.99 ? (last.close / first.close) ** (1 / years) - 1 : null, years };
}

function Stat({ label, value, term, plain }) {
  return (
    <div className="flex justify-between gap-3 py-1.5 text-sm">
      <dt className="text-slate-400">{term ? <Term k={term}>{label}</Term> : label}{plain && <span className="block text-[11px] text-slate-500">{plain}</span>}</dt>
      <dd className="tabular-nums text-slate-100">{value}</dd>
    </div>
  );
}

export default function StockDetailsPage() {
  const { symbol: raw } = useParams();
  const symbol = decodeURIComponent(raw ?? '').toUpperCase();
  const [range, setRange] = useState('1Y');
  const [layers, setLayers] = useState(DEFAULT_LAYERS);
  const [keyPointsOpen, setKeyPointsOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const overview = useLiveResource(() => stockService.overview(symbol), [symbol]);
  const chart = useLiveResource(() => loadChart(symbol, range), [symbol, range]);
  const fin = useLiveResource(() => stockService.financials(symbol), [symbol]);

  if (overview.loading) return <LoadingState label={`Loading ${symbol}…`} />;
  if (overview.error) return <ErrorState message={overview.error.message} onRetry={overview.reload} />;

  const { company, quote, summary, hasProfile } = overview.data.data;
  const name = company?.name ?? quote?.name ?? symbol;
  const t = chart.data?.mode === 'technicals' ? chart.data.data : null;
  const rows = chart.data?.data.series ?? [];
  const move = rangeChange(rows);
  const finData = fin.data?.data;
  const latestYear = finData?.years?.find((y) => y.isLatest) ?? finData?.years?.[0];

  return (
    <div className="space-y-5">
      <Link to="/stocks" className="inline-flex items-center gap-1 text-sm text-slate-400 hover:text-slate-200"><ArrowLeft className="size-4" /> Stock explorer</Link>
      <PageIntro page="stockDetails" />
      <SectionNav />

      <Card id="overview" className="scroll-mt-24">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold text-white">{name}</h1>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
              <Badge>NSE: {symbol}</Badge>
              {company?.sector && <Badge tone="success">{company.sector}</Badge>}
              {company?.industry && <span className="text-slate-400">{company.industry}</span>}
              {company?.website && (
                <a href={company.website} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 text-brand-400 hover:text-brand-300">
                  {company.website.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')} <ExternalLink className="size-3.5" />
                </a>
              )}
            </div>
          </div>
          {quote && (
            <div className="text-right">
              <p className="text-3xl font-semibold tabular-nums text-white">₹{formatPrice(quote.last)}</p>
              <Change pct={quote.changePct} abs={quote.change} size="lg" />
              <p className="text-xs text-slate-500"><Term k="prevClose" align="right">Prev close</Term> ₹{formatPrice(quote.prevClose)} · <Term k="dayRange" align="right">Day</Term> {formatPrice(quote.dayLow)}–{formatPrice(quote.dayHigh)}</p>
            </div>
          )}
        </div>

        <div className="mt-5 grid gap-6 lg:grid-cols-5">
          <div className="lg:col-span-3"><KeyRatios summary={summary} /></div>
          <div className="lg:col-span-2">
            <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-300">About</h2>
            <p className={`text-sm leading-relaxed text-slate-300 ${aboutOpen ? '' : 'line-clamp-5'}`}>{company?.description ?? 'No description available.'}</p>
            {company?.description?.length > 320 && (
              <button type="button" onClick={() => setAboutOpen((v) => !v)} className="mt-1 text-xs text-sky-300 hover:text-sky-200">{aboutOpen ? 'Show less' : 'Read more'}</button>
            )}
            <div className="mt-4 rounded-xl border border-white/10 bg-ink-900/60 p-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-300">Key points</p>
              <p className="mt-1 text-xs text-slate-400">Business segments, revenue by product, plants and offices, markets, group companies and partnerships, from the company’s own BRSR report.</p>
              <button type="button" onClick={() => setKeyPointsOpen(true)} disabled={!hasProfile}
                className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-brand-500/15 px-3 py-1.5 text-sm font-medium text-brand-300 hover:bg-brand-500/25 disabled:cursor-not-allowed disabled:opacity-50">
                <ListChecks className="size-4" aria-hidden /> Open key points
              </button>
              {!hasProfile && <p className="mt-1.5 text-[11px] text-slate-500">Not available: this company’s BRSR report is not loaded.</p>}
            </div>
          </div>
        </div>
        <Explain id="quoteHeader" reading={quoteReading(quote, t?.risk)} spacing="mt-4" />
        <DataFooter meta={overview.data.meta} />
      </Card>
      <KeyPoints symbol={symbol} name={name} open={keyPointsOpen} onClose={() => setKeyPointsOpen(false)} />

      <Card id="chart" className="scroll-mt-24">
        <CardHeader title="Share price" subtitle="Price only; dividends are not included" explain="priceChart" />
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <div className="flex rounded-lg border border-white/10 p-0.5" role="group" aria-label="Time range">
            {RANGES.map((r) => (
              <button key={r} type="button" aria-pressed={range === r} onClick={() => setRange(r)} title={`Show ${RANGE_WORDS[r]}`}
                className={`rounded-md px-3 py-1 text-xs font-medium ${range === r ? 'bg-brand-500/15 text-brand-300' : 'text-slate-400 hover:text-slate-200'}`}>{RANGE_LABEL[r] ?? r}</button>
            ))}
          </div>
          {move && (
            <div className="flex items-center gap-3 rounded-lg border border-white/10 px-3 py-1.5 text-xs tabular-nums" aria-label={`Change over ${RANGE_WORDS[range]}`}>
              <span className={move.change >= 0 ? 'text-gain' : 'text-loss'}>{move.change >= 0 ? '▲' : '▼'} {formatPct(move.change * 100, 1)}</span>
              {move.cagr != null && (
                <span className="inline-flex items-center gap-1 border-l border-white/10 pl-3 text-slate-300">
                  {formatPct(move.cagr * 100, 1)} <span className="text-[10px] uppercase tracking-wide text-slate-500">CAGR</span>
                  <InfoTip title="CAGR" align="right">Compound annual growth rate: the steady yearly growth that would turn the first price of this range into today’s price, over {formatNumber(move.years, 1)} years.</InfoTip>
                </span>
              )}
            </div>
          )}
        </div>
        {chart.loading && <LoadingState label="Loading chart…" />}
        {chart.error && <ErrorState message={chart.error.message} onRetry={chart.reload} />}
        {!chart.loading && !chart.error && (
          <>
            {chart.data.mode === 'history' && (
              <p className="mb-3 rounded-lg border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-xs text-amber-200">Indicators unavailable ({chart.data.mlError}). Showing stored price history only.</p>
            )}
            {t?.dataQuality?.warning && (
              <p role="note" className="mb-3 rounded-lg border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-xs text-amber-200">Data-quality warning: {t.dataQuality.warning}</p>
            )}
            <PriceChart rows={rows} layers={layers} onLayersChange={setLayers} />
            <ChartGuide rows={rows} range={range} hasIndicators={!!t} />
            {t && (
              <details className="mt-5 rounded-xl border border-white/5 bg-ink-900/40 px-4 py-3">
                <summary className="cursor-pointer text-sm font-medium text-slate-200">Technical details: past returns, risk and indicators</summary>
                <div className="mt-4 space-y-6">
                  <div>
                    <CardHeader title="Historical performance" subtitle="Growth of money invested earlier (dividends included)" explain="performance" reading={performanceReading(t.performance, t.risk)} />
                    <ReturnsBars performance={t.performance} />
                  </div>
                  <div className="grid gap-6 lg:grid-cols-3">
                    <div><RsiChart rows={rows} /><Explain id="rsiChart" reading={rsiReading(rows.at(-1))} spacing="mt-2" /></div>
                    <div><MacdChart rows={rows} /><Explain id="macdChart" reading={macdReading(rows.at(-1))} spacing="mt-2" /></div>
                    <div><DrawdownChart rows={rows} /><Explain id="drawdownChart" reading={drawdownReading(rows.at(-1))} spacing="mt-2" /></div>
                  </div>
                  <div className="grid gap-6 lg:grid-cols-2">
                    <div>
                      <CardHeader title="Risk & levels" explain="risk" reading={riskReading(t.risk)} />
                      <dl className="divide-y divide-white/5">
                        <Stat term="realisedVol" label="Volatility, last 1 year" value={t.risk.realizedVol1yPct != null ? `${formatNumber(t.risk.realizedVol1yPct)}%` : '—'} />
                        <Stat term="drawdown" label="Max drawdown (1Y)" value={formatPct(t.risk.maxDrawdown1yPct)} />
                        <Stat term="drawdown" label="Current drawdown" value={formatPct(t.risk.currentDrawdownPct)} />
                        <Stat term="support" label="Support (estimate)" value={t.supportResistance.support.map(formatPrice).join(', ') || '—'} />
                        <Stat term="resistance" label="Resistance (estimate)" value={t.supportResistance.resistance.map(formatPrice).join(', ') || '—'} />
                      </dl>
                      <p className="mt-2 text-[11px] text-slate-500">Support/resistance: {t.supportResistance.method}. Heuristic levels, not predictions.</p>
                    </div>
                    <div>
                      <CardHeader title="What the indicators say now" subtitle="Latest readings in plain sentences. Not a prediction or advice." explain="signals" />
                      <ul className="space-y-2">
                        {t.signals.map((s) => (
                          <li key={s.indicator} className="rounded-lg bg-ink-900/60 px-3 py-2 text-sm"><span className="font-medium text-slate-100">{s.indicator}</span> <span className="text-slate-300">{s.text}</span></li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>
              </details>
            )}
            <DataFooter meta={chart.data.meta} />
          </>
        )}
      </Card>

      {fin.loading && <LoadingState label="Loading results…" />}
      {fin.error && (fin.error.status === 404
        ? <Card><p className="text-sm text-slate-400">No yearly results are stored for this company yet, so analysis, peers and statements are not available.</p></Card>
        : <ErrorState message={fin.error.message} onRetry={fin.reload} />)}
      {finData && (
        <>
          <ProsCons analysis={latestYear?.analysis} />
          <PeerTable symbol={symbol} />
          <FinancialStatements fin={finData} meta={fin.data.meta} performance={t?.performance} />
          <Shareholding holders={latestYear?.holders} asOf={latestYear?.holdersAsOf} />
        </>
      )}
      <div id="health" className="scroll-mt-24"><FinancialHealthCard symbol={symbol} /></div>
      <EsgCompanyCard symbol={symbol} />
    </div>
  );
}
