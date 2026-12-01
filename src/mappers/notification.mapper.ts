import type { Notification } from '@/generated/prisma/client.js';
import { NotificationType } from '@/generated/prisma/client.js';
import type { NotificationResponse } from '@/responses/notification.response.js';

function renderDescription(type: NotificationType, metadata: Record<string, unknown>): string {
    const actorName = typeof metadata.actorName === 'string' ? metadata.actorName : 'Một người dùng';
    const taskTitle = typeof metadata.taskTitle === 'string' ? metadata.taskTitle : 'task';

    switch (type) {
        case NotificationType.TASK_ASSIGNED:
            return `${actorName} đã giao task "${taskTitle}" cho bạn`;
        case NotificationType.TASK_COMMENTED: {
            const preview = typeof metadata.preview === 'string' ? metadata.preview : '';
            return `${actorName} đã bình luận trong task "${taskTitle}": "${preview}"`;
        }
        case NotificationType.TASK_COMPLETED:
            return `Task "${taskTitle}" đã được hoàn thành`;
        case NotificationType.TASK_MENTIONED:
            return `${actorName} đã nhắc đến bạn trong task "${taskTitle}"`;
        case NotificationType.WORKSPACE_INVITED: {
            const workspaceName = typeof metadata.workspaceName === 'string'
                ? metadata.workspaceName
                : 'workspace';
            return `${actorName} đã mời bạn vào workspace "${workspaceName}"`;
        }
        default:
            return type;
    }
}

export const NotificationMapper = {
    toResponse(notification: Notification): NotificationResponse {
        const metadata = notification.metadata as Record<string, unknown>;
        return {
            id: String(notification.id),
            type: notification.type,
            taskId: notification.taskId,
            projectId: notification.projectId,
            metadata,
            description: renderDescription(notification.type, metadata),
            isRead: notification.readAt !== null,
            createdAt: notification.createdAt.toISOString(),
        };
    },
    toResponseList(list: Notification[]): NotificationResponse[] {
        return list.map(NotificationMapper.toResponse);
    },
};
