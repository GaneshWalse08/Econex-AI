import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { Link } from 'react-router';
import { EmptyState, ErrorState, LoadingState } from '../../components/feedback/States.jsx';
import Explain from '../../components/help/Explain.jsx';
import PageIntro from '../../components/help/PageIntro.jsx';
import Term from '../../components/help/Term.jsx';
import Badge from '../../components/ui/Badge.jsx';
import { Card } from '../../components/ui/Card.jsx';
import CollapsibleCard, { Disclosure } from '../../components/ui/CollapsibleCard.jsx';
import {
  attentionText, CHANGE, elsewhereReading, fileRows, FRESH, freshText, inputRows, JOBS, notUsedReading, overallReading, simpleText, similarReading, STATUS, weakElsewhere,
} from '../../content/modelReadings.js';
import { useAsync } from '../../hooks/useAsync.js';
import { systemService } from '../../services/system.service.js';
import { cn } from '../../utils/cn.js';
import { formatDateIST, formatDateTimeIST, formatNumber } from '../../utils/format.js';

function Overall({ check }) {
  const o = overallReading(check.jobs);
  const s = STATUS[check.status] ?? STATUS.look;
  const Icon = check.status === 'ok' ? CheckCircle2 : AlertTriangle;
  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h2 className="text-lg font-semibold text-white">{o.allGood ? `All ${o.used} models in use beat the simple way` : `${o.good} of ${o.used} models in use beat the simple way`}</h2>
        <Badge tone={s.tone}><Icon className="size-3.5" aria-hidden />{s.label}</Badge>
      </div>
      <p className="mt-2 text-sm leading-relaxed text-slate-300">
        ECONEX uses a model only when it did better than a simple method in a test.{o.dropped > 0 && ` ${o.dropped} others did not, so they are not used.`}
      </p>
      {check.attention.length > 0 && (
        <ul className="mt-3 space-y-1 text-sm text-amber-200">{check.attention.map((a) => <li key={`${a.kind}${a.key}`}>{attentionText(a)}</li>)}</ul>
      )}
      <p className="mt-3 text-xs text-slate-400">{s.text} Last check: {formatDateTimeIST(check.checkedAt)}.</p>
    </Card>
  );
}

function Bar({ label, text, size, ours }) {
  return (
    <div>
      <p className="flex justify-between gap-3 text-xs">
        <span className={ours ? 'font-medium text-slate-100' : 'text-slate-400'}>{label}</span>
        <span className="shrink-0 tabular-nums text-slate-200">{text}</span>
      </p>
      <div className="mt-1 h-2 rounded-full bg-white/5" aria-hidden>
        <div className={cn('h-2 rounded-full', ours ? 'bg-brand-500' : 'bg-slate-500')} style={{ width: `${Math.min(100, Math.max(2, size * 100))}%` }} />
      </div>
    </div>
  );
}

const Row = ({ k, children }) => (
  <div className="flex flex-wrap justify-between gap-x-4 py-1.5"><dt className="text-slate-400">{k}</dt><dd className="min-w-0 break-words text-slate-200">{children}</dd></div>
);

function JobCard({ j, similar }) {
  const job = JOBS[j.key];
  const passed = j.gate === 'passed';
  const measured = typeof j.ours === 'number' && typeof j.simple === 'number';
  const elsewhere = elsewhereReading(j);
  const weak = weakElsewhere(j);
  const today = similarReading(j.key, similar?.[j.key]);
  return (
    <Card>
      <article aria-label={job.title} className="flex h-full flex-col">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-100">{job.title}</h3>
          <Badge tone={passed ? 'success' : 'danger'}>{passed ? 'Beats the simple way' : measured ? 'Did not pass' : 'No test stored'}</Badge>
        </div>
        <p className="mt-1 text-xs leading-relaxed text-slate-400">{job.what}</p>
        {measured && (
          <>
            <div className="mt-4 space-y-2.5">
              <p className="text-[11px] text-slate-400">{job.term ? <Term k={job.term}>{job.measure}</Term> : job.measure}: {job.less ? 'smaller is better' : 'bigger is better'}</p>
              <Bar ours label="ECONEX" text={job.show(j.ours)} size={job.size(j.ours)} />
              <Bar label={simpleText(j)} text={job.show(j.simple)} size={job.size(j.simple)} />
            </div>
            <p className="mt-3 text-xs leading-relaxed text-slate-200">{job.result(j)}</p>
          </>
        )}
        {weak && <p className="mt-2 text-xs leading-relaxed text-amber-200">Weak spot: {elsewhere.charAt(0).toLowerCase() + elsewhere.slice(1)}</p>}
        <Disclosure title="More details" className="mt-auto pt-4">
          <div className="space-y-2 text-xs leading-relaxed text-slate-300">
            <p><span className="font-medium text-slate-100">How it was tested: </span>{job.test}</p>
            {elsewhere && !weak && <p><span className="font-medium text-slate-100">A harder test: </span>{elsewhere}</p>}
            {today && <p><span className="font-medium text-slate-100">Today’s data: </span>{today}</p>}
            <p><span className="text-amber-300">Be careful: </span>{job.careful}</p>
            <dl className="divide-y divide-white/5">
              <Row k="Method">{j.method}</Row>
              <Row k="Tested on">{formatDateIST(j.trainedAt)}</Row>
              {typeof j.n === 'number' && <Row k="Test cases">{formatNumber(j.n, 0)}</Row>}
              <Row k="Version">{j.version}</Row>
              {j.runId && <Row k={<Term k="mlflow">Test record</Term>}><code>{j.runId.slice(0, 8)}</code></Row>}
            </dl>
            <Link to={job.page} className="inline-block text-sky-300 hover:text-sky-200">See it at work →</Link>
          </div>
        </Disclosure>
      </article>
    </Card>
  );
}

