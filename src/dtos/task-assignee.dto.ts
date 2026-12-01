import { z } from 'zod';

export const assignUserSchema = z.object({
    userId: z.string().uuid(),
});

export type AssignUserDto = z.infer<typeof assignUserSchema>;