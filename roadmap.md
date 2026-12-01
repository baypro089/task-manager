# 🗺️ Tổng quan 4 module còn lại

| # | Module | Model mới? | Độ phức tạp | Phụ thuộc | Ưu tiên |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **Subtask** | ❌ Dùng `parentId` có sẵn | 🟢 Thấp | Task | Làm trước (nhanh) |
| 2 | **Search** | ❌ Thêm `tsvector` column | 🟡 Trung bình | Task | Làm sau Subtask |
| 3 | **Notification** | ✅ Bảng mới | 🟡 Trung bình | Activity Log pattern | Làm sau Search |
| 4 | **Attachment** | ✅ Đã có schema | 🔴 Cao | Task + Storage | Làm cuối |

**Khuyến nghị thứ tự implement:** Subtask → Search → Notification → Attachment. Lý do: từ dễ → khó, và Attachment cần setup storage (S3/local) phức tạp nhất.

---

# 1️⃣ Module Subtask

## 📦 Model

**Không cần bảng mới** — dùng `Task.parentId` đã có trong schema:

```prisma
model Task {
  // ...existing
  parentId  String?  @map("parent_id") @db.Uuid
  parent    Task?    @relation("Subtasks", fields: [parentId], references: [id], onDelete: Cascade)
  subtasks  Task[]   @relation("Subtasks")
  
  @@index([parentId])
}
```

**Quyết định:**
- Subtask **vẫn có `statusId` riêng** (không kế thừa từ parent). Lý do: schema hiện tại yêu cầu `statusId` non-null, và cho phép subtask đi qua workflow riêng (VD: parent ở "In Progress", subtask "Design" đã Done, subtask "Backend" đang Doing).
- **Không hiển thị trên board** — board query đã có `parentId: null`.
- **Cascade delete**: xóa parent → xóa toàn bộ subtask (đã có trong schema).
- **Không giới hạn depth** — có thể subtask của subtask, nhưng UI chỉ hiển thị 1 cấp.

## 🔄 Workflow

| Chức năng | Endpoint | Logic cốt lõi | Permission |
| :--- | :--- | :--- | :--- |
| **Tạo subtask** | `POST /tasks/:taskId/subtasks` | Validate parent tồn tại + không phải subtask của subtask (depth ≤ 1) → tạo task với `parentId` | OWNER/ADMIN/MEMBER |
| **List subtasks** | `GET /tasks/:taskId/subtasks` | Query `where: { parentId: taskId }` | Mọi member |
| **Promote** (nâng cấp) | `POST /tasks/:taskId/promote` | Set `parentId = null` → subtask thành task cha | OWNER/ADMIN hoặc creator parent |
| **Demote** (hạ cấp) | `POST /tasks/:taskId/demote` | Body `{ parentId }` → set `parentId` | Như promote |

### Luồng tạo subtask

```
POST /tasks/:parentId/subtasks
Body: { title, statusId?, priority?, dueDate? }
         ↓
[requireTaskAccess] → xác nhận user là member của workspace chứa parent task
         ↓
[validate createSubtaskSchema] → Zod
         ↓
[SubtaskService.createSubtask]
  1. parent = findById(parentId)
  2. Nếu parent.parentId !== null → throw BadRequestError("Không thể tạo subtask của subtask")
  3. statusId mặc định = parent.statusId (kế thừa nếu không truyền)
  4. position = cuối cột statusId (tính như createTask)
  5. create task với parentId
  6. trackActivity(SUBTASK_CREATED) trên task cha
  7. Invalidate cache board + task detail
         ↓
Trả TaskCardResponse
```

### Edge cases

| Case | Xử lý |
| :--- | :--- |
| Parent đã là subtask | **400** — không cho depth > 1 |
| Status của subtask khác status của parent | **Cho phép** — subtask có workflow riêng |
| Xóa parent | **Cascade** — subtask tự xóa (đã có trong schema) |
| Xóa subtask | Chỉ xóa subtask, parent không ảnh hưởng |
| Move subtask qua cột khác | **Cho phép** — nhưng không hiển thị trên board (vì board filter `parentId: null`) |
| User là VIEWER tạo subtask | **403** |

