import { forwardRef, useId } from 'react';
import { cn } from '../../utils/cn.js';

const Input = forwardRef(function Input({ label, error, className, ...props }, ref) {
  const id = useId();
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium text-slate-300">{label}</label>
      <input
        id={id}
        ref={ref}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-err` : undefined}
        className={cn(
          'w-full rounded-lg border bg-ink-900 px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 transition-colors focus:outline-none',
          error ? 'border-loss/70 focus:border-loss' : 'border-white/10 focus:border-brand-500',
          className,
        )}
        {...props}
      />
      {error && <p id={`${id}-err`} role="alert" className="text-xs text-loss">{error}</p>}
    </div>
  );
});

export default Input;
