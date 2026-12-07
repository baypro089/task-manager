import { Router } from 'express';
import { authenticate } from '@/middlewares/auth.middleware.js';
import { requireAttachmentAccess } from '@/middlewares/attachment-access.middleware.js';
import { requireTaskAccess } from '@/middlewares/task-access.middleware.js';
import { validate } from '@/middlewares/validate.middleware.js';
import { queryAttachmentSchema } from '@/dtos/attachment.dto.js';
import { WorkspaceRole } from '@/generated/prisma/client.js';
import { uploadSingle } from '@/configuration/upload.js';
import * as ctrl from '@/controllers/attachment.controller.js';

const router = Router();
router.use(authenticate);

/**
 * @swagger
 * /tasks/{taskId}/attachments:
 *   get:
 *     summary: List attachments for a task
 *     tags: [Attachments]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: taskId
 *         required: true
 *         schema: { type: string, format: uuid }
 *       - in: query
 *         name: page
 *         schema: { type: integer, minimum: 1, default: 1 }
 *       - in: query
 *         name: pageSize
 *         schema: { type: integer, minimum: 1, maximum: 100, default: 20 }
 *     responses:
 *       200:
 *         description: Paginated attachment metadata
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean }
 *                 data: { $ref: '#/components/schemas/AttachmentPage' }
 */
router.get(
    '/tasks/:taskId/attachments',
    requireTaskAccess(),
    validate(queryAttachmentSchema, 'query'),
    ctrl.listAttachments,
);

/**
 * @swagger
 * /tasks/{taskId}/attachments:
 *   post:
 *     summary: Upload an attachment to a task
 *     tags: [Attachments]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: taskId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             required: [file]
 *             properties:
 *               file: { type: string, format: binary }
 *     responses:
 *       201:
 *         description: Attachment uploaded
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean }
 *                 data: { $ref: '#/components/schemas/Attachment' }
 *       400: { description: Unsupported file type, missing file, or size limit exceeded }
 *       403: { description: VIEWER cannot upload attachments }
 */
router.post(
    '/tasks/:taskId/attachments',
    requireTaskAccess(WorkspaceRole.OWNER, WorkspaceRole.ADMIN, WorkspaceRole.MEMBER),
    uploadSingle,
    ctrl.uploadAttachment,
);

/**
 * @swagger
 * /attachments/{attachmentId}/download:
 *   get:
 *     summary: Download an attachment
 *     tags: [Attachments]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: attachmentId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200:
 *         description: Attachment binary data
 *         content:
 *           application/octet-stream:
 *             schema: { type: string, format: binary }
 *       404: { description: Attachment not found or unavailable }
 */
router.get(
    '/attachments/:attachmentId/download',
    requireAttachmentAccess(),
    ctrl.downloadAttachment,
);

/**
 * @swagger
 * /attachments/{attachmentId}:
 *   delete:
 *     summary: Delete an attachment (uploader or workspace owner/admin)
 *     tags: [Attachments]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: attachmentId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       204: { description: Attachment deleted }
 *       403: { description: Insufficient permissions }
 *       404: { description: Attachment not found }
 */
router.delete(
    '/attachments/:attachmentId',
    requireAttachmentAccess(),
    ctrl.deleteAttachment,
);

export default router;
