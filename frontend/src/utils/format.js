/** Indian number grouping (1,00,000) and IST timestamps. */
export const formatINR = (value, opts = {}) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2, ...opts }).format(value);

export const formatDateTimeIST = (iso) =>
  new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'medium', timeZone: 'Asia/Kolkata' }).format(new Date(iso));

const nf = (opts) => new Intl.NumberFormat('en-IN', opts);
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

/** Price with 2 decimals, Indian grouping. */
export const formatPrice = (v) => (isNum(v) ? nf({ minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v) : '—');

/** Signed percentage, e.g. +1.25% / −0.40% (true minus sign). */
export const formatPct = (v, digits = 2) => {
  if (!isNum(v)) return '—';
  const size = Math.abs(v).toFixed(digits);
  const sign = Number(size) === 0 ? '' : v > 0 ? '+' : '−'; // a move too small to show is neither up nor down
  return `${sign}${size}%`;
};

export const formatSigned = (v, digits = 2) => {
  if (!isNum(v)) return '—';
  const sign = v > 0 ? '+' : v < 0 ? '−' : '';
  return `${sign}${nf({ minimumFractionDigits: digits, maximumFractionDigits: digits }).format(Math.abs(v))}`;
};

/** Indian compact notation: 1.2 K, 3.4 L (lakh = 1e5), 5.6 Cr (crore = 1e7), 7.8 L Cr (lakh crore = 1e12). */
export const formatIndianCompact = (v) => {
  if (!isNum(v)) return '—';
  const a = Math.abs(v);
  const sign = v < 0 ? '−' : ''; // true minus sign, placed before any unit or currency symbol
  const fmt = (x, unit) => `${sign}${nf({ maximumFractionDigits: x >= 100 ? 0 : x >= 10 ? 1 : 2 }).format(x)} ${unit}`;
  if (a >= 1e12) return fmt(a / 1e12, 'L Cr');
  if (a >= 1e7) return fmt(a / 1e7, 'Cr');
  if (a >= 1e5) return fmt(a / 1e5, 'L');
  if (a >= 1e3) return fmt(a / 1e3, 'K');
  return `${sign}${nf({ maximumFractionDigits: 0 }).format(a)}`;
};

/** "−₹2,460 Cr" (sign before the currency symbol), "₹17.4 L Cr". */
export const formatRupeeCompact = (v) => (isNum(v) ? `${v < 0 ? '−' : ''}₹${formatIndianCompact(Math.abs(v))}` : '—');

/** "−₹6.68" / "₹1,284.70". */
export const formatRupee = (v) => (isNum(v) ? `${v < 0 ? '−' : ''}₹${formatPrice(Math.abs(v))}` : '—');

export const formatDateIST = (iso) =>
  new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'Asia/Kolkata' }).format(new Date(iso));

export const formatTimeIST = (iso) =>
  new Intl.DateTimeFormat('en-IN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' }).format(new Date(iso));

/** Ratios that Yahoo reports as fractions (0.25 = 25%). */
export const formatRatioPct = (v, digits = 1) => (isNum(v) ? `${(v * 100).toFixed(digits).replace('-', '−')}%` : '—');

export const formatNumber = (v, digits = 2) => (isNum(v) ? nf({ maximumFractionDigits: digits }).format(v).replace('-', '−') : '—');
