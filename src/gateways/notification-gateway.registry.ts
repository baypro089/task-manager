import type { NotificationResponse } from '@/responses/notification.response.js';
import { NoopNotificationGateway } from '@/gateways/noop-notification.gateway.js';
import type { INotificationGateway } from '@/gateways/notification.gateway.js';

class NotificationGatewayRegistry implements INotificationGateway {
    private gateway: INotificationGateway = new NoopNotificationGateway();

    register(gateway: INotificationGateway): void {
        this.gateway = gateway;
    }

    emitToUser(userId: string, notification: NotificationResponse): void {
        this.gateway.emitToUser(userId, notification);
    }

    emitReadToUser(userId: string, notificationId: string): void {
        this.gateway.emitReadToUser(userId, notificationId);
    }

    emitUnreadCount(userId: string, count: number): void {
        this.gateway.emitUnreadCount(userId, count);
    }
}

export const notificationGateway = new NotificationGatewayRegistry();
