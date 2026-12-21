import { z } from 'zod';
import { MVP_LANGUAGE_IDS, type MvpLanguageId, type Role } from '../constants/platform.js';
import { objectIdSchema } from './workspace.js';

export const ACCOUNT_DELETION_GRACE_DAYS = 7;

export const USER_STATUSES = ['active', 'suspended', 'deleted'] as const;
export type UserAccountStatus = (typeof USER_STATUSES)[number];

// --- Phase 8.1 Admin Schemas ---

export const adminListUsersQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).max(1000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(25),
    status: z.enum(USER_STATUSES).optional(),
    search: z.string().trim().max(100).optional()
  })
  .strict();

export const adminUserIdParamsSchema = z
  .object({
    userId: objectIdSchema
  })
  .strict();

export const adminSuspendUserBodySchema = z
  .object({
    reason: z.string().trim().min(3, 'Suspension reason is required').max(300)
  })
  .strict();

export const adminUpdateUserRoleBodySchema = z
  .object({
    role: z.enum(['user', 'admin'])
  })
  .strict();

export const adminLanguageIdParamsSchema = z
  .object({
    languageId: z.enum(MVP_LANGUAGE_IDS)
  })
  .strict();

export const adminToggleLanguageBodySchema = z
  .object({
    enabled: z.boolean()
  })
  .strict();

export const adminModerateExtensionBodySchema = z
  .object({
    reason: z.string().trim().min(3, 'Moderation reason is required').max(300)
  })
  .strict();

export const adminAuditLogsQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).max(1000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(30),
    action: z.string().trim().max(80).optional()
  })
  .strict();

// --- Phase 8.2 User Account Lifecycle Schemas ---

export const updateUserProfileBodySchema = z
  .object({
    name: z.string().trim().min(2).max(80).optional(),
    timezone: z.string().trim().min(1).max(80).optional()
  })
  .strict()
  .refine((v) => v.name !== undefined || v.timezone !== undefined, {
    message: 'Provide at least one profile field to update'
  });

export const updateUserSettingsBodySchema = z
  .object({
    theme: z.enum(['dark', 'light']).optional(),
    aiConsent: z.boolean().optional(),
    editorPreferences: z
      .object({
        fontSize: z.number().int().min(10).max(28).optional(),
        tabSize: z.number().int().min(2).max(8).optional(),
        wordWrap: z.enum(['on', 'off']).optional(),
        minimap: z.boolean().optional()
      })
      .strict()
      .optional()
  })
  .strict();

export const requestAccountDeleteBodySchema = z
  .object({
    confirmEmail: z.string().trim().email(),
    reason: z.string().trim().max(300).optional()
  })
  .strict();

// --- DTOs ---

export interface AdminUserDto {
  id: string;
  name: string;
  email: string;
  role: Role;
  status: UserAccountStatus;
  emailVerified: boolean;
  timezone: string;
  deletedAt: string | null;
  createdAt: string;
}

export interface AdminQueueOverviewDto {
  queued: number;
  running: number;
  failedLast24h: number;
  totalLast24h: number;
  activeTerminalSessions: number;
}

export interface AdminAuditLogDto {
  id: string;
  actorId: string | null;
  action: string;
  resourceId: string | null;
  ip: string;
  timestamp: string;
  meta: Record<string, unknown>;
}

export interface UserSettingsDto {
  theme: 'dark' | 'light';
  aiConsent: boolean;
  editorPreferences: {
    fontSize: number;
    tabSize: number;
    wordWrap: 'on' | 'off';
    minimap: boolean;
  };
}

export interface AccountDeletionStatusDto {
  status: UserAccountStatus;
  deletedAt: string | null;
  scheduledPurgeAt: string | null;
  graceDays: number;
}

export interface UserDataExportDto {
  exportedAt: string;
  user: {
    id: string;
    name: string;
    email: string;
    role: Role;
    timezone: string;
    emailVerified: boolean;
    createdAt: string;
  };
  settings: UserSettingsDto | null;
  projects: Array<{
    id: string;
    name: string;
    language: string;
    template: string;
    createdAt: string;
    files: Array<{
      path: string;
      content: string;
      version: number;
      size: number;
    }>;
  }>;
  submissionsCount: number;
  goalsCount: number;
  bookmarksCount: number;
}

export interface PurgeCascadeResultDto {
  userId: string;
  deletedSessions: number;
  deletedExecutions: number;
  deletedSubmissions: number;
  deletedAiRecords: number;
  deletedFilesAndProjects: number;
  deletedGitHubRecords: number;
  deletedTerminalSessions: number;
  deletedExtensions: number;
  deletedGoalsAndActivity: number;
  deletedBookmarks: number;
  anonymizedAuditLogs: number;
  userDeleted: boolean;
}

export type AdminListUsersQuery = z.infer<typeof adminListUsersQuerySchema>;
export type AdminSuspendUserBody = z.infer<typeof adminSuspendUserBodySchema>;
export type AdminUpdateUserRoleBody = z.infer<typeof adminUpdateUserRoleBodySchema>;
export type AdminToggleLanguageBody = z.infer<typeof adminToggleLanguageBodySchema>;
export type AdminModerateExtensionBody = z.infer<typeof adminModerateExtensionBodySchema>;
export type AdminAuditLogsQuery = z.infer<typeof adminAuditLogsQuerySchema>;
export type UpdateUserProfileBody = z.infer<typeof updateUserProfileBodySchema>;
export type UpdateUserSettingsBody = z.infer<typeof updateUserSettingsBodySchema>;
export type RequestAccountDeleteBody = z.infer<typeof requestAccountDeleteBodySchema>;
export type AdminLanguageId = MvpLanguageId;
