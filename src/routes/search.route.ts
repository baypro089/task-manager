import { Router } from 'express';
import { authenticate } from '@/middlewares/auth.middleware.js';
import { validate } from '@/middlewares/validate.middleware.js';
import { searchTaskSchema } from '@/dtos/search.dto.js';
import { searchTasks } from '@/controllers/search.controller.js';

const router = Router();
router.use(authenticate);

/**
 * @swagger
 * /search/tasks:
 *   get:
 *     summary: Tìm kiếm task bằng full-text search
 *     tags: [Search]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: query
 *         name: q
 *         required: true
 *         schema: { type: string, minLength: 2, maxLength: 200 }
 *       - in: query
 *         name: projectId
 *         schema: { type: string, format: uuid }
 *       - in: query
 *         name: priority
 *         schema: { type: string, enum: [LOW, MEDIUM, HIGH, URGENT] }
 *       - in: query
 *         name: page
 *         schema: { type: integer, minimum: 1, default: 1 }
 *       - in: query
 *         name: limit
 *         schema: { type: integer, minimum: 1, maximum: 100, default: 20 }
 *     responses:
 *       200: { description: Danh sách task phù hợp, sắp xếp theo rank }
 *       400: { description: Tham số truy vấn không hợp lệ }
 *       403: { description: Không có quyền truy cập project }
 */
router.get('/search/tasks', validate(searchTaskSchema, 'query'), searchTasks);

export default router;
