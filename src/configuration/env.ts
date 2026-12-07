import { z } from 'zod';
import dotenv from 'dotenv';
dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().default(3000),
  DATABASE_URL: z.string().url(),
  JWT_SECRET: z.string().min(32),
  JWT_REFRESH_SECRET: z.string().min(32),
  JWT_EXPIRES_IN: z.string().default('7d'),
  REDIS_URL: z.string().url().default('redis://localhost:6379'),
  SOCKET_CORS_ORIGIN: z.string().default('http://localhost:5173'),
  SOCKET_PATH: z.string().default('/socket.io'),
  STORAGE_LOCAL_DIR: z.string().trim().min(1).default('./uploads'),
  MAX_UPLOAD_SIZE_MB: z.coerce.number().int().positive().default(10),
  SMTP_HOST: z.preprocess((value) => value === '' ? undefined : value, z.string().min(1).optional()),
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_SECURE: z.enum(['true', 'false']).default('false').transform((value) => value === 'true'),
  SMTP_USER: z.preprocess((value) => value === '' ? undefined : value, z.string().min(1).optional()),
  SMTP_PASS: z.preprocess((value) => value === '' ? undefined : value, z.string().min(1).optional()),
  SMTP_FROM: z.preprocess((value) => value === '' ? undefined : value, z.string().min(1).optional()),
  OTP_TTL_SECONDS: z.coerce.number().int().positive().default(300),
  RESET_TOKEN_TTL_SECONDS: z.coerce.number().int().positive().default(600),
}).superRefine((config, context) => {
  const mailSettings = [
    ['SMTP_HOST', config.SMTP_HOST],
    ['SMTP_USER', config.SMTP_USER],
    ['SMTP_PASS', config.SMTP_PASS],
    ['SMTP_FROM', config.SMTP_FROM],
  ] as const;
  const hasMailSettings = mailSettings.some(([, value]) => value !== undefined);

  if (hasMailSettings) {
    for (const [key, value] of mailSettings) {
      if (value === undefined) {
        context.addIssue({
          code: 'custom',
          path: [key],
          message: `${key} is required when SMTP is configured`,
        });
      }
    }
  }
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error('❌ Invalid environment variables:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}
export const env = parsed.data;