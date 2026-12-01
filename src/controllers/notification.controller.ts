import type { Request, Response, NextFunction } from 'express';
import { notificationService } from '@/services/notification.service.js';
import { ok } from '@/responses/common/api.response.js';

export const listNotifications = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const result = await notificationService.listNotifications(
            req.user!.id,
            req.query as unknown as Parameters<typeof notificationService.listNotifications>[1],
        );
        res.json(ok(result));
    } catch (e) { next(e); }
};

export const getUnreadCount = async (req: Request, res: Response, next: NextFunction) => {
    try {
        res.json(ok(await notificationService.getUnreadCount(req.user!.id)));
    } catch (e) { next(e); }
};

export const markNotificationRead = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const notification = await notificationService.markRead(
            req.user!.id,
            req.params.id as string,
        );
        res.json(ok(notification));
    } catch (e) { next(e); }
};

export const markAllNotificationsRead = async (req: Request, res: Response, next: NextFunction) => {
    try {
        res.json(ok(await notificationService.markAllRead(req.user!.id)));
    } catch (e) { next(e); }
};
