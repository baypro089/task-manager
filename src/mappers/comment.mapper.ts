import type { CommentWithAuthor } from '@/repositories/interfaces/comment.interface.repository.js';
import type { CommentResponse } from '@/responses/comment.response.js';

export const CommentMapper = {
    toResponse(c: CommentWithAuthor): CommentResponse {
        return {
            id: c.id,
            taskId: c.taskId,
            content: c.content,
            createdAt: c.createdAt.toISOString(),
            updatedAt: c.updatedAt.toISOString(),
            author: {
                id: c.author.id,
                displayName: c.author.displayName,
                avatarUrl: c.author.avatarUrl,
            },
        };
    },
    toResponseList(list: CommentWithAuthor[]): CommentResponse[] {
        return list.map(CommentMapper.toResponse);
    },
};