### Response shape

```typescript
// GET /tasks/:taskId/subtasks
{
  success: true,
  data: [
    { id, title, statusId, position, priority, counts: {...} }
  ],
  meta: { total: number }
}

// POST /tasks/:taskId/subtasks — giống createTask nhưng có parentId
{
  success: true,
  data: TaskCardResponse & { parentId: string }
}
```

## 🧪 Test flow chính

| # | Hành động | Kỳ vọng |
| :--- | :--- | :--- |
| ST1 | Tạo subtask với status khác parent | 201, subtask có status riêng |
| ST2 | Tạo subtask của subtask | **400** |
| ST3 | List subtasks của parent | Trả đúng số lượng, sort by position |
| ST4 | Move subtask sang cột khác | 200, board của parent **không** thay đổi |
| ST5 | Xóa parent | Subtask cũng bị xóa, `GET /tasks/:subtaskId` → 404 |
| ST6 | Promote subtask | 200, `parentId = null`, task xuất hiện trên board |

---

# 2️⃣ Module Search

## 📦 Model

**Không cần bảng mới** — thêm cột `tsvector` vào `tasks` và GIN index. Prisma không hỗ trợ `tsvector` native → phải tạo migration thủ công:

```prisma
model Task {
  // ...existing
  searchVector Unsupported("tsvector")? @map("search_vector")
  
  @@index([searchVector], type: Gin)
}
```

**Migration SQL thủ công** (sau khi `prisma migrate dev --create-only`):

```sql
-- 1. Thêm cột
ALTER TABLE tasks ADD COLUMN search_vector tsvector;

-- 2. Trigger tự update search_vector khi INSERT/UPDATE
CREATE OR REPLACE FUNCTION tasks_search_vector_update() RETURNS trigger AS $$
BEGIN
  NEW.search_vector :=
    setweight(to_tsvector('simple', coalesce(NEW.title, '')), 'A') ||
    setweight(to_tsvector('simple', coalesce(NEW.description, '')), 'B');
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_tasks_search_vector
  BEFORE INSERT OR UPDATE OF title, description ON tasks
  FOR EACH ROW EXECUTE FUNCTION tasks_search_vector_update();

-- 3. GIN index cho search nhanh
CREATE INDEX idx_tasks_search_vector ON tasks USING GIN (search_vector);

-- 4. (Optional) Backfill dữ liệu cũ
UPDATE tasks SET search_vector =
  setweight(to_tsvector('simple', coalesce(title, '')), 'A') ||
  setweight(to_tsvector('simple', coalesce(description, '')), 'B');
```

**Quyết định:**
- Dùng `'simple'` thay vì `'english'`/`'vietnamese'` → vì PostgreSQL không có Vietnamese dictionary built-in. `'simple'` lowercase toàn bộ và không stem — phù hợp tiếng Việt.
- `title` weight `A` > `description` weight `B` → title match nổi bật hơn khi rank.
- Trigger tự update → không cần code thêm ở Service.

## 🔄 Workflow

| Chức năng | Endpoint | Logic cốt lõi | Permission |
| :--- | :--- | :--- | :--- |
| **Search task** | `GET /search/tasks?q=&projectId=&priority=` | Full-text search + filter + pagination | Mọi member |
| **Suggest** (optional) | `GET /search/suggest?q=` | Trả 5-10 title gần nhất (dùng `ILIKE` nhanh) | Mọi member |

### Luồng search task

```
GET /search/tasks?q=login bug&projectId=xxx&priority=HIGH&page=1&limit=20
         ↓
[authenticate] → req.user
         ↓
[validate searchQuerySchema] → Zod, q min 2 ký tự
         ↓
[SearchService.searchTasks]
  1. Nếu có projectId → check user là member của project đó
  2. Nếu không có projectId → search tất cả project mà user là member
  3. Query raw SQL:
     SELECT t.*, ts_rank(t.search_vector, query) as rank
     FROM tasks t, plainto_tsquery('simple', $q) query
     WHERE t.search_vector @@ query
       AND t.project_id = ANY($allowedProjectIds)
       AND t.deleted_at IS NULL
       AND t.parent_id IS NULL          -- chỉ task cha
     ORDER BY rank DESC, t.created_at DESC
     LIMIT $limit OFFSET $offset
  4. Highlight match (dùng ts_headline) — optional
  5. Map → TaskCardResponse + rank
         ↓
Trả items + pagination
```

