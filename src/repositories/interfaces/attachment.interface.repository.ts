import type { Attachment } from '@/generated/prisma/client.js';

export interface AttachmentWithUploader extends Attachment {
    uploadedByUser: {
        id: string;
        displayName: string;
    } | null;
}

export type CreateAttachmentRecord = Pick<
    Attachment,
    'taskId' | 'uploadedBy' | 'fileName' | 'fileSize' | 'mimeType' | 'storageKey'
>;

export interface IAttachmentRepository {
    findById(id: string): Promise<Attachment | null>;
    findByIdWithUploader(id: string): Promise<AttachmentWithUploader | null>;
    findManyByTaskId(
        taskId: string,
        query: { skip: number; take: number },
    ): Promise<{ items: AttachmentWithUploader[]; total: number }>;
    create(data: CreateAttachmentRecord): Promise<AttachmentWithUploader>;
    delete(id: string): Promise<void>;
}
