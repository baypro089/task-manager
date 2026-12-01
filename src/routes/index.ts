import { Router } from 'express';
import authRoutes from './auth.route.js';
import userRoutes from './user.route.js';
import workspaceRoutes from './workspace.route.js';
import projectRoutes from './project.route.js';
import taskRoutes from './task.route.js';
import taskAssigneeRoutes from './task-assignee.route.js';
import labelRoutes from './label.route.js';
import commentRoutes from './comment.route.js';
import activityLogRoutes from './activity-log.route.js';
import searchRoutes from './search.route.js';
import notificationRoutes from './notification.route.js';

const router = Router();

router.use('/auth', authRoutes);
router.use('/users', userRoutes);
router.use('/workspaces', workspaceRoutes);
router.use('/', projectRoutes);
router.use('/', taskRoutes);
router.use('/', taskAssigneeRoutes);
router.use('/', labelRoutes);
router.use('/', commentRoutes);
router.use('/', activityLogRoutes);
router.use('/', searchRoutes);
router.use('/notifications', notificationRoutes);

export default router;