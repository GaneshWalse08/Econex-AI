/** Plain-language readings for Module 6 (news sentiment) and Module 7 (news impact). Numbers come from the API. */
import { formatDateTimeIST, formatNumber } from '../utils/format.js';

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

export const SENTIMENT = {
  positive: { label: 'Good news', tone: 'success' },
  neutral: { label: 'Neutral', tone: 'neutral' },
  negative: { label: 'Bad news', tone: 'danger' },
};

export const MODEL_TERM = { vader: 'vader', logistic_regression: 'tfidf', finbert_zero_shot: 'finbert', finbert: 'finbert' };

/** −1 … +1 mood score as words. */
export function moodText(score) {
  if (!isNum(score)) return '—';
  const w = score >= 0.2 ? 'mostly good' : score <= -0.2 ? 'mostly bad' : 'mixed or neutral';
  return `${score > 0 ? '+' : score < 0 ? '−' : ''}${formatNumber(Math.abs(score), 2)} (${w})`;
}

const share = (n, total) => (total ? `${Math.round((100 * n) / total)}%` : '—');

/** "120 headlines: 45 good (38%), 60 neutral (50%), 15 bad (13%). Good news outnumbered bad 3 to 1." */
export function mixReading(mix) {
  if (!mix?.total) return 'No headlines in this period.';
  const { total, positive = 0, neutral = 0, negative = 0, unscored = 0 } = mix;
  let s = `${total} headline${total === 1 ? '' : 's'}: ${positive} good (${share(positive, total)}), ${neutral} neutral (${share(neutral, total)}), ${negative} bad (${share(negative, total)}).`;
  if (positive && negative) {
    const r = positive / negative;
    if (r >= 1.5) s += ` Good news outnumbered bad ${formatNumber(r, 1)} to 1.`;
    else if (r <= 1 / 1.5) s += ` Bad news outnumbered good ${formatNumber(1 / r, 1)} to 1.`;
    else s += ' Good and bad news were roughly balanced.';
  }
  if (unscored) s += ` ${unscored} not read yet.`;
  return s;
}

/** The list a world article came from. */
export const CATEGORY = { forex: 'Currencies', crypto: 'Crypto', merger: 'Mergers' };

/** How much is stored, and whether both sources are delivering. */
export function feedReading(d) {
  let s = `${formatNumber(d.stored, 0)} articles stored, ${formatNumber(d.today, 0)} of them published today.`;
  if (!d.lastRuns?.world) s += ' World news from Finnhub is not connected yet, so only Indian news arrives.';
  else if (d.lastRuns.world.status !== 'completed') s += ' The latest world news collection failed; it will be tried again.';
  else s += ` World news last updated ${formatDateTimeIST(d.lastRuns.world.startedAt)} IST.`;
  return s;
}

export const SECTOR_MOOD = {
  good: { label: 'Mostly good news', tone: 'success' },
  bad: { label: 'Mostly bad news', tone: 'danger' },
  mixed: { label: 'Mixed or neutral news', tone: 'neutral' },
  too_few: { label: 'Too few headlines', tone: 'warning' },
};

export const SECTOR_MATCH = {
  same: 'Prices moved the same way',
  opposite: 'Prices moved the other way',
  flat: 'Prices hardly moved',
  waiting: 'Waiting for the closing price',
};

/** One sentence per sector: the news mood next to what Rs 10,000 in the sector did. Never says "because". */
export function sectorReading(s) {
  const mood = { good: 'News was mostly good.', bad: 'News was mostly bad.', mixed: 'News was mixed or neutral.', too_few: 'Too few headlines to judge the mood.' }[s.mood];
  if (!isNum(s.movePct)) return `${mood} There is no closing price for this period yet.`;
  if (s.sector === 'Whole market') return `${mood} The NIFTY 50 ${s.movePct >= 0 ? 'rose' : 'fell'} ${formatNumber(Math.abs(s.movePct), 2)}%.`;
  return `${mood} ₹10,000 spread equally over its shares would have become about ₹${formatNumber(10000 * (1 + s.movePct / 100), 0)}.`;
}

export function sectorsReading(d) {
  const named = (m) => d.sectors.filter((s) => s.mood === m).map((s) => s.sector);
  const [good, bad] = [named('good'), named('bad')];
  const parts = [];
  if (good.length) parts.push(`Mostly good news: ${good.join('; ')}.`);
  if (bad.length) parts.push(`Mostly bad news: ${bad.join('; ')}.`);
  if (!parts.length) parts.push('No sector had a clearly good or bad mood in this period.');
  if (d.openDays) parts.push('The newest day has no closing price yet, so only its news is counted.');
  return parts.join(' ');
}

/** Says nothing about a pattern until enough cases exist. */
export function recordReading(r) {
  if (r.same == null) return `not enough data yet (${r.cases} of ${r.needed} clear cases).`;
  return `news mood and price pointed the same way in ${r.same} of ${r.cases} cases (${Math.round((100 * r.same) / r.cases)}%). 50% would be a coin toss.`;
}

/** What the last collection run managed, without hiding an incomplete one. */
export function collectionReading(run) {
  if (!run) return 'No live collection has run yet.';
  const when = run.lastSuccessAt ? `New headlines last arrived from ${run.provider} on ${formatDateTimeIST(run.lastSuccessAt)} IST.` : `${run.provider} has not delivered any headlines yet.`;
  const why = {
    quota_exhausted: ' The provider’s daily request limit is used up, so some news is missing; it resets at 5:30 am IST.',
    failed: ' The latest attempt failed; it will be tried again.',
  }[run.status] ?? (run.caughtUp ? '' : ' The latest run could not fetch everything new, so some news is missing for now; later runs continue where it stopped.');
  return when + why;
}

/** The collection numbers as sentences; says so when part of the feed was never asked for. */
export function coverageReading(s) {
  if (!s?.companies?.total) return null;
  const { companies: c, feed: f } = s;
  let out = `${c.about} of ${c.total} companies had news about them in the last ${c.days} days.`;
  if (isNum(f.share)) {
    out += ` ECONEX received ${formatNumber(f.received, 0)} of the ${formatNumber(f.listed, 0)} articles its news service listed.`;
    if (f.waiting) out += ` ${formatNumber(f.waiting, 0)} are still to be fetched.`;
  }
  if (f.periodsNotAsked) out += ` ${f.periodsNotAsked} time period${f.periodsNotAsked === 1 ? ' has' : 's have'} not been checked yet.`;
  return out;
}

/** Why ECONEX linked an article to a company: the matching evidence in words. */
export function linkReason(a) {
  if (!a.matchedName) return null;
  const name = `“${a.matchedName}”`;
  return {
    named_in_headline: `Linked because the headline names ${name}.`,
    round_up_headline: `Headline names ${name}, but it is a list or market round-up.`,
    headline_lists_companies: `Headline names ${name} among several companies.`,
    market_index_headline: `Headline is about the market and names ${name}.`,
    named_in_text_only: `${name} appears only in the article’s text, not the headline.`,
  }[a.rule] ?? null;
}
