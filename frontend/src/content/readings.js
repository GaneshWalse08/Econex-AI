/**
 * “Today” sentences: turn the CURRENT numbers into short, plain sentences for beginners.
 * Pure functions (unit-tested). They describe what happened; they never predict or advise.
 * Every function returns null when the numbers it needs are missing, so nothing is invented.
 */
import { formatDateIST, formatIndianCompact, formatNumber, formatPct, formatPrice } from '../utils/format.js';

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
/** Unsigned percentage for use after a verb (“went up 0.79%”). */
const absPct = (v) => formatPct(Math.abs(v)).replace('+', '');
const upDown = (pct) => (pct > 0 ? 'went up' : pct < 0 ? 'went down' : 'did not change');
const rupees = (v) => `₹${formatPrice(v)}`;
const rupees0 = (v) => `₹${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(v)}`;
const day = (isoDate) => formatDateIST(`${isoDate}T12:00:00Z`);

// ── Market pages ─────────────────────────────────────────────────────────────

export function indicesReading(indices) {
  const pick = (sym) => indices?.find((i) => i.symbol === sym);
  const nifty = pick('^NSEI');
  const sensex = pick('^BSESN');
  if (!nifty || !isNum(nifty.changePct)) return null;
  let s = `NIFTY 50 ${upDown(nifty.changePct)} ${absPct(nifty.changePct)}`;
  if (sensex && isNum(sensex.changePct)) s += ` and SENSEX ${upDown(sensex.changePct)} ${absPct(sensex.changePct)}`;
  const a = Math.abs(nifty.changePct);
  const dir = nifty.changePct > 0 ? 'up' : 'down';
  const size = a < 0.25 ? 'Prices hardly changed.'
    : a < 1 ? `A normal day, with prices slightly ${dir}.`
      : a < 2 ? `A fairly big ${nifty.changePct > 0 ? 'rise' : 'fall'} for one day.`
        : `A very big ${nifty.changePct > 0 ? 'rise' : 'fall'} for one day.`;
  return `${s}. ${size}`;
}

export function broadReading(indices) {
  const nifty = indices?.find((i) => i.symbol === '^NSEI');
  const mid = indices?.find((i) => i.symbol === '^NSEMDCP50');
  if (!nifty || !mid || !isNum(nifty.changePct) || !isNum(mid.changePct)) return null;
  const gap = mid.changePct - nifty.changePct;
  if (Math.abs(gap) < 0.25) return `Big companies (NIFTY 50: ${formatPct(nifty.changePct)}) and medium-sized companies (Midcap 50: ${formatPct(mid.changePct)}) did about the same.`;
  return gap > 0
    ? `Medium-sized companies (Midcap 50: ${formatPct(mid.changePct)}) did better than the biggest companies (NIFTY 50: ${formatPct(nifty.changePct)}).`
    : `The biggest companies (NIFTY 50: ${formatPct(nifty.changePct)}) did better than medium-sized ones (Midcap 50: ${formatPct(mid.changePct)}).`;
}

export function sectorIndicesReading(sectorIdx) {
  const valid = (sectorIdx ?? []).filter((i) => isNum(i.changePct));
  if (valid.length < 2) return null;
  const sorted = [...valid].sort((a, b) => b.changePct - a.changePct);
  const up = valid.filter((i) => i.changePct > 0).length;
  return `${up} of ${valid.length} business types went up. Best: ${sorted[0].name} (${formatPct(sorted[0].changePct)}). Worst: ${sorted.at(-1).name} (${formatPct(sorted.at(-1).changePct)}).`;
}

export function breadthReading(breadth) {
  const { advances, declines, total } = breadth ?? {};
  if (!isNum(advances) || !isNum(declines) || !total) return null;
  const share = Math.round((advances / total) * 100);
  const tone = share >= 70 ? 'Most companies went up: a strong day across the market.'
    : share >= 55 ? 'So more companies rose than fell.'
      : share > 45 ? 'About as many rose as fell: a mixed day.'
        : share > 30 ? 'So more companies fell than rose.'
          : 'Most companies went down: a weak day across the market.';
  return `${advances} of our ${total} companies went up (${share}%) and ${declines} went down. ${tone}`;
}

