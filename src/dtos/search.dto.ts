import { z } from 'zod';

export const searchTaskSchema = z.object({
    q: z.string().trim().min(2).max(200),
    projectId: z.string().uuid().optional(),
    priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type SearchTaskDto = z.infer<typeof searchTaskSchema>;
