import { prisma } from '@/configuration/prisma.js';
import type {
    AttachmentWithUploader,
    CreateAttachmentRecord,
    IAttachmentRepository,
} from '@/repositories/interfaces/attachment.interface.repository.js';
import type { Attachment } from '@/generated/prisma/client.js';

const UPLOADER_SELECT = {
    id: true,
    displayName: true,
} as const;

export class AttachmentRepository implements IAttachmentRepository {
    async findById(id: string): Promise<Attachment | null> {
        return prisma.attachment.findUnique({ where: { id } });
    }

    async findByIdWithUploader(id: string): Promise<AttachmentWithUploader | null> {
        return prisma.attachment.findUnique({
            where: { id },
            include: { uploadedByUser: { select: UPLOADER_SELECT } },
        });
    }

    async findManyByTaskId(
        taskId: string,
        query: { skip: number; take: number },
    ): Promise<{ items: AttachmentWithUploader[]; total: number }> {
        const where = { taskId };
        const [items, total] = await prisma.$transaction([
            prisma.attachment.findMany({
                where,
                skip: query.skip,
                take: query.take,
                orderBy: { createdAt: 'desc' },
                include: { uploadedByUser: { select: UPLOADER_SELECT } },
            }),
            prisma.attachment.count({ where }),
        ]);
        return { items, total };
    }

    async create(data: CreateAttachmentRecord): Promise<AttachmentWithUploader> {
        return prisma.attachment.create({
            data,
            include: { uploadedByUser: { select: UPLOADER_SELECT } },
        });
    }

    async delete(id: string): Promise<void> {
        await prisma.attachment.delete({ where: { id } });
    }
}
