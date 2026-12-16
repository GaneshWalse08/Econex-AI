import { ChevronDown } from 'lucide-react';
import { useId, useState } from 'react';
import { cn } from '../../utils/cn.js';
import Explain from '../help/Explain.jsx';
import { Card } from './Card.jsx';

/** A titled button that shows or hides what is under it. The content is not rendered (or loaded) until it is opened. */
export function Disclosure({ title, note, children, className, heading: H = 'h3', titleClass = 'text-xs font-medium text-sky-300' }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className={className}>
      <H>
        <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)} className="group flex w-full items-center justify-between gap-3 rounded text-left">
          <span className="min-w-0">
            <span className={cn('block group-hover:text-white', titleClass)}>{title}</span>
            {note && <span className="mt-0.5 block text-xs font-normal text-slate-400">{note}</span>}
          </span>
          <ChevronDown className={cn('size-4 shrink-0 text-slate-400 transition-transform', open && 'rotate-180')} aria-hidden />
        </button>
      </H>
      <div id={id} hidden={!open}>{open && <div className="mt-4">{children}</div>}</div>
    </div>
  );
}

/**
 * For test results, formulas and data checks: there for anyone who wants them, closed for everyone else.
 * `reading` is shown as plain text once opened, whatever the beginner switch says: it is the conclusion, not help.
 */
export default function CollapsibleCard({ title, subtitle, explain, reading, children }) {
  return (
    <Card>
      <Disclosure heading="h2" title={title} note={subtitle} titleClass="text-sm font-semibold text-slate-100">
        {explain && <Explain id={explain} />}
        {reading && <p className="mb-4 text-xs leading-relaxed text-slate-300">{reading}</p>}
        {children}
      </Disclosure>
    </Card>
  );
}
