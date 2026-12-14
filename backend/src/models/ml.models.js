import mongoose from 'mongoose';

/**
 * Trained-model outputs, WRITTEN by the Python ML service (ml-service/src/ml) and read here.
 *   modelevaluations      one document per module/task/target/model: cross-validated or test metrics
 *   esgpredictions        Module 4: estimates for companies without a filing (+ out-of-fold checks)
 *   greenwashinganalyses  Module 5: environmental claims found in each company's BRSR text
 */
const readOnly = { autoCreate: false, autoIndex: false, strict: false, strictQuery: true, versionKey: false };
const model = (name, schema) => mongoose.models[name] || mongoose.model(name, schema);

export const ModelEvaluation = model('ModelEvaluation', new mongoose.Schema(
  { module: String, task: String, target: String, model: String, version: String, trainedAt: Date },
  { ...readOnly, collection: 'modelevaluations' },
));

export const EsgPrediction = model('EsgPrediction', new mongoose.Schema(
  { symbol: String, sector: String, version: String, isLatest: Boolean, hasFiling: Boolean, computedAt: Date },
  { ...readOnly, collection: 'esgpredictions' },
));

export const GreenwashingAnalysis = model('GreenwashingAnalysis', new mongoose.Schema(
  { symbol: String, fiscalYear: String, version: String, computedAt: Date },
  { ...readOnly, collection: 'greenwashinganalyses' },
));
