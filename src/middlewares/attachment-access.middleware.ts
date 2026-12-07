import type { Request, Response, NextFunction } from 'express';
import {
    attachmentRepository,
    projectRepository,
    taskRepository,
    workspaceRepository,
} from '@/repositories/index.js';
import { BadRequestError, NotFoundError } from '@/utils/errors.js';

export const requireAttachmentAccess = () =>
    async (req: Request, _res: Response, next: NextFunction) => {
        try {
            const attachmentId = req.params.attachmentId;
            if (typeof attachmentId !== 'string' || !attachmentId) {
                throw new BadRequestError('attachmentId is required');
            }

            const attachment = await attachmentRepository.findById(attachmentId);
            if (!attachment) throw new NotFoundError('Attachment not found');

            const task = await taskRepository.findById(attachment.taskId);
            if (!task) throw new NotFoundError('Attachment not found');

            const project = await projectRepository.findById(task.projectId);
            if (!project) throw new NotFoundError('Attachment not found');

            const member = await workspaceRepository.findMember(project.workspaceId, req.user!.id);
            if (!member) throw new NotFoundError('Attachment not found');

            req.attachment = attachment;
            req.task = task;
            req.project = project;
            req.workspaceMember = member;
            next();
        } catch (error) {
            next(error);
        }
    };
