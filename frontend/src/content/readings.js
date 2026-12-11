/**
 * “Right now” sentences: turn the CURRENT numbers into one plain sentence for newcomers.
 * Pure functions (unit-tested). They describe what happened; they never predict or advise.
 * Every function returns null when the data needed is missing, so nothing is ever invented.
 */
import { formatNumber, formatPct } from '../utils/format.js';

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
/** Unsigned percentage for use after a verb (“rose 0.79%”). */
const absPct = (v) => formatPct(Math.abs(v)).replace('+', '');
const dir = (pct) => (pct > 0 ? 'rose' : pct < 0 ? 'fell' : 'was unchanged');

/** “NIFTY 50 rose 0.79% and SENSEX rose 0.93%: a positive day for large Indian companies.” */
export function indicesReading(indices) {
  const pick = (sym) => indices?.find((i) => i.symbol === sym);
  const nifty = pick('^NSEI');
  const sensex = pick('^BSESN');
  if (!nifty || !isNum(nifty.changePct)) return null;
  let s = `NIFTY 50 ${dir(nifty.changePct)} ${absPct(nifty.changePct)}`;
  if (sensex && isNum(sensex.changePct)) s += ` and SENSEX ${dir(sensex.changePct)} ${absPct(sensex.changePct)}`;
  const a = Math.abs(nifty.changePct);
  const size = a < 0.25 ? 'a nearly flat day' : a < 1 ? 'a modest move' : a < 2 ? 'a fairly big move' : 'a very big move';
  return `${s}: ${size} for large Indian companies${nifty.changePct > 0 && a >= 0.25 ? ' (prices went up)' : nifty.changePct < 0 && a >= 0.25 ? ' (prices went down)' : ''}.`;
}

/** Large vs mid-sized companies. */
export function broadReading(indices) {
  const nifty = indices?.find((i) => i.symbol === '^NSEI');
  const mid = indices?.find((i) => i.symbol === '^NSEMDCP50');
  if (!nifty || !mid || !isNum(nifty.changePct) || !isNum(mid.changePct)) return null;
  const gap = mid.changePct - nifty.changePct;
  if (Math.abs(gap) < 0.25) return `Large (NIFTY 50: ${formatPct(nifty.changePct)}) and mid-sized companies (Midcap 50: ${formatPct(mid.changePct)}) moved by similar amounts.`;
  return gap > 0
    ? `Mid-sized companies (${formatPct(mid.changePct)}) did better than the largest ones (${formatPct(nifty.changePct)}).`
    : `The largest companies (${formatPct(nifty.changePct)}) did better than mid-sized ones (${formatPct(mid.changePct)}).`;
}

/** Best and worst official sector index. */
export function sectorIndicesReading(sectorIdx) {
  const valid = (sectorIdx ?? []).filter((i) => isNum(i.changePct));
  if (valid.length < 2) return null;
  const sorted = [...valid].sort((a, b) => b.changePct - a.changePct);
  const up = valid.filter((i) => i.changePct > 0).length;
  return `${up} of ${valid.length} sector indices rose. Strongest: ${sorted[0].name} (${formatPct(sorted[0].changePct)}); weakest: ${sorted.at(-1).name} (${formatPct(sorted.at(-1).changePct)}).`;
}

/** “85 of 146 stocks rose (58%) — more risers than fallers, so the gain was fairly broad.” */
export function breadthReading(breadth) {
  const { advances, declines, total } = breadth ?? {};
  if (!isNum(advances) || !isNum(declines) || !total) return null;
  const share = Math.round((advances / total) * 100);
  let tone;
  if (share >= 70) tone = 'a clearly broad-based rise: most stocks went up';
  else if (share >= 55) tone = 'more risers than fallers, so the rise was fairly broad';
  else if (share > 45) tone = 'risers and fallers were roughly balanced: a mixed day';
  else if (share > 30) tone = 'more fallers than risers';
  else tone = 'a clearly broad-based fall: most stocks went down';
  return `${advances} of ${total} stocks rose (${share}%) and ${declines} fell: ${tone}.`;
}

