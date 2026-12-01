export interface TaskAssigneeResponse {
    userId: string;
    assignedAt: string;
    user: {
        id: string;
        email: string;
        displayName: string;
        avatarUrl: string | null;
    };
}