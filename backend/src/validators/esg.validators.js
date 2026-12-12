import { z } from 'zod';

const sector = z.string().trim().max(60).optional();
const page = z.coerce.number().int().min(1).default(1);
const limit = z.coerce.number().int().min(1).max(200).default(50);

export const rankingsQuery = z.object({
  sector,
  sort: z.enum(['esgScore', 'E', 'S', 'G', 'reliabilityScore', 'completeness', 'symbol']).default('esgScore'),
  order: z.enum(['asc', 'desc']).default('desc'),
  include: z.enum(['rated', 'all']).default('all'),
  // Which weighting orders the list when sort = esgScore: production (configured), equal or PCA weights.
  method: z.enum(['weighted', 'equal', 'pca']).default('weighted'),
  page,
  limit,
});

export const reliabilityQuery = z.object({
  sector,
  band: z.enum(['High', 'Medium', 'Low']).optional(),
  order: z.enum(['asc', 'desc']).default('asc'),
  page,
  limit,
});

const SYMBOL = /^[A-Z0-9&_.-]{1,20}$/;
export const compareQuery = z.object({
  symbols: z.string().trim().toUpperCase()
    .transform((v) => [...new Set(v.split(',').map((x) => x.trim()).filter(Boolean))])
    .refine((a) => a.length >= 2 && a.length <= 4, 'Pick 2 to 4 companies')
    .refine((a) => a.every((x) => SYMBOL.test(x)), 'Invalid symbol'),
});
