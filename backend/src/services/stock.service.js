import { mlClient } from '../integrations/mlService.client.js';
import { Company, FinancialFundamental, HistoricalPrice, Quote } from '../models/market.models.js';
import { ApiError } from '../utils/ApiError.js';
import { getOrSet } from '../utils/cache.js';
import { PROVIDER_LABEL } from './market.service.js';

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const RANGE_DAYS = { '1W': 7, '1M': 31, '3M': 92, '6M': 183, '1Y': 366, '3Y': 3 * 366, '5Y': 5 * 366, MAX: null };

/** Paginated, filterable list of universe stocks with their latest quote. */
export async function listStocks({ search, sector, sort, order, page, limit }) {
  const filter = { kind: 'stock' };
  if (sector) filter.sector = sector;
  if (search) {
    const rx = new RegExp(escapeRegex(search), 'i');
    filter.$or = [{ symbol: rx }, { name: rx }];
  }
  const direction = order === 'asc' ? 1 : -1;
  const [items, total, sectors] = await Promise.all([
    Quote.find(filter, { _id: 0 })
      .sort({ [sort]: direction, symbol: 1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Quote.countDocuments(filter),
    getOrSet('stocks:sectors', 3600, () => Quote.distinct('sector', { kind: 'stock' })),
  ]);
  const asOf = items.reduce((m, q) => (q.quoteTime > m ? q.quoteTime : m), null);
  return {
    data: { items, total, page, limit, pages: Math.ceil(total / limit), sectors: [...sectors].sort() },
    meta: { source: PROVIDER_LABEL, asOf, freshness: items[0]?.freshness ?? null },
  };
}

export async function getStock(symbol) {
  return getOrSet(`stock:${symbol}:detail`, 120, async () => {
    const [company, quote, fundamentals] = await Promise.all([
      Company.findOne({ symbol }, { _id: 0 }).lean(),
      Quote.findOne({ symbol }, { _id: 0 }).lean(),
      FinancialFundamental.findOne({ symbol }, { _id: 0 }).sort({ asOf: -1 }).lean(),
    ]);
    if (!company && !quote) throw ApiError.notFound(`Unknown symbol: ${symbol}`);
    return {
      data: { company, quote, fundamentals },
      meta: { source: PROVIDER_LABEL, asOf: quote?.quoteTime ?? null, freshness: quote?.freshness ?? null },
    };
  });
}

export async function getFundamentals(symbol) {
  const doc = await FinancialFundamental.findOne({ symbol }, { _id: 0 }).sort({ asOf: -1 }).lean();
  if (!doc) throw ApiError.notFound(`No fundamentals stored for ${symbol}`);
  return { data: doc, meta: { source: 'Yahoo Finance key statistics (provider aggregation)', asOf: doc.asOf, freshness: 'EOD' } };
}

export async function getHistory(symbol, range) {
  return getOrSet(`stock:${symbol}:history:${range}`, 30 * 60, async () => {
    const last = await HistoricalPrice.findOne({ 'meta.symbol': symbol }, { date: 1 }).sort({ date: -1 }).lean();
    if (!last) throw ApiError.notFound(`No price history for ${symbol}`);
    const days = RANGE_DAYS[range];
    const filter = { 'meta.symbol': symbol };
    if (days) filter.date = { $gte: new Date(last.date.getTime() - days * 86400000) };
    const bars = await HistoricalPrice.find(filter, { _id: 0, meta: 0 }).sort({ date: 1 }).lean();
    return {
      data: {
        symbol,
        range,
        bars: bars.map((b) => ({
          date: b.date.toISOString().slice(0, 10),
          open: b.open, high: b.high, low: b.low, close: b.close, adjClose: b.adjClose, volume: b.volume,
          ...(b.src === 'quote' ? { patched: true } : {}),
        })),
      },
      meta: { source: PROVIDER_LABEL, asOf: last.date, asOfKind: 'date', freshness: 'EOD', note: 'Daily bars; OHLC split-adjusted by provider.' },
    };
  });
}

export async function getTechnicals(symbol, range) {
  return getOrSet(`stock:${symbol}:technicals:${range}`, 30 * 60, async () => {
    const data = await mlClient.technicals(symbol, range);
    return { data, meta: { source: `${PROVIDER_LABEL}; indicators computed by ECONEX ML service`, asOf: data.asOf, freshness: 'EOD' } };
  });
}
