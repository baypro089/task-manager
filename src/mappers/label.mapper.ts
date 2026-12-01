// src/mappers/label.mapper.ts
import type { Label } from '@/generated/prisma/client.js';
import type { LabelWithUsage } from '@/repositories/interfaces/label.interface.repository.js';
import type { LabelResponse, LabelWithUsageResponse } from '@/responses/label.response.js';

export const LabelMapper = {
    toResponse(l: Label): LabelResponse {
        return { id: l.id, projectId: l.projectId, name: l.name, color: l.color };
    },
    toWithUsage(l: LabelWithUsage): LabelWithUsageResponse {
        return { ...LabelMapper.toResponse(l), counts: { tasks: l._count.tasks } };
    },
    toResponseList(list: Label[]): LabelResponse[] {
        return list.map(LabelMapper.toResponse);
    },
    toWithUsageList(list: LabelWithUsage[]): LabelWithUsageResponse[] {
        return list.map(LabelMapper.toWithUsage);
    },
};