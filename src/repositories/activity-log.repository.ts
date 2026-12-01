import { prisma } from '@/configuration/prisma.js';
import type {
    IActivityLogRepository,
    ActivityLogWithActor,
} from './interfaces/activity-log.interface.repository.js';
import type { ActivityLog, Prisma } from '@/generated/prisma/client.js';

const ACTOR_SELECT = {
    id: true,
    displayName: true,
    avatarUrl: true,
} as const;

export class ActivityLogRepository implements IActivityLogRepository {
    async findManyByTaskId(
        taskId: string,
        query: { page: number; pageSize: number; action?: string },
    ): Promise<{ items: ActivityLogWithActor[]; total: number }> {
        const where: Prisma.ActivityLogWhereInput = {
            taskId,
            ...(query.action && { action: query.action }),
        };

        const currentPage = Math.max(1, Math.floor(query.page || 1));
        const currentPageSize = Math.max(1, Math.floor(query.pageSize || 10));
        const skip = (currentPage - 1) * currentPageSize;

        const [items, total] = await prisma.$transaction([
            prisma.activityLog.findMany({
                where,
                skip,
                take: currentPageSize,
                orderBy: { createdAt: 'desc' },  
                include: { actor: { select: ACTOR_SELECT } },
            }),
            prisma.activityLog.count({ where }),
        ]);

        return { items, total };
    }

    async create(data: {
        taskId: string;
        actorId: string | null;
        action: string;
        metadata: Record<string, unknown>;
    }): Promise<ActivityLog> {
        return prisma.activityLog.create({
            data: {
                taskId: data.taskId,
                actorId: data.actorId,
                action: data.action,
                metadata: data.metadata as Prisma.InputJsonValue,
            },
        });
    }
}