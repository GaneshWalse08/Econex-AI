import { Star } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import ScoreMeter from '../../components/esg/ScoreMeter.jsx';
import DataFooter from '../../components/feedback/DataFooter.jsx';
import { EmptyState, ErrorState, LoadingState } from '../../components/feedback/States.jsx';
import Explain from '../../components/help/Explain.jsx';
import PageIntro from '../../components/help/PageIntro.jsx';
import Term from '../../components/help/Term.jsx';
import Badge from '../../components/ui/Badge.jsx';
import { Card, CardHeader } from '../../components/ui/Card.jsx';
import CollapsibleCard, { Disclosure } from '../../components/ui/CollapsibleCard.jsx';
import { answerLabel } from '../../content/investorQuestions.js';
import { cautions, FEATURES, funnelReading, LEVELS, LIMITS, METHODS, PAST, pastReading, priceLine, reasons } from '../../content/recoReadings.js';
import { useAsync } from '../../hooks/useAsync.js';
import { useWatchlist } from '../../hooks/useWatchlist.js';
import { recoService } from '../../services/reco.service.js';
import { cn } from '../../utils/cn.js';
import { formatDateIST, formatINR, formatNumber, formatPct } from '../../utils/format.js';

const share = (v) => (typeof v === 'number' ? `${Math.round(v * 100)}%` : '—');

/** Closed: the risk level and how many companies fit. Open: every answer used and what each limit removed. */
function ProfileCard({ d }) {
  const p = d.profile;
  const l = LEVELS[d.riskLevel];
  return (
    <Card>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={l.tone}>{l.label}</Badge>
          <Badge>Goal: {answerLabel('goal', p.goal)}</Badge>
          <span className="text-xs text-slate-300">{funnelReading(d)}</span>
        </div>
        <Link to="/onboarding" className="shrink-0 text-xs text-sky-300 hover:text-sky-200">Change my answers</Link>
      </div>
      {p.horizon === 'under3' && (
        <p className="mb-3 text-xs text-amber-200">You need this money within 3 years. Shares can fall a lot in that time, so they may not be the right place for it.</p>
      )}
      <Disclosure title="Your answers and limits">
        <Explain id="recoLimits" />
        <div className="flex flex-wrap gap-2">
          <Badge>ESG: {answerLabel('esgImportance', p.esgImportance)}</Badge>
          {p.minEsg !== 'none' && <Badge>At least {answerLabel('minEsg', p.minEsg)}</Badge>}
          {p.amount != null && <Badge>Amount: {formatINR(p.amount, { maximumFractionDigits: 0 })}</Badge>}
          {p.preferredSectors.map((s) => <Badge key={s} tone="success">Prefer {s}</Badge>)}
          {p.avoidedSectors.map((s) => <Badge key={s} tone="danger">Avoid {s}</Badge>)}
        </div>
        <ul className="mt-3 space-y-1 text-xs text-slate-300">
          {d.funnel.map((f) => (
            <li key={f.limit}><span className="inline-block w-8 text-right tabular-nums text-slate-100">{f.removed}</span> left out: {LIMITS[f.limit]}</li>
          ))}
        </ul>
      </Disclosure>
    </Card>
  );
}

function Breakdown({ item }) {
  return (
    <div className="space-y-3 rounded-xl border border-white/5 bg-ink-900/60 p-3">
      <div className="space-y-2">
        {[...item.parts].sort((a, b) => b.weight - a.weight).map((p) => {
          const f = FEATURES[p.feature];
          return (
            <div key={p.feature} className="grid grid-cols-[1fr_auto] items-center gap-x-3 text-[11px] sm:grid-cols-[11rem_1fr_8rem]">
              <span className="text-slate-300"><Term k={f.term}>{f.label}</Term></span>
              <span className="order-3 col-span-2 sm:order-none sm:col-span-1">
                {p.feature === 'sector' ? <span className="text-slate-400">{p.value === 100 ? 'Yes' : 'No'}</span> : <ScoreMeter value={p.value} label={f.label} />}
              </span>
              <span className="text-right tabular-nums text-slate-400">{formatNumber(p.points, 1)} of {formatNumber(p.weight * 100, 1)} points</span>
            </div>
          );
        })}
      </div>
      <p className="text-[11px] text-slate-400">
        <Term k="rulePoints">Rule points</Term>: {formatNumber(item.ruleScore, 0)} of 100 · <Term k="similarity" align="right">Similarity</Term>: {formatNumber(item.contentScore, 0)} of 100
      </p>
      {item.facts.claimsToReview > 0 && (
        <p className="text-[11px] text-slate-400">
          Its report has {item.facts.claimsToReview} of {item.facts.claims} <Link to="/greenwashing" className="text-sky-300 hover:text-sky-200">green claims worth checking</Link>. This does not change the score.
        </p>
      )}
    </div>
  );
}

function Points({ title, tone, rows, none }) {
  return (
    <div>
      <p className={cn('text-[11px] font-medium', tone)}>{title}</p>
      <ul className="mt-1 ml-4 list-disc space-y-0.5 text-xs text-slate-300">
        {(rows.length ? rows : [none]).map((r) => <li key={r}>{r}</li>)}
      </ul>
    </div>
  );
}

