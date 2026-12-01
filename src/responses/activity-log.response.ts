import type { ActivityAction } from '@/constants/activity-action.constant.js';

export interface ActivityLogResponse {
    id: string;                        // BigInt → string (JSON không có BigInt)
    taskId: string;
    action: ActivityAction;
    description: string;               // pre-rendered, FE chỉ cần render
    metadata: Record<string, unknown>; // raw, cho FE custom render nếu cần
    createdAt: string;
    actor: {
        id: string;
        displayName: string;
        avatarUrl: string | null;
    } | null;                          // null nếu user đã bị xóa
}