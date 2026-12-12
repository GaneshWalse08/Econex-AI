import mongoose from 'mongoose';

/**
 * ESG collections, WRITTEN by the Python ML service (ml-service/src/esg) and read here.
 * Same rules as market.models.js: no auto-created indexes, every queried field declared.
 *   esgmetrics      reported BRSR fields per company + fiscal year, with a source for each number
 *   esgscores       ESG performance score per company + fiscal year + methodology version
 *   esgdataquality  data reliability (part of Module 3) per company + fiscal year: kept SEPARATE from the score
 *   esgreports      every ingested file, identified by its SHA-256
 *   esgmethodcomparisons  configured vs equal vs PCA weighting, one document per reporting cycle
 */
const readOnly = { autoCreate: false, autoIndex: false, strict: false, strictQuery: true, versionKey: false };
const model = (name, schema) => mongoose.models[name] || mongoose.model(name, schema);

export const EsgMetric = model('EsgMetric', new mongoose.Schema(
  { symbol: String, fiscalYear: String, periodEnd: Date, sourceType: String, assurance: String },
  { ...readOnly, collection: 'esgmetrics' },
));

export const EsgScore = model('EsgScore', new mongoose.Schema(
  {
    symbol: String, fiscalYear: String, methodologyVersion: String, sector: String, periodEnd: Date,
    isLatest: Boolean, rated: Boolean, esgScore: Number, rank: Number, completeness: Number,
    confidence: Number, reliabilityScore: Number, computedAt: Date, reportingCycle: String, basis: String,
    methodScores: { weighted: Number, equal: Number, pca: Number },
  },
  { ...readOnly, collection: 'esgscores' },
));

export const EsgDataQuality = model('EsgDataQuality', new mongoose.Schema(
  { symbol: String, fiscalYear: String, sector: String, isLatest: Boolean, reliabilityScore: Number, band: String },
  { ...readOnly, collection: 'esgdataquality' },
));

export const EsgReport = model('EsgReport', new mongoose.Schema(
  { sha256: String, fileName: String, ingestedAt: Date },
  { ...readOnly, collection: 'esgreports' },
));

export const EsgMethodComparison = model('EsgMethodComparison', new mongoose.Schema(
  { reportingCycle: String, methodologyVersion: String, ratedCompanies: Number, computedAt: Date },
  { ...readOnly, collection: 'esgmethodcomparisons' },
));
