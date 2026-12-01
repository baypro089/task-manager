import type { Label, TaskLabel } from '@/generated/prisma/client.js';

export interface LabelWithUsage extends Label {
    _count: { tasks: number };
}

export interface TaskLabelWithLabel extends TaskLabel {
    label: { id: string; name: string; color: string };
}

export interface ILabelRepository {
    findById(id: string): Promise<Label | null>;
    findByProjectAndName(projectId: string, name: string): Promise<Label | null>;
    findManyByProjectId(projectId: string): Promise<LabelWithUsage[]>;
    create(projectId: string, data: { name: string; color: string }): Promise<Label>;
    update(id: string, data: { name?: string; color?: string }): Promise<Label>;
    delete(id: string): Promise<void>;
    findTaskLabel(taskId: string, labelId: string): Promise<TaskLabel | null>;
    attachToTask(taskId: string, labelId: string): Promise<TaskLabelWithLabel>;
    detachFromTask(taskId: string, labelId: string): Promise<void>;
    countTasksByLabel(labelId: string): Promise<number>;
}