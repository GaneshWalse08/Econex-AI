import { GraduationCap } from 'lucide-react';
import { PAGE_INTROS } from '../../content/explainers.js';
import { useBeginnerMode } from '../../hooks/useBeginnerMode.js';

/** Beginner-mode switch, shown on every page header and in Settings. */
export function BeginnerToggle() {
  const [on, setOn] = useBeginnerMode();
  return (
    <button type="button" role="switch" aria-checked={on} onClick={() => setOn(!on)}
      className="inline-flex shrink-0 items-center gap-2 rounded-full border border-white/10 bg-ink-900 px-3 py-1.5 text-xs text-slate-300 hover:border-sky-400/40">
      <GraduationCap className="size-3.5 text-sky-300" aria-hidden />
      Beginner explanations
      <span className={`relative h-4 w-7 rounded-full transition-colors ${on ? 'bg-sky-500/70' : 'bg-white/15'}`} aria-hidden>
        <span className={`absolute top-0.5 size-3 rounded-full bg-white transition-all ${on ? 'left-3.5' : 'left-0.5'}`} />
      </span>
      <span className="sr-only">{on ? 'on' : 'off'}</span>
    </button>
  );
}

/**
 * Page header: title, one-line purpose (always visible) and a “How to use this page” guide
 * (open by default in beginner mode, collapsed otherwise). `title` is optional for pages whose
 * <h1> lives elsewhere (e.g. the company name on the stock page).
 */
export default function PageIntro({ page, title, children }) {
  const [beginner] = useBeginnerMode();
  const intro = PAGE_INTROS[page];
  return (
    <header className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          {title && <h1 className="text-2xl font-semibold text-white">{title}</h1>}
          {intro && <p className={title ? 'mt-1 text-sm text-slate-400' : 'text-sm text-slate-400'}>{intro.summary}</p>}
          {children}
        </div>
        <BeginnerToggle />
      </div>
      {intro?.steps?.length > 0 && (
        // key forces the <details> to re-mount so its default open state follows the toggle
        <details key={String(beginner)} open={beginner} className="rounded-xl border border-sky-400/15 bg-sky-400/[0.05] px-4 py-3 text-sm">
          <summary className="cursor-pointer select-none text-sm font-medium text-sky-300 hover:text-sky-200">How to use this page</summary>
          <ol className="mt-2 ml-5 list-decimal space-y-1 text-slate-300">
            {intro.steps.map((s) => <li key={s}>{s}</li>)}
          </ol>
          {intro.careful && <p className="mt-2 text-xs text-slate-400"><span className="text-amber-300">Keep in mind: </span>{intro.careful}</p>}
        </details>
      )}
    </header>
  );
}
