# 📋 Test Design Document — Task Manager Backend

---

## 1. Document Control

| Trường | Giá trị |
| :--- | :--- |
| **Tên tài liệu** | Test Design Document — Backend Task Manager |
| **Phiên bản** | 1.1 |
| **Stack ứng dụng** | Node.js 22+, TypeScript strict, Express 5, Prisma 7, PostgreSQL 17, Redis 7 |
| **Stack kiểm thử** | Chưa được thiết lập; Vitest, Supertest và coverage provider là đề xuất |

> **Trạng thái hiện tại:** Vitest đã được thêm làm dev dependency; `npm test` và
> `npm run test:unit` chạy các test trong `tests/unit/`. Đã có unit tests cho
> `AuthService` và auth DTO schemas. `tests/integration/health.test.ts` vẫn rỗng
> và chưa được thu thập; chưa có Supertest, test setup, database/Redis test
> resources hay CI workflow. Các phần integration, coverage và pipeline còn lại
> là đề xuất, không phải khả năng đang có sẵn.

Các đường dẫn source trong tài liệu này theo cấu trúc đang dùng: module nằm
phẳng trong `src/`, cấu hình ở `src/configuration/`, repository interface ở
`src/repositories/interfaces/`, và Prisma Client được generate vào
`src/generated/prisma/`.

---

## 2. Mục tiêu & Phạm vi

### 2.1. Mục tiêu

Tài liệu này xác định **chiến lược, kiến trúc, tiêu chuẩn và quy trình** kiểm thử tự động cho backend Task Manager, đảm bảo:

- **Độ tin cậy:** mọi thay đổi code không phá vỡ hành vi đã cam kết (regression safety).
- **Tốc độ phản hồi:** đặt mục tiêu thời gian sau khi có baseline thực tế; con số bên dưới là mục tiêu đề xuất, chưa được đo.
- **Khả năng bảo trì:** test dễ đọc, dễ sửa khi business đổi, không "flaky".
- **Bắt bug sớm:** ưu tiên test tại tầng rẻ nhất có thể bắt được bug (test pyramid).
- **Chất lượng có thể đo:** coverage có ngưỡng, không ép 100% vô nghĩa.

### 2.2. Phạm vi (In-scope)

- REST API hiện mount dưới `/api/v1`.
- WebSocket notification qua Socket.IO (smoke test khi đã có test client/harness).
- Các utility ảnh hưởng nghiệp vụ: `position.ts`, `password.ts`, `jwt.ts`, `zod-helpers.ts`.
- Zod schemas (`dtos/`), Mappers, Services, Repositories có raw SQL phức tạp (search).
- Middleware: `authenticate`, `validate`, `requireWorkspaceRole`, `requireProjectAccess`, `requireTaskAccess`.

### 2.3. Ngoài phạm vi (Out-of-scope)

- **E2E cross-browser / cross-device** — thuộc QA frontend, không thuộc tài liệu này.
- **Load / performance test** (k6, Artillery) — có tài liệu riêng khi lên production.
- **Security penetration test** — có quy trình riêng, mặc dù một số case security được cover gián tiếp qua permission test.
- **Third-party services** — mock SMTP/mail service; storage dùng local adapter hoặc mock `IStorageService`, không dùng credential thật trong CI.
- **UI test** — không thuộc backend.

---

## 3. Triết lý kiểm thử

### 3.1. Nguyên tắc gốc

| # | Nguyên tắc | Hệ quả thực tế |
| :--- | :--- | :--- |
| 1 | **Test pyramid, không test "kem đá"** | Ưu tiên nhiều unit test hơn integration/smoke; tỷ lệ 70/25/5 chỉ là định hướng ban đầu, không phải quota. |
| 2 | **Test hành vi, không test implementation** | Test "khi update comment của người khác thì 403", không test "hàm X gọi Y với tham số Z". |
| 3 | **Test tại tầng rẻ nhất có thể bắt bug** | Permission sai → unit test Service. Route mount sai → integration. |
| 4 | **Deterministic — không flaky** | Không `sleep()`, không phụ thuộc thứ tự, không phụ thuộc thời gian thực (inject clock). |
| 5 | **Isolation tuyệt đối** | Mỗi test tự setup + teardown. Không test nào để lại state ảnh hưởng test khác. |
| 6 | **Fail-fast, fail-rõ** | Test fail phải chỉ ra ngay nguyên nhân. Không assert mơ hồ `expect(x).toBeTruthy()`. |
| 7 | **Coverage là chỉ số, không phải mục tiêu** | 60% coverage có ý nghĩa > 100% coverage toàn `expect(true).toBe(true)`. |

### 3.2. Điều KHÔNG làm

- ❌ Test private method trực tiếp — chỉ test qua public API.
- ❌ Test implementation detail (số lần gọi DB, exact SQL) — test behavior.
- ❌ Mock quá nhiều — nếu mock 5 thứ để test 1 hàm, hàm đó đang làm quá nhiều.
- ❌ Assert `expect(result).toBeDefined()` — phải assert giá trị cụ thể.
- ❌ Dùng thời gian hiện tại trong test mà không kiểm soát — dùng ngày cố định cho fixture; dùng fake timer/clock khi logic phụ thuộc thời gian.

---

## 4. Chiến lược kiểm thử theo tầng

### 4.1. Test Pyramid đề xuất

