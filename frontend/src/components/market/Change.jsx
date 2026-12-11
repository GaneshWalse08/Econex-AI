import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import { cn } from '../../utils/cn.js';
import { formatPct, formatSigned } from '../../utils/format.js';

/** Signed change with arrow + sign, so polarity never relies on colour alone. */
export default function Change({ pct, abs, className, size = 'sm' }) {
  if (pct == null) return <span className="text-slate-500">—</span>;
  const up = pct > 0;
  const down = pct < 0;
  const Icon = up ? ArrowUpRight : down ? ArrowDownRight : Minus;
  return (
    <span
      className={cn('inline-flex items-center gap-0.5 font-medium tabular-nums', up && 'text-gain', down && 'text-loss', !up && !down && 'text-slate-400', size === 'lg' ? 'text-base' : 'text-sm', className)}
      aria-label={`${up ? 'up' : down ? 'down' : 'unchanged'} ${formatPct(pct)}`}
    >
      <Icon className={size === 'lg' ? 'size-4' : 'size-3.5'} aria-hidden />
      {abs != null && <span>{formatSigned(abs)}</span>}
      <span>{abs != null ? `(${formatPct(pct)})` : formatPct(pct)}</span>
    </span>
  );
}