export function vixReading(volatility) {
  const vix = volatility?.indiaVix;
  if (!isNum(vix)) return null;
  const zone = vix < 15 ? 'the calm zone (below 15): investors are not expecting big jumps right now'
    : vix <= 20 ? 'the normal zone (15–20)'
      : 'the nervous zone (above 20): investors expect bigger ups and downs';
  return `India VIX is ${formatNumber(vix)}. That is in ${zone} (rule of thumb).`;
}

export function moversReading(rows, kind) {
  const top = rows?.[0];
  if (!top || !isNum(top.changePct)) return null;
  const verb = kind === 'gainers' ? 'went up the most' : 'went down the most';
  return `${top.symbol} (${top.name ?? top.symbol}) ${verb}: ${formatPct(top.changePct)}. A share that cost ₹100 at the previous close would now cost about ${rupees(100 * (1 + top.changePct / 100))}.`;
}

export function sectorReading(sectors) {
  const valid = (sectors ?? []).filter((s) => isNum(s.avgChangePct));
  if (valid.length < 2) return null;
  const sorted = [...valid].sort((a, b) => b.avgChangePct - a.avgChangePct);
  const up = valid.filter((s) => s.avgChangePct > 0).length;
  return `${up} of ${valid.length} business types went up on average. Best: ${sorted[0].sector} (${formatPct(sorted[0].avgChangePct)}). Worst: ${sorted.at(-1).sector} (${formatPct(sorted.at(-1).avgChangePct)}).`;
}

// ── Stock page: top cards ────────────────────────────────────────────────────

export function quoteReading(quote, risk) {
  if (!quote || !isNum(quote.changePct)) return null;
  let s = `The price ${upDown(quote.changePct)} ${absPct(quote.changePct)} since the previous trading day.`;
  const lo = risk?.low52w;
  const hi = risk?.high52w;
  if (isNum(lo) && isNum(hi) && hi > lo && isNum(quote.last)) {
    const pos = (quote.last - lo) / (hi - lo);
    const where = pos >= 0.67 ? 'closer to the high end' : pos <= 0.33 ? 'closer to the low end' : 'around the middle';
    s += ` In the last year one share cost as little as ${rupees(lo)} and as much as ${rupees(hi)}. Today’s price is ${where}.`;
  }
  return s;
}

/** “₹10,000 invested … would be about ₹X today.” */
export function tenThousand(returnPct) {
  return isNum(returnPct) ? 10000 * (1 + returnPct / 100) : null;
}

export function performanceReading(performance, risk) {
  const y = performance?.['1Y']?.returnPct;
  if (!isNum(y)) return null;
  let s = `If you had put ₹10,000 into this share one year ago, it would be worth about ${rupees0(tenThousand(y))} today (${formatPct(y)}).`;
  if (isNum(risk?.currentDrawdownPct) && risk.currentDrawdownPct < -1) s += ` Right now the price is ${absPct(risk.currentDrawdownPct)} below its best price in our data.`;
  return s;
}

export function riskReading(risk) {
  const v = risk?.realizedVol1yPct;
  if (!isNum(v)) return null;
  const level = v < 20 ? 'fairly calm for a single share' : v < 35 ? 'medium bumpy' : 'very bumpy';
  return `Over the last year this share’s price moved up and down at about ${formatNumber(v)}% a year. That is ${level}. For comparison, the NIFTY 50 market score usually moves about 10–20% a year.`;
}

// ── Stock page: chart guide ──────────────────────────────────────────────────

export const RANGE_WORDS = {
  '1M': 'the last 1 month', '3M': 'the last 3 months', '6M': 'the last 6 months', '1Y': 'the last 1 year',
  '3Y': 'the last 3 years', '5Y': 'the last 5 years', MAX: 'all the price history we have',
};

export function rangeReading(range, rows) {
  if (!rows?.length) return null;
  return `You are looking at ${RANGE_WORDS[range] ?? range}: from ${day(rows[0].date)} to ${day(rows.at(-1).date)} (${rows.length} trading days). Each candle is one trading day.`;
}

export function trendReading(rows) {
  const valid = (rows ?? []).filter((r) => isNum(r.close));
  if (valid.length < 2) return null;
  const first = valid[0];
  const last = valid.at(-1);
  const pct = (last.close / first.close - 1) * 100;
  const hi = valid.reduce((m, r) => (r.close > m.close ? r : m));
  const lo = valid.reduce((m, r) => (r.close < m.close ? r : m));
  return `In this period the price ${upDown(pct)} from ${rupees(first.close)} to ${rupees(last.close)} (${formatPct(pct)}). Its highest closing price was ${rupees(hi.close)} on ${day(hi.date)}, and its lowest was ${rupees(lo.close)} on ${day(lo.date)}.`;
}

