import { formatDateIST, formatNumber, formatRatioPct } from '../utils/format.js';

/** Module 9 wording: what each way of building a portfolio means, and the numbers as sentences. */
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
/** A share as a percentage with a fixed number of decimals, so numbers in one column line up (0.27 → "27.0%"). */
export const pct = (v, digits = 0) => formatRatioPct(v, digits);

export const METHODS = {
  equal: { label: 'Equal split', short: 'The same amount in every stock.', text: 'The same amount in every stock. Simple, and hard to beat, so every other method is compared with it.', example: '₹1,00,000 over 10 stocks: about ₹10,000 each.' },
  min_risk: { label: 'Lowest risk', short: 'The mix with the smallest ups and downs.', text: 'Puts more money in shares that moved calmly over the last 12 months and that tend not to fall together. It aims for the smallest ups and downs, not the highest return.', example: 'A calm power company may get ₹15,000 and a jumpy metals company ₹2,000.' },
  balanced_risk: { label: 'Balanced risk', short: 'Each stock adds about the same risk.', text: 'Gives each stock about the same share of the total risk, so no single share can sink the portfolio. Jumpy shares get less money, calm ones more.', example: 'If one share moves twice as much as another, it gets roughly half the money.' },
  esg_tilt: { label: 'ESG-tilted', short: 'Lowest risk with a higher ESG score.', text: 'The lowest-risk mix whose ESG score is at least 5 points above the equal split’s. Stocks without an ESG score are left out of it.', example: 'If the equal split scores 52, this mix scores at least 57.' },
  max_sharpe: { label: 'Return-chasing', short: 'Trusts last year’s returns.', text: 'Puts the most money in what rose most over the last 12 months, compared with its ups and downs. Shown only in the past-data test, to show what happens when past returns are trusted.', example: '' },
  nifty50: { label: 'NIFTY 50 index', short: 'The market itself.', text: 'The 50 biggest Indian companies, as an index fund would hold them.', example: '' },
};

export const SOURCE = { optimizer: 'Built with the optimizer', suggested: 'Suggested by ECONEX', manual: 'Made by you' };

/** "Current market conditions" in words: which dates, and whether the market is calmer or bumpier than usual. */
export function marketReading(m) {
  if (!m) return null;
  let s = `Risk was measured from prices between ${formatDateIST(m.from)} and ${formatDateIST(m.to)} (${m.days} trading days).`;
  if (isNum(m.marketVolatility) && isNum(m.marketVolatilityTypical)) {
    const r = m.marketVolatility / m.marketVolatilityTypical;
    const mood = r > 1.25 ? 'bumpier than usual' : r < 0.8 ? 'calmer than usual' : 'about as bumpy as usual';
    s += ` Over those 12 months the NIFTY 50 moved ${pct(m.marketVolatility)} a year (its usual since ${new Date(m.marketSince).getFullYear()}: ${pct(m.marketVolatilityTypical)}), so the market has been ${mood}.`;
  }
  if (isNum(m.avgCorrelation)) {
    const together = m.avgCorrelation > 0.5 ? 'often moved together, so spreading the money helps less' : m.avgCorrelation > 0.25 ? 'partly moved together' : 'mostly moved independently, so spreading the money helps';
    s += ` These shares ${together}.`;
  }
  return s;
}

/** One mix in a sentence, for a beginner. */
export function mixReading(r, amount) {
  if (!r?.facts) return null;
  const f = r.facts;
  return `In a typical year this mix moved about ${pct(f.volatility)} up or down. Its worst fall over the last 3 years was ${pct(Math.abs(f.worstFall))}: ₹${formatNumber(amount, 0)} would have dropped to about ₹${formatNumber(amount * (1 + f.worstFall), 0)} before recovering.`;
}

/** The limits ECONEX had to loosen, and stocks it could not use. */
export function leftOutReading(res, names = {}) {
  const out = [...(res.limits?.notes ?? [])];
  if (res.leftOut?.length) out.push(`Left out because they have less than 12 months of prices: ${res.leftOut.map((s) => names[s] ?? s).join(', ')}.`);
  return out;
}

/** The past-data test in two or three sentences. */
export function pastReading(d) {
  const by = Object.fromEntries(d.methods.map((m) => [m.model, m.results]));
  const eq = by.equal?.all;
  if (!eq) return null;
  const parts = [`Each month from ${formatDateIST(d.info.from)} to ${formatDateIST(d.info.to)}, every method built a portfolio from what was known that day, after 0.2% trading costs.`];
  for (const m of ['min_risk', 'balanced_risk', 'max_sharpe']) {
    const r = by[m];
    if (!r?.vsEqual) continue;
    const v = r.vsEqual;
    const calmer = v.volatility.ci95[1] < 0 ? 'clearly calmer' : v.volatility.ci95[0] > 0 ? 'clearly bumpier' : 'about as bumpy';
    const better = (v.returnPerRisk.pHolm ?? v.returnPerRisk.p) < 0.05 ? (v.returnPerRisk.diff > 0 ? 'a clearly better' : 'a clearly worse') : 'no clearly different';
    parts.push(`${METHODS[m].label} was ${calmer} than the equal split, with ${better} return for its risk (${pct(r.all.perYear, 1)} a year against ${pct(eq.perYear, 1)}).`);
  }
  const n = by.nifty50?.all;
  if (n && eq.perYear > n.perYear) parts.push(`Even the equal split made ${pct(eq.perYear, 1)} a year against the NIFTY 50’s ${pct(n.perYear, 1)}. Part of that gap is not real: the test only includes companies that are still listed today, so do not expect it in the future.`);
  return parts.join(' ');
}
