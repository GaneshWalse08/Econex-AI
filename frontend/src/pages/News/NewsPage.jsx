import { useState } from 'react';
import { Link } from 'react-router';
import { Bar, BarChart, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { chartColors } from '../../charts/theme.js';
import DataFooter from '../../components/feedback/DataFooter.jsx';
import NewsCredit from '../../components/feedback/NewsCredit.jsx';
import { EmptyState, ErrorState, LoadingState } from '../../components/feedback/States.jsx';
import PageIntro from '../../components/help/PageIntro.jsx';
import Term from '../../components/help/Term.jsx';
import Badge from '../../components/ui/Badge.jsx';
import { Card, CardHeader } from '../../components/ui/Card.jsx';
import CollapsibleCard from '../../components/ui/CollapsibleCard.jsx';
import { pText } from '../../content/mlReadings.js';
import { collectionReading, coverageReading, linkReason, MODEL_TERM, mixReading, moodText, SENTIMENT } from '../../content/newsReadings.js';
import { useAsync } from '../../hooks/useAsync.js';
import { newsService } from '../../services/ml.service.js';
import { formatDateIST, formatDateTimeIST, formatNumber } from '../../utils/format.js';
import AllNewsCard from './AllNewsCard.jsx';

const score3 = (v) => (typeof v === 'number' ? v.toFixed(3) : '—'); // same decimals in every row
const pct = (v) => (typeof v === 'number' ? `${Math.round(v * 100)}%` : '—');

/** Same cut-offs as moodText: a near-zero day is neutral, not red or green. */
const moodColor = (v) => (v >= 0.2 ? chartColors.gain : v <= -0.2 ? chartColors.loss : chartColors.neutralBand);

function SentimentBadge({ s }) {
  const v = SENTIMENT[s];
  return v ? <Badge tone={v.tone}>{v.label}</Badge> : <Badge>not read yet</Badge>;
}

function ReadHeadline() {
  const [text, setText] = useState('');
  const [company, setCompany] = useState('');
  const [state, setState] = useState({ loading: false, error: null, data: null });
  const valid = text.trim().length >= 5 && text.length <= 500;
  async function run(e) {
    e.preventDefault();
    if (!valid) return;
    setState({ loading: true, error: null, data: null });
    try {
      const res = await newsService.sentiment(text.trim(), company.trim() || undefined);
      setState({ loading: false, error: null, data: res.data });
    } catch (err) {
      setState({ loading: false, error: err, data: null });
    }
  }
  const d = state.data;
  return (
    <Card>
      <CardHeader title="Read a headline" subtitle="Type a business headline; optionally name the company you are asking about" explain="newsCheck" />
      <form onSubmit={run} className="space-y-2">
        <label htmlFor="news-text" className="sr-only">Headline</label>
        <input id="news-text" value={text} onChange={(e) => setText(e.target.value)} maxLength={500}
          placeholder="e.g. Infosys raises revenue guidance after strong quarter"
          className="w-full rounded-lg border border-white/10 bg-ink-900 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500" />
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="news-company" className="text-xs text-slate-400">Company (optional)</label>
          <input id="news-company" value={company} onChange={(e) => setCompany(e.target.value)} maxLength={80} placeholder="e.g. Infosys"
            className="w-40 rounded-lg border border-white/10 bg-ink-900 px-2 py-1 text-xs text-slate-200 placeholder:text-slate-500" />
          <button type="submit" disabled={!valid || state.loading}
            className="ml-auto rounded-lg bg-sky-500/20 px-3 py-1.5 text-xs font-medium text-sky-200 hover:bg-sky-500/30 disabled:opacity-40">
            {state.loading ? 'Reading… (first time can take up to a minute)' : 'Read'}
          </button>
        </div>
      </form>
      {state.error && <div className="mt-3"><ErrorState message={state.error.message} /></div>}
      {d && (
        <div className="mt-4 grid gap-3 sm:grid-cols-2" data-testid="news-check-result">
          {[['Chosen model', d.result, d.model], ['Word-list rule (VADER)', d.vader, 'vader']].map(([title, r, m]) => (
            <div key={title} className="rounded-xl border border-white/5 bg-ink-900/60 p-3">
              <p className="text-[11px] text-slate-500"><Term k={MODEL_TERM[m] ?? 'sentiment'}>{title}</Term></p>
              <div className="mt-1"><SentimentBadge s={r.label} /></div>
              <p className="mt-2 text-[11px] tabular-nums text-slate-400">
                good {pct(r.probabilities.positive)} · neutral {pct(r.probabilities.neutral)} · bad {pct(r.probabilities.negative)}
              </p>
            </div>
          ))}
          {d.small && <p className="text-[11px] text-slate-500 sm:col-span-2">This public website reads headlines, including the stored ones, with the smaller tested model (logistic regression). FinBERT, which scored best in the tests, is too large for the free online database and runs only on the project computer; “How the models were tested” on this page compares the two.</p>}
          {d.company && !d.companyAware && <p className="text-[11px] text-slate-500 sm:col-span-2">The chosen model reads the whole headline; it does not use the company name.</p>}
        </div>
      )}
    </Card>
  );
}

function LiveCard({ run, coverage }) {
  return (
    <Card>
      <CardHeader title="Indian news feed" explain="newsLive"
        action={run && <Badge tone={run.live ? 'success' : 'warning'}>{run.live ? 'Live' : 'Not up to date'}</Badge>} />
      <p className="mb-2 text-xs text-slate-300">{collectionReading(run)}</p>
      <p className="text-xs text-slate-400">
        Stored: <span className="tabular-nums text-slate-200">{formatNumber(coverage.articles, 0)}</span> <Term k="aboutCompany">about a company</Term>
        {' '}({coverage.companies} {coverage.companies === 1 ? 'company' : 'companies'}) · <span className="tabular-nums text-slate-200">{formatNumber(coverage.mentioned ?? 0, 0)}</span> <Term k="onlyMentioned">only mentioned</Term>
      </p>
    </Card>
  );
}

function Stat({ label, value, sub }) {
  return (
    <div className="rounded-xl border border-white/5 bg-ink-900/60 p-3">
      <dt className="text-[11px] text-slate-400">{label}</dt>
      <dd className="mt-1 text-lg font-semibold tabular-nums text-slate-100">{value}</dd>
      {sub && <dd className="text-[11px] text-slate-500">{sub}</dd>}
    </div>
  );
}

function CoverageCard({ stats }) {
  const { companies: c, feed: f, requests: r } = stats;
  return (
    <CollapsibleCard title="News coverage" subtitle={`${c.total} companies with an ESG score · last ${c.days} days`} explain="newsCoverage" reading={coverageReading(stats)}>
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Stat label={<Term k="aboutCompany">News about the company</Term>} value={c.about} sub="companies" />
        <Stat label={<Term k="onlyMentioned" align="right" className="lg:[&>[role=tooltip]]:right-auto lg:[&>[role=tooltip]]:left-0">Only mentioned</Term>} value={c.onlyMentioned} sub="companies" />
        <Stat label="No relevant news" value={c.none.length} sub="companies" />
        <Stat label="Articles collected" value={formatNumber(stats.articles, 0)} sub="in total" />
        <Stat label={<Term k="feedCoverage">Feed coverage</Term>} value={pct(f.share)}
          sub={f.share == null ? 'starts with the next collection' : `${formatNumber(f.received, 0)} of ${formatNumber(f.listed, 0)} articles, last ${f.days} days`} />
        <Stat label={<Term k="apiRequests" align="right">Requests today</Term>} value={r ? `${r.used} of ${r.limit}` : '—'}
          sub={r ? `${r.remaining} left · ${r.retries} ${r.retries === 1 ? 'retry' : 'retries'}` : 'none recorded yet'} />
      </dl>
      {c.none.length > 0 && (
        <details className="mt-3">
          <summary className="cursor-pointer select-none text-xs text-sky-300 hover:text-sky-200">Companies with no relevant news ({c.none.length})</summary>
          <p className="mt-2 text-[11px] leading-relaxed text-slate-400">{c.none.join(', ')}</p>
        </details>
      )}
    </CollapsibleCard>
  );
}

function MixCard({ mix }) {
  const parts = ['positive', 'neutral', 'negative'].map((k) => ({ k, n: mix?.[k] ?? 0 }));
  const color = { positive: chartColors.gain, neutral: chartColors.neutralBand, negative: chartColors.loss };
  return (
    <Card>
      <CardHeader title="Last 7 days" subtitle={mix?.since ? `Headlines since ${formatDateIST(mix.since)}` : ''} explain="newsMix" reading={mixReading(mix)} />
      {mix?.total ? (
        <>
          <div className="flex h-3 w-full gap-[2px] overflow-hidden rounded-full" role="img" aria-label={mixReading(mix)}>
            {parts.filter((p) => p.n).map((p) => <div key={p.k} style={{ flexGrow: p.n, background: color[p.k] }} />)}
          </div>
          <ul className="mt-2 flex flex-wrap gap-x-4 text-[11px] text-slate-400">
            {parts.map((p) => (
              <li key={p.k} className="flex items-center gap-1.5">
                <span className="inline-block size-2 rounded-full" style={{ background: color[p.k] }} aria-hidden />
                {SENTIMENT[p.k].label}: <span className="tabular-nums text-slate-200">{p.n}</span>
              </li>
            ))}
          </ul>
        </>
      ) : <EmptyState title="No headlines in the last 7 days" />}
    </Card>
  );
}

function DayTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const d = payload[0].payload;
  return (
    <div className="rounded-lg border border-white/10 bg-ink-950 px-3 py-2 text-xs shadow-lg">
      <p className="font-semibold text-slate-100">{formatDateIST(`${d.date}T12:00:00Z`)}</p>
      <p className="text-slate-300">{d.newsCount} headline{d.newsCount === 1 ? '' : 's'} · mood {moodText(d.newsMean)}</p>
    </div>
  );
}

