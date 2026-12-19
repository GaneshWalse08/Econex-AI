import { EsgMetric } from '../models/esg.models.js';
import { Company, FinancialFundamental, Quote } from '../models/market.models.js';
import { ApiError } from '../utils/ApiError.js';
import { getOrSet } from '../utils/cache.js';

/**
 * Company page building blocks, all READ from what the ML service stored:
 *   overview  the nine headline numbers, each with the basis it was computed on
 *   profile   the company's own BRSR "general disclosures" (segments, products, plants, group)
 *   peers     same-sector companies from the ECONEX universe, compared on the same definitions
 * Nothing here estimates a missing number: absent inputs give null ("—").
 */
const KEY_STATS = 'yahoo_key_statistics';
const OUR_STATEMENTS = 'econex_statements';
const OUR_QUARTERS = 'econex_quarterly';
const CRORE = 1e7;

const latestStatements = (filter) => FinancialFundamental.find({ ...filter, source: OUR_STATEMENTS, isLatest: true }, { _id: 0 }).lean();

/** P/E on the trailing 12 months when four consecutive quarters exist, else on the last full year. */
function priceToEarnings(st, stats) {
  if (st?.peTtm != null) return { value: st.peTtm, basis: 'Market cap ÷ net profit of the last 4 quarters' };
  if (st?.ratios?.pe != null) return { value: st.ratios.pe, basis: `Market cap ÷ net profit of ${st.fiscalYear}` };
  // Infosys and HCL report in dollars: our own division would mix currencies, so the provider's converted figure is used and named.
  const theirs = stats?.metrics?.pe;
  if (st?.currency && st.currency !== 'INR' && theirs > 0) return { value: theirs, basis: `Yahoo Finance’s own figure for the last 12 months (the company reports in ${st.currency})` };
  return { value: null, basis: st?.currency && st.currency !== 'INR' ? `Results are reported in ${st.currency}, the price in INR` : 'No positive profit to divide by' };
}

export async function getOverview(symbol) {
  return getOrSet(`stock:${symbol}:overview`, 30 * 60, async () => {
    const [company, quote, stats, [st], brsr] = await Promise.all([
      Company.findOne({ symbol }, { _id: 0, symbol: 1, name: 1, sector: 1, industry: 1, description: 1, website: 1 }).lean(),
      Quote.findOne({ symbol }, { _id: 0 }).lean(),
      FinancialFundamental.findOne({ symbol, source: KEY_STATS }, { _id: 0, metrics: 1, asOf: 1 }).sort({ asOf: -1 }).lean(),
      latestStatements({ symbol }),
      EsgMetric.findOne({ symbol }, { _id: 0, fiscalYear: 1, periodEnd: 1, 'profile.paidUpCapitalCr': 1, reportingBoundary: 1 }).sort({ periodEnd: -1 }).lean(),
    ]);
    if (!company && !quote) throw ApiError.notFound(`Unknown symbol: ${symbol}`);
    const inr = st?.currency === 'INR';
    const shares = st?.raw?.sharesOutstanding;
    const pe = priceToEarnings(st, stats);
    const paidUp = brsr?.profile?.paidUpCapitalCr;
    const summary = {
      marketCap: { value: quote?.marketCap ?? null, basis: 'Share price × shares outstanding (provider)' },
      price: { value: quote?.last ?? null, basis: quote?.freshness === 'EOD' ? 'Last close' : 'Latest quote' },
      high52w: { value: quote?.fiftyTwoWeekHigh ?? null, basis: 'Highest price in the last 52 weeks' },
      low52w: { value: quote?.fiftyTwoWeekLow ?? null, basis: 'Lowest price in the last 52 weeks' },
      pe,
      bookValue: {
        value: inr && shares && st?.raw?.equity ? st.raw.equity / shares : null,
        basis: st ? `Shareholders’ equity ÷ shares outstanding (${st.fiscalYear})` : 'No statements',
      },
      dividendYield: { value: stats?.metrics?.dividendYield ?? null, basis: 'Yearly dividend per share ÷ price (provider amounts)' },
      roce: { value: st?.ratios?.roce ?? null, basis: st ? `EBIT ÷ (total assets − current liabilities), ${st.fiscalYear}` : null, notMeaningful: st?.notMeaningful?.includes('roce') ?? false },
      roe: { value: st?.ratios?.roe ?? null, basis: st ? `Net profit ÷ average shareholders’ equity, ${st.fiscalYear}` : null },
      faceValue: {
        value: paidUp && shares ? (paidUp * CRORE) / shares : null,
        basis: paidUp ? `Paid-up capital in the ${brsr.fiscalYear} BRSR ÷ shares outstanding` : 'Needs the company’s BRSR report',
      },
    };
    return {
      data: {
        company, quote, summary, currency: st?.currency ?? null, fiscalYear: st?.fiscalYear ?? null,
        hasProfile: Boolean(brsr),
      },
      meta: {
        source: 'Quote and market cap: Yahoo Finance. Ratios: ECONEX, from annual statements. Face value: company BRSR.',
        asOf: quote?.quoteTime ?? null, freshness: quote?.freshness ?? null,
      },
    };
  });
}

