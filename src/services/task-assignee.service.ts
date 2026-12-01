import type { ITaskAssigneeRepository } from '@/repositories/interfaces/task-assignee.interface.repository.js';
import type { TaskAssigneeResponse } from '@/responses/task-assignee.response.js';
import { TaskAssigneeMapper } from '@/mappers/task-assignee.mapper.js';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '@/utils/errors.js';
import { cacheService } from '@/services/cache.service.js';
import type { IWorkspaceRepository } from '@/repositories/interfaces/workspace.interface.repository.js';
import type { IUserRepository } from '@/repositories/interfaces/user.interface.repository.js';
import { ActivityAction } from '@/constants/activity-action.constant.js';
import { trackActivity } from '@/utils/activity-tracker.js';
import { WorkspaceRole } from '@/generated/prisma/client.js';
import { NotificationType } from '@/generated/prisma/client.js';
import { trackNotification } from '@/utils/notification-tracker.js';
import type { ITaskRepository } from '@/repositories/interfaces/task.interface.repository.js';

export class TaskAssigneeService {
    constructor(
        private repo: ITaskAssigneeRepository,
        private workspaceRepo: IWorkspaceRepository,
        private userReppo: IUserRepository,
        private taskRepo: ITaskRepository,
    ) { }

    async listAssignees(taskId: string): Promise<TaskAssigneeResponse[]> {
        const list = await this.repo.findManyByTaskId(taskId);
        return TaskAssigneeMapper.toResponseList(list);
    }

    /**
     * Gán user vào task. Caller (middleware) đã verify user là member workspace.
     * Kiểm tra thêm: user được assign phải là member workspace.
     */
    async assignUser(
        taskId: string, workspaceId: string, projectId: string, targetUserId: string, requesterId: string
    ): Promise<TaskAssigneeResponse> {
        // Check target user là member của workspace
        const targetMember = await this.workspaceRepo.findMember(workspaceId, targetUserId);
        if (!targetMember) {
            throw new BadRequestError('Cannot assign: user is not a member of this workspace');
        }

        // Không cho trùng
        const existing = await this.repo.findOne(taskId, targetUserId);
        if (existing) throw new ConflictError('User is already assigned to this task');

        const created = await this.repo.create(taskId, targetUserId);

        // Track activity log
        await trackActivity({
            taskId,
            actorId: requesterId,
            action: ActivityAction.ASSIGNEE_ADDED,
            metadata: {
                userId: targetUserId,
                displayName: created.user.displayName,
            },
        });

        if (targetUserId !== requesterId) {
            const [task, requester] = await Promise.all([
                this.taskRepo.findById(taskId),
                this.userReppo.findById(requesterId),
            ]);
            await trackNotification({
                userId: targetUserId,
                type: NotificationType.TASK_ASSIGNED,
                taskId,
                projectId,
                metadata: {
                    actorName: requester?.displayName ?? 'Một người dùng',
                    taskTitle: task?.title ?? 'Task',
                },
            });
        }

        await this.invalidateTaskCaches(taskId, projectId);
        return TaskAssigneeMapper.toResponse(created);
    }

    async unassignUser(
        taskId: string,
        projectId: string,
        requesterId: string,
        requesterRole: string,
        targetUserId: string,
    ): Promise<void> {
        const existing = await this.repo.findOne(taskId, targetUserId);
        if (!existing) throw new NotFoundError('Assignment not found');

        // Tự bỏ chính mình: luôn được. Bỏ người khác: cần OWNER/ADMIN.
        if (requesterId !== targetUserId) {
            if (requesterRole !== WorkspaceRole.OWNER && requesterRole !== WorkspaceRole.ADMIN) {
                throw new ForbiddenError('Only owner/admin can unassign other users');
            }
        }

        const targetUser = await this.userReppo.findById(targetUserId);

        await this.repo.delete(taskId, targetUserId);

        // Track activity log
        await trackActivity({
            taskId,
            actorId: requesterId,
            action: ActivityAction.ASSIGNEE_REMOVED,
            metadata: { userId: targetUserId, displayName: targetUser?.displayName ?? 'unknown' },
        });

        await this.invalidateTaskCaches(taskId, projectId);
    }

    private async invalidateTaskCaches(taskId: string, projectId: string): Promise<void> {
        await Promise.all([
            cacheService.del(`task:detail:${taskId}`),
            cacheService.del(`task:board:${projectId}`),
            cacheService.bumpVersion(`task:list:version:${projectId}`),
        ]);
    }
}

import { taskAssigneeRepository, userRepository, workspaceRepository, taskRepository } from '@/repositories/index.js';
export const taskAssigneeService = new TaskAssigneeService(
    taskAssigneeRepository,
    workspaceRepository,
    userRepository,
    taskRepository,
);