function StarButton({ symbol, watch }) {
  const on = watch.on?.has(symbol) ?? false;
  const label = on ? `Remove ${symbol} from watchlist` : `Save ${symbol} to watchlist`;
  return (
    <button type="button" aria-pressed={on} aria-label={label} title={label} disabled={watch.busy || !watch.on} onClick={() => watch.toggle(symbol)}
      className={cn('shrink-0 rounded-lg border p-2 disabled:opacity-50', on ? 'border-amber-400/40 text-amber-300' : 'border-white/10 text-slate-400 hover:text-white')}>
      <Star className="size-4" fill={on ? 'currentColor' : 'none'} aria-hidden />
    </button>
  );
}

function Item({ item, lossTolerance, watch }) {
  const why = reasons(item);
  const check = cautions(item, lossTolerance);
  return (
    <li className="py-3">
      <div className="flex items-center gap-3">
        <Link to={`/stocks/${encodeURIComponent(item.symbol)}`} className="group flex min-w-0 flex-1 items-center gap-3">
          <span className="grid size-7 shrink-0 place-items-center rounded-full bg-white/5 text-xs tabular-nums text-slate-300">{item.rank}</span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold text-slate-100 group-hover:text-sky-200">{item.name ?? item.symbol}</span>
            <span className="block text-[11px] text-slate-400">{item.sector} · {priceLine(item.facts)}</span>
          </span>
          <span className="shrink-0 text-right text-[11px] text-slate-400">Match<span className="block text-base font-semibold tabular-nums text-slate-100">{formatNumber(item.score, 0)}</span></span>
        </Link>
        <StarButton symbol={item.symbol} watch={watch} />
      </div>
      {item.brokenLimits.length > 0 && <p className="mt-1 pl-10 text-xs text-amber-300">Breaks your limit: {item.brokenLimits.map((l) => LIMITS[l]).join('; ')}</p>}
      <Disclosure className="mt-2 pl-10" title={`Why it fits, and ${check.length || 'no'} thing${check.length === 1 ? '' : 's'} to check`}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Points title="Why it fits" tone="text-brand-300" rows={why} none="No single strong point: it is fair on several things you care about" />
          <Points title="Check first" tone="text-amber-300" rows={check} none="Nothing flagged, but every share can lose money" />
        </div>
        <Disclosure className="mt-3" heading="h4" title="See how it was scored"><Breakdown item={item} /></Disclosure>
      </Disclosure>
    </li>
  );
}

function ListCard({ d, meta }) {
  const [method, setMethod] = useState('hybrid');
  const watch = useWatchlist();
  const items = d.methods[method] ?? [];
  const unsaved = items.filter((i) => !watch.on?.has(i.symbol));
  return (
    <Card>
      <CardHeader title="Companies to look into" subtitle="Click a company to open its full page" explain="recoList" />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="flex items-center gap-2 text-xs text-slate-400">
          Chosen by
          <select value={method} onChange={(e) => setMethod(e.target.value)} className="rounded-lg border border-white/10 bg-ink-900 px-2 py-1.5 text-xs text-slate-200">
            {Object.entries(METHODS).map(([k, m]) => <option key={k} value={k}>{m.label}{k === 'hybrid' ? ' (recommended)' : ''}</option>)}
          </select>
        </label>
        {items.length > 0 && watch.on && (unsaved.length
          ? <button type="button" disabled={watch.busy} onClick={() => watch.addAll(items.map((i) => i.symbol))} className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-brand-500/50 disabled:opacity-50"><Star className="size-3.5" aria-hidden /> Save all to watchlist</button>
          : <Link to="/watchlist" className="text-xs text-brand-300 hover:text-brand-200">All saved. Open my watchlist →</Link>)}
      </div>
      {method !== 'hybrid' && <p className="mt-2 text-xs text-slate-400">{METHODS[method].text}</p>}
      {watch.error && <p role="alert" className="mt-2 text-xs text-loss">Watchlist: {watch.error}</p>}
      {items.length === 0
        ? <EmptyState title="No company fits all your limits" description="Try a lower ESG minimum, fewer avoided business types or a larger amount." />
        : <ol className="mt-2 divide-y divide-white/5">{items.map((i) => <Item key={`${method}-${i.symbol}`} item={i} lossTolerance={d.profile.lossTolerance} watch={watch} />)}</ol>}
      <DataFooter source="Yahoo Finance prices and statements; BRSR filings" asOf={meta.asOf} />
    </Card>
  );
}

const COLUMNS = [
  ['limitBreaks', 'Breaks a limit', 'limitBreaks', share],
  ['fit', 'Fit', 'recoFit', (v) => (typeof v === 'number' ? v.toFixed(1) : '—')],
  ['topSector', 'Biggest business type', 'topSector', share],
  ['stability', 'Stability', 'recoStability', share],
];
const cell = (i, n) => cn('py-2 text-right', i === n - 1 ? 'px-5' : 'px-3');

