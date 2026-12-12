import { Quote } from '../models/market.models.js';
import { WATCHLIST_MAX, Watchlist } from '../models/Watchlist.js';
import { ApiError } from '../utils/ApiError.js';
import { PROVIDER_LABEL } from './market.service.js';

const QUOTE_FIELDS = { _id: 0, symbol: 1, name: 1, sector: 1, last: 1, change: 1, changePct: 1, dayHigh: 1, dayLow: 1,
  volume: 1, fiftyTwoWeekHigh: 1, fiftyTwoWeekLow: 1, marketCap: 1, quoteTime: 1, freshness: 1 };

/** The user's watchlist with each stock's latest stored quote (newest addition first). */
export async function getWatchlist(userId) {
  const list = await Watchlist.findOne({ userId }).lean();
  const items = [...(list?.items ?? [])].sort((a, b) => b.addedAt - a.addedAt);
  const quotes = await Quote.find({ symbol: { $in: items.map((i) => i.symbol) }, kind: 'stock' }, QUOTE_FIELDS).lean();
  const bySymbol = Object.fromEntries(quotes.map((q) => [q.symbol, q]));
  const asOf = quotes.reduce((m, q) => (q.quoteTime > m ? q.quoteTime : m), null);
  return {
    data: { items: items.map((i) => ({ symbol: i.symbol, addedAt: i.addedAt, quote: bySymbol[i.symbol] ?? null })), max: WATCHLIST_MAX },
    meta: { source: PROVIDER_LABEL, asOf, asOfKind: 'datetime', freshness: 'EOD' },
  };
}

export async function addToWatchlist(userId, symbol) {
  const known = await Quote.exists({ symbol, kind: 'stock' });
  if (!known) throw ApiError.notFound(`Unknown stock: ${symbol}`);
  const list = await Watchlist.findOne({ userId }, { items: 1 }).lean();
  const items = list?.items ?? [];
  if (!items.some((i) => i.symbol === symbol)) {
    if (items.length >= WATCHLIST_MAX) throw ApiError.badRequest(`A watchlist holds at most ${WATCHLIST_MAX} stocks`);
    // $addToSet on the symbol alone is not possible with addedAt, so guard the push with a filter.
    await Watchlist.updateOne(
      { userId, 'items.symbol': { $ne: symbol } },
      { $push: { items: { symbol, addedAt: new Date() } } },
      { upsert: !list },
    ).catch((err) => { if (err.code !== 11000) throw err; });
  }
  return getWatchlist(userId);
}

export async function removeFromWatchlist(userId, symbol) {
  await Watchlist.updateOne({ userId }, { $pull: { items: { symbol } } });
  return getWatchlist(userId);
}
