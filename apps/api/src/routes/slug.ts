import z from 'zod';

// Только маленькие латинские буквы, цифры и дефис.
export const slugParamsSchema = z.object({
  slug: z.string().regex(/^[a-z0-9-]{1,64}$/),
});
