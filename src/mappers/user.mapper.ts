import type { UserResponse } from '@/responses/user.response.js';
import type { User } from '@/generated/prisma/client.js';

type UserWithSerializedDates = Omit<User, 'createdAt' | 'updatedAt'> & {
    createdAt: Date | string;
    updatedAt: Date | string;
};

function toISOString(value: Date | string): string {
    return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

export const UserMapper = {
    toResponse(user: UserWithSerializedDates): UserResponse {
        const { passwordHash, ...safe } = user;
        return { ...safe, createdAt: toISOString(user.createdAt), updatedAt: toISOString(user.updatedAt) };
    },

    toResponseList(users: UserWithSerializedDates[]): UserResponse[] {
        return users.map(UserMapper.toResponse);
    }
}