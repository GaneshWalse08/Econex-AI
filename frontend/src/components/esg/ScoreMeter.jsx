/**
 * 0–100 peer-relative score as a thin bar with its number. One hue (magnitude, not good/bad
 * colours); the tick at 50 marks "about average for similar companies".
 */
export default function ScoreMeter({ value, label, size = 'sm' }) {
  const has = typeof value === 'number' && Number.isFinite(value);
  const pct = has ? Math.max(0, Math.min(100, value)) : 0;
  const h = size === 'lg' ? 'h-2' : 'h-1.5';
  return (
    <div className="flex items-center gap-2" role="img" aria-label={has ? `${label ?? 'Score'} ${Math.round(value)} out of 100` : `${label ?? 'Score'} not available`}>
      <div className={`relative ${h} w-full min-w-[48px] rounded-full bg-white/10`}>
        {has && <div className={`${h} rounded-full bg-sky-400`} style={{ width: `${pct}%` }} />}
        <span className="absolute -top-0.5 left-1/2 h-[calc(100%+4px)] w-px bg-slate-400/60" aria-hidden title="50 = about average" />
      </div>
      <span className="w-8 shrink-0 text-right text-xs tabular-nums text-slate-200">{has ? Math.round(value) : '—'}</span>
    </div>
  );
}
