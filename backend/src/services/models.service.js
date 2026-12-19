import { ModelCheck } from '../models/ml.models.js';

const HISTORY = 14;

/** The latest model check (ml-service/src/mlops/check.py) and the result of the days before it. Nothing is computed here. */
export async function getModels() {
  const [latest, history] = await Promise.all([
    ModelCheck.findOne({}, { _id: 0 }).sort({ checkedAt: -1 }).lean(),
    ModelCheck.find({}, { status: 1, checkedAt: 1 }).sort({ checkedAt: -1 }).limit(HISTORY).lean(),
  ]);
  return { check: latest, history: history.map((h) => ({ day: h._id, status: h.status, checkedAt: h.checkedAt })).reverse() };
}
