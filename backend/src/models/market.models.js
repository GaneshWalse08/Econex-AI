import mongoose from 'mongoose';

/**
 * Market collections are WRITTEN by the Python ML service (ml-service/src/ingestion) which also
 * owns their indexes and the time-series collection definition (ml-service/src/core/db.py).
 * Node only reads them, so autoCreate/autoIndex are disabled to avoid conflicting definitions.
 * strict:false keeps provider fields we don't model explicitly. strictQuery:true is set on purpose
 * and every queried field is declared: with an undeclared field Mongoose would silently DROP that
 * filter key (a bug we hit: findOne({ symbol }) on an empty schema returned another company's
 * fundamentals). Declaring fields + strictQuery means a typo fails loudly in tests instead.
 */
const readOnly = { autoCreate: false, autoIndex: false, strict: false, strictQuery: true, versionKey: false };

const companySchema = new mongoose.Schema(
  {
    symbol: String, providerTicker: String, exchange: String, name: String, sector: String, industry: String,
    yahooSector: String, description: String, website: String, country: String, currency: String,
    marketCap: Number, inUniverse: Boolean, universeVersion: String, lastSplitDate: Date, profileUpdatedAt: Date,
  },
  { ...readOnly, collection: 'companies' },
);

const quoteSchema = new mongoose.Schema(
  {
    symbol: String, providerTicker: String, kind: String, name: String, sector: String,
    last: Number, prevClose: Number, change: Number, changePct: Number, dayHigh: Number, dayLow: Number,
    volume: Number, tradedValue: Number, fiftyTwoWeekHigh: Number, fiftyTwoWeekLow: Number, marketCap: Number,
    quoteTime: Date, fetchedAt: Date, freshness: String, provider: String,
  },
  { ...readOnly, collection: 'stocks' },
);

const historicalPriceSchema = new mongoose.Schema(
  {
    date: Date,
    meta: { symbol: String, provider: String },
    open: Number, high: Number, low: Number, close: Number, adjClose: Number, volume: Number, src: String,
  },
  {
    ...readOnly,
    collection: 'historicalprices',
    timeseries: { timeField: 'date', metaField: 'meta', granularity: 'hours' },
  },
);

const snapshotSchema = new mongoose.Schema(
  { createdAt: Date, fetchedAt: Date, asOf: Date, sessionDate: String, freshness: String },
  { ...readOnly, collection: 'marketsnapshots' },
);
const fundamentalSchema = new mongoose.Schema(
  {
    symbol: String, source: String, asOfDate: String, asOf: Date, metrics: mongoose.Schema.Types.Mixed,
    // source "econex_statements": one document per fiscal year with our own ratios
    fiscalYear: String, periodEnd: Date, sector: String, isLatest: Boolean, currency: String,
  },
  { ...readOnly, collection: 'financialfundamentals' },
);
const dataSourceSchema = new mongoose.Schema(
  { source: String, provider: String, lastRunAt: Date, lastSuccessAt: Date, lastRecordCount: Number },
  { ...readOnly, collection: 'datasourcemetadata' },
);

const model = (name, schema) => mongoose.models[name] || mongoose.model(name, schema);

export const Company = model('Company', companySchema);
export const Quote = model('Quote', quoteSchema);
export const HistoricalPrice = model('HistoricalPrice', historicalPriceSchema);
export const MarketSnapshot = model('MarketSnapshot', snapshotSchema);
export const FinancialFundamental = model('FinancialFundamental', fundamentalSchema);
export const DataSource = model('DataSource', dataSourceSchema);
