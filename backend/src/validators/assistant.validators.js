import { z } from 'zod';

const id = z.string().regex(/^[a-f0-9]{24}$/i, 'Invalid conversation id');
export const idParam = z.object({ id });
export const askBody = z.object({
  question: z.string().trim().min(2, 'Type a question').max(500, 'Keep the question under 500 characters'),
  chatId: id.nullable().default(null),
  aiForPersonal: z.boolean().default(false),
});
