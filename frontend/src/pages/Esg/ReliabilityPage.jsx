import { useState } from 'react';
import { Link } from 'react-router';
import ReliabilityBadge from '../../components/esg/ReliabilityBadge.jsx';
import DataFooter from '../../components/feedback/DataFooter.jsx';
import { EmptyState, ErrorState, LoadingState } from '../../components/feedback/States.jsx';
import PageIntro from '../../components/help/PageIntro.jsx';
import Term from '../../components/help/Term.jsx';
import Button from '../../components/ui/Button.jsx';
import { Card, CardHeader } from '../../components/ui/Card.jsx';
import CollapsibleCard from '../../components/ui/CollapsibleCard.jsx';
import { coverageReading } from '../../content/readings.js';
import { useAsync } from '../../hooks/useAsync.js';
import { esgService } from '../../services/esg.service.js';

// Sub-score key, column label, plain meaning.
const CHECKS = [
  ['completeness', 'Complete', 'How much of the scored information was reported'],
  ['freshness', 'Recent', 'How recent the reporting year is'],
  ['assurance', 'Checked', 'Whether an independent firm checked the numbers', 'assurance'],
  ['internalConsistency', 'Adds up', 'Parts are never bigger than their whole; no negative amounts'],
  ['unitConsistency', 'Units', 'No value wildly outside other companies’ range (a sign of a unit slip)'],
  ['plausibility', 'Steady', 'No number jumped more than 3× since the previous year'],
  ['sourceType', 'Source', 'Machine-readable filing (best) or copied from a PDF'],
];
const BANDS = ['Low', 'Medium', 'High'];

const cell = (v) => (typeof v === 'number' ? Math.round(v) : '—');

export default function ReliabilityPage() {
  const [band, setBand] = useState('');
  const [page, setPage] = useState(1);
  const res = useAsync(() => esgService.reliability({ band: band || undefined, page, limit: 50 }), [band, page]);
  const d = res.data?.data;

  return (
    <div className="space-y-6">
      <PageIntro page="esgReliability" title="ESG data reliability" />

      <CollapsibleCard title="What each check means" explain="reliabilityTable" reading={coverageReading(d?.coverage)}>
        <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {CHECKS.map(([k, label, plain, term]) => (
            <div key={k} className="rounded-lg bg-ink-900/60 px-3 py-2">
              <dt className="text-xs font-medium text-slate-200">{term ? <Term k={term}>{label}</Term> : label}</dt>
              <dd className="text-[11px] leading-snug text-slate-500">{plain}</dd>
            </div>
          ))}
        </dl>
      </CollapsibleCard>

      <Card>
        <CardHeader title="Companies, least reliable data first" />
        {res.loading && <LoadingState label="Loading reliability…" />}
        {res.error && <ErrorState message={res.error.message} onRetry={res.reload} />}
        {d && d.coverage.withData === 0 && (
          <EmptyState title="No ESG reports have been loaded yet"
            description="Reliability is checked for each company’s BRSR report once it is loaded. Nothing is shown until then; no placeholder scores." />
        )}
        {d && d.coverage.withData > 0 && (
          <>
            <div className="mb-4 flex flex-wrap items-center gap-2" role="group" aria-label="Filter by reliability band">
              <button type="button" aria-pressed={band === ''} onClick={() => { setBand(''); setPage(1); }}
                className={`rounded-md px-2.5 py-1 text-xs font-medium ${band === '' ? 'bg-brand-500/15 text-brand-300' : 'text-slate-400 hover:text-slate-200'}`}>All</button>
              {BANDS.map((b) => (
                <button key={b} type="button" aria-pressed={band === b} onClick={() => { setBand(b); setPage(1); }}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium ${band === b ? 'bg-brand-500/15 text-brand-300' : 'text-slate-400 hover:text-slate-200'}`}>
                  {b} ({d.bands[b] ?? 0})
                </button>
              ))}
            </div>
            {d.items.length === 0 ? <EmptyState title="No companies in this band" /> : (
              <div className="-mx-5 overflow-x-auto">
                <table className="w-full min-w-[860px] text-sm">
                  <thead>
                    <tr className="text-left text-[11px] uppercase tracking-wide text-slate-500">
                      <th className="py-2 pl-5 pr-3 font-medium">Company</th>
                      <th className="px-3 py-2 font-medium"><Term k="reliability">Reliability</Term></th>
                      {CHECKS.map(([k, label]) => <th key={k} className="px-2 py-2 text-right font-medium">{label}</th>)}
                      <th className="py-2 pl-3 pr-5 font-medium">Problems found</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {d.items.map((r) => {
                      const warnings = (r.issues ?? []).filter((i) => i.severity === 'warning');
                      return (
                        <tr key={r.symbol} className="align-top">
                          <td className="py-2.5 pl-5 pr-3">
                            <Link to={`/stocks/${encodeURIComponent(r.symbol)}#esg`} className="font-medium text-slate-100 hover:text-brand-300">{r.symbol}</Link>
                            <span className="block text-xs text-slate-500">{r.name} · {r.fiscalYear}</span>
                          </td>
                          <td className="px-3 py-2.5"><ReliabilityBadge band={r.band} score={r.reliabilityScore} term={false} /></td>
                          {CHECKS.map(([k]) => <td key={k} className="px-2 py-2.5 text-right tabular-nums text-slate-300">{cell(r.subScores?.[k])}</td>)}
                          <td className="py-2.5 pl-3 pr-5 text-xs text-slate-400">
                            {warnings.length === 0 ? 'No warnings' : (
                              <details>
                                <summary className="cursor-pointer text-amber-200">{warnings.length} warning{warnings.length > 1 ? 's' : ''}</summary>
                                <ul className="mt-1 list-disc space-y-1 pl-4">{warnings.map((i) => <li key={i.message}>{i.message}</li>)}</ul>
                              </details>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            <div className="mt-4 flex items-center justify-between text-sm text-slate-400">
              <span>{d.total} companies · page {d.page} of {Math.max(1, d.pages)}</span>
              <div className="flex gap-2">
                <Button variant="secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</Button>
                <Button variant="secondary" disabled={page >= d.pages} onClick={() => setPage((p) => p + 1)}>Next</Button>
              </div>
            </div>
            <p className="mt-2 text-[11px] text-slate-500">“—” = that check could not be done (e.g. no earlier year to compare with, or too few companies to judge units).</p>
            <DataFooter meta={res.data.meta} asOfLabel="Checked" />
          </>
        )}
      </Card>
    </div>
  );
}