```
┌─────────────────────────────────────────────────────────────┐
│  Smoke (ít)             — "happy path" qua HTTP + DB/Redis khi cần │
│  ▸ Login → tạo task → assign → comment → xem board           │
├─────────────────────────────────────────────────────────────┤
│  Integration            — HTTP wiring hoặc DB/Redis thật khi cần │
│  ▸ Route mount, middleware order, error handler, cache       │
├─────────────────────────────────────────────────────────────┤
│  Unit                   — Service (fake repo) + Mapper + Zod │
│  ▸ Business rule, permission, cache invalidation, transform  │
└─────────────────────────────────────────────────────────────┘
```

### 4.2. Bảng quyết định — Test gì ở tầng nào?

| Loại logic | Tầng test | Lý do | Ví dụ |
| :--- | :--- | :--- | :--- |
| Zod schema (parse, transform, default) | **Unit** | Pure function, không cần DB | `queryProjectSchema.parse({})` → `includeArchived = false` |
| Mapper (field mapping, format) | **Unit** | Pure function | `TaskMapper.toCard()` → `dueDate` là string ISO |
| Service business rule | **Unit (fake repo)** | DI qua interface cho phép | `CommentService.updateComment` permission |
| Service cache invalidation | **Unit (fake cache)** | Assert gọi `del/bumpVersion` | `ProjectService.update` → invalidate |
| Service permission phức tạp (creator/assignee) | **Unit** | Dễ assert "không gọi repo khi fail" | `canEditTask` logic |
| Repository raw SQL (search `tsvector`) | **Integration** | Cần DB thật để verify index/query | `searchTasks` với GIN index |
| Transaction (tạo project + 3 status) | **Integration** | Cần DB để verify atomicity | `createWithDefaultStatuses` |
| Route mount, middleware order | **Integration** | Chỉ integration bắt được | Kiểm tra một endpoint thực tế trong `src/routes/` qua `app` |
| Error handler mapping (`AppError` → status) | **Integration** | Verify middleware cuối chain | `NotFoundError` → 404 |
| Cache behavior thực (hit/miss) | **Integration** | Chỉ cần khi xác minh tương tác Redis | Đọc lại sau cache miss/hit cho cùng response |
| Auth flow (JWT, blacklist) | **Integration + Unit** | Unit test `verifyToken`, integration test middleware | |
| WebSocket notification | **Integration (smoke)** | Cần socket client thật | Nhận `notification:new` khi assign |

### 4.3. Test KHÔNG cần làm

| Thành phần | Lý do |
| :--- | :--- |
| Prisma CRUD đơn giản (`findUnique`, `create`, `delete`) | Prisma đã tự test. Test lại = tốn thời gian vô ích. |
| Thư viện bên thứ 3 (`bcrypt`, `jsonwebtoken`, `slugify`) | Trust library. Test integration của mình dùng chúng. |
| `app.ts` mount middleware cơ bản | Cover qua integration test của route cần xác minh; không cần test lặp lại wiring không đổi. |
| Config file (`src/configuration/env.ts`) | Ưu tiên smoke/config validation; không tạo test riêng nếu không có logic cần xác minh. |

---

## 5. Kiến trúc Test

### 5.1. Cấu trúc thư mục

**Hiện trạng:** đã có unit tests cho AuthService, user avatar workflows, user
mapper/DTO, refresh-token and blacklist services, OTP/rate-limit services, và JWT
helpers. Các file nằm dưới `tests/unit/`; `tests/integration/health.test.ts` vẫn
rỗng và không được include trong test run hiện tại.

Auth unit tests mock repository, Redis-backed services, mail delivery, password
hashing, and token helpers; they do not require live PostgreSQL, Redis, or SMTP.

**Cấu trúc đích đề xuất** (chỉ tạo khi bắt đầu thiết lập test):

```
tests/
├── setup.ts                        # Nạp test env trước khi import app/config
├── helpers/
│   ├── db.ts                       # truncateAllTables()
│   ├── redis.ts                    # flushTestRedis()
│   ├── auth.ts                     # createTestUser(), authHeader()
│   └── socket.ts                   # connectSocket() cho integration
├── fakes/                          # Fake repositories (implement interface)
│   ├── fake-user.repository.ts
│   ├── fake-task.repository.ts
│   └── fake-notification.repository.ts
├── factories/                      # Factory tạo mock data
│   ├── make-user.ts                # makeUser({ email: 'x' })
│   ├── make-task.ts
│   └── make-comment.ts
├── unit/
│   ├── dtos/
│   │   ├── auth.dto.test.ts
│   │   ├── user.dto.test.ts
│   │   ├── query-project.dto.test.ts
│   │   └── query-task.dto.test.ts
│   ├── mappers/
│   │   ├── task.mapper.test.ts
│   │   ├── user.mapper.test.ts
│   │   ├── activity-log.mapper.test.ts
│   │   └── notification.mapper.test.ts
│   ├── services/
│   │   ├── auth.service.test.ts
│   │   ├── user.service.test.ts
│   │   ├── auth/
│   │   │   ├── otp-services.test.ts
│   │   │   └── session-services.test.ts
│   │   ├── comment.service.test.ts
│   │   ├── task.service.test.ts
│   │   └── project.service.test.ts
│   └── utils/
│       ├── jwt.test.ts
│       ├── position.test.ts
│       └── password.test.ts
└── integration/
    ├── auth.routes.test.ts
    ├── project.routes.test.ts
    ├── task.routes.test.ts
    ├── comment.routes.test.ts
    ├── attachment.routes.test.ts
    ├── activity-log.routes.test.ts
    └── notification-socket.test.ts
```

