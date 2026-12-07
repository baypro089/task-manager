import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from '../../../src/services/auth/auth.service.js';
import { BadRequestError, ConflictError, UnauthorizedError } from '../../../src/utils/errors.js';

const mocks = vi.hoisted(() => ({
  userRepository: {
    findByEmail: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
  },
  refreshTokenService: {
    store: vi.fn(),
    verify: vi.fn(),
    revoke: vi.fn(),
    revokeAll: vi.fn(),
  },
  tokenBlacklistService: {
    blacklist: vi.fn(),
  },
  signAccessToken: vi.fn(),
  signRefreshToken: vi.fn(),
  verifyToken: vi.fn(),
  comparePassword: vi.fn(),
  hashPassword: vi.fn(),
  mailService: {
    sendOtpEmail: vi.fn(),
  },
  otpRateLimitService: {
    check: vi.fn(),
  },
  otpService: {
    generateOtp: vi.fn(),
    verifyOtp: vi.fn(),
    generateResetToken: vi.fn(),
    consumeResetToken: vi.fn(),
  },
}));

vi.mock('@/repositories/index.js', () => ({
  userRepository: mocks.userRepository,
}));
vi.mock('@/services/auth/refresh-token.service.js', () => ({
  refreshTokenService: mocks.refreshTokenService,
}));
vi.mock('@/services/auth/token-blacklist.service.js', () => ({
  tokenBlacklistService: mocks.tokenBlacklistService,
}));
vi.mock('../../../src/utils/jwt.js', () => ({
  signAccessToken: mocks.signAccessToken,
  signRefreshToken: mocks.signRefreshToken,
  verifyToken: mocks.verifyToken,
}));
vi.mock('@/utils/password.js', () => ({
  comparePassword: mocks.comparePassword,
  hashPassword: mocks.hashPassword,
}));
vi.mock('@/services/mail.service.js', () => ({
  mailService: mocks.mailService,
}));
vi.mock('@/services/auth/otp-rate-limit.service.js', () => ({
  otpRateLimitService: mocks.otpRateLimitService,
}));
vi.mock('@/services/auth/otp.service.js', () => ({
  otpService: mocks.otpService,
}));

const user = {
  id: 'user-id',
  email: 'user@example.com',
  displayName: 'Test User',
  passwordHash: 'stored-hash',
};

