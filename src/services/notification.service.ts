import type { INotificationRepository } from '@/repositories/interfaces/notification.interface.repository.js';
import type { QueryNotificationDto } from '@/dtos/notification.dto.js';
import type { NotificationResponse } from '@/responses/notification.response.js';
import type { PageResult } from '@/types/page.type.js';
import type { NotificationType } from '@/generated/prisma/client.js';
import { NotFoundError } from '@/utils/errors.js';
import { NotificationMapper } from '@/mappers/notification.mapper.js';

export class NotificationService {
    constructor(private repo: INotificationRepository) { }

    async create(input: {
        userId: string;
        type: NotificationType;
        taskId?: string;
        projectId?: string;
        metadata: Record<string, unknown>;
    }): Promise<NotificationResponse> {
        const notification = await this.repo.create(input);
        return NotificationMapper.toResponse(notification);
    }

    async listNotifications(
        userId: string,
        query: QueryNotificationDto,
    ): Promise<PageResult<NotificationResponse>> {
        const { items, total } = await this.repo.findManyByUser(userId, query);
        const page = query.page;
        const pageSize = query.pageSize;
        return {
            data: NotificationMapper.toResponseList(items),
            total,
            page,
            pageSize,
            totalPages: Math.ceil(total / pageSize),
            previousPage: page > 1,
            nextPage: page * pageSize < total,
        };
    }

    async getUnreadCount(userId: string): Promise<{ count: number }> {
        return { count: await this.repo.countUnread(userId) };
    }

    async markRead(userId: string, id: string): Promise<NotificationResponse> {
        let notificationId: bigint;
        try {
            notificationId = BigInt(id);
        } catch {
            throw new NotFoundError('Notification not found');
        }

        const owned = await this.repo.findOwnedById(notificationId, userId);
        if (!owned) throw new NotFoundError('Notification not found');
        return NotificationMapper.toResponse(await this.repo.markRead(notificationId));
    }

    async markAllRead(userId: string): Promise<{ count: number }> {
        return { count: await this.repo.markAllRead(userId) };
    }
}

import { notificationRepository } from '@/repositories/index.js';
export const notificationService = new NotificationService(notificationRepository);
