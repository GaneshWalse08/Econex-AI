import { Lightbulb } from 'lucide-react';
import { EXPLAINERS } from '../../content/explainers.js';
import { useBeginnerMode } from '../../hooks/useBeginnerMode.js';
import { cn } from '../../utils/cn.js';

function Body({ entry, reading }) {
  const more = entry.why || entry.how?.length || entry.careful;
  return (
    <>
      <p className="flex gap-2">
        <Lightbulb className="mt-0.5 size-3.5 shrink-0 text-sky-300" aria-hidden />
        <span>{entry.what}</span>
      </p>
      {entry.example && (
        <p className="mt-1.5 pl-5.5 text-slate-400">
          <span className="font-medium text-slate-200">For example: </span>{entry.example}
        </p>
      )}
      {reading && (
        <p className="mt-1.5 pl-5.5">
          <span className="font-medium text-slate-100">Today: </span>{reading}
        </p>
      )}
      {more && (
        <details className="mt-1.5 pl-5.5">
          <summary className="cursor-pointer select-none text-sky-300 hover:text-sky-200">Learn more</summary>
          <div className="mt-1.5 space-y-1.5 text-slate-400">
            {entry.why && <p><span className="text-slate-300">Why should I care? </span>{entry.why}</p>}
            {entry.how?.length > 0 && (
              <div>
                <p className="text-slate-300">How to read it:</p>
                <ul className="ml-4 list-disc space-y-0.5">{entry.how.map((h) => <li key={h}>{h}</li>)}</ul>
              </div>
            )}
            {entry.careful && <p><span className="text-amber-300">Be careful: </span>{entry.careful}</p>}
          </div>
        </details>
      )}
    </>
  );
}

/**
 * Plain-language explanation under a card title. Beginner mode ON → shown open;
 * OFF → collapsed behind a small “What’s this?” link, so it is never more than one click away.
 * `spacing` = outer margin classes (default mb-4). `reading` is an optional sentence describing the CURRENT numbers (see content/readings.js).
 */
export default function Explain({ id, reading, spacing = 'mb-4', className }) {
  const [beginner] = useBeginnerMode();
  const entry = EXPLAINERS[id];
  if (!entry) return null;
  const box = 'rounded-lg border border-sky-400/15 bg-sky-400/[0.05] px-3 py-2.5 text-xs leading-relaxed text-slate-300';
  if (beginner) {
    return <div className={cn(spacing, box, className)} data-testid={`explain-${id}`}><Body entry={entry} reading={reading} /></div>;
  }
  return (
    <details className={cn(spacing === 'mb-4' ? 'mb-3' : spacing, 'text-xs', className)} data-testid={`explain-${id}`}>
      <summary className="cursor-pointer select-none text-sky-300 hover:text-sky-200">What’s this?</summary>
      <div className={cn('mt-2', box)}><Body entry={entry} reading={reading} /></div>
    </details>
  );
}
