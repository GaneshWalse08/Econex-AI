import { z } from 'zod';
import { OPTIONS } from '../models/InvestorProfile.js';

const sectors = z.array(z.string().trim().min(1).max(60)).max(30).default([]).transform((a) => [...new Set(a)]);

export const profileBody = z.object({
  ...Object.fromEntries(Object.entries(OPTIONS).map(([k, v]) => [k, z.enum(v)])),
  amount: z.number().min(100, 'At least ₹100').max(1e10).nullable().default(null),
  preferredSectors: sectors,
  avoidedSectors: sectors,
}).refine((p) => !p.preferredSectors.some((s) => p.avoidedSectors.includes(s)), {
  message: 'A business type cannot be both preferred and avoided', path: ['avoidedSectors'],
});
