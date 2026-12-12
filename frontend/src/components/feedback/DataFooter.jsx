import { formatDateIST, formatDateTimeIST } from '../../utils/format.js';
import Term from '../help/Term.jsx';
import Badge from '../ui/Badge.jsx';

const freshnessTone = { LIVE: 'success', DELAYED: 'warning', EOD: 'neutral', ANNUAL: 'neutral', DEMO: 'danger' };
const freshnessTerm = { EOD: 'eod', DELAYED: 'delayed', ANNUAL: 'annual' };
const freshnessText = {
  LIVE: 'Live',
  DELAYED: 'Delayed',
  EOD: 'End of day',
  ANNUAL: 'Annual data',
  DEMO: 'Demo data',
};

const isDateOnly = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

/** Provenance footer every data widget must show: source · as-of · freshness (+ scope/note).
 * Daily-bar data has a trading DATE, not a time: shown as "Daily bars through <date>" so a
 * midnight-UTC bar is never rendered as a misleading "5:30 am IST" quote time. */
export default function DataFooter({ meta = {}, source, asOf, asOfLabel = 'Quote time', freshness, note }) {
  const src = source ?? meta.source;
  const at = asOf ?? meta.asOf;
  const fresh = freshness ?? meta.freshness;
  return (
    <footer className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-white/5 pt-3 text-[11px] text-slate-500">
      {fresh && (
        <Term k={freshnessTerm[fresh]}>
          <Badge tone={freshnessTone[fresh] ?? 'neutral'}>{freshnessText[fresh] ?? fresh}</Badge>
        </Term>
      )}
      {src && <span><Term k="source">Source</Term>: {src}</span>}
      {at && (isDateOnly(at) || meta.asOfKind === 'date'
        ? <span>· Daily bars through {formatDateIST(isDateOnly(at) ? `${at}T12:00:00Z` : at)}</span>
        : <span>· {asOfLabel} {formatDateTimeIST(at)} IST</span>)}
      {meta.fetchedAt && <span>· Fetched {formatDateTimeIST(meta.fetchedAt)} IST</span>}
      {meta.scope && <span>· {meta.scope}</span>}
      {(note ?? meta.note) && <span>· {note ?? meta.note}</span>}
    </footer>
  );
}
