import { ArrowDown, ArrowUp } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import ReliabilityBadge from '../../components/esg/ReliabilityBadge.jsx';
import ScoreMeter from '../../components/esg/ScoreMeter.jsx';
import DataFooter from '../../components/feedback/DataFooter.jsx';
import { EmptyState, ErrorState, LoadingState } from '../../components/feedback/States.jsx';
import Explain from '../../components/help/Explain.jsx';
import PageIntro from '../../components/help/PageIntro.jsx';
import Term from '../../components/help/Term.jsx';
import Button from '../../components/ui/Button.jsx';
import { Card, CardHeader } from '../../components/ui/Card.jsx';
import CollapsibleCard from '../../components/ui/CollapsibleCard.jsx';
import { coverageReading } from '../../content/readings.js';
import { useAsync } from '../../hooks/useAsync.js';
import { esgService } from '../../services/esg.service.js';

const COLUMNS = [
  { key: 'rank', label: '#', sortable: false },
  { key: 'symbol', label: 'Company' },
  { key: 'esgScore', label: 'ESG score', term: 'esgScore' },
  { key: 'E', label: 'E', term: 'pillarE' },
  { key: 'S', label: 'S', term: 'pillarS' },
  { key: 'G', label: 'G', term: 'pillarG' },
  { key: 'completeness', label: 'Reported', term: 'completeness' },
  { key: 'reliabilityScore', label: 'Reliability', term: 'reliability' },
];

const METHODS = [['weighted', 'Configured weights'], ['equal', 'Equal weights'], ['pca', 'PCA weights']];
const pct = (v) => (typeof v === 'number' ? `${Math.round(v * 100)}%` : '—');

/** Honest empty state: what ESG data is, why there is none yet, and what loads it. */
function NoDataYet({ coverage }) {
  return (
    <div className="rounded-xl border border-white/10 bg-ink-900/60 px-5 py-6 text-sm text-slate-300">
      <p className="text-base font-medium text-slate-100">No ESG reports have been loaded yet</p>
      <p className="mt-2 max-w-2xl text-xs leading-relaxed text-slate-400">
        ESG scores are built only from each company’s own yearly <Term k="brsr">BRSR</Term> report, which large Indian companies
        file with the stock exchanges. Those reports are being collected; until they are loaded, this page stays empty on purpose.
        ECONEX never invents ESG numbers or fills gaps with averages.
      </p>
      <p className="mt-3 text-xs text-slate-500">
        Companies in ECONEX: {coverage?.universe ?? '—'} · with ESG data: {coverage?.withData ?? 0} · reports loaded: {coverage?.reportsLoaded ?? 0}
      </p>
      <p className="mt-2 text-xs text-slate-500">
        Meanwhile, every company page already shows its <span className="text-slate-300">Financial health</span>, calculated by ECONEX from its yearly results.
      </p>
    </div>
  );
}

function Methodology() {
  const res = useAsync(() => esgService.methodology(), []);
  if (res.loading) return <LoadingState label="Loading methodology…" />;
  if (res.error) return <ErrorState message={`Methodology unavailable: ${res.error.message}`} onRetry={res.reload} />;
  const m = res.data.data.esg;
  const pillarName = { E: 'Environment', S: 'People (social)', G: 'How it is run (governance)' };
  return (
    <div className="grid gap-5 lg:grid-cols-3">
      {Object.entries(m.pillarWeights).map(([p, w]) => (
        <div key={p}>
          <p className="text-sm font-medium text-slate-100">{p} · {pillarName[p]} <span className="text-xs font-normal text-slate-400">counts {Math.round(w * 100)}% of the ESG score</span></p>
          <ul className="mt-2 space-y-2">
            {m.indicators.filter((i) => i.pillar === p).map((i) => (
              <li key={i.key} className="rounded-lg bg-ink-900/60 px-3 py-2">
                <div className="flex justify-between gap-3 text-xs">
                  <span className="text-slate-200">{i.label}</span>
                  <span className="shrink-0 tabular-nums text-slate-400">{Math.round(i.weight * 100)}% of {p}</span>
                </div>
                <p className="mt-0.5 text-[11px] leading-snug text-slate-500">{i.plain}</p>
              </li>
            ))}
          </ul>
        </div>
      ))}
      <p className="text-[11px] text-slate-500 lg:col-span-3">
        Methodology {m.version}. {m.status} News about the company is not part of the score.
      </p>
    </div>
  );
}

