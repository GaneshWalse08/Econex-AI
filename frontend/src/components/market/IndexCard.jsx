import { formatPrice } from '../../utils/format.js';
import Change from './Change.jsx';

export default function IndexCard({ index }) {
  return (
    <div className="rounded-xl border border-white/5 bg-ink-900/60 px-4 py-3">
      <p className="truncate text-xs text-slate-400" title={index.symbol}>{index.name}</p>
      <p className="mt-1 text-lg font-semibold tabular-nums text-white">{formatPrice(index.last)}</p>
      <Change pct={index.changePct} abs={index.change} />
    </div>
  );
}
