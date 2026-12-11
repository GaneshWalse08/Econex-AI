import { formatDateTimeIST } from '../../utils/format.js';
import Badge from '../ui/Badge.jsx';

const freshnessTone = { LIVE: 'success', DELAYED: 'warning', EOD: 'neutral', DEMO: 'danger' };

/** Provenance footer every data widget must show: source · as-of · freshness. */
export default function DataFooter({ source, asOf, freshness }) {
  return (
    <footer className="mt-4 flex flex-wrap items-center gap-2 border-t border-white/5 pt-3 text-[11px] text-slate-500">
      {source && <span>Source: {source}</span>}
      {asOf && <span>· As of {formatDateTimeIST(asOf)} IST</span>}
      {freshness && <Badge tone={freshnessTone[freshness] ?? 'neutral'}>{freshness}</Badge>}
    </footer>
  );
}
