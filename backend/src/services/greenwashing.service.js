import { mlClient } from '../integrations/mlService.client.js';
import { Company } from '../models/market.models.js';
import { GreenwashingAnalysis, ModelEvaluation } from '../models/ml.models.js';
import { ApiError } from '../utils/ApiError.js';
import { getOrSet } from '../utils/cache.js';

/**
 * Module 5: greenwashing analysis. Results are computed by ml-service/src/ml/greenwashing and
 * describe CLAIMS TO REVIEW, never a verdict that a company is greenwashing.
 */
const TTL = 24 * 3600;
const TASK_ORDER = ['claim_detection', 'greenwashing_classification', 'evidence_retrieval'];

export async function getOverview() {
  return getOrSet('m5:overview', TTL, async () => {
    const [evals, analyses] = await Promise.all([
      ModelEvaluation.find({ module: 'M5' }, { _id: 0 }).lean(),
      GreenwashingAnalysis.find({}, { _id: 0, symbol: 1, fiscalYear: 1, summary: 1, computedAt: 1 }).lean(),
    ]);
    const tasks = TASK_ORDER.map((t) => {
      const rows = evals.filter((e) => e.task === t);
      if (!rows.length) return null;
      const h = rows[0];
      return {
        task: t, label: h.taskLabel, evaluation: h.evaluation, significance: h.significance, data: h.data, caveat: h.caveat ?? null,
        models: rows.map((e) => ({ model: e.model, label: e.modelLabel, selected: e.selected, results: e.results, params: e.params }))
          .sort((a, b) => ['keyword', 'logistic_regression', 'svm', 'distilbert', 'bm25', 'sentence_transformer', 'hybrid']
            .indexOf(a.model) - ['keyword', 'logistic_regression', 'svm', 'distilbert', 'bm25', 'sentence_transformer', 'hybrid'].indexOf(b.model)),
      };
    }).filter(Boolean);
    const nm = Object.fromEntries((await Company.find({ symbol: { $in: analyses.map((a) => a.symbol) } },
      { _id: 0, symbol: 1, name: 1, sector: 1 }).lean()).map((c) => [c.symbol, c]));
    const companies = analyses.map((a) => ({ symbol: a.symbol, name: nm[a.symbol]?.name ?? null, sector: nm[a.symbol]?.sector ?? null,
      fiscalYear: a.fiscalYear, ...a.summary }))
      .sort((a, b) => (b.checks?.not_supported ?? 0) - (a.checks?.not_supported ?? 0) || b.toReview - a.toReview || a.symbol.localeCompare(b.symbol));
    const trainedAt = evals.reduce((a, e) => (a && a > e.trainedAt ? a : e.trainedAt), null);
    return { data: { tasks, companies }, meta: { trainedAt, analysedAt: analyses[0]?.computedAt ?? null, count: companies.length } };
  });
}

export async function getCompany(symbol) {
  return getOrSet(`m5:company:${symbol}`, TTL, async () => {
    const doc = await GreenwashingAnalysis.findOne({ symbol }, { _id: 0 }).lean();
    if (!doc) throw ApiError.notFound(`No greenwashing analysis for ${symbol}`);
    const c = await Company.findOne({ symbol }, { _id: 0, name: 1, sector: 1 }).lean();
    return { data: { ...doc, name: c?.name ?? null, sector: c?.sector ?? null }, meta: { computedAt: doc.computedAt } };
  });
}

/** Live check of user text. Not cached: every request is different. */
export async function check({ text, symbol }) {
  const data = await mlClient.greenwashingCheck(text, symbol);
  return { data, meta: {} };
}
