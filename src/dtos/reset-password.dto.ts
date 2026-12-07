import { z } from 'zod';

export const resetPasswordSchema = z.object({
  resetToken: z.string().uuid(),
  newPassword: z.string().min(8).max(72),
});

export type ResetPasswordDto = z.infer<typeof resetPasswordSchema>;
