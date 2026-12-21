import { z } from 'zod';
import { objectIdSchema } from './workspace.js';

export const githubCallbackBodySchema = z
  .object({
    code: z.string().min(1).max(512),
    state: z.string().min(16).max(256)
  })
  .strict();

export const githubImportBodySchema = z
  .object({
    owner: z
      .string()
      .min(1)
      .max(100)
      .regex(/^[A-Za-z0-9_.-]+$/),
    repo: z
      .string()
      .min(1)
      .max(100)
      .regex(/^[A-Za-z0-9_.-]+$/),
    branch: z.string().min(1).max(120).optional(),
    projectName: z.string().trim().min(1).max(80).optional()
  })
  .strict();

export const githubCommitPushBodySchema = z
  .object({
    owner: z
      .string()
      .min(1)
      .max(100)
      .regex(/^[A-Za-z0-9_.-]+$/),
    repo: z
      .string()
      .min(1)
      .max(100)
      .regex(/^[A-Za-z0-9_.-]+$/),
    branch: z.string().min(1).max(120).optional(),
    commitMessage: z.string().trim().min(1, 'Commit message cannot be empty').max(200),
    confirmPush: z.boolean(),
    acknowledgeSecrets: z.boolean().default(false)
  })
  .strict();

export const docsQuerySchema = z
  .object({
    q: z.string().max(100).optional(),
    language: z.string().max(40).optional(),
    fileName: z.string().max(120).optional()
  })
  .strict();

export const createBookmarkBodySchema = z
  .object({
    docKey: z.string().trim().min(1).max(100),
    title: z.string().trim().min(1).max(160),
    url: z
      .string()
      .url()
      .refine((u) => /^https?:\/\//i.test(u), 'Bookmark URL must use http or https')
  })
  .strict();

export const bookmarkIdParamsSchema = z
  .object({
    bookmarkId: objectIdSchema
  })
  .strict();

export interface GitConnectionDto {
  connected: boolean;
  username: string | null;
  email: string | null;
  scopes: string[];
  status: 'connected' | 'needs_reauth' | 'disconnected';
  updatedAt: string | null;
}

export interface GitHubRepoSummaryDto {
  id: number;
  owner: string;
  name: string;
  fullName: string;
  private: boolean;
  defaultBranch: string;
  sizeKb: number;
  description: string | null;
  htmlUrl: string;
}

export interface DocCatalogEntryDto {
  docKey: string;
  title: string;
  url: string;
  language: string;
  category: string;
  summary: string;
  tags: string[];
  bookmarked?: boolean;
}

export interface BookmarkDto {
  id: string;
  docKey: string;
  title: string;
  url: string;
  createdAt: string;
}

export interface PreviewTokenDto {
  token: string;
  previewUrl: string;
  previewOrigin: string;
  expiresAt: string;
}

export type GitHubCallbackBody = z.infer<typeof githubCallbackBodySchema>;
export type GitHubImportBody = z.infer<typeof githubImportBodySchema>;
export type GitHubCommitPushBody = z.infer<typeof githubCommitPushBodySchema>;
export type CreateBookmarkBody = z.infer<typeof createBookmarkBodySchema>;
