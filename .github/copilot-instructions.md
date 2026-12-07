# 📄 `.github/copilot-instructions.md`

Đặt file này tại `.github/copilot-instructions.md` ở thư mục gốc dự án. GitHub Copilot sẽ tự động đọc file này trong mọi prompt, giúp sinh code đúng chuẩn dự án thay vì code generic.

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
| **Controller** | Nhận `req/res`, gọi Service, bọc success bằng `ok()`; chuyển lỗi qua `next(error)` | Chứa logic, query DB, gọi Repository |
| **Service** | Business rules, permission fine-grained, cache, gọi Mapper | Biết Express (`req/res`), trả raw Prisma model |
| **Repository** | Query Prisma, trả **raw model** | Biết HTTP, biết Mapper, chứa business rule |
| **Mapper** | Pure function `Model → ResponseDTO` | `async`, query DB, side effect |
| **Response DTO** | Định nghĩa API contract | Có runtime logic |

---

## 📁 Cấu trúc thư mục (theo module)

```
src/
  configuration/                 # env.ts, prisma.ts, redis.ts, cache.ts, swagger.ts
  constants/
  controllers/<module>.controller.ts
  dtos/<module>.dto.ts           # Zod schemas — INPUT
  gateways/                      # Notification gateway interface + adapters
  mappers/<module>.mapper.ts
  middlewares/
  repositories/
    interfaces/<module>.interface.repository.ts
    <module>.repository.ts
    index.ts                     # Export repository singletons
  responses/common/api.response.ts
  responses/<module>.response.ts # Response DTOs — OUTPUT
  routes/<module>.route.ts
  services/<module>.service.ts
  services/storage/              # Storage interface + adapters
  types/
  utils/
  app.ts
  server.ts
```

Module files are currently flat, not nested by module. Configuration lives in
`src/configuration/`; repository interfaces live in `src/repositories/interfaces/`.
Use these existing locations for new work. This file is the project's coding
reference: follow its intended conventions rather than copying an older
implementation that conflicts with them.

**Phân biệt 3 loại "DTO-like":**
- `dtos/` = **input** → Zod schema, có `.parse()`
- `responses/` = **output** → TS interface, không runtime
- `mappers/` = **chuyển đổi** → pure function

## 🧭 Pattern thực tế trong repository

### Imports, generated Prisma và dependency wiring
- Dùng alias `@/` cho import từ `src/` (ví dụ `@/services/task.service.js`); mọi import ESM vẫn có đuôi `.js`.
- Prisma types/client được import từ `@/generated/prisma/client.js`. Chỉ `src/configuration/prisma.ts` tạo `PrismaClient`, dùng `PrismaPg` và export singleton `prisma`.
- Repository gọi Prisma singleton; Service dùng repository interface; cuối service file export singleton được tạo từ repository singleton(s). Không khởi tạo Prisma/Redis client ở module nghiệp vụ.
- Repository interface hiện đặt cạnh repository trong `src/repositories/interfaces/`. Các kiểu kết quả có relation/include (ví dụ `TaskWithRelations`) khai báo ở đó, không ép kiểu bằng `as any`.

### Luồng request chuẩn
1. Mount router dưới `/api/v1`; gọi `router.use(authenticate)` cho router cần đăng nhập.
2. Từng route theo thứ tự: resolve resource/access middleware → `validate(schema, 'body' | 'query' | 'params')` nếu có input → controller. Middleware access gắn resource/member vào `req`; middleware validate parse Zod đúng một lần.
3. Route có JSDoc Swagger; route tĩnh đặt trước route động nếu có thể va chạm. Tránh khai báo cùng một method/path hai lần.
4. Controller chỉ lấy dữ liệu từ request, gọi Service, trả `ok(...)` và chuyển exception bằng `next(error)`. Dùng `res.status(201).json(ok(result))` khi tạo, `res.json(ok(result))` khi đọc/cập nhật, và status `204` khi endpoint không có response body. Không tự tạo response error trong controller.
5. `errorHandler` cuối cùng chuyển `AppError` thành `fail(message, code)`; lỗi ngoài dự kiến được log và trả lỗi 500 (không lộ chi tiết khi production). Dùng `BadRequestError`, `UnauthorizedError`, `ForbiddenError`, `NotFoundError`, `ConflictError` hoặc `ServiceUnavailableError`, không ném `Error` thường cho lỗi nghiệp vụ.

Response envelope là `{ success: true, data, meta? }` hoặc `{ success: false, message, code?, errors? }`. Paginated service response theo `PageResult<T>`:

```typescript
{
  data: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  previousPage: boolean;
  nextPage: boolean;
}
```

Trả qua `ok(pageResult)`; chỉ truyền `meta` riêng khi endpoint thực sự dùng metadata bổ sung, không bọc lại thành `items`/`pagination`.

