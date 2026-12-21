import { z } from 'zod';
import { objectIdSchema, safeFilePathSchema } from './workspace.js';

export const GOAL_TYPES = [
  'daily_minutes',
  'weekly_minutes',
  'daily_problems',
  'weekly_problems'
] as const;
export type GoalType = (typeof GOAL_TYPES)[number];

export const GOAL_PERIODS = ['daily', 'weekly'] as const;
export type GoalPeriod = (typeof GOAL_PERIODS)[number];

export const AI_ACTIONS = [
  'chat',
  'explain',
  'fix',
  'optimize',
  'tests',
  'review',
  'dsa-hint'
] as const;
export type AiAction = (typeof AI_ACTIONS)[number];

export const AI_PROVIDERS = ['ollama', 'byo'] as const;
export type AiProviderKind = (typeof AI_PROVIDERS)[number];

export const AI_PROFILES = ['gemini', 'groq', 'user-byo', 'ollama'] as const;
export type AiProfileId = (typeof AI_PROFILES)[number];

export const createGoalBodySchema = z
  .object({
    goalType: z.enum(GOAL_TYPES),
    target: z.number().int().min(1).max(10000),
    period: z.enum(GOAL_PERIODS).optional(),
    timezone: z.string().min(1).max(80).default('UTC')
  })
  .strict();

export const updateGoalBodySchema = z
  .object({
    target: z.number().int().min(1).max(10000).optional(),
    timezone: z.string().min(1).max(80).optional(),
    archived: z.boolean().optional()
  })
  .strict();

export const goalIdParamsSchema = z
  .object({
    goalId: objectIdSchema
  })
  .strict();

export const recordHeartbeatBodySchema = z
  .object({
    windowKey: z.string().trim().min(4).max(120),
    durationSec: z.number().int().min(1).max(3600),
    type: z.enum(['coding', 'practice', 'reading']).default('coding'),
    language: z.string().trim().min(1).max(40).default('javascript'),
    projectId: objectIdSchema.optional(),
    clientTimestamp: z.string().datetime().optional(),
    timezone: z.string().min(1).max(80).default('UTC')
  })
  .strict();

export const aiChatRequestBodySchema = z
  .object({
    conversationId: objectIdSchema.optional(),
    projectId: objectIdSchema.optional(),
    action: z.enum(AI_ACTIONS).default('chat'),
    prompt: z.string().trim().min(1, 'Prompt cannot be empty').max(4000),
    provider: z.enum(AI_PROVIDERS).optional(),
    profileId: z.enum(AI_PROFILES).optional(),
    model: z.string().trim().min(1).max(100).optional(),
    selectedCode: z.string().max(16_000).optional(),
    activeFile: z
      .object({
        path: safeFilePathSchema,
        content: z.string().max(64_000),
        version: z.number().int().min(1).optional()
      })
      .strict()
      .optional(),
    openFiles: z
      .array(
        z
          .object({
            path: safeFilePathSchema,
            content: z.string().max(32_000)
          })
          .strict()
      )
      .max(6)
      .default([]),
    approveSensitiveFiles: z.boolean().default(false),
    problemSlug: z
      .string()
      .min(2)
      .max(100)
      .regex(/^[a-z0-9-]+$/)
      .optional(),
    dsaHintLevel: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional()
  })
  .strict();

export const aiByoKeyBodySchema = z
  .object({
    apiKey: z.string().trim().min(10, 'API key is too short').max(256),
    baseUrl: z
      .string()
      .url()
      .refine((u) => /^https?:\/\//i.test(u), 'Base URL must use http or https')
      .default('https://api.openai.com/v1'),
    defaultModel: z.string().trim().min(1).max(100).default('gpt-4o-mini')
  })
  .strict();

export const aiValidateProposalBodySchema = z
  .object({
    projectId: objectIdSchema,
    edits: z
      .array(
        z
          .object({
            path: safeFilePathSchema,
            baseVersion: z.number().int().min(1),
            proposedContent: z.string().max(256 * 1024)
          })
          .strict()
      )
      .min(1)
      .max(10)
  })
  .strict();

export interface GoalDto {
  id: string;
  goalType: GoalType;
  target: number;
  period: GoalPeriod;
  timezone: string;
  version: number;
  effectiveFromDate: string;
  archivedAt: string | null;
  currentProgress: number;
  completed: boolean;
}

export interface DailyStatDto {
  localDate: string;
  codingSeconds: number;
  problemsSolved: number;
  goalsMet: number;
}

export interface AnalyticsSummaryDto {
  timezone: string;
  todayLocalDate: string;
  currentStreak: number;
  longestStreak: number;
  weeklyCodingMinutes: number;
  weeklyActiveDays: number;
  weeklyProblemsSolved: number;
  topLanguages: Array<{ language: string; minutes: number }>;
  heatmap: DailyStatDto[];
  goals: GoalDto[];
  starterSuggestions: Array<{
    goalType: GoalType;
    target: number;
    period: GoalPeriod;
    label: string;
  }>;
}

export interface AiContextSummaryDto {
  includedFiles: string[];
  includedSelection: boolean;
  truncated: boolean;
  totalChars: number;
}

export interface AiChatMessageDto {
  role: 'user' | 'assistant';
  content: string;
  action?: AiAction;
  status: 'completed' | 'cancelled' | 'error';
  containsTerminalCommand?: boolean;
  createdAt: string;
}

export interface AiChatResponseDto {
  conversationId: string;
  provider: AiProviderKind;
  model: string;
  reply: AiChatMessageDto;
  contextSummary: AiContextSummaryDto;
  redactedSecretCount: number;
  remainingDailyQuota: number;
}

export interface AiAvailableProfileDto {
  id: AiProfileId;
  label: string;
  model: string;
  provider: AiProviderKind;
}

export interface AiHealthDto {
  featureEnabled: boolean;
  defaultProvider: AiProviderKind;
  ollamaReachable: boolean;
  ollamaModels: string[];
  setupInstructions: string | null;
  byoConfigured: boolean;
  availableModels?: AiAvailableProfileDto[];
}

export type CreateGoalBody = z.infer<typeof createGoalBodySchema>;
export type UpdateGoalBody = z.infer<typeof updateGoalBodySchema>;
export type RecordHeartbeatBody = z.infer<typeof recordHeartbeatBodySchema>;
export type AiChatRequestBody = z.infer<typeof aiChatRequestBodySchema>;
export type AiByoKeyBody = z.infer<typeof aiByoKeyBodySchema>;
export type AiValidateProposalBody = z.infer<typeof aiValidateProposalBodySchema>;
