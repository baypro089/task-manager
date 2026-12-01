import { prisma } from '@/configuration/prisma.js';
import type { Notification, NotificationType } from '@/generated/prisma/client.js';
import type { Prisma } from '@/generated/prisma/client.js';
import type { INotificationRepository } from './interfaces/notification.interface.repository.js';

export class NotificationRepository implements INotificationRepository {
    async findManyByUser(
        userId: string,
        query: { page: number; pageSize: number; unread?: boolean },
    ): Promise<{ items: Notification[]; total: number }> {
        const where: Prisma.NotificationWhereInput = {
            userId,
            ...(query.unread === true && { readAt: null }),
        };
        const page = Math.max(1, Math.floor(query.page));
        const pageSize = Math.max(1, Math.floor(query.pageSize));
        const skip = (page - 1) * pageSize;

        const [items, total] = await prisma.$transaction([
            prisma.notification.findMany({
                where,
                skip,
                take: pageSize,
                orderBy: { createdAt: 'desc' },
            }),
            prisma.notification.count({ where }),
        ]);

        return { items, total };
    }

    async countUnread(userId: string): Promise<number> {
        return prisma.notification.count({ where: { userId, readAt: null } });
    }

    async findOwnedById(id: bigint, userId: string): Promise<Notification | null> {
        return prisma.notification.findFirst({ where: { id, userId } });
    }

    async markRead(id: bigint): Promise<Notification> {
        return prisma.notification.update({
            where: { id },
            data: { readAt: new Date() },
        });
    }

    async markAllRead(userId: string): Promise<number> {
        const result = await prisma.notification.updateMany({
            where: { userId, readAt: null },
            data: { readAt: new Date() },
        });
        return result.count;
    }

    async create(data: {
        userId: string;
        type: NotificationType;
        taskId?: string;
        projectId?: string;
        metadata: Record<string, unknown>;
    }): Promise<Notification> {
        return prisma.notification.create({
            data: {
                userId: data.userId,
                type: data.type,
                ...(data.taskId && { taskId: data.taskId }),
                ...(data.projectId && { projectId: data.projectId }),
                metadata: data.metadata as Prisma.InputJsonValue,
            },
        });
    }
}
