import type { NextFunction, Request, Response } from 'express';
import { searchService } from '@/services/search.service.js';
import { ok } from '@/responses/common/api.response.js';
import type { SearchTaskDto } from '@/dtos/search.dto.js';

export const searchTasks = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const dto = req.query as unknown as SearchTaskDto;
        const result = await searchService.searchTasks(req.user!.id, dto);
        const totalPages = result.total === 0
            ? 0
            : Math.ceil(result.total / result.limit);

        res.json(ok(result.items, {
            total: result.total,
            page: result.page,
            limit: result.limit,
            totalPages,
            hasNext: result.page < totalPages,
            hasPrev: result.page > 1,
        }));
    } catch (error) {
        next(error);
    }
};