### Service, Repository và Mapper
- Service nhận DTO đã validate; không parse Zod lại. Khi có trên hai input định danh/điều khiển, gom chúng vào một `params` object để tránh nhầm thứ tự.
- Service thực hiện business rules và permission fine-grained; middleware chịu trách nhiệm xác thực và coarse-grained role/resource access. Không đưa `Request`/`Response` vào Service.
- Repository chỉ truy vấn DB và trả raw Prisma model hoặc kiểu include đã khai báo; không map response và không quyết định permission.
- Mapper là hàm đồng bộ, thuần; timestamp thành ISO string, BigInt ID thành string, `_count` chuyển thành `counts`, không trả field nhạy cảm. Tạo mapper riêng cho từng Prisma include shape và hàm `*List` tương ứng.
- Cache response DTO/page đã map, không cache raw Prisma model. Đặt mapper bên trong callback `getOrSet`, để cache miss và hit cùng trả một response shape.
- Mutation phải invalidate tất cả cache/detail/list/board bị ảnh hưởng sau khi DB write thành công. Nếu mutation đổi project/status/parent, invalidate cả scope nguồn và đích khi liên quan.

Ví dụ service theo pattern:

```typescript
async getTask(taskId: string): Promise<TaskDetailResponse> {
  return cacheService.getOrSet(
    CACHE_KEYS_TASK.detail(taskId),
    CACHE_TTL_TASK.DETAIL,
    async () => {
      const task = await this.taskRepository.findByIdWithRelations(taskId);
      if (!task) throw new NotFoundError('Task not found');
      return TaskMapper.toDetail(task);
    },
  );
}
```

Repository list query tạo một `Prisma.*WhereInput`, dùng cùng `where` cho `findMany` và `count`; dùng `$transaction` khi cần kết quả list/count nhất quán. Pagination nhận `skip = (page - 1) * pageSize` và `take = pageSize`. Search text thường dùng `contains` với `mode: 'insensitive'`; thêm điều kiện filter bằng conditional spread để bỏ qua giá trị không được cung cấp.

### Cache
- Dùng `cacheService` và key/TTL constants trong `src/configuration/cache.ts`; không tự ghép key/TTL rải rác trong controller hoặc repository.
- Hiện có detail/list/search TTL theo module; task board dùng 30s, task detail 120s, task list 30s. Luôn dùng constant của resource đang sửa thay vì áp một TTL chung.
- List key có scope + version + hash query khi các filter khác nhau phải có cache riêng. Sau write tăng version qua `bumpVersion`; không dùng Redis `KEYS`/`SCAN` để invalidation.
- Cache Redis dùng JSON serialization; chỉ cache giá trị JSON-compatible (response DTOs). BigInt/Date cần được chuyển đổi trong Mapper trước khi ghi cache.

### Auth, permission và side effects
- `authenticate` gắn `req.user` gồm `id`, `jti`, `exp`; các middleware access resolve resource và gắn `req.project`, `req.task`, `req.workspaceMember` khi cần. Không giả định Prisma relation đã load nếu repository query không include nó.
- Workspace roles: `OWNER`, `ADMIN`, `MEMBER`, `VIEWER`. Middleware chặn coarse-grained access; Service kiểm tra quyền theo creator/uploader/assignee khi rule phụ thuộc dữ liệu nghiệp vụ.
- Activity log / notification không được làm thất bại mutation chính. Dùng `trackActivity()` / `trackNotification()` cho best-effort side effect; helper tự log lỗi. Không gọi các service này trực tiếp từ controller.
- Password hash/compare qua helper trong `src/utils/password.ts`; token signing/verification qua `src/utils/jwt.ts`; session blacklist/refresh rotation dùng các service auth hiện có, không tự lưu token thay thế ở controller.

### Storage, notifications realtime và app lifecycle
- File upload xử lý qua middleware upload và Service; dùng `IStorageService` abstraction, không thao tác filesystem trong controller. Tạo storage key ngẫu nhiên, lưu metadata trong DB, và nếu DB write lỗi sau upload thì cố xóa file mồ côi rồi vẫn ném lỗi gốc. Tên hiển thị và tên storage phải được xử lý riêng.
- Notification được lưu qua repository/service; realtime emit đi qua `INotificationGateway`. Dùng registry và adapter (Socket.IO/Noop), không import Socket.IO trực tiếp vào domain Service.
- HTTP app khai báo middleware/routes ở `src/app.ts`; Socket.IO, gateway và HTTP server được kết nối trong `src/server.ts`, nơi xử lý graceful shutdown. Route API mount ở `/api/v1`, Swagger ở `/api-docs`, health check ở `/health`.

