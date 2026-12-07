import { describe, expect, it } from 'vitest';
import { queryUserSchema, updateUserSchema } from '../../../src/dtos/user.dtos.js';

describe('user DTO schemas', () => {
  it('coerces query pagination and parses false as false for isActive', () => {
    expect(queryUserSchema.parse({ page: '2', isActive: 'false' })).toMatchObject({
      page: 2,
      pageSize: 10,
      isActive: false,
    });
  });

  it('parses string boolean updates without treating "false" as true', () => {
    expect(updateUserSchema.parse({ isActive: 'false' })).toEqual({ isActive: false });
    expect(updateUserSchema.parse({ isActive: 'true' })).toEqual({ isActive: true });
  });
});
