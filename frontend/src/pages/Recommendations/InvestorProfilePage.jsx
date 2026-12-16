import { Check, ChevronDown, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { ErrorState, LoadingState } from '../../components/feedback/States.jsx';
import Explain from '../../components/help/Explain.jsx';
import PageIntro from '../../components/help/PageIntro.jsx';
import Term from '../../components/help/Term.jsx';
import Badge from '../../components/ui/Badge.jsx';
import Button from '../../components/ui/Button.jsx';
import { Card, CardHeader } from '../../components/ui/Card.jsx';
import { Disclosure } from '../../components/ui/CollapsibleCard.jsx';
import { answerLabel, EMPTY_PROFILE, QUESTION_GROUPS, QUESTIONS } from '../../content/investorQuestions.js';
import { LEVELS, riskReading } from '../../content/recoReadings.js';
import { useAsync } from '../../hooks/useAsync.js';
import { investorService } from '../../services/reco.service.js';
import { cn } from '../../utils/cn.js';

const field = 'w-full rounded-lg border bg-ink-900 px-3 py-2.5 text-sm text-slate-100';

function Question({ q, value, missing, onChange }) {
  const id = `q-${q.key}`;
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm text-slate-200">{q.label}</label>
      <select id={id} value={value ?? ''} aria-invalid={missing} onChange={(e) => onChange({ [q.key]: e.target.value })}
        className={cn(field, missing ? 'border-loss/60' : 'border-white/10', !value && 'text-slate-400')}>
        <option value="" disabled>Choose…</option>
        {q.options.map(([v, label, hint]) => <option key={v} value={v}>{hint ? `${label}: ${hint}` : label}</option>)}
      </select>
      {missing && <p role="alert" className="mt-1 text-xs text-loss">Please choose an answer</p>}
    </div>
  );
}

