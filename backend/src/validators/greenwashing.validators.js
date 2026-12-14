import { z } from 'zod';

export const checkBody = z.object({
  text: z.string().trim().min(10, 'Enter at least 10 characters').max(3000, 'At most 3,000 characters'),
  symbol: z.string().trim().max(20).regex(/^[A-Za-z0-9&-]*$/, 'Invalid symbol').transform((s) => s.toUpperCase() || undefined).optional(),
});
