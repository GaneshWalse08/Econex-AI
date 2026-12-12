/** Number formats for the company statement tables. */
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const nf = (d) => new Intl.NumberFormat('en-IN', { minimumFractionDigits: d, maximumFractionDigits: d });

/** INR statements are shown in ₹ crore; other reporting currencies in millions of that currency. */
export const moneyUnit = (currency) => (currency === 'INR' || !currency
  ? { divisor: 1e7, label: '₹ Crore', short: 'Cr' }
  : { divisor: 1e6, label: `${currency} million`, short: `${currency} M` });

const minus = (s) => s.replace('-', '−');

export function formatCell(v, kind, unit) {
  if (!isNum(v)) return '—';
  switch (kind) {
    case 'money': return minus(nf(0).format(v / unit.divisor));
    case 'pct': return `${minus((v * 100).toFixed(0))}%`;
    case 'pct1': return `${minus((v * 100).toFixed(1))}%`;
    case 'days': return minus(nf(0).format(v));
    case 'rupee': return minus(nf(2).format(v));
    case 'ratio': return minus(nf(1).format(v));
    default: return minus(nf(2).format(v));
  }
}

/** "Mar 2026" style column labels from an ISO date. */
export const monthYear = (iso) => new Intl.DateTimeFormat('en-IN', { month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(iso));
