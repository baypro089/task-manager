import type { Request, Response, NextFunction } from 'express';
import { commentService } from '@/services/comment.service.js';
import { ok } from '@/responses/common/api.response.js';

export const listComments = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const comments = await commentService
            .listComments(req.params.taskId as string, req.query as any);
        res.json(ok(comments));
    } catch (e) { next(e); }
};

export const createComment = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const comment = await commentService.createComment({
            taskId: req.task!.id,
            projectId: req.task!.projectId,
            authorId: req.user!.id,
        }, {
            content: req.body.content
        });
        res.status(201).json(ok(comment));
    } catch (e) { next(e); }
};

export const updateComment = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const comment = await commentService.updateComment({
            commentId: req.comment!.id,
            taskId: req.task!.id,
            projectId: req.task!.projectId,
            requesterId: req.user!.id,
        }, {
            content: req.body.content,
        });
        res.json(ok(comment));
    } catch (e) { next(e); }
};

export const deleteComment = async (req: Request, res: Response, next: NextFunction) => {
    try {
        await commentService.deleteComment({
            commentId: req.comment!.id,
            taskId: req.task!.id,
            projectId: req.task!.projectId,
            requesterId: req.user!.id,
            requesterRole: req.workspaceMember!.role,
        });
        res.status(204).send();
    } catch (e) { next(e); }
};