// src/services/auth/auth.service.ts (phần bổ sung)
import { refreshTokenService } from './refresh-token.service.js';
import { tokenBlacklistService } from './token-blacklist.service.js';
import { signAccessToken, signRefreshToken, verifyToken } from '../../utils/jwt.js';
import { comparePassword, hashPassword } from '@/utils/password.js';
import { userRepository } from '@/repositories/index.js';
import type { RegisterDto } from '@/dtos/register.dto.js';
import { BadRequestError, ConflictError, UnauthorizedError } from '@/utils/errors.js';
import { mailService } from '@/services/mail.service.js';
import { otpRateLimitService } from './otp-rate-limit.service.js';
import { otpService } from './otp.service.js';

export class AuthService {

    /**
     * 
     * @param email 
     * @param password 
     * @returns 
     * Đăng nhập
     */
    async login(email: string, password: string) {
        const user = await userRepository.findByEmail(email);
        if (!user) throw new UnauthorizedError('Invalid credentials');

        const valid = await comparePassword(password, user.passwordHash);
        if (!valid) throw new UnauthorizedError('Invalid credentials');

        const accessToken = signAccessToken(user.id);
        const refreshToken = signRefreshToken(user.id);

        // Lưu refresh token jti vào Redis
        const payload = verifyToken(refreshToken);
        await refreshTokenService.store(user.id, payload.jti);

        return {
            user: { id: user.id, email: user.email, displayName: user.displayName },
            accessToken,
            refreshToken,
        };
    }

    /**
     * Đăng ký: 
     */
    async register(dto: RegisterDto) {
        const existingUser = await userRepository.findByEmail(dto.email);
        if (existingUser) throw new ConflictError('Email already in use');

        const user = await userRepository.create({
            email: dto.email,
            passwordHash: await hashPassword(dto.password),
            displayName: dto.displayName,
        });

        const accessToken = signAccessToken(user.id);
        const refreshToken = signRefreshToken(user.id);

        // Lưu refresh token jti vào Redis
        const payload = verifyToken(refreshToken);
        await refreshTokenService.store(user.id, payload.jti);

        return {
            user: { id: user.id, email: user.email, displayName: user.displayName },
            accessToken,
            refreshToken,
        };
    }

    /**
     * Refresh: đổi refresh token cũ lấy cặp token mới.
     * Nếu refresh token cũ không tồn tại trong Redis → có thể bị đánh cắp → revoke all.
     */
    async refresh(refreshToken: string) {
        let payload;
        try {
            payload = verifyToken(refreshToken);
        } catch {
            throw new UnauthorizedError('Invalid refresh token');
        }

        if (payload.type !== 'refresh') throw new UnauthorizedError('Invalid token type');

        const storedUserId = await refreshTokenService.verify(payload.jti);
        if (!storedUserId) {
            // Token không tồn tại → có thể đã bị rotation hoặc bị đánh cắp
            // Revoke toàn bộ session của user này để an toàn
            await refreshTokenService.revokeAll(payload.sub);
            throw new UnauthorizedError('Refresh token reuse detected. All sessions revoked.');
        }

        // Rotation: xóa token cũ, cấp token mới
        await refreshTokenService.revoke(payload.jti);

        const newAccessToken = signAccessToken(payload.sub);
        const newRefreshToken = signRefreshToken(payload.sub);
        const newPayload = verifyToken(newRefreshToken);
        await refreshTokenService.store(payload.sub, newPayload.jti);

        return { accessToken: newAccessToken, refreshToken: newRefreshToken };
    }

    /**
     * Logout: blacklist access token hiện tại + revoke refresh token.
     */
    async logout(params: {
        accessTokenJti: string;
        accessTokenExp: number;   // Unix timestamp (giây)
        refreshToken?: string;
    }) {
        const { accessTokenJti, accessTokenExp, refreshToken } = params;
        // Blacklist access token
        const ttl = accessTokenExp - Math.floor(Date.now() / 1000);
        if (ttl > 0) {
            await tokenBlacklistService.blacklist(accessTokenJti, ttl);
        }

        // Revoke refresh token nếu có
        if (refreshToken) {
            try {
                const refreshPayload = verifyToken(refreshToken);
                if (refreshPayload.type === 'refresh') {
                    await refreshTokenService.revoke(refreshPayload.jti);
                }
            } catch {
                // Refresh token invalid/hết hạn → bỏ qua (vẫn coi là logout thành công)
            }
        }
    }

    async forgotPassword(email: string): Promise<void> {
        const allowed = await otpRateLimitService.check(email, 'forgot', 3, 300);
        if (!allowed) {
            throw new BadRequestError('Quá nhiều yêu cầu, vui lòng thử lại sau');
        }

        const user = await userRepository.findByEmail(email);
        if (!user) return;

        const otp = await otpService.generateOtp(email);
        try {
            await mailService.sendOtpEmail(email, otp);
        } catch (error) {
            const reason = error instanceof Error ? error.message : 'Unknown mail delivery error';
            console.error('Failed to send password reset OTP email:', reason);
        }
    }

    async verifyOtp(email: string, otp: string): Promise<{ resetToken: string }> {
        const allowed = await otpRateLimitService.check(email, 'verify', 5, 300);
        if (!allowed) {
            throw new BadRequestError('Quá nhiều lần thử, vui lòng yêu cầu mã OTP mới');
        }

        const valid = await otpService.verifyOtp(email, otp);
        if (!valid) {
            throw new BadRequestError('OTP không hợp lệ hoặc đã hết hạn');
        }

        const user = await userRepository.findByEmail(email);
        if (!user) {
            throw new BadRequestError('OTP không hợp lệ hoặc đã hết hạn');
        }

        const resetToken = await otpService.generateResetToken(email);
        return { resetToken };
    }

    async resetPassword(resetToken: string, newPassword: string): Promise<void> {
        const email = await otpService.consumeResetToken(resetToken);
        if (!email) {
            throw new BadRequestError('Reset token không hợp lệ hoặc đã hết hạn');
        }

        const user = await userRepository.findByEmail(email);
        if (!user) {
            throw new BadRequestError('Reset token không hợp lệ hoặc đã hết hạn');
        }

        const passwordHash = await hashPassword(newPassword);
        await userRepository.update(user.id, { passwordHash });
        await refreshTokenService.revokeAll(user.id);
    }
}

export const authService = new AuthService();