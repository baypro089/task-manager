export interface CommentResponse {
    id: string;
    taskId: string;
    content: string;
    createdAt: string;
    updatedAt: string;
    author: {
        id: string;
        displayName: string;
        avatarUrl: string | null;
    };
}