import { chartColors } from '../../charts/theme.js';
import Term from '../help/Term.jsx';

/** Advances vs declines as one segmented bar, labelled (never colour alone). */
export default function BreadthBar({ breadth }) {
  const { advances = 0, declines = 0, unchanged = 0, total = 0, adRatio } = breadth ?? {};
  if (!total) return <p className="text-sm text-slate-500">No breadth data.</p>;
  const pct = (n) => `${(n / total) * 100}%`;
  return (
    <div>
      <div className="flex h-3 gap-0.5 overflow-hidden rounded-full" role="img" aria-label={`${advances} advances, ${declines} declines, ${unchanged} unchanged`}>
        <div style={{ width: pct(advances), background: chartColors.gain }} title={`Advances: ${advances}`} />
        {unchanged > 0 && <div style={{ width: pct(unchanged), background: chartColors.reference }} title={`Unchanged: ${unchanged}`} />}
        <div style={{ width: pct(declines), background: chartColors.loss }} title={`Declines: ${declines}`} />
      </div>
      <div className="mt-2 flex justify-between text-xs">
        <span className="text-gain">▲ {advances} advancing</span>
        {unchanged > 0 && <span className="text-slate-400">{unchanged} unchanged</span>}
        <span className="text-loss">▼ {declines} declining</span>
      </div>
      <p className="mt-1 text-xs text-slate-500"><Term k="adRatio">Advance/decline ratio</Term>: <span className="tabular-nums text-slate-300">{adRatio ?? '—'}</span> · {total} stocks</p>
    </div>
  );
}
