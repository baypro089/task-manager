import type { SearchTaskRaw } from '@/repositories/interfaces/search.interface.repository.js';
import type { SearchTaskResponse } from '@/responses/search.response.js';

export const SearchMapper = {
    toResponse(task: SearchTaskRaw): SearchTaskResponse {
        return {
            id: task.id,
            projectId: task.projectId,
            statusId: task.statusId,
            title: task.title,
            priority: task.priority,
            dueDate: task.dueDate?.toISOString() ?? null,
            position: task.position,
            rank: task.rank,
            counts: {
                subtasks: task.subtasks,
                assignees: task.assignees,
                comments: task.comments,
            },
        };
    },

    toResponseList(tasks: SearchTaskRaw[]): SearchTaskResponse[] {
        return tasks.map(SearchMapper.toResponse);
    },
};