### Các loại search

| Loại | Query | Dùng khi |
| :--- | :--- | :--- |
| **Simple search** (khuyến nghị) | `plainto_tsquery('simple', $q)` | User gõ "login bug" → tìm "login" AND "bug" |
| **Phrase search** | `phraseto_tsquery('simple', $q)` | User gõ `"login bug"` (có ngoặc kép) → tìm exact phrase |
| **Prefix search** | `to_tsquery('simple', $q || ':*')` | Autocomplete (gõ "log" → match "login") |

### Repository query mẫu

```typescript
async searchTasks(opts: {
  query: string;
  projectIds: string[];
  priority?: TaskPriority;
  skip: number;
  take: number;
}): Promise<{ items: (Task & { rank: number })[]; total: number }> {
  const items = await prisma.$queryRaw<Array<Task & { rank: number }>>`
    SELECT t.*, ts_rank(t.search_vector, plainto_tsquery('simple', ${opts.query})) AS rank
    FROM tasks t
    WHERE t.search_vector @@ plainto_tsquery('simple', ${opts.query})
      AND t.project_id = ANY(${opts.projectIds}::uuid[])
      AND t.deleted_at IS NULL
      AND t.parent_id IS NULL
      ${opts.priority ? Prisma.sql`AND t.priority = ${opts.priority}::"TaskPriority"` : Prisma.empty}
    ORDER BY rank DESC, t.created_at DESC
    LIMIT ${opts.take} OFFSET ${opts.skip}
  `;
  // count query tương tự
  return { items, total };
}
```

### Edge cases

| Case | Xử lý |
| :--- | :--- |
| User search không có `projectId` | Chỉ search trong các project mà user là member |
| User search project không phải member | **403** |
| Query `q` < 2 ký tự | **400** — Zod `min(2)` |
| Query chứa ký tự đặc biệt (`&`, `|`, `!`) | `plainto_tsquery` tự escape an toàn |
| Không có kết quả | Trả `items: [], total: 0` |
| Task đã xóa | Không xuất hiện (`deleted_at IS NULL`) |

### Cache

**Không cache** — vì search results phụ thuộc nhiều biến (query string, filter, permissions). Cache invalidation phức tạp không đáng. Query `tsvector` đã nhanh (~10-50ms với GIN index).

## 🧪 Test flow chính

| # | Hành động | Kỳ vọng |
| :--- | :--- | :--- |
| SE1 | Search `q=login` (task có title "Fix login bug") | Match, có `rank > 0` |
| SE2 | Search `q=login bug` | Task title "Fix login bug" rank cao hơn task chỉ có "login" |
| SE3 | Search `q=xyz` không có | `items: []` |
| SE4 | Search với `projectId` của project mình không phải member | **403** |
| SE5 | Search không có projectId | Chỉ trả task trong project user là member |
| SE6 | Tạo task mới có title match → search lại | Task mới xuất hiện (trigger đã update `search_vector`) |

---

# 3️⃣ Module Notification

## 📦 Model

```prisma
enum NotificationType {
  TASK_ASSIGNED
  TASK_COMMENTED
  TASK_COMPLETED
  TASK_MENTIONED
  WORKSPACE_INVITED
}

model Notification {
  id        BigInt           @id @default(autoincrement())
  userId    String           @map("user_id") @db.Uuid       // người nhận
  type      NotificationType
  taskId    String?          @map("task_id") @db.Uuid       // null nếu không phải task-related
  projectId String?          @map("project_id") @db.Uuid
  metadata  Json             @default("{}")                 // { actorName, taskTitle, preview, ... }
  readAt    DateTime?        @map("read_at") @db.Timestamptz
  createdAt DateTime         @default(now()) @map("created_at") @db.Timestamptz

  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([userId, readAt, createdAt(sort: Desc)])
  @@index([userId, createdAt(sort: Desc)])
  @@map("notifications")
}
```