### Validation và kiểm tra
- Input schema đặt trong `src/dtos/`, export cả schema và `z.infer<typeof schema>`. Dùng `z.coerce` cho query numeric, helper hiện có cho query boolean, `.nullable().optional()` khi cần phân biệt null với không gửi, và `.refine()` cho update cần ít nhất một field.
- Unit test dùng Vitest qua `npm test` / `npm run test:unit`; hiện suite được giới hạn ở `tests/unit/`. Đã có tests cho AuthService và user avatar workflows, user mapper/DTO, refresh-token/blacklist services, OTP/rate-limit services và JWT helpers. Auth/user service tests mock repository và external services để không cần database, Redis hoặc SMTP thật.
- Chưa có Supertest, test database/Redis riêng hoặc CI workflow cho integration tests. Chỉ đề xuất thêm các phần này khi task cần HTTP/DB/Redis integration; không chạy tests trong `tests/integration/` cho tới khi có test case thực sự.
- Sau thay đổi TypeScript chạy `npm run build`; chạy ESLint cho file liên quan nếu cần, và `git diff --check`. Không giả định `npx tsc --noEmit` là script chuẩn của dự án.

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
import { PrismaClient } from '@/generated/prisma/client.js';

// ❌
import { PrismaClient } from '@prisma/client';
```
Prisma Client khởi tạo qua singleton ở `src/configuration/prisma.ts` với `PrismaPg` adapter. **Không** `new PrismaClient()` rải rác.

### 3. Response shape chuẩn
Mọi response đều dùng `ok()` / `fail()` từ `src/responses/common/api-response.ts`:
```typescript
res.status(201).json(ok(data));
res.json(ok(pageResult));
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
Luôn dùng TTL/key constants trong `src/configuration/cache.ts`; cache response đã map, không cache Prisma model.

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
| Resource | TTL guidance |
| :--- | :--- |
| Detail / list / search | Use the resource constants in `src/configuration/cache.ts` |
| Task detail | 120s |
| Task list | 30s |
| Task board (kanban) | 30s |
| Search | 30s where configured |

### Khi nào invalidate
- **Create/Update/Delete** → `bumpVersion` list + `del` detail.
- **Chỉ đổi list** (VD: create) → chỉ `bumpVersion`.
- **Không cache** activity log, comment list.

---

## 📊 Pagination & Search

### Response shape
```typescript
return {
  data: [...],
  total: number,
  page: number,
  pageSize: number,
  totalPages: number,
  previousPage: boolean,
  nextPage: boolean,
};
```
Controller: `res.json(ok(pageResult))`.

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
2. **DTOs** — thêm schema/type vào `src/dtos/<x>.dto.ts` (Zod).
3. **Interface Repository** — `src/repositories/interfaces/<x>.interface.repository.ts`.
4. **Repository** — `src/repositories/<x>.repository.ts` + export singleton ở `src/repositories/index.ts`.
5. **Response DTO** — `src/responses/<x>.response.ts`.
6. **Mapper** — `src/mappers/<x>.mapper.ts` (`toResponse`, `to*List`).
7. **Service** — `src/services/<x>.service.ts` (cache + Mapper + business rule).
8. **Controller** — `src/controllers/<x>.controller.ts` (`ok()`; errors via `next()`).
9. **Route + Swagger** — `src/routes/<x>.route.ts` + cập nhật `src/configuration/swagger.ts` nếu cần + mount vào `src/routes/index.ts`.

**Bỏ bước nào = nợ kỹ thuật.** Không được gộp bước, không được nhảy bước.

---

## 🧪 Test strategy (Copilot nên gợi ý khi user hỏi "test module X")

| Loại | Cách | Tool |
| :--- | :--- | :--- |
| **Mapper** | Pure function → input giả → output DTO | Vitest (`npm test`) |
| **Service** | Fake Repository/module mocks; không cần DB cho unit tests | Vitest (`npm test`) |
| **Controller** | Import `app` (không `listen`) | Supertest chưa được cài; chỉ thêm khi task cần HTTP integration |
| **Cache** | Test behavior cache; unit mock hoặc integration với Redis test riêng | Vitest; Redis integration chưa được cấu hình |

Hiện `npm test` chỉ chạy `tests/unit/**/*.test.ts`. `tests/integration/health.test.ts` đang rỗng và không được include. Không giả định Supertest, test database/Redis hoặc CI đã được cấu hình.

---

## 🐳 Docker & DB

- PostgreSQL: `localhost:5432`, db `taskmanager`.
- Redis: `localhost:6379`.
- pgAdmin: `localhost:5050` — hostname kết nối là **`postgres`**, không phải `localhost`.
- Migration: `npx prisma migrate dev --name <name>`.
- Prisma Client khởi tạo qua `src/configuration/prisma.ts` (adapter + singleton) — **không** khởi tạo lại.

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

---