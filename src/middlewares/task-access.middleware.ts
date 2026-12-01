import type { Request, Response, NextFunction } from 'express';
import { taskRepository, projectRepository, workspaceRepository } from '../repositories/index.js';
import { BadRequestError, ForbiddenError, NotFoundError } from '../utils/errors.js';
import type { WorkspaceRole } from '@/generated/prisma/client.js';

export const requireTaskAccess = (...allowedRoles: WorkspaceRole[]) =>
    async (req: Request, _res: Response, next: NextFunction) => {
        try {
            const taskId = req.params.taskId;
            if (!taskId) throw new BadRequestError('taskId is required');

            const task = await taskRepository.findById(taskId as string);
            if (!task) throw new NotFoundError('Task not found');

            // Lookup project từ task.projectId để lấy workspaceId
            const project = await projectRepository.findById(task.projectId);
            if (!project) throw new NotFoundError('Task not found');

            const member = await workspaceRepository.findMember(project.workspaceId, req.user!.id);
            if (!member) throw new NotFoundError('Task not found');

            if (allowedRoles.length > 0 && !allowedRoles.includes(member.role)) {
                throw new ForbiddenError('Insufficient permissions');
            }

            req.task = task;
            req.project = project;
            req.workspaceMember = member;
            next();
        } catch (e) {
            next(e);
        }
    };