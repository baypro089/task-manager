import { Server } from 'socket.io';
import type { Server as HttpServer } from 'node:http';
import { env } from '@/configuration/env.js';
import type { NotificationSocketServer } from '@/types/socket.js';

export function initSocket(httpServer: HttpServer): NotificationSocketServer {
    return new Server(httpServer, {
        path: env.SOCKET_PATH,
        cors: {
            origin: env.SOCKET_CORS_ORIGIN.split(',').map((origin) => origin.trim()),
            credentials: true,
        },
        pingTimeout: 20_000,
        pingInterval: 25_000,
    });
}
