import type { Notification, NotificationType } from '@/generated/prisma/client.js';

export interface INotificationRepository {
    findManyByUser(
        userId: string,
        query: { page: number; pageSize: number; unread?: boolean },
    ): Promise<{ items: Notification[]; total: number }>;
    countUnread(userId: string): Promise<number>;
    findOwnedById(id: bigint, userId: string): Promise<Notification | null>;
    markRead(id: bigint): Promise<Notification>;
    markAllRead(userId: string): Promise<number>;
    create(data: {
        userId: string;
        type: NotificationType;
        taskId?: string;
        projectId?: string;
        metadata: Record<string, unknown>;
    }): Promise<Notification>;
}