Chỉ thêm test file cho feature/behavior tồn tại và đã xác minh route/API thực tế;
không cần tạo sẵn toàn bộ cây thư mục hoặc test mọi module.

### 5.2. Factory Pattern — Thay thế cho hardcoded mock

**Vấn đề:** Hardcode mock object 20 field trong mỗi test → khi schema thêm field, sửa 50 test.

**Giải pháp:** Factory function với default + override:

```typescript
// tests/factories/make-task.ts
import type { Task } from '../../src/generated/prisma/client.js';

export function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: 'task-1',
    projectId: 'proj-1',
    statusId: 'status-todo',
    parentId: null,
    title: 'Test task',
    description: null,
    priority: 'MEDIUM',
    dueDate: null,
    position: 1000,
    createdById: 'user-1',
    completedAt: null,
    createdAt: new Date('2026-01-01T00:00:00Z'),
    updatedAt: new Date('2026-01-01T00:00:00Z'),
    deletedAt: null,
    ...overrides,
  };
}
```

**Lợi ích:**
- Test chỉ khai báo field **liên quan** — `makeTask({ statusId: 'done', completedAt: new Date() })`.
- Schema thêm field → sửa factory 1 lần, mọi test vẫn pass.
- Dễ đọc — ai đọc test biết field nào quan trọng.

### 5.3. Fake Repository Pattern

Các Service có repository interface được inject qua constructor có thể dùng
fake repository với `vi.fn()`. Xem interface thực tế trong
`src/repositories/interfaces/`; service có thể cần hơn một repository:

```typescript
// tests/fakes/fake-comment.repository.ts
export function createFakeCommentRepository(): ICommentRepository & {
  findById: Mock;
  create: Mock;
  update: Mock;
  delete: Mock;
  findManyByTaskId: Mock;
} {
  return {
    findById: vi.fn(),
    findManyByTaskId: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  };
}
```

**Nguyên tắc:** Fake repo **không chứa logic** — chỉ trả giá trị được "lập trình" từ test. Mọi logic nằm trong test case:

```typescript
it('throws ForbiddenError when user is not author', async () => {
  repo.findById.mockResolvedValue(makeComment({ authorId: 'user-1' }));

  await expect(
    service.updateComment({
      commentId: 'c-1', requesterId: 'user-2', content: 'new',
      taskId: 't-1', projectId: 'p-1',
    }),
  ).rejects.toThrow(ForbiddenError);

  expect(repo.update).not.toHaveBeenCalled();   // ← assert hành vi quan trọng
});
```

### 5.4. Integration Test Isolation

**Vấn đề lớn nhất của integration test:** state leakage giữa test → flaky.

**Chiến lược 3 lớp:**

| Lớp | Cơ chế | Tần suất |
| :--- | :--- | :--- |
| **DB** | `TRUNCATE ... CASCADE` trong `beforeEach` | Mỗi test |
| **Redis** | Test instance riêng hoặc namespace cô lập; flush chỉ khi an toàn | Mỗi test khi cần |
| **Process** | Worker limit khi integration test chia sẻ state | Chỉ khi cần |

**Tại sao cần giới hạn worker?** `src/configuration/prisma.ts` lưu singleton trên
`globalThis`. Nếu nhiều worker cùng dùng một test DB và truncate chung có thể
xảy ra race condition. Chọn tuần tự/single worker chỉ khi test setup dùng chung
database state; unit test độc lập vẫn có thể chạy song song.

Unit test độc lập có thể chạy song song; integration test dùng chung database
state cần được cô lập hoặc tuần tự hóa để tránh race condition.

---

## 6. Công cụ & Môi trường

### 6.1. Công cụ

| Công cụ | Vai trò | Lý do chọn |
| :--- | :--- | :--- |
| **Vitest** | Test runner | Đã cài đặt; hiện chạy unit tests |
| **supertest** | HTTP test | Chưa cài; chỉ thêm khi bắt đầu test HTTP integration |
| **@vitest/coverage-v8** | Coverage | Chưa cài; thêm khi coverage được cấu hình |
| **socket.io-client** | Test WebSocket | Chưa cài; cần khi viết integration test cho Socket.IO |

### 6.2. Môi trường

| Môi trường | DB | Redis | SMTP | Storage |
| :--- | :--- | :--- | :--- | :--- |
| **Unit** | ❌ Không | ❌ Không | Mock | Mock |
| **Integration (local)** | Database test riêng, ví dụ `taskmanager_test` | Redis test instance/config riêng | Mock SMTP | Thư mục temp riêng |
| **Integration (CI)** | Postgres service container | Redis service container | Mock SMTP | Thư mục temp riêng |

**Quy ước:**
- Tên DB test: `<db_name>_test` — không bao giờ trùng DB dev/prod.
- Không mặc định dùng Redis DB 15 hoặc gọi `flushDb()` trên Redis dùng chung.
  Dùng Redis test riêng hoặc namespace cô lập; chỉ flush khi chắc chắn URL trỏ
  đến test instance.
- `src/configuration/env.ts` yêu cầu `DATABASE_URL`, `JWT_SECRET` và
  `JWT_REFRESH_SECRET`. Đặt test env trước khi import app/config; test setup cần
  dynamic import nếu module import tĩnh sẽ load config trước setup.
- `src/configuration/redis.ts` tự kết nối Redis khi được import; không gọi
  `redis.connect()` lần hai. Cấu hình URL riêng cho test trước khi module load.