/** One dropdown to add a business type, and a removable tag for each one chosen. */
function SectorPicker({ id, label, tone, chosen, free, onChange }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm text-slate-200">{label}</label>
      <select id={id} value="" onChange={(e) => onChange([...chosen, e.target.value])} className={cn(field, 'border-white/10 text-slate-400')}>
        <option value="">{chosen.length ? 'Add another…' : 'No preference'}</option>
        {free.map((s) => <option key={s} value={s}>{s}</option>)}
      </select>
      {chosen.length > 0 && (
        <ul className="mt-2 flex flex-wrap gap-1.5">
          {chosen.map((s) => (
            <li key={s}>
              <Badge tone={tone}>
                {s}
                <button type="button" aria-label={`Remove ${s}`} onClick={() => onChange(chosen.filter((x) => x !== s))} className="-mr-1 rounded-full p-0.5 hover:bg-white/10"><X className="size-3" aria-hidden /></button>
              </Badge>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Optional({ sectors, form, change, amountBad, tried }) {
  const { preferredSectors: liked, avoidedSectors: avoided } = form;
  const free = sectors.filter((s) => !liked.includes(s) && !avoided.includes(s));
  return (
    <>
      <div>
        <label htmlFor="q-amount" className="mb-1 block text-sm text-slate-200">About how much would you invest at first? (₹)</label>
        <input id="q-amount" type="number" min="100" inputMode="numeric" value={form.amount ?? ''} placeholder="e.g. 25000" aria-invalid={amountBad}
          onChange={(e) => change({ amount: e.target.value === '' ? null : Number(e.target.value) })}
          className={cn(field, 'border-white/10 placeholder:text-slate-500')} />
        {tried && amountBad && <p role="alert" className="mt-1 text-xs text-loss">Enter at least ₹100, or leave it empty</p>}
      </div>
      <SectorPicker id="sectors-like" label="Business types you prefer" tone="success" chosen={liked} free={free} onChange={(v) => change({ preferredSectors: v })} />
      <SectorPicker id="sectors-avoid" label="Business types to avoid" tone="danger" chosen={avoided} free={free} onChange={(v) => change({ avoidedSectors: v })} />
    </>
  );
}

/** One step of the form. Closed steps stay in the page (hidden), so no answer is lost. */
function Step({ n, title, status, done, open, onToggle, explain, children, onNext }) {
  return (
    <div className="border-b border-white/5 last:border-0">
      <h2>
        <button type="button" aria-expanded={open} aria-controls={`step-${n}`} onClick={onToggle} className="flex w-full items-center gap-3 py-4 text-left">
          <span className={cn('grid size-7 shrink-0 place-items-center rounded-full text-xs', done ? 'bg-brand-500/20 text-brand-300' : 'bg-white/5 text-slate-300')}>
            {done ? <Check className="size-4" aria-hidden /> : n}
          </span>
          <span className="min-w-0 flex-1 text-sm font-semibold text-slate-100">{title}</span>
          <span className="shrink-0 text-xs text-slate-400">{status}</span>
          <ChevronDown className={cn('size-4 shrink-0 text-slate-400 transition-transform', open && 'rotate-180')} aria-hidden />
        </button>
      </h2>
      <div id={`step-${n}`} hidden={!open} className="pb-5 sm:pl-10">
        <Explain id={explain} />
        <div className="grid gap-4 sm:grid-cols-2">{children}</div>
        {onNext && <Button type="button" variant="secondary" onClick={onNext} className="mt-4 py-2">Next</Button>}
      </div>
    </div>
  );
}

function RiskPart({ title, term, part }) {
  return (
    <div className="rounded-xl border border-white/5 bg-ink-900/60 p-3">
      <p className="text-xs text-slate-400"><Term k={term}>{title}</Term> <span className="font-semibold tabular-nums text-slate-100">{part.score} / 100</span></p>
      <ul className="mt-2 space-y-1 text-[11px] text-slate-400">
        {part.answers.map((a) => (
          <li key={a.question} className="flex justify-between gap-3">
            <span>{QUESTIONS[a.question].label} <span className="text-slate-200">{answerLabel(a.question, a.answer)}</span></span>
            <span className="shrink-0 tabular-nums">{a.points} of {a.max}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function RiskCard({ risk }) {
  const l = LEVELS[risk.level];
  return (
    <Card data-testid="risk-result">
      <CardHeader title="Your risk level" explain="riskLevel" action={<Badge tone={l.tone}>{l.label}</Badge>} />
      <p className="text-sm text-slate-300">{l.text}</p>
      {risk.decidedBy === 'horizon' && (
        <p className="mt-2 text-xs text-amber-200">Shares can fall a lot within 3 years. Money you need that soon may not belong in shares at all.</p>
      )}
      <Link to="/recommendations" className="mt-4 inline-block rounded-lg bg-brand-500 px-4 py-2.5 text-sm font-semibold text-ink-950 hover:bg-brand-400">See companies that match</Link>
      <Disclosure title="Why this level?" className="mt-4 border-t border-white/5 pt-4">
        <p className="mb-3 text-xs text-slate-300">{riskReading(risk)}</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <RiskPart title="Risk you can take" term="riskCapacity" part={risk.capacity} />
          <RiskPart title="Risk you want to take" term="riskWillingness" part={risk.willingness} />
        </div>
      </Disclosure>
    </Card>
  );
}

const IDLE = { saving: false, saved: false, error: null, tried: false };
const OPTIONAL = QUESTION_GROUPS.length; // index of the last step: amount and business types

export default function InvestorProfilePage() {
  const res = useAsync(() => investorService.get(), []);
  const [form, setForm] = useState(EMPTY_PROFILE);
  const [risk, setRisk] = useState(null);
  const [status, setStatus] = useState(IDLE);
  const [step, setStep] = useState(0); // the open step; null = all closed
  const top = useRef(null);
  useEffect(() => {
    if (res.data?.data.profile) {
      setForm({ ...EMPTY_PROFILE, ...res.data.data.profile });
      setRisk(res.data.data.risk);
      setStep(null); // answers exist: show the result first
    }
  }, [res.data]);

  const change = (patch) => {
    setForm((f) => ({ ...f, ...patch }));
    setStatus((s) => ({ ...s, saved: false, error: null }));
  };
  const unanswered = Object.keys(QUESTIONS).filter((k) => !form[k]);
  const amountBad = form.amount != null && !(form.amount >= 100 && form.amount <= 1e10);
  const extras = form.preferredSectors.length + form.avoidedSectors.length + (form.amount != null ? 1 : 0);

  async function save(e) {
    e.preventDefault();
    if (unanswered.length || amountBad) {
      const error = unanswered.length ? `${unanswered.length} question${unanswered.length === 1 ? ' has' : 's have'} no answer yet.` : 'Check the amount.';
      setStatus({ ...IDLE, error, tried: true });
      setStep(unanswered.length ? QUESTION_GROUPS.findIndex((g) => g.questions.some((q) => q.key === unanswered[0])) : OPTIONAL);
      setTimeout(() => document.getElementById(`q-${unanswered[0] ?? 'amount'}`)?.focus(), 0); // after the step has opened
      return;
    }
    setStatus({ ...IDLE, saving: true });
    try {
      const r = await investorService.save(form);
      setRisk(r.data.risk);
      setStatus({ ...IDLE, saved: true });
      setStep(null);
      top.current?.scrollIntoView?.({ behavior: 'smooth' });
    } catch (err) {
      setStatus({ ...IDLE, error: err.message });
    }
  }

  async function remove() {
    try {
      await investorService.remove();
      setForm(EMPTY_PROFILE);
      setRisk(null);
      setStatus(IDLE);
      setStep(0);
    } catch (err) {
      setStatus({ ...IDLE, error: err.message });
    }
  }

  const toggle = (i) => setStep(step === i ? null : i);
  return (
    <div className="space-y-6">
      <PageIntro page="investorProfile" title="Investor profile" />
      {res.loading && <LoadingState label="Loading your profile…" />}
      {res.error && <ErrorState message={res.error.message} onRetry={res.reload} />}
      {res.data && (
        <>
          <div ref={top} className="scroll-mt-20">{risk && <RiskCard risk={risk} />}</div>
          <form onSubmit={save} noValidate>
            <Card className="py-1">
              {QUESTION_GROUPS.map((g, i) => {
                const n = g.questions.filter((q) => form[q.key]).length;
                return (
                  <Step key={g.title} n={i + 1} title={g.title} explain={g.explain} done={n === g.questions.length} open={step === i} onToggle={() => toggle(i)}
                    status={`${n} of ${g.questions.length} answered`} onNext={() => setStep(i + 1)}>
                    {g.questions.map((q) => <Question key={q.key} q={q} value={form[q.key]} missing={status.tried && !form[q.key]} onChange={change} />)}
                  </Step>
                );
              })}
              <Step n={OPTIONAL + 1} title="Amount and business types" explain="profileSectors" done={extras > 0 && !amountBad} open={step === OPTIONAL} onToggle={() => toggle(OPTIONAL)} status="Optional">
                <Optional sectors={res.data.data.sectors} form={form} change={change} amountBad={amountBad} tried={status.tried} />
              </Step>
            </Card>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <Button type="submit" loading={status.saving}>Save my profile</Button>
              {risk && <Button variant="ghost" onClick={remove} type="button">Delete my profile</Button>}
              {status.saved && <span role="status" className="text-sm text-brand-300">Saved</span>}
              {status.error && <span role="alert" className="text-sm text-loss">{status.error}</span>}
            </div>
          </form>
        </>
      )}
    </div>
  );
}