function PastTest({ past }) {
  return (
    <>
      <h3 className="mt-5 text-xs font-semibold text-slate-200">2. What if the lists had been followed in the past? ({formatDateIST(past.from)} to {formatDateIST(past.to)})</h3>
      <div className="-mx-5 overflow-x-auto">
        <table className="w-full min-w-[560px] text-xs">
          <caption className="sr-only">Hybrid lists compared with holding every company equally</caption>
          <thead>
            <tr className="text-left text-[11px] text-slate-500">
              <th className="px-5 py-2 font-medium">Example investor</th>
              <th className="px-3 py-2 text-right font-medium">Hybrid, a year</th>
              <th className="px-3 py-2 text-right font-medium">All companies, a year</th>
              <th className="px-5 py-2 text-right font-medium"><Term k="likelyRange" align="right">Difference per quarter</Term></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5 tabular-nums text-slate-200">
            {Object.entries(past.profiles).map(([k, r]) => (
              <tr key={k}>
                <td className="px-5 py-2 text-slate-100">{PAST[k] ?? k}</td>
                <td className="px-3 py-2 text-right">{formatPct(100 * r.hybrid.perYear, 1)}</td>
                <td className="px-3 py-2 text-right">{formatPct(100 * r.all.perYear, 1)}</td>
                <td className="px-5 py-2 text-right">
                  {formatPct(100 * r.hybrid.excessPerQuarter, 1)}
                  <span className="block text-[10px] text-slate-500">{formatPct(100 * r.hybrid.ci95[0], 2)} to {formatPct(100 * r.hybrid.ci95[1], 2)}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-[11px] text-amber-300/90">
        These past returns look better than they really were: they use today’s list of companies, which leaves out those that failed. Compare the columns with each other, not with a bank deposit.
        ESG, dividends and P/E are not part of this test, because ECONEX has no past versions of them.
      </p>
    </>
  );
}

function TestResults() {
  const res = useAsync(() => recoService.evaluation(), []);
  const d = res.data?.data;
  return (
    <>
      {d?.pastData && <p className="mb-4 text-xs leading-relaxed text-slate-300">{pastReading(d.pastData)}</p>}
      {res.loading && <LoadingState label="Loading test results…" />}
      {res.error && <ErrorState message={res.error.message} onRetry={res.reload} />}
      {res.data && !d && <EmptyState title="Not tested yet" />}
      {d && (
        <>
          <h3 className="text-xs font-semibold text-slate-200">1. Do the lists follow the answers? ({formatNumber(d.dataInfo.profiles, 0)} made-up investors)</h3>
          <div className="-mx-5 overflow-x-auto">
            <table className="w-full min-w-[560px] text-xs">
              <caption className="sr-only">Methods compared on made-up investor profiles</caption>
              <thead>
                <tr className="text-left text-[11px] text-slate-500">
                  <th className="px-5 py-2 font-medium">Method</th>
                  {COLUMNS.map(([k, label, term], i) => <th key={k} className={cn(cell(i, COLUMNS.length), 'font-medium')}><Term k={term} align="right">{label}</Term></th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {d.methods.map((m) => (
                  <tr key={m.model}>
                    <td className="px-5 py-2 text-slate-100">{m.label}{m.selected && <span className="ml-1.5 rounded bg-brand-500/15 px-1.5 py-0.5 text-[10px] text-brand-300">main</span>}</td>
                    {COLUMNS.map(([k, , , fmt], i) => <td key={k} className={cn(cell(i, COLUMNS.length), 'tabular-nums text-slate-200')}>{fmt(m.results[k])}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {d.pastData && <PastTest past={d.pastData} />}
        </>
      )}
    </>
  );
}

export default function RecommendationsPage() {
  const res = useAsync(() => recoService.list(), []);
  const d = res.data?.data;
  return (
    <div className="space-y-6">
      <PageIntro page="recommendations" title="Recommendations" />
      <p className="rounded-xl border border-amber-400/20 bg-amber-400/[0.05] px-4 py-2.5 text-xs text-amber-200">
        Ideas to research, not investment advice. ECONEX is a student project, not a registered adviser. A high match does not mean the price will rise.
      </p>
      {res.loading && <LoadingState label="Finding companies that match…" />}
      {res.error && <ErrorState message={res.error.message} onRetry={res.reload} />}
      {res.data && !d && (
        <Card className="text-center">
          <EmptyState title="Answer a few questions first" description="ECONEX needs your goal, your comfort with risk and what you care about." />
          <Link to="/onboarding" className="inline-block rounded-lg bg-brand-500 px-4 py-2.5 text-sm font-semibold text-ink-950 hover:bg-brand-400">Create my investor profile</Link>
        </Card>
      )}
      {d && (
        <>
          <ProfileCard d={d} />
          <ListCard d={d} meta={res.data.meta} />
        </>
      )}
      <CollapsibleCard title="How the methods were tested" explain="recoTests"><TestResults /></CollapsibleCard>
    </div>
  );
}
