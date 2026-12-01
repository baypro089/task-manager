import { z } from 'zod';
import { ActivityAction } from '@/constants/activity-action.constant.js';

const actionValues = Object.values(ActivityAction) as [string, ...string[]];

export const queryActivitySchema = z.object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(30),
    action: z.enum(actionValues).optional(),
});

export type QueryActivityDto = z.infer<typeof queryActivitySchema>;