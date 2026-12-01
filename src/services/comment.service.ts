import type { WorkspaceRole } from '@/generated/prisma/client.js';
import type { ICommentRepository } from '@/repositories/interfaces/comment.interface.repository.js';
import type { CreateCommentDto, QueryCommentDto, UpdateCommentDto } from '@/dtos/comment.dto.js';
import type { CommentResponse } from '@/responses/comment.response.js';
import { CommentMapper } from '@/mappers/comment.mapper.js';
import { ForbiddenError, NotFoundError } from '@/utils/errors.js';
import { cacheService } from '@/services/cache.service.js';
import { ActivityAction } from '@/constants/activity-action.constant.js';
import { trackActivity } from '@/utils/activity-tracker.js';
import { NotificationType } from '@/generated/prisma/client.js';
import { trackNotification } from '@/utils/notification-tracker.js';
import type { ITaskRepository } from '@/repositories/interfaces/task.interface.repository.js';

export class CommentService {
    constructor(
        private repo: ICommentRepository,
        private taskRepo: ITaskRepository,
    ) { }

    async listComments(
        taskId: string,
        query: QueryCommentDto,
    ): Promise<PageResult<CommentResponse>> {
        const { items, total } = await this.repo.findManyByTaskId(taskId, query);
        return {
            data: CommentMapper.toResponseList(items),
            total,
            page: query.page,
            pageSize: query.pageSize,
            totalPages: Math.ceil(total / query.pageSize),
            previousPage: (query.page || 1) > 1,
            nextPage: (query.page || 1) * (query.pageSize || 10) < total,
        };
    }

    async createComment(params: {
        taskId: string;
        projectId: string;
        authorId: string;
    }, dto: CreateCommentDto
    ): Promise<CommentResponse> {
        const { taskId, projectId, authorId } = params;
        const { content } = dto;
        const created = await this.repo.create(taskId, authorId, content);

        // Track activity log
        await trackActivity({
            taskId,
            actorId: authorId,
            action: ActivityAction.COMMENT_ADDED,
            metadata: {
                commentId: created.id,
                preview: content.length > 100 ? `${content.slice(0, 100)}…` : content,
            },
        });

        const task = await this.taskRepo.findByIdWithRelations(taskId);
        if (task) {
            const recipientIds = new Set<string>();
            if (task.createdById !== authorId) recipientIds.add(task.createdById);
            for (const assignee of task.assignees) {
                if (assignee.userId !== authorId) recipientIds.add(assignee.userId);
            }

            await Promise.all([...recipientIds].map((userId) =>
                trackNotification({
                    userId,
                    type: NotificationType.TASK_COMMENTED,
                    taskId,
                    projectId,
                    metadata: {
                        actorName: created.author.displayName,
                        taskTitle: task.title,
                        preview: content.length > 100 ? `${content.slice(0, 100)}…` : content,
                    },
                }),
            ));
        }

        await this.invalidateTaskCaches(taskId, projectId);
        return CommentMapper.toResponse(created);
    }

    async updateComment(params: {
        commentId: string;
        taskId: string;
        projectId: string;
        requesterId: string;
    }, dto: UpdateCommentDto): Promise<CommentResponse> {
        const { commentId, taskId, projectId, requesterId } = params;
        const { content } = dto;

        const comment = await this.repo.findById(commentId);
        if (!comment) throw new NotFoundError('Comment not found');

        // Chỉ author được sửa
        if (comment.authorId !== requesterId) {
            throw new ForbiddenError('Only the author can edit this comment');
        }

        const updated = await this.repo.update(commentId, content);

        await this.invalidateTaskCaches(taskId, projectId);
        return CommentMapper.toResponse(updated);
    }

    async deleteComment(params: {
        commentId: string;
        taskId: string;
        projectId: string;
        requesterId: string;
        requesterRole: WorkspaceRole;
    }): Promise<void> {
        const { commentId, taskId, projectId, requesterId, requesterRole } = params;

        const comment = await this.repo.findById(commentId);
        if (!comment) throw new NotFoundError('Comment not found');

        // Author HOẶC OWNER/ADMIN được xóa
        const isAuthor = comment.authorId === requesterId;
        const isManager = requesterRole === 'OWNER' || requesterRole === 'ADMIN';
        if (!isAuthor && !isManager) {
            throw new ForbiddenError('Only the author or owner/admin can delete this comment');
        }

        await this.repo.delete(commentId);

        // Track activity log
        await trackActivity({
            taskId,
            actorId: requesterId,
            action: ActivityAction.COMMENT_DELETED,
            metadata: { commentId },
        });

        await this.invalidateTaskCaches(taskId, projectId);
    }

    /** Invalidate cache liên quan — nhận taskId/projectId từ caller, KHÔNG query lại DB */
    private async invalidateTaskCaches(taskId: string, projectId: string): Promise<void> {
        await Promise.all([
            cacheService.del(`task:detail:${taskId}`),   // vì counts.comments thay đổi
            cacheService.del(`task:board:${projectId}`),
            cacheService.bumpVersion(`task:list:version:${projectId}`),
        ]);
    }
}

import { commentRepository, taskRepository } from '@/repositories/index.js';
import type { PageResult } from '@/types/page.type.js';
export const commentService = new CommentService(commentRepository, taskRepository);