function CompanyDetail({ symbol, onClose }) {
  const res = useAsync(() => newsService.company(symbol), [symbol]);
  const d = res.data?.data;
  return (
    <Card>
      <CardHeader title={d?.name ? `${d.name} (${symbol})` : symbol} subtitle={d?.sector ?? ''} explain="newsCompany" reading={d ? mixReading(d.mix) : null}
        action={<button type="button" onClick={onClose} className="text-xs text-sky-300 hover:text-sky-200">Close</button>} />
      {res.loading && <LoadingState label="Loading headlines…" />}
      {res.error && <ErrorState message={res.error.message} onRetry={res.reload} />}
      {d && (
        <>
          {d.daily.length > 0 && (
            <div className="h-40" role="img" aria-label={`Daily news mood for ${symbol}`}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={d.daily} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
                  <XAxis dataKey="date" tick={{ fill: chartColors.textMuted, fontSize: 10 }} axisLine={false} tickLine={false} minTickGap={40}
                    tickFormatter={(v) => formatDateIST(`${v}T12:00:00Z`)} />
                  <YAxis domain={[-1, 1]} ticks={[-1, 0, 1]} width={28} tick={{ fill: chartColors.textMuted, fontSize: 10 }} axisLine={false} tickLine={false} />
                  <ReferenceLine y={0} stroke={chartColors.reference} />
                  <Tooltip content={<DayTooltip />} cursor={{ fill: 'rgba(255,255,255,0.03)' }} />
                  <Bar dataKey="newsMean" radius={2} isAnimationActive={false}>
                    {d.daily.map((r) => <Cell key={r.date} fill={moodColor(r.newsMean)} />)}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
          {d.articles.length === 0 ? <EmptyState title="No headlines found for this company" /> : <Headlines rows={d.articles} showCompany={false} />}
          {d.mentions?.length > 0 && (
            <details className="mt-3">
              <summary className="cursor-pointer select-none text-xs text-sky-300 hover:text-sky-200">Only mentioned in {d.mentions.length} other article{d.mentions.length === 1 ? '' : 's'} (not counted in the mood)</summary>
              <Headlines rows={d.mentions} showCompany={false} />
            </details>
          )}
          <p className="mt-3 text-[11px]"><Link to={`/stocks/${encodeURIComponent(symbol)}`} className="text-sky-300 hover:text-sky-200">See its share price and details →</Link></p>
        </>
      )}
    </Card>
  );
}

function Headlines({ rows, showCompany = true }) {
  return (
    <ul className="mt-2 divide-y divide-white/5">
      {rows.map((a) => (
        <li key={`${a.symbol}-${a.url}`} className="flex flex-wrap items-start gap-x-3 gap-y-1 py-2">
          <div className="w-28 shrink-0">{a.relation === 'mentioned' ? <Badge>Only mentioned</Badge> : <SentimentBadge s={a.sentiment} />}</div>
          <div className="min-w-0 flex-1">
            <a href={a.url} target="_blank" rel="noreferrer" className="text-sm text-slate-100 hover:text-sky-200">{a.title}</a>
            <p className="text-[11px] text-slate-500">
              {showCompany && <span className="text-slate-300">{a.symbol}</span>}{showCompany && ' · '}
              {a.domain} · {a.timestampKind === 'first_seen' ? 'first seen' : 'published'} {formatDateTimeIST(a.seenAt)} IST
              {a.mode === 'backfill' && <span className="ml-1.5 rounded bg-white/5 px-1.5 py-0.5 text-[10px] text-slate-300">Historical</span>}
            </p>
            {linkReason(a) && <p className="text-[11px] text-slate-500">{linkReason(a)}</p>}
          </div>
        </li>
      ))}
    </ul>
  );
}

function CompaniesCard({ rows, onOpen }) {
  return (
    <Card>
      <CardHeader title="Most covered companies" subtitle="Last 30 days" explain="newsCompanies" />
      {rows.length === 0 ? <EmptyState title="No headlines in the last 30 days" /> : (
        <div className="-mx-5 overflow-x-auto">
          <table className="w-full min-w-[520px] text-sm">
            <caption className="sr-only">Companies with the most headlines in the last 30 days</caption>
            <thead>
              <tr className="text-left text-[11px] uppercase tracking-wide text-slate-500">
                <th className="px-5 py-2 font-medium">Company</th>
                <th className="px-3 py-2 text-right font-medium">Headlines</th>
                <th className="px-3 py-2 text-right font-medium">Good</th>
                <th className="px-3 py-2 text-right font-medium">Bad</th>
                <th className="px-5 py-2 text-right font-medium"><Term k="sentiment" align="right">Average mood</Term></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {rows.map((c) => (
                <tr key={c.symbol} className="cursor-pointer hover:bg-white/[0.03]" onClick={() => onOpen(c.symbol)}>
                  <td className="px-5 py-2">
                    <button type="button" className="font-medium text-slate-100 hover:text-sky-200" onClick={(e) => { e.stopPropagation(); onOpen(c.symbol); }}>{c.symbol}</button>
                    <p className="max-w-[16rem] truncate text-[11px] text-slate-500">{c.name ?? ''}</p>
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums text-slate-200">{c.articles}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-slate-200">{c.positive}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-slate-200">{c.negative}</td>
                  <td className="px-5 py-2 text-right tabular-nums text-slate-300">{moodText(c.meanScore)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

function LatestCard({ initial, symbols }) {
  const [filter, setFilter] = useState({ symbol: '', sentiment: '', relation: 'about' });
  const mentioned = filter.relation === 'mentioned';
  const active = filter.symbol || filter.sentiment || mentioned;
  const res = useAsync(() => (active ? newsService.overview({ ...(filter.symbol ? { symbol: filter.symbol } : {}), ...(filter.sentiment ? { sentiment: filter.sentiment } : {}), ...(mentioned ? { relation: 'mentioned' } : {}) })
    : Promise.resolve(null)), [filter.symbol, filter.sentiment, filter.relation]);
  const rows = active ? res.data?.data?.latest ?? [] : initial;
  const sel = 'rounded-lg border border-white/10 bg-ink-900 px-2 py-1 text-xs text-slate-200';
  return (
    <Card>
      <CardHeader title="Latest headlines" subtitle="Newest first; each links to the original article" explain="newsLatest"
        action={(
          <div className="flex flex-wrap justify-end gap-2">
            <select aria-label="Filter by link" value={filter.relation} onChange={(e) => setFilter({ ...filter, relation: e.target.value, sentiment: '' })} className={sel}>
              <option value="about">About the company</option>
              <option value="mentioned">Only mentioned</option>
            </select>
            <select aria-label="Filter by company" value={filter.symbol} onChange={(e) => setFilter({ ...filter, symbol: e.target.value })} className={sel}>
              <option value="">All companies</option>
              {symbols.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
            <select aria-label="Filter by mood" disabled={mentioned} value={filter.sentiment} onChange={(e) => setFilter({ ...filter, sentiment: e.target.value })} className={sel}>
              <option value="">Any mood</option>
              {Object.entries(SENTIMENT).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
          </div>
        )} />
      {active && res.loading && <LoadingState label="Filtering…" />}
      {active && res.error && <ErrorState message={res.error.message} onRetry={res.reload} />}
      {rows.length ? <Headlines rows={rows} /> : (!res.loading && <EmptyState title="No matching headlines" />)}
    </Card>
  );
}

const SPLITS = [['test', 'Indian headlines (test)'], ['twitter', 'Tweets'], ['phrasebank', 'PhraseBank']];

function ModelsCard() {
  const res = useAsync(() => newsService.models(), []);
  const d = res.data?.data;
  return (
    <CollapsibleCard title="How the models were tested" subtitle="Four ways of reading headlines, scored on headlines they never saw" explain="newsModels">
      {res.loading && <LoadingState label="Loading model results…" />}
      {res.error && <ErrorState message={res.error.message} onRetry={res.reload} />}
      {res.data && !d && <EmptyState title="Models not trained yet" description="Run the Module 6 training in the ML service." />}
      {d && (
        <>
          <div className="-mx-5 overflow-x-auto">
            <table className="w-full min-w-[600px] text-sm">
              <caption className="sr-only">News sentiment model comparison</caption>
              <thead>
                <tr className="text-left text-[11px] uppercase tracking-wide text-slate-500">
                  <th className="px-5 py-1.5 font-medium">Model</th>
                  {SPLITS.map(([k, l], i) => (
                    <th key={k} className={`py-1.5 text-right font-medium ${i === SPLITS.length - 1 ? 'px-5' : 'px-3'}`}>
                      <Term k={i === 0 ? 'macroF1' : 'outOfDomain'} align="right">{i === 0 ? `Macro-F1: ${l}` : l}</Term>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {d.models.map((m) => (
                  <tr key={m.model}>
                    <td className="px-5 py-2 text-slate-100">
                      {m.label}
                      {m.selected && <span className="ml-1.5 rounded bg-brand-500/15 px-1.5 py-0.5 text-[10px] text-brand-300">chosen</span>}
                    </td>
                    {SPLITS.map(([k], i) => {
                      const r = m.results?.[k];
                      const seeds = r?.macroF1Seeds;
                      return (
                        <td key={k} className={`py-2 text-right tabular-nums text-slate-200 ${i === SPLITS.length - 1 ? 'px-5' : 'px-3'}`}>
                          {score3(r?.macroF1)}
                          {seeds?.values?.length > 1 && <span className="block text-[10px] text-slate-500">{seeds.values.length} runs: {score3(seeds.mean)} ± {score3(seeds.sd)}</span>}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-[11px] text-slate-500">
            <span className="block">Tap or hover a name to see what it means:</span>{/* own line: keeps the popups inside a phone screen */}
            <Term k="vader">VADER</Term> · <Term k="tfidf">TF-IDF</Term> · <Term k="finbert">FinBERT</Term>
          </p>
          {d.significance && (
            <p className="mt-2 text-[11px] text-slate-500">
              <Term k="mcnemar">Significance</Term> on the Indian test headlines, chosen model vs each other:{' '}
              {Object.entries(d.significance).map(([k, p]) => `${k.split('_vs_')[1].replaceAll('_', ' ')} ${pText(p)}`).join(' · ')}
            </p>
          )}
          {d.notes?.map((n) => <p key={n} className="mt-1 text-[11px] text-amber-300/90">{n}</p>)}
        </>
      )}
    </CollapsibleCard>
  );
}

export default function NewsPage() {
  const res = useAsync(() => newsService.overview(), []);
  const [open, setOpen] = useState(null);
  const d = res.data?.data;
  const symbols = [...new Set([...(d?.companies30 ?? []), ...(d?.latest ?? [])].map((c) => c.symbol))].sort();
  const stored = d ? d.coverage.articles + (d.coverage.mentioned ?? 0) : 0;
  return (
    <div className="space-y-6">
      <PageIntro page="news" title="News" />
      <AllNewsCard />
      <h2 className="pt-2 text-base font-semibold text-slate-100">News about the companies ECONEX scores</h2>
      {res.loading && <LoadingState label="Loading company news…" />}
      {res.error && <ErrorState message={res.error.message} onRetry={res.reload} />}
      {d && !stored && (
        <Card><EmptyState title="No company news yet" description="Headlines that name one of these companies appear here." /></Card>
      )}
      {d && stored > 0 && (
        <>
          <LiveCard run={d.collection} coverage={d.coverage} />
          {d.stats?.companies.total > 0 && <CoverageCard stats={d.stats} />}
          <MixCard mix={d.last7} />
          {open && <CompanyDetail symbol={open} onClose={() => setOpen(null)} />}
          <CompaniesCard rows={d.companies30} onOpen={(s) => { setOpen(s); window.scrollTo?.({ top: 0, behavior: 'smooth' }); }} />
          <LatestCard initial={d.latest} symbols={symbols} />
        </>
      )}
      <ReadHeadline />
      <ModelsCard />
      <Card>
        <NewsCredit sources={d?.sources} />
        {d?.coverage?.articles > 0 && (
          <DataFooter source={`${formatNumber(d.coverage.articles, 0)} verified headline${d.coverage.articles === 1 ? '' : 's'} about ${d.coverage.companies} ${d.coverage.companies === 1 ? 'company' : 'companies'}`}
            asOf={d.coverage.to} asOfLabel="Newest headline" note={`collected from ${formatDateIST(d.coverage.from)}`} />
        )}
      </Card>
    </div>
  );
}