### 6.3. Scripts (`package.json`)

Các scripts hiện có:

```json
{
  "test": "vitest run tests/unit",
  "test:unit": "vitest run tests/unit"
}
```

Các scripts sau vẫn là đề xuất, chưa có trong repository. Trước khi dùng, cần
cài đặt dependencies tương ứng, tạo cấu hình Vitest bổ sung, và xác minh biến
môi trường Prisma test. Prisma config hiện đọc `DATABASE_URL`; không có sẵn
`DATABASE_URL_TEST`. Không thêm lệnh reset database mặc định vào scripts nếu
chưa có guard bảo đảm URL trỏ tới test database riêng.

```json
{
  "scripts": {
    "test": "vitest run",
    "test:unit": "vitest run tests/unit",
    "test:integration": "vitest run tests/integration",
    "test:watch": "vitest",
    "test:coverage": "vitest run --coverage",
    "test:ci": "vitest run --reporter=verbose --coverage --reporter=junit --outputFile=./reports/junit.xml"
  }
}
```

Chạy migration test database như một bước riêng chỉ sau khi xác minh `DATABASE_URL`
đang trỏ tới database test, không phải database dev/prod.

---

## 7. Coverage Targets & Quality Gates

### 7.1. Coverage targets đề xuất (chưa đo)

Các ngưỡng dưới đây chỉ là mục tiêu tham khảo. Không đặt làm merge gate trước
khi có test suite, baseline coverage và thống nhất cách loại trừ generated code.

| Tầng | Target | Rationale |
| :--- | :--- | :--- |
| **Mapper** | **95%** | Pure function, dễ test, dễ maintain. Lỗi mapper = lỗi API contract. |
| **Service** | **80%** | Business logic cốt lõi — coverage cao nhưng tránh test edge case vô nghĩa. |
| **Controller** | **80%** | Đo qua integration — không test controller riêng. |
| **Middleware** | **70%** | Cover qua integration. |
| **Repository** | **40%** | Chỉ test query phức tạp (search, transaction). CRUD đơn giản skip. |
| **Utils (position, password, jwt)** | **100%** | Function nhỏ, ảnh hưởng business. |
| **Config** | **0%** | Không test, chỉ smoke `npm run dev`. |
| **Toàn dự án** | **70%** | Target khởi đầu hợp lý. |

### 7.2. Quality gates đề xuất — chỉ bật sau khi có CI

Repository hiện chưa có GitHub Actions workflow kiểm thử. Những gate dưới đây
không có hiệu lực cho đến khi pipeline được thiết lập và baseline được thống nhất.

| Gate | Ngưỡng | Hành động |
| :--- | :--- | :--- |
| Unit test fail | 1 test đỏ | Block merge |
| Integration test fail | 1 test đỏ | Block merge |
| Coverage toàn dự án | < 70% | Block merge (adjustable) |
| Coverage file mới | < 60% | Warning, không block |
| Thời gian chạy unit | > 10s | Warning — review performance |
| Thời gian chạy integration | > 3 phút | Warning — review test scope |
| Test flaky (fail ngẫu nhiên 3 lần) | 1 test | Block merge — fix trước khi tiếp tục |

### 7.3. Đo lường flakiness

**Định nghĩa flaky:** test pass/fail không deterministic — chạy 3 lần liên tiếp cho ra kết quả khác nhau.

**Quy trình:**
1. CI chạy mỗi test **3 lần** ở branch `main` (chỉ integration).
2. Test fail ≥ 1 lần trong 3 → đánh dấu `flaky`.
3. Flaky test phải được fix trong **48h**. Không được `skip()` vĩnh viễn.
4. Track flaky rate theo tuần: mục tiêu < 1% tổng test.

---

## 8. Thiết kế test chi tiết theo tầng

### 8.1. Unit Test — DTO/Zod Schemas

**Mục tiêu:** Đảm bảo input từ client được validate và transform đúng trước khi vào Service.

**Test case bắt buộc:**

| Loại case | Ví dụ |
| :--- | :--- |
| **Default values** | Parse `{}` → check tất cả field default |
| **Type coercion đúng** | `page: "3"` → `page: 3` (number) |
| **Type coercion query** | `includeArchived: "false"` → **false** (không phải true) |
| **Enum validation** | `priority: "INVALID"` → throw |
| **Min/max** | `pageSize: 101` → throw, `pageSize: 100` → pass |
| **Transform** | `email: "  X@Y.com  "` → `"x@y.com"` (nếu có transform) |
| **Empty/undefined** | `search: ""` → optional, không throw nếu `.optional()` |

**Query boolean:** Không dùng `z.coerce.boolean()` cho string query vì
`Boolean("false") === true`. Dự án đã có helper
`booleanFromQuery`, `booleanFromQueryOptional` và `booleanFromQueryDefault`
trong `src/utils/zod-helpers.ts`; test helper cùng schema đang sử dụng nó.
Giữ regression case `"false" → false` cho các query boolean.

```typescript
it('parses "false" as false', () => {
  const result = queryProjectSchema.parse({ includeArchived: 'false' });
  expect(result.includeArchived).toBe(false);   // ← KHÔNG phải true
});
```

### 8.2. Unit Test — Mapper

**Mục tiêu:** Đảm bảo API contract ổn định — FE không bị ảnh hưởng khi DB schema thay đổi.

**Test case bắt buộc:**

