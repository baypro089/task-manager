import type { TaskPriority } from '@/generated/prisma/client.js';

export interface SearchTaskRaw {
    id: string;
    projectId: string;
    statusId: string;
    title: string;
    priority: TaskPriority;
    dueDate: Date | null;
    position: number;
    rank: number;
    subtasks: number;
    assignees: number;
    comments: number;
}

export interface ISearchRepository {
    findAccessibleProjectIds(userId: string): Promise<string[]>;
    searchTasks(options: {
        query: string;
        projectIds: string[];
        priority?: TaskPriority;
        skip: number;
        take: number;
    }): Promise<{ items: SearchTaskRaw[]; total: number }>;
}
