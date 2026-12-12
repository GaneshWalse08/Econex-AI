import { X } from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import ReliabilityBadge from '../../components/esg/ReliabilityBadge.jsx';
import ScoreMeter from '../../components/esg/ScoreMeter.jsx';
import DataFooter from '../../components/feedback/DataFooter.jsx';
import { EmptyState, ErrorState, LoadingState } from '../../components/feedback/States.jsx';
import Explain from '../../components/help/Explain.jsx';
import PageIntro from '../../components/help/PageIntro.jsx';
import Term from '../../components/help/Term.jsx';
import Button from '../../components/ui/Button.jsx';
import { Card, CardHeader } from '../../components/ui/Card.jsx';
import { useAsync } from '../../hooks/useAsync.js';
import { esgService } from '../../services/esg.service.js';

const MAX = 4;
const pct = (v) => (typeof v === 'number' ? `${Math.round(v * 100)}%` : '—');
const round = (v) => (typeof v === 'number' ? Math.round(v) : null);

/** Previous year → latest, for E and S, only when the pillar is built from the same share of items in both years. */
function Trend({ history }) {
  const sorted = [...(history ?? [])].sort((a, b) => (a.fiscalYear < b.fiscalYear ? -1 : 1));
  if (sorted.length < 2) return <span className="text-xs text-slate-500">One year only</span>;
  const [a, b] = sorted.slice(-2);
  return (
    <ul className="space-y-0.5 text-xs tabular-nums">
      {['E', 'S'].map((p) => {
        const x = round(a.pillars?.[p]?.adjusted);
        const y = round(b.pillars?.[p]?.adjusted);
        const same = Math.abs((a.pillars?.[p]?.completeness ?? -1) - (b.pillars?.[p]?.completeness ?? -2)) < 0.01;
        const diff = x != null && y != null ? y - x : null;
        if (!same) return <li key={p} className="text-slate-500">{p}: not comparable <span className="text-[11px]">(different items reported)</span></li>;
        return (
          <li key={p} className="text-slate-300">
            {p}: {x ?? '—'} → {y ?? '—'}
            {diff != null && <span className={diff > 0 ? 'text-gain' : diff < 0 ? 'text-loss' : 'text-slate-500'}> ({diff > 0 ? '▲ +' : diff < 0 ? '▼ ' : ''}{diff})</span>}
          </li>
        );
      })}
      <li className="text-[11px] text-slate-500">{a.fiscalYear}{a.basis === 'prior_year_column' ? '*' : ''} → {b.fiscalYear}</li>
    </ul>
  );
}