| Loại case | Ví dụ |
| :--- | :--- |
| **Happy path** | `TaskMapper.toCard(makeTaskWithCounts())` → toàn bộ field có giá trị đúng |
| **Date → ISO string** | `dueDate: new Date('2026-01-01T10:00:00Z')` → `"2026-01-01T10:00:00.000Z"` |
| **Null handling** | `dueDate: null` → `null` (không throw, không trả `"Invalid Date"`) |
| **`_count` → `counts`** | Output không có `_count`, có `counts` |
| **Loại field nội bộ** | `UserMapper` không trả `passwordHash` |
| **BigInt → string** | `ActivityLogMapper.toResponse` trả `id: "123"` (string, không throw) |
| **Empty list** | `Mapper.toList([])` → `[]` |
| **Nhiều item** | `toList([a, b])` → giữ đúng thứ tự |

**Type safety:** Dùng đúng input shape được khai báo trong repository interface
(ví dụ `TaskWithRelations`) và test các field thuộc response contract. Tránh
`as any`; không dùng `toBeDefined()` để thay cho assert giá trị cụ thể.

### 8.3. Unit Test — Service

**Mục tiêu:** Test business rule + permission + cache invalidation + activity log — tất cả **không cần DB**.

**Cấu trúc test Service (điều chỉnh constructor theo service thực tế):**

```typescript
describe('<Module>Service.<method>', () => {
  // 1. Setup — fake repository/repositories
  let repo: ReturnType<typeof createFakeXxxRepository>;
  let service: XxxService;

  beforeEach(() => {
    repo = createFakeXxxRepository();
    service = new XxxService(repo);
  });

  // 2. Test cases
  describe('happy path', () => { /* ... */ });
  describe('not found', () => { /* repo trả null → expect throw NotFoundError */ });
  describe('permission', () => { /* wrong role → expect throw ForbiddenError + không gọi repo */ });
  describe('cache invalidation', () => { /* assert mocked cacheService only when relevant */ });
  describe('activity log', () => { /* mock trackActivity → expect gọi đúng action */ });
});
```

**Test case bắt buộc cho mọi service method có write:**

| Case | Assert |
| :--- | :--- |
| Happy path | Repo `create/update/delete` được gọi với data đúng; return DTO đúng |
| Not found | Repo `findById` → null → `NotFoundError`; không gọi `update` |
| Permission fail (nếu có) | `ForbiddenError`; **không gọi repo `update/delete`** |
| Cache invalidation (nếu liên quan) | Cache chứa dữ liệu bị thay đổi được invalidate qua key/version phù hợp |
| Activity log (nếu có) | `trackActivity` được gọi với **đúng action + metadata** |
| Business edge case | Ví dụ: "cannot remove last OWNER" → `BadRequestError` |

Với mutation làm thay đổi dữ liệu đã cache, kiểm tra hành vi invalidation có liên
quan (dùng đúng cache keys/constants trong `src/configuration/cache.ts`). Không
ép test `bumpVersion` cho mutation không ảnh hưởng list cache.

Các service hiện import một số dependency singleton trực tiếp. Nếu cần mock
module (ví dụ `cacheService`), khai báo `vi.mock()` ở top-level trước khi import
service theo quy tắc Vitest; không khai báo trong `beforeEach`. Ưu tiên inject
fake qua constructor khi API hiện có cho phép.

### 8.4. Unit Test — Utils

**Position (`calculatePosition`, `rebalancePositions`):**
- Gap strategy: `calculatePosition(1000, 2000)` → `1500`.
- Chèn đầu cột: `calculatePosition(null, 1000)` → `500`.
- Chèn cuối cột: `calculatePosition(1000, null)` → `2000` (1000 + step).
- Cột trống: `calculatePosition(null, null)` → `1000`.
- Gap nhỏ hơn `REBALANCE_THRESHOLD`: `calculatePosition(1000, 1000.0001)` → throw `RebalanceRequiredError`.
- **Property-based test (nếu có thì):** `calculatePosition(p, p + step) > p && < p + step` cho mọi p.

**Password (`hashPassword`, `comparePassword`):**
- Hash → verify match.
- Hash cùng password 2 lần → khác nhau (salt).
- Verify password sai → false.

**JWT (`signAccessToken`, `verifyToken`):**
- Sign + verify → payload đúng (`sub`, `jti`, `type`, `exp`).
- Token hết hạn → throw.
- Token sai chữ ký → throw.
- Verify access token → `type === 'access'`.

### 8.5. Integration Test — HTTP Route

**Mục tiêu:** Verify wiring toàn bộ: route → middleware → controller → service → repository → DB/Redis.

**Setup đề xuất:** đảm bảo `NODE_ENV=test`, `DATABASE_URL`, `JWT_SECRET` và
`JWT_REFRESH_SECRET` được thiết lập **trước khi import** `app`, vì config được
đọc ở thời điểm module load. Database và Redis phải là test resources riêng.

```typescript
beforeAll(async () => {
  await prisma.$connect();
});

afterAll(async () => {
  await prisma.$disconnect();
  await redis.quit();
});

beforeEach(async () => {
  await truncateAllTables();
  await flushTestRedis();
  // Tạo dữ liệu qua API hoặc repository/factory phù hợp với mục tiêu test.
});
```

`src/configuration/redis.ts` tự gọi `connect()` khi import; không gọi kết nối
lần hai trong hook. Chỉ gọi `quit()` nếu test suite sở hữu client và không còn
test nào dùng chung client đó.

**Test case bắt buộc cho mỗi endpoint:**

