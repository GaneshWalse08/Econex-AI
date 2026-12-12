import { Link } from 'react-router';
import ScoreMeter from '../../components/esg/ScoreMeter.jsx';
import DataFooter from '../../components/feedback/DataFooter.jsx';
import { EmptyState, ErrorState, LoadingState } from '../../components/feedback/States.jsx';
import PageIntro from '../../components/help/PageIntro.jsx';
import Term from '../../components/help/Term.jsx';
import { Card, CardHeader } from '../../components/ui/Card.jsx';
import { useAsync } from '../../hooks/useAsync.js';
import { esgService } from '../../services/esg.service.js';

const CompanyLink = ({ c }) => (c ? (
  <Link to={`/stocks/${encodeURIComponent(c.symbol)}#esg`} className="text-slate-200 hover:text-brand-300">
    {c.symbol} <span className="tabular-nums text-slate-400">{Math.round(c.esgScore)}</span>
  </Link>
) : <span className="text-slate-500">—</span>);

export default function EsgSectorsPage() {
  const res = useAsync(() => esgService.sectors(), []);
  const d = res.data?.data;
  return (
    <div className="space-y-6">
      <PageIntro page="esgSectors" title="ESG by sector" />
      <Card>
        <CardHeader title="Sector summary" subtitle="Latest reported year for each company" explain="esgSectors" />
        {res.loading && <LoadingState label="Loading sectors…" />}
        {res.error && <ErrorState message={res.error.message} onRetry={res.reload} />}
        {d && d.items.length === 0 && <EmptyState title="No ESG data loaded yet" description="Sector figures appear once BRSR reports are loaded." />}
        {d && d.items.length > 0 && (
          <div className="-mx-5 overflow-x-auto">
            <table className="w-full min-w-[820px] text-sm">
              <caption className="sr-only">ESG summary by sector</caption>
              <thead>
                <tr className="text-left text-[11px] uppercase tracking-wide text-slate-500">
                  <th className="px-5 py-2 font-medium">Sector</th>
                  <th className="px-2 py-2 text-right font-medium">Companies</th>
                  <th className="px-2 py-2 text-right font-medium">Rated</th>
                  <th className="px-2 py-2 font-medium"><Term k="esgScore">Median ESG</Term></th>
                  <th className="px-2 py-2 font-medium"><Term k="pillarE">E</Term></th>
                  <th className="px-2 py-2 font-medium"><Term k="pillarS">S</Term></th>
                  <th className="px-2 py-2 font-medium"><Term k="pillarG">G</Term></th>
                  <th className="px-2 py-2 font-medium">Best</th>
                  <th className="px-5 py-2 font-medium">Weakest</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {d.items.map((r) => (
                  <tr key={r.sector} className="hover:bg-white/[0.02]">
                    <td className="px-5 py-2.5 font-medium text-slate-100">{r.sector}</td>
                    <td className="px-2 py-2.5 text-right tabular-nums text-slate-300">{r.companies}</td>
                    <td className="px-2 py-2.5 text-right tabular-nums text-slate-300">{r.rated}</td>
                    <td className="w-36 px-2 py-2.5"><ScoreMeter value={r.median} label={`${r.sector} median`} /></td>
                    {['E', 'S', 'G'].map((p) => (
                      <td key={p} className="w-24 px-2 py-2.5"><ScoreMeter value={r.pillars[p]} label={`${r.sector} ${p} median`} /></td>
                    ))}
                    <td className="px-2 py-2.5 text-xs"><CompanyLink c={r.best} /></td>
                    <td className="px-5 py-2.5 text-xs"><CompanyLink c={r.weakest} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {d && (
          <p className="mt-3 text-[11px] text-slate-500">
            Median = the middle rated company. Companies are scored against their own sector when it has at least 5 reporting peers, otherwise against all companies.
            Sectors with fewer than 2 rated companies show no “weakest”.
          </p>
        )}
        {res.data && <DataFooter meta={res.data.meta} asOfLabel="Scored" />}
      </Card>
    </div>
  );
}
