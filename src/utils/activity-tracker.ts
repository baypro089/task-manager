import { activityLogService } from '@/services/activity-log.service.js';
import type { ActivityAction, ActivityMetadata } from '@/constants/activity-action.constant.js';

/**
 * Ghi activity log theo kiểu "best-effort".
 * - Lỗi ghi log KHÔNG được throw ra ngoài (business operation đã thành công).
 * - Lỗi được log ra console.
 */
export async function trackActivity<A extends ActivityAction>(input: {
    taskId: string;
    actorId: string | null;
    action: A;
    metadata: ActivityMetadata[A];
}): Promise<void> {
    try {
        await activityLogService.log(input);
    } catch (err) {
        console.error(`Failed to track activity [${input.action}] for task ${input.taskId}:`, err);
    }
}