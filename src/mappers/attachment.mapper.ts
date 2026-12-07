import type { AttachmentWithUploader } from '@/repositories/interfaces/attachment.interface.repository.js';
import type { AttachmentResponse } from '@/responses/attachment.response.js';

export const AttachmentMapper = {
    toResponse(attachment: AttachmentWithUploader): AttachmentResponse {
        return {
            id: attachment.id,
            taskId: attachment.taskId,
            fileName: attachment.fileName,
            fileSize: Number(attachment.fileSize),
            mimeType: attachment.mimeType,
            downloadUrl: `/api/v1/attachments/${attachment.id}/download`,
            createdAt: attachment.createdAt.toISOString(),
            uploadedBy: attachment.uploadedByUser
                ? {
                    id: attachment.uploadedByUser.id,
                    displayName: attachment.uploadedByUser.displayName,
                }
                : null,
        };
    },
    toResponseList(attachments: AttachmentWithUploader[]): AttachmentResponse[] {
        return attachments.map(AttachmentMapper.toResponse);
    },
};
