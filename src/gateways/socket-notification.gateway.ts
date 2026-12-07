import type { NotificationResponse } from '@/responses/notification.response.js';
import type { INotificationGateway } from '@/gateways/notification.gateway.js';
import type { NotificationSocketServer } from '@/types/socket.js';

const userRoom = (userId: string): string => `user:${userId}`;

export class SocketNotificationGateway implements INotificationGateway {
    constructor(private readonly io: NotificationSocketServer) {}

    emitToUser(userId: string, notification: NotificationResponse): void {
        this.io.to(userRoom(userId)).emit('notification:new', notification);
    }

    emitReadToUser(userId: string, notificationId: string): void {
        this.io.to(userRoom(userId)).emit('notification:read', { id: notificationId });
    }

    emitUnreadCount(userId: string, count: number): void {
        this.io.to(userRoom(userId)).emit('notification:unread-count', { count });
    }
}
