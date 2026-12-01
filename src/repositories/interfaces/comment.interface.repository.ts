import type { Comment } from '@/generated/prisma/client.js';

export interface CommentWithAuthor extends Comment {
    author: {
        id: string;
        email: string;
        displayName: string;
        avatarUrl: string | null;
    };
}

export interface ICommentRepository {
    findById(id: string): Promise<Comment | null>;
    findManyByTaskId(
        taskId: string,
        query: { page: number; pageSize: number },
    ): Promise<{ items: CommentWithAuthor[]; total: number }>;
    create(taskId: string, authorId: string, content: string): Promise<CommentWithAuthor>;
    update(id: string, content: string): Promise<CommentWithAuthor>;
    delete(id: string): Promise<void>;
}