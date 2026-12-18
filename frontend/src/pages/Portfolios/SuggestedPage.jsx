import { ArrowLeft } from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import DataFooter from '../../components/feedback/DataFooter.jsx';
import { EmptyState, ErrorState, LoadingState } from '../../components/feedback/States.jsx';
import PageIntro from '../../components/help/PageIntro.jsx';
import MixResult from '../../components/portfolio/MixResult.jsx';
import { companyColours, DraftSplit, MiniCircle } from '../../components/portfolio/SimpleParts.jsx';
import { Card } from '../../components/ui/Card.jsx';
import { DRAFTS, GROUPS, ONE_TYPE, PERSONAL, riskWord } from '../../content/drafts.js';
import { answerLabel } from '../../content/investorQuestions.js';
import { pct } from '../../content/portfolioReadings.js';
import { useAsync } from '../../hooks/useAsync.js';
import { investorService } from '../../services/reco.service.js';
import { portfolioService } from '../../services/portfolio.service.js';
import { cn } from '../../utils/cn.js';
import { formatNumber } from '../../utils/format.js';

const AMOUNTS = [10000, 50000, 100000, 500000];
const ORDER = Object.keys(DRAFTS);
const short = (h) => (h.name ?? h.symbol).replace(/\s+(Limited|Ltd\.?)$/i, '');

const Fact = ({ label, children }) => <span className="block"><span className="block text-[11px] text-slate-500">{label}</span><span className="block text-sm font-semibold tabular-nums text-slate-100">{children}</span></span>;

function Facts({ d, market }) {
  const risk = riskWord(d.facts.volatility, market);
  const past = d.facts.pastReturn;
  return (
    <span className="grid grid-cols-3 gap-2">
      <Fact label="Risk">{risk ? <span className={risk.cls}>{risk.word}</span> : '—'}</Fact>
      <Fact label="ESG score">{d.facts.esgScore == null ? '—' : d.facts.esgScore.toFixed(0)}</Fact>
      <Fact label="Past 3 years">{past == null ? '—' : `${past >= 0.005 ? '+' : ''}${pct(past)}`}</Fact>
    </span>
  );
}

function DraftCard({ d, market, onOpen }) {
  const t = DRAFTS[d.kind];
  return (
    <button type="button" onClick={onOpen} aria-label={`Open ${t.title}`} className="flex h-full w-full flex-col rounded-2xl border border-white/10 bg-ink-800 p-4 text-left transition-colors hover:border-brand-500/60">
      <span className="flex w-full items-start justify-between gap-3">
        <span className="min-w-0">
          <span className="flex items-center gap-2 text-base font-semibold text-white"><t.icon className="size-4 shrink-0 text-brand-300" aria-hidden />{t.title}</span>
          <span className="mt-1.5 block text-xs leading-relaxed text-slate-400">{t.plain}</span>
        </span>
        <MiniCircle holdings={d.holdings} />
      </span>
      <span className="my-3 block text-xs leading-relaxed text-slate-300">{d.holdings.slice(0, 3).map(short).join(', ')}{d.holdings.length > 3 && ` and ${d.holdings.length - 3} more`}</span>
      <span className="mt-auto block w-full border-t border-white/5 pt-3"><Facts d={d} market={market} /></span>
    </button>
  );
}

function PersonalCard({ kind, onOpen }) {
  const t = PERSONAL[kind];
  return (
    <button type="button" onClick={onOpen} aria-label={`Open ${t.title}`} className="rounded-2xl border border-brand-500/30 bg-brand-500/5 p-4 text-left transition-colors hover:border-brand-500/70">
      <span className="flex items-center gap-2 text-base font-semibold text-white"><t.icon className="size-4 shrink-0 text-brand-300" aria-hidden />{t.title}</span>
      <span className="mt-1.5 block text-xs leading-relaxed text-slate-400">{t.plain}</span>
    </button>
  );
}