function NotUsed({ jobs }) {
  if (!jobs.length) return null;
  return (
    <CollapsibleCard title={`Tested, but not used (${jobs.length})`} subtitle="These did not beat a simple method, so ECONEX does not show their answers" explain="modelsNotUsed">
      <ul className="divide-y divide-white/5">
        {jobs.map((j) => (
          <li key={j.key} className="py-3">
            <h3 className="text-sm font-medium text-slate-100">{JOBS[j.key]?.title ?? j.key}</h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-300">{notUsedReading(j)}</p>
          </li>
        ))}
      </ul>
    </CollapsibleCard>
  );
}

const Check = ({ name, text, ok, bad }) => (
  <li className="flex flex-wrap justify-between gap-x-4 py-2">
    <span className="text-slate-300">{name}</span>
    <span className={ok ? 'text-gain' : bad ? 'text-loss' : 'text-slate-400'}>{text}</span>
  </li>
);
const FRESH_WORD = { fresh: 'fine', late: 'too old' };
const DAY = { ok: ['bg-brand-500', 'fine'], look: ['bg-amber-400', 'needed a look'], problem: ['bg-loss', 'problem'] };
const H = ({ children }) => <h3 className="text-xs font-semibold text-slate-200">{children}</h3>;

function Health({ check, history }) {
  const inputs = inputRows(check.inputs);
  const list = 'mt-1 divide-y divide-white/5 text-xs';
  return (
    <CollapsibleCard title="Health checks" subtitle="Checked once a day: is the data new, and are the models still the tested ones?" explain="modelHealth">
      <div className="space-y-6">
        <section>
          <H>How new is the data?</H>
          <ul className={list}>
            {check.freshness.map((f) => (
              <Check key={f.key} name={FRESH[f.key] ?? f.key} ok={f.status === 'fresh'} bad={f.status === 'late'} text={`${freshText(f)}${FRESH_WORD[f.status] ? ` · ${FRESH_WORD[f.status]}` : ''}`} />
            ))}
          </ul>
        </section>
        <section>
          <H><Term k="modelFingerprint">Are these the tested models?</Term></H>
          <ul className={list}>{fileRows(check.files).map((f) => <Check key={f.key} name={f.label} ok={f.ok} bad={f.bad} text={f.text} />)}</ul>
        </section>
        {inputs.length > 0 && (
          <section>
            <H><Term k="drift">Is today’s data like the test data?</Term></H>
            <p className="mt-1 text-xs leading-relaxed text-slate-400">“Different” does not mean wrong. It means the test tells us less about today. For energy use, the columns compare the companies it learned from with the ones it estimates.</p>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full min-w-[600px] text-xs">
                <caption className="sr-only">Test data compared with today’s data</caption>
                <thead>
                  <tr className="text-left text-[11px] text-slate-500">
                    <th className="py-1 font-medium">What</th>
                    <th className="px-2 py-1 font-medium">In the test</th>
                    <th className="px-2 py-1 font-medium">Now</th>
                    <th className="px-2 py-1 font-medium">Result</th>
                    <th className="py-1 text-right font-medium"><Term k="psi" align="right">PSI</Term></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {inputs.map((i) => (
                    <tr key={i.key}>
                      <td className="py-2 text-slate-200">{i.label}<span className="block text-[11px] text-slate-500">{i.job}</span></td>
                      <td className="px-2 py-2 text-slate-300">{i.then}</td>
                      <td className="px-2 py-2 text-slate-300">{i.now}</td>
                      <td className="px-2 py-2"><Badge tone={CHANGE[i.status]?.tone} className="whitespace-nowrap">{CHANGE[i.status]?.label ?? i.status}</Badge></td>
                      <td className="py-2 text-right tabular-nums text-slate-400">{formatNumber(i.psi, 2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
        {history.length > 1 && (
          <section>
            <H>The last {history.length} checks</H>
            <ul className="mt-2 flex flex-wrap gap-1.5">
              {history.map((h) => {
                const text = `${formatDateIST(h.checkedAt)}: ${DAY[h.status]?.[1] ?? 'unknown'}`;
                return <li key={h.day} title={text} className={cn('size-4 rounded', DAY[h.status]?.[0] ?? 'bg-slate-500')}><span className="sr-only">{text}</span></li>;
              })}
            </ul>
          </section>
        )}
      </div>
    </CollapsibleCard>
  );
}

export default function ModelsPage() {
  const { data, error, loading, reload } = useAsync(() => systemService.modelChecks(), []);
  const check = data?.check;
  const used = check?.jobs.filter((j) => j.inUse) ?? [];
  return (
    <div className="space-y-6">
      <PageIntro page="models" title="Model Evaluation" />
      {loading && <LoadingState />}
      {error && <ErrorState message={error.message} onRetry={reload} />}
      {data && !check && <EmptyState title="Not checked yet" description="The models are checked once a day, in the evening. Come back after the first check." />}
      {check && (
        <>
          <Overall check={check} />
          <section className="space-y-4">
            <h2 className="text-base font-semibold text-white">Models in use</h2>
            <Explain id="modelsUsed" spacing="" />
            <div className="grid gap-4 md:grid-cols-2">{used.map((j) => <JobCard key={j.key} j={j} similar={check.similar} />)}</div>
          </section>
          <NotUsed jobs={check.jobs.filter((j) => !j.inUse)} />
          <Health check={check} history={data.history} />
        </>
      )}
    </div>
  );
}
