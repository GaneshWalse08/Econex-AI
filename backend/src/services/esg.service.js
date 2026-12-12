import { mlClient } from '../integrations/mlService.client.js';
import { EsgDataQuality, EsgMetric, EsgReport, EsgScore } from '../models/esg.models.js';
import { Company, DataSource } from '../models/market.models.js';
import { ApiError } from '../utils/ApiError.js';
import { getOrSet } from '../utils/cache.js';

/**
 * Methodology version the API serves. Scores of other versions stay in the database (history,
 * comparisons) but are not mixed into one ranking. Keep in step with
 * ml-service/config/esg_methodology.json (the /methodology endpoint reports the live config).
 */
export const ESG_VERSION = 'esg-v1.1';
const SOURCE_LABEL = 'Company BRSR filings (SEBI Business Responsibility and Sustainability Report)';
const TTL = 24 * 3600;

const SORT_FIELD = {
  esgScore: 'esgScore', E: 'pillars.E.adjusted', S: 'pillars.S.adjusted', G: 'pillars.G.adjusted',
  reliabilityScore: 'reliabilityScore', completeness: 'completeness', symbol: 'symbol',
};

/** Coverage: how many universe companies have ESG data at all. Drives honest empty states. */
async function coverage() {
  const [universe, withData, rated, source, reports] = await Promise.all([
    Company.countDocuments({ inUniverse: true }),
    EsgScore.countDocuments({ methodologyVersion: ESG_VERSION, isLatest: true }),
    EsgScore.countDocuments({ methodologyVersion: ESG_VERSION, isLatest: true, rated: true }),
    DataSource.findOne({ source: 'brsr_files' }, { _id: 0 }).lean(),
    EsgReport.countDocuments({}),
  ]);
  return { universe, withData, rated, reportsLoaded: reports, lastLoadedAt: source?.lastSuccessAt ?? null };
}

const meta = (asOf, extra = {}) => ({
  source: SOURCE_LABEL, methodologyVersion: ESG_VERSION, asOf, asOfKind: 'datetime', freshness: 'ANNUAL', ...extra,
});

export async function getRankings({ sector, sort, order, include, page, limit }) {
  const key = `esg:rankings:${sector ?? '*'}:${sort}:${order}:${include}:${page}:${limit}`;
  return getOrSet(key, TTL, async () => {
    const filter = { methodologyVersion: ESG_VERSION, isLatest: true };
    if (sector) filter.sector = sector;
    if (include === 'rated') filter.rated = true;
    const dir = order === 'asc' ? 1 : -1;
    // Not-rated companies (esgScore null) always sort after rated ones.
    const pipeline = [
      { $match: filter },
      { $addFields: { _hasScore: { $cond: [{ $eq: ['$esgScore', null] }, 0, 1] } } },
      { $sort: { _hasScore: -1, [SORT_FIELD[sort]]: dir, symbol: 1 } },
      { $skip: (page - 1) * limit },
      { $limit: limit },
      { $project: { _id: 0, _hasScore: 0, indicatorScores: 0, indicators: 0 } },
    ];
    const [items, total, sectors, cov] = await Promise.all([
      EsgScore.aggregate(pipeline),
      EsgScore.countDocuments(filter),
      EsgScore.distinct('sector', { methodologyVersion: ESG_VERSION, isLatest: true }),
      coverage(),
    ]);
    const names = Object.fromEntries(
      (await Company.find({ symbol: { $in: items.map((i) => i.symbol) } }, { _id: 0, symbol: 1, name: 1 }).lean())
        .map((c) => [c.symbol, c.name]),
    );
    const asOf = items.reduce((m, i) => (i.computedAt > m ? i.computedAt : m), null);
    return {
      data: {
        items: items.map((i) => ({ ...i, name: names[i.symbol] ?? i.symbol })),
        total, page, limit, pages: Math.ceil(total / limit), sectors: sectors.filter(Boolean).sort(), coverage: cov,
      },
      meta: meta(asOf),
    };
  });
}

export async function getCompany(symbol) {
  return getOrSet(`esg:company:${symbol}`, TTL, async () => {
    const [company, scores, quality, metrics] = await Promise.all([
      Company.findOne({ symbol }, { _id: 0, symbol: 1, name: 1, sector: 1, industry: 1 }).lean(),
      EsgScore.find({ symbol, methodologyVersion: ESG_VERSION }, { _id: 0 }).sort({ periodEnd: -1 }).lean(),
      EsgDataQuality.find({ symbol }, { _id: 0 }).sort({ periodEnd: -1 }).lean(),
      EsgMetric.find({ symbol }, { _id: 0 }).sort({ periodEnd: -1 }).lean(),
    ]);
    if (!company) throw ApiError.notFound(`Unknown symbol: ${symbol}`);
    const latest = scores.find((s) => s.isLatest) ?? scores[0] ?? null;
    return {
      data: {
        company,
        hasData: Boolean(latest),
        latest,
        reliability: quality.find((q) => q.isLatest) ?? quality[0] ?? null,
        reported: metrics.find((m) => m.fiscalYear === latest?.fiscalYear) ?? metrics[0] ?? null,
        history: scores.map(({ fiscalYear, esgScore, rated, pillars, completeness, reliabilityScore, periodEnd }) => ({
          fiscalYear, esgScore, rated, pillars, completeness, reliabilityScore, periodEnd,
        })),
      },
      meta: meta(latest?.computedAt ?? null, { periodEnd: latest?.periodEnd ?? null }),
    };
  });
}

export async function getReliability({ sector, band, order, page, limit }) {
  const key = `esg:reliability:${sector ?? '*'}:${band ?? '*'}:${order}:${page}:${limit}`;
  return getOrSet(key, TTL, async () => {
    const filter = { isLatest: true };
    if (sector) filter.sector = sector;
    if (band) filter.band = band;
    const [items, total, bands, cov] = await Promise.all([
      EsgDataQuality.find(filter, { _id: 0 }).sort({ reliabilityScore: order === 'asc' ? 1 : -1, symbol: 1 })
        .skip((page - 1) * limit).limit(limit).lean(),
      EsgDataQuality.countDocuments(filter),
      EsgDataQuality.aggregate([{ $match: { isLatest: true } }, { $group: { _id: '$band', n: { $sum: 1 } } }]),
      coverage(),
    ]);
    const names = Object.fromEntries(
      (await Company.find({ symbol: { $in: items.map((i) => i.symbol) } }, { _id: 0, symbol: 1, name: 1 }).lean())
        .map((c) => [c.symbol, c.name]),
    );
    const asOf = items.reduce((m, i) => (i.assessedAt > m ? i.assessedAt : m), null);
    return {
      data: {
        items: items.map((i) => ({ ...i, name: names[i.symbol] ?? i.symbol })),
        total, page, limit, pages: Math.ceil(total / limit),
        bands: Object.fromEntries(bands.map((b) => [b._id, b.n])), coverage: cov,
      },
      meta: meta(asOf),
    };
  });
}

export async function getMethodology() {
  const data = await getOrSet('esg:methodology', TTL, () => mlClient.esgMethodology());
  return { data, meta: { source: 'ECONEX methodology config (ml-service/config/esg_methodology.json)', asOf: null } };
}
