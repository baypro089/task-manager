import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RefreshTokenService } from '../../../../src/services/auth/refresh-token.service.js';
import { TokenBlacklistService } from '../../../../src/services/auth/token-blacklist.service.js';

const mocks = vi.hoisted(() => ({
  redis: {
    setEx: vi.fn(),
    sAdd: vi.fn(),
    expire: vi.fn(),
    get: vi.fn(),
    del: vi.fn(),
    sMembers: vi.fn(),
  },
}));

vi.mock('@/configuration/redis.js', () => ({
  redis: mocks.redis,
}));

describe('RefreshTokenService', () => {
  let service: RefreshTokenService;

  beforeEach(() => {
    vi.resetAllMocks();
    service = new RefreshTokenService();
  });

  it('stores refresh-token membership with a seven-day lifetime', async () => {
    await service.store('user-id', 'token-jti');

    expect(mocks.redis.setEx).toHaveBeenCalledWith('refresh:token-jti', 604800, 'user-id');
    expect(mocks.redis.sAdd).toHaveBeenCalledWith('user_refresh:user-id', 'token-jti');
    expect(mocks.redis.expire).toHaveBeenCalledWith('user_refresh:user-id', 604800);
  });

  it('looks up and revokes an individual refresh token', async () => {
    mocks.redis.get.mockResolvedValue('user-id');

    await expect(service.verify('token-jti')).resolves.toBe('user-id');
    await service.revoke('token-jti');

    expect(mocks.redis.get).toHaveBeenCalledWith('refresh:token-jti');
    expect(mocks.redis.del).toHaveBeenCalledWith('refresh:token-jti');
  });

  it('revokes all refresh tokens and the user index', async () => {
    mocks.redis.sMembers.mockResolvedValue(['jti-1', 'jti-2']);

    await service.revokeAll('user-id');

    expect(mocks.redis.sMembers).toHaveBeenCalledWith('user_refresh:user-id');
    expect(mocks.redis.del).toHaveBeenCalledWith(['refresh:jti-1', 'refresh:jti-2']);
    expect(mocks.redis.del).toHaveBeenCalledWith('user_refresh:user-id');
  });

  it('does not issue a token-key deletion when the user has no sessions', async () => {
    mocks.redis.sMembers.mockResolvedValue([]);

    await service.revokeAll('user-id');

    expect(mocks.redis.del).toHaveBeenCalledTimes(1);
    expect(mocks.redis.del).toHaveBeenCalledWith('user_refresh:user-id');
  });
});

describe('TokenBlacklistService', () => {
  let service: TokenBlacklistService;

  beforeEach(() => {
    vi.resetAllMocks();
    service = new TokenBlacklistService();
  });

  it('stores a blacklist entry for the remaining token lifetime', async () => {
    await service.blacklist('access-jti', 45);

    expect(mocks.redis.setEx).toHaveBeenCalledWith('blacklist:access-jti', 45, '1');
  });

  it('reports whether a token jti is blacklisted', async () => {
    mocks.redis.get.mockResolvedValueOnce('1').mockResolvedValueOnce(null);

    await expect(service.isBlacklisted('blocked-jti')).resolves.toBe(true);
    await expect(service.isBlacklisted('allowed-jti')).resolves.toBe(false);
  });
});
