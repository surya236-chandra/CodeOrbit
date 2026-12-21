import { z } from 'zod';
import { ERROR_CODES, FEATURE_FLAG_KEYS } from '../constants/index.js';

export const apiErrorPayloadSchema = z
  .object({
    code: z.enum(ERROR_CODES as [string, ...string[]]),
    message: z.string().min(1),
    details: z.unknown().optional()
  })
  .strict();

export function createApiEnvelopeSchema<T extends z.ZodType>(dataSchema: T) {
  return z
    .object({
      success: z.boolean(),
      data: dataSchema.nullable(),
      error: apiErrorPayloadSchema.nullable(),
      requestId: z.string().min(1)
    })
    .strict();
}

export const featureFlagsSchema = z
  .object({
    [FEATURE_FLAG_KEYS[0]]: z.boolean(),
    [FEATURE_FLAG_KEYS[1]]: z.boolean(),
    [FEATURE_FLAG_KEYS[2]]: z.boolean(),
    [FEATURE_FLAG_KEYS[3]]: z.boolean(),
    [FEATURE_FLAG_KEYS[4]]: z.boolean(),
    [FEATURE_FLAG_KEYS[5]]: z.boolean()
  })
  .strict();

export const cursorPaginationQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(100).default(20),
    cursor: z.string().trim().min(1).max(256).optional()
  })
  .strict();

export type ApiErrorPayload = z.infer<typeof apiErrorPayloadSchema>;
export type CursorPaginationQuery = z.infer<typeof cursorPaginationQuerySchema>;