| Case | Mục đích |
| :--- | :--- |
| **Happy path** | 200/201 + response shape đúng |
| **No auth** | 401 khi không có token |
| **Invalid token** | 401 khi token sai/hết hạn/blacklist |
| **Wrong role** | 403 khi user không đủ quyền; kiểm tra role được phép/từ chối theo policy cụ thể của route |
| **Not found** | 404 khi resource không tồn tại |
| **Validation error** | 400 khi body/query sai (Zod error) |
| **Cross-tenant** | 404 khi user truy cập resource của workspace khác |

**Regression cases ưu tiên** (xác minh theo implementation hiện hành trước khi viết):

| Rủi ro | Test cần có |
| :--- | :--- |
| Query boolean | `?includeArchived=false` được parse thành `false` qua helper/schema |
| Middleware role/access | Role không được phép bị từ chối theo policy route thực tế |
| Mapper response shape | Ví dụ `counts.subtasks` là number và dates theo API contract |
| Route collision | Chỉ test khi router có path tĩnh/động thực sự xung đột |
| Cache invalidation | Sau mutation ảnh hưởng cache, request tiếp theo nhận dữ liệu mới |
| Project defaults/transaction | Verify statuses mặc định và atomicity theo behavior hiện tại |
| Logout/token blacklist | Token bị revoke không còn được chấp nhận theo flow logout thực tế |

### 8.6. Integration Test — Flow (Smoke E2E)

**Mục tiêu:** 1-2 test case đi qua **toàn bộ flow chính** của ứng dụng — đảm bảo các module tương tác đúng.

**Test case khuyến nghị:**

```typescript
it('full collaboration flow: user1 creates task → assigns user2 → user2 comments', async () => {
  // 1. User1 tạo workspace + mời user2
  // 2. User1 tạo project + task
  // 3. User1 assign task cho user2
  // 4. User2 đăng nhập → GET /notifications → có TASK_ASSIGNED
  // 5. User2 comment trên task
  // 6. User1 GET /tasks/:id/activities → có COMMENT_ADDED
  // 7. User1 GET /tasks/:id → counts.comments = 1
});
```

**Tại sao cần?** Unit + integration riêng lẻ có thể pass hết nhưng **flow qua nhiều module** có thể fail (VD: emit notification trong assignee service không hoạt động vì gateway chưa init). Smoke test này bắt lỗi "integration of integrations".

**Chỉ 1-2 smoke test, không nhiều hơn** — vì chạy chậm và dễ flaky.

---

## 9. Test Data Management

### 9.1. Nguyên tắc

| Nguyên tắc | Áp dụng |
| :--- | :--- |
| **Factory cho mọi entity** | `makeUser()`, `makeTask()`, `makeComment()` — không hardcode object |
| **Default hợp lý** | Factory trả object hoàn chỉnh, test override chỉ field quan tâm |
| **Không dùng DB seed** | Mỗi test tự setup — không phụ thuộc data có sẵn |
| **Không share state** | Không có `beforeAll` tạo data dùng chung giữa các test |
| **ID theo test type** | Unit/fake có thể dùng `'user-1'`; integration với PostgreSQL phải dùng UUID hợp lệ hoặc để database tạo ID |

### 9.2. Sensitive data — không bao giờ vào test

- ❌ Email/SĐT thật của user.
- ❌ Password thật.
- ❌ JWT secret thật (dùng test secret riêng).
- ❌ Storage credential thật (dùng local storage hoặc mock `IStorageService`).
- ❌ SMTP credential thật (mock mail service; không gửi email ra ngoài trong test).

---

## 10. Test Isolation & Idempotency

### 10.1. Checklist isolation

| Câu hỏi | Đảm bảo bằng |
| :--- | :--- |
| Test A có ảnh hưởng Test B không? | Dọn dữ liệu trong test resources cô lập; chỉ truncate/flush khi chắc chắn không dùng chung DB/Redis |
| Test chạy lần 1 và lần 2 cho kết quả khác? | Dùng thời điểm cố định; fake clock khi test logic phụ thuộc thời gian |
| Test chạy 1 mình pass, chạy cùng suite fail? | Cô lập state; tuần tự hóa integration test dùng chung database |
| Test fail để lại data rác? | `afterEach` cleanup (ngoài `beforeEach` truncate) |
| Test phụ thuộc thứ tự? | Không dùng `beforeAll` tạo data; mỗi test tự setup |

### 10.2. Test flaky — nguyên nhân & cách tránh

| Nguyên nhân | Giải pháp |
| :--- | :--- |
| `setTimeout` / `sleep` để chờ | Dùng `await` promise / `vi.waitFor()` |
| Race condition giữa test song song | Cô lập database/schema hoặc tuần tự hóa test dùng chung state |
| Assert phụ thuộc thời gian | Inject clock, `vi.setSystemTime()` |
| Assert phụ thuộc random | Mock random: `vi.spyOn(crypto, 'randomUUID')` |
| Assert phụ thuộc thứ tự DB trả về | `orderBy` tường minh, không dựa vào default |
| Test port cố định | Dùng port `0` (auto-assign) cho socket/http |

---

## 11. CI/CD Integration

### 11.1. Pipeline

```
PR created → Lint + type check → Unit test → Integration test → (coverage gate khi đã cấu hình) → Merge
```

**Ngưỡng thời gian (mục tiêu tham khảo, cần đo lại sau khi có pipeline):**
- Lint + type: < 30 giây.
- Unit: < 15 giây.
- Integration: < 3 phút.
- Tổng pipeline: < 5 phút.

