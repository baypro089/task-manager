import type { TaskAssignee } from '@/generated/prisma/client.js';

export interface TaskAssigneeWithUser extends TaskAssignee {
    user: { id: string; email: string; displayName: string; avatarUrl: string | null };
}

export interface ITaskAssigneeRepository {
    findManyByTaskId(taskId: string): Promise<TaskAssigneeWithUser[]>;
    findOne(taskId: string, userId: string): Promise<TaskAssignee | null>;
    create(taskId: string, userId: string): Promise<TaskAssigneeWithUser>;
    delete(taskId: string, userId: string): Promise<void>;
}