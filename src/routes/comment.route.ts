// src/routes/comment/comment.route.ts
import { Router } from 'express';
import { authenticate } from '@/middlewares/auth.middleware.js';
import { validate } from '@/middlewares/validate.middleware.js';
import { requireTaskAccess } from '@/middlewares/task-access.middleware.js';
import { requireCommentAccess } from '@/middlewares/comment-access.middleware.js';
import {
    createCommentSchema,
    queryCommentSchema,
    updateCommentSchema
} from '@/dtos/comment.dto.js';
import { WorkspaceRole } from '@/generated/prisma/client.js';
import * as ctrl from '@/controllers/comment.controller.js';

const router = Router();
router.use(authenticate);

/**
 * @swagger
 * /tasks/{taskId}/comments:
 *   get:
 *     summary: Danh sách comment của task (phân trang, cũ → mới)
 *     tags: [Comments]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: taskId
 *         required: true
 *         schema: { type: string, format: uuid }
 *       - in: query
 *         name: page
 *         schema: { type: integer, default: 1 }
 *       - in: query
 *         name: pageSize
 *         schema: { type: integer, default: 30, maximum: 100 }
 *     responses:
 *       200: { description: Danh sách comment (có meta pagination) }
 */
router.get(
    '/tasks/:taskId/comments',
    requireTaskAccess(),
    validate(queryCommentSchema, 'query'),
    ctrl.listComments,
);

/**
 * @swagger
 * /tasks/{taskId}/comments:
 *   post:
 *     summary: Tạo comment (VIEWER không được)
 *     tags: [Comments]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: taskId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [content]
 *             properties:
 *               content: { type: string, example: "Cần review trước thứ 6" }
 *     responses:
 *       201: { description: Tạo thành công }
 *       403: { description: VIEWER không có quyền comment }
 */
router.post(
    '/tasks/:taskId/comments',
    requireTaskAccess(WorkspaceRole.OWNER, WorkspaceRole.ADMIN, WorkspaceRole.MEMBER),
    validate(createCommentSchema),
    ctrl.createComment,
);

/**
 * @swagger
 * /comments/{commentId}:
 *   patch:
 *     summary: Sửa comment (chỉ author)
 *     tags: [Comments]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: commentId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [content]
 *             properties:
 *               content: { type: string }
 *     responses:
 *       200: { description: Sửa thành công }
 *       403: { description: Không phải author }
 */
router.patch(
    '/comments/:commentId',
    requireCommentAccess(),
    validate(updateCommentSchema),
    ctrl.updateComment,
);

/**
 * @swagger
 * /comments/{commentId}:
 *   delete:
 *     summary: Xóa comment (author HOẶC OWNER/ADMIN)
 *     tags: [Comments]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: commentId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       204: { description: Xóa thành công }
 *       403: { description: Không đủ quyền }
 */
router.delete(
    '/comments/:commentId',
    requireCommentAccess(),
    ctrl.deleteComment,
);

export default router;