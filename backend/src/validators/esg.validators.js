import { z } from 'zod';

const sector = z.string().trim().max(60).optional();
const page = z.coerce.number().int().min(1).default(1);
const limit = z.coerce.number().int().min(1).max(200).default(50);

export const rankingsQuery = z.object({
  sector,
  sort: z.enum(['esgScore', 'E', 'S', 'G', 'reliabilityScore', 'completeness', 'symbol']).default('esgScore'),
  order: z.enum(['asc', 'desc']).default('desc'),
  include: z.enum(['rated', 'all']).default('all'),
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
