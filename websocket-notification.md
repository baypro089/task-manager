# 🔌 WebSocket — Real-time Notification

## 🧭 Nguyên lý: Tại sao phải tách Gateway khỏi Service

Nếu Service gọi thẳng `io.to(userId).emit(...)` → Service bị **coupling** với socket.io, không test được nếu không có socket server, và không thể chạy Notification ở CLI/cron (không có socket).

**Giải pháp — Gateway pattern:**

```
Service → INotificationGateway ← SocketNotificationGateway (dùng socket.io)
                               ← NoopNotificationGateway   (test / CLI)
                               ← RedisPubSubGateway        (khi scale multi-instance)
```

Service chỉ gọi `gateway.emitToUser(userId, notification)`. Gateway tự quyết định "emit qua đâu". Test dùng `NoopGateway`, production dùng `SocketGateway`. **Đây là lý do vẫn giữ nguyên kiến trúc DI như các module trước.**

---

## 📊 Chọn thư viện: `socket.io` vs `ws`

| Tiêu chí | `socket.io` ✅ | `ws` |
| :--- | :--- | :--- |
| **Rooms** (per-user notification) | Built-in | Tự implement Map |
| **Auth handshake** | Built-in (`handshake.auth`) | Tự parse query string |
| **Auto-reconnect** (client) | Built-in | Tự viết |
| **Heartbeat / ping-pong** | Built-in | Tự viết |
| **Fallback** (firewall chặn WS) | Long-polling | Không có |
| **Multi-instance scale** | `@socket.io/redis-adapter` | Tự implement pub/sub |

**Chọn `socket.io`** — vì dự án cần room per-user, auth, và tương lai scale ngang. `ws` phù hợp khi cần performance cực cao (game, streaming) mà không cần rooms/auth.

---

## 📦 Bước 1: Cài đặt

```bash
npm install socket.io
npm install -D socket.io-client @types/node
```

> `socket.io-client` dùng để test integration (giả lập client kết nối).

---

## ⚙️ Bước 2: Config Socket

### 2.1. `.env`

```bash
# WebSocket
SOCKET_CORS_ORIGIN=http://localhost:5173   # frontend URL, comma-separated nếu nhiều
SOCKET_PATH=/socket.io                     # default, đổi nếu sau này scale
```

### 2.2. `src/config/env.ts` — thêm vào schema

```typescript
SOCKET_CORS_ORIGIN: z.string().default('http://localhost:3000'),
SOCKET_PATH: z.string().default('/socket.io'),
```

### 2.3. Tạo `src/config/socket.ts`

```typescript
// src/config/socket.ts
import { Server as SocketServer } from 'socket.io';
import type { Server as HttpServer } from 'http';
import { env } from './env.js';

let io: SocketServer | null = null;

export function initSocket(httpServer: HttpServer): SocketServer {
  io = new SocketServer(httpServer, {
    path: env.SOCKET_PATH,
    cors: {
      origin: env.SOCKET_CORS_ORIGIN.split(',').map((s) => s.trim()),
      credentials: true,
    },
    // Ping để phát hiện client chết
    pingTimeout: 20000,
    pingInterval: 25000,
  });
  return io;
}

export function getIO(): SocketServer {
  if (!io) throw new Error('Socket.io not initialized. Call initSocket() first.');
  return io;
}
```

**Tại sao không export `io` trực tiếp?** Vì `io` chỉ tồn tại sau khi `initSocket()` được gọi từ `server.ts`. Export getter `getIO()` để throw rõ ràng nếu ai đó dùng trước khi init — bắt lỗi sớm.

---

## 🛡️ Bước 3: Auth Middleware cho Socket

Socket handshake **không có HTTP header chuẩn trong browser** → dùng `handshake.auth.token` (chuẩn socket.io client v4+).

