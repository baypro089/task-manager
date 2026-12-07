import { randomInt, randomUUID } from 'node:crypto';
import { redis } from '@/configuration/redis.js';
import { env } from '@/configuration/env.js';

const otpKey = (email: string) => `otp:${email}`;
const resetTokenKey = (token: string) => `reset:${token}`;

const VERIFY_OTP_SCRIPT = `
  local stored = redis.call('GET', KEYS[1])
  if stored == ARGV[1] then
    redis.call('DEL', KEYS[1])
    return 1
  end
  return 0
`;

export class OtpService {
  async generateOtp(email: string): Promise<string> {
    const otp = randomInt(100_000, 1_000_000).toString();
    await redis.setEx(otpKey(email), env.OTP_TTL_SECONDS, otp);
    return otp;
  }

  async verifyOtp(email: string, otp: string): Promise<boolean> {
    const result = await redis.eval(VERIFY_OTP_SCRIPT, {
      keys: [otpKey(email)],
      arguments: [otp],
    });
    return Number(result) === 1;
  }

  async generateResetToken(email: string): Promise<string> {
    const token = randomUUID();
    await redis.setEx(resetTokenKey(token), env.RESET_TOKEN_TTL_SECONDS, email);
    return token;
  }

  async consumeResetToken(token: string): Promise<string | null> {
    return redis.getDel(resetTokenKey(token));
  }
}

export const otpService = new OtpService();
