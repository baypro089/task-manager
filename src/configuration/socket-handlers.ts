import type { NotificationSocketServer } from '@/types/socket.js';
import { socketAuth } from '@/middlewares/socket-auth.middleware.js';

export function registerSocketHandlers(io: NotificationSocketServer): void {
    io.use(socketAuth);

    io.on('connection', (socket) => {
        socket.join(`user:${socket.data.user.id}`);
    });
}