export function ohlcReading(row) {
  if (!row || ![row.open, row.high, row.low, row.close].every(isNum)) return null;
  const diff = row.close - row.open;
  const candle = diff > 0 ? 'It finished higher than it started, so that day’s candle is green.'
    : diff < 0 ? 'It finished lower than it started, so that day’s candle is red.'
      : 'It finished where it started.';
  const vol = isNum(row.volume) ? ` ${formatIndianCompact(row.volume)} shares were traded (Vol).` : '';
  return `On ${day(row.date)}, one share started the day at ${rupees(row.open)} (O = Open), went as high as ${rupees(row.high)} (H = High), as low as ${rupees(row.low)} (L = Low), and finished at ${rupees(row.close)} (C = Close). ${candle}${vol}`;
}

const SMA_SPAN = { 20: '1 month', 50: '2½ months', 200: '10 months' };

export function smaReading(row, n) {
  const v = row?.[`sma${n}`];
  if (!isNum(v)) return `SMA ${n}: not enough price history yet to work out a ${n}-day average.`;
  if (!isNum(row.close)) return null;
  const pct = (row.close / v - 1) * 100;
  const rel = Math.abs(pct) < 0.1 ? 'almost exactly at' : `${absPct(pct)} ${pct > 0 ? 'above' : 'below'}`;
  const meaning = Math.abs(pct) < 0.1 ? '' : pct > 0
    ? ` So today’s price is higher than its average over roughly the last ${SMA_SPAN[n]}.`
    : ` So today’s price is lower than its average over roughly the last ${SMA_SPAN[n]}.`;
  return `SMA ${n} = ${rupees(v)}. This is the average closing price of the last ${n} trading days (about ${SMA_SPAN[n]}). Today’s price (${rupees(row.close)}) is ${rel} this line.${meaning}`;
}

export function smaSummary(row) {
  const ns = [20, 50, 200].filter((n) => isNum(row?.[`sma${n}`]));
  if (!isNum(row?.close) || ns.length < 2) return null;
  const above = ns.filter((n) => row.close > row[`sma${n}`]).length;
  if (above === ns.length) return 'The price is ABOVE all its average lines. That pattern usually describes a share that has been rising.';
  if (above === 0) return 'The price is BELOW all its average lines. That pattern usually describes a share that has been falling.';
  return 'The price is above some average lines and below others. That usually means the short-term and long-term directions are different (for example, a recent bounce after a long fall).';
}

export function bollingerReading(row) {
  if (!row || !isNum(row.bbUpper) || !isNum(row.bbLower) || !isNum(row.close)) return null;
  const where = row.close > row.bbUpper ? 'ABOVE the normal range, which is unusual'
    : row.close < row.bbLower ? 'BELOW the normal range, which is unusual'
      : (row.close - row.bbLower) / (row.bbUpper - row.bbLower) < 0.2 ? 'inside the range, near its bottom'
        : (row.close - row.bbLower) / (row.bbUpper - row.bbLower) > 0.8 ? 'inside the range, near its top'
          : 'comfortably inside the range';
  return `Bollinger bands: the recent “normal range” is ${rupees(row.bbLower)} to ${rupees(row.bbUpper)}. Today’s price (${rupees(row.close)}) is ${where}.`;
}

export function rsiReading(row) {
  const v = row?.rsi14;
  if (!isNum(v)) return null;
  if (v >= 70) return `RSI is ${formatNumber(v, 1)}: high (above 70). The price has risen very fast recently.`;
  if (v <= 30) return `RSI is ${formatNumber(v, 1)}: low (below 30). The price has fallen very fast recently.`;
  return `RSI is ${formatNumber(v, 1)}: normal (between 30 and 70). The price has not been rising or falling unusually fast.`;
}

export function macdReading(row) {
  if (!row || !isNum(row.macd) || !isNum(row.signal)) return null;
  return row.macd > row.signal
    ? `The blue line (${formatNumber(row.macd)}) is above the orange line (${formatNumber(row.signal)}): the price has recently been gaining speed upward.`
    : `The blue line (${formatNumber(row.macd)}) is below the orange line (${formatNumber(row.signal)}): the recent upward push has been fading.`;
}

