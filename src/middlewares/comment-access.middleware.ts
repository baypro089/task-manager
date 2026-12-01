import type { Request, Response, NextFunction } from 'express';
import {
    commentRepository,
    taskRepository,
    projectRepository,
    workspaceRepository,
} from '../repositories/index.js';
import { BadRequestError, NotFoundError } from '../utils/errors.js';

export const requireCommentAccess = () =>
    async (req: Request, _res: Response, next: NextFunction) => {
        try {
            const commentId = req.params.commentId;
            if (!commentId) throw new BadRequestError('commentId is required');

            // 1. Comment
            const comment = await commentRepository.findById(commentId as string);
            if (!comment) throw new NotFoundError('Comment not found');

            // 2. Task (để lấy projectId)
            const task = await taskRepository.findById(comment.taskId);
            if (!task) throw new NotFoundError('Comment not found');

            // 3. Project (để lấy workspaceId)
            const project = await projectRepository.findById(task.projectId);
            if (!project) throw new NotFoundError('Comment not found');

            // 4. Member check
            const member = await workspaceRepository
                .findMember(project.workspaceId, req.user!.id);
            if (!member) throw new NotFoundError('Comment not found');

            req.comment = comment;
            req.task = task;
            req.workspaceMember = member;
            next();
        } catch (error) {
            next(error);
        }
    };