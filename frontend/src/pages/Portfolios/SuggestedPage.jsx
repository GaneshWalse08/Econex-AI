import { useState } from 'react';
import { Link } from 'react-router';
import DataFooter from '../../components/feedback/DataFooter.jsx';
import { EmptyState, ErrorState, LoadingState } from '../../components/feedback/States.jsx';
import PageIntro from '../../components/help/PageIntro.jsx';
import { CompareTable, HoldingsTable, SavePortfolio, SectorMix } from '../../components/portfolio/PortfolioParts.jsx';
import { Card, CardHeader } from '../../components/ui/Card.jsx';
import CollapsibleCard, { Disclosure } from '../../components/ui/CollapsibleCard.jsx';
import { answerLabel } from '../../content/investorQuestions.js';
import { leftOutReading, marketReading, METHODS, mixReading } from '../../content/portfolioReadings.js';
import { useAsync } from '../../hooks/useAsync.js';
import { investorService } from '../../services/reco.service.js';
import { portfolioService } from '../../services/portfolio.service.js';
import { cn } from '../../utils/cn.js';

const KINDS = [
  { key: 'for_you', label: 'For you', text: 'Matched to your investor profile: your goal, your comfort with risk and what you care about.' },
  { key: 'sector', label: 'By business type', text: 'The best-ranked shares of the business types you choose.' },
  { key: 'overall', label: 'Overall', text: 'Spread over the whole market: the 2 best-ranked shares of every business type.' },
];
const TITLE = { for_you: 'For you', sector: 'By business type', overall: 'Overall' };

function Suggestion({ res, amount }) {
  const r = res.data;
  const [chosen, setChosen] = useState(r.method);
  const mix = r.methods[chosen]?.holdings ? r.methods[chosen] : r.methods.equal;
  const notes = leftOutReading(r, r.names);
  const name = `${TITLE[r.kind]}${r.kind === 'sector' ? `: ${[...new Set(Object.values(r.sectors))].join(', ')}` : ''}`.slice(0, 50);
  return (
    <>
      <Card>
        <CardHeader title="Why these shares, and this split" explain="suggestWhy" />
        <ul className="ml-4 list-disc space-y-1 text-sm text-slate-300">
          <li>{r.reason}</li>
          <li><span className="text-slate-100">{METHODS[r.method].label}:</span> {r.methodWhy}</li>
        </ul>
        {r.profileUsed && (
          <p className="mt-2 text-xs text-slate-400">
            From your profile: goal {answerLabel('goal', r.profileUsed.goal).toLowerCase()}, {r.profileUsed.risk} risk, ESG {answerLabel('esgImportance', r.profileUsed.esgImportance).toLowerCase()}.{' '}
            <Link to="/onboarding" className="text-sky-300 hover:text-sky-200">Change my answers</Link>
          </p>
        )}
        {notes.length > 0 && <ul className="mt-3 space-y-1 text-xs text-amber-200">{notes.map((n) => <li key={n}>{n}</li>)}</ul>}
      </Card>
      <Card>
        <CardHeader title="Compared with an equal split" subtitle="Same shares, two ways to split the money" explain="portfolioCompare" />
        <CompareTable result={r} order={[r.method, 'equal'].filter((m, i, a) => a.indexOf(m) === i)} chosen={mix.method} onChoose={setChosen} />
        <p className="mt-3 text-xs leading-relaxed text-slate-300">{mixReading(mix, amount)}</p>
      </Card>
      <Card>
        <CardHeader title={`What to buy: ${mix.label}`} explain="portfolioHoldings" />
        <HoldingsTable mix={mix} sectors={r.sectors} />
        <Disclosure className="mt-4" title="Money per business type"><SectorMix sectors={mix.facts.sectors} /></Disclosure>
        <div className="mt-5 border-t border-white/5 pt-4">
          <SavePortfolio key={`${r.kind}-${mix.method}`} mix={mix} method={mix.method} source="suggested"
            settings={{ amount, kind: r.kind, sectors: r.kind === 'sector' ? [...new Set(Object.values(r.sectors))] : undefined }} defaultName={name} />
        </div>
        <DataFooter source="Yahoo Finance prices; ESG scores from BRSR filings" asOf={r.pricesAsOf} />
      </Card>
      <CollapsibleCard title="Market conditions used" explain="portfolioMarket" reading={marketReading(r.market)} />
    </>
  );
}

