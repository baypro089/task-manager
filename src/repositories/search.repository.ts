import { Prisma, type TaskPriority } from '@/generated/prisma/client.js';
import { prisma } from '@/configuration/prisma.js';
import type {
    ISearchRepository,
    SearchTaskRaw,
} from '@/repositories/interfaces/search.interface.repository.js';

export class SearchRepository implements ISearchRepository {
    async findAccessibleProjectIds(userId: string): Promise<string[]> {
        const projects = await prisma.project.findMany({
            where: {
                workspace: {
                    members: { some: { userId } },
                },
            },
            select: { id: true },
        });
        return projects.map((project) => project.id);
    }

    async searchTasks(options: {
        query: string;
        projectIds: string[];
        priority?: TaskPriority;
        skip: number;
        take: number;
    }): Promise<{ items: SearchTaskRaw[]; total: number }> {
        if (options.projectIds.length === 0) {
            return { items: [], total: 0 };
        }

        const priorityFilter = options.priority
            ? Prisma.sql`AND t.priority = ${options.priority}::"TaskPriority"`
            : Prisma.empty;

        const items = await prisma.$queryRaw<SearchTaskRaw[]>(Prisma.sql`
            SELECT
                t.id,
                t.project_id AS "projectId",
                t.status_id AS "statusId",
                t.title,
                t.priority,
                t.due_date AS "dueDate",
                t.position,
                ts_rank(t.search_vector, search.query) AS rank,
                (SELECT count(*)::int FROM tasks st
                 WHERE st.parent_id = t.id AND st.deleted_at IS NULL) AS subtasks,
                (SELECT count(*)::int FROM task_assignees ta
                 WHERE ta.task_id = t.id) AS assignees,
                (SELECT count(*)::int FROM comments c
                 WHERE c.task_id = t.id) AS comments
            FROM tasks t
            CROSS JOIN plainto_tsquery('simple', ${options.query}) AS search(query)
            WHERE t.search_vector @@ search.query
              AND t.project_id = ANY(${options.projectIds}::uuid[])
              AND t.deleted_at IS NULL
              AND t.parent_id IS NULL
              ${priorityFilter}
            ORDER BY rank DESC, t.created_at DESC
            LIMIT ${options.take} OFFSET ${options.skip}
        `);

        const countRows = await prisma.$queryRaw<Array<{ total: bigint }>>(Prisma.sql`
            SELECT count(*)::bigint AS total
            FROM tasks t
            CROSS JOIN plainto_tsquery('simple', ${options.query}) AS search(query)
            WHERE t.search_vector @@ search.query
              AND t.project_id = ANY(${options.projectIds}::uuid[])
              AND t.deleted_at IS NULL
              AND t.parent_id IS NULL
              ${priorityFilter}
        `);

        return {
            items,
            total: Number(countRows[0]?.total ?? 0),
        };
    }
}
