import type { CreateUserDto, QueryUserDto, UpdateUserDto } from "@/dtos/user.dtos.js";
import type { User } from "@/generated/prisma/browser.js";
import type { IUserRepository } from "@/repositories/interfaces/user.interface.repository.js";
import { BadRequestError, NotFoundError } from "@/utils/errors.js";
import { hashPassword } from "@/utils/password.js";
import { UserMapper } from "@/mappers/user.mapper.js";
import type { Readable } from "node:stream";

const AVATAR_EXTENSIONS = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/gif': 'gif',
    'image/webp': 'webp',
} as const;

type AvatarMimeType = keyof typeof AVATAR_EXTENSIONS;

function getAvatarStorageKey(userId: string, avatarUrl: string | null): string | null {
    const prefix = `/api/v1/users/${userId}/avatar/`;
    if (!avatarUrl?.startsWith(prefix)) return null;

    const fileName = avatarUrl.slice(prefix.length);
    if (!/^[0-9a-f-]+\.(jpg|png|gif|webp)$/.test(fileName)) return null;
    return `avatars/${userId}/${fileName}`;
}

export class UserService {
    constructor(private userRepository: IUserRepository) { }

    async getUserById(id: string): Promise<UserResponse | null> {
        const key = CACHE_KEYS_USER.userDetail(id);
        const user = await cacheService.getOrSet(key, CACHE_TTL_USER.USER_DETAIL, () =>
            this.userRepository.findById(id),
        );
        if (!user) throw new NotFoundError('User not found');
        return UserMapper.toResponse(user);
    }

    async getAllUsers(): Promise<User[]> {
        return this.userRepository.findAll();
    }

    async getAllUsersWithPage(query: QueryUserDto): Promise<PageResult<UserResponse>> {
        const queryHash = createHash('md5').update(JSON.stringify(query)).digest('hex');
        const version = await cacheService.getVersion(CACHE_KEYS_USER.userListVersion);
        const key = CACHE_KEYS_USER.userList(version, queryHash);

        return cacheService.getOrSet(key, CACHE_TTL_USER.USER_LIST, async () => {
            const { items, total } = await this.userRepository.findMany(query);
            return {
                data: UserMapper.toResponseList(items),
                total,
                page: query.page || 1,
                pageSize: query.pageSize || 10,
                totalPages: Math.ceil(total / (query.pageSize || 10)),
                previousPage: (query.page || 1) > 1,
                nextPage: (query.page || 1) * (query.pageSize || 10) < total,
            };
        });
    }

    async createUser(data: CreateUserDto): Promise<UserResponse> {
        const defaultPassword = hashPassword("123456");
        const passwordHash = await defaultPassword;
        const user = await this.userRepository.create({ ...data, passwordHash });
        await this.invalidateUserCache(user.id);
        return UserMapper.toResponse(user);
    }

    async updateUser(
        id: string,
        data: UpdateUserDto,
        avatarFile?: Express.Multer.File,
    ): Promise<UserResponse> {
        const existingUser = await this.userRepository.findById(id);
        if (!existingUser) {
            throw new NotFoundError("User not found");
        }

        const newAvatarUrl = avatarFile ? await this.uploadAvatar(id, avatarFile) : undefined;
        let updated: User;
        try {
            updated = await this.userRepository.update(id, {
                ...data,
                ...(newAvatarUrl && { avatarUrl: newAvatarUrl }),
            });
        } catch (error) {
            if (newAvatarUrl) {
                const newStorageKey = getAvatarStorageKey(id, newAvatarUrl);
                if (newStorageKey) {
                    try {
                        await storageService.delete(newStorageKey);
                    } catch (cleanupError) {
                        console.error(`Failed to remove orphaned avatar ${newStorageKey}:`, cleanupError);
                    }
                }
            }
            throw error;
        }

        await this.invalidateUserCache(updated.id);

        if (newAvatarUrl) {
            const oldStorageKey = getAvatarStorageKey(id, existingUser.avatarUrl);
            if (oldStorageKey) {
                try {
                    await storageService.delete(oldStorageKey);
                } catch (error) {
                    console.error(`Failed to remove replaced avatar ${oldStorageKey}:`, error);
                }
            }
        }

        return UserMapper.toResponse(updated);
    }

    async deleteUser(id: string): Promise<void> {
        const existingUser = await this.userRepository.findById(id);
        if (!existingUser) {
            throw new BadRequestError("User not found");
        }
        await this.invalidateUserCache(existingUser.id);
        await this.userRepository.delete(id);
    }

    /**
     * Xóa cache sau khi write.
     */
    private async invalidateUserCache(id: string): Promise<void> {
        await Promise.all([
            cacheService.del(CACHE_KEYS_USER.userDetail(id)),   // Xóa detail
            cacheService.bumpVersion(CACHE_KEYS_USER.userListVersion), // Xóa toàn bộ list
        ]);
    }


    async uploadAvatar(userId: string, file: Express.Multer.File): Promise<string> {
        if (!Object.hasOwn(AVATAR_EXTENSIONS, file.mimetype)) {
            throw new BadRequestError('Unsupported avatar image type');
        }

        const mimeType = file.mimetype as AvatarMimeType;
        const fileName = `${randomUUID()}.${AVATAR_EXTENSIONS[mimeType]}`;
        const key = `avatars/${userId}/${fileName}`;
        await storageService.upload(key, file.buffer);
        const url = `/api/v1/users/${userId}/avatar/${fileName}`;
        return url;
    }

    async getAvatar(userId: string, fileName: string): Promise<{ stream: Readable; mimeType: AvatarMimeType }> {
        const user = await this.userRepository.findById(userId);
        if (!user) throw new NotFoundError('User not found');

        const avatarUrl = `/api/v1/users/${userId}/avatar/${fileName}`;
        const storageKey = getAvatarStorageKey(userId, user.avatarUrl);
        if (!storageKey || user.avatarUrl !== avatarUrl) {
            throw new NotFoundError('Avatar not found');
        }

        const extension = fileName.slice(fileName.lastIndexOf('.') + 1);
        const mimeType = Object.entries(AVATAR_EXTENSIONS)
            .find(([, candidateExtension]) => candidateExtension === extension)?.[0] as AvatarMimeType | undefined;
        if (!mimeType) throw new NotFoundError('Avatar not found');

        return { stream: await storageService.download(storageKey), mimeType };
    }
}

import { userRepository } from "@/repositories/index.js";
import type { UserResponse } from "@/responses/user.response.js";
import { CACHE_KEYS_USER, CACHE_TTL_USER } from "@/configuration/cache.js";
import { cacheService } from "./cache.service.js";
import { createHash, randomUUID } from "node:crypto";
import type { PageResult } from "@/types/page.type.js";
import { storageService } from "./storage/index.js";
export const userService = new UserService(userRepository);