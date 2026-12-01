export interface LabelResponse {
    id: string;
    projectId: string;
    name: string;
    color: string;
}

export interface LabelWithUsageResponse extends LabelResponse {
    counts: { tasks: number };
}