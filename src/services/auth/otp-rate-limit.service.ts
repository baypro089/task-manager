import { createHash } from 'node:crypto';
import { redis } from '@/configuration/redis.js';

const RATE_LIMIT_SCRIPT = `
  local count = redis.call('INCR', KEYS[1])
  if count == 1 then
    redis.call('EXPIRE', KEYS[1], ARGV[1])
  end
  return count
`;

export class OtpRateLimitService {
  async check(
    email: string,
    action: 'forgot' | 'verify',
    max: number,
    windowSeconds: number,
  ): Promise<boolean> {
    const normalizedEmail = email.trim().toLowerCase();
    const emailHash = createHash('sha256').update(normalizedEmail).digest('hex');
    const key = `rate:${action}:${emailHash}`;
    const count = await redis.eval(RATE_LIMIT_SCRIPT, {
      keys: [key],
      arguments: [String(windowSeconds)],
    });

    return Number(count) <= max;
  }
}

export const otpRateLimitService = new OtpRateLimitService();
