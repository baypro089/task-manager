import type { NotificationResponse } from '@/responses/notification.response.js';

export interface INotificationGateway {
    emitToUser(userId: string, notification: NotificationResponse): void;
    emitReadToUser(userId: string, notificationId: string): void;
    emitUnreadCount(userId: string, count: number): void;
}
