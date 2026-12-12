import mongoose from 'mongoose';

/**
 * A user's watchlist (Module 1). Node-owned user data, like User: the ML service never writes it.
 * One list per user; it stores symbols only. Prices come from the stocks collection when read, so
 * the list never holds a stale copy of a quote.
 */
export const WATCHLIST_MAX = 50;

const watchlistSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    items: {
      type: [{ _id: false, symbol: { type: String, required: true, maxlength: 30 }, addedAt: { type: Date, default: Date.now } }],
      validate: [(v) => v.length <= WATCHLIST_MAX, `A watchlist holds at most ${WATCHLIST_MAX} stocks`],
    },
  },
  { timestamps: true, versionKey: false },
);

export const Watchlist = mongoose.models.Watchlist || mongoose.model('Watchlist', watchlistSchema);
