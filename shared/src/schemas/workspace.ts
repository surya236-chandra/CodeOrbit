import { z } from 'zod';
import { pathSafe } from '../utils/pathSafe.js';

export const PROJECT_LANGUAGES = [
  'javascript',
  'typescript',
  'python',
  'java',
  'cpp',
  'html'
] as const;

export type ProjectLanguage = (typeof PROJECT_LANGUAGES)[number];

export const TEMPLATE_CATEGORIES = [
  'frontend',
  'backend',
  'fullstack',
  'languages',
  'web'
] as const;

export type TemplateCategory = (typeof TEMPLATE_CATEGORIES)[number];

export const TEMPLATE_IDS = [
  'react-vite',
  'react-ts',
  'nextjs-starter',
  'vue-vite',
  'svelte-vite',
  'tailwind-html',
  'express-api',
  'node-ts-api',
  'python-fastapi',
  'python-flask',
  'mern-starter',
  'blank-js',
  'node-starter',
  'python-starter',
  'java-starter',
  'cpp-starter',
  'web-html-css-js'
] as const;

export type TemplateId = (typeof TEMPLATE_IDS)[number];

export const objectIdSchema = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid identifier');

export const safeFilePathSchema = z.string().superRefine((val, ctx) => {
  const res = pathSafe(val);
  if (!res.ok) {
    ctx.addIssue({
      code: 'custom',
      message: res.reason
    });
  }
});

export const createProjectBodySchema = z
  .object({
    name: z.string().trim().min(1, 'Project name is required').max(80, 'Project name too long'),
    language: z.enum(PROJECT_LANGUAGES).default('javascript'),
    template: z.enum(TEMPLATE_IDS).default('blank-js'),
    visibility: z.enum(['private', 'public']).default('private')
  })
  .strict();

export const updateProjectBodySchema = z
  .object({
    name: z.string().trim().min(1).max(80).optional(),
    visibility: z.enum(['private', 'public']).optional(),
    archived: z.boolean().optional()
  })
  .strict()
  .refine((val) => Object.keys(val).length > 0, 'At least one field must be provided');

export const projectIdParamsSchema = z
  .object({
    projectId: objectIdSchema
  })
  .strict();

export const fileIdParamsSchema = z
  .object({
    projectId: objectIdSchema,
    fileId: objectIdSchema
  })
  .strict();

export const createFileBodySchema = z
  .object({
    path: safeFilePathSchema,
    content: z.string().default('')
  })
  .strict();

export const updateFileBodySchema = z
  .object({
    content: z.string(),
    baseVersion: z.number().int().min(1, 'baseVersion must be a positive integer')
  })
  .strict();

export const renameFileBodySchema = z
  .object({
    newPath: safeFilePathSchema
  })
  .strict();

export const renameFolderBodySchema = z
  .object({
    oldPrefix: safeFilePathSchema,
    newPrefix: safeFilePathSchema
  })
  .strict();

export const restoreFileBodySchema = z
  .object({
    revisionId: objectIdSchema.optional()
  })
  .strict();

export const projectSearchQuerySchema = z
  .object({
    q: z.string().min(1, 'Search query is required').max(120),
    isRegex: z
      .enum(['true', 'false'])
      .optional()
      .transform((v) => v === 'true')
  })
  .strict();

export interface ProjectSummary {
  id: string;
  name: string;
  language: ProjectLanguage;
  visibility: 'private' | 'public';
  template: TemplateId;
  templateVersion: number;
  archivedAt: string | null;
  storageBytes: number;
  createdAt: string;
  updatedAt: string;
}

export interface FileRecord {
  id: string;
  projectId: string;
  path: string;
  content: string;
  version: number;
  size: number;
  updatedAt: string;
}

export interface FileRevisionRecord {
  id: string;
  fileId: string;
  version: number;
  size: number;
  content: string;
  createdAt: string;
}

export interface ProjectTemplateSummary {
  id: TemplateId;
  name: string;
  language: ProjectLanguage;
  category: TemplateCategory;
  runtime: 'browser' | 'sandbox';
  popular: boolean;
  badge: string;
  tags: string[];
  defaultPort?: number;
  installCommand?: string;
  devCommand?: string;
  description: string;
  templateVersion: number;
  fileCount: number;
}

export interface SearchMatch {
  fileId: string;
  path: string;
  line: number;
  preview: string;
}

export type CreateProjectBody = z.infer<typeof createProjectBodySchema>;
export type UpdateProjectBody = z.infer<typeof updateProjectBodySchema>;
export type CreateFileBody = z.infer<typeof createFileBodySchema>;
export type UpdateFileBody = z.infer<typeof updateFileBodySchema>;
export type RenameFileBody = z.infer<typeof renameFileBodySchema>;
export type RenameFolderBody = z.infer<typeof renameFolderBodySchema>;
