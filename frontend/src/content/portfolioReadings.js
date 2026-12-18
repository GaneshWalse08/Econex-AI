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
  return `In a typical year this mix moved about ${pct(f.volatility)} up or down. Its worst fall over the last 3 years was ${pct(Math.abs(f.worstFall))}: ₹${formatNumber(amount, 0)} would have dropped to about ₹${formatNumber(amount * (1 + f.worstFall), 0)}.`;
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

/** Goals for improving a saved portfolio. `warn` is shown next to a goal the past test did not support. */
export const GOALS = {
  balanced_risk: { label: 'Balanced risk', text: METHODS.balanced_risk.text },
  min_risk: { label: 'Lowest risk', text: METHODS.min_risk.text },
  esg_tilt: { label: 'ESG-tilted', text: METHODS.esg_tilt.text },
  equal: { label: 'Equal split', text: METHODS.equal.text },
  max_sharpe: {
    label: 'Highest past return per risk',
    text: 'Puts the most money in the shares that earned most over the last 3 years for their ups and downs.',
    warn: 'Careful: this trusts past returns. In the 2018–2026 test it was not clearly better than an equal split, and it traded about 7 times as much.',
  },
};

const rupee = (v) => `₹${formatNumber(v, 0)}`;
const longest = (o) => (o ? Object.values(o.periods).filter((p) => p.count > 0).sort((a, b) => b.years - a.years)[0] : null);

/** The same goals in everyday words: `goal` on the improve page, `mix` where a new portfolio is built. */
export const CHOICES = {
  balanced_risk: { goal: 'Balance it', mix: 'Balanced', plain: 'No single company can hurt you too much. A good place to start.' },
  min_risk: { goal: 'Make it calmer', mix: 'Calmest', plain: 'Aims for the smallest ups and downs. More money in steady shares.' },
  esg_tilt: { goal: 'Make it greener', mix: 'Greener', plain: 'Calm, but with a better ESG score: kinder to people and nature.' },
  equal: { goal: 'Split it equally', mix: 'Equal', plain: 'The same amount of money in every company.' },
  max_sharpe: { goal: 'Follow past winners', mix: 'Past winners', plain: 'More money in shares that did best in the last 3 years.', warn: GOALS.max_sharpe.warn },
};

const changes = (n) => `${n} ${n === 1 ? 'change' : 'changes'}`;

/** The answer in one line: is a change worth a look, and what does it do? Fixed rules on the numbers shown. */
export function improveHeadline(d) {
  const b = d.before.facts;
  const a = d.after.facts;
  const n = d.trades.filter((t) => t.action !== 'keep').length;
  if (!n) return { title: 'Your portfolio is already fine for this goal', text: 'You do not need to sell or buy anything.' };
  if (d.turnover < 0.03) return { title: 'Your portfolio is already very close to this goal', text: 'The changes below are small. You can leave it as it is.' };
  if (!b) return { title: `${changes(n)} would bring your portfolio to this goal`, text: 'See what to sell and buy below.' };
  const calm = b.volatility - a.volatility;
  const esg = isNum(a.esgScore) && isNum(b.esgScore) ? a.esgScore - b.esgScore : 0;
  if (calm > 0.005) return { title: `${changes(n)} can make your portfolio calmer${esg >= 0.5 ? ' and greener' : ''}`, text: `In the past it would have moved up and down by about ${pct(a.volatility)} a year, instead of ${pct(b.volatility)}.` };
  if (esg >= 0.5) return { title: `${changes(n)} can make your portfolio greener`, text: `Its ESG score would go from ${b.esgScore.toFixed(0)} to ${a.esgScore.toFixed(0)}.${calm < -0.005 ? ' But it would have had bigger ups and downs.' : ''}` };
  return calm < -0.005
    ? { title: 'These changes would not make your portfolio calmer', text: 'For this goal the new mix had bigger ups and downs in the past. Keeping what you have, or another goal, may suit you better.' }
    : { title: 'These changes would make little difference', text: 'The new mix moved about as much as yours in the past. You can leave your portfolio as it is.' };
}

/** Said on the page itself when the new mix is less green than the old one. */
export function lowerEsgNote(d) {
  const b = d.before.facts?.esgScore;
  const a = d.after.facts?.esgScore;
  return isNum(a) && isNum(b) && b - a >= 0.5 ? `the ESG score goes down a little, from ${b.toFixed(0)} to ${a.toFixed(0)}. Choose “Make it greener” if that matters to you.` : null;
}

