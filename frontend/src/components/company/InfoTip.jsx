import { Info } from 'lucide-react';
import { useId } from 'react';
import { cn } from '../../utils/cn.js';

/**
 * Small “i” that reveals how a number is calculated (hover, keyboard focus or tap). Used next to
 * every headline number and table row so the basis of each figure is one step away.
 */
export default function InfoTip({ title, children, align = 'left', className }) {
  const id = useId();
  if (!children) return null;
  return (
    <span className={cn('group/tip relative inline-flex align-middle', className)}>
      <button type="button" aria-describedby={id} aria-label={title ? `How ${title} is calculated` : 'How this is calculated'}
        className="rounded text-slate-500 outline-none hover:text-slate-300 focus-visible:ring-2 focus-visible:ring-sky-400/60">
        <Info className="size-3.5" aria-hidden />
      </button>
      <span role="tooltip" id={id}
        className={cn(
          'pointer-events-none invisible absolute top-full z-40 mt-1.5 w-72 rounded-lg border border-white/10 bg-ink-950 px-3 py-2 text-left text-xs font-normal normal-case leading-relaxed tracking-normal text-slate-300 opacity-0 shadow-xl transition-opacity',
          'group-hover/tip:visible group-hover/tip:opacity-100 group-focus-within/tip:visible group-focus-within/tip:opacity-100',
          align === 'right' ? 'right-0' : 'left-0',
        )}>
        {children}
      </span>
    </span>
  );
}
