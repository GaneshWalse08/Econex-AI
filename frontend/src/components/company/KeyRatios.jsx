import { SUMMARY_TILES } from '../../content/statementRows.js';
import { formatIndianCompact, formatPrice } from '../../utils/format.js';
import InfoTip from './InfoTip.jsx';

const value = (key, kind, s) => {
  if (kind === 'highLow') {
    const h = s.high52w?.value;
    const l = s.low52w?.value;
    return h == null && l == null ? '—' : `₹${formatPrice(h)} / ${formatPrice(l)}`;
  }
  const v = s[key]?.value;
  if (v == null || (s[key]?.notMeaningful)) return '—';
  switch (kind) {
    case 'moneyCr': return `₹${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(v / 1e7)} Cr`;
    case 'rupee': return `₹${formatPrice(v)}`;
    case 'pct': return `${(v * 100).toFixed(1)}%`;
    case 'pct2': return `${(v * 100).toFixed(2)}%`;
    case 'ratio': return v.toFixed(1);
    default: return formatIndianCompact(v);
  }
};

const basis = (key, s) => (key === 'highLow' ? s.high52w?.basis && '52-week high and low of the share price' : s[key]?.notMeaningful
  ? 'Not meaningful for banks, lenders and insurers' : s[key]?.basis);

/** The nine headline numbers. Each ⓘ shows exactly how the number was worked out. */
export default function KeyRatios({ summary }) {
  return (
    <dl className="grid grid-cols-1 gap-x-6 sm:grid-cols-2 xl:grid-cols-3">
      {SUMMARY_TILES.map((t, i) => (
        <div key={t.key} className={`flex items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-sm ${Math.floor(i / 3) % 2 === 1 ? 'bg-white/[0.03]' : ''}`}>
          <dt className="inline-flex items-center gap-1.5 text-slate-400">
            {t.label}
            <InfoTip title={t.label}>
              <span className="block text-slate-200">{t.plain}</span>
              {basis(t.key, summary) && <span className="mt-1 block text-slate-400"><span className="text-slate-300">How: </span>{basis(t.key, summary)}</span>}
            </InfoTip>
          </dt>
          <dd className="tabular-nums font-medium text-slate-100">{value(t.key, t.kind, summary)}</dd>
        </div>
      ))}
    </dl>
  );
}
