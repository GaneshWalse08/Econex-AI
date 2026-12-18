import { ExternalLink } from 'lucide-react';
import { Fragment, useId, useState } from 'react';
import { Link } from 'react-router';
import { formatDateIST } from '../../utils/format.js';
import { cn } from '../../utils/cn.js';

/** Bold words and [1] source numbers. Everything else is plain text, so nothing in an answer can become HTML. */
function Inline({ text, onCite }) {
  return text.split(/(\*\*[^*\n]+\*\*|\[\d+(?:\s*,\s*\d+)*\])/g).map((part, i) => {
    const key = `${i}-${part}`;
    if (/^\*\*.+\*\*$/.test(part)) return <strong key={key} className="font-semibold text-white">{part.slice(2, -2)}</strong>;
    if (/^\[[\d\s,]+\]$/.test(part)) {
      return part.slice(1, -1).split(',').map((n) => n.trim()).map((n) => (
        <button key={`${key}-${n}`} type="button" onClick={() => onCite(Number(n))} aria-label={`Show source ${n}`}
          className="mx-0.5 inline-flex h-4.5 min-w-4.5 items-center justify-center rounded bg-sky-400/15 px-1 align-[1px] text-[10px] font-semibold text-sky-300 hover:bg-sky-400/30">{n}</button>
      ));
    }
    return <Fragment key={key}>{part}</Fragment>;
  });
}

