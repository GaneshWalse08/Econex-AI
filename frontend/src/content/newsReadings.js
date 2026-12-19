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

/** How much is stored, and whether the sources are delivering. */
export function feedReading(d) {
  let s = `${formatNumber(d.stored, 0)} articles stored, ${formatNumber(d.today, 0)} of them published today.`;
  if (!d.lastRuns?.world && !d.lastRuns?.india && d.lastRuns?.gdelt) s += ` Last updated ${formatDateTimeIST(d.lastRuns.gdelt)} IST.`;
  else if (!d.lastRuns?.world) s += ' World news from Finnhub is not connected yet, so only Indian news arrives.';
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

/** Past test of mood against price. The match rate is compared with what unrelated news and prices would give, not with a flat 50%. */
export function pastReading(r) {
  if (r?.same == null) return `not enough data (${r?.cases ?? 0} of ${r?.needed ?? 30} clear cases).`;
  const [lo, hi] = r.ci95;
  const pct = (v) => `${formatNumber(100 * v, 0)}%`;
  const verdict = lo > r.byChance ? 'That is more than luck explains.' : hi < r.byChance ? 'That is less than luck would give.' : 'That is no better than luck.';
  return `news mood and price pointed the same way in ${formatNumber(r.same, 0)} of ${formatNumber(r.cases, 0)} cases (${pct(r.same / r.cases)}). By pure luck it would be about ${pct(r.byChance)}. ${verdict}`;
}

/** Strength of the link between mood and move, in words. A range that includes 0 means no clear link. */
export function linkReading(c) {
  if (!c) return 'Too few cases to measure the link.';
  const [lo, hi] = c.ci95;
  const num = (v) => `${v < 0 ? '−' : ''}${formatNumber(Math.abs(v), 2)}`;
  const size = Math.abs(c.rho) < 0.1 ? 'very weak' : Math.abs(c.rho) < 0.3 ? 'weak' : Math.abs(c.rho) < 0.5 ? 'moderate' : 'strong';
  const words = lo <= 0 && hi >= 0 ? 'no clear link' : `a ${size} link${c.rho < 0 ? ', in opposite directions' : ''}`;
  return `Link strength ${num(c.rho)} on a scale from −1 to 1 (likely between ${num(lo)} and ${num(hi)}): ${words}.`;
}

/** Two separate questions: does news improve the forecast, and is the forecast any better than a simple guess? */
export function forecastReading(targets) {
  const v = targets.flatMap((t) => t.families.map((f) => ({ target: t.target, label: t.label, all: f.verdict?.all, naive: f.verdict?.vsNaive, price: f.price?.all?.rmse, news: f.price_news?.all?.rmse }))).filter((x) => x.all);
  const of = (k) => v.filter((x) => x.all === k).length;
  if (!v.length) return 'The forecast test has not been run yet.';
  let s = `Computer models tried to predict the next day with and without the news, in ${v.length} different ways. `;
  if (!of('news_helps')) s += 'Adding the news did not clearly improve any of them.';
  else s += `Adding the news clearly improved ${of('news_helps')} of them (${[...new Set(v.filter((x) => x.all === 'news_helps').map((x) => x.label.toLowerCase()))].join('; ')}).`;
  const cut = v.filter((x) => x.all === 'news_helps' && x.price > 0 && x.news > 0).map((x) => 100 * (1 - x.news / x.price));
  if (cut.length && Math.max(...cut) < 1) s += ` The gain is tiny: the typical error fell by ${Math.max(...cut) < 0.1 ? 'less than 0.1' : `about ${formatNumber(Math.max(...cut), 1)}`}%.`;
  if (of('news_hurts')) s += ` It made ${of('news_hurts')} clearly worse.`;
  const judged = v.filter((x) => x.naive);
  if (judged.length) {
    const beat = judged.filter((x) => x.naive === 'beats_naive');
    s += beat.length ? ` ${beat.length} of ${judged.length} forecasts with news clearly beat a simple guess (${[...new Set(beat.map((x) => x.label.toLowerCase()))].join('; ')}).` : ' None of the forecasts with news clearly beat a simple guess.';
  }
  const updown = v.filter((x) => x.target === 'direction');
  if (updown.length && updown.every((x) => x.all !== 'news_helps' && x.naive && x.naive !== 'beats_naive')) s += ' News did not help to tell whether a share would go up or down.';
  return s;
}

export const FORECAST_VERDICT = { news_helps: 'Better with news', news_hurts: 'Worse with news', no_clear_difference: 'No clear difference', not_enough_data: 'Too little data' };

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
