// src/routes/label/label.route.ts
import { Router } from 'express';
import { authenticate } from '@/middlewares/auth.middleware.js';
import { validate } from '@/middlewares/validate.middleware.js';
import { requireProjectAccess } from '@/middlewares/project-access.middleware.js';
import { requireTaskAccess } from '@/middlewares/task-access.middleware.js';
import { createLabelSchema, updateLabelSchema, attachLabelSchema } from '@/dtos/label.dto.js';
import * as ctrl from '@/controllers/label.controller.js';
import { WorkspaceRole } from '@/generated/prisma/client.js';

const router = Router();
router.use(authenticate);

/**
 * @swagger
 * /projects/{projectId}/labels:
 *   get:
 *     summary: List labels for a project
 *     tags: [Labels]
 *     parameters:
 *       - name: projectId
 *         in: path
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: A list of labels
 */
router.get('/projects/:projectId/labels', requireProjectAccess(), ctrl.listLabels);

/**
 * @swagger
 * /projects/{projectId}/labels:
 *   post:
 *     summary: Create a new label for a project
 *     tags: [Labels]
 *     parameters:
 *       - name: projectId
 *         in: path
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [name, color]
 *             properties:
 *               name: { type: string, example: "Urgent" }
 *               color: { type: string, example: "#FF0000" }
 *     responses:
 *       201:
 *         description: The created label
 */
router.post(
    '/projects/:projectId/labels',
    requireProjectAccess(WorkspaceRole.OWNER, WorkspaceRole.ADMIN, WorkspaceRole.MEMBER),
    validate(createLabelSchema),
    ctrl.createLabel,
);

/**
 * @swagger
 * /projects/{projectId}/labels/{labelId}:
 *   patch:
 *     summary: Update a label for a project
 *     tags: [Labels]
 *     parameters:
 *       - name: projectId
 *         in: path
 *         required: true
 *         schema:
 *           type: string
 *       - name: labelId
 *         in: path
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               name: { type: string }
 *               color: { type: string }
 *     responses:
 *       200:
 *         description: The updated label
 */
router.patch(
    '/projects/:projectId/labels/:labelId',
    requireProjectAccess(WorkspaceRole.OWNER, WorkspaceRole.ADMIN, WorkspaceRole.MEMBER),
    validate(updateLabelSchema),
    ctrl.updateLabel,
);

/**
 * @swagger
 * /projects/{projectId}/labels/{labelId}:
 *   delete:
 *     summary: Delete a label from a project
 *     tags: [Labels]
 *     parameters:
 *       - name: projectId
 *         in: path
 *         required: true
 *         schema:
 *           type: string
 *       - name: labelId
 *         in: path
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       204:
 *         description: Label deleted successfully
 */
router.delete(
    '/projects/:projectId/labels/:labelId',
    requireProjectAccess(WorkspaceRole.OWNER, WorkspaceRole.ADMIN),
    ctrl.deleteLabel,
);

/**
 * @swagger
 * /tasks/{taskId}/labels:
 *   post:
 *     summary: Attach a label to a task
 *     tags: [Labels]
 *     parameters:
 *       - name: taskId
 *         in: path
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               labelId: { type: string }
 *     responses:
 *       201:
 *         description: The attached label
 */
router.post(
    '/tasks/:taskId/labels',
    requireTaskAccess(WorkspaceRole.OWNER, WorkspaceRole.ADMIN, WorkspaceRole.MEMBER),
    validate(attachLabelSchema),
    ctrl.attachLabel,
);

/**
 * @swagger
 * /tasks/{taskId}/labels/{labelId}:
 *   delete:
 *     summary: Detach a label from a task
 *     tags: [Labels]
 *     parameters:
 *       - name: taskId
 *         in: path
 *         required: true
 *         schema:
 *           type: string
 *       - name: labelId
 *         in: path
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       204:
 *         description: Label detached successfully
 */
router.delete(
    '/tasks/:taskId/labels/:labelId',
    requireTaskAccess(WorkspaceRole.OWNER, WorkspaceRole.ADMIN, WorkspaceRole.MEMBER),
    ctrl.detachLabel,
);

export default router;