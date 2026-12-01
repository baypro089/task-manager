import { Router } from 'express';
import { authenticate } from '@/middlewares/auth.middleware.js';
import { validate } from '@/middlewares/validate.middleware.js';
import { queryNotificationSchema } from '@/dtos/notification.dto.js';
import * as ctrl from '@/controllers/notification.controller.js';

const router = Router();
router.use(authenticate);

/**
 * @swagger
 * /notifications:
 *   get:
 *     summary: Danh sách notification của user hiện tại
 *     tags: [Notifications]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: query
 *         name: unread
 *         schema: { type: boolean }
 *       - in: query
 *         name: page
 *         schema: { type: integer, default: 1 }
 *       - in: query
 *         name: pageSize
 *         schema: { type: integer, default: 20, maximum: 100 }
 *     responses:
 *       200:
 *         description: Danh sách notification
 */
router.get('/', validate(queryNotificationSchema, 'query'), ctrl.listNotifications);

/**
 * @swagger
 * /notifications/unread-count:
 *   get:
 *     summary: Đếm notification chưa đọc
 *     tags: [Notifications]
 *     security: [{ bearerAuth: [] }]
 *     responses:
 *       200:
 *         description: Số notification chưa đọc
 */
router.get('/unread-count', ctrl.getUnreadCount);

/**
 * @swagger
 * /notifications/read-all:
 *   post:
 *     summary: Đánh dấu tất cả notification đã đọc
 *     tags: [Notifications]
 *     security: [{ bearerAuth: [] }]
 *     responses:
 *       200:
 *         description: Số notification đã được đánh dấu
 */
router.post('/read-all', ctrl.markAllNotificationsRead);

/**
 * @swagger
 * /notifications/{id}/read:
 *   patch:
 *     summary: Đánh dấu một notification đã đọc
 *     tags: [Notifications]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, example: '1' }
 *     responses:
 *       200:
 *         description: Notification đã đánh dấu
 *       404:
 *         description: Không tìm thấy notification
 */
router.patch('/:id/read', ctrl.markNotificationRead);

export default router;
