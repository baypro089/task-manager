import type { IActivityLogRepository } from '@/repositories/interfaces/activity-log.interface.repository.js';
import type { QueryActivityDto } from '@/dtos/activity-log.dto.js';
import type { ActivityLogResponse } from '@/responses/activity-log.response.js';
import {
    ActivityAction,
    type ActivityMetadata,
} from '@/constants/activity-action.constant.js';
import { ActivityLogMapper } from '@/mappers/activity-log.mapper.js';
import type { PageResult } from '@/types/page.type.js';

// Type helper: với mỗi action, metadata phải đúng shape
type LogInput<A extends ActivityAction> = {
    taskId: string;
    actorId: string | null;
    action: A;
    metadata: ActivityMetadata[A];
};

export class ActivityLogService {
    constructor(private repo: IActivityLogRepository) { }

    /**
     * Ghi log — CHỈ dùng nội bộ từ Service khác.
     * Caller nên gọi qua `trackActivity()` helper (bên dưới) để có fail-safe.
     */
    async log<A extends ActivityAction>(input: LogInput<A>): Promise<void> {
        await this.repo.create({
            taskId: input.taskId,
            actorId: input.actorId,
            action: input.action,
            metadata: input.metadata as Record<string, unknown>,
        });
    }

    /** Client đọc — không có cache vì activity thay đổi liên tục */
    async listActivities(
        taskId: string,
        query: QueryActivityDto,
    ): Promise<PageResult<ActivityLogResponse>> {
        const { items, total } = await this.repo.findManyByTaskId(taskId, query);
        return {
            data: items.map(ActivityLogMapper.toResponse),
            total,
            page: query.page,
            pageSize: query.pageSize,
            totalPages: Math.ceil(total / query.pageSize),
            previousPage: (query.page || 1) > 1,
            nextPage: (query.page || 1) * (query.pageSize || 10) < total,
        };
    }
}

import { activityLogRepository } from '@/repositories/index.js';
export const activityLogService = new ActivityLogService(activityLogRepository);