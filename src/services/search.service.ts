import type { SearchTaskDto } from '@/dtos/search.dto.js';
import type { ISearchRepository } from '@/repositories/interfaces/search.interface.repository.js';
import type { IProjectRepository } from '@/repositories/interfaces/project.interface.repository.js';
import type { IWorkspaceRepository } from '@/repositories/interfaces/workspace.interface.repository.js';
import type { SearchTaskResponse } from '@/responses/search.response.js';
import { SearchMapper } from '@/mappers/search.mapper.js';
import { ForbiddenError, NotFoundError } from '@/utils/errors.js';
import {
    projectRepository,
    searchRepository,
    workspaceRepository,
} from '@/repositories/index.js';

export class SearchService {
    constructor(
        private searchRepo: ISearchRepository,
        private projectRepo: IProjectRepository,
        private workspaceRepo: IWorkspaceRepository,
    ) {}

    async searchTasks(
        userId: string,
        dto: SearchTaskDto,
    ): Promise<{ items: SearchTaskResponse[]; total: number; page: number; limit: number }> {
        let projectIds: string[];

        if (dto.projectId) {
            const project = await this.projectRepo.findById(dto.projectId);
            if (!project) throw new NotFoundError('Project not found');

            const member = await this.workspaceRepo.findMember(project.workspaceId, userId);
            if (!member) throw new ForbiddenError('You do not have access to this project');
            projectIds = [project.id];
        } else {
            projectIds = await this.searchRepo.findAccessibleProjectIds(userId);
        }

        const skip = (dto.page - 1) * dto.limit;
        const result = await this.searchRepo.searchTasks({
            query: dto.q,
            projectIds,
            priority: dto.priority,
            skip,
            take: dto.limit,
        });

        return {
            items: SearchMapper.toResponseList(result.items),
            total: result.total,
            page: dto.page,
            limit: dto.limit,
        };
    }
}

export const searchService = new SearchService(
    searchRepository,
    projectRepository,
    workspaceRepository,
);
