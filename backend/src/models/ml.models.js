import mongoose from 'mongoose';

/**
 * Trained-model outputs, WRITTEN by the Python ML service (ml-service/src/ml) and read here.
 *   modelevaluations      one document per module/task/target/model: cross-validated or test metrics
 *   esgpredictions        Module 4: estimates for companies without a filing (+ out-of-fold checks)
 *   greenwashinganalyses  Module 5: environmental claims found in each company's BRSR text
 *   newsarticles          Module 6: company headlines with their matching evidence and sentiment
 *   modelchecks           Phase 9: the daily check of all models (src/mlops/check.py), one document per day
 *   newsdaily             Module 6/7: headline count and mean sentiment per company per trading day
 */
const readOnly = { autoCreate: false, autoIndex: false, strict: false, strictQuery: true, versionKey: false };
const model = (name, schema) => mongoose.models[name] || mongoose.model(name, schema);

export const ModelEvaluation = model('ModelEvaluation', new mongoose.Schema(
  { module: String, task: String, target: String, model: String, version: String, trainedAt: Date },
  { ...readOnly, collection: 'modelevaluations' },
));

export const ModelCheck = model('ModelCheck', new mongoose.Schema(
  { _id: String, checkedAt: Date, status: String, version: String },
  { ...readOnly, collection: 'modelchecks' },
));

export const EsgPrediction = model('EsgPrediction', new mongoose.Schema(
  { symbol: String, sector: String, version: String, isLatest: Boolean, hasFiling: Boolean, computedAt: Date },
  { ...readOnly, collection: 'esgpredictions' },
));

export const GreenwashingAnalysis = model('GreenwashingAnalysis', new mongoose.Schema(
  { symbol: String, fiscalYear: String, version: String, computedAt: Date },
  { ...readOnly, collection: 'greenwashinganalyses' },
));

/** Module 6: one document per (company, article) link (ml-service/src/news/store.py). relation "about" = verified company
 *  news, scored by FinBERT; "mentioned" = only named in a list, a market round-up or the text, never scored. */
export const NewsArticle = model('NewsArticle', new mongoose.Schema(
  { symbol: String, title: String, url: String, domain: String, seenAt: Date, relation: String, mode: String, sentiment: String, sentimentScore: Number },
  { ...readOnly, collection: 'newsarticles' },
));

/** Module 6/7: headlines per company per trading day (src/news/impact.py); date is the trading day as YYYY-MM-DD. */
export const NewsDaily = model('NewsDaily', new mongoose.Schema(
  { symbol: String, date: String, newsCount: Number, newsMean: Number, newsShareNeg: Number, newsSharePos: Number },
  { ...readOnly, collection: 'newsdaily' },
));

/** Module 6: one document per collected article (NewsArticle has one per company link). */
export const NewsItem = model('NewsItem', new mongoose.Schema(
  { _id: String, title: String, description: String, publishedAt: Date, provider: String, category: String, region: String, sentiment: String, sentimentScore: Number,
    sectors: [{ _id: false, sector: String, matchedName: String, sentiment: String, sentimentScore: Number }] },
  { ...readOnly, collection: 'newsitems' },
));

/** Module 7: news mood and share-price move per sector per trading day (src/news/sector_impact.py). */
export const NewsSectorDaily = model('NewsSectorDaily', new mongoose.Schema(
  { sector: String, date: String, closed: Boolean, newsCount: Number, scoreSum: Number, movePct: Number, relativePct: Number, marketPct: Number, nextRelativePct: Number },
  { ...readOnly, collection: 'newssectordaily' },
));

/** Module 6: the time windows the India-wide feed is read in, with a page checkpoint each (src/news/live.py). */
export const NewsFeedWindow = model('NewsFeedWindow', new mongoose.Schema(
  { _id: String, provider: String, from: Date, to: Date, nextPage: Number, found: Number, received: Number, status: String },
  { ...readOnly, collection: 'newsfeedwindows' },
));

/** Module 6: requests used per provider and UTC day, retries included (src/news/usage.py). */
export const NewsUsage = model('NewsUsage', new mongoose.Schema(
  { _id: String, provider: String, day: String, used: Number, limit: Number, providerRemaining: Number, retries: Number, by: { feed: Number, search: Number, history: Number } },
  { ...readOnly, collection: 'newsusage' },
));

/** Module 6: every live collection run, including failed and incomplete ones (src/news/live.py). */
export const NewsRun = model('NewsRun', new mongoose.Schema(
  { kind: String, provider: String, startedAt: Date, finishedAt: Date, status: String, error: String, caughtUp: Boolean, requestsLeft: Number,
    stored: { live: { received: Number } } }, // declared because it is filtered on: strictQuery drops undeclared paths
  { ...readOnly, collection: 'newsruns' },
));
