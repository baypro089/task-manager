import { z } from 'zod';

export const createCommentSchema = z.object({
    content: z.string().trim().min(1, 'Comment cannot be empty').max(5000),
});

export type CreateCommentDto = z.infer<typeof createCommentSchema>;

export const updateCommentSchema = z.object({
    content: z.string().trim().min(1).max(5000),
});

export type UpdateCommentDto = z.infer<typeof updateCommentSchema>;

export const queryCommentSchema = z.object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(30),
});

export type QueryCommentDto = z.infer<typeof queryCommentSchema>;