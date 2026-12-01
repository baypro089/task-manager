# 📄 `.github/copilot-instructions.md`

Đặt file này tại `.github/copilot-instructions.md` ở thư mục gốc dự án. GitHub Copilot sẽ tự động đọc file này trong mọi prompt, giúp sinh code đúng chuẩn dự án thay vì code generic.

```markdown
# Copilot Instructions — Task Manager App

## 🎯 Mục đích
File này hướng dẫn GitHub Copilot sinh code đúng kiến trúc, convention và pattern của dự án. **Mọi code suggestion phải tuân thủ các quy tắc dưới đây.** Khi mâu thuẫn giữa "code mẫu Copilot biết" và "quy tắc dự án", **luôn ưu tiên quy tắc dự án**.

---

## 🧱 Tech Stack (cố định — không đề xuất thay thế)

- **Runtime**: Node.js 22+, TypeScript strict mode, ESM (`"type": "module"`)
- **Framework**: Express 5
- **Database**: PostgreSQL 17 (Docker)
- **ORM**: **Prisma 7** với driver adapter `@prisma/adapter-pg` (KHÔNG dùng `prisma-client-js`)
- **Cache**: Redis 7 (`node-redis` v5, singleton)
- **Validation**: Zod (chỉ ở middleware)
- **Auth**: JWT (access 15m + refresh 7d) + Redis blacklist/rotation
- **Password**: bcrypt (12 rounds)
- **Docs**: Swagger qua `swagger-jsdoc` + JSDoc annotations
- **Slug**: `slugify`

---

## 📐 Kiến trúc phân tầng (BẤT BIẾN)

```
Route → Middleware → Controller → Service → Repository → Prisma → DB
                                        ↘ CacheService (Redis)
                                        ↘ Mapper → Response DTO
