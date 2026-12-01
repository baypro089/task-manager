import { Router } from 'express';
import { authenticate } from '@/middlewares/auth.middleware.js';
import { validate } from '@/middlewares/validate.middleware.js';
import { requireTaskAccess } from '@/middlewares/task-access.middleware.js';
import { queryActivitySchema } from '@/dtos/activity-log.dto.js';
import * as ctrl from '@/controllers/activity-log.controller.js';

const router = Router();
router.use(authenticate);

/**
 * @swagger
 * /tasks/{taskId}/activities:
 *   get:
 *     summary: Lịch sử hoạt động của task (mới nhất trước)
 *     tags: [Activity Logs]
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
 *       - in: query
 *         name: action
 *         schema:
 *           type: string
 *           enum: [TASK_CREATED, TASK_UPDATED, TASK_MOVED, TASK_COMPLETED, TASK_REOPENED, TASK_DELETED, ASSIGNEE_ADDED, ASSIGNEE_REMOVED, LABEL_ATTACHED, LABEL_DETACHED, COMMENT_ADDED, COMMENT_DELETED, SUBTASK_CREATED]
 *     responses:
 *       200:
 *         description: Danh sách activity
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean }
 *                 data:
 *                   type: array
 *                   items: { $ref: '#/components/schemas/ActivityLog' }
 *                 meta:
 *                   type: object
 *                   properties:
 *                     total: { type: integer }
 *                     page: { type: integer }
 *                     limit: { type: integer }
 *                     totalPages: { type: integer }
 */
router.get(
    '/tasks/:taskId/activities',
    requireTaskAccess(),
    validate(queryActivitySchema, 'query'),
    ctrl.listActivities,
);

export default router;