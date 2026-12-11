import { cn } from '../../utils/cn.js';

export function Card({ className, children, ...props }) {
  return (
    <section className={cn('rounded-2xl border border-white/5 bg-ink-800/80 p-5 shadow-sm', className)} {...props}>
      {children}
    </section>
  );
}

export function CardHeader({ title, subtitle, action }) {
  return (
    <header className="mb-4 flex items-start justify-between gap-4">
      <div>
        <h2 className="text-sm font-semibold text-slate-100">{title}</h2>
        {subtitle && <p className="mt-0.5 text-xs text-slate-400">{subtitle}</p>}
      </div>
      {action}
    </header>
  );
}