/** Paragraphs and "- " lists. */
export function AnswerText({ text, onCite = () => {} }) {
  const blocks = [];
  for (const line of text.split('\n').map((l) => l.trim()).filter(Boolean)) {
    const bullet = line.match(/^(?:[-*•]|\d+[.)])\s+(.*)$/);
    if (!bullet) blocks.push({ line: line.replace(/^#+\s*/, '') });
    else if (blocks.at(-1)?.items) blocks.at(-1).items.push(bullet[1]);
    else blocks.push({ items: [bullet[1]] });
  }
  return (
    <div className="space-y-2.5 text-sm leading-relaxed text-slate-200 [overflow-wrap:anywhere]">
      {blocks.map((b, i) => (b.items
        ? <ul key={i} className="ml-4 list-disc space-y-1.5 marker:text-slate-500">{b.items.map((t, j) => <li key={`${j}-${t}`}><Inline text={t} onCite={onCite} /></li>)}</ul>
        : <p key={i}><Inline text={b.line} onCite={onCite} /></p>))}
    </div>
  );
}

/** A table exactly as ECONEX calculated it: the AI never touches it. */
export function DataTable({ table }) {
  return (
    <div className="max-w-full overflow-x-auto rounded-lg border border-white/10">
      <table className="w-full text-xs">
        <caption className="sr-only">{table.caption}</caption>
        <thead>
          <tr className="bg-white/[0.03] text-slate-400">
            {table.columns.map((c, i) => <th key={`${i}-${c}`} scope="col" className={cn('px-3 py-2 font-medium', i ? 'text-right' : 'text-left')}>{c || <span className="sr-only">Measure</span>}</th>)}
          </tr>
        </thead>
        <tbody className="divide-y divide-white/5">
          {table.rows.map((r) => (
            <tr key={r.join('|')}>
              {r.map((v, i) => (i
                ? <td key={i} className="px-3 py-2 text-right tabular-nums text-slate-200">{v}</td>
                : <th key={v} scope="row" className="px-3 py-2 text-left font-normal text-slate-300">{v}</th>))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const http = (url) => /^https?:\/\//i.test(url ?? '');

function Source({ s, id, active }) {
  return (
    <li id={id} tabIndex={-1} className={cn('rounded-lg border p-3 text-xs outline-none transition-colors', active ? 'border-sky-400/60 bg-sky-400/10' : 'border-white/10 bg-ink-900/60')}>
      <p className="flex items-start gap-2">
        <span className="mt-px inline-flex h-4.5 min-w-4.5 shrink-0 items-center justify-center rounded bg-sky-400/15 px-1 text-[10px] font-semibold text-sky-300">{s.id}</span>
        <span className="min-w-0">
          <span className="font-medium text-slate-100">{s.title}</span>
          <span className="mt-0.5 block text-slate-500">{[s.origin, s.asOfText].filter(Boolean).join(' · ')}</span>
        </span>
      </p>
      {s.lines?.length > 0 && !s.links && <ul className="mt-2 ml-8 list-disc space-y-0.5 text-slate-400 marker:text-slate-600">{s.lines.map((l) => <li key={l}>{l}</li>)}</ul>}
      {s.links?.length > 0 && (
        <ul className="mt-2 ml-6 space-y-1.5">
          {s.links.map((l) => (
            <li key={l.url} className="text-slate-400">
              {http(l.url) ? <a href={l.url} target="_blank" rel="noreferrer noopener" className="text-slate-200 hover:text-sky-200">{l.title} <ExternalLink className="inline size-3" aria-label="(opens in a new tab)" /></a> : l.title}
              <span className="block text-slate-500">{l.by} · {formatDateIST(l.at)}</span>
            </li>
          ))}
        </ul>
      )}
      {s.quotes?.map((q) => (
        <blockquote key={q.text} className="mt-2 ml-6 border-l-2 border-white/15 pl-3 text-slate-300">“{q.text}”
          <footer className="mt-0.5 text-slate-500">{q.where}{q.why ? `. ${q.why}.` : ''}</footer>
        </blockquote>
      ))}
      {s.page && <Link to={s.page} className="mt-2 ml-6 inline-block font-medium text-sky-300 hover:text-sky-200">Open this page in ECONEX</Link>}
    </li>
  );
}

const WHY = {
  no_key: 'No AI is connected, so ECONEX wrote this from its own data.',
  limit: 'The free AI has no requests left for today, so ECONEX wrote this from its own data.',
  user_limit: 'You have used your AI answers for today, so ECONEX wrote this from its own data.',
  busy: 'The AI service did not respond, so ECONEX wrote this from its own data.',
  check: 'The AI’s wording did not pass the fact check, so ECONEX wrote this from its own data.',
  personal: 'This uses your own data, so it was not sent to an AI. ECONEX wrote the answer.',
};

/** Who wrote the answer, and whether its numbers were checked. Always visible: it is not help text. */
export function WrittenBy({ answer, canAllow, onAllow }) {
  if (answer.mode === 'fixed') return null;
  const n = answer.numbersChecked;
  return (
    <p className="text-[11px] leading-relaxed text-slate-500">
      {answer.mode === 'ai'
        ? `Worded by ${answer.provider} from the sources below.${n ? ` ${n === 1 ? 'Its 1 number was' : `All ${n} numbers were`} checked against them.` : ''}`
        : WHY[answer.why] ?? 'Written by ECONEX from its own data.'}
      {answer.why === 'personal' && canAllow && <> <button type="button" onClick={onAllow} className="text-sky-300 underline underline-offset-2 hover:text-sky-200">Allow AI for questions like this</button></>}
    </p>
  );
}

/** One answer: text, tables, sources, and what to ask next. */
export function Answer({ answer, canAllow, onAllow, onAsk, latest, busy }) {
  const base = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(null);
  const sourceId = (n) => `${base}-s${n}`;
  const cite = (n) => {
    setOpen(true); setActive(n);
    setTimeout(() => { const el = document.getElementById(sourceId(n)); el?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' }); el?.focus?.({ preventScroll: true }); }, 0);
  };
  const tables = answer.sources.filter((s) => s.table).slice(0, 2);
  return (
    <div className="space-y-3">
      {answer.notes?.map((n) => <p key={n} className="text-xs text-slate-400">{n}</p>)}
      <AnswerText text={answer.text} onCite={cite} />
      {tables.map((s) => <DataTable key={s.id} table={s.table} />)}
      <WrittenBy answer={answer} canAllow={canAllow} onAllow={onAllow} />
      {answer.sources.length > 0 && (
        <div>
          <button type="button" aria-expanded={open} aria-controls={`${base}-sources`} onClick={() => { setOpen(!open); setActive(null); }} className="text-xs font-medium text-sky-300 hover:text-sky-200">
            {open ? 'Hide sources' : `Show ${answer.sources.length} ${answer.sources.length === 1 ? 'source' : 'sources'}`}
          </button>
          <ul id={`${base}-sources`} hidden={!open} className="mt-2 space-y-2">{open && answer.sources.map((s) => <Source key={s.id} s={s} id={sourceId(s.id)} active={active === s.id} />)}</ul>
        </div>
      )}
      {latest && answer.suggestions?.length > 0 && <Suggestions items={answer.suggestions} onAsk={onAsk} disabled={busy} label="Ask next" />}
    </div>
  );
}

export function Suggestions({ items, onAsk, disabled, label }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {items.map((q) => (
        <button key={q} type="button" disabled={disabled} onClick={() => onAsk(q)}
          className="rounded-full border border-white/10 bg-ink-900 px-3 py-1.5 text-left text-xs text-slate-300 hover:border-sky-400/40 hover:text-white disabled:opacity-50">{q}</button>
      ))}
    </div>
  );
}