function Gallery({ res, onOpen }) {
  const [group, setGroup] = useState('all');
  const d = res.data?.data;
  const all = (d?.drafts ?? []).filter((x) => DRAFTS[x.kind]).sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
  const shown = all.filter((x) => group === 'all' || DRAFTS[x.kind].group === group);
  return (
    <>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Show portfolios of one kind">
        {GROUPS.map(([k, label]) => (
          <button key={k} type="button" aria-pressed={group === k} onClick={() => setGroup(k)}
            className={cn('rounded-full border px-4 py-1.5 text-sm font-medium', group === k ? 'border-brand-500/60 bg-brand-500/15 text-brand-200' : 'border-white/10 text-slate-300 hover:border-white/25')}>{label}</button>
        ))}
      </div>
      {res.loading && <LoadingState label="Preparing the portfolios… (up to half a minute the first time)" />}
      {res.error && <ErrorState message={res.error.message} onRetry={res.reload} />}
      {shown.length > 0 && (
        <div>
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" aria-label="Ready-made portfolios">
            {shown.map((x) => <li key={x.kind}><DraftCard d={x} market={d.marketVolatility} onOpen={() => onOpen(x.kind)} /></li>)}
          </ul>
          <p className="mt-4 text-xs leading-relaxed text-slate-400">
            Risk compares the ups and downs with the NIFTY 50. “Past 3 years” looks better than real life, because these companies were picked today, after we know how they did. It is not a promise.
          </p>
          <DataFooter source="Yahoo Finance prices; ESG scores from BRSR filings" asOf={d.pricesAsOf} />
        </div>
      )}
      <div>
        <h2 className="mb-3 text-sm font-semibold text-slate-100">Or make it more personal</h2>
        <div className="grid gap-4 sm:grid-cols-2">{Object.keys(PERSONAL).map((k) => <PersonalCard key={k} kind={k} onOpen={() => onOpen(k)} />)}</div>
      </div>
    </>
  );
}

function SectorPicker({ loading, all, chosen, onToggle }) {
  return (
    <fieldset className="mt-4">
      <legend className="mb-2 text-sm font-semibold text-slate-100">Which business types?</legend>
      {loading ? <LoadingState label="Loading business types…" /> : (
        <div className="flex flex-wrap gap-2">
          {all.map((s) => (
            <label key={s} className={cn('cursor-pointer rounded-full border px-3 py-1 text-xs', chosen.includes(s) ? 'border-brand-500/60 bg-brand-500/15 text-brand-200' : 'border-white/10 text-slate-300')}>
              <input type="checkbox" className="sr-only" checked={chosen.includes(s)} onChange={() => onToggle(s)} />{s}
            </label>
          ))}
        </div>
      )}
    </fieldset>
  );
}

