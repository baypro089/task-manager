import type { Request, Response, NextFunction } from 'express';
import { authService } from '@/services/auth/auth.service.js';
import { userService } from '@/services/user.service.js';
import { ok } from '@/responses/common/api.response.js';

export const register = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const result = await authService.register(req.body);
        res.status(201).json(ok(result));
    } catch (error) {
        next(error);
    }
};

export const login = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const { email, password } = req.body;
        const result = await authService.login(email, password);
        res.json(ok(result));
    } catch (error) {
        next(error);
    }
};

export const refresh = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const refreshToken = req.body.refreshToken;
        const result = await authService.refresh(refreshToken);
        res.json(ok(result));
    } catch (error) {
        next(error);
    }
};

export const logout = async (req: Request, res: Response, next: NextFunction) => {
    try {
        await authService.logout({
            accessTokenJti: req.user!.jti,
            accessTokenExp: req.user!.exp,
            refreshToken: req.body.refreshToken, // optional
        });
        res.json({ success: true, data: { message: 'Logged out successfully' } });
    } catch (error) {
        next(error);
    }
};

export const getMe = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const user = await userService.getUserById(req.user!.id);
        res.json(ok(user));
    } catch (error) {
        next(error);
    }
};

export const forgotPassword = async (req: Request, res: Response, next: NextFunction) => {
    try {
        await authService.forgotPassword(req.body.email);
        res.json(ok({ message: 'Nếu email tồn tại, OTP đã được gửi' }));
    } catch (error) {
        next(error);
    }
};

export const verifyOtp = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const result = await authService.verifyOtp(req.body.email, req.body.otp);
        res.json(ok(result));
    } catch (error) {
        next(error);
    }
};

export const resetPassword = async (req: Request, res: Response, next: NextFunction) => {
    try {
        await authService.resetPassword(req.body.resetToken, req.body.newPassword);
        res.status(204).send();
    } catch (error) {
        next(error);
    }
};