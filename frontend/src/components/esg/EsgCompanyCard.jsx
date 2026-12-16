import { useEffect } from 'react';
import { Link } from 'react-router';
import { esgScoreReading, reliabilityReading } from '../../content/readings.js';
import { useAsync } from '../../hooks/useAsync.js';
import { esgService } from '../../services/esg.service.js';
import { formatDateIST, formatNumber } from '../../utils/format.js';
import DataFooter from '../feedback/DataFooter.jsx';
import { ErrorState, LoadingState } from '../feedback/States.jsx';
import Explain from '../help/Explain.jsx';
import Term from '../help/Term.jsx';
import { Card, CardHeader } from '../ui/Card.jsx';
import ReliabilityBadge from './ReliabilityBadge.jsx';
import ScoreMeter from './ScoreMeter.jsx';

const PILLARS = [['E', 'Environment', 'pillarE'], ['S', 'People', 'pillarS'], ['G', 'How it is run', 'pillarG']];
const pct = (v) => (typeof v === 'number' ? `${Math.round(v * 100)}%` : '—');

/** Loads the methodology for labels; falls back to raw keys if the ML service is unavailable. */
async function load(symbol) {
  const [company, method] = await Promise.all([
    esgService.company(symbol),
    esgService.methodology().catch(() => null),
  ]);
  return { company, method: method?.data?.esg ?? null };
}

