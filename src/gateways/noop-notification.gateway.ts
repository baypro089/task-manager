import type { INotificationGateway } from '@/gateways/notification.gateway.js';

export class NoopNotificationGateway implements INotificationGateway {
    emitToUser(): void {}
    emitReadToUser(): void {}
    emitUnreadCount(): void {}
}
