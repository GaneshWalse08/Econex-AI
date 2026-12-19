import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import DataFooter from '../../components/feedback/DataFooter.jsx';
import { EmptyState, ErrorState, LoadingState } from '../../components/feedback/States.jsx';
import PageIntro from '../../components/help/PageIntro.jsx';
import Term from '../../components/help/Term.jsx';
import Badge from '../../components/ui/Badge.jsx';
import { Card, CardHeader } from '../../components/ui/Card.jsx';
import CollapsibleCard from '../../components/ui/CollapsibleCard.jsx';
import {
  amount, companyReading, pct, primaryScore, pText, SIGNAL_LABEL, VERDICT,
} from '../../content/mlReadings.js';
import { useAsync } from '../../hooks/useAsync.js';
import { greenwashingService } from '../../services/ml.service.js';
import { cn } from '../../utils/cn.js';
import { formatNumber } from '../../utils/format.js';

const MODEL_TERM = { logistic_regression: 'tfidf', svm: 'tfidf', distilbert: 'distilbert', bm25: 'bm25', sentence_transformer: 'sentenceEmbedding', keyword: 'baselineModel' };

function Signals({ spec }) {
  return (
    <div className="flex flex-wrap items-center gap-1">
      {spec.vague
        ? <Badge tone="warning">vague: no number, year, baseline or check</Badge>
        : Object.entries(spec.signals).filter(([, v]) => v).map(([k]) => <Badge key={k} tone="success">{SIGNAL_LABEL[k]}</Badge>)}
    </div>
  );
}

function Check({ c }) {
  const v = VERDICT[c.verdict] ?? VERDICT.no_data;
  return (
    <li className="rounded-lg bg-white/[0.03] px-3 py-2 text-[11px]">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium text-slate-200">{c.label}</span>
        <Badge tone={v.tone}>{v.label}</Badge>
      </div>
      {(c.previous != null || c.current != null) && (
        <p className="mt-1 tabular-nums text-slate-400">Previous year {amount(c.previous, c.unit === '%' ? '' : c.unit)}{c.unit === '%' ? '%' : ''} → this year {amount(c.current, c.unit === '%' ? '' : c.unit)}{c.unit === '%' ? '%' : ''}{c.fiscalYear ? ` (${c.fiscalYear})` : ''}</p>
      )}
      <p className="mt-0.5 text-slate-500">{c.note}</p>
    </li>
  );
}

function ClaimItem({ c }) {
  return (
    <li className="rounded-xl border border-white/5 bg-ink-900/60 p-3">
      <p className="text-sm leading-relaxed text-slate-100">“{c.text}”</p>
      {c.section && <p className="mt-1 text-[11px] text-slate-500">Report section: {c.section}</p>}
      <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
        <span><Term k="environmentalClaim">Claim</Term> likelihood {pct(c.claimProb)}</span>
        {c.gwProb != null && <span>· <Term k="greenwashing">Greenwashing-style wording</Term> {pct(c.gwProb)}</span>}
      </div>
      <div className="mt-2"><Signals spec={c.specificity} /></div>
      {c.reviewReasons?.length > 0 && (
        <p className={cn('mt-2 text-[11px]', c.toReview ? 'text-amber-300' : 'text-slate-400')}>
          {c.toReview ? 'Worth a closer look' : 'Signal'}: {c.reviewReasons.join('; ')}.
        </p>
      )}
      {c.checks?.length > 0 && <ul className="mt-2 space-y-1.5">{c.checks.map((k) => <Check key={k.metric} c={k} />)}</ul>}
      {c.evidence?.length > 0 && (
        <details className="mt-2 text-[11px]">
          <summary className="cursor-pointer select-none text-sky-300 hover:text-sky-200">Related passages from the same report ({c.evidence.length})</summary>
          <ul className="mt-1.5 space-y-1.5">
            {c.evidence.map((e) => (
              <li key={e.text} className="border-l-2 border-white/10 pl-2 text-slate-400">
                {e.text}{e.text.length >= 600 ? '…' : ''}
                {e.section && <span className="block text-[10px] text-slate-500">{e.section}</span>}
              </li>
            ))}
          </ul>
        </details>
      )}
    </li>
  );
}

