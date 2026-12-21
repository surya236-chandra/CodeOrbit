import { z } from 'zod';
import {
  type ExecutionJobStatus,
  MVP_LANGUAGE_IDS,
  type MvpLanguageId
} from '../constants/platform.js';
import type { Verdict } from '../constants/errorCodes.js';
import { objectIdSchema, safeFilePathSchema } from './workspace.js';

export const MAX_STDIN_BYTES = 64 * 1024;

export const executionLanguageSchema = z.enum(MVP_LANGUAGE_IDS);

export const createExecutionBodySchema = z
  .object({
    projectId: objectIdSchema,
    language: executionLanguageSchema,
    entryFile: safeFilePathSchema.optional(),
    stdin: z
      .string()
      .max(MAX_STDIN_BYTES, 'stdin exceeds 64 KB limit')
      .refine((v) => !v.includes('\0'), 'stdin contains disallowed NUL bytes')
      .default('')
  })
  .strict();

export const executionIdParamsSchema = z
  .object({
    executionId: objectIdSchema
  })
  .strict();

export const executionHistoryQuerySchema = z
  .object({
    projectId: objectIdSchema.optional(),
    limit: z.coerce.number().int().min(1).max(50).default(20),
    cursor: objectIdSchema.optional()
  })
  .strict();

export const runnerExecuteRequestSchema = z
  .object({
    jobId: z.string().min(1).max(128),
    language: executionLanguageSchema,
    entryFile: safeFilePathSchema,
    files: z
      .array(
        z
          .object({
            path: safeFilePathSchema,
            content: z.string().refine((c) => !c.includes('\0'), 'Source contains NUL byte')
          })
          .strict()
      )
      .min(1)
      .max(50),
    stdin: z.string().max(MAX_STDIN_BYTES).default(''),
    limits: z
      .object({
        timeoutSec: z.number().int().min(1).max(60),
        memoryMb: z.number().int().min(64).max(2048),
        outputKb: z.number().int().min(1).max(1024),
        pidsLimit: z.number().int().min(16).max(512).default(64),
        cpus: z.number().min(0.25).max(4).default(1)
      })
      .strict()
  })
  .strict();

export interface LanguageLimitsDto {
  timeoutSec: number;
  memoryMb: number;
  outputKb: number;
  pidsLimit: number;
  cpus: number;
}

export interface LanguageRuntimeDto {
  id: MvpLanguageId;
  displayName: string;
  image: string;
  runtimeVersion: string;
  enabled: boolean;
  status: 'available' | 'unavailable';
  verifiedAt: string | null;
  limits: LanguageLimitsDto;
}

export interface ExecutionMetricsDto {
  compileMs: number;
  runMs: number;
  containerStartMs: number;
  memoryKb: number;
}

export interface ExecutionJobDto {
  id: string;
  projectId: string;
  language: MvpLanguageId;
  entryFile: string;
  status: ExecutionJobStatus;
  verdict: Verdict | null;
  stdout: string;
  stderr: string;
  outputTruncated: boolean;
  exitCode: number | null;
  metrics: ExecutionMetricsDto;
  queuedAt: string;
  startedAt: string | null;
  finishedAt: string | null;
}

export interface RunnerExecuteResult {
  jobId: string;
  status: Extract<
    ExecutionJobStatus,
    'succeeded' | 'failed' | 'timeout' | 'memory' | 'cancelled' | 'error'
  >;
  verdict: Verdict;
  stdout: string;
  stderr: string;
  outputTruncated: boolean;
  exitCode: number | null;
  metrics: ExecutionMetricsDto;
}

export type CreateExecutionBody = z.infer<typeof createExecutionBodySchema>;
export type RunnerExecuteRequest = z.infer<typeof runnerExecuteRequestSchema>;
