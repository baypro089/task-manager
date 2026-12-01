import type { TaskAssigneeWithUser } from '@/repositories/interfaces/task-assignee.interface.repository.js';
import type { TaskAssigneeResponse } from '@/responses/task-assignee.response.js';

export const TaskAssigneeMapper = {
    toResponse(a: TaskAssigneeWithUser): TaskAssigneeResponse {
        return {
            userId: a.userId,
            assignedAt: a.assignedAt.toISOString(),
            user: {
                id: a.user.id,
                email: a.user.email,
                displayName: a.user.displayName,
                avatarUrl: a.user.avatarUrl,
            },
        };
    },
    toResponseList(list: TaskAssigneeWithUser[]): TaskAssigneeResponse[] {
        return list.map(TaskAssigneeMapper.toResponse);
    },
};