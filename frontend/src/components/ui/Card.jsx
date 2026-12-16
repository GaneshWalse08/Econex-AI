import { cn } from '../../utils/cn.js';
import Explain from '../help/Explain.jsx';

export function Card({ className, children, ...props }) {
  return (
    <section className={cn('min-w-0 rounded-2xl border border-white/5 bg-ink-800/80 p-5 shadow-sm', className)} {...props}>
      {children}
    </section>
  );
}

/**
 * Card title row. `explain` = key in content/explainers.js → adds the plain-language
 * explanation under the title; `reading` = optional sentence about the current numbers.
 */
export function CardHeader({ title, subtitle, action, explain, reading }) {
  return (
    <>
      <header className={cn('flex items-start justify-between gap-4', explain ? 'mb-3' : 'mb-4')}>
        <div>
          <h2 className="text-sm font-semibold text-slate-100">{title}</h2>
          {subtitle && <p className="mt-0.5 text-xs text-slate-400">{subtitle}</p>}
        </div>
        {action}
      </header>
      {explain && <Explain id={explain} reading={reading} />}
    </>
  );
}
