import type { NotificationType } from '@/generated/prisma/client.js';

export interface NotificationResponse {
    id: string;
    type: NotificationType;
    taskId: string | null;
    projectId: string | null;
    metadata: Record<string, unknown>;
    description: string;
    isRead: boolean;
    createdAt: string;
}
