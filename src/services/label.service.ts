// src/services/label/label.service.ts
import type { ILabelRepository } from '@/repositories/interfaces/label.interface.repository.js';
import type { CreateLabelDto, UpdateLabelDto } from '@/dtos/label.dto.js';
import type {
    LabelResponse,
    LabelWithUsageResponse,
} from '@/responses/label.response.js';
import { LabelMapper } from '@/mappers/label.mapper.js';
import { BadRequestError, ConflictError, NotFoundError } from '@/utils/errors.js';
import { cacheService } from '@/services/cache.service.js';
import type { ITaskRepository } from '@/repositories/interfaces/task.interface.repository.js';
import { CACHE_KEYS_LABEL, CACHE_TTL_LABEL } from '@/configuration/cache.js';
import { ActivityAction } from '@/constants/activity-action.constant.js';
import { trackActivity } from '@/utils/activity-tracker.js';

export class LabelService {
    constructor(private repo: ILabelRepository, private taskRepo: ITaskRepository) { }

    async listLabels(projectId: string): Promise<LabelWithUsageResponse[]> {
        const version = await cacheService.getVersion(CACHE_KEYS_LABEL.version(projectId));
        const key = `${CACHE_KEYS_LABEL.list(projectId)}:v${version}`;
        return cacheService.getOrSet(key, CACHE_TTL_LABEL.LABEL_LIST, async () => {
            const list = await this.repo.findManyByProjectId(projectId);
            return LabelMapper.toWithUsageList(list);
        });
    }

    async createLabel(projectId: string, dto: CreateLabelDto): Promise<LabelResponse> {
        const existing = await this.repo.findByProjectAndName(projectId, dto.name);
        if (existing) throw new ConflictError('Label name already exists in this project');

        const created = await this.repo.create(projectId, dto);
        await this.invalidateList(projectId);
        return LabelMapper.toResponse(created);
    }

    async updateLabel(
        projectId: string,
        labelId: string,
        dto: UpdateLabelDto,
    ): Promise<LabelResponse> {
        const label = await this.repo.findById(labelId);
        if (!label || label.projectId !== projectId) throw new NotFoundError('Label not found');

        if (dto.name && dto.name !== label.name) {
            const dup = await this.repo.findByProjectAndName(projectId, dto.name);
            if (dup) throw new ConflictError('Label name already exists in this project');
        }

        const updated = await this.repo.update(labelId, dto);
        await this.invalidateList(projectId);
        return LabelMapper.toResponse(updated);
    }

    async deleteLabel(projectId: string, labelId: string): Promise<void> {
        const label = await this.repo.findById(labelId);
        if (!label || label.projectId !== projectId) throw new NotFoundError('Label not found');

        await this.repo.delete(labelId);   // cascade xóa task_labels
        await this.invalidateList(projectId);
        // Invalidate all tasks in project? Board sẽ tự expire sau TTL ngắn.
    }

    /** Gắn label vào task — label phải cùng project */
    async attachLabel(taskId: string, labelId: string, projectId: string, requesterId: string): Promise<void> {
        const task = await this.taskRepo.findById(taskId);
        if (!task) throw new NotFoundError('Task not found');

        const label = await this.repo.findById(labelId);
        if (!label) throw new NotFoundError('Label not found');
        if (label.projectId !== task.projectId) {
            throw new BadRequestError('Label does not belong to this task\'s project');
        }

        const existing = await this.repo.findTaskLabel(taskId, labelId);
        if (existing) throw new ConflictError('Label is already attached to this task');

        const attached = await this.repo.attachToTask(taskId, labelId);

        // Track activity log
        await trackActivity({
            taskId,
            actorId: requesterId,
            action: ActivityAction.LABEL_ATTACHED,
            metadata: {
                labelId: attached.label.id,
                labelName: attached.label.name
            },
        });

        await this.invalidateTask(taskId, projectId);
        await this.invalidateList(task.projectId);   // counts thay đổi
    }

    async detachLabel(taskId: string, labelId: string, requesterId: string): Promise<void> {
        const task = await this.taskRepo.findById(taskId);
        if (!task) throw new NotFoundError('Task not found');

        const label = await this.repo.findById(labelId);
        if (!label) throw new NotFoundError('Label not found');

        const existing = await this.repo.findTaskLabel(taskId, labelId);
        if (!existing) throw new NotFoundError('Label is not attached to this task');

        await this.repo.detachFromTask(taskId, labelId);

        // Track activity log
        await trackActivity({
            taskId,
            actorId: requesterId,
            action: ActivityAction.LABEL_DETACHED,
            metadata: {
                labelId: label.id,
                labelName: label.name
            },
        });

        await this.invalidateTask(taskId, task.projectId);
        await this.invalidateList(task.projectId);
    }

    private async invalidateList(projectId: string): Promise<void> {
        await cacheService.bumpVersion(CACHE_KEYS_LABEL.version(projectId));
    }

    private async invalidateTask(taskId: string, projectId: string): Promise<void> {
        await Promise.all([
            cacheService.del(`task:detail:${taskId}`),
            cacheService.del(`task:board:${projectId}`),
            cacheService.bumpVersion(`task:list:version:${projectId}`),
        ]);
    }
}

import { labelRepository, taskRepository } from '@/repositories/index.js';
export const labelService = new LabelService(labelRepository, taskRepository);