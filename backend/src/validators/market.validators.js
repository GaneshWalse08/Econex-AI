import { z } from 'zod';

// Allows NSE symbols (M&M, BAJAJ-AUTO) and Yahoo index symbols (^NSEI, NIFTY_FIN_SERVICE.NS).
export const symbolParam = z.object({
  symbol: z.string().trim().min(1).max(30).regex(/^[A-Za-z0-9&^._-]+$/, 'Invalid symbol').transform((s) => s.toUpperCase()),
});

export const listStocksQuery = z.object({
  search: z.string().trim().max(50).optional(),
  sector: z.string().trim().max(60).optional(),
  sort: z.enum(['symbol', 'name', 'last', 'changePct', 'volume', 'tradedValue', 'marketCap']).default('marketCap'),
  order: z.enum(['asc', 'desc']).default('desc'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

export const historyQuery = z.object({
  range: z.enum(['1W', '1M', '3M', '6M', '1Y', '3Y', '5Y', '10Y', 'MAX']).default('1Y'),
});

export const technicalsQuery = z.object({
  range: z.enum(['1M', '3M', '6M', '1Y', '3Y', '5Y', '10Y', 'MAX']).default('1Y'),
});

export const limitQuery = z.object({ limit: z.coerce.number().int().min(1).max(10).default(10) });

export const jobParam = z.object({
  job: z.enum(['quotes', 'eod', 'history', 'history_full', 'profiles', 'fundamentals', 'esg_score', 'news', 'news_world', 'model_check']),
});
