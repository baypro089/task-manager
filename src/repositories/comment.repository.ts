import { prisma } from '@/configuration/prisma.js';
import type {
    ICommentRepository,
    CommentWithAuthor,
} from '@/repositories/interfaces/comment.interface.repository.js';
import type { Comment } from '@/generated/prisma/client.js';

const AUTHOR_SELECT = {
    id: true,
    email: true,
    displayName: true,
    avatarUrl: true,
} as const;

export class CommentRepository implements ICommentRepository {
    async findById(id: string): Promise<Comment | null> {
        return prisma.comment.findUnique({ where: { id } });
    }

    async findManyByTaskId(
        taskId: string,
        query: { page: number; pageSize: number },
    ): Promise<{ items: CommentWithAuthor[]; total: number }> {
        const where = { taskId };

        const currentPage = Math.max(1, Math.floor(query.page || 1));
        const currentPageSize = Math.max(1, Math.floor(query.pageSize || 10));
        const skip = (currentPage - 1) * currentPageSize;

        const [items, total] = await prisma.$transaction([
            prisma.comment.findMany({
                where,
                skip,
                take: currentPageSize,
                orderBy: { createdAt: 'asc' },
                include: { author: { select: AUTHOR_SELECT } },
            }),
            prisma.comment.count({ where }),
        ]);
        return { items, total };
    }

    async create(taskId: string, authorId: string, content: string): Promise<CommentWithAuthor> {
        return prisma.comment.create({
            data: { taskId, authorId, content },
            include: { author: { select: AUTHOR_SELECT } },
        });
    }

    async update(id: string, content: string): Promise<CommentWithAuthor> {
        return prisma.comment.update({
            where: { id },
            data: { content },
            include: { author: { select: AUTHOR_SELECT } },
        });
    }

    async delete(id: string): Promise<void> {
        await prisma.comment.delete({ where: { id } });
    }
}