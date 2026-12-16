import { Fragment, useMemo, useState } from 'react';
import { Link } from 'react-router';
import DataFooter from '../../components/feedback/DataFooter.jsx';
import { EmptyState, ErrorState, LoadingState } from '../../components/feedback/States.jsx';
import Explain from '../../components/help/Explain.jsx';
import PageIntro from '../../components/help/PageIntro.jsx';
import Term from '../../components/help/Term.jsx';
import Badge from '../../components/ui/Badge.jsx';
import { Card, CardHeader } from '../../components/ui/Card.jsx';
import CollapsibleCard from '../../components/ui/CollapsibleCard.jsx';
import {
  amount, beatsText, driverText, factor, targetVerdict, typicalError, verdictReading,
} from '../../content/mlReadings.js';
import { useAsync } from '../../hooks/useAsync.js';
import { predictionService } from '../../services/ml.service.js';
import { cn } from '../../utils/cn.js';
import { formatNumber } from '../../utils/format.js';

const FOOTPRINTS = ['energy', 'emissions', 'water'];
const SHORT = { energy: 'Energy', emissions: 'Emissions (Scope 1+2)', water: 'Water', esgScore: 'ESG score', E: 'E', S: 'S', G: 'G' };
const MODEL_TERM = { linear: 'linearRegression', random_forest: 'randomForest', xgboost: 'xgboost' };

function VerdictCard({ targets }) {
  return (
    <Card>
      <CardHeader title="What can be predicted" subtitle="Each ESG figure, tested on companies the models had never seen" explain="m4Verdicts" />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {targets.map((t) => {
          const v = targetVerdict(t);
          const best = t.models.find((m) => m.bestLearned);
          return (
            <div key={t.target} className="rounded-xl border border-white/5 bg-ink-900/60 p-4" data-testid={`verdict-${t.target}`}>
              <p className="text-xs text-slate-400">{t.label}{t.unit ? ` (${t.unit})` : ''}</p>
              <Badge tone={v.tone} className="mt-2">{v.label}</Badge>
              <p className="mt-2 text-[11px] leading-relaxed text-slate-400">
                Best model: {best?.label ?? '—'}, {typicalError(t.kind, best?.metrics?.mae?.mean)}
                {best?.metrics?.r2 && <> · R² {formatNumber(best.metrics.r2.mean, 2)}</>}
              </p>
            </div>
          );
        })}
      </div>
    </Card>
  );
}