export default function EsgComparePage() {
  const [params, setParams] = useSearchParams();
  const symbols = (params.get('symbols') ?? '').split(',').map((s) => s.trim().toUpperCase()).filter(Boolean).slice(0, MAX);
  const [input, setInput] = useState('');
  const setSymbols = (list) => setParams(list.length ? { symbols: list.join(',') } : {});
  const add = (e) => {
    e.preventDefault();
    const s = input.trim().toUpperCase();
    if (s && !symbols.includes(s) && symbols.length < MAX) setSymbols([...symbols, s]);
    setInput('');
  };
  const key = symbols.join(',');
  const res = useAsync(() => (symbols.length >= 2 ? esgService.compare(symbols) : Promise.resolve(null)), [key]);
  const companies = res.data?.data.companies ?? [];

  const rows = [
    ['ESG score', 'esgScore', (c) => (c.latest?.rated ? <ScoreMeter value={c.latest.esgScore} label={`${c.company.symbol} ESG`} /> : <span className="text-xs text-slate-500" title={c.latest?.notRatedReason}>Not rated</span>)],
    ['Environment (E)', 'pillarE', (c) => <ScoreMeter value={c.latest?.pillars?.E?.adjusted} label={`${c.company.symbol} E`} />],
    ['Social (S)', 'pillarS', (c) => <ScoreMeter value={c.latest?.pillars?.S?.adjusted} label={`${c.company.symbol} S`} />],
    ['Governance (G)', 'pillarG', (c) => <ScoreMeter value={c.latest?.pillars?.G?.adjusted} label={`${c.company.symbol} G`} />],
    ['Rank', null, (c) => <span className="tabular-nums text-slate-200">{c.latest?.rank ? `#${c.latest.rank} of ${c.latest.rankOf ?? '—'}` : '—'}</span>],
    ['Reported', 'completeness', (c) => <span className="tabular-nums text-slate-200">{pct(c.latest?.completeness)}</span>],
    ['Reliability', 'reliability', (c) => <ReliabilityBadge band={c.reliability?.band} score={c.reliability?.reliabilityScore} term={false} />],
    ['Assurance', 'assurance', (c) => <span className="text-xs capitalize text-slate-300">{c.latest?.assurance ?? '—'}</span>],
    ['Year', 'fiscalYear', (c) => <span className="text-xs text-slate-300">{c.latest?.fiscalYear ?? '—'}</span>],
    ['Change since last year', null, (c) => <Trend history={c.history} />],
  ];

  return (
    <div className="space-y-6">
      <PageIntro page="esgCompare" title="Compare companies on ESG" />
      <Card>
        <CardHeader title="Pick 2 to 4 companies" />
        <form onSubmit={add} className="flex flex-wrap items-center gap-2">
          <label className="flex-1">
            <span className="sr-only">Company symbol</span>
            <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="Symbol, e.g. TCS" maxLength={20}
              disabled={symbols.length >= MAX}
              className="w-full max-w-xs rounded-lg border border-white/10 bg-ink-900 px-3 py-2 text-sm text-slate-100 focus:border-brand-500 focus:outline-none disabled:opacity-50" />
          </label>
          <Button type="submit" disabled={!input.trim() || symbols.length >= MAX}>Add</Button>
        </form>
        <ul className="mt-3 flex flex-wrap gap-2" aria-label="Selected companies">
          {symbols.map((s) => (
            <li key={s} className="inline-flex items-center gap-1 rounded-full bg-brand-500/15 px-3 py-1 text-xs text-brand-200">
              {s}
              <button type="button" onClick={() => setSymbols(symbols.filter((x) => x !== s))} aria-label={`Remove ${s}`} className="hover:text-white">
                <X className="size-3" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      </Card>

      {symbols.length < 2 && <Card><EmptyState title="Add at least two companies" description="Type a symbol such as TCS, INFY or RELIANCE above." /></Card>}
      {symbols.length >= 2 && (
        <Card>
          <CardHeader title="Side by side" explain="esgCompare" />
          {res.loading && <LoadingState label="Loading…" />}
          {res.error && <ErrorState message={res.error.message} onRetry={res.reload} />}
          {companies.length > 0 && (
            <div className="-mx-5 overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <caption className="sr-only">ESG comparison</caption>
                <thead>
                  <tr className="text-left">
                    <th className="px-5 py-2 text-[11px] font-medium uppercase tracking-wide text-slate-500">Item</th>
                    {companies.map((c) => (
                      <th key={c.company.symbol} className="px-3 py-2 align-bottom">
                        <Link to={`/stocks/${encodeURIComponent(c.company.symbol)}#esg`} className="font-medium text-slate-100 hover:text-brand-300">{c.company.symbol}</Link>
                        <span className="block text-xs font-normal text-slate-500">{c.unknown ? 'Unknown symbol' : `${c.company.name ?? ''}${c.company.sector ? ` · ${c.company.sector}` : ''}`}</span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {rows.map(([label, term, cell]) => (
                    <tr key={label}>
                      <th scope="row" className="px-5 py-2.5 text-left text-xs font-medium text-slate-300">{term ? <Term k={term}>{label}</Term> : label}</th>
                      {companies.map((c) => (
                        <td key={c.company.symbol} className="w-48 px-3 py-2.5">
                          {c.hasData ? cell(c) : <span className="text-xs text-slate-500">{c.unknown ? '—' : 'No ESG data loaded'}</span>}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <Explain id="esgTrend" spacing="mt-4" />
          <p className="mt-2 text-[11px] text-slate-500">* earlier year taken from the previous-year column of the latest BRSR report.</p>
          {res.data && <DataFooter meta={res.data.meta} asOfLabel="Scored" />}
        </Card>
      )}
    </div>
  );
}
