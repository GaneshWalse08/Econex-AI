import { mlClient } from '../integrations/mlService.client.js';
import { Company, FinancialFundamental, HistoricalPrice, Quote } from '../models/market.models.js';
import { ApiError } from '../utils/ApiError.js';
import { getOrSet } from '../utils/cache.js';
import { PROVIDER_LABEL } from './market.service.js';

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Two kinds of documents share financialfundamentals; always filter by source.
const KEY_STATS = 'yahoo_key_statistics';
const OUR_STATEMENTS = 'econex_statements';
const OUR_QUARTERS = 'econex_quarterly';

const RANGE_DAYS = { '1W': 7, '1M': 31, '3M': 92, '6M': 183, '1Y': 366, '3Y': 3 * 366, '5Y': 5 * 366, '10Y': 10 * 366, MAX: null };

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
      FinancialFundamental.findOne({ symbol, source: KEY_STATS }, { _id: 0 }).sort({ asOf: -1 }).lean(),
    ]);
    if (!company && !quote) throw ApiError.notFound(`Unknown symbol: ${symbol}`);
    return {
      data: { company, quote, fundamentals },
      meta: { source: PROVIDER_LABEL, asOf: quote?.quoteTime ?? null, freshness: quote?.freshness ?? null },
    };
  });
}

export async function getFundamentals(symbol) {
  const doc = await FinancialFundamental.findOne({ symbol, source: KEY_STATS }, { _id: 0 }).sort({ asOf: -1 }).lean();
  if (!doc) throw ApiError.notFound(`No fundamentals stored for ${symbol}`);
  return { data: doc, meta: { source: 'Yahoo Finance key statistics (provider aggregation)', asOf: doc.asOf, freshness: 'EOD' } };
}

/** Our own ratios per fiscal year (newest first) and the Financial Quality score of the latest year. */
export async function getFinancials(symbol) {
  return getOrSet(`stock:${symbol}:financials`, 6 * 3600, async () => {
    const [years, quarters] = await Promise.all([
      FinancialFundamental.find({ symbol, source: OUR_STATEMENTS }, { _id: 0, source: 0 }).sort({ periodEnd: -1 }).lean(),
      FinancialFundamental.find({ symbol, source: OUR_QUARTERS }, { _id: 0, periodEnd: 1, pl: 1, currency: 1 })
        .sort({ periodEnd: -1 }).limit(12).lean(),
    ]);
    if (!years.length) throw ApiError.notFound(`No financial statements stored for ${symbol}`);
    const latest = years.find((y) => y.isLatest) ?? years[0];
    return {
      data: { symbol, currency: latest.currency, financialQuality: latest.financialQuality ?? null, years, quarters },
      meta: {
        source: 'ECONEX ratios from annual statements published on Yahoo Finance (consolidated)',
        asOf: latest.asOf, asOfKind: 'datetime', freshness: 'ANNUAL', periodEnd: latest.periodEnd,
        note: 'Annual figures. Verify against the company annual report before relying on them.',
      },
    };
  });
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

const BENCHMARK = { symbol: '^NSEI', name: 'NIFTY 50' };

/**
 * Stock vs NIFTY 50 (and its sector index, if one is mapped), each rebased to 100 on the first
 * trading day that all of them share in the range. Price only (close) on both sides: indices are
 * price indices, so dividends are left out of the stock too for a like-for-like comparison.
 */
export async function getBenchmark(symbol, range) {
  return getOrSet(`stock:${symbol}:benchmark:${range}`, 30 * 60, async () => {
    const stock = await Quote.findOne({ symbol, kind: 'stock' }, { _id: 0, symbol: 1, name: 1, sector: 1 }).lean();
    if (!stock) throw ApiError.notFound(`Unknown symbol: ${symbol}`);
    const sectorIdx = stock.sector
      ? await Quote.findOne({ kind: 'sector', sector: stock.sector }, { _id: 0, symbol: 1, name: 1 }).lean()
      : null;
    const lines = [{ symbol, name: stock.name ?? symbol, role: 'stock' }, { ...BENCHMARK, role: 'market' }];
    if (sectorIdx) lines.push({ symbol: sectorIdx.symbol, name: sectorIdx.name, role: 'sector' });

    const last = await HistoricalPrice.findOne({ 'meta.symbol': symbol }, { date: 1 }).sort({ date: -1 }).lean();
    if (!last) throw ApiError.notFound(`No price history for ${symbol}`);
    const days = RANGE_DAYS[range];
    const since = days ? new Date(last.date.getTime() - days * 86400000) : null;
    const closes = await Promise.all(lines.map(async (l) => {
      const filter = { 'meta.symbol': l.symbol, ...(since ? { date: { $gte: since } } : {}) };
      const bars = await HistoricalPrice.find(filter, { _id: 0, date: 1, close: 1 }).sort({ date: 1 }).lean();
      return new Map(bars.filter((b) => b.close > 0).map((b) => [b.date.toISOString().slice(0, 10), b.close]));
    }));
    const present = lines.map((_, i) => closes[i].size > 0);
    const used = lines.filter((_, i) => present[i]);
    const maps = closes.filter((_, i) => present[i]);
    const dates = [...maps[0].keys()].filter((d) => maps.every((m) => m.has(d)));
    const base = dates.length ? maps.map((m) => m.get(dates[0])) : [];
    const points = dates.map((d) => ({
      date: d, ...Object.fromEntries(used.map((l, i) => [l.symbol, Math.round((maps[i].get(d) / base[i]) * 1e4) / 100])),
    }));
    const end = points.at(-1);
    return {
      data: {
        symbol, range,
        lines: used.map((l) => ({ ...l, changePct: end ? Math.round((end[l.symbol] - 100) * 100) / 100 : null })),
        missing: lines.filter((_, i) => !present[i]).map((l) => l.symbol),
        points,
      },
      meta: {
        source: PROVIDER_LABEL, asOf: last.date, asOfKind: 'date', freshness: 'EOD',
        note: 'Each line = close ÷ its close on the first common day × 100. Price only, dividends excluded on both sides.',
      },
    };
  });
}
