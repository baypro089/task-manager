import type { NotificationType } from '@/generated/prisma/client.js';
import { notificationService } from '@/services/notification.service.js';

export async function trackNotification(input: {
    userId: string;
    type: NotificationType;
    taskId?: string;
    projectId?: string;
    metadata: Record<string, unknown>;
}): Promise<void> {
    try {
        await notificationService.create(input);
    } catch (err) {
        console.error(`Failed to create notification [${input.type}] for user ${input.userId}:`, err);
    }
}