### 11.2. GitHub Actions workflow (mẫu đề xuất; hiện chưa có)

```yaml
name: Test

on: [push, pull_request]

jobs:
  test:
    runs-on: ubuntu-latest
    env:
      NODE_ENV: test
      DATABASE_URL: postgresql://postgres:secret@localhost:5432/taskmanager_test
      REDIS_URL: redis://localhost:6379
      JWT_SECRET: test-only-access-secret-at-least-32-characters
      JWT_REFRESH_SECRET: test-only-refresh-secret-at-least-32-characters
      STORAGE_LOCAL_DIR: ./uploads-test
    services:
      postgres:
        image: postgres:17-alpine
        env:
          POSTGRES_PASSWORD: secret
          POSTGRES_DB: taskmanager_test
        ports: ['5432:5432']
        options: >-
          --health-cmd pg_isready --health-interval 10s --health-timeout 5s
      redis:
        image: redis:7-alpine
        ports: ['6379:6379']

    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: '22', cache: 'npm' }
      - run: npm ci
      - run: npm run build   # script hiện tại gọi tsc
      - run: npm run db:test:setup
      - run: npm run test:ci
```

### 11.3. Gate trong CI

- **Fail pipeline nếu** unit test hoặc integration test fail.
- **Fail pipeline nếu** coverage giảm > 2% so với branch `main`.
- **Warning (không fail)** nếu coverage file mới < 60%.

---

## 12. Báo cáo & Metrics

### 12.1. Metrics hàng tuần (sau khi test/CI được thiết lập)

| Metric | Mục tiêu | Cách đo |
| :--- | :--- | :--- |
| **Coverage toàn dự án** | ≥ 70% | Vitest coverage |
| **Coverage file mới** | ≥ 60% | Codecov diff |
| **Test count** | Tăng theo feature | `vitest --reporter=json` |
| **Thời gian chạy** | Unit < 15s, Integration < 3p | CI logs |
| **Flaky rate** | < 1% | Chạy 3 lần, đếm fail |
| **Bug escape rate** | < 5% | Bug phát hiện ở prod / tổng bug |

### 12.2. Bug escape — quy trình

Khi bug production được phát hiện:

1. **Reproduce** bằng test case mới (unit hoặc integration).
2. **Fix code** → test phải pass.
3. **Tag test** với comment `// Regression: <bug-id>`.
4. **Review** test case trong sprint review — có test nào tương tự nên thêm không?

---

## 13. Risk-based Test Priority

Dựa trên cấu trúc và các rủi ro nghiệp vụ của dự án, ưu tiên test:

| Ưu tiên | Khu vực | Lý do | Test bắt buộc |
| :--- | :--- | :--- | :--- |
| **P0** | Zod boolean query | Ép boolean từ query string dễ sai | `"false" → false` cho query dùng helper `booleanFromQuery*` |
| **P0** | Permission (owner/admin/member/viewer) | Data leak risk | Test các role được phép/từ chối theo policy route/service |
| **P0** | Cache invalidation sau write | Có thể trả dữ liệu cũ | Kiểm tra invalidation với mutation ảnh hưởng cache |
| **P1** | Mapper `Date → ISO` | FE parse fail nếu sai | Assert `typeof date === 'string'` |
| **P1** | Mapper `BigInt → string` | JSON crash | Assert activity log id là string |
| **P1** | Transaction (nếu có) | Partial write/orphan data | Kiểm tra atomicity ở thao tác thực sự dùng transaction |
| **P1** | Route order (nếu có static/dynamic collision) | Request bị route khác xử lý | Test path cụ thể hiện có trong router |
| **P2** | Cross-tenant access | Data leak | User workspace A không xem được task workspace B |
| **P2** | Logout revoke token | Security | Sau logout, token cũ → 401 |
| **P2** | OTP rate limit | Abuse | Test `otp-rate-limit.service.ts` theo limit/window cấu hình thực |
| **P3** | Position gap rebalance | Kanban bug | `calculatePosition` với gap nhỏ → throw |
| **P3** | Attachment/storage key validation | Truy cập ngoài vùng storage dự kiến | Test các input key không hợp lệ theo implementation; không gắn một kết quả cụ thể nếu chưa xác minh |

---

## 14. Anti-patterns — Không được làm

| Anti-pattern | Hậu quả | Thay thế |
| :--- | :--- | :--- |
| Test implementation detail (`expect(repo.create).toBeCalledTimes(2)`) | Fragile, đổi code → test fail dù behavior không đổi | Test behavior (output đúng) |
| Mock quá nhiều (5+ mock trong 1 test) | Test không còn ý nghĩa | Tách hàm, giảm dependency |
| `expect(x).toBeTruthy()` | Không bắt được giá trị cụ thể | `expect(x).toBe(1000)` |
| Test skip vĩnh viễn | Dead code, false confidence | Fix hoặc xóa |
| Coverage 100% bằng test vô nghĩa | Tốn thời gian, không bắt bug | Coverage có ý nghĩa |
| Test private method | Coupling với implementation | Test public API |
| Dùng thời gian hiện tại không kiểm soát | Flaky | Ngày cố định cho fixture; fake timer/clock khi logic phụ thuộc thời gian |
| Test phụ thuộc thứ tự | Flaky khi chạy song song | `orderBy` tường minh |
| Assert không liên quan | Test dài, khó hiểu | 1 assert / 1 test |
| Test "magic number" | Khó maintain | Dùng constant hoặc factory |

