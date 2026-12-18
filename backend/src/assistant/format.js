/** How numbers are written in the evidence. The AI may only repeat them in this form, so they are already easy to read. */
export const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const nf = (max, min = 0) => new Intl.NumberFormat('en-IN', { maximumFractionDigits: max, minimumFractionDigits: min });

export const num = (v, digits = 1) => (isNum(v) ? nf(digits).format(v) : null);
/** 0.487 → "48.7%" */
export const ratioPct = (v, digits = 1) => (isNum(v) ? `${nf(digits).format(v * 100)}%` : null);
/** 2.61 → "up 2.6%", −2.61 → "down 2.6%": the direction is a word, so it cannot get lost with a minus sign. */
export const move = (pct, digits = 1) => {
  if (!isNum(pct)) return null;
  const shown = nf(digits).format(Math.abs(pct));
  return Number(shown.replace(/,/g, '')) === 0 ? 'almost unchanged' : `${pct > 0 ? 'up' : 'down'} ${shown}%`;
};
/** Rupees: full below 1 crore, then crore, then lakh crore. */
export function inr(v) {
  if (!isNum(v)) return null;
  const a = Math.abs(v);
  const s = v < 0 ? '−' : '';
  if (a >= 1e12) return `${s}₹${nf(2).format(a / 1e12)} lakh crore`;
  if (a >= 1e7) return `${s}₹${nf(a >= 1e9 ? 0 : 1).format(a / 1e7)} crore`;
  return `${s}₹${nf(2, Number.isInteger(a) ? 0 : 2).format(a)}`;
}
export const day = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' }) : null);
export const list = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`);
/** Keeps only lines whose value is known: a missing number is left out, never shown as zero. */
export const lines = (...rows) => rows.flat().filter((r) => r && !/\bnull\b|undefined|NaN/.test(r));