```typescript
// src/middlewares/socket-auth.middleware.ts
import type { Socket } from 'socket.io';
import { verifyToken } from '../utils/jwt.js';
import { tokenBlacklistService } from '../services/auth/token-blacklist.service.js';

export async function socketAuth(socket: Socket, next: (err?: Error) => void): Promise<void> {
  try {
    const token = socket.handshake.auth?.token as string | undefined;
    if (!token) {
      next(new Error('Missing auth token'));
      return;
    }

    const payload = verifyToken(token);
    if (payload.type !== 'access') {
      next(new Error('Invalid token type'));
      return;
    }

    // Check blacklist — nếu user đã logout, không cho kết nối
    if (await tokenBlacklistService.isBlacklisted(payload.jti)) {
      next(new Error('Token revoked'));
      return;
    }

    // Gắn user vào socket data — dùng trong handler
    socket.data.user = {
      id: payload.sub,
      jti: payload.jti,
    };

    next();
  } catch {
    next(new Error('Invalid token'));
  }
}
```

**Điểm quan trọng:**
- Verify chữ ký JWT + check blacklist — giống `authenticate` middleware HTTP.
- Gắn `socket.data.user` để các event handler dùng lại.
- Không throw — gọi `next(err)` để socket.io trả lỗi về client và đóng kết nối.

---

## 🎯 Bước 4: Notification Gateway — Trái tim của real-time

### 4.1. Interface

```typescript
// src/gateways/notification.gateway.ts
import type { NotificationResponse } from '../responses/notification.response.js';

export interface INotificationGateway {
  /** Emit notification mới cho 1 user cụ thể */
  emitToUser(userId: string, notification: NotificationResponse): void;

  /** Emit sự kiện đã đọc (để đồng bộ đa tab) */
  emitReadToUser(userId: string, notificationId: string): void;

  /** Emit tổng số chưa đọc — cập nhật badge */
  emitUnreadCount(userId: string, count: number): void;
}
```

### 4.2. Socket Implementation

```typescript
// src/gateways/socket-notification.gateway.ts
import type { Server as SocketServer } from 'socket.io';
import type { INotificationGateway } from './notification.gateway.js';
import type { NotificationResponse } from '../responses/notification.response.js';

/**
 * Room convention: `user:{userId}` — mỗi user 1 room riêng.
 * Một user có thể mở nhiều tab → cùng join 1 room → tất cả đều nhận event.
 */
const userRoom = (userId: string) => `user:${userId}`;

export class SocketNotificationGateway implements INotificationGateway {
  constructor(private io: SocketServer) {}

  emitToUser(userId: string, notification: NotificationResponse): void {
    this.io.to(userRoom(userId)).emit('notification:new', notification);
  }

  emitReadToUser(userId: string, notificationId: string): void {
    this.io.to(userRoom(userId)).emit('notification:read', { id: notificationId });
  }

  emitUnreadCount(userId: string, count: number): void {
    this.io.to(userRoom(userId)).emit('notification:unread-count', { count });
  }
}
```

### 4.3. Noop Implementation (cho test & CLI)

```typescript
// src/gateways/noop-notification.gateway.ts
import type { INotificationGateway } from './notification.gateway.js';
import type { NotificationResponse } from '../responses/notification.response.js';

export class NoopNotificationGateway implements INotificationGateway {
  emitToUser(_userId: string, _notification: NotificationResponse): void {
    // Không làm gì — dùng khi test hoặc chạy CLI/cron không có socket
  }
  emitReadToUser(_userId: string, _notificationId: string): void {}
  emitUnreadCount(_userId: string, _count: number): void {}
}
```

---

## 🔌 Bước 5: Socket Connection Handler

Khi client kết nối thành công → join room `user:{userId}`.

```typescript
// src/config/socket-handlers.ts
import type { SocketServer } from 'socket.io';
import { socketAuth } from '../middlewares/socket-auth.middleware.js';

export function registerSocketHandlers(io: SocketServer): void {
  io.use(socketAuth);

  io.on('connection', (socket) => {
    const user = socket.data.user as { id: string };
    console.log(`🔌 Socket connected: user=${user.id}, socketId=${socket.id}`);

    // Join room riêng của user
    socket.join(`user:${user.id}`);

    // Client chủ động đóng — dọn dẹp (socket.io tự remove room)
    socket.on('disconnect', (reason) => {
      console.log(`🔌 Socket disconnected: user=${user.id}, reason=${reason}`);
    });

    // Optional: client ping để giữ kết nối
    socket.on('ping', () => socket.emit('pong'));
  });
}
```

