import { describe, expect, it } from 'vitest';
import { forgotPasswordSchema } from '../../../src/dtos/forgot-password.dto.js';
import { loginSchema } from '../../../src/dtos/login.dto.js';
import { registerSchema } from '../../../src/dtos/register.dto.js';
import { resetPasswordSchema } from '../../../src/dtos/reset-password.dto.js';
import { verifyOtpSchema } from '../../../src/dtos/verify-otp.dto.js';

describe('authentication DTO schemas', () => {
  it('accepts a valid registration and enforces password length bounds', () => {
    const valid = registerSchema.safeParse({
      email: 'user@example.com',
      password: 'p'.repeat(72),
      displayName: 'Test User',
    });

    expect(valid.success).toBe(true);
    expect(registerSchema.safeParse({
      email: 'user@example.com',
      password: 'p'.repeat(73),
      displayName: 'Test User',
    }).success).toBe(false);
  });

  it('rejects malformed login credentials', () => {
    expect(loginSchema.safeParse({ email: 'not-an-email', password: 'password' }).success).toBe(false);
    expect(loginSchema.safeParse({ email: 'user@example.com', password: 'short' }).success).toBe(false);
  });

  it('trims and validates forgot-password email', () => {
    expect(forgotPasswordSchema.parse({ email: ' user@example.com ' }).email)
      .toBe('user@example.com');
    expect(forgotPasswordSchema.safeParse({ email: 'not-an-email' }).success).toBe(false);
  });

  it('accepts only six-digit OTP values', () => {
    expect(verifyOtpSchema.safeParse({ email: 'user@example.com', otp: '123456' }).success).toBe(true);
    expect(verifyOtpSchema.safeParse({ email: 'user@example.com', otp: '12345' }).success).toBe(false);
    expect(verifyOtpSchema.safeParse({ email: 'user@example.com', otp: '12a456' }).success).toBe(false);
  });

  it('requires a UUID reset token and a password within bcrypt limits', () => {
    expect(resetPasswordSchema.safeParse({
      resetToken: 'a5a21d7a-74f6-4fcb-84c0-ecb2c2f78d8a',
      newPassword: 'new-password',
    }).success).toBe(true);
    expect(resetPasswordSchema.safeParse({
      resetToken: 'not-a-uuid',
      newPassword: 'new-password',
    }).success).toBe(false);
    expect(resetPasswordSchema.safeParse({
      resetToken: 'a5a21d7a-74f6-4fcb-84c0-ecb2c2f78d8a',
      newPassword: 'p'.repeat(73),
    }).success).toBe(false);
  });
});