**Quyết định:**
- **`BigInt` PK** (giống ActivityLog) — notification sinh ra rất nhiều, không cần UUID cho từng cái.
- **`readAt` nullable** — null = chưa đọc, có timestamp = đã đọc.
- **Composite index `(userId, readAt, createdAt DESC)`** — tối ưu cho query "list chưa đọc, mới nhất trước".
- **`metadata` JSONB** — linh hoạt cho từng loại notif, giống ActivityLog.
- **`taskId`, `projectId` nullable** — vì có notif không gắn task (VD: được mời vào workspace).

## 🔄 Workflow

### Phần A: Read API (cho client)

| Chức năng | Endpoint | Logic | Permission |
| :--- | :--- | :--- | :--- |
| **List notification** | `GET /notifications?unread=true` | Query của chính user, sort mới nhất | Chỉ notif của user hiện tại |
| **Đếm chưa đọc** | `GET /notifications/unread-count` | `count where readAt IS NULL` | Như trên |
| **Đánh dấu đã đọc** | `PATCH /notifications/:id/read` | Set `readAt = now()` | Chỉ notif của user |
| **Đánh dấu tất cả** | `POST /notifications/read-all` | `updateMany where userId, readAt IS NULL` | Như trên |

### Phần B: Write (internal — trigger từ service khác)

**Không có endpoint tạo.** Notification được sinh ra từ **`NotificationTracker`** — pattern giống `trackActivity`:

```typescript
// src/services/notification/notification-tracker.ts
export async function trackNotification(input: {
  userId: string;
  type: NotificationType;
  taskId?: string;
  projectId?: string;
  metadata: Record<string, unknown>;
}): Promise<void> {
  try {
    await notificationService.create(input);
  } catch (err) {
    console.error(`❌ Failed to create notification [${input.type}] for user ${input.userId}:`, err);
    // Nuốt lỗi — không throw
  }
}
```

### Các trigger point (tích hợp vào service đã có)

| Sự kiện | Service gọi | Người nhận |
| :--- | :--- | :--- |
| **Task assigned** | `TaskAssigneeService.assignUser` | User được assign |
| **Comment mới** | `CommentService.createComment` | Creator + assignees (trừ người comment) |
| **Task completed** | `TaskService.moveTask` (khi `isDone=true`) | Creator |
| **Mention @user** (tương lai) | `CommentService.createComment` | User được mention |
| **Mời vào workspace** | `WorkspaceService.inviteMember` | User được mời |

### Ví dụ tích hợp trong `CommentService.createComment`

```typescript
async createComment(params) {
  const { taskId, projectId, authorId, content } = params;
  const created = await this.repo.create(taskId, authorId, content);

  // 1. Activity log (như cũ)
  await trackActivity({ taskId, actorId: authorId, action: ActivityAction.COMMENT_ADDED, metadata: {...} });

  // 2. 🆕 Notification — gửi cho creator + assignees (trừ author)
  const task = await taskRepository.findByIdWithRelations(taskId);
  const recipientIds = new Set<string>();
  if (task!.createdById !== authorId) recipientIds.add(task!.createdById);
  task!.assignees.forEach((a) => {
    if (a.userId !== authorId) recipientIds.add(a.userId);
  });

  await Promise.all(
    [...recipientIds].map((userId) =>
      trackNotification({
        userId,
        type: NotificationType.TASK_COMMENTED,
        taskId,
        projectId,
        metadata: {
          actorName: created.author.displayName,
          taskTitle: task!.title,
          preview: content.slice(0, 100),
        },
      }),
    ),
  );

  await this.invalidateTaskCaches(taskId, projectId);
  return CommentMapper.toResponse(created);
}
```

### Luồng client đọc notification