function ItemList({ title, items, labels }) {
  if (!items.length) return null;
  return (
    <div>
      <p className="mb-2 text-xs font-medium text-slate-300">{title}</p>
      <ul className="space-y-2">
        {items.map((i) => (
          <li key={i.key} className="rounded-lg bg-ink-900/60 px-3 py-2">
            <div className="flex items-center justify-between gap-3 text-sm">
              <span className="text-slate-200">{labels[i.key]?.label ?? i.key}</span>
              <span className="shrink-0 text-xs tabular-nums text-slate-400">
                <Term k="percentile" align="right">{Math.round(i.percentile)}th percentile</Term>
              </span>
            </div>
            <p className="text-[11px] text-slate-500">
              Value {formatNumber(i.value)} {labels[i.key]?.unit ?? ''} · compared with {i.peerGroup?.startsWith('sector:') ? `${i.peerGroup.slice(7)} companies` : 'all companies with data'}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function EsgCompanyCard({ symbol }) {
  const res = useAsync(() => load(symbol), [symbol]);
  // Arriving from the ESG pages (/stocks/X#esg): scroll here once the card has rendered.
  useEffect(() => {
    if (!res.loading && window.location.hash === '#esg') document.getElementById('esg')?.scrollIntoView({ block: 'start' });
  }, [res.loading]);
  if (res.loading) return <Card><LoadingState label="Loading ESG data…" /></Card>;
  if (res.error) return <Card><ErrorState message={res.error.message} onRetry={res.reload} /></Card>;

  const { data, meta } = res.data.company;
  const method = res.data.method;
  const labels = Object.fromEntries((method?.indicators ?? []).map((i) => [i.key, i]));
  const rawLabels = method?.rawFields ?? {};

  if (!data.hasData) {
    return (
      <Card id="esg">
        <CardHeader title="Sustainability (ESG)" explain="esgCompany" />
        <div className="rounded-lg border border-white/10 bg-ink-900/60 px-4 py-4 text-sm text-slate-300">
          <p className="font-medium text-slate-100">No ESG report loaded for this company yet.</p>
          <p className="mt-1 text-xs leading-relaxed text-slate-400">
            ESG scores here come only from the company’s own yearly <Term k="brsr">BRSR</Term> report. Until that report is loaded,
            nothing is shown: ECONEX never guesses or fills in ESG numbers.
          </p>
        </div>
        <p className="mt-3 text-xs text-slate-500"><Link to="/esg" className="text-brand-400 hover:text-brand-300">See which companies have ESG data →</Link></p>
      </Card>
    );
  }

  const { latest, reliability, reported, history } = data;
  const sorted = [...(latest.indicatorScores ?? [])].sort((a, b) => b.percentile - a.percentile);
  const best = sorted.slice(0, 3);
  const worst = sorted.length > 3 ? sorted.slice(-3).reverse() : [];

  return (
    <Card id="esg">
      <CardHeader title="Sustainability (ESG)" subtitle={`From the company’s BRSR report for ${latest.fiscalYear}, compared with similar companies`}
        explain="esgCompany" reading={esgScoreReading(latest)} />

      <div className="grid gap-6 lg:grid-cols-3">
        <div>
          <p className="text-xs text-slate-400"><Term k="esgScore">ESG score</Term> · {latest.fiscalYear}</p>
          <p className="mt-1 text-4xl font-semibold tabular-nums text-white">
            {latest.rated ? Math.round(latest.esgScore) : <span className="text-xl text-slate-400">Not rated</span>}
            {latest.rated && <span className="text-base text-slate-500"> / 100</span>}
          </p>
          {!latest.rated && <p className="mt-1 text-xs text-slate-400">{latest.notRatedReason}</p>}
          <dl className="mt-4 space-y-3">
            {PILLARS.map(([k, label, term]) => (
              <div key={k}>
                <dt className="flex justify-between text-xs text-slate-300">
                  <Term k={term}>{k} · {label}</Term>
                  <span className="text-slate-500"><Term k="completeness" align="right">reported {pct(latest.pillars?.[k]?.completeness)}</Term></span>
                </dt>
                <dd className="mt-1"><ScoreMeter value={latest.pillars?.[k]?.adjusted} label={`${label} score`} /></dd>
              </div>
            ))}
          </dl>
          <p className="mt-4 text-xs text-slate-400">
            <Term k="completeness">Reported overall</Term> {pct(latest.completeness)} · <Term k="confidence">Confidence</Term> {pct(latest.confidence)}
          </p>
          <p className="mt-1 text-xs text-slate-400"><Term k="assurance">Independent check</Term>: {latest.assurance ?? 'none'}</p>
          {latest.reportingBoundary && (
            <p className="mt-1 text-xs text-slate-400">
              <Term k="reportingBoundary">Report covers</Term>: {/consolidated/i.test(latest.reportingBoundary) ? 'the whole group (consolidated)' : 'this company only (standalone)'}
            </p>
          )}
          {latest.revenueBasis && !latest.revenueBasis.startsWith('BRSR') && (
            <p role="note" className="mt-3 rounded-lg border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-xs text-amber-200">{latest.revenueBasis}</p>
          )}
        </div>

        <div className="space-y-5 lg:col-span-2">
          <div className="grid gap-5 sm:grid-cols-2">
            <ItemList title="Best items (compared with peers)" items={best} labels={labels} />
            <ItemList title="Weakest items" items={worst} labels={labels} />
          </div>
          {latest.missingIndicators?.length > 0 && (
            <p className="text-xs text-slate-500">
              Not reported or not loaded: {latest.missingIndicators.map((k) => labels[k]?.label ?? k).join(', ')}. These are left out of the score, not counted as zero.
            </p>
          )}
          {latest.excludedIndicators?.length > 0 && (
            <p role="note" className="rounded-lg border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-xs text-amber-200">
              Left out until checked: {latest.excludedIndicators.map((k) => labels[k]?.label ?? k).join(', ')}. The reported number looks impossible (far from every other company, or too small for the company’s number of employees), so it is probably a unit mistake. We do not rank it as best or worst; the reasons are listed under “How much can you trust these numbers?”.
            </p>
          )}

          <div className="border-t border-white/5 pt-4">
            <p className="mb-1 text-xs font-medium text-slate-300">How much can you trust these numbers?</p>
            <div className="flex flex-wrap items-center gap-3">
              <ReliabilityBadge band={reliability?.band} score={reliability?.reliabilityScore} />
              <span className="text-xs text-slate-400">{reliabilityReading(reliability)}</span>
            </div>
            {reliability?.issues?.filter((i) => i.severity === 'warning').length > 0 && (
              <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-slate-400">
                {reliability.issues.filter((i) => i.severity === 'warning').map((i) => <li key={i.message}>{i.message}</li>)}
              </ul>
            )}
            <p className="mt-2 text-[11px] text-slate-500"><Link to="/esg/reliability" className="text-brand-400 hover:text-brand-300">Data reliability for all companies →</Link></p>
          </div>

          {reported?.raw && (
            <details className="rounded-lg border border-white/5 bg-ink-900/40 px-3 py-2">
              <summary className="cursor-pointer text-xs font-medium text-slate-300">The reported numbers and where each one came from</summary>
              <div className="mt-2 overflow-x-auto"><table className="w-full text-xs">
                <thead><tr className="text-left text-[11px] uppercase text-slate-500"><th className="py-1 font-medium">Item</th><th className="py-1 text-right font-medium">Value</th><th className="py-1 pl-3 font-medium">Source</th></tr></thead>
                <tbody className="divide-y divide-white/5">
                  {Object.entries(reported.raw).map(([k, v]) => {
                    const src = reported.sources?.[k] ?? {};
                    return (
                      <tr key={k}>
                        <td className="py-1.5 text-slate-300">{rawLabels[k]?.label ?? k}</td>
                        <td className="py-1.5 text-right tabular-nums text-slate-100">{formatNumber(v)} {rawLabels[k]?.unit ?? ''}</td>
                        <td className="py-1.5 pl-3 text-slate-500">{[src.file, src.page && `page ${src.page}`, src.element].filter(Boolean).join(' · ') || '—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table></div>
            </details>
          )}

          {history?.length > 1 && (
            <div>
              <p className="mb-1 text-xs font-medium text-slate-300">Year by year</p>
              <div className="overflow-x-auto"><table className="w-full text-xs">
                <thead><tr className="text-left text-[11px] uppercase text-slate-500"><th className="py-1 font-medium">Year</th><th className="py-1 text-right font-medium">ESG</th><th className="py-1 text-right font-medium">E</th><th className="py-1 text-right font-medium">S</th><th className="py-1 text-right font-medium">G</th><th className="py-1 text-right font-medium">Reliability</th></tr></thead>
                <tbody className="divide-y divide-white/5 tabular-nums">
                  {history.map((h) => (
                    <tr key={h.fiscalYear}>
                      <td className="py-1.5 text-slate-300">{h.fiscalYear}{h.basis === 'prior_year_column' && <sup title="From the previous-year column of the next year's BRSR report">*</sup>}</td>
                      <td className="py-1.5 text-right text-slate-100">{h.rated ? Math.round(h.esgScore) : h.basis === 'prior_year_column' ? 'No overall' : 'Not rated'}</td>
                      {['E', 'S', 'G'].map((p) => <td key={p} className="py-1.5 text-right text-slate-300">{h.pillars?.[p]?.adjusted != null ? Math.round(h.pillars[p].adjusted) : '—'}</td>)}
                      <td className="py-1.5 text-right text-slate-300">{h.reliabilityScore != null ? Math.round(h.reliabilityScore) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table></div>
              <p className="mt-1 text-[11px] text-slate-500">Each year is compared with the companies that reported that same year.</p>
              {history.some((h) => h.basis === 'prior_year_column') && (
                <p className="mt-1 text-[11px] leading-snug text-slate-500">
                  * From the previous-year column printed in the next year’s BRSR report (no separate report loaded). Governance and headcount-based items are printed only for the current year, so there is no overall ESG score for that year and its S score rests on fewer items (not comparable); E is comparable when the same items were reported. Its turnover is not printed either: per-₹-crore items use this year’s turnover scaled by the change in yearly revenue.
                </p>
              )}
            </div>
          )}
        </div>
      </div>
      <Explain id="esgMethodology" spacing="mt-5" />
      <DataFooter meta={meta} asOfLabel="Scored" note={`Methodology ${meta.methodologyVersion} · period ending ${formatDateIST(latest.periodEnd)}`} />
    </Card>
  );
}