```

### Trách nhiệm từng tầng

| Tầng | Trách nhiệm | KHÔNG được làm |
| :--- | :--- | :--- |
| **Route** | Định nghĩa URL, mount middleware, Swagger JSDoc | Chứa logic, gọi Service trực tiếp |
| **Middleware** | Auth, validate Zod, resolve resource + permission coarse-grained | Chứa business rule phức tạp |
| **Controller** | Nhận `req/res`, gọi Service, bọc `ok()`/`fail()` | Chứa logic, query DB, gọi Repository |
| **Service** | Business rules, permission fine-grained, cache, gọi Mapper | Biết Express (`req/res`), trả raw Prisma model |
| **Repository** | Query Prisma, trả **raw model** | Biết HTTP, biết Mapper, chứa business rule |
| **Mapper** | Pure function `Model → ResponseDTO` | `async`, query DB, side effect |
| **Response DTO** | Định nghĩa API contract | Có runtime logic |

---

## 📁 Cấu trúc thư mục (theo module)

```
src/
  config/           # env.ts, prisma.ts, redis.ts, cache.config.ts, swagger.ts
  controllers/<module>/<module>.controller.ts
  routes/<module>/<module>.route.ts
  services/<module>/<module>.service.ts
  repositories/<module>/<module>.repository.ts
  repositories/index.ts          # Export singleton instances (DI thủ công)
  interfaces/<module>/<module>.repository.interface.ts
  dtos/<module>/*.dto.ts         # Zod schemas — INPUT
  responses/common/api-response.ts
  responses/<module>.response.ts # Response DTOs — OUTPUT
  mappers/<module>.mapper.ts
  middlewares/
  utils/
  types/express.d.ts
  app.ts
  server.ts
```

**Phân biệt 3 loại "DTO-like":**
- `dtos/` = **input** → Zod schema, có `.parse()`
- `responses/` = **output** → TS interface, không runtime
- `mappers/` = **chuyển đổi** → pure function

---

## 🥇 Golden Rules (vi phạm = reject PR)

### 1. ESM import — LUÔN có đuôi `.js` cho relative path
```typescript
// ✅
import { userRepository } from '../../repositories/index.js';
import app from './app.js';

// ❌
import { userRepository } from '../../repositories';
import app from './app';
```

### 2. Prisma 7 — import từ `generated/prisma`
```typescript
// ✅
import { PrismaClient } from '../../generated/prisma/client.js';

// ❌
import { PrismaClient } from '@prisma/client';
```
Prisma Client khởi tạo qua singleton ở `src/config/prisma.ts` với `PrismaPg` adapter. **Không** `new PrismaClient()` rải rác.

### 3. Response shape chuẩn
Mọi response đều dùng `ok()` / `fail()` từ `src/responses/common/api-response.ts`:
```typescript
res.status(201).json(ok(data));
res.json(ok(items, { total, page, limit, totalPages }));
// Lỗi: errorHandler middleware tự gọi fail()
```

### 4. Service signature — object params khi > 2 tham số
```typescript
// ✅
async assignUser(params: {
  taskId: string;
  projectId: string;
  workspaceId: string;
  targetUserId: string;
  requesterId: string;
}): Promise<TaskAssigneeResponse>

// ❌ (dễ nhầm projectId với workspaceId)
async assignUser(taskId: string, projectId: string, workspaceId: string, ...)
```

### 5. Mapper — pure function, không `as any`
- Input là raw Prisma model (hoặc `XxxWithRelations` interface).
- `Date → toISOString()`.
- `BigInt → String(id)` (nếu PK là BigInt như `activity_logs`).
- `_count: {...}` → `counts: {...}`.
- **Không** `as any` khi gọi `Mapper.to*`. Nếu type mismatch → tạo mapper function mới phù hợp input type.

### 6. Cache — Mapper chạy BÊN TRONG cache callback
```typescript
// ✅
return cacheService.getOrSet(key, ttl, async () => {
  const ws = await repo.findById(id);
  return WorkspaceMapper.toResponse(ws);
});

// ❌ — cache raw model, mỗi lần đọc map lại
const ws = await cacheService.getOrSet(key, ttl, () => repo.findById(id));
return WorkspaceMapper.toResponse(ws);
```

### 7. Cache invalidation — version key, KHÔNG `KEYS`/`SCAN`
```typescript
await cacheService.bumpVersion(`task:list:version:${projectId}`);
```

### 8. Validate input — 1 lần ở middleware, KHÔNG parse lại trong Service
Service signature dùng DTO type (`data: UpdateUserDto`), tin tưởng dữ liệu đã validated.

### 9. Custom errors — không dùng `throw new Error()`
```typescript
import { BadRequestError, ForbiddenError, NotFoundError, ConflictError } from '../utils/errors.js';
throw new NotFoundError('Task not found');
```

### 10. Không truy cập field không tồn tại trên Prisma model
- `Task` **không có** `workspaceId` → phải `projectRepository.findById(task.projectId)`.
- `Task` **không có** `project` (relation phải include). Nếu chưa include → dùng `task.projectId`.

---

## 🎨 Pattern chuẩn theo tầng

### DTO (input) — `src/dtos/<module>/*.dto.ts`
```typescript
import { z } from 'zod';

export const createTaskSchema = z.object({
  title: z.string().trim().min(1).max(500),
  statusId: z.string().uuid(),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).default('MEDIUM'),
});

export type CreateTaskDto = z.infer<typeof createTaskSchema>;
```
- `z.coerce` cho query params (`page`, `limit`, `includeArchived`).
- `.nullable().optional()` cho field có thể null hoặc không gửi.
- `.refine()` cho constraint "ít nhất 1 field" (update DTO).

### Response DTO — `src/responses/<module>.response.ts`
```typescript
export interface TaskCardResponse {
  id: string;
  title: string;
  dueDate: string | null;   // ISO string, KHÔNG Date
  counts: { subtasks: number; assignees: number; comments: number };
}
```
- Timestamp **luôn** `string` (không `Date`).
- `_count` Prisma → `counts: {...}`.
- Không expose `passwordHash`, `deletedAt` (trừ khi client cần).

### Mapper — `src/mappers/<module>.mapper.ts`
```typescript
export const TaskMapper = {
  toCard(t: TaskWithCounts): TaskCardResponse {
    return {
      id: t.id,
      title: t.title,
      dueDate: t.dueDate?.toISOString() ?? null,
      counts: { subtasks: t._count.subtasks, assignees: t._count.assignees, comments: t._count.comments },
    };
  },
  toCardList(list: TaskWithCounts[]): TaskCardResponse[] {
    return list.map(TaskMapper.toCard);
  },
};
```
- Luôn có hàm `*List` cho mảng.
- Nếu cần map từ nhiều shape khác nhau (VD: `TaskWithCounts` vs `TaskWithRelations`) → tạo hàm riêng (`toCardFromRelations`).

### Service — `src/services/<module>/<module>.service.ts`
```typescript
export class TaskService {
  constructor(private repo: ITaskRepository) {}

  async moveTask(params: {
    taskId: string;
    projectId: string;
    userId: string;
    dto: MoveTaskDto;
  }): Promise<TaskCardResponse> {
    // 1. Permission check
    // 2. Business logic
    // 3. Gọi repository
    // 4. Gọi Mapper
    // 5. Invalidate cache
    // 6. Track activity (nếu cần)
    return TaskMapper.toCardFromRelations(updated);
  }
}
export const taskService = new TaskService(taskRepository);
```
- Method signature: DTO type, không `any`.
- Permission: check `req.workspaceMember.role` + creator/assignee nếu cần.
- Không query `taskRepository.findById` lại nếu `req.task` đã có từ middleware — truyền `taskId`/`projectId` từ controller.
- Cache invalidation helper đặt cuối class (`invalidateTask`, `invalidateBoard`).

### Controller — `src/controllers/<module>/<module>.controller.ts`
```typescript
export const moveTask = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const task = await taskService.moveTask({
      taskId: req.params.taskId,
      projectId: req.task!.projectId,      // từ middleware requireTaskAccess
      userId: req.user!.id,
      dto: req.body,
    });
    res.json(ok(task));
  } catch (e) {
    next(e);
  }
};
```
- Chỉ 3 việc: gọi Service, `res.json(ok(...))`, `next(e)`.
- Dùng `req.workspaceMember!.workspaceId` (có sẵn) — **không** query lại `task.project.workspaceId`.

### Route — `src/routes/<module>/<module>.route.ts`
```typescript
router.patch(
  '/projects/:projectId/tasks/:taskId/move',
  requireProjectAccess(),
  validate(moveTaskSchema),
  ctrl.moveTask,
);
```
- Middleware order: `authenticate` (mount ở root của router) → resource access → validate → controller.
- JSDoc Swagger **bắt buộc** cho mọi route.
- Route cụ thể (`/me`) đặt **trước** route động (`/:id`).

### Middleware — coarse-grained
```typescript
// Signature: (...allowedRoles: WorkspaceRole[])
export const requireTaskAccess = (...allowedRoles: WorkspaceRole[]) =>
  async (req, res, next) => {
    // 1. Tìm task
    // 2. Tìm project (để lấy workspaceId)
    // 3. Check member
    // 4. Check role nếu có yêu cầu
    // 5. Gắn req.task, req.workspaceMember
  };
```
- Resolve resource đầy đủ + gắn vào `req` (VD: `req.task`, `req.project`, `req.comment`).
- Permission **coarse-grained** (role-based). Permission **fine-grained** (author, assignee) → để Service check.

---

## 🔐 Auth & Permission

### `req.user` shape (sau `authenticate`)
```typescript
interface Request {
  user?: {
    id: string;
    jti: string;   // JWT ID của access token
    exp: number;   // Unix timestamp giây
  };
}
```
Controller **có thể** dùng `req.user.jti` và `req.user.exp` (VD: logout cần blacklist).

### RBAC tại workspace
- `OWNER`, `ADMIN`, `MEMBER`, `VIEWER`.
- Middleware `requireWorkspaceRole(...)` / `requireProjectAccess(...)` / `requireTaskAccess(...)` — nhận `...allowedRoles`.
- Không có role → chỉ cần là member.
- Permission đặc biệt (author sửa comment, assignee edit task) → check trong **Service**.

---

## 💾 Cache Strategy

### Key naming
```
<module>:detail:<id>
<module>:list:version:<scope>              # INCR để invalidate
<module>:list:<scope>:v<version>:<md5(query)>
```

### TTL convention
| Resource | TTL |
| :--- | :--- |
| Detail | 300s (5m) |
| List | 60s |
| Board (kanban) | 30s |
| Search | 30s |

### Khi nào invalidate
- **Create/Update/Delete** → `bumpVersion` list + `del` detail.
- **Chỉ đổi list** (VD: create) → chỉ `bumpVersion`.
- **Không cache** activity log, comment list.

---

## 📊 Pagination & Search

### Response shape
```typescript
return {
  items: [...],
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    hasNext: boolean;
    hasPrev: boolean;
  },
};
```
Controller: `res.json(ok(items, { total, page, limit, totalPages }))`.

### Repository query
```typescript
const where: Prisma.XxxWhereInput = {
  ...(opts.filter && { field: opts.filter }),
  ...(opts.search && {
    OR: [
      { title: { contains: opts.search, mode: 'insensitive' } },
    ],
  }),
};

const [items, total] = await prisma.$transaction([
  prisma.xxx.findMany({ where, skip, take, orderBy }),
  prisma.xxx.count({ where }),
]);
```

---

## 🚫 Anti-patterns (Copilot KHÔNG được sinh)

| ❌ Sai | ✅ Đúng |
| :--- | :--- |
| `import x from './x'` | `import x from './x.js'` |
| `from '@prisma/client'` | `from '../generated/prisma/client.js'` |
| `new PrismaClient()` trong service | `import { prisma } from '../config/prisma.js'` |
| `throw new Error('...')` | `throw new NotFoundError('...')` |
| `data: any` trong service signature | `data: UpdateUserDto` |
| `Mapper.toCard(task as any)` | Tạo `toCardFromRelations` riêng |
| `redis.keys('*')` | `cacheService.bumpVersion(...)` |
| `await cacheService.getOrSet(key, ttl, () => repo.findById(id))` rồi map ngoài | Map **bên trong** callback |
| `task.project.workspaceId` | `projectRepository.findById(task.projectId)` hoặc `req.workspaceMember.workspaceId` |
| `res.status(200).json({ success: true, data })` | `res.json(ok(data))` |
| `parse` lại Zod trong Service | Tin tưởng middleware |
| `if (req.url === '/users')` trong `app.ts` | Mount ở `routes/index.ts` |
| Route `/:id` trước `/me` | `/me` trước `/:id` |
| `return { id: user.id, ...user }` (lộ `passwordHash`) | Mapper loại field nội bộ |
| `createdAt: new Date()` trong Response DTO | `createdAt: date.toISOString()` |
| Cache raw Prisma model | Cache Response DTO |
| Position `Int` | Position `Float` (kanban gap strategy) |
| `excludeId: ''` cho UUID | `excludeId?: string` và spread conditional |
| Log activity bằng `activityLogService.log()` trực tiếp | `trackActivity()` (fail-safe) |

---

## 🎨 Template thêm module mới

Khi user yêu cầu "làm module X", Copilot phải sinh **đúng 9 bước** theo thứ tự:

1. **Prisma schema** — thêm model + quan hệ, `@@map`, `@@index`, `@db.Uuid`, `@db.Timestamptz`.
2. **DTOs** — `src/dtos/<x>/{create,update,query}-<x>.dto.ts` (Zod).
3. **Interface Repository** — `src/interfaces/<x>/<x>.repository.interface.ts`.
4. **Repository** — `src/repositories/<x>/<x>.repository.ts` + export singleton ở `repositories/index.ts`.
5. **Response DTO** — `src/responses/<x>.response.ts`.
6. **Mapper** — `src/mappers/<x>.mapper.ts` (`toResponse`, `to*List`).
7. **Service** — `src/services/<x>/<x>.service.ts` (cache + Mapper + business rule).
8. **Controller** — `src/controllers/<x>/<x>.controller.ts` (`ok()`/`fail()`).
9. **Route + Swagger** — `src/routes/<x>/<x>.route.ts` + thêm schema vào `src/config/swagger.ts` + mount vào `routes/index.ts`.

**Bỏ bước nào = nợ kỹ thuật.** Không được gộp bước, không được nhảy bước.

---

## 🧪 Test strategy (Copilot nên gợi ý khi user hỏi "test module X")

| Loại | Cách | Tool |
| :--- | :--- | :--- |
| **Mapper** | Pure function → input giả → output DTO | Vitest/Jest |
| **Service** | Fake Repository (implement interface) | Vitest/Jest |
| **Controller** | `supertest` import `app` (không `listen`) | supertest |
| **Cache** | Gọi 2 lần, assert không query Prisma lần 2 | spy Prisma |

**Không** test bằng cách start server thật + query DB thật (trừ e2e).

---

## 🐳 Docker & DB

- PostgreSQL: `localhost:5432`, db `taskmanager`.
- Redis: `localhost:6379`.
- pgAdmin: `localhost:5050` — hostname kết nối là **`postgres`**, không phải `localhost`.
- Migration: `npx prisma migrate dev --name <name>`.
- Prisma Client khởi tạo qua `src/config/prisma.ts` (adapter + singleton) — **không** khởi tạo lại.

---

## ⚠️ Cạm bẫy đã gặp — Copilot phải tránh

1. **YAML Swagger** — thụt lề 2 spaces tuyệt đối, không lệch cột.
2. **ESM import** — luôn `.js` đuôi.
3. **Prisma 7** — import từ `generated/prisma`, không phải `@prisma/client`.
4. **Prisma 7 driver adapter** — bắt buộc `PrismaPg`, không dùng `url` trong `datasource`.
5. **`req.user`** — augment trong `src/types/express.d.ts`, có `id`, `jti`, `exp`.
6. **Cache invalidation** — version key, không `SCAN`/`KEYS`.
7. **Mapper đặt sai vị trí** — trong cache callback, không ngoài.
8. **Quên `toISOString()`** — type `Date` nhưng runtime là `string`.
9. **Lộ `_count`** — map thành `counts: {...}`.
10. **Route order** — cụ thể trước động.
11. **Optional UUID** — `undefined` (spread conditional), không truyền `''`.
12. **Service > 2 params** — object params, không positional.
13. **`BigInt` PK** — `String(a.id)` trong mapper, không crash JSON.
14. **Activity log** — gọi qua `trackActivity()` (fail-safe), không `activityLogService.log()` trực tiếp.
15. **Cache list dùng query hash** — `md5(JSON.stringify(query))` để tránh collision giữa các filter.

---

## 📌 Khi user hỏi "sửa bug X"

Copilot phải tuân thủ thứ tự kiểm tra:
1. **Type mismatch** giữa controller ↔ service ↔ repository → `npx tsc --noEmit`.
2. **Import path** có `.js` chưa.
3. **Prisma type** — có truy cập field không tồn tại không.
4. **Signature** — tham số có khớp thứ tự không (nếu positional).
5. **Cache** — có invalidate đúng key sau write không.

**Không** suggest hack `as any` để "sửa nhanh". Nếu type mismatch → sửa type hoặc tạo mapper phù hợp.

---

## 🎯 Khi user hỏi "thêm feature X vào module Y"

Copilot phải:
1. Hỏi rõ **permission** (ai được dùng feature này).
2. Xác định **cache key** liên quan (feature có làm thay đổi data mà cache phụ thuộc không).
3. Xác định **activity log** có cần track không (nếu là mutation trên task).
4. Xác định **response shape** — dùng DTO hiện có hay tạo DTO mới.
5. Chỉ sau đó mới sinh code.

**Không** sinh code ngay khi chưa rõ 4 điểm trên.

---

## 🎨 Style

- **Không** dùng `any` trừ trường hợp bất khả kháng (comment lý do).
- **Không** dùng `enum` TS — dùng `const object + as const` + `typeof X[keyof typeof X]` (như `ActivityAction`).
- **Không** dùng `interface` cho Zod type — dùng `z.infer<typeof schema>`.
- **Có** JSDoc cho Swagger trên mọi route.
- **Có** `try/catch` + `next(error)` trong mọi controller method.
- **Có** `export const xxxService = new XxxService(xxxRepository)` ở cuối service file.
- **Có** type `Promise<XxxResponse>` cho service return (không `Promise<any>`).
```

---