```
GET /notifications?unread=true&page=1&limit=20
         ↓
[authenticate] → req.user
         ↓
[validate queryNotificationSchema]
         ↓
[NotificationService.listNotifications]
  1. Query where { userId: req.user.id, ...(unread && { readAt: null }) }
  2. Sort createdAt DESC
  3. Không cache — notif thay đổi liên tục
  4. Map → NotificationResponse
         ↓
Trả items + pagination
```

### Response shape

```typescript
export interface NotificationResponse {
  id: string;                        // BigInt → string
  type: NotificationType;
  taskId: string | null;
  projectId: string | null;
  metadata: Record<string, unknown>;
  isRead: boolean;                   // derived từ readAt
  createdAt: string;
  // Không trả userId — vì đây là notif của chính user
}
```

### Mapper — render description (giống Activity Log)

```typescript
function renderDescription(type: NotificationType, metadata: Record<string, unknown>): string {
  switch (type) {
    case NotificationType.TASK_ASSIGNED:
      return `${metadata.actorName} đã giao task "${metadata.taskTitle}" cho bạn`;
    case NotificationType.TASK_COMMENTED:
      return `${metadata.actorName} đã bình luận trong task "${metadata.taskTitle}": "${metadata.preview}"`;
    case NotificationType.TASK_COMPLETED:
      return `Task "${metadata.taskTitle}" đã được hoàn thành`;
    case NotificationType.WORKSPACE_INVITED:
      return `${metadata.actorName} đã mời bạn vào workspace "${metadata.workspaceName}"`;
    default:
      return type;
  }
}
```

### Edge cases

| Case | Xử lý |
| :--- | :--- |
| User tự comment task mình tạo | **Không gửi notif** cho chính mình |
| User là cả creator và assignee | Chỉ gửi **1 notif** (dùng `Set`) |
| Đánh dấu đã đọc notif của người khác | **404** (không tìm thấy — vì query filter `userId`) |
| Task bị xóa | Notif vẫn còn trong DB (giữ lịch sử) — FE phải handle `taskId` trỏ đến task không tồn tại |
| Notification fail (DB full) | Business operation vẫn thành công (`trackNotification` nuốt lỗi) |

### Cache

**Không cache** — tương tự Activity Log. Notification thay đổi liên tục và là dữ liệu "riêng tư" (mỗi user khác nhau) — cache không mang lại lợi ích rõ rệt.

**Tương lai:** nếu có WebSocket, đẩy notif real-time khi `trackNotification` thành công — không cần cache.

## 🧪 Test flow chính

| # | Hành động | Kỳ vọng |
| :--- | :--- | :--- |
| N1 | User1 assign task cho User2 | User2 có 1 notif `TASK_ASSIGNED` |
| N2 | User2 `GET /notifications` | Trả 1 notif, `isRead: false` |
| N3 | User2 `GET /notifications/unread-count` | `{ count: 1 }` |
| N4 | User2 `PATCH /notifications/:id/read` | 200, `isRead: true` |
| N5 | User2 `GET /notifications/unread-count` | `{ count: 0 }` |
| N6 | User1 comment task của User2 | User2 nhận notif `TASK_COMMENTED` |
| N7 | User2 tự comment task của mình | **Không** nhận notif |
| N8 | User3 (MEMBER khác) `PATCH /notifications/:idOfUser2/read` | **404** |

---

# 4️⃣ Module Attachment

## 📦 Model

Đã có trong schema:

```prisma
model Attachment {
  id          String   @id @default(uuid()) @db.Uuid
  taskId      String   @map("task_id") @db.Uuid
  uploadedBy  String?  @map("uploaded_by") @db.Uuid
  fileName    String   @map("file_name") @db.VarChar(255)
  fileSize    BigInt   @map("file_size")
  mimeType    String   @map("mime_type") @db.VarChar(100)
  storageKey  String   @map("storage_key")           // key S3 hoặc relative path
  createdAt   DateTime @default(now()) @map("created_at") @db.Timestamptz

  task       Task  @relation(fields: [taskId], references: [id], onDelete: Cascade)
  uploadedByUser User? @relation(fields: [uploadedBy], references: [id], onDelete: SetNull)

  @@index([taskId])
  @@map("attachments")
}
```

**Quyết định storage — 2 lựa chọn:**

