import type { ExtendedError } from 'socket.io';
import { verifyToken } from '@/utils/jwt.js';
import { tokenBlacklistService } from '@/services/auth/token-blacklist.service.js';
import type { NotificationSocket } from '@/types/socket.js';

export async function socketAuth(
    socket: NotificationSocket,
    next: (err?: ExtendedError) => void,
): Promise<void> {
    const token = socket.handshake.auth.token;
    if (typeof token !== 'string' || token.length === 0) {
        next(new Error('Missing auth token'));
        return;
    }

    let payload;
    try {
        payload = verifyToken(token);
    } catch {
        next(new Error('Invalid token'));
        return;
    }

    if (payload.type !== 'access') {
        next(new Error('Invalid token type'));
        return;
    }

    let isBlacklisted: boolean;
    try {
        isBlacklisted = await tokenBlacklistService.isBlacklisted(payload.jti);
    } catch (error) {
        console.error('Socket authentication failed while checking token blacklist:', error);
        next(new Error('Authentication service unavailable'));
        return;
    }

    if (isBlacklisted) {
        next(new Error('Token revoked'));
        return;
    }

    socket.data.user = { id: payload.sub, jti: payload.jti };
    next();
}
