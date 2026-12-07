import { randomUUID } from 'node:crypto';
import type { Readable } from 'node:stream';
import type { WorkspaceRole } from '@/generated/prisma/client.js';
import type { QueryAttachmentDto } from '@/dtos/attachment.dto.js';
import { AttachmentMapper } from '@/mappers/attachment.mapper.js';
import type {
    AttachmentWithUploader,
    IAttachmentRepository,
} from '@/repositories/interfaces/attachment.interface.repository.js';
import type { AttachmentResponse } from '@/responses/attachment.response.js';
import type { PageResult } from '@/types/page.type.js';
import { ActivityAction } from '@/constants/activity-action.constant.js';
import { trackActivity } from '@/utils/activity-tracker.js';
import { BadRequestError, ForbiddenError, NotFoundError } from '@/utils/errors.js';
import type { IStorageService } from './storage/storage.interface.js';

type UploadFile = {
    originalname: string;
    mimetype: string;
    size: number;
    buffer: Buffer;
};

function getDisplayFileName(originalName: string): string {
    const fileName = originalName.replace(/\\/g, '/').split('/').pop()?.trim() ?? '';
    const hasControlCharacters = [...fileName].some((character) => {
        const codePoint = character.codePointAt(0);
        return codePoint !== undefined && (codePoint <= 31 || (codePoint >= 127 && codePoint <= 159));
    });
    if (!fileName || [...fileName].length > 255 || hasControlCharacters) {
        throw new BadRequestError('Invalid attachment file name');
    }
    return fileName;
}

function getStorageFileName(fileName: string): string {
    const sanitized = fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
    return sanitized || 'attachment';
}

export class AttachmentService {
    constructor(
        private readonly repo: IAttachmentRepository,
        private readonly storage: IStorageService,
    ) { }

    async listAttachments(taskId: string, query: QueryAttachmentDto): Promise<PageResult<AttachmentResponse>> {
        const { items, total } = await this.repo.findManyByTaskId(taskId, {
            skip: (query.page - 1) * query.pageSize,
            take: query.pageSize,
        });

        return {
            data: AttachmentMapper.toResponseList(items),
            total,
            page: query.page,
            pageSize: query.pageSize,
            totalPages: Math.ceil(total / query.pageSize),
            previousPage: query.page > 1,
            nextPage: query.page * query.pageSize < total,
        };
    }

    async uploadAttachment(params: {
        taskId: string;
        uploadedBy: string;
        file: UploadFile;
    }): Promise<AttachmentResponse> {
        const { taskId, uploadedBy, file } = params;
        const fileName = getDisplayFileName(file.originalname);
        const storageKey = `${taskId}/${randomUUID()}-${getStorageFileName(fileName)}`;

        await this.storage.upload(storageKey, file.buffer);

        let created: AttachmentWithUploader;
        try {
            created = await this.repo.create({
                taskId,
                uploadedBy,
                fileName,
                fileSize: BigInt(file.size),
                mimeType: file.mimetype,
                storageKey,
            });
        } catch (error) {
            try {
                await this.storage.delete(storageKey);
            } catch (cleanupError) {
                console.error(`Failed to remove orphaned attachment ${storageKey}:`, cleanupError);
            }
            throw error;
        }

        await trackActivity({
            taskId,
            actorId: uploadedBy,
            action: ActivityAction.ATTACHMENT_ADDED,
            metadata: {
                attachmentId: created.id,
                fileName: created.fileName,
                fileSize: Number(created.fileSize),
            },
        });

        return AttachmentMapper.toResponse(created);
    }

    async getDownloadStream(attachmentId: string): Promise<{
        stream: Readable;
        fileName: string;
        mimeType: string;
        fileSize: number;
    }> {
        const attachment = await this.repo.findByIdWithUploader(attachmentId);
        if (!attachment) throw new NotFoundError('Attachment not found');

        return {
            stream: await this.storage.download(attachment.storageKey),
            fileName: attachment.fileName,
            mimeType: attachment.mimeType,
            fileSize: Number(attachment.fileSize),
        };
    }

    async deleteAttachment(params: {
        attachmentId: string;
        requesterId: string;
        requesterRole: WorkspaceRole;
    }): Promise<void> {
        const attachment = await this.repo.findByIdWithUploader(params.attachmentId);
        if (!attachment) throw new NotFoundError('Attachment not found');

        const isUploader = attachment.uploadedBy === params.requesterId;
        const isManager = params.requesterRole === 'OWNER' || params.requesterRole === 'ADMIN';
        if (!isUploader && !isManager) {
            throw new ForbiddenError('Only the uploader or workspace owner/admin can delete this attachment');
        }

        await this.repo.delete(attachment.id);
        try {
            await this.storage.delete(attachment.storageKey);
        } catch (error) {
            console.error(`Failed to remove deleted attachment file ${attachment.storageKey}:`, error);
        }

        await trackActivity({
            taskId: attachment.taskId,
            actorId: params.requesterId,
            action: ActivityAction.ATTACHMENT_REMOVED,
            metadata: {
                attachmentId: attachment.id,
                fileName: attachment.fileName,
            },
        });
    }
}

import { attachmentRepository } from '@/repositories/index.js';
import { storageService } from './storage/index.js';

export const attachmentService = new AttachmentService(attachmentRepository, storageService);