describe('AuthService', () => {
  let service: AuthService;

  beforeEach(() => {
    vi.resetAllMocks();
    service = new AuthService();
  });

  describe('login', () => {
    it('returns a public user and stores the refresh token jti', async () => {
      mocks.userRepository.findByEmail.mockResolvedValue(user);
      mocks.comparePassword.mockResolvedValue(true);
      mocks.signAccessToken.mockReturnValue('access-token');
      mocks.signRefreshToken.mockReturnValue('refresh-token');
      mocks.verifyToken.mockReturnValue({ sub: user.id, jti: 'refresh-jti', type: 'refresh' });

      const result = await service.login(user.email, 'password');

      expect(result).toEqual({
        user: { id: user.id, email: user.email, displayName: user.displayName },
        accessToken: 'access-token',
        refreshToken: 'refresh-token',
      });
      expect(mocks.refreshTokenService.store).toHaveBeenCalledWith(user.id, 'refresh-jti');
      expect(result.user).not.toHaveProperty('passwordHash');
    });

    it('rejects unknown email without checking a password', async () => {
      mocks.userRepository.findByEmail.mockResolvedValue(null);

      await expect(service.login('missing@example.com', 'password'))
        .rejects.toBeInstanceOf(UnauthorizedError);

      expect(mocks.comparePassword).not.toHaveBeenCalled();
      expect(mocks.signAccessToken).not.toHaveBeenCalled();
    });

    it('rejects an incorrect password', async () => {
      mocks.userRepository.findByEmail.mockResolvedValue(user);
      mocks.comparePassword.mockResolvedValue(false);

      await expect(service.login(user.email, 'wrong-password'))
        .rejects.toBeInstanceOf(UnauthorizedError);

      expect(mocks.refreshTokenService.store).not.toHaveBeenCalled();
    });
  });

  describe('register', () => {
    const dto = {
      email: user.email,
      password: 'password',
      displayName: user.displayName,
    };

    it('hashes the password, creates the user, and stores a refresh token', async () => {
      mocks.userRepository.findByEmail.mockResolvedValue(null);
      mocks.hashPassword.mockResolvedValue('new-password-hash');
      mocks.userRepository.create.mockResolvedValue(user);
      mocks.signAccessToken.mockReturnValue('access-token');
      mocks.signRefreshToken.mockReturnValue('refresh-token');
      mocks.verifyToken.mockReturnValue({ sub: user.id, jti: 'refresh-jti', type: 'refresh' });

      const result = await service.register(dto);

      expect(mocks.userRepository.create).toHaveBeenCalledWith({
        email: dto.email,
        passwordHash: 'new-password-hash',
        displayName: dto.displayName,
      });
      expect(result.user).toEqual({
        id: user.id,
        email: user.email,
        displayName: user.displayName,
      });
      expect(mocks.refreshTokenService.store).toHaveBeenCalledWith(user.id, 'refresh-jti');
    });

    it('rejects an email that is already registered', async () => {
      mocks.userRepository.findByEmail.mockResolvedValue(user);

      await expect(service.register(dto)).rejects.toBeInstanceOf(ConflictError);

      expect(mocks.hashPassword).not.toHaveBeenCalled();
      expect(mocks.userRepository.create).not.toHaveBeenCalled();
    });
  });

  describe('refresh', () => {
    it('rejects an invalid token as unauthorized', async () => {
      mocks.verifyToken.mockImplementation(() => {
        throw new Error('invalid signature');
      });

      await expect(service.refresh('invalid-token')).rejects.toBeInstanceOf(UnauthorizedError);

      expect(mocks.refreshTokenService.verify).not.toHaveBeenCalled();
    });

    it('rejects an access token used as a refresh token', async () => {
      mocks.verifyToken.mockReturnValue({ sub: user.id, jti: 'access-jti', type: 'access' });

      await expect(service.refresh('access-token')).rejects.toBeInstanceOf(UnauthorizedError);

      expect(mocks.refreshTokenService.verify).not.toHaveBeenCalled();
    });

    it('rotates a valid refresh token and persists the new jti', async () => {
      mocks.verifyToken
        .mockReturnValueOnce({ sub: user.id, jti: 'old-jti', type: 'refresh' })
        .mockReturnValueOnce({ sub: user.id, jti: 'new-jti', type: 'refresh' });
      mocks.refreshTokenService.verify.mockResolvedValue(user.id);
      mocks.signAccessToken.mockReturnValue('new-access-token');
      mocks.signRefreshToken.mockReturnValue('new-refresh-token');

      const result = await service.refresh('old-refresh-token');

      expect(result).toEqual({
        accessToken: 'new-access-token',
        refreshToken: 'new-refresh-token',
      });
      expect(mocks.refreshTokenService.revoke).toHaveBeenCalledWith('old-jti');
      expect(mocks.refreshTokenService.store).toHaveBeenCalledWith(user.id, 'new-jti');
    });

    it('revokes all sessions when a refresh token jti is no longer stored', async () => {
      mocks.verifyToken.mockReturnValue({ sub: user.id, jti: 'reused-jti', type: 'refresh' });
      mocks.refreshTokenService.verify.mockResolvedValue(null);

      await expect(service.refresh('reused-refresh-token')).rejects.toBeInstanceOf(UnauthorizedError);

      expect(mocks.refreshTokenService.revokeAll).toHaveBeenCalledWith(user.id);
      expect(mocks.signAccessToken).not.toHaveBeenCalled();
    });
  });

  describe('logout', () => {
    it('blacklists a live access token and revokes a valid refresh token', async () => {
      vi.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000);
      mocks.verifyToken.mockReturnValue({ sub: user.id, jti: 'refresh-jti', type: 'refresh' });

      await service.logout({
        accessTokenJti: 'access-jti',
        accessTokenExp: 1_700_000_060,
        refreshToken: 'refresh-token',
      });

      expect(mocks.tokenBlacklistService.blacklist).toHaveBeenCalledWith('access-jti', 60);
      expect(mocks.refreshTokenService.revoke).toHaveBeenCalledWith('refresh-jti');
    });

    it('does not blacklist an expired access token', async () => {
      vi.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000);

      await service.logout({ accessTokenJti: 'expired-jti', accessTokenExp: 1_699_999_999 });

      expect(mocks.tokenBlacklistService.blacklist).not.toHaveBeenCalled();
    });

    it('still succeeds when an optional refresh token is invalid', async () => {
      mocks.verifyToken.mockImplementation(() => {
        throw new Error('expired');
      });

      await expect(service.logout({
        accessTokenJti: 'access-jti',
        accessTokenExp: 1_699_999_999,
        refreshToken: 'invalid-refresh-token',
      })).resolves.toBeUndefined();

      expect(mocks.refreshTokenService.revoke).not.toHaveBeenCalled();
    });
  });

  describe('forgotPassword', () => {
    it('rejects requests over the rate limit before looking up the user', async () => {
      mocks.otpRateLimitService.check.mockResolvedValue(false);

      await expect(service.forgotPassword(user.email)).rejects.toBeInstanceOf(BadRequestError);

      expect(mocks.userRepository.findByEmail).not.toHaveBeenCalled();
    });

    it('does not reveal whether an email exists', async () => {
      mocks.otpRateLimitService.check.mockResolvedValue(true);
      mocks.userRepository.findByEmail.mockResolvedValue(null);

      await expect(service.forgotPassword('missing@example.com')).resolves.toBeUndefined();

      expect(mocks.otpService.generateOtp).not.toHaveBeenCalled();
      expect(mocks.mailService.sendOtpEmail).not.toHaveBeenCalled();
    });

    it('sends an OTP for a registered account', async () => {
      mocks.otpRateLimitService.check.mockResolvedValue(true);
      mocks.userRepository.findByEmail.mockResolvedValue(user);
      mocks.otpService.generateOtp.mockResolvedValue('123456');

      await service.forgotPassword(user.email);

      expect(mocks.otpService.generateOtp).toHaveBeenCalledWith(user.email);
      expect(mocks.mailService.sendOtpEmail).toHaveBeenCalledWith(user.email, '123456');
    });

    it('does not fail the request when email delivery fails', async () => {
      mocks.otpRateLimitService.check.mockResolvedValue(true);
      mocks.userRepository.findByEmail.mockResolvedValue(user);
      mocks.otpService.generateOtp.mockResolvedValue('123456');
      mocks.mailService.sendOtpEmail.mockRejectedValue(new Error('SMTP unavailable'));
      vi.spyOn(console, 'error').mockImplementation(() => undefined);

      await expect(service.forgotPassword(user.email)).resolves.toBeUndefined();

      expect(console.error).toHaveBeenCalled();
    });
  });

  describe('verifyOtp', () => {
    it('rejects attempts over the rate limit without checking the OTP', async () => {
      mocks.otpRateLimitService.check.mockResolvedValue(false);

      await expect(service.verifyOtp(user.email, '123456')).rejects.toBeInstanceOf(BadRequestError);

      expect(mocks.otpService.verifyOtp).not.toHaveBeenCalled();
    });

    it('rejects an invalid OTP without issuing a reset token', async () => {
      mocks.otpRateLimitService.check.mockResolvedValue(true);
      mocks.otpService.verifyOtp.mockResolvedValue(false);

      await expect(service.verifyOtp(user.email, '000000')).rejects.toBeInstanceOf(BadRequestError);

      expect(mocks.otpService.generateResetToken).not.toHaveBeenCalled();
    });

    it('issues a reset token only after a valid OTP and account lookup', async () => {
      mocks.otpRateLimitService.check.mockResolvedValue(true);
      mocks.otpService.verifyOtp.mockResolvedValue(true);
      mocks.userRepository.findByEmail.mockResolvedValue(user);
      mocks.otpService.generateResetToken.mockResolvedValue('reset-token');

      await expect(service.verifyOtp(user.email, '123456')).resolves.toEqual({
        resetToken: 'reset-token',
      });
      expect(mocks.otpService.generateResetToken).toHaveBeenCalledWith(user.email);
    });
  });

  describe('resetPassword', () => {
    it('rejects an invalid or expired reset token', async () => {
      mocks.otpService.consumeResetToken.mockResolvedValue(null);

      await expect(service.resetPassword('invalid-token', 'new-password'))
        .rejects.toBeInstanceOf(BadRequestError);

      expect(mocks.userRepository.update).not.toHaveBeenCalled();
    });

    it('updates the password hash and revokes all refresh sessions', async () => {
      mocks.otpService.consumeResetToken.mockResolvedValue(user.email);
      mocks.userRepository.findByEmail.mockResolvedValue(user);
      mocks.hashPassword.mockResolvedValue('updated-password-hash');

      await service.resetPassword('reset-token', 'new-password');

      expect(mocks.userRepository.update).toHaveBeenCalledWith(user.id, {
        passwordHash: 'updated-password-hash',
      });
      expect(mocks.refreshTokenService.revokeAll).toHaveBeenCalledWith(user.id);
    });
  });
});
