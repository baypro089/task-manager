// src/server.ts
import 'dotenv/config';
import { createServer } from 'node:http';
import app from './app.js';
import { env } from '@/configuration/env.js';
import { initSocket } from '@/configuration/socket.js';
import { registerSocketHandlers } from '@/configuration/socket-handlers.js';
import { notificationGateway } from '@/gateways/notification-gateway.registry.js';
import { SocketNotificationGateway } from '@/gateways/socket-notification.gateway.js';

const PORT = env.PORT;
const httpServer = createServer(app);
const io = initSocket(httpServer);
registerSocketHandlers(io);
notificationGateway.register(new SocketNotificationGateway(io));

httpServer.listen(PORT, () => {
  console.log(`🚀 Server đang chạy tại http://localhost:${PORT}`);
  console.log(`🔌 Socket.IO đang chạy tại ${env.SOCKET_PATH}`);
});

// Graceful shutdown — quan trọng khi deploy trên Docker/K8s
const shutdown = (signal: string) => {
  console.log(`\n${signal} received. Đang tắt server...`);
  io.close(() => {
    console.log('✅ Server đã tắt hoàn toàn');
    process.exit(0);
  });
};

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));