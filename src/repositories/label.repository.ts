import { prisma } from '@/configuration/prisma.js';
import type {
    ILabelRepository,
    LabelWithUsage,
    TaskLabelWithLabel,
} from '@/repositories/interfaces/label.interface.repository.js';
import type { Label, TaskLabel } from '@/generated/prisma/client.js';

export class LabelRepository implements ILabelRepository {
    async findById(id: string): Promise<Label | null> {
        return prisma.label.findUnique({ where: { id } });
    }

    async findByProjectAndName(projectId: string, name: string): Promise<Label | null> {
        return prisma.label.findUnique({ where: { projectId_name: { projectId, name } } });
    }

    async findManyByProjectId(projectId: string): Promise<LabelWithUsage[]> {
        return prisma.label.findMany({
            where: { projectId },
            orderBy: { name: 'asc' },
            include: { _count: { select: { tasks: true } } },
        });
    }

    async create(projectId: string, data: { name: string; color: string }): Promise<Label> {
        return prisma.label.create({ data: { projectId, ...data } });
    }

    async update(id: string, data: { name?: string; color?: string }): Promise<Label> {
        return prisma.label.update({ where: { id }, data });
    }

    async delete(id: string): Promise<void> {
        await prisma.label.delete({ where: { id } });
    }

    async findTaskLabel(taskId: string, labelId: string): Promise<TaskLabel | null> {
        return prisma.taskLabel.findUnique({
            where: { taskId_labelId: { taskId, labelId } },
        });
    }

    async attachToTask(taskId: string, labelId: string): Promise<TaskLabelWithLabel> {
        return prisma.taskLabel.create({
            data: { taskId, labelId },
            include: { label: { select: { id: true, name: true, color: true } } },
        });
    }

    async detachFromTask(taskId: string, labelId: string): Promise<void> {
        await prisma.taskLabel.delete({
            where: { taskId_labelId: { taskId, labelId } },
        });
    }

    async countTasksByLabel(labelId: string): Promise<number> {
        return prisma.taskLabel.count({ where: { labelId } });
    }
}