**Tại sao join room ở server, không phải client gửi event?** Client không nên tự chọn room (bảo mật). Server biết `socket.data.user.id` từ JWT → join room đúng. Client chỉ cần kết nối, không cần quan tâm room.

---

## 🎯 Bước 6: Tích hợp Gateway vào NotificationService

Giả sử `NotificationService` đã có (theo design ở context). Giờ inject gateway vào:

```typescript
// src/services/notification/notification.service.ts
import type { INotificationRepository } from '../../interfaces/notification/notification.repository.interface.js';
import type { INotificationGateway } from '../../gateways/notification.gateway.js';
import { NotificationMapper } from '../../mappers/notification.mapper.js';
import type { NotificationType } from '@prisma/client';

export class NotificationService {
  constructor(
    private repo: INotificationRepository,
    private gateway: INotificationGateway,   // 🆕 inject gateway
  ) {}

  async create(data: {
    userId: string;
    type: NotificationType;
    taskId?: string;
    projectId?: string;
    metadata: Record<string, unknown>;
  }): Promise<void> {
    const created = await this.repo.create(data);

    // 🆕 Emit real-time — nếu user đang online sẽ nhận ngay
    // Nếu offline, notification vẫn nằm trong DB → nhận khi mở app
    try {
      this.gateway.emitToUser(created.userId, NotificationMapper.toResponse(created));
    } catch (err) {
      // Fail-safe: emit lỗi không ảnh hưởng business
      console.error('❌ Failed to emit notification:', err);
    }
  }

  async markAsRead(userId: string, notificationId: string): Promise<void> {
    await this.repo.markAsRead(userId, notificationId);

    // 🆕 Đồng bộ đa tab
    try {
      this.gateway.emitReadToUser(userId, notificationId);
      const unreadCount = await this.repo.countUnread(userId);
      this.gateway.emitUnreadCount(userId, unreadCount);
    } catch (err) {
      console.error('❌ Failed to emit read event:', err);
    }
  }
}
```

**Điểm mấu chốt:**
- **Gateway inject qua constructor** — Service không biết socket.io tồn tại.
- **Try/catch quanh emit** — nếu socket server down, notification vẫn được tạo trong DB. User sẽ thấy khi mở app (polling/F5).
- **Emit sau khi DB commit** — không emit trước (nếu DB fail → user nhận notification ma).

### Composition root — nơi duy nhất wire gateway

```typescript
// src/repositories/index.ts (hoặc file riêng)
import { NotificationService } from './notification.service.js';
import { notificationRepository } from './notification.repository.js';
import { getIO } from '../../config/socket.js';
import { SocketNotificationGateway } from '../../gateways/socket-notification.gateway.js';

// Lazy init — gateway chỉ hoạt động sau khi initSocket()
// Dùng getter để tránh import cycle
export const notificationService = new NotificationService(
  notificationRepository,
  new SocketNotificationGateway(getIO()),
);
```

**Vấn đề:** `getIO()` throw nếu `initSocket` chưa gọi. Trong `server.ts`, phải init socket **trước** khi import service. Hoặc dùng lazy getter:

```typescript
// src/gateways/index.ts
import { getIO } from '../config/socket.js';
import { SocketNotificationGateway } from './socket-notification.gateway.js';
import { NoopNotificationGateway } from './noop-notification.gateway.js';

let gateway: INotificationGateway | null = null;

export function getNotificationGateway(): INotificationGateway {
  if (!gateway) {
    try {
      gateway = new SocketNotificationGateway(getIO());
    } catch {
      // Socket chưa init (test, CLI) → dùng Noop
      gateway = new NoopNotificationGateway();
    }
  }
  return gateway;
}
```

Sau đó trong `repositories/index.ts`:
```typescript
export const notificationService = new NotificationService(
  notificationRepository,
  getNotificationGateway(),
);
```

**Cách này linh hoạt hơn:** test không cần init socket → gateway tự fallback về Noop.

---

## 🚀 Bước 7: Attach Socket vào HTTP Server

### 7.1. Sửa `src/server.ts`