function CheckBox({ symbols }) {
  const [text, setText] = useState('');
  const [symbol, setSymbol] = useState('');
  const [state, setState] = useState({ loading: false, error: null, data: null });
  const valid = text.trim().length >= 10 && text.length <= 3000;
  async function run(e) {
    e.preventDefault();
    if (!valid) return;
    setState({ loading: true, error: null, data: null });
    try {
      const res = await greenwashingService.check(text.trim(), symbol || undefined);
      setState({ loading: false, error: null, data: res.data });
    } catch (err) {
      setState({ loading: false, error: err, data: null });
    }
  }
  const d = state.data;
  return (
    <Card>
      <CardHeader title="Check a claim" subtitle="Paste up to 20 sentences, ideally from an annual or BRSR report (the models were trained on report-style text)" explain="gwCheck" />
      <form onSubmit={run} className="space-y-2">
        <label htmlFor="gw-text" className="sr-only">Text to check</label>
        <textarea id="gw-text" value={text} onChange={(e) => setText(e.target.value)} rows={3} maxLength={3000}
          placeholder="e.g. We reduced our Scope 1 and 2 emissions by 18% compared with FY22."
          className="w-full rounded-lg border border-white/10 bg-ink-900 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500" />
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="gw-symbol" className="text-xs text-slate-400">Compare with a company’s reported figures (optional)</label>
          <select id="gw-symbol" value={symbol} onChange={(e) => setSymbol(e.target.value)}
            className="rounded-lg border border-white/10 bg-ink-900 px-2 py-1 text-xs text-slate-200">
            <option value="">No company</option>
            {symbols.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <button type="submit" disabled={!valid || state.loading}
            className="ml-auto rounded-lg bg-sky-500/20 px-3 py-1.5 text-xs font-medium text-sky-200 hover:bg-sky-500/30 disabled:opacity-40">
            {state.loading ? 'Checking… (can take up to a minute)' : 'Check'}
          </button>
        </div>
      </form>
      {state.error && <div className="mt-3"><ErrorState message={state.error.message} /></div>}
      {d && (
        <div className="mt-4 space-y-2" data-testid="gw-check-result">
          {d.sentences.length === 0 && <EmptyState title="No sentences found" />}
          <ul className="space-y-2">
            {d.sentences.map((s) => (
              s.isClaim ? <ClaimItem key={s.text} c={s} /> : (
                <li key={s.text} className="rounded-xl border border-white/5 px-3 py-2 text-xs text-slate-400">
                  “{s.text}” <span className="text-slate-500">· not read as an environmental claim ({pct(s.claimProb)})</span>
                </li>
              )
            ))}
          </ul>
          {d.truncated && <p className="text-[11px] text-amber-300">Only the first 20 sentences were checked.</p>}
          <p className="text-[11px] text-slate-500">Models: claim detection {d.models?.claim ?? '—'}, wording {d.models?.greenwashing ?? '—'}, passage search {d.models?.retriever ?? '—'}.{d.models?.small && ' This public website answers with the smaller tested models; the company reports were read by the larger ones.'}</p>
        </div>
      )}
    </Card>
  );
}

const FIRST_CLAIMS = 10;

function CompanyDetail({ symbol, onClose }) {
  const res = useAsync(() => greenwashingService.company(symbol), [symbol]);
  const [all, setAll] = useState(false);
  const d = res.data?.data;
  return (
    <Card>
      <CardHeader title={d?.name ? `${d.name} (${symbol})` : symbol} subtitle={d ? `${d.fiscalYear ?? ''} BRSR report · ${d.sector ?? ''}` : ''} explain="gwClaims"
        reading={d ? companyReading(d.summary) : null}
        action={<button type="button" onClick={onClose} className="text-xs text-sky-300 hover:text-sky-200">Close</button>} />
      {res.loading && <LoadingState label="Loading claims…" />}
      {res.error && <ErrorState message={res.error.message} onRetry={res.reload} />}
      {d && (
        <>
          {d.claims.length === 0 ? <EmptyState title="No environmental claims found" /> : (
            <>
              <p className="mb-2 text-[11px] text-slate-500">Claims most worth a closer look come first.</p>
              <ul className="space-y-2">{(all ? d.claims : d.claims.slice(0, FIRST_CLAIMS)).map((c) => <ClaimItem key={c.text} c={c} />)}</ul>
              {d.claims.length > FIRST_CLAIMS && (
                <button type="button" onClick={() => setAll(!all)} className="mt-3 text-xs text-sky-300 hover:text-sky-200">
                  {all ? `Show only the first ${FIRST_CLAIMS}` : `Show all ${d.claims.length} claims`}
                </button>
              )}
            </>
          )}
          {d.summary.claims > d.claimsStored && <p className="mt-2 text-[11px] text-slate-500">Showing the {d.claimsStored} claims most worth reviewing out of {d.summary.claims}.</p>}
          <p className="mt-3 text-[11px]"><Link to={`/stocks/${encodeURIComponent(symbol)}#esg`} className="text-sky-300 hover:text-sky-200">See its ESG score and reported figures →</Link></p>
        </>
      )}
    </Card>
  );
}

function CompaniesCard({ companies, onOpen }) {
  const [q, setQ] = useState('');
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s ? companies.filter((c) => c.symbol.toLowerCase().includes(s) || (c.name ?? '').toLowerCase().includes(s)) : companies;
  }, [companies, q]);
  return (
    <Card>
      <CardHeader title="Companies" subtitle={`${companies.length} BRSR reports scanned`} explain="gwCompanies"
        action={<input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search company" aria-label="Search companies"
          className="w-40 rounded-lg border border-white/10 bg-ink-900 px-2.5 py-1 text-xs text-slate-200 placeholder:text-slate-500" />} />
      {shown.length === 0 ? <EmptyState title="No matching company" /> : (
        <div className="-mx-5 max-h-[28rem] overflow-auto">
          <table className="w-full min-w-[640px] text-sm">
            <caption className="sr-only">Environmental claims per company</caption>
            <thead className="sticky top-0 bg-ink-800">
              <tr className="text-left text-[11px] uppercase tracking-wide text-slate-500">
                <th className="px-5 py-2 font-medium">Company</th>
                <th className="px-3 py-2 text-right font-medium">Claims</th>
                <th className="px-3 py-2 text-right font-medium"><Term k="specificClaim" align="right">Specific</Term></th>
                <th className="px-3 py-2 text-right font-medium">Figures moved the other way</th>
                <th className="px-5 py-2 text-right font-medium">To review</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {shown.map((c) => (
                <tr key={c.symbol} className="cursor-pointer hover:bg-white/[0.03]" onClick={() => onOpen(c.symbol)}>
                  <td className="px-5 py-2">
                    <button type="button" className="font-medium text-slate-100 hover:text-sky-200" onClick={(e) => { e.stopPropagation(); onOpen(c.symbol); }}>{c.symbol}</button>
                    <p className="max-w-[16rem] truncate text-[11px] text-slate-500">{c.name ?? ''}</p>
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums text-slate-200">{c.claims}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-slate-200">{c.claims ? pct(c.specific / c.claims) : '—'}</td>
                  <td className={cn('px-3 py-2 text-right tabular-nums', c.checks?.not_supported ? 'text-loss' : 'text-slate-400')}>{c.checks?.not_supported ?? 0}</td>
                  <td className="px-5 py-2 text-right tabular-nums text-slate-200">{c.toReview}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

function ModelsCard({ tasks }) {
  return (
    <CollapsibleCard title="How the models were tested" subtitle="Each job, models scored on data they never saw" explain="gwModels">
      <div className="space-y-5">
        {tasks.map((t) => (
          <section key={t.task} aria-label={t.label}>
            <h3 className="text-xs font-semibold text-slate-200">{t.label}</h3>
            <p className="mb-2 text-[11px] text-slate-500">{t.evaluation}</p>
            <div className="-mx-5 overflow-x-auto">
              <table className="w-full min-w-[560px] text-sm">
                <caption className="sr-only">{t.label}</caption>
                <thead>
                  <tr className="text-left text-[11px] uppercase tracking-wide text-slate-500">
                    <th className="px-5 py-1.5 font-medium">Model</th>
                    <th className="px-3 py-1.5 text-right font-medium"><Term k={t.task === 'evidence_retrieval' ? 'ndcg' : 'f1'} align="right">{primaryScore(t.task, t.models[0]).label}</Term></th>
                    {t.task === 'claim_detection' && <th className="px-3 py-1.5 text-right font-medium">F1 on tweets (new style)</th>}
                    {t.task !== 'evidence_retrieval' && <th className="px-3 py-1.5 text-right font-medium"><Term k="precision" align="right">Precision</Term></th>}
                    {t.task !== 'evidence_retrieval' && <th className="px-5 py-1.5 text-right font-medium"><Term k="recall" align="right">Recall</Term></th>}
                    {t.task === 'evidence_retrieval' && <th className="px-5 py-1.5 text-right font-medium">Right passage first</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {t.models.map((m) => {
                    const r = m.results ?? {};
                    const split = t.task === 'claim_detection' ? r.test : r.crossValidation;
                    const v = (x) => (typeof x === 'number' ? x : x?.mean);
                    return (
                      <tr key={m.model}>
                        <td className="px-5 py-2 text-slate-100">
                          <Term k={MODEL_TERM[m.model] ?? 'baselineModel'}>{m.label}</Term>
                          {m.selected && <span className="ml-1.5 rounded bg-brand-500/15 px-1.5 py-0.5 text-[10px] text-brand-300">chosen</span>}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums text-slate-200">{formatNumber(primaryScore(t.task, m).value, 3)}</td>
                        {t.task === 'claim_detection' && <td className="px-3 py-2 text-right tabular-nums text-slate-300">{formatNumber(v(r.outOfDomain?.f1), 3)}</td>}
                        {t.task !== 'evidence_retrieval' && <td className="px-3 py-2 text-right tabular-nums text-slate-300">{formatNumber(v(split?.precision), 3)}</td>}
                        {t.task !== 'evidence_retrieval' && <td className="px-5 py-2 text-right tabular-nums text-slate-300">{formatNumber(v(split?.recall), 3)}</td>}
                        {t.task === 'evidence_retrieval' && <td className="px-5 py-2 text-right tabular-nums text-slate-300">{pct(r.all?.hit1)}</td>}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="mt-1.5 text-[11px] text-slate-500">
              {t.significance?.test && <><Term k={t.task === 'evidence_retrieval' ? 'wilcoxon' : 'mcnemar'}>Significance</Term>: {t.significance.test}: </>}
              {t.significance?.pValue != null && pText(t.significance.pValue)}
              {t.significance?.pValues && Object.entries(t.significance.pValues).map(([k, p]) => `${k.replaceAll('_', ' ')} ${pText(typeof p === 'number' ? p : p?.p)}`).join(' · ')}
            </p>
            {t.caveat && <p className="mt-1 text-[11px] text-amber-300">Be careful: {t.caveat}</p>}
          </section>
        ))}
      </div>
    </CollapsibleCard>
  );
}

export default function GreenwashingPage() {
  const res = useAsync(() => greenwashingService.overview(), []);
  const [open, setOpen] = useState(null);
  const d = res.data?.data;
  const symbols = useMemo(() => (d?.companies ?? []).map((c) => c.symbol).sort(), [d]);
  return (
    <div className="space-y-6">
      <PageIntro page="greenwashing" title="Greenwashing analyzer" />
      <p className="rounded-xl border border-amber-400/20 bg-amber-400/[0.05] px-4 py-2.5 text-xs text-amber-200">
        Signals to review, not a verdict. ECONEX never says a company is greenwashing; it points to claims worth reading closely.
      </p>
      {res.loading && <LoadingState label="Loading analysis…" />}
      {res.error && <ErrorState message={res.error.message} onRetry={res.reload} />}
      {d && (
        <>
          <CheckBox symbols={symbols} />
          {open && <CompanyDetail symbol={open} onClose={() => setOpen(null)} />}
          {d.companies.length ? <CompaniesCard companies={d.companies} onOpen={(s) => { setOpen(s); window.scrollTo?.({ top: 0, behavior: 'smooth' }); }} />
            : <Card><EmptyState title="No reports analysed yet" description="Run the Module 5 analysis in the ML service." /></Card>}
          {d.tasks.length > 0 && <ModelsCard tasks={d.tasks} />}
          <Card>
            <DataFooter source="Companies’ own BRSR filings (XBRL) · models trained on ClimateBERT, Green Claims and EmeraldData research datasets"
              asOf={res.data.meta?.analysedAt} asOfLabel="Analysed" />
          </Card>
        </>
      )}
    </div>
  );
}
