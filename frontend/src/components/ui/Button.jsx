import { LoaderCircle } from 'lucide-react';
import { cn } from '../../utils/cn.js';

const variants = {
  primary: 'bg-brand-500 text-ink-950 hover:bg-brand-400 disabled:bg-brand-500/50',
  secondary: 'bg-ink-700 text-slate-100 hover:bg-ink-600 border border-white/5',
  ghost: 'text-slate-300 hover:bg-white/5 hover:text-white',
};

export default function Button({ variant = 'primary', loading = false, className, children, disabled, ...props }) {
  return (
    <button
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold transition-colors disabled:cursor-not-allowed',
        variants[variant],
        className,
      )}
      disabled={disabled || loading}
      {...props}
    >
      {loading && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
      {children}
    </button>
  );
}
