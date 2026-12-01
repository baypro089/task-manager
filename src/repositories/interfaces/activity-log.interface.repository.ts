import type { ActivityLog } from '@/generated/prisma/client.js';

export interface ActivityLogWithActor extends ActivityLog {
    actor: {
        id: string;
        displayName: string;
        avatarUrl: string | null;
    } | null;
}

export interface IActivityLogRepository {
    findManyByTaskId(
        taskId: string,
        query: { page: number; pageSize: number; action?: string },
    ): Promise<{ items: ActivityLogWithActor[]; total: number }>;

    create(data: {
        taskId: string;
        actorId: string | null;
        action: string;
        metadata: Record<string, unknown>;
    }): Promise<ActivityLog>;
}