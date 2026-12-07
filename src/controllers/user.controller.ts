// src/controllers/user/user.controller.ts
import type { Request, Response, NextFunction } from 'express';
import { userService } from '@/services/user.service.js';
import { ok } from '@/responses/common/api.response.js';

export const getUserById = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const user = await userService.getUserById(req.params.id as string);
        res.json(ok(user));
    } catch (error) {
        next(error);
    }
};

export const listUsers = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const users = await userService.getAllUsersWithPage(req.query as any);
        res.json(ok(users));
    } catch (error) {
        next(error);
    }
};

export const updateUser = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const user = await userService.updateUser(req.params.id as string, req.body, req.file);
        res.json(ok(user));
    } catch (error) {
        next(error);
    }
};

export const getAvatar = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const { stream, mimeType } = await userService.getAvatar(
            req.params.id as string,
            req.params.fileName as string,
        );
        res.setHeader('Content-Type', mimeType);
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cache-Control', 'private, no-store');
        stream.on('error', (error) => {
            console.error(`Failed to stream avatar for user ${req.params.id}:`, error);
            res.destroy(error);
        });
        stream.pipe(res);
    } catch (error) {
        next(error);
    }
};

export const deleteUser = async (req: Request, res: Response, next: NextFunction) => {
    try {
        await userService.deleteUser(req.params.id as string);
        res.status(204).send("User deleted successfully");
    } catch (error) {
        next(error);
    }
};