```typescript
// src/server.ts
import 'dotenv/config';
import { createServer } from 'http';
import app from './app.js';
import { env } from './config/env.js';
import { initSocket } from './config/socket.js';
import { registerSocketHandlers } from './config/socket-handlers.js';

const httpServer = createServer(app);

// 🆕 Khởi tạo socket TRƯỚC khi listen
const io = initSocket(httpServer);
registerSocketHandlers(io);

const PORT = Number(env.PORT) || 3000;

httpServer.listen(PORT, () => {
  console.log(`🚀 HTTP server: http://localhost:${PORT}`);
  console.log(`🔌 WebSocket: ws://localhost:${PORT}${env.SOCKET_PATH}`);
});

const shutdown = (signal: string) => {
  console.log(`\n${signal} received. Shutting down...`);
  io.close(() => {
    httpServer.close(() => {
      console.log('✅ Server closed');
      process.exit(0);
    });
  });
};

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
```

**Lưu ý:** Phải dùng `createServer(app)` thay vì `app.listen()` trực tiếp — vì `socket.io` cần `http.Server` instance.

---

## 💻 Bước 8: Client Example (Frontend)

```typescript
// Frontend code — chỉ để tham khảo
import { io } from 'socket.io-client';

const socket = io('http://localhost:3000', {
  path: '/socket.io',
  auth: { token: localStorage.getItem('accessToken') },
  transports: ['websocket', 'polling'],   // fallback
});

socket.on('connect', () => {
  console.log('✅ Connected to notification stream');
});

socket.on('connect_error', (err) => {
  if (err.message === 'Token revoked') {
    // Logout, redirect to login
  } else if (err.message === 'Invalid token') {
    // Try refresh token
  }
});

socket.on('notification:new', (notification) => {
  // Hiển thị toast, update unread badge
  showToast(notification);
  updateBadge((prev) => prev + 1);
});

socket.on('notification:read', ({ id }) => {
  // Đồng bộ đa tab: đánh dấu đã đọc trong UI
  markReadInUI(id);
});

socket.on('notification:unread-count', ({ count }) => {
  updateBadge(count);
});

// Token refresh — reconnect với token mới
socket.on('disconnect', () => {
  setTimeout(() => {
    socket.auth = { token: localStorage.getItem('accessToken') };
    socket.connect();
  }, 3000);
});
```

---

## 🧪 Bước 9: Test

### 9.1. Unit test — Gateway

```typescript
// tests/unit/gateways/socket-notification.gateway.test.ts
import { describe, it, expect, vi } from 'vitest';
import { SocketNotificationGateway } from '../../../src/gateways/socket-notification.gateway.js';

describe('SocketNotificationGateway', () => {
  it('emits to user room', () => {
    const mockEmit = vi.fn();
    const mockIo = {
      to: vi.fn(() => ({ emit: mockEmit })),
    } as any;

    const gateway = new SocketNotificationGateway(mockIo);
    const notif = { id: '1', type: 'TASK_ASSIGNED' } as any;

    gateway.emitToUser('user-1', notif);

    expect(mockIo.to).toHaveBeenCalledWith('user:user-1');
    expect(mockEmit).toHaveBeenCalledWith('notification:new', notif);
  });

  it('emits unread count correctly', () => {
    const mockEmit = vi.fn();
    const mockIo = { to: vi.fn(() => ({ emit: mockEmit })) } as any;
    const gateway = new SocketNotificationGateway(mockIo);

    gateway.emitUnreadCount('user-1', 5);

    expect(mockEmit).toHaveBeenCalledWith('notification:unread-count', { count: 5 });
  });
});
```

### 9.2. Integration test — full flow

```typescript
// tests/integration/notification-socket.test.ts
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { createServer } from 'http';
import { io as ioClient, type Socket } from 'socket.io-client';
import app from '../../src/app.js';
import { initSocket } from '../../src/config/socket.js';
import { registerSocketHandlers } from '../../src/config/socket-handlers.js';
import { prisma } from '../../src/config/prisma.js';
import { truncateAllTables } from '../helpers/db.js';
import { createTestUser, authHeader, type TestUser } from '../helpers/auth.js';
import request from 'supertest';

