import { describe, expect, it } from 'vitest';
import { UserMapper } from '../../../src/mappers/user.mapper.js';

describe('UserMapper.toResponse', () => {
  it('serializes timestamps and omits the password hash', () => {
    const user = {
      id: 'user-1',
      email: 'user@example.com',
      displayName: 'Test User',
      avatarUrl: null,
      isActive: true,
      passwordHash: 'must-not-leak',
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: '2026-01-02T00:00:00.000Z',
    } satisfies Parameters<typeof UserMapper.toResponse>[0];

    const result = UserMapper.toResponse(user);

    expect(result).toMatchObject({
      id: user.id,
      email: user.email,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-02T00:00:00.000Z',
    });
    expect(result).not.toHaveProperty('passwordHash');
  });
});
