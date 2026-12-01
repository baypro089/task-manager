import type { TaskPriority } from '@/generated/prisma/client.js';

export interface SearchTaskResponse {
    id: string;
    projectId: string;
    statusId: string;
    title: string;
    priority: TaskPriority;
    dueDate: string | null;
    position: number;
    rank: number;
    counts: {
        subtasks: number;
        assignees: number;
        comments: number;
    };
}
