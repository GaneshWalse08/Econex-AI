import { Company } from '../models/market.models.js';
import { InvestorProfile } from '../models/InvestorProfile.js';
import { ApiError } from '../utils/ApiError.js';

/**
 * Investor profile (Module 8). The risk level comes from fixed, visible points: no model, nothing learned.
 *   capacity    how much risk the person CAN take: time, emergency savings, income, share of savings invested
 *   willingness how much risk the person WANTS to take: reaction to a fall, acceptable loss, experience
 * The risk level follows the LOWER of the two, so a bold answer can never outweigh a weak financial cushion.
 * Money needed within 3 years is always "cautious".
 */
export const POINTS = {
  capacity: {
    horizon: { under3: 0, '3to5': 15, '5to10': 30, over10: 40 },
    emergencyFund: { none: 0, partly: 12, full: 25 },
    incomeStability: { uncertain: 0, variable: 10, stable: 20 },
    savingsShare: { most: 0, half: 8, small: 15 },
  },
  willingness: {
    dropReaction: { sellAll: 0, sellSome: 13, wait: 30, buyMore: 40 },
    lossTolerance: { 10: 0, 20: 15, 35: 32, 50: 45 },
    experience: { none: 0, some: 8, experienced: 15 },
  },
};
export const LEVELS = [{ from: 65, level: 'adventurous' }, { from: 35, level: 'balanced' }, { from: 0, level: 'cautious' }];

const max = (o) => Math.max(...Object.values(o));

export function riskProfile(p) {
  const part = (name) => {
    const answers = Object.entries(POINTS[name]).map(([question, pts]) => ({ question, answer: p[question], points: pts[p[question]], max: max(pts) }));
    return { score: answers.reduce((n, a) => n + a.points, 0), answers };
  };
  const capacity = part('capacity');
  const willingness = part('willingness');
  const score = Math.min(capacity.score, willingness.score);
  const shortHorizon = p.horizon === 'under3';
  const level = shortHorizon ? 'cautious' : LEVELS.find((l) => score >= l.from).level;
  const decidedBy = shortHorizon ? 'horizon' : capacity.score === willingness.score ? 'both' : capacity.score < willingness.score ? 'capacity' : 'willingness';
  return { level, score, capacity, willingness, decidedBy };
}

const sectorList = async () => (await Company.distinct('sector', { inUniverse: true })).filter(Boolean).sort();

const shape = (doc, sectors) => {
  if (!doc) return { data: { profile: null, risk: null, sectors }, meta: {} };
  const { _id, userId, createdAt, updatedAt, ...profile } = doc;
  return { data: { profile, risk: riskProfile(profile), sectors }, meta: { updatedAt } };
};

export async function getProfile(userId) {
  const [doc, sectors] = await Promise.all([InvestorProfile.findOne({ userId }).lean(), sectorList()]);
  return shape(doc, sectors);
}

export async function saveProfile(userId, body) {
  const sectors = await sectorList();
  const unknown = [...body.preferredSectors, ...body.avoidedSectors].filter((s) => !sectors.includes(s));
  if (unknown.length) throw ApiError.badRequest(`Unknown business type: ${unknown.join(', ')}`);
  const doc = await InvestorProfile.findOneAndUpdate({ userId }, { $set: body }, { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true }).lean();
  return shape(doc, sectors);
}

export async function deleteProfile(userId) {
  await InvestorProfile.deleteOne({ userId });
  return getProfile(userId);
}
