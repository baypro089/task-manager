import { Router } from 'express';
import { authenticate } from '@/middlewares/auth.middleware.js';
import { validate } from '@/middlewares/validate.middleware.js';
import { requireTaskAccess } from '@/middlewares/task-access.middleware.js';
import { assignUserSchema } from '@/dtos/task-assignee.dto.js';
import * as ctrl from '@/controllers/task-assignee.controller.js';
import { WorkspaceRole } from '@/generated/prisma/client.js';

const router = Router();
router.use(authenticate);

/**
 * @swagger
 * /tasks/{taskId}/assignees:
 *   get:
 *     summary: Danh sách assignee của task
 *     tags: [Task Assignees]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: taskId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200: { description: Danh sách assignee }
 *       404: { description: Task không tồn tại hoặc không có quyền }
 */
router.get('/tasks/:taskId/assignees', requireTaskAccess(), ctrl.listAssignees);

/**
 * @swagger
 * /tasks/{taskId}/assignees:
 *   post:
 *     summary: Gán user vào task (VIEWER không được)
 *     tags: [Task Assignees]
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
 *             required: [userId]
 *             properties:
 *               userId: { type: string, format: uuid }
 *     responses:
 *       201: { description: Gán thành công }
 *       400: { description: User không phải member workspace }
 *       403: { description: VIEWER không có quyền }
 *       409: { description: Đã được gán rồi }
 */
router.post(
    '/tasks/:taskId/assignees',
    requireTaskAccess(WorkspaceRole.OWNER, WorkspaceRole.ADMIN, WorkspaceRole.MEMBER),
    validate(assignUserSchema),
    ctrl.assignUser,
);

/**
 * @swagger
 * /tasks/{taskId}/assignees/{userId}:
 *   delete:
 *     summary: Bỏ assignee
 *     description: |
 *       - Tự bỏ chính mình: LUÔN được phép.
 *       - Bỏ người khác: chỉ OWNER/ADMIN.
 *     tags: [Task Assignees]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: taskId
 *         required: true
 *         schema: { type: string, format: uuid }
 *       - in: path
 *         name: userId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       204: { description: Bỏ thành công }
 *       403: { description: Không đủ quyền bỏ người khác }
 *       404: { description: Assignment không tồn tại }
 */
router.delete('/tasks/:taskId/assignees/:userId', requireTaskAccess(), ctrl.unassignUser);

export default router;