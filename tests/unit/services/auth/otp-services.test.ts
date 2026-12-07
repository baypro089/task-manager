import { createHash } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { OtpRateLimitService } from '../../../../src/services/auth/otp-rate-limit.service.js';
import { OtpService } from '../../../../src/services/auth/otp.service.js';

const mocks = vi.hoisted(() => ({
  redis: {
    setEx: vi.fn(),
    eval: vi.fn(),
    getDel: vi.fn(),
  },
}));

vi.mock('@/configuration/redis.js', () => ({
  redis: mocks.redis,
}));
vi.mock('@/configuration/env.js', () => ({
  env: {
    OTP_TTL_SECONDS: 300,
    RESET_TOKEN_TTL_SECONDS: 600,
  },
}));

describe('OtpService', () => {
  let service: OtpService;

  beforeEach(() => {
    vi.resetAllMocks();
    service = new OtpService();
  });

  it('generates and stores a six-digit OTP with the configured TTL', async () => {
    const otp = await service.generateOtp('user@example.com');

    expect(otp).toMatch(/^\d{6}$/);
    expect(mocks.redis.setEx).toHaveBeenCalledWith(`otp:user@example.com`, 300, otp);
  });

  it('verifies OTP through the atomic Redis operation', async () => {
    mocks.redis.eval.mockResolvedValueOnce(1).mockResolvedValueOnce(0);

    await expect(service.verifyOtp('user@example.com', '123456')).resolves.toBe(true);
    await expect(service.verifyOtp('user@example.com', '000000')).resolves.toBe(false);

    expect(mocks.redis.eval).toHaveBeenNthCalledWith(1, expect.stringContaining("redis.call('DEL'"), {
      keys: ['otp:user@example.com'],
      arguments: ['123456'],
    });
  });

  it('generates a UUID reset token with the configured TTL', async () => {
    const resetToken = await service.generateResetToken('user@example.com');

    expect(resetToken).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
    expect(mocks.redis.setEx).toHaveBeenCalledWith(`reset:${resetToken}`, 600, 'user@example.com');
  });

  it('consumes reset tokens with a single Redis get-and-delete operation', async () => {
    mocks.redis.getDel.mockResolvedValue('user@example.com');

    await expect(service.consumeResetToken('reset-id')).resolves.toBe('user@example.com');

    expect(mocks.redis.getDel).toHaveBeenCalledWith('reset:reset-id');
  });
});

describe('OtpRateLimitService', () => {
  let service: OtpRateLimitService;

  beforeEach(() => {
    vi.resetAllMocks();
    service = new OtpRateLimitService();
  });

  it('normalizes and hashes email before applying the rate-limit window', async () => {
    mocks.redis.eval.mockResolvedValue(3);
    const normalizedEmail = 'user@example.com';
    const emailHash = createHash('sha256').update(normalizedEmail).digest('hex');

    await expect(service.check(' User@Example.com ', 'forgot', 3, 300)).resolves.toBe(true);

    expect(mocks.redis.eval).toHaveBeenCalledWith(
      expect.stringContaining("redis.call('INCR'"),
      {
        keys: [`rate:forgot:${emailHash}`],
        arguments: ['300'],
      },
    );
  });

  it('rejects attempts beyond the configured maximum', async () => {
    mocks.redis.eval.mockResolvedValue(4);

    await expect(service.check('user@example.com', 'verify', 3, 300)).resolves.toBe(false);
  });
});
