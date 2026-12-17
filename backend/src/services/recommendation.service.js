import { createHash } from 'node:crypto';
import { mlClient } from '../integrations/mlService.client.js';
import { InvestorProfile } from '../models/InvestorProfile.js';
import { Company } from '../models/market.models.js';
import { ModelEvaluation, NewsArticle } from '../models/ml.models.js';
import { getOrSet } from '../utils/cache.js';
import { riskProfile } from './investor.service.js';

/**
 * Module 8: recommendations. Ranking happens in ml-service/src/reco/engine.py; this service turns the saved profile
 * into its input and adds company names and recent news. News is shown for information and never changes a rank.
 */
const TTL = 10 * 60;
const DAY = 24 * 3600 * 1000;
const ORDER = ['hybrid', 'rule', 'content', 'largest', 'top_esg'];

async function newsFor(symbols) {
  const rows = await NewsArticle.aggregate([
    { $match: { symbol: { $in: symbols }, relation: 'about', seenAt: { $gte: new Date(Date.now() - 30 * DAY) } } },
    { $group: { _id: '$symbol', total: { $sum: 1 }, positive: { $sum: { $cond: [{ $eq: ['$sentiment', 'positive'] }, 1, 0] } },
      negative: { $sum: { $cond: [{ $eq: ['$sentiment', 'negative'] }, 1, 0] } } } },
  ]);
  return Object.fromEntries(rows.map(({ _id, ...r }) => [_id, r]));
}

/** The answers that affect a ranking, in the form the ML service expects (also used by Module 9). */
export function rankingInput(profile, risk = riskProfile(profile)) {
  return { goal: profile.goal, risk: risk.level, esgImportance: profile.esgImportance, esgFocus: profile.esgFocus, minEsg: profile.minEsg,
    preferredSectors: [...profile.preferredSectors].sort(), avoidedSectors: [...profile.avoidedSectors].sort(), amount: profile.amount ?? null };
}

export async function getRecommendations(userId) {
  const profile = await InvestorProfile.findOne({ userId }).lean();
  if (!profile) return { data: null, meta: { needsProfile: true } };
  const risk = riskProfile(profile);
  const input = rankingInput(profile, risk);
  // The key holds only the answers that affect the ranking, so equal profiles share an entry and no user id is stored.
  const key = createHash('sha256').update(JSON.stringify(input)).digest('hex').slice(0, 24);
  const result = await getOrSet(`m8:reco:${key}`, TTL, async () => {
    const res = await mlClient.recommend(input);
    const symbols = [...new Set(Object.values(res.methods).flat().map((i) => i.symbol))];
    const [companies, news] = await Promise.all([Company.find({ symbol: { $in: symbols } }, { _id: 0, symbol: 1, name: 1 }).lean(), newsFor(symbols)]);
    const names = Object.fromEntries(companies.map((c) => [c.symbol, c.name]));
    const methods = Object.fromEntries(Object.entries(res.methods).map(([m, items]) => [m, items.map((i) => ({ ...i, name: names[i.symbol] ?? null, news: news[i.symbol] ?? null }))]));
    return { ...res, methods };
  });
  return { data: { ...result, profile: { ...input, horizon: profile.horizon, lossTolerance: Number(profile.lossTolerance) }, riskLevel: risk.level },
    meta: { asOf: result.pricesAsOf, generatedAt: result.generatedAt, profileUpdatedAt: profile.updatedAt } };
}

/** How the methods were tested: made-up profiles and past data. */
export async function getEvaluation() {
  return getOrSet('m8:evaluation', 3600, async () => {
    const rows = await ModelEvaluation.find({ module: 'M8' }, { _id: 0 }).lean();
    if (!rows.length) return { data: null, meta: { tested: false } };
    rows.sort((a, b) => ORDER.indexOf(a.model) - ORDER.indexOf(b.model));
    return { data: { methods: rows.map((r) => ({ model: r.model, label: r.modelLabel, isBaseline: r.isBaseline, selected: r.selected, results: r.results })),
      pastData: rows.find((r) => r.pastData)?.pastData ?? null, dataInfo: rows[0].data, notes: rows[0].notes ?? [] },
    meta: { tested: true, testedAt: rows[0].trainedAt, version: rows[0].version } };
  });
}