| Cách | MVP (khuyến nghị) | Production |
| :--- | :--- | :--- |
| **Storage** | Local filesystem (`./uploads/`) | S3 / R2 / MinIO |
| **Upload** | `multipart/form-data` qua `multer` | Presigned URL (client upload trực tiếp) |
| **Download** | Express serve file với `res.download()` | Presigned GET URL |
| **Storage key** | `uploads/{taskId}/{uuid}-{filename}` | `attachments/{workspaceId}/{taskId}/{uuid}` |

**Khuyến nghị:** Làm **Local filesystem + multer** cho MVP. Trừu tượng hóa bằng `IStorageService` interface → khi lên production đổi sang S3 chỉ cần implement lại interface, không sửa Service.

## 🔄 Workflow

| Chức năng | Endpoint | Logic | Permission |
| :--- | :--- | :--- | :--- |
| **Upload** | `POST /tasks/:taskId/attachments` | `multipart/form-data`, multer lưu file → tạo record | OWNER/ADMIN/MEMBER |
| **List** | `GET /tasks/:taskId/attachments` | Query theo `taskId` | Mọi member |
| **Download** | `GET /attachments/:id/download` | Stream file từ storage | Mọi member |
| **Delete** | `DELETE /attachments/:id` | Xóa file + record | Uploader hoặc OWNER/ADMIN |

### Luồng upload

```
POST /tasks/:taskId/attachments
Content-Type: multipart/form-data
Body: file (binary)
         ↓
[requireTaskAccess('OWNER','ADMIN','MEMBER')] → member + role
         ↓
[multer.single('file')] → parse file, validate:
  - size ≤ 10MB (config)
  - mimeType ∈ whitelist (image/*, application/pdf, text/*, ...)
  - lưu vào ./uploads/{taskId}/{uuid}-{originalName}
         ↓
[AttachmentService.uploadAttachment]
  1. Tạo storageKey
  2. Lưu file qua storageService.upload()
  3. Tạo record Attachment
  4. trackActivity(ATTACHMENT_ADDED) — optional
  5. Invalidate task:detail cache
  6. Nếu storageService.upload fail → rollback record
         ↓
Trả AttachmentResponse (metadata, không có binary)
```

### Luồng download

```
GET /attachments/:id/download
         ↓
[authenticate]
         ↓
[requireAttachmentAccess] → resolve attachment → task → project → workspace member
         ↓
[AttachmentService.getDownloadStream]
  1. Lấy record từ DB
  2. storageService.download(storageKey) → stream
  3. Set headers: Content-Type, Content-Disposition, Content-Length
         ↓
Stream file về client
```

### Storage Service abstraction

```typescript
// src/services/storage/storage.service.ts
export interface IStorageService {
  upload(key: string, buffer: Buffer, mimeType: string): Promise<void>;
  download(key: string): Promise<Readable>;
  delete(key: string): Promise<void>;
  getUrl(key: string): string;   // cho local: /uploads/...; cho S3: presigned
}

// Local implementation
export class LocalStorageService implements IStorageService {
  constructor(private baseDir: string) {}

  async upload(key: string, buffer: Buffer, _mimeType: string): Promise<void> {
    const fullPath = path.join(this.baseDir, key);
    await fs.mkdir(path.dirname(fullPath), { recursive: true });
    await fs.writeFile(fullPath, buffer);
  }

  async download(key: string): Promise<Readable> {
    const fullPath = path.join(this.baseDir, key);
    return fs.createReadStream(fullPath);
  }

  async delete(key: string): Promise<void> {
    await fs.unlink(path.join(this.baseDir, key)).catch(() => {});   // idempotent
  }

  getUrl(key: string): string {
    return `/uploads/${key}`;
  }
}

// S3 implementation (tương lai, không cần viết ngay)
export class S3StorageService implements IStorageService { ... }

export const storageService: IStorageService = new LocalStorageService('./uploads');
```

### Multer config

