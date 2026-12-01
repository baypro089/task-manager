import { z } from 'zod';

export const createLabelSchema = z.object({
  name: z.string().trim().min(1).max(50),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/, 'Color must be hex #RRGGBB'),
});
export type CreateLabelDto = z.infer<typeof createLabelSchema>;

export const updateLabelSchema = z
  .object({
    name: z.string().trim().min(1).max(50).optional(),
    color: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
  })
  .refine((d) => Object.keys(d).length > 0, { message: 'At least one field must be provided' });
export type UpdateLabelDto = z.infer<typeof updateLabelSchema>;

export const attachLabelSchema = z.object({
  labelId: z.string().uuid(),
});
export type AttachLabelDto = z.infer<typeof attachLabelSchema>;