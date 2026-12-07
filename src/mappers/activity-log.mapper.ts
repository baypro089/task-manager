import type { ActivityLogWithActor } from '@/repositories/interfaces/activity-log.interface.repository.js';
import type { ActivityLogResponse } from '../responses/activity-log.response.js';
import {
    ActivityAction,
    type ActivityMetadata,
} from '@/constants/activity-action.constant.js';

function renderDescription(action: string, metadata: Record<string, unknown>): string {
    // metadata đã được typed ở nơi gọi, nhưng lưu dưới dạng Json trong DB
    // Cast qua để render — nếu thiếu field (log cũ) → fallback
    try {
        switch (action) {
            case ActivityAction.TASK_CREATED: {
                const m = metadata as ActivityMetadata[typeof ActivityAction.TASK_CREATED];
                return `đã tạo task "${m.title}" trong cột "${m.statusName}"`;
            }
            case ActivityAction.TASK_UPDATED: {
                const m = metadata as ActivityMetadata[typeof ActivityAction.TASK_UPDATED];
                return `đã cập nhật ${m.fields.join(', ')}`;
            }
            case ActivityAction.TASK_MOVED: {
                const m = metadata as ActivityMetadata[typeof ActivityAction.TASK_MOVED];
                return `đã chuyển từ "${m.fromStatusName}" sang "${m.toStatusName}"`;
            }
            case ActivityAction.TASK_COMPLETED: {
                const m = metadata as ActivityMetadata[typeof ActivityAction.TASK_COMPLETED];
                return `đã hoàn thành task (cột "${m.statusName}")`;
            }
            case ActivityAction.TASK_REOPENED: {
                const m = metadata as ActivityMetadata[typeof ActivityAction.TASK_REOPENED];
                return `đã mở lại task (cột "${m.statusName}")`;
            }
            case ActivityAction.TASK_DELETED: {
                const m = metadata as ActivityMetadata[typeof ActivityAction.TASK_DELETED];
                return `đã xóa task "${m.title}"`;
            }
            case ActivityAction.ASSIGNEE_ADDED: {
                const m = metadata as ActivityMetadata[typeof ActivityAction.ASSIGNEE_ADDED];
                return `đã giao task cho ${m.displayName}`;
            }
            case ActivityAction.ASSIGNEE_REMOVED: {
                const m = metadata as ActivityMetadata[typeof ActivityAction.ASSIGNEE_REMOVED];
                return `đã bỏ giao task cho ${m.displayName}`;
            }
            case ActivityAction.LABEL_ATTACHED: {
                const m = metadata as ActivityMetadata[typeof ActivityAction.LABEL_ATTACHED];
                return `đã gắn label "${m.labelName}"`;
            }
            case ActivityAction.LABEL_DETACHED: {
                const m = metadata as ActivityMetadata[typeof ActivityAction.LABEL_DETACHED];
                return `đã bỏ label "${m.labelName}"`;
            }
            case ActivityAction.COMMENT_ADDED: {
                const m = metadata as ActivityMetadata[typeof ActivityAction.COMMENT_ADDED];
                return `đã bình luận: "${m.preview}"`;
            }
            case ActivityAction.COMMENT_DELETED:
                return `đã xóa một bình luận`;
            case ActivityAction.SUBTASK_CREATED: {
                const m = metadata as ActivityMetadata[typeof ActivityAction.SUBTASK_CREATED];
                return `đã tạo subtask "${m.subtaskTitle}"`;
            }
            case ActivityAction.ATTACHMENT_ADDED: {
                const m = metadata as ActivityMetadata[typeof ActivityAction.ATTACHMENT_ADDED];
                return `đã đính kèm file "${m.fileName}"`;
            }
            case ActivityAction.ATTACHMENT_REMOVED: {
                const m = metadata as ActivityMetadata[typeof ActivityAction.ATTACHMENT_REMOVED];
                return `đã xóa đính kèm "${m.fileName}"`;
            }
            default:
                return action;   // fallback: hiển thị raw action
        }
    } catch {
        return action;       // metadata thiếu field → fallback an toàn
    }
}

export const ActivityLogMapper = {
    toResponse(a: ActivityLogWithActor): ActivityLogResponse {
        return {
            id: String(a.id),                  // BigInt → string
            taskId: a.taskId,
            action: a.action as ActivityAction,
            description: renderDescription(a.action, a.metadata as Record<string, unknown>),
            metadata: a.metadata as Record<string, unknown>,
            createdAt: a.createdAt.toISOString(),
            actor: a.actor
                ? {
                    id: a.actor.id,
                    displayName: a.actor.displayName,
                    avatarUrl: a.actor.avatarUrl,
                }
                : null,                          // user bị xóa → actor null
        };
    },
    toResponseList(list: ActivityLogWithActor[]): ActivityLogResponse[] {
        return list.map(ActivityLogMapper.toResponse);
    },
};