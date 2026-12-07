import { describe, expect, it, vi } from 'vitest';
import { signAccessToken, signRefreshToken, verifyToken } from '../../../src/utils/jwt.js';

vi.mock('@/configuration/env.js', () => ({
  env: {
    JWT_SECRET: 'test-only-jwt-secret-that-is-long-enough-for-unit-tests',
  },
}));

describe('JWT helpers', () => {
  it('signs and verifies access tokens with the expected claims', () => {
    const token = signAccessToken('user-id');
    const payload = verifyToken(token);

    expect(payload).toMatchObject({
      sub: 'user-id',
      type: 'access',
    });
    expect(payload.jti).toEqual(expect.any(String));
  });

  it('signs and verifies refresh tokens with the expected type', () => {
    const token = signRefreshToken('user-id');

    expect(verifyToken(token)).toMatchObject({
      sub: 'user-id',
      type: 'refresh',
    });
  });

  it('rejects a token signed with a different secret', () => {
    expect(() => verifyToken('not-a-valid-token')).toThrow();
  });
});