export function drawdownReading(row) {
  const d = row?.drawdownPct;
  if (!isNum(d)) return null;
  if (d > -1) return 'The price is at, or very close to, its best price in our data.';
  return `The price is ${absPct(d)} below its best closing price in our data. ₹10,000 of shares bought at that best price would be worth about ${rupees0(tenThousand(d))} now.`;
}

// ── Financial health & ESG (Phase 3) ─────────────────────────────────────────

/** Where a 0–100 peer-relative score sits, in words. */
export function scoreBand(score) {
  if (!isNum(score)) return null;
  if (score >= 70) return 'well above average for similar companies';
  if (score >= 55) return 'a little above average for similar companies';
  if (score > 45) return 'about average for similar companies';
  if (score > 30) return 'a little below average for similar companies';
  return 'well below average for similar companies';
}

/** Peer-relative component value (z-like: 0 = average). */
export function componentWord(v) {
  if (!isNum(v)) return null;
  if (v >= 0.5) return 'better than most peers';
  if (v > -0.5) return 'about average';
  return 'weaker than most peers';
}

const FQ_PARTS = { profitability: 'profit', stability: 'safety from debt', growth: 'growth', valuation: 'price for what it earns' };

export function financialQualityReading(fq) {
  if (!fq || !isNum(fq.score)) return null;
  const parts = Object.entries(fq.components ?? {}).filter(([, v]) => isNum(v));
  const best = parts.length ? parts.reduce((a, b) => (b[1] > a[1] ? b : a)) : null;
  const worst = parts.length ? parts.reduce((a, b) => (b[1] < a[1] ? b : a)) : null;
  let s = `Financial health is ${formatNumber(fq.score, 0)} out of 100: ${scoreBand(fq.score)}.`;
  if (best && worst && best[0] !== worst[0]) {
    s += ` Its strongest side is ${FQ_PARTS[best[0]]}; its weakest is ${FQ_PARTS[worst[0]]}.`;
  }
  return s;
}

export function esgScoreReading(latest) {
  if (!latest) return null;
  if (!latest.rated) {
    return `Not rated for ${latest.fiscalYear}: the company reported ${formatNumber((latest.completeness ?? 0) * 100, 0)}% of the information we score, which is too little to compare fairly.`;
  }
  if (!isNum(latest.esgScore)) return null;
  const p = latest.pillars ?? {};
  const named = [['E', 'environment'], ['S', 'people'], ['G', 'how it is run']]
    .filter(([k]) => isNum(p[k]?.adjusted));
  const best = named.length ? named.reduce((a, b) => (p[b[0]].adjusted > p[a[0]].adjusted ? b : a)) : null;
  let s = `ESG score ${formatNumber(latest.esgScore, 0)} out of 100 for ${latest.fiscalYear}: ${scoreBand(latest.esgScore)}.`;
  if (best) s += ` Its strongest part is ${best[1]} (${best[0]} ${formatNumber(p[best[0]].adjusted, 0)}).`;
  if (isNum(latest.rank) && isNum(latest.rankOf)) s += ` Rank ${latest.rank} of ${latest.rankOf} companies with data.`;
  return s;
}

export function reliabilityReading(q) {
  if (!q || !isNum(q.reliabilityScore)) return null;
  const meaning = q.band === 'High' ? 'you can lean on these numbers'
    : q.band === 'Medium' ? 'usable, but check the warnings' : 'treat these numbers with caution';
  const warnings = (q.issues ?? []).filter((i) => i.severity === 'warning').length;
  return `Data reliability ${formatNumber(q.reliabilityScore, 0)} out of 100 (${q.band}): ${meaning}.${warnings ? ` ${warnings} warning${warnings > 1 ? 's' : ''} to check.` : ''}`;
}

export function coverageReading(cov) {
  if (!cov || !isNum(cov.universe)) return null;
  if (!cov.withData) return `No company has ESG data loaded yet (0 of ${cov.universe}). Nothing is scored until real reports are loaded.`;
  return `${cov.withData} of ${cov.universe} companies have ESG data loaded; ${cov.rated} reported enough to be rated.`;
}
