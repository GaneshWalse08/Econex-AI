import { z } from 'zod';
import { HOLDINGS_MAX, SOURCES } from '../models/Portfolio.js';

const symbol = z.string().trim().min(1).max(30).regex(/^[A-Za-z0-9&._-]+$/, 'Invalid symbol').transform((s) => s.toUpperCase());
const amount = z.number().min(1000, 'At least ₹1,000').max(1e10);
const share = z.number().min(0.01).max(1);

export const idParam = z.object({ id: z.string().regex(/^[a-f0-9]{24}$/i, 'Invalid portfolio id') });

export const optimizeBody = z.object({
  symbols: z.array(symbol).min(2, 'Choose at least 2 stocks').max(HOLDINGS_MAX).transform((a) => [...new Set(a)]),
  keep: z.array(symbol).max(HOLDINGS_MAX).default([]),
  amount,
  maxStock: share.default(0.2),
  maxSector: share.default(0.4),
}).refine((b) => b.symbols.length >= 2, { message: 'Choose at least 2 different stocks', path: ['symbols'] })
  .refine((b) => b.keep.every((k) => b.symbols.includes(k)), { message: 'A stock to keep must be in the list', path: ['keep'] });

/** The ready-made drafts (ml-service/src/portfolio/drafts.py). */
export const DRAFTS = ['greenest', 'planet', 'people', 'well_run', 'green_strong', 'past_winners', 'growing', 'dividends', 'low_price', 'calm', 'strong', 'giants', 'banks', 'technology', 'health', 'energy', 'everyday'];

export const suggestBody = z.object({
  kind: z.enum(['for_you', 'sector', 'overall', ...DRAFTS]),
  amount,
  sectors: z.array(z.string().trim().min(1).max(60)).max(10).default([]).transform((a) => [...new Set(a)].sort()),
}).refine((b) => b.kind !== 'sector' || b.sectors.length > 0, { message: 'Pick at least one sector', path: ['sectors'] });

export const GOALS = ['balanced_risk', 'min_risk', 'esg_tilt', 'equal', 'max_sharpe'];

/** Improve a saved portfolio: a goal, limits, and optional swaps (shares to add and shares to sell completely). */
export const improveBody = z.object({
  goal: z.enum(GOALS).default('balanced_risk'),
  maxStock: share.default(0.2),
  maxSector: share.default(0.4),
  extra: z.number().min(0).max(1e10).default(0),
  keep: z.array(symbol).max(HOLDINGS_MAX).default([]),
  add: z.array(symbol).max(10).default([]).transform((a) => [...new Set(a)]),
  drop: z.array(symbol).max(HOLDINGS_MAX).default([]).transform((a) => [...new Set(a)]),
}).refine((b) => !b.add.some((a) => b.drop.includes(a)), { message: 'A stock cannot be added and removed at once', path: ['add'] });

const holdings = z.array(z.object({ symbol, shares: z.number().int().min(1).max(1e7) })).min(1, 'Add at least one stock').max(HOLDINGS_MAX)
  .refine((h) => new Set(h.map((x) => x.symbol)).size === h.length, 'Each stock may appear once');

export const createBody = z.object({
  name: z.string().trim().min(1, 'Give the portfolio a name').max(60),
  source: z.enum(SOURCES).default('manual'),
  method: z.string().trim().max(30).nullable().default(null),
  holdings,
  cash: z.number().min(0).max(1e10).default(0),
  settings: z.object({
    amount: z.number().optional(), maxStock: z.number().optional(), maxSector: z.number().optional(),
    kind: z.string().max(20).optional(), sectors: z.array(z.string().max(60)).max(10).optional(), keep: z.array(z.string().max(30)).max(HOLDINGS_MAX).optional(),
  }).strict().nullable().default(null),
});

export const updateBody = z.object({
  name: z.string().trim().min(1).max(60).optional(),
  holdings: holdings.optional(),
  cash: z.number().min(0).max(1e10).optional(),
}).refine((b) => Object.keys(b).length > 0, 'Nothing to change');
