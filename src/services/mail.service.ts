import nodemailer, { type Transporter } from 'nodemailer';
import { env } from '@/configuration/env.js';
import { ServiceUnavailableError } from '@/utils/errors.js';

export class MailService {
  private readonly transporter: Transporter | undefined;

  constructor() {
    if (env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS && env.SMTP_FROM) {
      this.transporter = nodemailer.createTransport({
        host: env.SMTP_HOST,
        port: env.SMTP_PORT,
        secure: env.SMTP_SECURE,
        auth: {
          user: env.SMTP_USER,
          pass: env.SMTP_PASS,
        },
      });
    }
  }

  async sendOtpEmail(to: string, otp: string): Promise<void> {
    if (!this.transporter || !env.SMTP_FROM) {
      throw new ServiceUnavailableError('SMTP email delivery is not configured');
    }

    const validityMinutes = Math.ceil(env.OTP_TTL_SECONDS / 60);
    await this.transporter.sendMail({
      from: env.SMTP_FROM,
      to,
      subject: 'Mã OTP đặt lại mật khẩu',
      text: `Mã OTP đặt lại mật khẩu của bạn là ${otp}. Mã có hiệu lực trong ${validityMinutes} phút.`,
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 480px; margin: auto;">
          <h2>Đặt lại mật khẩu</h2>
          <p>Mã OTP của bạn là:</p>
          <p style="font-size: 32px; font-weight: bold; letter-spacing: 8px;
                    background: #f3f4f6; padding: 16px; text-align: center;
                    border-radius: 8px;">
            ${otp}
          </p>
          <p>Mã có hiệu lực trong <strong>${validityMinutes} phút</strong>.</p>
          <p>Nếu bạn không yêu cầu đặt lại mật khẩu, hãy bỏ qua email này.</p>
        </div>
      `,
    });
  }
}

export const mailService = new MailService();