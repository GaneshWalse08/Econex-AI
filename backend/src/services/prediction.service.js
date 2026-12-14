import { Company } from '../models/market.models.js';
import { EsgPrediction, ModelEvaluation } from '../models/ml.models.js';
import { ApiError } from '../utils/ApiError.js';
import { getOrSet } from '../utils/cache.js';

/**
 * Module 4: ESG prediction. Everything here was computed and evaluated by
 * ml-service/src/ml/esg_prediction.py; the backend only reads and groups it.
 */
const TTL = 24 * 3600;
const TARGET_ORDER = ['energy', 'emissions', 'water', 'esgScore', 'E', 'S', 'G'];

async function names(symbols) {
  const rows = await Company.find({ symbol: { $in: symbols } }, { _id: 0, symbol: 1, name: 1 }).lean();
  return Object.fromEntries(rows.map((c) => [c.symbol, c.name]));
}

/** Model comparison per target, in a fixed order (footprints first: they are the usable ones). */
export async function getOverview() {
  return getOrSet('m4:overview', TTL, async () => {
    const evals = await ModelEvaluation.find({ module: 'M4' }, { _id: 0 }).lean();
    if (!evals.length) return { data: null, meta: { note: 'Module 4 models have not been trained yet.' } };
    const by = new Map();
    for (const e of evals) {
      if (!by.has(e.target)) {
        by.set(e.target, { target: e.target, label: e.targetLabel, kind: e.targetKind, unit: e.unit, n: e.n,
          evaluation: e.evaluation, models: [] });
      }
      by.get(e.target).models.push({
        model: e.model, label: e.modelLabel, isBaseline: e.isBaseline, metrics: e.metrics, vsBaselines: e.vsBaselines,
        params: e.params, bestLearned: e.bestLearned, usedForEstimates: e.usedForEstimates, beatsBaselines: e.beatsBaselines,
        importance: e.importance, intervalHalfWidth: e.intervalHalfWidth, mlflowRunId: e.mlflowRunId,
      });
    }
    const order = ['overall_median', 'sector_median', 'linear', 'random_forest', 'xgboost'];
    const targets = TARGET_ORDER.filter((t) => by.has(t)).map((t) => {
      const g = by.get(t);
      g.models.sort((a, b) => order.indexOf(a.model) - order.indexOf(b.model));
      g.used = g.models.find((m) => m.usedForEstimates)?.model ?? null;
      g.predictable = g.used ? !g.used.endsWith('_median') || g.used === 'sector_median' : false;
      return g;
    });
    const trainedAt = evals.reduce((a, e) => (a && a > e.trainedAt ? a : e.trainedAt), null);
    return { data: { targets, version: evals[0].version }, meta: { trainedAt } };
  });
}

/** Estimates: every company with at least one estimated figure (no filing, or a figure missing from it). */
export async function getEstimates() {
  return getOrSet('m4:estimates', TTL, async () => {
    const docs = await EsgPrediction.find({ isLatest: true }, { _id: 0 }).lean();
    const nm = await names(docs.map((d) => d.symbol));
    const rows = docs
      .map((d) => ({
        symbol: d.symbol, name: nm[d.symbol] ?? null, sector: d.sector, hasFiling: d.hasFiling, flags: d.flags,
        featureCoverage: d.featureCoverage, sectorPeers: d.sectorPeers,
        estimates: Object.fromEntries(Object.entries(d.predictions ?? {}).filter(([, p]) => p.kind === 'estimate')),
        notEstimated: Object.fromEntries(Object.entries(d.predictions ?? {}).filter(([, p]) => p.kind === 'not_estimated')
          .map(([t, p]) => [t, p.reason])),
      }))
      .filter((r) => Object.keys(r.estimates).length || !r.hasFiling)
      .sort((a, b) => Number(a.hasFiling) - Number(b.hasFiling) || a.symbol.localeCompare(b.symbol));
    const checks = {};
    for (const d of docs) {
      for (const [t, p] of Object.entries(d.predictions ?? {})) {
        if (p.kind !== 'out_of_fold_check') continue;
        (checks[t] ??= []).push({ symbol: d.symbol, sector: d.sector, predicted: p.predicted, actual: p.actual });
      }
    }
    const computedAt = docs[0]?.computedAt ?? null;
    return { data: { rows, checks, intervalLevel: docs[0]?.intervalLevel ?? null }, meta: { computedAt, count: rows.length } };
  });
}

export async function getCompanyPrediction(symbol) {
  return getOrSet(`m4:company:${symbol}`, TTL, async () => {
    const doc = await EsgPrediction.findOne({ symbol, isLatest: true }, { _id: 0 }).lean();
    if (!doc) throw ApiError.notFound(`No ESG prediction for ${symbol}`);
    return { data: { ...doc, name: (await names([symbol]))[symbol] ?? null }, meta: { computedAt: doc.computedAt } };
  });
}
