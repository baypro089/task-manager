import { z } from 'zod';

export const verifyOtpSchema = z.object({
  email: z.string().trim().email(),
  otp: z.string().regex(/^\d{6}$/, 'OTP phải có 6 chữ số'),
});

export type VerifyOtpDto = z.infer<typeof verifyOtpSchema>;
