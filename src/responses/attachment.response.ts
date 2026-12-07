export interface AttachmentResponse {
    id: string;
    taskId: string;
    fileName: string;
    fileSize: number;
    mimeType: string;
    downloadUrl: string;
    createdAt: string;
    uploadedBy: {
        id: string;
        displayName: string;
    } | null;
}
