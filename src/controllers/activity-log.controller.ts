import type { Request, Response, NextFunction } from 'express';
import { activityLogService } from '@/services/activity-log.service.js';
import { ok } from '@/responses/common/api.response.js';

export const listActivities = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const logs = await activityLogService.listActivities(
            req.params.taskId as string,
            req.query as any,
        );
        res.json(ok(logs));
    } catch (e) { next(e); }
};