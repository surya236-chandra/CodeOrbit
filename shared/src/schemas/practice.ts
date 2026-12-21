import { z } from 'zod';
import type { Verdict } from '../constants/errorCodes.js';
import { type MvpLanguageId } from '../constants/platform.js';
import { MAX_STDIN_BYTES, executionLanguageSchema } from './execution.js';
import { objectIdSchema } from './workspace.js';

export const DSA_DIFFICULTIES = ['easy', 'medium', 'hard'] as const;
export type DsaDifficulty = (typeof DSA_DIFFICULTIES)[number];

export const DSA_TOPICS = [
  'basics',
  'arrays',
  'strings',
  'hashing',
  'two-pointers',
  'sliding-window',
  'stack',
  'linked-list',
  'trees',
  'graphs',
  'dp',
  'binary-search',
  'greedy',
  'math',
  'heaps'
] as const;
export type DsaTopic = (typeof DSA_TOPICS)[number];

export const CHECKER_MODES = ['exact', 'float', 'unordered-lines', 'special'] as const;
export type CheckerMode = (typeof CHECKER_MODES)[number];

export const MAX_SUBMISSION_CODE_BYTES = 64 * 1024; // EC-110

const codeByteCheck = (val: string): boolean =>
  new TextEncoder().encode(val).byteLength <= MAX_SUBMISSION_CODE_BYTES;

export const problemSlugParamsSchema = z
  .object({
    slug: z
      .string()
      .min(2)
      .max(100)
      .regex(/^[a-z0-9-]+$/, 'Invalid problem slug')
  })
  .strict();

export const submissionIdParamsSchema = z
  .object({
    submissionId: objectIdSchema
  })
  .strict();

export const problemListQuerySchema = z
  .object({
    topic: z.enum(DSA_TOPICS).optional(),
    difficulty: z.enum(DSA_DIFFICULTIES).optional(),
    status: z.enum(['all', 'solved', 'unsolved']).default('all'),
    search: z.string().max(100).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(50)
  })
  .strict();

export const runPracticeSampleBodySchema = z
  .object({
    language: executionLanguageSchema,
    code: z
      .string()
      .min(1, 'Code cannot be empty')
      .refine((v) => !v.includes('\0'), 'Code contains disallowed NUL bytes')
      .refine(codeByteCheck, 'Submission code exceeds 64 KB limit'),
    customInput: z
      .string()
      .max(MAX_STDIN_BYTES)
      .refine((v) => !v.includes('\0'), 'Input contains disallowed NUL bytes')
      .optional()
  })
  .strict();

export const createSubmissionBodySchema = z
  .object({
    language: executionLanguageSchema,
    code: z
      .string()
      .min(1, 'Code cannot be empty')
      .refine((v) => !v.includes('\0'), 'Code contains disallowed NUL bytes')
      .refine(codeByteCheck, 'Submission code exceeds 64 KB limit'),
    stopOnFirstFail: z.boolean().optional()
  })
  .strict();

export const submissionHistoryQuerySchema = z
  .object({
    problemSlug: z
      .string()
      .min(2)
      .max(100)
      .regex(/^[a-z0-9-]+$/)
      .optional(),
    limit: z.coerce.number().int().min(1).max(50).default(20),
    cursor: objectIdSchema.optional()
  })
  .strict();

export interface ProblemHintDto {
  level: 1 | 2 | 3;
  title: string;
  text: string;
}

export interface SampleTestCaseDto {
  index: number;
  input: string;
  expectedOutput: string;
  explanation?: string;
}

export interface ProblemSummaryDto {
  id: string;
  slug: string;
  title: string;
  topic: DsaTopic;
  difficulty: DsaDifficulty;
  solved: boolean;
  attemptCount: number;
}

export interface ProblemDetailDto {
  id: string;
  slug: string;
  title: string;
  topic: DsaTopic;
  difficulty: DsaDifficulty;
  statement: string;
  constraints: string[];
  starterCode: Record<MvpLanguageId, string>;
  hints: ProblemHintDto[];
  editorial: string;
  license: string;
  sampleTests: SampleTestCaseDto[];
  hiddenTestCount: number;
  timeLimitSec: number;
  memoryLimitMb: number;
  stopOnFirstFailDefault: boolean;
  checkerMode: CheckerMode;
  solved: boolean;
}

/**
 * Per-test result DTO.
 * Security invariant (EC-036): when `hidden === true`, `input`, `expectedOutput`,
 * and `actualOutput` MUST NEVER be populated or serialized.
 */
export interface SubmissionTestResultDto {
  testIndex: number;
  hidden: boolean;
  verdict: Verdict;
  runMs: number;
  input?: string;
  actualOutput?: string;
  expectedOutput?: string;
  stderr?: string;
}

export interface SubmissionDto {
  id: string;
  problemId: string;
  problemSlug: string;
  problemTitle: string;
  language: MvpLanguageId;
  code: string;
  verdict: Verdict;
  passedCount: number;
  totalCount: number;
  failedTestIndex: number | null;
  totalRunMs: number;
  maxMemoryKb: number;
  compileOutput: string;
  results: SubmissionTestResultDto[];
  createdAt: string;
}

export interface SampleRunResultDto {
  verdict: Verdict;
  passedCount: number;
  totalCount: number;
  totalRunMs: number;
  compileOutput: string;
  results: SubmissionTestResultDto[];
}

export interface DailyRecommendationItemDto {
  slug: string;
  title: string;
  topic: DsaTopic;
  difficulty: DsaDifficulty;
  solved: boolean;
  reason: string;
}

export interface PracticeDashboardDto {
  totalProblems: number;
  solvedCount: number;
  attemptedCount: number;
  streakDays: number;
  topicProgress: Array<{ topic: DsaTopic; solved: number; total: number }>;
  difficultyProgress: Record<DsaDifficulty, { solved: number; total: number }>;
  dailyDate: string;
  dailyFour: DailyRecommendationItemDto[];
}

export type RunPracticeSampleBody = z.infer<typeof runPracticeSampleBodySchema>;
export type CreateSubmissionBody = z.infer<typeof createSubmissionBodySchema>;
