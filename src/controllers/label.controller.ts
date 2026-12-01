// src/controllers/label/label.controller.ts
import type { Request, Response, NextFunction } from 'express';
import { labelService } from '@/services/label.service.js';
import { ok } from '@/responses/common/api.response.js';

export const listLabels = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const list = await labelService.listLabels(req.params.projectId as string);
        res.json(ok(list));
    } catch (e) { next(e); }
};

export const createLabel = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const label = await labelService.createLabel(req.params.projectId as string, req.body);
        res.status(201).json(ok(label));
    } catch (e) { next(e); }
};

export const updateLabel = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const label = await labelService.updateLabel(
            req.params.projectId as string, 
            req.params.labelId as string, 
            req.body
        );
        res.json(ok(label));
    } catch (e) { next(e); }
};

export const deleteLabel = async (req: Request, res: Response, next: NextFunction) => {
    try {
        await labelService.deleteLabel(req.params.projectId as string, req.params.labelId as string);
        res.status(204).send("Label deleted successfully");
    } catch (e) { next(e); }
};

export const attachLabel = async (req: Request, res: Response, next: NextFunction) => {
    try {
        await labelService.attachLabel(
            req.params.taskId as string,
            req.body.labelId as string,
            req.task!.projectId,
            req.user!.id
        );
        res.status(204).send("Label attached successfully");
    } catch (e) { next(e); }
};

export const detachLabel = async (req: Request, res: Response, next: NextFunction) => {
    try {
        await labelService.detachLabel(
            req.params.taskId as string,
            req.params.labelId as string,
            req.user!.id
        );
        res.status(204).send("Label detached successfully");
    } catch (e) { next(e); }
};