export const ActivityAction = {
    TASK_CREATED: 'TASK_CREATED',
    TASK_UPDATED: 'TASK_UPDATED',
    TASK_MOVED: 'TASK_MOVED',
    TASK_COMPLETED: 'TASK_COMPLETED',
    TASK_REOPENED: 'TASK_REOPENED',
    TASK_DELETED: 'TASK_DELETED',
    ASSIGNEE_ADDED: 'ASSIGNEE_ADDED',
    ASSIGNEE_REMOVED: 'ASSIGNEE_REMOVED',
    LABEL_ATTACHED: 'LABEL_ATTACHED',
    LABEL_DETACHED: 'LABEL_DETACHED',
    COMMENT_ADDED: 'COMMENT_ADDED',
    COMMENT_DELETED: 'COMMENT_DELETED',
    SUBTASK_CREATED: 'SUBTASK_CREATED',
    ATTACHMENT_ADDED: 'ATTACHMENT_ADDED',
    ATTACHMENT_REMOVED: 'ATTACHMENT_REMOVED',
} as const;

export type ActivityAction = (typeof ActivityAction)[keyof typeof ActivityAction];

export type ActivityMetadata = {
    [ActivityAction.TASK_CREATED]: { title: string; statusName: string };
    [ActivityAction.TASK_UPDATED]: { fields: string[] };
    [ActivityAction.TASK_MOVED]: {
        fromStatusId: string;
        fromStatusName: string;
        toStatusId: string;
        toStatusName: string;
    };
    [ActivityAction.TASK_COMPLETED]: { statusName: string };
    [ActivityAction.TASK_REOPENED]: { statusName: string };
    [ActivityAction.TASK_DELETED]: { title: string };
    [ActivityAction.ASSIGNEE_ADDED]: { userId: string; displayName: string };
    [ActivityAction.ASSIGNEE_REMOVED]: { userId: string; displayName: string };
    [ActivityAction.LABEL_ATTACHED]: { labelId: string; labelName: string };
    [ActivityAction.LABEL_DETACHED]: { labelId: string; labelName: string };
    [ActivityAction.COMMENT_ADDED]: { commentId: string; preview: string };
    [ActivityAction.COMMENT_DELETED]: { commentId: string };
    [ActivityAction.SUBTASK_CREATED]: { subtaskId: string; subtaskTitle: string };
    [ActivityAction.ATTACHMENT_ADDED]: { attachmentId: string; fileName: string; fileSize: number };
    [ActivityAction.ATTACHMENT_REMOVED]: { attachmentId: string; fileName: string };
};