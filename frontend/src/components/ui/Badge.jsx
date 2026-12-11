import { cn } from '../../utils/cn.js';

const tones = {
  success: 'bg-brand-500/15 text-brand-300 ring-brand-500/30',
  danger: 'bg-loss/15 text-loss ring-loss/30',
  warning: 'bg-amber-400/15 text-amber-300 ring-amber-400/30',
  neutral: 'bg-white/5 text-slate-300 ring-white/10',
};

export default function Badge({ tone = 'neutral', className, children }) {
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset', tones[tone], className)}>
      {children}
    </span>
  );
}
