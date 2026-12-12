import { Info } from 'lucide-react';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '../../utils/cn.js';

const WIDTH = 288; // w-72
const GAP = 6;

/**
 * Small “i” that reveals how a number is calculated (hover, keyboard focus or tap). Used next to
 * every headline number and table row so the basis of each figure is one step away.
 *
 * The tooltip is drawn in a layer on top of the whole page (a portal with fixed position), so it is
 * never covered by sticky table columns or cut off by a scrolling table. It opens below the “i”,
 * or above it when there is no room below, and stays inside the window.
 */
export default function InfoTip({ title, children, align = 'left', className }) {
  const id = useId();
  const btn = useRef(null);
  const tip = useRef(null);
  const [pos, setPos] = useState(null);

  const place = useCallback(() => {
    const b = btn.current?.getBoundingClientRect();
    if (!b) return;
    const h = tip.current?.offsetHeight ?? 0;
    let left = align === 'right' ? b.right - WIDTH : b.left;
    left = Math.max(8, Math.min(left, window.innerWidth - WIDTH - 8));
    const below = b.bottom + GAP;
    const top = h && below + h > window.innerHeight - 8 && b.top - GAP - h > 8 ? b.top - GAP - h : below;
    setPos({ top, left });
  }, [align]);

  const open = () => place();
  const close = () => setPos(null);

  // Re-measure once the tooltip has rendered (its height decides above/below); close on scroll.
  useEffect(() => {
    if (!pos) return undefined;
    const onKey = (e) => e.key === 'Escape' && close();
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [pos]);
  useEffect(() => { if (pos && tip.current) place(); }, [pos !== null]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!children) return null;
  return (
    <span className={cn('relative inline-flex align-middle', className)}>
      <button ref={btn} type="button" aria-describedby={pos ? id : undefined}
        aria-label={title ? `How ${title} is calculated` : 'How this is calculated'}
        onMouseEnter={open} onMouseLeave={close} onFocus={open} onBlur={close}
        onClick={(e) => { e.preventDefault(); e.stopPropagation(); if (pos) close(); else open(); }}
        className="rounded text-slate-500 outline-none hover:text-slate-300 focus-visible:ring-2 focus-visible:ring-sky-400/60">
        <Info className="size-3.5" aria-hidden />
      </button>
      {/* Hidden copy keeps the explanation in the page text (search, tests, screen readers). */}
      <span className="sr-only">{children}</span>
      {pos && createPortal(
        <span ref={tip} role="tooltip" id={id} style={{ top: pos.top, left: pos.left, width: WIDTH }}
          className="pointer-events-none fixed z-[1000] block rounded-lg border border-white/15 bg-ink-950 px-3 py-2 text-left text-xs font-normal normal-case leading-relaxed tracking-normal text-slate-200 shadow-2xl shadow-black/60">
          {children}
        </span>,
        btn.current?.closest('dialog[open]') ?? document.body, // a modal dialog sits above the page, so draw inside it
      )}
    </span>
  );
}
