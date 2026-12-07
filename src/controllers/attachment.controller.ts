import type { Request, Response, NextFunction } from 'express';
import { ok } from '@/responses/common/api.response.js';
import { attachmentService } from '@/services/attachment.service.js';
import type { QueryAttachmentDto } from '@/dtos/attachment.dto.js';
import { BadRequestError } from '@/utils/errors.js';

export const listAttachments = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const attachments = await attachmentService.listAttachments(
            req.task!.id,
            req.query as unknown as QueryAttachmentDto,
        );
        res.json(ok(attachments));
    } catch (error) {
        next(error);
    }
};

export const uploadAttachment = async (req: Request, res: Response, next: NextFunction) => {
    try {
        if (!req.file) throw new BadRequestError('No attachment file was uploaded');

        const attachment = await attachmentService.uploadAttachment({
            taskId: req.task!.id,
            uploadedBy: req.user!.id,
            file: {
                originalname: req.file.originalname,
                mimetype: req.file.mimetype,
                size: req.file.size,
                buffer: req.file.buffer,
            },
        });
        res.status(201).json(ok(attachment));
    } catch (error) {
        next(error);
    }
};

export const downloadAttachment = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const attachmentId = req.params.attachmentId;
        if (typeof attachmentId !== 'string' || !attachmentId) {
            throw new BadRequestError('attachmentId is required');
        }

        const { stream, fileName, mimeType, fileSize } =
            await attachmentService.getDownloadStream(attachmentId);

        res.setHeader('Content-Type', mimeType);
        res.setHeader('Content-Length', fileSize);
        const encodedFileName = encodeURIComponent(fileName)
            .replace(/[!'()*]/g, (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`);
        res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodedFileName}`);
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cache-Control', 'private, no-store');
        stream.on('error', (error) => {
            console.error(`Failed to stream attachment ${attachmentId}:`, error);
            res.destroy(error);
        });
        stream.pipe(res);
    } catch (error) {
        next(error);
    }
};

export const deleteAttachment = async (req: Request, res: Response, next: NextFunction) => {
    try {
        await attachmentService.deleteAttachment({
            attachmentId: req.attachment!.id,
            requesterId: req.user!.id,
            requesterRole: req.workspaceMember!.role,
        });
        res.status(204).send();
    } catch (error) {
        next(error);
    }
};