function ModelsCard({ targets }) {
  const [sel, setSel] = useState(targets[0]?.target);
  const t = targets.find((x) => x.target === sel) ?? targets[0];
  const used = t.models.find((m) => m.usedForEstimates);
  const best = t.models.find((m) => m.bestLearned);
  const impModel = used?.importance?.length ? used : best;
  const imp = impModel?.importance ?? [];
  const maxImp = Math.max(0.0001, ...imp.map((i) => i.maeIncrease));
  const closeLabel = t.kind === 'log_amount' ? 'Within ×2 of real' : 'Within 10 points';
  return (
    <CollapsibleCard title="How the models were tested" subtitle={`${t.n} companies with a BRSR report · ${t.evaluation}`} explain="m4Models" reading={verdictReading(t)}>
      <div className="mb-3 flex flex-wrap gap-1.5" role="tablist" aria-label="ESG figure">
        {targets.map((x) => (
          <button key={x.target} type="button" role="tab" aria-selected={x.target === t.target} onClick={() => setSel(x.target)}
            className={cn('rounded-lg px-2.5 py-1 text-xs', x.target === t.target ? 'bg-sky-500/20 text-sky-200' : 'bg-white/5 text-slate-400 hover:text-slate-200')}>
            {SHORT[x.target] ?? x.label}
          </button>
        ))}
      </div>
      <div className="-mx-5 overflow-x-auto">
        <table className="w-full min-w-[720px] text-sm">
          <caption className="sr-only">Model comparison for {t.label}</caption>
          <thead>
            <tr className="text-left text-[11px] uppercase tracking-wide text-slate-500">
              <th className="px-5 py-2 font-medium">Model</th>
              <th className="px-3 py-2 text-right font-medium"><Term k="mae" align="right">Typical error</Term></th>
              <th className="px-3 py-2 text-right font-medium"><Term k="r2" align="right">R²</Term></th>
              <th className="px-3 py-2 text-right font-medium">{closeLabel}</th>
              <th className="px-5 py-2 font-medium"><Term k="wilcoxon">Better than both simple rules?</Term></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {t.models.map((m) => (
              <tr key={m.model}>
                <td className="px-5 py-2.5 text-slate-100">
                  <Term k={MODEL_TERM[m.model] ?? 'baselineModel'}>{m.label}</Term>
                  {m.usedForEstimates && <span className="ml-1.5 rounded bg-brand-500/15 px-1.5 py-0.5 text-[10px] text-brand-300">used</span>}
                </td>
                <td className="px-3 py-2.5 text-right tabular-nums text-slate-200">
                  {t.kind === 'log_amount' ? `${formatNumber(m.metrics.mae.mean, 3)} (${factor(m.metrics.mae.mean)})` : formatNumber(m.metrics.mae.mean, 2)}
                </td>
                <td className="px-3 py-2.5 text-right tabular-nums text-slate-200">{formatNumber(m.metrics.r2?.mean, 2)}</td>
                <td className="px-3 py-2.5 text-right tabular-nums text-slate-200">{m.metrics.close ? `${Math.round(m.metrics.close.mean * 100)}%` : '—'}</td>
                <td className="px-5 py-2.5 text-xs text-slate-400">{beatsText(m)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {t.kind === 'log_amount' && <p className="mt-2 text-[11px] text-slate-500">Footprints are scored on the <Term k="logScale">log scale</Term>: an error of 0.30 means off by about ×2.</p>}
      {imp.length > 0 && (
        <div className="mt-5">
          <h3 className="text-xs font-semibold text-slate-200">What the {impModel.label.toLowerCase()} relies on most</h3>
          <p className="mb-2 text-[11px] text-slate-500">
            How much worse the typical error gets when one input is scrambled.{impModel !== used && ' Shown for the best model, even though it is not used for estimates.'}
          </p>
          <ul className="mb-3 space-y-1.5">
            {imp.slice(0, 6).map((i) => (
              <li key={i.feature} className="grid grid-cols-[minmax(0,14rem)_1fr_auto] items-center gap-3 text-xs">
                <span className="truncate text-slate-300">{i.label}</span>
                <span className="h-1.5 rounded-full bg-white/10" aria-hidden>
                  <span className="block h-1.5 rounded-full bg-sky-400" style={{ width: `${Math.max(2, (i.maeIncrease / maxImp) * 100)}%` }} />
                </span>
                <span className="tabular-nums text-slate-400">+{formatNumber(i.maeIncrease, 3)}</span>
              </li>
            ))}
          </ul>
          <Explain id="m4Importance" spacing="mb-0" />
        </div>
      )}
    </CollapsibleCard>
  );
}

function Drivers({ p, kind }) {
  if (!p.drivers?.length) return <p className="text-[11px] text-slate-500">{p.method === 'sector median' ? 'Typical value of the sector: no individual drivers.' : 'No breakdown for this model.'}</p>;
  return (
    <ul className="space-y-0.5 text-[11px]">
      {p.drivers.map((d) => (
        <li key={d.feature} className="flex justify-between gap-3">
          <span className="text-slate-300">{d.label}</span>
          <span className={cn('tabular-nums', d.points >= 0 ? 'text-amber-300' : 'text-sky-300')}>{driverText(kind, d.points)}</span>
        </li>
      ))}
    </ul>
  );
}

function EstimatesCard({ rows, targets, intervalLevel }) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(null);
  const units = Object.fromEntries(targets.map((t) => [t.target, t.unit]));
  const kinds = Object.fromEntries(targets.map((t) => [t.target, t.kind]));
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s ? rows.filter((r) => r.symbol.toLowerCase().includes(s) || (r.name ?? '').toLowerCase().includes(s)) : rows;
  }, [rows, q]);
  const noFiling = rows.filter((r) => !r.hasFiling).length;
  return (
    <Card>
      <CardHeader title="Estimates" subtitle={`${noFiling} companies with no BRSR report in ECONEX, ${rows.length - noFiling} with a gap in theirs · ${intervalLevel ? Math.round(intervalLevel * 100) : 80}% likely ranges`}
        explain="m4Estimates"
        action={<input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search company" aria-label="Search estimates"
          className="w-40 rounded-lg border border-white/10 bg-ink-900 px-2.5 py-1 text-xs text-slate-200 placeholder:text-slate-500" />} />
      {shown.length === 0 ? <EmptyState title="No matching company" /> : (
        <div className="-mx-5 max-h-[36rem] overflow-auto">
          <table className="w-full min-w-[760px] text-sm">
            <caption className="sr-only">Estimated environmental footprints</caption>
            <thead>
              <tr className="sticky top-0 bg-ink-800 text-left text-[11px] uppercase tracking-wide text-slate-500">
                <th className="px-5 py-2 font-medium">Company</th>
                {FOOTPRINTS.map((f) => <th key={f} className="px-3 py-2 font-medium">{SHORT[f]} ({units[f]})</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {shown.slice(0, 200).map((r) => (
                <Fragment key={r.symbol}>
                  <tr className="cursor-pointer hover:bg-white/[0.03]" onClick={() => setOpen(open === r.symbol ? null : r.symbol)}
                    aria-expanded={open === r.symbol}>
                    <td className="px-5 py-2.5">
                      <Link to={`/stocks/${encodeURIComponent(r.symbol)}`} onClick={(e) => e.stopPropagation()} className="font-medium text-slate-100 hover:text-sky-200">{r.symbol}</Link>
                      <p className="max-w-[16rem] truncate text-[11px] text-slate-500">{r.name ?? r.sector ?? ''}</p>
                      <p className="text-[10px] text-slate-500">{r.hasFiling ? 'Has a report; figure missing' : 'No report in ECONEX'}</p>
                    </td>
                    {FOOTPRINTS.map((f) => {
                      const p = r.estimates[f];
                      return (
                        <td key={f} className="px-3 py-2.5 align-top">
                          {p ? (
                            <>
                              <p className="tabular-nums text-slate-100">≈ {amount(p.predicted)}</p>
                              <p className="text-[11px] tabular-nums text-slate-500"><Term k="estimateRange">{amount(p.low)} – {amount(p.high)}</Term></p>
                              <p className="text-[10px] text-slate-500">{p.method}</p>
                            </>
                          ) : <span className="text-[11px] text-slate-500">{r.notEstimated?.[f] ? 'not estimated' : 'reported'}</span>}
                        </td>
                      );
                    })}
                  </tr>
                  {open === r.symbol && (
                    <tr className="bg-ink-900/60">
                      <td colSpan={4} className="px-5 py-3">
                        <div className="grid gap-4 md:grid-cols-3">
                          {FOOTPRINTS.filter((f) => r.estimates[f]).map((f) => (
                            <div key={f}>
                              <p className="mb-1 text-[11px] font-semibold text-slate-300">{SHORT[f]}: what moved the estimate</p>
                              <Drivers p={r.estimates[f]} kind={kinds[f]} />
                            </div>
                          ))}
                        </div>
                        {r.flags?.length > 0 && <p className="mt-2 text-[11px] text-amber-300">Caution: {r.flags.join(', ').replaceAll('_', ' ')}</p>}
                        <p className="mt-2 text-[11px] text-slate-500">{Object.entries(r.notEstimated ?? {}).filter(([t]) => FOOTPRINTS.includes(t)).map(([t, why]) => `${SHORT[t]} not estimated: ${why}.`).join(' ')}
                          {Object.keys(r.notEstimated ?? {}).some((t) => !FOOTPRINTS.includes(t)) && ' ESG scores are not estimated: no model beat the simple rule in testing.'}</p>
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

function ChecksCard({ checks, targets }) {
  const fp = targets.filter((t) => FOOTPRINTS.includes(t.target) && checks[t.target]?.length);
  const [sel, setSel] = useState(fp[0]?.target);
  if (!fp.length) return null;
  const t = fp.find((x) => x.target === sel) ?? fp[0];
  const rows = [...checks[t.target]].map((c) => ({ ...c, f: c.predicted > 0 && c.actual > 0 ? Math.max(c.predicted / c.actual, c.actual / c.predicted) : null }));
  const within2 = rows.filter((r) => r.f != null && r.f <= 2).length;
  const sample = rows.sort((a, b) => a.symbol.localeCompare(b.symbol));
  return (
    <CollapsibleCard title="Test against reported figures" subtitle={`${within2} of ${rows.length} guesses were within ×2 of what the company reported`} explain="m4Checks">
      <div className="mb-3 flex gap-1.5" role="tablist" aria-label="Footprint">
        {fp.map((x) => (
          <button key={x.target} type="button" role="tab" aria-selected={x.target === t.target} onClick={() => setSel(x.target)}
            className={cn('rounded-lg px-2.5 py-1 text-xs', x.target === t.target ? 'bg-sky-500/20 text-sky-200' : 'bg-white/5 text-slate-400 hover:text-slate-200')}>
            {SHORT[x.target]}
          </button>
        ))}
      </div>
      <div className="max-h-80 overflow-y-auto">
        <table className="w-full text-xs">
          <caption className="sr-only">Out-of-fold checks for {t.label}</caption>
          <thead className="sticky top-0 bg-ink-800">
            <tr className="text-left text-[11px] uppercase tracking-wide text-slate-500">
              <th className="py-1.5 font-medium">Company</th>
              <th className="py-1.5 text-right font-medium">Guessed ({t.unit})</th>
              <th className="py-1.5 text-right font-medium">Reported</th>
              <th className="py-1.5 text-right font-medium">Off by</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {sample.map((r) => (
              <tr key={r.symbol}>
                <td className="py-1.5 text-slate-200">{r.symbol}</td>
                <td className="py-1.5 text-right tabular-nums text-slate-300">{amount(r.predicted)}</td>
                <td className="py-1.5 text-right tabular-nums text-slate-300">{amount(r.actual)}</td>
                <td className={cn('py-1.5 text-right tabular-nums', r.f != null && r.f <= 2 ? 'text-slate-300' : 'text-amber-300')}>{r.f != null ? `×${formatNumber(r.f, 1)}` : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </CollapsibleCard>
  );
}

export default function EsgPredictionPage() {
  const ov = useAsync(() => predictionService.overview(), []);
  const est = useAsync(() => predictionService.estimates(), []);
  const d = ov.data?.data;
  const e = est.data?.data;
  return (
    <div className="space-y-6">
      <PageIntro page="esgPrediction" title="ESG prediction" />
      {ov.loading && <LoadingState label="Loading model results…" />}
      {ov.error && <ErrorState message={ov.error.message} onRetry={ov.reload} />}
      {ov.data && !d && <Card><EmptyState title="Models not trained yet" description={ov.data.meta?.note ?? 'Run the Module 4 training in the ML service.'} /></Card>}
      {d && (
        <>
          <VerdictCard targets={d.targets} />
          <ModelsCard targets={d.targets} />
          {est.loading && <LoadingState label="Loading estimates…" />}
          {est.error && <ErrorState message={est.error.message} onRetry={est.reload} />}
          {e && <EstimatesCard rows={e.rows} targets={d.targets} intervalLevel={e.intervalLevel} />}
          {e && <ChecksCard checks={e.checks} targets={d.targets} />}
          <Card>
            <DataFooter source={`ECONEX models ${d.version} · trained on FY BRSR filings and financial data`} asOf={ov.data.meta?.trainedAt} asOfLabel="Trained"
              note="Estimates are never used in ESG scores or rankings." />
          </Card>
        </>
      )}
    </div>
  );
}
