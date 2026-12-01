import type { Request, Response, NextFunction } from 'express';
import { taskAssigneeService } from '@/services/task-assignee.service.js';
import { ok } from '@/responses/common/api.response.js';

export const listAssignees = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const list = await taskAssigneeService.listAssignees(req.params.taskId as string);
        res.json(ok(list));
    } catch (e) { next(e); }
};

export const assignUser = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const a = await taskAssigneeService.assignUser(
            req.params.taskId as string,
            req.workspaceMember!.workspaceId,
            req.task!.projectId,
            req.body.userId,
            req.user!.id,
        );
        res.status(201).json(ok(a));
    } catch (e) { next(e); }
};

export const unassignUser = async (req: Request, res: Response, next: NextFunction) => {
    try {
        await taskAssigneeService.unassignUser(
            req.params.taskId as string,
            req.task!.projectId,
            req.user!.id,
            req.workspaceMember!.role,
            req.params.userId as string,
        );
        res.status(204).send("User unassigned successfully");
    } catch (e) { next(e); }
};