describe('Notification WebSocket (integration)', () => {
  let httpServer: ReturnType<typeof createServer>;
  let io: any;
  let port: number;
  let user1: TestUser;
  let user2: TestUser;

  beforeAll(async () => {
    httpServer = createServer(app);
    io = initSocket(httpServer);
    registerSocketHandlers(io);
    await new Promise<void>((resolve) => {
      httpServer.listen(0, () => {
        port = (httpServer.address() as any).port;
        resolve();
      });
    });
  });

  afterAll(async () => {
    io.close();
    httpServer.close();
    await prisma.$disconnect();
  });

  beforeEach(async () => {
    await truncateAllTables();
    user1 = await createTestUser(app, 'user1@example.com');
    user2 = await createTestUser(app, 'user2@example.com');
  });

  function connectSocket(token: string): Promise<Socket> {
    return new Promise((resolve, reject) => {
      const socket = ioClient(`http://localhost:${port}`, {
        auth: { token },
        transports: ['websocket'],
      });
      socket.on('connect', () => resolve(socket));
      socket.on('connect_error', reject);
    });
  }

  it('rejects connection without token', async () => {
    await expect(connectSocket('')).rejects.toThrow('Missing auth token');
  });

  it('receives notification when assigned a task', async () => {
    // 1. Setup workspace + project + task
    const ws = await request(app).post('/api/v1/workspaces')
      .set(authHeader(user1)).send({ name: 'WS' });
    await request(app).post(`/api/v1/workspaces/${ws.body.data.id}/members`)
      .set(authHeader(user1)).send({ email: user2.email, role: 'MEMBER' });
    const proj = await request(app).post(`/api/v1/workspaces/${ws.body.data.id}/projects`)
      .set(authHeader(user1)).send({ name: 'P' });
    const statuses = await request(app).get(`/api/v1/projects/${proj.body.data.id}/statuses`)
      .set(authHeader(user1));
    const task = await request(app).post(`/api/v1/projects/${proj.body.data.id}/tasks`)
      .set(authHeader(user1))
      .send({ title: 'Task 1', statusId: statuses.body.data[0].id });

    // 2. User2 kết nối socket
    const socket2 = await connectSocket(user2.accessToken);

    // 3. Chờ nhận event
    const notificationPromise = new Promise<any>((resolve) => {
      socket2.on('notification:new', resolve);
    });

    // 4. User1 assign task cho user2
    await request(app)
      .post(`/api/v1/tasks/${task.body.data.id}/assignees`)
      .set(authHeader(user1))
      .send({ userId: user2.id });

    // 5. Assert nhận notification
    const notification = await notificationPromise;
    expect(notification).toMatchObject({
      type: 'TASK_ASSIGNED',
      taskId: task.body.data.id,
    });

    socket2.close();
  }, 15000);   // timeout cao hơn vì có socket
});
```

---

## 📈 Bước 10: Scaling — Khi nào cần `@socket.io/redis-adapter`

**Hiện tại (1 instance):** Gateway emit trực tiếp → OK.

**Khi scale ≥ 2 instance** (sau này):
```
Load Balancer
   ├── Instance A (user1 connected)
   └── Instance B (user2 connected)

User1 assign task cho user2
   → Instance A xử lý request
   → Instance A emit to room `user:user2`
   → ❌ User2 đang kết nối Instance B → KHÔNG nhận được
```

**Giải pháp:** Redis adapter đồng bộ rooms giữa các instance:

```typescript
// src/config/socket.ts (khi scale)
import { createAdapter } from '@socket.io/redis-adapter';
import { createClient } from 'redis';
import { env } from './env.js';

