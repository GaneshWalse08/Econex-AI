import Term from '../help/Term.jsx';
import Badge from '../ui/Badge.jsx';

const TONE = { High: 'success', Medium: 'warning', Low: 'danger' };

/** Data-reliability band (part of Module 3). Text always carries the meaning; colour only repeats it. */
export default function ReliabilityBadge({ band, score, term = true }) {
  if (!band) return <span className="text-xs text-slate-500">—</span>;
  const badge = <Badge tone={TONE[band] ?? 'neutral'}>{band}{typeof score === 'number' ? ` · ${Math.round(score)}` : ''}</Badge>;
  return term ? <Term k="reliability">{badge}</Term> : badge;
}