export default function SuggestedPage() {
  const profile = useAsync(() => investorService.get(), []);
  const [kind, setKind] = useState('for_you');
  const [amount, setAmount] = useState(null);
  const [sectors, setSectors] = useState([]);
  const [run, setRun] = useState({ loading: false, error: null, data: null, amount: null });
  const p = profile.data?.data;
  const money = amount ?? p?.profile?.amount ?? 100000;
  const allSectors = p?.sectors ?? [];
  const go = async () => {
    setRun({ loading: true, error: null, data: null, amount: money });
    try { setRun({ loading: false, error: null, data: await portfolioService.suggest({ kind, amount: money, sectors }), amount: money }); } catch (e) { setRun({ loading: false, error: e.message, data: null, amount: money }); }
  };
  const toggle = (s) => setSectors((cur) => (cur.includes(s) ? cur.filter((x) => x !== s) : cur.length < 10 ? [...cur, s] : cur));
  const needsProfile = kind === 'for_you' && p && !p.profile;
  return (
    <div className="space-y-6">
      <PageIntro page="suggestedPortfolios" title="Suggested Portfolios" />
      <p className="rounded-xl border border-amber-400/20 bg-amber-400/[0.05] px-4 py-2.5 text-xs text-amber-200">
        Starting points for your own research, not investment advice. ECONEX is a student project, not a registered adviser, and never buys or sells for you.
      </p>
      <Card>
        <div role="tablist" aria-label="Kind of suggestion" className="mb-3 flex flex-wrap gap-2">
          {KINDS.map((k) => (
            <button key={k.key} type="button" role="tab" aria-selected={kind === k.key} onClick={() => { setKind(k.key); setRun({ loading: false, error: null, data: null, amount: null }); }}
              className={cn('rounded-lg border px-3 py-1.5 text-sm font-medium', kind === k.key ? 'border-brand-500/60 bg-brand-500/15 text-brand-200' : 'border-white/10 text-slate-300 hover:border-white/25')}>
              {k.label}
            </button>
          ))}
        </div>
        <p className="text-xs text-slate-400">{KINDS.find((k) => k.key === kind).text}</p>
        {kind === 'sector' && (
          <fieldset className="mt-3">
            <legend className="mb-2 text-xs text-slate-400">Business types ({sectors.length} chosen, up to 10)</legend>
            {profile.loading ? <LoadingState label="Loading business types…" /> : (
              <div className="flex flex-wrap gap-2">
                {allSectors.map((s) => (
                  <label key={s} className={cn('cursor-pointer rounded-full border px-3 py-1 text-xs', sectors.includes(s) ? 'border-brand-500/60 bg-brand-500/15 text-brand-200' : 'border-white/10 text-slate-300')}>
                    <input type="checkbox" className="sr-only" checked={sectors.includes(s)} onChange={() => toggle(s)} />{s}
                  </label>
                ))}
              </div>
            )}
          </fieldset>
        )}
        {needsProfile ? (
          <div className="mt-4 text-center">
            <EmptyState title="Answer a few questions first" description="“For you” needs your goal, your comfort with risk and what you care about." />
            <Link to="/onboarding" className="inline-block rounded-lg bg-brand-500 px-4 py-2.5 text-sm font-semibold text-ink-950 hover:bg-brand-400">Create my investor profile</Link>
          </div>
        ) : (
          <div className="mt-4 flex flex-wrap items-end gap-3">
            <label className="block">
              <span className="mb-1 block text-xs text-slate-400">Amount (₹)</span>
              <input type="number" min={1000} step={1000} value={money} onChange={(e) => setAmount(e.target.value === '' ? 0 : Number(e.target.value))}
                className="w-40 rounded-lg border border-white/10 bg-ink-900 px-3 py-2 text-sm text-slate-100 focus:border-brand-500 focus:outline-none" />
            </label>
            <button type="button" onClick={go} disabled={run.loading || money < 1000 || (kind === 'sector' && !sectors.length)}
              className="rounded-lg bg-brand-500 px-4 py-2.5 text-sm font-semibold text-ink-950 hover:bg-brand-400 disabled:opacity-50">
              {run.loading ? 'Building…' : 'Show suggestion'}
            </button>
            {kind === 'sector' && !sectors.length && <span className="text-xs text-slate-500">Choose at least one business type.</span>}
            {money < 1000 && <span className="text-xs text-amber-300">The amount must be at least ₹1,000.</span>}
          </div>
        )}
      </Card>
      {run.loading && <LoadingState label="Choosing shares and splitting the money… (up to half a minute)" />}
      {run.error && <ErrorState message={run.error} onRetry={go} />}
      {run.data?.meta?.needsProfile && <EmptyState title="Answer a few questions first" description="Create your investor profile, then come back." />}
      {run.data?.data && <Suggestion key={`${run.data.data.kind}-${run.data.data.generatedAt}`} res={run.data} amount={run.amount} />}
      <p className="text-xs text-slate-500">Want to choose the shares yourself? Use the <Link to="/portfolios/new" className="text-sky-300 hover:text-sky-200">Portfolio Optimizer</Link>.</p>
    </div>
  );
}