/** Why one share is sold or bought: the first fixed rule that fits, with its own numbers. */
export function changeReason(t, d) {
  const held = d.before.holdings.find((h) => h.symbol === t.symbol);
  const money = held && d.valueNow ? held.value / d.valueNow : 0;
  const risk = d.before.facts?.riskShare?.[t.symbol];
  const limit = d.limits;
  const sector = d.sectors?.[t.symbol];
  const sectorMoney = d.before.facts?.sectors?.find((s) => s.sector === sector)?.weight ?? 0;
  if (t.action === 'sell') {
    if (d.dropped?.includes(t.symbol)) return 'You chose to take it out.';
    if (isNum(limit?.maxStock) && money > limit.maxStock + 0.005) return `${pct(money)} of your money is in this one company. That is above the ${pct(limit.maxStock)} limit: if it falls, you lose a lot at once.`;
    if (isNum(limit?.maxSector) && sectorMoney > limit.maxSector + 0.005) return `${pct(sectorMoney)} of your money is in one business type (${sector}). That is above the ${pct(limit.maxSector)} limit: such companies often fall together.`;
    if (d.goal === 'equal') return 'You have more money in it than in an equal split.';
    if (d.goal === 'esg_tilt') return 'A calm mix with a better ESG score needs less of it.';
    if (isNum(risk) && risk > money * 1.15) return `It jumps around a lot: it causes ${pct(risk)} of the ups and downs with only ${pct(money)} of your money.`;
    if (d.goal === 'max_sharpe') return 'For its ups and downs, it did less well in the past than the others.';
    return 'This frees money to spread the risk better over your other shares.';
  }
  if (d.added?.includes(t.symbol)) return 'You chose to add it.';
  if (d.goal === 'equal') return 'You have less money in it than in an equal split.';
  if (d.goal === 'esg_tilt') return 'More of it helps to reach a calm mix with a better ESG score.';
  if (isNum(risk) && risk < money * 0.85) return `It is one of your calmer shares: it causes only ${pct(risk)} of the ups and downs with ${pct(money)} of your money.`;
  if (d.goal === 'max_sharpe') return 'For its ups and downs, it did better in the past than the others. That may not continue.';
  return 'More money here spreads the risk better over your shares.';
}

/** Honest note when the calmer mix grew less (or more) in the past. */
export function pastGrowthNote(d) {
  const lb = longest(d.outcomes?.before);
  const la = d.outcomes?.after?.periods?.[lb?.years];
  if (!lb || !la?.count || Math.abs(la.typical - lb.typical) <= 0.02 * lb.typical) return null;
  const years = `${lb.years} ${lb.years === 1 ? 'year' : 'years'}`;
  return la.typical < lb.typical
    ? `in a typical ${years} in the past, your portfolio as it is grew more (${rupee(d.total)} became ${rupee(lb.typical)}, against ${rupee(la.typical)} after the changes). The changes aim for less risk, not more profit.`
    : `in a typical ${years} in the past, the new mix grew more (${rupee(d.total)} became ${rupee(la.typical)}, against ${rupee(lb.typical)} as it is). That is no promise for the future.`;
}

/** Notes about what could not be changed or had to be loosened. */
export function improveNotes(d) {
  const out = [...(d.limits?.notes ?? [])];
  const n = d.names ?? {};
  if (d.stuck?.length) out.push(`Left exactly as they are, because they have less than 12 months of prices: ${d.stuck.map((s) => n[s] ?? s).join(', ')}.`);
  if (d.after.notBought?.length) out.push(`Not bought, because one share costs more than its part of the money: ${d.after.notBought.map((s) => n[s] ?? s).join(', ')}.`);
  return out;
}

/** Where today's portfolio sits against the efficient frontier, in one sentence. */
export function frontierReading(f) {
  const b = f.points.before;
  if (!b || f.curve.length < 2) return null;
  const c = f.curve;
  const i = c.findIndex((p) => p.ret >= b.ret);
  if (i <= 0) return i === 0 ? 'Your portfolio today is close to the calmest mix these shares allowed in the past.' : 'Your portfolio today had a higher past return than any mix within your limits, because it holds more of some shares than the limits allow.';
  const t = (b.ret - c[i - 1].ret) / (c[i].ret - c[i - 1].ret || 1);
  const needed = c[i - 1].risk + t * (c[i].risk - c[i - 1].risk);
  const extra = b.risk - needed;
  return extra > 0.01
    ? `Your portfolio today had ${pct(b.risk, 1)} ups and downs a year for a past return of ${pct(b.ret, 1)} a year. A mix of the same shares had the same past return with about ${pct(needed, 1)}: ${(extra * 100).toFixed(1)} percentage points less ups and downs.`
    : 'Your portfolio today is close to the line: for its past return, it took little more risk than needed.';
}