export async function getProfile(symbol) {
  return getOrSet(`stock:${symbol}:profile`, 24 * 3600, async () => {
    const doc = await EsgMetric.findOne({ symbol }, {
      _id: 0, symbol: 1, fiscalYear: 1, periodEnd: 1, profile: 1, reportingBoundary: 1, assurance: 1,
      companyName: 1, 'raw.employeesTotal': 1, 'raw.revenueCr': 1, 'sources.revenueCr.file': 1,
    }).sort({ periodEnd: -1 }).lean();
    if (!doc?.profile) throw ApiError.notFound(`No BRSR report loaded for ${symbol}`);
    return {
      data: doc,
      meta: {
        source: `${doc.companyName ?? symbol}: Business Responsibility and Sustainability Report (SEBI), Section A`,
        asOf: doc.periodEnd, asOfKind: 'date', freshness: 'ANNUAL',
        note: 'As filed by the company. The core figures are checked by an independent assurance provider.',
      },
    };
  });
}

const median = (vals) => {
  const v = vals.filter((x) => x != null && Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
};
const growth = (cur, prev) => (cur == null || prev == null || prev <= 0 ? null : cur / prev - 1);
const monthsBetween = (a, b) => (a.getUTCFullYear() - b.getUTCFullYear()) * 12 + a.getUTCMonth() - b.getUTCMonth();

export async function getPeers(symbol) {
  return getOrSet(`stock:${symbol}:peers`, 6 * 3600, async () => {
    const self = await Company.findOne({ symbol }, { _id: 0, sector: 1 }).lean();
    if (!self?.sector) throw ApiError.notFound(`Unknown symbol: ${symbol}`);
    const members = await Quote.find({ kind: 'stock', sector: self.sector }, { _id: 0, symbol: 1, name: 1, last: 1, marketCap: 1 }).lean();
    const syms = members.map((m) => m.symbol);
    const [statements, stats, quarters] = await Promise.all([
      latestStatements({ symbol: { $in: syms } }),
      FinancialFundamental.find({ symbol: { $in: syms }, source: KEY_STATS }, { _id: 0, symbol: 1, metrics: 1, asOf: 1 }).sort({ asOf: -1 }).lean(),
      FinancialFundamental.find({ symbol: { $in: syms }, source: OUR_QUARTERS }, { _id: 0, symbol: 1, periodEnd: 1, pl: 1 }).sort({ periodEnd: -1 }).lean(),
    ]);
    const stBy = Object.fromEntries(statements.map((s) => [s.symbol, s]));
    const statsBy = {};
    for (const s of stats) statsBy[s.symbol] ??= s;
    const qBy = {};
    for (const q of quarters) (qBy[q.symbol] ??= []).push(q);

    const rows = members.map((m) => {
      const st = stBy[m.symbol];
      const qs = qBy[m.symbol] ?? [];
      const last = qs[0];
      // Same quarter one year earlier, only if it is exactly 12 months before (no mismatched quarters).
      const yearAgo = last && qs.find((q) => monthsBetween(last.periodEnd, q.periodEnd) === 12);
      const profitOf = (q) => q?.pl?.netProfit ?? null;
      const salesOf = (q) => (q?.pl?.layout === 'financial' ? q?.pl?.netRevenue : q?.pl?.sales) ?? null;
      const cr = (v) => (v == null || st?.currency !== 'INR' ? null : v / CRORE);
      return {
        symbol: m.symbol, name: m.name, isSelf: m.symbol === symbol,
        price: m.last ?? null,
        pe: priceToEarnings(st).value,
        marketCapCr: m.marketCap != null ? m.marketCap / CRORE : null,
        dividendYield: statsBy[m.symbol]?.metrics?.dividendYield ?? null,
        quarter: last ? last.periodEnd : null,
        netProfitQtrCr: cr(profitOf(last)),
        profitGrowthQtr: growth(profitOf(last), profitOf(yearAgo)),
        salesQtrCr: cr(salesOf(last)),
        salesGrowthQtr: growth(salesOf(last), salesOf(yearAgo)),
        roce: st?.ratios?.roce ?? null,
        roe: st?.ratios?.roe ?? null,
      };
    }).sort((a, b) => (b.marketCapCr ?? -1) - (a.marketCapCr ?? -1));
    const keys = ['price', 'pe', 'marketCapCr', 'dividendYield', 'netProfitQtrCr', 'profitGrowthQtr', 'salesQtrCr', 'salesGrowthQtr', 'roce', 'roe'];
    return {
      data: {
        sector: self.sector, rows,
        median: Object.fromEntries(keys.map((k) => [k, median(rows.map((r) => r[k]))])),
      },
      meta: {
        source: 'ECONEX universe companies in the same sector. Quotes: Yahoo Finance; ratios and quarters: ECONEX from published statements.',
        asOf: statements.reduce((m, s) => (s.asOf > m ? s.asOf : m), null), freshness: 'EOD',
        note: 'Quarter growth compares a quarter with the same quarter one year earlier, only when both are stored.',
      },
    };
  });
}
