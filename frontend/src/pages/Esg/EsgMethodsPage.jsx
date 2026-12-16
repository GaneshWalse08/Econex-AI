import DataFooter from '../../components/feedback/DataFooter.jsx';
import { EmptyState, ErrorState, LoadingState } from '../../components/feedback/States.jsx';
import PageIntro from '../../components/help/PageIntro.jsx';
import Term from '../../components/help/Term.jsx';
import { Card, CardHeader } from '../../components/ui/Card.jsx';
import CollapsibleCard from '../../components/ui/CollapsibleCard.jsx';
import { useAsync } from '../../hooks/useAsync.js';
import { esgService } from '../../services/esg.service.js';
import { formatNumber } from '../../utils/format.js';

const NAME = { weighted: 'Configured weights', equal: 'Equal weights', pca: 'PCA weights' };
const PILLAR = { E: 'Environment', S: 'Social', G: 'Governance' };
const share = (v) => (typeof v === 'number' ? `${Math.round(v * 100)}%` : '—');

function Bar({ value, max }) {
  return (
    <div className="h-1.5 w-full min-w-[60px] rounded-full bg-white/10" aria-hidden>
      <div className="h-1.5 rounded-full bg-sky-400" style={{ width: `${Math.min(100, (value / max) * 100)}%` }} />
    </div>
  );
}

