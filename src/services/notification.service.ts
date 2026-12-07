import type { INotificationRepository } from '@/repositories/interfaces/notification.interface.repository.js';
import type { QueryNotificationDto } from '@/dtos/notification.dto.js';
import type { NotificationResponse } from '@/responses/notification.response.js';
import type { PageResult } from '@/types/page.type.js';
import type { NotificationType } from '@/generated/prisma/client.js';
import { NotFoundError } from '@/utils/errors.js';
import { NotificationMapper } from '@/mappers/notification.mapper.js';
import type { INotificationGateway } from '@/gateways/notification.gateway.js';
import { notificationGateway } from '@/gateways/notification-gateway.registry.js';

export class NotificationService {
    constructor(
        private repo: INotificationRepository,
        private gateway: INotificationGateway,
    ) { }

    async create(input: {
        userId: string;
        type: NotificationType;
        taskId?: string;
        projectId?: string;
        metadata: Record<string, unknown>;
    }): Promise<NotificationResponse> {
        const notification = await this.repo.create(input);
        const response = NotificationMapper.toResponse(notification);
        this.emitSafely(input.userId, 'notification:new', () => {
            this.gateway.emitToUser(input.userId, response);
        });
        return response;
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
        const response = NotificationMapper.toResponse(await this.repo.markRead(notificationId));
        this.emitSafely(userId, 'notification:read', () => {
            this.gateway.emitReadToUser(userId, response.id);
        });

        try {
            const count = await this.repo.countUnread(userId);
            this.emitSafely(userId, 'notification:unread-count', () => {
                this.gateway.emitUnreadCount(userId, count);
            });
        } catch (error) {
            console.error(`Failed to update unread notification count for user ${userId}:`, error);
        }

        return response;
    }

    async markAllRead(userId: string): Promise<{ count: number }> {
        const count = await this.repo.markAllRead(userId);
        this.emitSafely(userId, 'notification:unread-count', () => {
            this.gateway.emitUnreadCount(userId, 0);
        });
        return { count };
    }

    private emitSafely(userId: string, event: string, emit: () => void): void {
        try {
            emit();
        } catch (error) {
            console.error(`Failed to emit ${event} for user ${userId}:`, error);
        }
    }
}

import { notificationRepository } from '@/repositories/index.js';
export const notificationService = new NotificationService(notificationRepository, notificationGateway);
