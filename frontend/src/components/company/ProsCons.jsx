import { CheckCircle2, CircleAlert } from 'lucide-react';
import { Card, CardHeader } from '../ui/Card.jsx';
import InfoTip from './InfoTip.jsx';

function List({ title, items, icon: Icon, tone, empty }) {
  return (
    <div className={`rounded-xl border px-4 py-3 ${tone === 'pro' ? 'border-gain/30 bg-gain/5' : 'border-loss/30 bg-loss/5'}`}>
      <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-200">
        <Icon className={`size-4 ${tone === 'pro' ? 'text-gain' : 'text-loss'}`} aria-hidden />{title}
      </p>
      {items.length ? (
        <ul className="space-y-2">
          {items.map((i) => (
            <li key={i.key} className="flex items-start gap-1.5 text-sm text-slate-200">
              <span>{i.text}</span>
              <InfoTip title="this point" align="right" className="mt-0.5"><span className="font-medium text-slate-100">Rule: </span>{i.rule}</InfoTip>
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-slate-500">{empty}</p>}
    </div>
  );
}

/** Rule-based strengths and weaknesses. Each point shows the exact rule that produced it. */
export default function ProsCons({ analysis }) {
  return (
    <Card id="analysis" className="scroll-mt-24">
      <CardHeader title="Pros & cons" subtitle="Automatic analysis: fixed rules applied to this company’s own numbers" explain="prosCons" />
      {analysis ? (
        <>
          <div className="grid gap-4 md:grid-cols-2">
            <List title="Pros" tone="pro" icon={CheckCircle2} items={analysis.pros} empty="None of the strength rules is met." />
            <List title="Cons" tone="con" icon={CircleAlert} items={analysis.cons} empty="None of the warning rules is met." />
          </div>
          <p className="mt-3 text-[11px] text-slate-500">
            Rules {analysis.rulesVersion}. Points are worked out from the statements below; hover ⓘ to see each rule. A “con” is something to look into, not a verdict, and none of this is advice to buy or sell.
          </p>
        </>
      ) : <p className="text-sm text-slate-500">Not enough yearly results to apply the rules.</p>}
    </Card>
  );
}
