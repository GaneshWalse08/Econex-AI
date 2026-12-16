import { z } from 'zod';

export const overviewQuery = z.object({
  symbol: z.string().trim().max(30).regex(/^[A-Za-z0-9&^._-]*$/, 'Invalid symbol').transform((s) => s.toUpperCase() || undefined).optional(),
  sentiment: z.enum(['positive', 'neutral', 'negative']).optional(),
  relation: z.enum(['about', 'mentioned']).optional(),
});

export const feedQuery = z.object({
  sector: z.string().trim().min(1).max(60).optional(),
  sentiment: z.enum(['positive', 'neutral', 'negative']).optional(),
  region: z.enum(['India', 'World']).optional(),
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD').refine((d) => !Number.isNaN(Date.parse(d)), 'Invalid date').optional(),
  q: z.string().trim().max(80).transform((s) => s || undefined).optional(),
  page: z.coerce.number().int().min(1).max(500).default(1),
});

export const sectorsQuery = z.object({ days: z.coerce.number().int().refine((n) => [1, 5, 20].includes(n), 'days must be 1, 5 or 20').default(5) });

export const sentimentBody = z.object({
  text: z.string().trim().min(5, 'Enter at least 5 characters').max(500, 'At most 500 characters'),
  company: z.string().trim().max(80).transform((s) => s || undefined).optional(),
});