---

## 15. Bảo trì & Sở hữu

### 15.1. Ai chịu trách nhiệm?

| Vai trò | Trách nhiệm |
| :--- | :--- |
| **Dev viết feature** | Viết unit test + integration test cho feature của mình |
| **Code reviewer** | Block PR nếu thiếu test hoặc test không đạt gate |
| **QA / Tech Lead** | Review test design của feature lớn (auth, payment, permission) |
| **DevOps** | Duy trì CI pipeline, alert khi flaky rate tăng |

### 15.2. Quy trình review test

| Bước | Ai | Kiểm tra gì |
| :--- | :--- | :--- |
| 1 | Author | Test pass local, coverage đạt |
| 2 | Peer | Test có ý nghĩa? Assert đủ mạnh? Có flaky potential? |
| 3 | QA (feature lớn) | Có cover risk chính (permission, cache, transaction)? |

### 15.3. Khi nào xóa test?

- Feature bị remove → xóa test tương ứng.
- Test fail vì behavior đổi **có chủ đích** → update test, không skip.
- Test không còn bắt được bug (mock quá nhiều) → refactor hoặc xóa.

---

## 16. Phụ lục

### 16.1. Checklist cho PR có code mới

```
[ ] Có unit test cho business logic mới
[ ] Có unit test cho mapper (nếu có DTO mới)
[ ] Có integration test cho endpoint mới (happy + auth + permission)
[ ] Có test cho cache invalidation (nếu write operation)
[ ] Có test cho permission theo policy thực tế của endpoint/service
[ ] Có test cho edge case đã gặp bug (regression test)
[ ] Coverage file mới đạt ngưỡng đã thống nhất (chỉ khi coverage được cấu hình)
[ ] Không có `sleep`, `setTimeout` trong test
[ ] Thời gian trong test deterministic; fake timer chỉ khi cần test thời gian
[ ] Test chạy < 100ms (unit) / < 500ms (integration)
```

### 16.2. Template test Service

```typescript
// tests/unit/services/<module>.service.test.ts
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { XxxService } from '../../../src/services/xxx.service.js';
import { createFakeXxxRepository, makeXxx } from '../../fakes/...';
import { NotFoundError, ForbiddenError } from '../../../src/utils/errors.js';

vi.mock('../../../src/services/cache.service.js', () => ({
  cacheService: { del: vi.fn(), bumpVersion: vi.fn() },
}));

describe('XxxService', () => {
  let repo: ReturnType<typeof createFakeXxxRepository>;
  let service: XxxService;

  beforeEach(() => {
    repo = createFakeXxxRepository();
    service = new XxxService(repo);
  });

  describe('<method>', () => {
    it('happy path', async () => { /* ... */ });
    it('throws NotFoundError when not found', async () => { /* ... */ });
    it('throws ForbiddenError when wrong permission', async () => { /* ... */ });
    it('invalidates cache', async () => { /* ... */ });
  });
});
```

### 16.3. Template test Integration

```typescript
// tests/integration/<module>.routes.test.ts
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import app from '../../src/app.js';
import { prisma } from '../../src/configuration/prisma.js';
import { redis } from '../../src/configuration/redis.js';
import { truncateAllTables } from '../helpers/db.js';
import { flushTestRedis } from '../helpers/redis.js';
import { createTestUser, authHeader } from '../helpers/auth.js';

describe('<Module> API', () => {
  beforeAll(async () => { await prisma.$connect(); });
  afterAll(async () => { await prisma.$disconnect(); await redis.quit(); });

  beforeEach(async () => {
    await truncateAllTables();
    await flushTestRedis();
    // setup data
  });

  describe('POST /api/v1/...', () => {
    it('creates successfully', async () => { /* ... */ });
    it('returns 401 without auth', async () => { /* ... */ });
    it('returns 403 when wrong role', async () => { /* ... */ });
    it('returns 400 with invalid body', async () => { /* ... */ });
  });
});
```

Đây là skeleton cho test tương lai, không phải code chạy được ngay. `tests/`
nằm ngoài `tsconfig.json` hiện tại (`rootDir: "src"`), vì vậy nếu cần
type-check test files thì tạo/cấu hình tsconfig riêng cho test. Đảm bảo setup
file nạp env trước khi module test import `app`/Prisma/Redis.

### 16.4. Định nghĩa "Definition of Done" cho feature

Một feature chỉ được merge khi:

- [ ] Code pass `npm run build` (hiện chạy `tsc`; test files cần tsconfig riêng nếu muốn type-check).
- [ ] Unit test cho Service + Mapper pass.
- [ ] Integration test cho endpoint pass.
- [ ] Coverage đạt ngưỡng đã thống nhất (nếu coverage gate đã bật).
- [ ] Permission test theo policy thực tế (nếu endpoint có phân quyền).
- [ ] Cache invalidation được test (nếu write).
- [ ] Không có test flaky (chạy 3 lần local đều pass).
- [ ] Swagger JSDoc chính xác với response thực tế.

---

**Kết luận:** Đây là chiến lược đề xuất, chưa phải test harness hay merge gate đang triển khai. Khi thiết lập test runner/CI, cần cập nhật tài liệu theo cấu hình thực tế và baseline đo được. Mục tiêu không phải "coverage 100%" mà là **"tự tin deploy"** — ưu tiên test có khả năng bắt lỗi nghiệp vụ quan trọng.