export default function EsgRankingsPage() {
  const [sector, setSector] = useState('');
  const [include, setInclude] = useState('all');
  const [sort, setSort] = useState({ key: 'esgScore', order: 'desc' });
  const [page, setPage] = useState(1);
  const [method, setMethod] = useState('weighted');
  const params = { sector: sector || undefined, include, sort: sort.key, order: sort.order, page, limit: 50, method };
  const res = useAsync(() => esgService.rankings(params), [sector, include, sort.key, sort.order, page, method]);
  const alt = method !== 'weighted' ? METHODS.find(([v]) => v === method)[1] : null;
  const d = res.data?.data;
  const toggleSort = (key) => {
    setPage(1);
    setSort((s) => (s.key === key ? { key, order: s.order === 'asc' ? 'desc' : 'asc' } : { key, order: key === 'symbol' ? 'asc' : 'desc' }));
  };

  return (
    <div className="space-y-6">
      <PageIntro page="esgRankings" title="ESG rankings" />

      <Card>
        <CardHeader title="ESG data coverage" explain="esgCoverage" />
        {d && <p className="text-xs text-slate-300">{coverageReading(d.coverage)}</p>}
        {res.loading && <LoadingState label="Loading ESG rankings…" />}
        {res.error && <ErrorState message={res.error.message} onRetry={res.reload} />}
        {d && d.coverage.withData === 0 && <NoDataYet coverage={d.coverage} />}
      </Card>

      {d && d.coverage.withData > 0 && (
        <Card>
          <CardHeader title="Companies ranked by ESG score" subtitle="Latest reported year for each company, compared with similar companies" explain="esgTable" />
          <div className="mb-4 flex flex-wrap gap-3">
            <label>
              <span className="sr-only">Filter by sector</span>
              <select value={sector} onChange={(e) => { setSector(e.target.value); setPage(1); }}
                className="rounded-lg border border-white/10 bg-ink-900 px-3 py-2 text-sm text-slate-100 focus:border-brand-500 focus:outline-none">
                <option value="">All sectors</option>
                {d.sectors.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </label>
            <div className="flex gap-1 rounded-lg bg-ink-900 p-1" role="group" aria-label="Which companies">
              {[['all', 'All with data'], ['rated', 'Rated only']].map(([v, l]) => (
                <button key={v} type="button" aria-pressed={include === v} onClick={() => { setInclude(v); setPage(1); }}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium ${include === v ? 'bg-brand-500/15 text-brand-300' : 'text-slate-400 hover:text-slate-200'}`}>{l}</button>
              ))}
            </div>
            <label className="inline-flex items-center gap-2 text-xs text-slate-400">
              Order by
              <select value={method} onChange={(e) => { setMethod(e.target.value); setPage(1); setSort({ key: 'esgScore', order: 'desc' }); }}
                className="rounded-lg border border-white/10 bg-ink-900 px-3 py-2 text-sm text-slate-100 focus:border-brand-500 focus:outline-none">
                {METHODS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </label>
            <Link to="/esg/methods" className="self-center text-xs text-sky-300 hover:text-sky-200">Compare the methods →</Link>
          </div>
          {alt && <Explain id="esgWeighting" spacing="mb-4" />}
          {d.items.length === 0 ? <EmptyState title="No companies match these filters" /> : (
            <>
              <div className="-mx-5 overflow-x-auto">
                <table className="w-full min-w-[820px] text-sm">
                  <thead>
                    <tr className="text-left text-[11px] uppercase tracking-wide text-slate-500">
                      {COLUMNS.map((c) => (
                        <th key={c.key} className="px-3 py-2 font-medium first:pl-5 last:pr-5"
                          aria-sort={sort.key === c.key ? (sort.order === 'asc' ? 'ascending' : 'descending') : undefined}>
                          {c.sortable === false ? c.label : (
                            <button type="button" onClick={() => toggleSort(c.key)} aria-describedby={c.term ? `esg-col-${c.key}` : undefined}
                              className="inline-flex items-center gap-1 uppercase hover:text-slate-200">
                              {c.term ? <Term k={c.term} focusable={false} id={`esg-col-${c.key}`}>{c.label}</Term> : c.label}
                              {sort.key === c.key && (sort.order === 'asc' ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />)}
                            </button>
                          )}
                        </th>
                      ))}
                      {alt && <th className="px-3 py-2 font-medium last:pr-5">{alt} score</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {d.items.map((r) => (
                      <tr key={r.symbol} className={r.rated ? 'hover:bg-white/[0.02]' : 'text-slate-500'}>
                        <td className="py-2.5 pl-5 pr-3 tabular-nums text-slate-400">{r.rank ?? '—'}</td>
                        <td className="px-3 py-2.5">
                          <Link to={`/stocks/${encodeURIComponent(r.symbol)}#esg`} className="group block">
                            <span className="font-medium text-slate-100 group-hover:text-brand-300">{r.symbol}</span>
                            <span className="block max-w-[240px] truncate text-xs text-slate-500">{r.name} · {r.sector} · {r.fiscalYear}</span>
                          </Link>
                        </td>
                        <td className="w-40 px-3 py-2.5">
                          {r.rated ? <ScoreMeter value={r.esgScore} label={`${r.symbol} ESG score`} /> : <span className="text-xs" title={r.notRatedReason}>Not rated</span>}
                        </td>
                        {['E', 'S', 'G'].map((p) => (
                          <td key={p} className="w-28 px-3 py-2.5"><ScoreMeter value={r.pillars?.[p]?.adjusted} label={`${r.symbol} ${p}`} /></td>
                        ))}
                        <td className="px-3 py-2.5 tabular-nums text-slate-300">{pct(r.completeness)}</td>
                        <td className="py-2.5 pl-3 pr-5"><ReliabilityBadge band={r.reliabilityBand} score={r.reliabilityScore} term={false} /></td>
                        {alt && <td className="w-36 px-3 py-2.5 pr-5">{r.rated ? <ScoreMeter value={r.methodScores?.[method]} label={`${r.symbol} ${alt}`} /> : '—'}</td>}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="mt-4 flex items-center justify-between text-sm text-slate-400">
                <span>{d.total} companies · page {d.page} of {d.pages}</span>
                <div className="flex gap-2">
                  <Button variant="secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</Button>
                  <Button variant="secondary" disabled={page >= d.pages} onClick={() => setPage((p) => p + 1)}>Next</Button>
                </div>
              </div>
            </>
          )}
          <DataFooter meta={res.data.meta} asOfLabel="Scored" note={`Methodology ${res.data.meta.methodologyVersion}`} />
        </Card>
      )}

      <CollapsibleCard title="How the score is made" subtitle="Every item, which way is better, and how much it counts" explain="esgMethodology">
        <Methodology />
      </CollapsibleCard>
    </div>
  );
}
