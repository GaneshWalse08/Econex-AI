import { X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import DataFooter from '../../components/feedback/DataFooter.jsx';
import { ErrorState, LoadingState } from '../../components/feedback/States.jsx';
import Explain from '../../components/help/Explain.jsx';
import { BeforeAfterTable, FrontierChart, OutcomesTable, SectorDonuts, TradesTable, WeakList } from '../../components/portfolio/ImproveParts.jsx';
import { LimitSelect, PastTest, SECTOR_LIMITS, startLimits, STOCK_LIMITS } from '../../components/portfolio/PortfolioParts.jsx';
import { Changes, ChoiceCards, SaveChoices, TwoCircles } from '../../components/portfolio/SimpleParts.jsx';
import { Card, CardHeader } from '../../components/ui/Card.jsx';
import { Disclosure } from '../../components/ui/CollapsibleCard.jsx';
import { CHOICES, frontierReading, improveHeadline, improveNotes, lowerEsgNote, marketReading, pastGrowthNote } from '../../content/portfolioReadings.js';
import { portfolioService } from '../../services/portfolio.service.js';
import { formatNumber } from '../../utils/format.js';

const startFor = (p) => ({ ...startLimits(p.holdings.length), extra: 0 });
/** Take a share out (and optionally put another in). A share that was itself swapped in is simply taken back out. */
const without = (s, out, inn) => ({
  add: [...new Set([...s.add.filter((a) => a !== out), ...(inn ? [inn] : [])])],
  drop: s.add.includes(out) ? s.drop : [...new Set([...s.drop, out])],
});

const Detail = ({ title, explain, children }) => (
  <Disclosure className="py-3" title={title} titleClass="text-sm text-slate-200">{explain && <Explain id={explain} />}{children}</Disclosure>
);

function Results({ d, body, run, busy }) {
  const head = improveHeadline(d);
  const growth = pastGrowthNote(d);
  const greenLoss = lowerEsgNote(d);
  const notes = improveNotes(d);
  const changed = d.trades.some((t) => t.action !== 'keep');
  const names = (list) => list.map((s) => d.names?.[s] ?? s).join(', ');
  return (
    <>
      <Card>
        <h2 className="text-lg font-semibold text-white">{head.title}</h2>
        <p className="mb-5 mt-1 text-sm text-slate-300">{head.text}</p>
        <TwoCircles d={d} />
        {greenLoss && <p className="mt-3 text-xs leading-relaxed text-slate-400"><span className="font-medium text-slate-300">Good to know: </span>{greenLoss}</p>}
        {growth && <p className="mt-3 text-xs leading-relaxed text-slate-400"><span className="font-medium text-slate-300">Good to know: </span>{growth}</p>}
        {notes.length > 0 && <ul className="mt-3 space-y-1 text-xs text-amber-200">{notes.map((n) => <li key={n}>{n}</li>)}</ul>}
        {(body.add.length > 0 || body.drop.length > 0) && (
          <p className="mt-3 flex flex-wrap items-center gap-2 text-xs text-sky-200">
            Your swaps: {[body.drop.length && `without ${names(body.drop)}`, body.add.length && `with ${names(body.add)}`].filter(Boolean).join(', ')}.
            <button type="button" onClick={() => run({ add: [], drop: [] })} disabled={busy} className="inline-flex items-center gap-1 text-slate-400 hover:text-white"><X className="size-3.5" aria-hidden /> Undo swaps</button>
          </p>
        )}
      </Card>
      {changed && (
        <>
          <Card><CardHeader title="What to change, and why" subtitle="Sell first: that money pays for what you buy" /><Changes key={d.generatedAt} d={d} /></Card>
          <Card><CardHeader title="Do you like it? Save it" /><SaveChoices key={`${d.goal}-${d.generatedAt}`} d={d} settings={{ maxStock: body.maxStock, maxSector: body.maxSector }} /></Card>
        </>
      )}
      <Card>
        <Disclosure heading="h2" title="More details" note="Swap a share, exact numbers, past results and charts. You do not need these to decide." titleClass="text-sm font-semibold text-slate-100">
          <div className="divide-y divide-white/5">
            <Detail title="Swap a share for a better-ranked one" explain="improveWeak"><WeakList d={d} busy={busy} onSwap={(out, inn) => run(without(body, out, inn))} onDrop={(out) => run(without(body, out))} /></Detail>
            <Detail title="All numbers, now and after" explain="improveBeforeAfter">
              <div className="grid gap-6 lg:grid-cols-2"><SectorDonuts before={d.before.facts?.sectors} after={d.after.facts.sectors} /><div className="self-start"><BeforeAfterTable before={d.before.facts} after={d.after.facts} /></div></div>
            </Detail>
            <Detail title="Full list of trades" explain="improveTrades"><TradesTable d={d} /></Detail>
            <Detail title={`What ₹${formatNumber(d.total, 0)} became in the past`} explain="improveOutcomes"><OutcomesTable outcomes={d.outcomes} amount={d.total} /></Detail>
            <Detail title="Risk against past return (efficient frontier)" explain="improveFrontier"><p className="mb-4 text-xs leading-relaxed text-slate-300">{frontierReading(d.frontier)}</p><FrontierChart frontier={d.frontier} goal={d.goal} /></Detail>
            <Detail title="Market conditions used" explain="portfolioMarket"><p className="text-xs leading-relaxed text-slate-300">{marketReading(d.market)}</p></Detail>
            <Detail title="How these methods were tested on 2018–2026" explain="portfolioTests"><PastTest /></Detail>
          </div>
        </Disclosure>
        <DataFooter source="Yahoo Finance prices; ESG scores from BRSR filings" asOf={d.pricesAsOf} />
      </Card>
    </>
  );
}

/** Pick a portfolio and a goal; the answer loads by itself: both portfolios as circles, what to change, why, and save. */
export default function ImproveSaved({ portfolios, initialId }) {
  const [id, setId] = useState(portfolios.some((p) => p._id === initialId) ? initialId : portfolios[0]._id);
  const [draft, setDraft] = useState(() => startFor(portfolios.find((p) => p._id === id)));
  const [body, setBody] = useState(() => ({ goal: 'balanced_risk', ...draft, add: [], drop: [] }));
  const [state, setState] = useState({ loading: true, error: null, data: null });
  const [tries, setTries] = useState(0);
  const latest = useRef(0);

  useEffect(() => {
    latest.current += 1;
    const mine = latest.current; // a slower, older answer must not replace a newer one
    setState((s) => ({ ...s, loading: true, error: null }));
    portfolioService.improve(id, body)
      .then((r) => { if (mine === latest.current) setState({ loading: false, error: null, data: r.data }); })
      .catch((e) => { if (mine === latest.current) setState({ loading: false, error: e.message, data: null }); });
  }, [id, body, tries]);

  const run = (change) => setBody((b) => ({ ...b, ...change }));
  const choose = (next) => { setState({ loading: true, error: null, data: null }); setId(next); const fresh = startFor(portfolios.find((p) => p._id === next)); setDraft(fresh); setBody((b) => ({ ...b, ...fresh, add: [], drop: [] })); };
  const edited = draft.maxStock !== body.maxStock || draft.maxSector !== body.maxSector || draft.extra !== body.extra;
  const c = CHOICES[body.goal];
  return (
    <>
      <Card>
        <label className="block max-w-md">
          <span className="mb-1.5 block text-sm font-semibold text-slate-100">Which portfolio?</span>
          <select value={id} onChange={(e) => choose(e.target.value)} className="w-full rounded-lg border border-white/10 bg-ink-900 px-3 py-2.5 text-sm text-slate-100">
            {portfolios.map((p) => <option key={p._id} value={p._id}>{p.name} ({p.holdings.length} {p.holdings.length === 1 ? 'company' : 'companies'})</option>)}
          </select>
        </label>
        <p className="mb-2 mt-5 text-sm font-semibold text-slate-100">What do you want?</p>
        <ChoiceCards label="What do you want?" options={['balanced_risk', 'min_risk', 'esg_tilt']} value={body.goal} onChange={(goal) => run({ goal })} />
        <Disclosure className="mt-4" title="More options (you can skip this)">
          <div className="space-y-4">
            <ChoiceCards label="Other goals" options={['equal', 'max_sharpe']} value={body.goal} onChange={(goal) => run({ goal })} />
            <div className="grid gap-4 sm:grid-cols-3">
              <LimitSelect label="Most in one company" term="stockLimit" value={draft.maxStock} options={STOCK_LIMITS} onChange={(v) => setDraft({ ...draft, maxStock: v })} />
              <LimitSelect label="Most in one business type" term="sectorLimit" value={draft.maxSector} options={SECTOR_LIMITS} onChange={(v) => setDraft({ ...draft, maxSector: v })} />
              <label className="block">
                <span className="mb-1 block text-xs text-slate-400">Add money (₹)</span>
                <input type="number" min={0} step={1000} value={draft.extra} onChange={(e) => setDraft({ ...draft, extra: Math.max(0, Number(e.target.value) || 0) })}
                  className="w-full rounded-lg border border-white/10 bg-ink-900 px-3 py-2 text-sm text-slate-100 focus:border-brand-500 focus:outline-none" />
              </label>
            </div>
            <button type="button" disabled={!edited || state.loading} onClick={() => run(draft)} className="rounded-lg bg-brand-500 px-4 py-2 text-sm font-semibold text-ink-950 hover:bg-brand-400 disabled:opacity-50">Use these options</button>
          </div>
        </Disclosure>
        {c.warn && <p className="mt-3 text-xs text-amber-300">{c.warn}</p>}
      </Card>
      {state.loading && <LoadingState label="Checking your portfolio… (can take up to half a minute)" />}
      {state.error && <ErrorState message={state.error} onRetry={() => setTries((n) => n + 1)} />}
      {state.data && !state.loading && <Results d={state.data} body={body} run={run} busy={state.loading} />}
    </>
  );
}
