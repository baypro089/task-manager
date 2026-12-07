import type { WorkspaceMember, Project, Task, Comment, Attachment } from '@/generated/prisma/client.js';

declare global {
  namespace Express {
    interface Request {
      user?: {
        id: string,
        jti: string,
        exp: number,
      };
      workspaceMember?: WorkspaceMember;
      project?: Project;
      task?: Task;
      comment?: Comment;
      attachment?: Attachment;
    }
  }
}
export { };