export default function EsgMethodsPage() {
  const res = useAsync(() => esgService.methods(), []);
  const meth = useAsync(() => esgService.methodology(), []);
  const d = res.data?.data;
  const labels = Object.fromEntries((meth.data?.data?.esg?.indicators ?? []).map((i) => [i.key, i.label]));
  const pca = d?.methods?.pca;
  const configured = d?.methods?.weighted;
  const pcaRows = pca?.weights ? Object.entries(pca.weights).sort((a, b) => b[1] - a[1]) : [];
  const maxW = Math.max(0.0001, ...pcaRows.map(([, w]) => w), ...Object.values(configured?.indicatorWeights ?? {}));

  return (
    <div className="space-y-6">
      <PageIntro page="esgMethods" title="ESG scoring methods compared" />
      {res.loading && <LoadingState label="Loading comparison…" />}
      {res.error && <ErrorState message={res.error.message} onRetry={res.reload} />}
      {res.data && !d && <Card><EmptyState title="No comparison yet" description="It is computed when ESG scores are calculated from loaded BRSR reports." /></Card>}
      {d && (
        <>
          <Card>
            <CardHeader title="How much the ranking depends on the weights" subtitle={`${d.ratedCompanies} rated companies · reporting year ${d.reportingCycle}`} explain="esgMethodAgreement" />
            <div className="grid gap-3 md:grid-cols-3">
              {d.agreement.map((a) => (
                <div key={`${a.a}-${a.b}`} className="rounded-xl border border-white/5 bg-ink-900/60 p-4">
                  <p className="text-xs text-slate-400">{NAME[a.a]} vs {NAME[a.b]}</p>
                  <p className="mt-1 text-2xl font-semibold tabular-nums text-white">{a.spearman != null ? formatNumber(a.spearman, 2) : '—'}</p>
                  <p className="text-[11px] text-slate-500"><Term k="spearman">rank agreement</Term> (1 = same order)</p>
                  <dl className="mt-3 grid grid-cols-2 gap-2 text-xs">
                    <div><dt className="text-slate-500">Top-10 in common</dt><dd className="tabular-nums text-slate-200">{a.top10Overlap ?? '—'} of 10</dd></div>
                    <div><dt className="text-slate-500">Average rank move</dt><dd className="tabular-nums text-slate-200">{a.meanRankShift != null ? `${formatNumber(a.meanRankShift, 1)} places` : '—'}</dd></div>
                  </dl>
                </div>
              ))}
            </div>
          </Card>

          <Card>
            <CardHeader title="The three ways of weighting" subtitle="Share of the total score each part (E, S, G) gets" />
            <div className="-mx-5 overflow-x-auto">
              <table className="w-full min-w-[560px] text-sm">
                <caption className="sr-only">Pillar weights by method</caption>
                <thead>
                  <tr className="text-left text-[11px] uppercase tracking-wide text-slate-500">
                    <th className="px-5 py-2 font-medium">Method</th>
                    {['E', 'S', 'G'].map((p) => <th key={p} className="px-3 py-2 text-right font-medium">{PILLAR[p]}</th>)}
                    <th className="px-5 py-2 font-medium">How the weights are chosen</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  <tr>
                    <td className="px-5 py-2.5 font-medium text-slate-100">{NAME.weighted} <span className="ml-1 rounded bg-brand-500/15 px-1.5 py-0.5 text-[10px] text-brand-300">used</span></td>
                    {['E', 'S', 'G'].map((p) => <td key={p} className="px-3 py-2.5 text-right tabular-nums text-slate-200">{share(configured.pillarWeights[p])}</td>)}
                    <td className="px-5 py-2.5 text-xs text-slate-400">Chosen in advance from what matters most for each item (materiality) and kept fixed every year.</td>
                  </tr>
                  <tr>
                    <td className="px-5 py-2.5 font-medium text-slate-100">{NAME.equal}</td>
                    {['E', 'S', 'G'].map((p) => <td key={p} className="px-3 py-2.5 text-right tabular-nums text-slate-200">{share(d.methods.equal.pillarWeights[p])}</td>)}
                    <td className="px-5 py-2.5 text-xs text-slate-400">Every item counts the same. Simple, but treats a minor item like a major one.</td>
                  </tr>
                  <tr>
                    <td className="px-5 py-2.5 font-medium text-slate-100">{NAME.pca}</td>
                    {['E', 'S', 'G'].map((p) => <td key={p} className="px-3 py-2.5 text-right tabular-nums text-slate-200">{share(pca.pillarShare?.[p])}</td>)}
                    <td className="px-5 py-2.5 text-xs text-slate-400">Worked out from the data: items that move together with others get more weight.</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </Card>

          <CollapsibleCard title="Weight of each item" subtitle="Configured weights vs weights found by PCA (each column adds up to 100%)" explain="esgPca">
            {pcaRows.length === 0 ? <p className="text-sm text-slate-400">{pca.note ?? 'PCA could not be computed.'}</p> : (
              <>
                <div className="-mx-5 overflow-x-auto">
                  <table className="w-full min-w-[560px] text-sm">
                    <caption className="sr-only">Indicator weights</caption>
                    <thead>
                      <tr className="text-left text-[11px] uppercase tracking-wide text-slate-500">
                        <th className="px-5 py-2 font-medium">Item</th>
                        <th className="px-3 py-2 font-medium">Configured</th>
                        <th className="px-5 py-2 font-medium"><Term k="pca">PCA</Term></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {pcaRows.map(([k, w]) => {
                        const c = configured.indicatorWeights?.[k];
                        return (
                          <tr key={k}>
                            <td className="px-5 py-2 text-slate-200">{labels[k] ?? k}</td>
                            <td className="w-48 px-3 py-2"><div className="flex items-center gap-2"><Bar value={c ?? 0} max={maxW} /><span className="w-10 text-right text-xs tabular-nums text-slate-300">{share(c)}</span></div></td>
                            <td className="w-48 px-5 py-2"><div className="flex items-center gap-2"><Bar value={w} max={maxW} /><span className="w-10 text-right text-xs tabular-nums text-slate-300">{share(w)}</span></div></td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <details className="mt-3 text-xs text-slate-400">
                  <summary className="cursor-pointer text-slate-300 hover:text-white">How the PCA weights were worked out</summary>
                  <ol className="mt-2 list-decimal space-y-1 pl-5">
                    <li>Take each rated company’s 0–100 percentile on the {pca.used.length} items that at least 70% of companies reported. ({pca.imputation})</li>
                    <li>Find the patterns (components) in how these items move together. Keep the patterns stronger than one item on its own (eigenvalue above 1): {pca.retained} of {pca.eigenvalues.length} kept.</li>
                    <li>Strength of each pattern (eigenvalue): {pca.eigenvalues.map((v) => formatNumber(v, 2)).join(', ')}. Share explained by the kept ones: {share(pca.explained.slice(0, pca.retained).reduce((a, b) => a + b, 0))}.</li>
                    <li>Item weight = Σ over kept patterns of (pattern’s share × item’s loading²), then scaled to add up to 100%. Method: OECD/JRC Handbook on Constructing Composite Indicators (2008).</li>
                    <li>A company’s PCA score = weighted average of the items it actually reported. Missing items are never treated as zero.</li>
                  </ol>
                </details>
              </>
            )}
          </CollapsibleCard>

          <Card>
            <CardHeader title="Which method ECONEX uses, and why" />
            <p className="text-sm leading-relaxed text-slate-300">{d.selectionReason}</p>
            <DataFooter meta={res.data.meta} asOfLabel="Computed" />
          </Card>
        </>
      )}
    </div>
  );
}
