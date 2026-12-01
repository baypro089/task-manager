export const TASK_COUNT_INCLUDE = {
    _count: {
        select: {
            subtasks: { where: { deletedAt: null } },
            assignees: true,
            comments: true,
        },
    },
} as const;