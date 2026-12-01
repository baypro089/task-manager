import { prisma } from '@/configuration/prisma.js';
import type {
    ITaskAssigneeRepository,
    TaskAssigneeWithUser,
} from '@/repositories/interfaces/task-assignee.interface.repository.js';
import type { TaskAssignee } from '@/generated/prisma/client.js';
import { USER_SELECT } from '@/constants/task-assignee.constant.js';

export class TaskAssigneeRepository implements ITaskAssigneeRepository {
    async findManyByTaskId(taskId: string): Promise<TaskAssigneeWithUser[]> {
        return prisma.taskAssignee.findMany({
            where: { taskId },
            include: { user: { select: USER_SELECT } },
            orderBy: { assignedAt: 'asc' },
        });
    }

    async findOne(taskId: string, userId: string): Promise<TaskAssignee | null> {
        return prisma.taskAssignee.findUnique({
            where: { taskId_userId: { taskId, userId } },
        });
    }

    async create(taskId: string, userId: string): Promise<TaskAssigneeWithUser> {
        return prisma.taskAssignee.create({
            data: { taskId, userId },
            include: { user: { select: USER_SELECT } },
        });
    }

    async delete(taskId: string, userId: string): Promise<void> {
        await prisma.taskAssignee.delete({
            where: { taskId_userId: { taskId, userId } },
        });
    }
}