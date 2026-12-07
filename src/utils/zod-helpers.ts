import { z } from 'zod';

/**
 * Chuyển string query param "true"/"false" → boolean thực sự.
 * KHÔNG dùng z.coerce.boolean() vì Boolean("false") === true.
 */
export const booleanFromQuery = () =>
  z
    .enum(['true', 'false'])
    .transform((v) => v === 'true');

/**
 * Optional version — không truyền thì trả undefined.
 */
export const booleanFromQueryOptional = () =>
  z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true'));

/**
 * Có default — không truyền thì dùng default.
 */
export const booleanFromQueryDefault = (defaultValue: boolean) =>
  z
    .enum(['true', 'false'])
    .default(defaultValue ? 'true' : 'false')
    .transform((v) => v === 'true');