export async function initSocket(httpServer: HttpServer): Promise<SocketServer> {
  io = new SocketServer(httpServer, { ... });

  const pubClient = createClient({ url: env.REDIS_URL });
  const subClient = pubClient.duplicate();
  await Promise.all([pubClient.connect(), subClient.connect()]);
  io.adapter(createAdapter(pubClient, subClient));

  return io;
}
```

**Chưa cần làm bây giờ** — chỉ note để biết đường. Khi deploy multi-instance (K8s, ECS), thêm bước này.

**Sticky session:** Load balancer phải route cùng user về cùng instance trong suốt session (nếu không dùng adapter). Với adapter → không cần sticky.

---

## ⚠️ Những điểm cần lưu ý

1. **Token expired giữa session:** Access token 15 phút — socket giữ kết nối có thể lâu hơn. Khi token hết hạn, các REST API sẽ 401 nhưng socket vẫn mở. **Giải pháp:** client tự refresh token định kỳ, sau đó `socket.auth = { token: newToken }; socket.disconnect().connect()`. Hoặc server emit `auth:expired` để client biết.

2. **Không emit trong transaction:** Nếu `notificationService.create` nằm trong transaction chưa commit, gateway emit có thể đến client trước khi DB commit. Nếu transaction rollback → client có notification "ma". Luôn emit **sau** khi commit.

3. **Memory leak khi user mở nhiều tab:** Mỗi tab = 1 socket connection. User mở 10 tab → 10 socket cùng join room `user:{id}` → tất cả đều nhận event. Đây là **hành vi đúng** (đồng bộ đa tab). Nhưng server tốn RAM. Monitor connection count.

4. **`socket.data.user` không được kiểm tra permission:** Nếu user bị xóa khỏi workspace khi đang online, socket vẫn mở. Khi emit notification về task của workspace đó → user vẫn nhận. **Giải pháp:** khi user bị remove khỏi workspace, emit `workspace:removed` để client tự đóng các subscription. Hoặc đơn giản: client refresh page → re-auth → mất quyền truy cập.

5. **Không nên dùng socket cho mọi thứ:** Kanban real-time (kéo thả task) có thể dùng socket, nhưng phức tạp hơn (conflict resolution). Chỉ dùng socket cho **notification** — đây là use case đơn giản, one-way (server → client), không cần conflict resolution. Khi cần collaborative editing, cân nhắc Yjs/Automerge thay vì tự implement.

6. **Test integration chậm hơn:** Mỗi test có socket cần setup/teardown → ~200-500ms. Đừng test mọi case qua socket — chỉ test 2-3 case quan trọng (nhận notification khi online, reject invalid token). Các case khác test qua Service (unit).

---

## 📊 Tóm tắt kiến trúc hoàn chỉnh

```
[Tạo task với assignee]
    ↓
TaskAssigneeService.assignUser()
    ↓
trackNotification()  ← fail-safe, không throw
    ↓
NotificationService.create()
    ├── repo.create()  → lưu DB
    └── gateway.emitToUser()  ← fail-safe
              ↓
        SocketNotificationGateway
              ↓
        io.to(`user:{id}`).emit('notification:new', data)
              ↓
        [Client online] → toast ngay
        [Client offline] → thấy khi mở app (GET /notifications)
```

**Fail-safe 2 lớp:**
- `trackNotification` nuốt lỗi DB → business operation không chết.
- `gateway.emitToUser` nuốt lỗi socket → notification vẫn được lưu DB, user thấy khi refresh.

**Không có gì phụ thuộc cứng vào socket** — tắt socket server, toàn bộ REST API vẫn chạy bình thường. Đây là điểm mạnh của Gateway pattern.

---

## Triển khai trong repository

Phần tích hợp hiện dùng cấu trúc và convention sẵn có của dự án:

- Socket.IO khởi tạo trên `http.Server` tại `src/configuration/socket.ts`; server được nối với Express trong `src/server.ts`.
- `src/middlewares/socket-auth.middleware.ts` xác thực access JWT và kiểm tra Redis blacklist. Mỗi kết nối chỉ được đưa vào room `user:{userId}` lấy từ token; client không thể chọn room.
- `src/gateways/notification.gateway.ts` là abstraction được inject vào `NotificationService`. Gateway Socket.IO phát sự kiện; gateway Noop dùng được ngoài server; registry được wire khi server khởi động.
- `NotificationService` lưu notification trước khi phát `notification:new`. Khi đánh dấu đã đọc, phát `notification:read` và `notification:unread-count`; đánh dấu tất cả đã đọc sẽ phát unread count bằng 0. Lỗi phát realtime được ghi log nhưng không làm thất bại thao tác đã lưu.
- Payload `notification:new` dùng response DTO hiện có. Không thêm cache hay activity log riêng cho socket.
- `SOCKET_CORS_ORIGIN` (danh sách origin phân tách bằng dấu phẩy) và `SOCKET_PATH` được cấu hình trong env schema và `example.env`.
- Hiện triển khai adapter mặc định cho một instance. Chỉ bổ sung Redis adapter khi cần chạy nhiều instance.
