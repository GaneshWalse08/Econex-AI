import mongoose from 'mongoose';

/**
 * A portfolio a user saved (Module 9). Node-owned user data: the ML service never stores it.
 * Holdings are whole shares. `startedOn` is the trading day whose closes the tracking starts from; it moves to the
 * latest trading day whenever the holdings change, so the record never mixes two different portfolios.
 */
export const PORTFOLIO_MAX = 20;
export const HOLDINGS_MAX = 40;
export const SOURCES = ['optimizer', 'suggested', 'manual'];

const holdingSchema = new mongoose.Schema(
  { symbol: { type: String, required: true, maxlength: 30 }, shares: { type: Number, required: true, min: 1, max: 1e7 }, priceAtStart: { type: Number, default: null } },
  { _id: false },
);

const schema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 60 },
    source: { type: String, enum: SOURCES, required: true },
    method: { type: String, default: null, maxlength: 30 },
    holdings: { type: [holdingSchema], validate: [(v) => v.length >= 1 && v.length <= HOLDINGS_MAX, `A portfolio holds 1 to ${HOLDINGS_MAX} stocks`] },
    cash: { type: Number, default: 0, min: 0, max: 1e10 },
    startedOn: { type: String, required: true },
    settings: { type: mongoose.Schema.Types.Mixed, default: null },
  },
  { timestamps: true, versionKey: false },
);

export const Portfolio = mongoose.models.Portfolio || mongoose.model('Portfolio', schema);