```typescript
// src/config/upload.config.ts
import multer from 'multer';
import { BadRequestError } from '../utils/errors.js';

const ALLOWED_MIMES = [
  'image/jpeg', 'image/png', 'image/gif', 'image/webp',
  'application/pdf',
  'text/plain', 'text/csv',
  'application/zip',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
];

export const MAX_FILE_SIZE = 10 * 1024 * 1024;   // 10MB

export const upload = multer({
  storage: multer.memoryStorage(),   // buffer trong RAM, rồi storageService.upload()
  limits: { fileSize: MAX_FILE_SIZE },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIMES.includes(file.mimetype)) {
      cb(new BadRequestError(`File type ${file.mimetype} not allowed`));
      return;
    }
    cb(null, true);
  },
});
```

> **Tại sao `memoryStorage` thay vì `diskStorage`?** Vì storageService cần `Buffer` để upload (dù local hay S3). Với 10MB limit, buffer RAM an toàn. Nếu cần file lớn hơn (50MB+), dùng diskStorage tạm rồi move.

### Response shape

```typescript
export interface AttachmentResponse {
  id: string;
  taskId: string;
  fileName: string;
  fileSize: number;                  // BigInt → number (safe vì < 2^53)
  mimeType: string;
  downloadUrl: string;               // /attachments/:id/download hoặc presigned
  createdAt: string;
  uploadedBy: {
    id: string;
    displayName: string;
  } | null;
}
```

### Edge cases

| Case | Xử lý |
| :--- | :--- |
| File > 10MB | **400** — multer throw `LIMIT_FILE_SIZE` |
| File type không whitelist | **400** — `fileFilter` |
| Task không tồn tại | **404** — middleware `requireTaskAccess` |
| Upload fail giữa chừng (file đã lưu, record fail) | **Rollback** — xóa file, throw error |
| Record tạo xong, file delete fail | Idempotent delete — không throw, log warning |
| User xóa file của người khác (MEMBER) | **403** — chỉ uploader/OWNER/ADMIN |
| Task bị xóa | Cascade xóa record, **file vẫn còn trong storage** → cần cronjob dọn dẹp định kỳ |
| Filename có ký tự đặc biệt | Sanitize bằng `sanitize-filename` hoặc chỉ giữ `[a-zA-Z0-9._-]` |
| Upload nhiều file cùng lúc | Dùng `multer.array('files', 5)` — max 5 file |

### Cache

**Không cache list attachments** — vì attachment ít khi list dài (thường < 10/task), và list thay đổi khi upload/delete. Query với index `taskId` đã nhanh.

**Invalidate task:detail** — vì `TaskDetailResponse` có thể hiển thị `counts.attachments` (nếu thêm). Hiện tại chưa có field này, nên **chưa cần invalidate** — chỉ cần invalidate nếu thêm vào TaskDetail.

## 🧪 Test flow chính

| # | Hành động | Kỳ vọng |
| :--- | :--- | :--- |
| AT1 | Upload file `image.png` (500KB) | 201, `downloadUrl` trả về |
| AT2 | Upload file `virus.exe` | **400** — mime not allowed |
| AT3 | Upload file 20MB | **400** — size limit |
| AT4 | User2 (MEMBER) upload vào task của User1 | 201 (MEMBER được upload) |
| AT5 | User3 (VIEWER) upload | **403** |
| AT6 | `GET /attachments/:id/download` — member khác | 200, stream file |
| AT7 | User2 xóa file của User1 (không phải uploader) | **403** |
| AT8 | User1 (uploader) xóa file của mình | 204, file + record bị xóa |
| AT9 | Xóa task có attachment | Record cascade xóa (file còn trong storage — cần cronjob) |

---

# 📊 Tổng kết — bảng quyết định

| Module | Endpoint chính | Cache | Trigger từ |
| :--- | :--- | :--- | :--- |
| **Subtask** | `POST/GET /tasks/:id/subtasks` | Như Task | — |
| **Search** | `GET /search/tasks` | ❌ Không | — |
| **Notification** | `GET /notifications`, `PATCH /:id/read` | ❌ Không | TaskService, CommentService, AssigneeService |
| **Attachment** | `POST/GET /tasks/:id/attachments`, `GET /:id/download` | ❌ Không | — |

---