/** India VIX with the commonly used rule-of-thumb bands. */
export function vixReading(volatility) {
  const vix = volatility?.indiaVix;
  if (!isNum(vix)) return null;
  const band = vix < 15 ? 'the calm range (below 15)' : vix <= 20 ? 'the normal range (15–20)' : 'the nervous range (above 20)';
  let s = `India VIX is ${formatNumber(vix)}, in ${band} by the usual rule of thumb`;
  const rv = volatility?.nifty20dRealizedVolPct;
  if (isNum(rv)) {
    s += rv > vix
      ? `. Prices actually swung more over the last 20 days (${formatNumber(rv)}%) than traders now expect`
      : `. Traders expect slightly bigger swings ahead than the last 20 days showed (${formatNumber(rv)}%)`;
  }
  return `${s}.`;
}

/** Top mover in a list. */
export function moversReading(rows, kind) {
  const top = rows?.[0];
  if (!top || !isNum(top.changePct)) return null;
  const verb = kind === 'gainers' ? 'rose the most' : 'fell the most';
  return `${top.symbol} (${top.name ?? top.symbol}) ${verb}, ${formatPct(top.changePct)} since the previous close.`;
}

/** Best and worst sector by the equal-weighted average. */
export function sectorReading(sectors) {
  const valid = (sectors ?? []).filter((s) => isNum(s.avgChangePct));
  if (valid.length < 2) return null;
  const sorted = [...valid].sort((a, b) => b.avgChangePct - a.avgChangePct);
  const up = valid.filter((s) => s.avgChangePct > 0).length;
  return `${up} of ${valid.length} sectors rose on average. ${sorted[0].sector} led (${formatPct(sorted[0].avgChangePct)}); ${sorted.at(-1).sector} lagged (${formatPct(sorted.at(-1).avgChangePct)}).`;
}

/** Stock: today’s move vs its 52-week range. */
export function quoteReading(quote, risk) {
  if (!quote || !isNum(quote.changePct)) return null;
  let s = `The share ${dir(quote.changePct)} ${absPct(quote.changePct)} since the previous close`;
  const lo = risk?.low52w;
  const hi = risk?.high52w;
  if (isNum(lo) && isNum(hi) && hi > lo && isNum(quote.last)) {
    const pos = Math.round(((quote.last - lo) / (hi - lo)) * 100);
    const where = pos >= 80 ? 'near the top of' : pos <= 20 ? 'near the bottom of' : 'in the middle part of';
    s += `, and the price is ${where} its range for the past year (${Math.max(0, Math.min(100, pos))}% of the way from the 1-year low to the 1-year high)`;
  }
  return `${s}.`;
}

/** Stock: 1-year return and drawdown in words. */
export function performanceReading(performance, risk) {
  const y = performance?.['1Y']?.returnPct;
  if (!isNum(y)) return null;
  let s = `Over the last year the share ${y >= 0 ? 'gained' : 'lost'} ${absPct(y)} including dividends`;
  if (isNum(risk?.currentDrawdownPct) && risk.currentDrawdownPct < -1) s += `, and it is currently ${absPct(risk.currentDrawdownPct)} below its highest-ever close in the stored history`;
  return `${s}.`;
}

/** Stock: volatility compared with the NIFTY rule of thumb. */
export function riskReading(risk) {
  const v = risk?.realizedVol1yPct;
  if (!isNum(v)) return null;
  const level = v < 20 ? 'relatively steady for an individual share' : v < 35 ? 'moderately bumpy' : 'very bumpy';
  return `Its price swung about ${formatNumber(v)}% a year over the last year: ${level}. For comparison, the NIFTY 50 index as a whole has usually swung roughly 10–20% a year.`;
}
