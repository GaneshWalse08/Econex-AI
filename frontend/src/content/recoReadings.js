/** Plain-language readings for Module 8 (investor profile and recommendations). Numbers come from the API. */
import { formatNumber, formatRatioPct, formatRupee } from '../utils/format.js';

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

export const LEVELS = {
  cautious: { label: 'Cautious', tone: 'neutral', text: 'ECONEX leaves out the bumpier shares and companies that lost money recently.' },
  balanced: { label: 'Balanced', tone: 'warning', text: 'ECONEX leaves out only the bumpiest quarter of shares.' },
  adventurous: { label: 'Adventurous', tone: 'danger', text: 'ECONEX does not limit how much a share’s price jumps.' },
};

export function riskReading(risk) {
  if (!risk) return null;
  const { capacity: c, willingness: w, decidedBy } = risk;
  return `You can take ${c.score} out of 100 and want to take ${w.score} out of 100. ${{
    horizon: 'You need this money within 3 years, so your level is Cautious whatever the other answers say.',
    capacity: 'The lower one counts, so your situation decides your level.',
    willingness: 'The lower one counts, so your comfort with losses decides your level.',
    both: 'Both are the same, so both decide your level.',
  }[decidedBy]}`;
}

export const FEATURES = {
  E: { label: 'Environment', term: 'pillarE' },
  S: { label: 'People', term: 'pillarS' },
  G: { label: 'How it is run', term: 'pillarG' },
  quality: { label: 'Financial health', term: 'financialQuality' },
  growth: { label: 'Growth', term: 'featureGrowth' },
  value: { label: 'Low price for its profit', term: 'featureValue' },
  income: { label: 'Dividends', term: 'dividendYield' },
  calm: { label: 'Calm price', term: 'featureCalm' },
  size: { label: 'Company size', term: 'marketCap' },
  sector: { label: 'Business you prefer', term: 'featureSector' },
};

export const LIMITS = {
  noPriceHistory: 'less than a year of price history',
  avoidedSector: 'a business type you avoid',
  tooBumpy: 'price too bumpy for your risk level',
  lossMaking: 'made a loss recently',
  noEsgScore: 'no ESG score, so your minimum cannot be checked',
  esgTooLow: 'ESG score below your minimum',
  tooExpensive: 'one share costs more than your amount',
};

const moved = (what, v) => `${what} ${v >= 0 ? 'grew' : 'fell'} ${formatRatioPct(Math.abs(v))}`;

const REASON = {
  E: () => 'Strong environment score compared with the others',
  S: () => 'Strong score on how it treats people',
  G: () => 'Strong score on how it is run',
  quality: (f) => `Financial health ${formatNumber(f.quality, 0)} out of 100`,
  growth: (f) => `${[isNum(f.revenueGrowth) && moved('sales', f.revenueGrowth), isNum(f.netIncomeGrowth) && moved('profit', f.netIncomeGrowth)]
    .filter(Boolean).join(' and ').replace(/^./, (c) => c.toUpperCase())} last year`,
  value: (f) => `Costs ₹${formatNumber(f.pe, 1)} for each ₹1 of yearly profit, cheaper than most here`,
  income: (f) => `Pays about ₹${formatNumber(f.dividendYield * 1000, 0)} a year in dividends per ₹1,000 invested`,
  calm: (f) => `Calmer price than most: moved about ${formatNumber(f.vol, 0)}% a year`,
  size: () => 'One of the larger companies here',
  sector: () => 'In a business type you prefer',
};

/** The things that counted most, in words. Only features in the top third are called a reason. */
export function reasons(item, max = 3) {
  return item.parts.filter((p) => isNum(p.value) && p.value >= 200 / 3)
    .sort((a, b) => b.weight * b.value - a.weight * a.value).slice(0, max)
    .map((p) => REASON[p.feature](item.facts));
}

/** Things to check before trusting a suggestion. */
export function cautions(item, lossTolerance) {
  const f = item.facts;
  const out = item.brokenLimits.map((l) => `Breaks your limit: ${LIMITS[l]}`);
  if (isNum(f.worstFall) && isNum(lossTolerance) && -f.worstFall > lossTolerance) {
    out.push(`Fell ${formatNumber(-f.worstFall, 0)}% at its worst in the last 3 years: more than the ${lossTolerance}% you could live with`);
  }
  if (f.lossMaking) out.push('Made a loss last year or in the last 12 months');
  if (f.oneOffGain) out.push('Last year’s profit includes a one-off gain, so it may look healthier than it is');
  if (!isNum(f.esgScore)) out.push('No ESG score: ECONEX has no report for it');
  else if (f.esgReliability && f.esgReliability !== 'High') out.push(`ESG data reliability: ${f.esgReliability}`);
  const unknown = (item.missing ?? []).filter((m) => !['E', 'S', 'G'].includes(m));
  if (unknown.length) out.push(`Not known: ${unknown.map((m) => FEATURES[m].label.toLowerCase()).join(', ')}`);
  const weak = item.parts.filter((p) => isNum(p.value) && p.value < 100 / 3 && p.feature !== 'sector').sort((a, b) => b.weight - a.weight)[0];
  if (weak) out.push(`Weak on something you care about: ${FEATURES[weak.feature].label.toLowerCase()}`);
  if (item.news?.negative) out.push(`${item.news.negative} bad-news headline${item.news.negative === 1 ? '' : 's'} in the last 30 days`);
  if (f.priceBreak) out.push('Split or demerger in the last 3 years: its price figures are less certain');
  return out;
}

export function funnelReading(d) {
  if (!d) return null;
  return `${d.eligible || 'None'} of the ${d.universe} companies fit${d.eligible === 1 ? 's' : ''} your limits.`;
}

export const METHODS = {
  hybrid: { label: 'Hybrid', text: 'Your limits first, then half rules and half similarity. At most 3 companies per business type, unless too few are left.' },
  rule: { label: 'Rules', text: 'Your limits first, then fixed points for each thing you care about.' },
  content: { label: 'Similarity', text: 'Companies whose strengths look most like your wishes. This method does not check your limits.' },
};

export const PAST = { cautious: 'Cautious', balanced: 'Balanced', growth: 'Growth' };

/** Past-data result in words: only a difference whose whole range is on one side of zero is called better or worse. */
export function pastReading(past) {
  if (!past) return null;
  const rows = Object.entries(past.profiles).map(([k, r]) => [PAST[k] ?? k, r.hybrid.ci95]);
  const better = rows.filter(([, c]) => c[0] > 0).map(([n]) => n);
  const worse = rows.filter(([, c]) => c[1] < 0).map(([n]) => n);
  const parts = [
    better.length && `better for the ${better.join(' and ')} example`,
    worse.length && `worse for the ${worse.join(' and ')} example`,
  ].filter(Boolean);
  const verdict = parts.length
    ? `In the past, the Hybrid list did ${parts.join(' and ')} than holding every company equally.`
    : 'In the past, the Hybrid list was not clearly better or worse than holding every company equally.';
  return `${verdict} With only ${past.quarters} quarters of data, this can easily be luck.`;
}

export const priceLine = (f) => (isNum(f.lastClose) ? `${formatRupee(f.lastClose)} a share` : 'price not known');
