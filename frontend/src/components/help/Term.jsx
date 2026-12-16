import { useId } from 'react';
import { GLOSSARY } from '../../content/glossary.js';
import { cn } from '../../utils/cn.js';

/**
 * A technical word with its plain-language meaning on hover, keyboard focus or tap.
 * Usage: <Term k="pe">P/E</Term>. Falls back to plain text if the key is unknown.
 * `align="right"` anchors the popup to the right edge (for right-aligned table columns).
 * `focusable={false}` + `id` is for terms inside another control (e.g. a sort button): the
 * control itself then points at the definition with aria-describedby={id}.
 */
export default function Term({ k, children, align = 'left', className, focusable = true, id: givenId }) {
  const autoId = useId();
  const id = givenId ?? autoId;
  const text = GLOSSARY[k];
  if (!text) return <span className={className}>{children}</span>;
  return (
    <span className={cn('group/term relative inline-block', className)}>
      <span tabIndex={focusable ? 0 : undefined} aria-describedby={focusable ? id : undefined}
        className="cursor-help underline decoration-slate-500 decoration-dotted underline-offset-4 outline-none focus-visible:rounded focus-visible:ring-2 focus-visible:ring-sky-400/60">
        {children}
      </span>
      {/* aria-hidden keeps the definition out of the surrounding text/name (e.g. a table header);
          aria-describedby still reads it as the term's description. */}
      <span role="tooltip" id={id} aria-hidden="true"
        className={cn(
          'pointer-events-none invisible absolute top-full z-30 mt-1.5 w-64 max-sm:fixed max-sm:inset-x-4 max-sm:top-auto max-sm:bottom-4 max-sm:w-auto rounded-lg border border-white/10 bg-ink-950 px-3 py-2 text-left text-xs font-normal normal-case leading-relaxed tracking-normal text-slate-300 opacity-0 shadow-xl transition-opacity',
          'group-hover/term:visible group-hover/term:opacity-100 group-focus-within/term:visible group-focus-within/term:opacity-100',
          align === 'right' ? 'right-0' : 'left-0',
        )}>
        {text}
      </span>
    </span>
  );
}