/** One portfolio: what it is, an amount, and then how that amount is divided. */
function Detail({ kind, draft, market, loading, onBack }) {
  const t = DRAFTS[kind] ?? PERSONAL[kind];
  const profile = useAsync(() => investorService.get(), []);
  const [typed, setTyped] = useState(null);
  const [sectors, setSectors] = useState([]);
  const [run, setRun] = useState({ loading: false, error: null, data: null, amount: null });
  const p = profile.data?.data;
  const money = typed ?? p?.profile?.amount ?? 100000;
  const r = run.data?.data;
  const needsProfile = (kind === 'for_you' && p && !p.profile) || run.data?.meta?.needsProfile;
  const needsSector = kind === 'sector' && !sectors.length;
  const toggle = (s) => setSectors((cur) => (cur.includes(s) ? cur.filter((x) => x !== s) : cur.length < 10 ? [...cur, s] : cur));
  const divide = async (e) => {
    e?.preventDefault?.();
    setRun({ loading: true, error: null, data: null, amount: money });
    try {
      setRun({ loading: false, error: null, data: await portfolioService.suggest({ kind, amount: money, sectors }), amount: money });
    } catch (err) { setRun({ loading: false, error: err.message, data: null, amount: money }); }
  };
  const careful = t.careful ?? (t.group === 'sector' ? ONE_TYPE : null);
  const reason = draft?.reason ?? r?.reason;
  const used = r?.profileUsed;
  return (
    <>
      <button type="button" onClick={onBack} className="inline-flex items-center gap-1.5 text-sm text-sky-300 hover:text-sky-200"><ArrowLeft className="size-4" aria-hidden /> All portfolios</button>
      <Card>
        <h2 className="flex items-center gap-2 text-xl font-semibold text-white"><t.icon className="size-5 text-brand-300" aria-hidden />{t.title}</h2>
        <p className="mt-1 text-sm leading-relaxed text-slate-300">{t.plain}</p>
        {reason && <p className="mt-2 text-xs leading-relaxed text-slate-400"><span className="font-medium text-slate-300">How we chose: </span><span>{reason}</span></p>}
        {used && (
          <p className="mt-2 text-xs text-slate-400">
            From your profile: goal {answerLabel('goal', used.goal).toLowerCase()}, {used.risk} risk, ESG {answerLabel('esgImportance', used.esgImportance).toLowerCase()}.{' '}
            <Link to="/onboarding" className="text-sky-300 hover:text-sky-200">Change my answers</Link>
          </p>
        )}
        {careful && <p className="mt-2 text-xs leading-relaxed text-amber-200">Careful: {careful}</p>}
        {draft && <div className="mt-4 max-w-sm"><Facts d={draft} market={market} /></div>}
        {kind === 'sector' && <SectorPicker loading={profile.loading} all={p?.sectors ?? []} chosen={sectors} onToggle={toggle} />}
        {needsProfile ? (
          <div className="mt-4 text-center">
            <EmptyState title="Answer a few questions first" description="This portfolio needs your goal, your comfort with risk and what you care about." />
            <Link to="/onboarding" className="inline-block rounded-lg bg-brand-500 px-4 py-2.5 text-sm font-semibold text-ink-950 hover:bg-brand-400">Create my investor profile</Link>
          </div>
        ) : (
          <form onSubmit={divide} className="mt-5 border-t border-white/5 pt-5">
            <label htmlFor="amount" className="mb-2 block text-sm font-semibold text-slate-100">How much money do you want to divide?</label>
            <div className="flex flex-wrap items-center gap-3">
              <span className="flex w-full items-center gap-2 rounded-lg border border-white/10 bg-ink-900 px-3 focus-within:border-brand-500 sm:w-56">
                <span className="text-slate-400" aria-hidden>₹</span>
                <input id="amount" type="number" min={1000} step="any" value={money || ''} onChange={(e) => setTyped(e.target.value === '' ? 0 : Number(e.target.value))}
                  className="w-full bg-transparent py-2.5 text-base text-slate-100 focus:outline-none" />
              </span>
              <button type="submit" disabled={run.loading || money < 1000 || needsSector}
                className="w-full rounded-lg bg-brand-500 px-5 py-2.5 text-sm font-semibold text-ink-950 hover:bg-brand-400 disabled:opacity-50 sm:w-auto">{run.loading ? 'Dividing…' : 'Divide my money'}</button>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {AMOUNTS.map((a) => <button key={a} type="button" onClick={() => setTyped(a)} className="rounded-full border border-white/10 px-3 py-1 text-xs text-slate-300 hover:border-brand-500/50">₹{formatNumber(a, 0)}</button>)}
            </div>
            {money < 1000 && <p className="mt-2 text-xs text-amber-300">The amount must be at least ₹1,000.</p>}
            {needsSector && <p className="mt-2 text-xs text-slate-400">Choose at least one business type.</p>}
          </form>
        )}
      </Card>
      {run.loading && <LoadingState label="Dividing your money…" />}
      {run.error && <ErrorState message={run.error} onRetry={divide} />}
      {r && (
        <MixResult key={r.generatedAt} single r={r} order={[r.method, 'equal'].filter((m, i, x) => x.indexOf(m) === i)} start={r.method} amount={run.amount} source="suggested" nameFor={() => t.title}
          settings={{ amount: run.amount, kind: r.kind, sectors: r.kind === 'sector' ? sectors : undefined }} />
      )}
      {draft && !r && !run.loading && <Card><DraftSplit holdings={draft.holdings} /></Card>}
      {!draft && loading && DRAFTS[kind] && <LoadingState label="Loading this portfolio…" />}
    </>
  );
}

export default function SuggestedPage() {
  const [params, setParams] = useSearchParams();
  const res = useAsync(() => portfolioService.drafts(), []);
  const asked = params.get('p');
  const kind = asked && (Object.hasOwn(DRAFTS, asked) || Object.hasOwn(PERSONAL, asked)) ? asked : null;
  const d = res.data?.data;
  return (
    <div className="space-y-6">
      <PageIntro page="suggestedPortfolios" title="Suggested Portfolios">
        <p className="mt-1 text-xs text-slate-500">For learning, not investment advice. ECONEX is a student project, not a registered adviser, and never buys or sells for you.</p>
      </PageIntro>
      {kind ? (
        <Detail key={kind} kind={kind} draft={d?.drafts.find((x) => x.kind === kind)} market={d?.marketVolatility} loading={res.loading} onBack={() => setParams({})} />
      ) : <Gallery res={res} onOpen={(k) => setParams({ p: k })} />}
      <p className="text-xs text-slate-500">Want to choose the companies yourself? Use the <Link to="/portfolios/new?mode=new" className="text-sky-300 hover:text-sky-200">Portfolio Optimizer</Link>.</p>
    </div>
  );
}
