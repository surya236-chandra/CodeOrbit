import { z } from 'zod';
import { objectIdSchema, safeFilePathSchema } from './workspace.js';

// ======================== TERMINAL (Phase 7.1, C4 & C5) ========================

export const TERMINAL_SESSION_STATUSES = ['active', 'disconnected', 'terminated'] as const;
export type TerminalSessionStatus = (typeof TERMINAL_SESSION_STATUSES)[number];

export const MAX_SHELLS_PER_CONTAINER = 3; // Conflict C4
export const TERMINAL_DISCONNECT_GRACE_SEC = 60; // EC-027
export const TERMINAL_MAX_LIFETIME_MIN = 60; // Conflict C5

export const createTerminalSessionBodySchema = z
  .object({
    projectId: objectIdSchema,
    cols: z.number().int().min(20).max(300).default(80),
    rows: z.number().int().min(5).max(120).default(24)
  })
  .strict();

export const terminalSessionIdParamsSchema = z
  .object({
    sessionId: z
      .string()
      .min(16)
      .max(128)
      .regex(/^[A-Za-z0-9_-]+$/, 'Invalid session id')
  })
  .strict();

export const openTerminalShellBodySchema = z
  .object({
    label: z.string().trim().min(1).max(32).default('shell')
  })
  .strict();

export const execTerminalCommandBodySchema = z
  .object({
    command: z
      .string()
      .trim()
      .min(1, 'Command is required')
      .max(4000, 'Command too long')
      .refine((v) => !v.includes('\0'), 'Command contains disallowed NUL bytes'),
    cwd: z
      .string()
      .trim()
      .min(1)
      .max(256)
      .regex(
        /^\/vercel\/workspace(\/[A-Za-z0-9._/@ -]+)*$/,
        'Working directory must remain inside /vercel/workspace'
      )
      .optional(),
    detached: z.boolean().default(false),
    autoSync: z.boolean().default(false)
  })
  .strict();

export type ExecTerminalCommandBody = z.infer<typeof execTerminalCommandBodySchema>;

export interface TerminalPreviewUrlDto {
  port: number;
  url: string;
}

export interface TerminalSessionDto {
  sessionId: string;
  projectId: string;
  status: TerminalSessionStatus;
  shellCount: number;
  maxShells: number;
  idleTimeoutMin: number;
  maxLifetimeMin: number;
  networkPolicy: 'none' | 'package-registries';
  sandboxMode?: 'firecracker' | 'console';
  cwd?: string;
  previewUrls?: TerminalPreviewUrlDto[];
  lastActiveAt: string;
  expiresAt: string;
  bufferedOutput?: string;
}

export interface TerminalExecResultDto {
  stdout: string;
  stderr: string;
  exitCode: number | null;
  cwd: string;
  durationMs: number;
  truncated: boolean;
  detached: boolean;
  previewUrls: TerminalPreviewUrlDto[];
  synced?: TerminalSyncResultDto | null;
}

export const startDevServerBodySchema = z
  .object({
    port: z.number().int().min(1024).max(65535).optional(),
    forceInstall: z.boolean().default(false)
  })
  .strict();

export type StartDevServerBody = z.infer<typeof startDevServerBodySchema>;

export interface TerminalPortStatusDto {
  port: number;
  url: string;
  listening: boolean;
}

export interface TerminalDevServerResultDto {
  ready: boolean;
  port: number;
  url: string | null;
  installedDeps: boolean;
  command: string;
  logs: string;
  ports: TerminalPortStatusDto[];
  synced?: TerminalSyncResultDto | null;
}

export interface TerminalSyncResultDto {
  createdCount: number;
  updatedCount: number;
  skippedCount: number;
  totalFiles: number;
}

export const PACKAGE_MANAGERS = ['npm', 'pnpm', 'pip'] as const;
export type PackageManagerId = (typeof PACKAGE_MANAGERS)[number];

const SAFE_PACKAGE_SPEC_RE =
  /^(@[a-zA-Z0-9._-]{1,64}\/)?[a-zA-Z0-9][a-zA-Z0-9._-]{0,100}(\[[a-zA-Z0-9,_-]{1,40}\])?((@|==)[a-zA-Z0-9._^~-]{1,40})?$/;

export const safePackageSpecSchema = z
  .string()
  .trim()
  .min(1, 'Package name is required')
  .max(160, 'Package specification too long')
  .refine((v) => !v.includes('..') && SAFE_PACKAGE_SPEC_RE.test(v), {
    message: 'Invalid package name or unsupported shell characters'
  });

export const installTerminalPackagesBodySchema = z
  .object({
    manager: z.enum(PACKAGE_MANAGERS),
    packages: z.array(safePackageSpecSchema).min(1).max(10),
    dev: z.boolean().default(false)
  })
  .strict();

export type InstallTerminalPackagesBody = z.infer<typeof installTerminalPackagesBodySchema>;

export const pushTerminalFilesBodySchema = z
  .object({
    files: z
      .array(
        z
          .object({
            path: safeFilePathSchema,
            content: z
              .string()
              .max(256 * 1024, 'File exceeds 256 KB live-push limit')
              .refine((v) => !v.includes('\0'), 'File contains disallowed NUL bytes')
          })
          .strict()
      )
      .min(1)
      .max(50)
  })
  .strict();

export type PushTerminalFilesBody = z.infer<typeof pushTerminalFilesBodySchema>;

export interface TerminalPushFilesResultDto {
  writtenCount: number;
}

export interface TerminalInstallPackagesResultDto {
  manager: PackageManagerId;
  packages: string[];
  stdout: string;
  stderr: string;
  exitCode: number | null;
  durationMs: number;
  synced: TerminalSyncResultDto | null;
}

export const removeTerminalPackagesBodySchema = z
  .object({
    manager: z.enum(PACKAGE_MANAGERS),
    packages: z.array(safePackageSpecSchema).min(1).max(10)
  })
  .strict();

export type RemoveTerminalPackagesBody = z.infer<typeof removeTerminalPackagesBodySchema>;

// ======================== DECLARATIVE EXTENSIONS (Phase 7.2 / ADR-007) ========================

export const SUPPORTED_EXTENSION_API_VERSIONS = ['1.0'] as const;
export type ExtensionApiVersion = (typeof SUPPORTED_EXTENSION_API_VERSIONS)[number];

export const EXTENSION_PERMISSIONS = [
  'editor.snippets',
  'editor.theme',
  'editor.keybindings',
  'editor.commands',
  'workspace.settings'
] as const;
export type ExtensionPermission = (typeof EXTENSION_PERMISSIONS)[number];

export const MAX_MANIFEST_BYTES = 32 * 1024; // EC-137
export const MAX_MANIFEST_DEPTH = 6; // EC-137

const FORBIDDEN_EXECUTABLE_KEYS = new Set([
  'main',
  'script',
  'scripts',
  'eval',
  'entry',
  'entrypoint',
  'bundle',
  'wasm',
  'worker',
  'code',
  'exec',
  'commandline',
  'postinstall',
  'preinstall'
]);

const HEX_COLOR_RE = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

export const DEFAULT_SAFE_THEME_PALETTE = Object.freeze({
  background: '#0b1020',
  foreground: '#e2e8f0',
  accent: '#38bdf8',
  selection: '#1e3a5f'
});

const extensionSnippetSchema = z
  .object({
    prefix: z.string().trim().min(1).max(40),
    language: z.string().trim().min(1).max(32),
    body: z.string().min(1).max(4000),
    description: z.string().trim().max(200).optional()
  })
  .strict();

const extensionThemeSchema = z
  .object({
    name: z.string().trim().min(1).max(60),
    background: z.string().regex(HEX_COLOR_RE, 'Theme background must be a valid hex color'),
    foreground: z.string().regex(HEX_COLOR_RE, 'Theme foreground must be a valid hex color'),
    accent: z.string().regex(HEX_COLOR_RE, 'Theme accent must be a valid hex color'),
    selection: z.string().regex(HEX_COLOR_RE, 'Theme selection must be a valid hex color')
  })
  .strict();

const extensionCommandSchema = z
  .object({
    id: z
      .string()
      .trim()
      .min(3)
      .max(80)
      .regex(/^[a-z0-9][a-z0-9._-]+$/),
    title: z.string().trim().min(1).max(80),
    insertText: z.string().max(1000).optional()
  })
  .strict();

const extensionKeybindingSchema = z
  .object({
    key: z.string().trim().min(2).max(40),
    commandId: z.string().trim().min(3).max(80)
  })
  .strict();

export const declarativeExtensionManifestSchema = z
  .object({
    apiVersion: z.string().min(1).max(16),
    slug: z
      .string()
      .trim()
      .min(3)
      .max(64)
      .regex(/^[a-z0-9][a-z0-9-]+$/, 'Slug must be lowercase alphanumeric and hyphens'),
    name: z.string().trim().min(2).max(80),
    version: z
      .string()
      .trim()
      .regex(/^\d+\.\d+\.\d+$/, 'Version must follow semver (e.g. 1.0.0)'),
    description: z.string().trim().min(5).max(300),
    permissions: z.array(z.string()).max(10).default([]),
    contributes: z
      .object({
        snippets: z.array(extensionSnippetSchema).max(50).optional(),
        theme: extensionThemeSchema.optional(),
        commands: z.array(extensionCommandSchema).max(30).optional(),
        keybindings: z.array(extensionKeybindingSchema).max(30).optional(),
        settings: z
          .record(z.string().max(64), z.union([z.string().max(128), z.number(), z.boolean()]))
          .optional()
      })
      .strict()
      .default({})
  })
  .strict();

export type DeclarativeExtensionManifest = z.infer<typeof declarativeExtensionManifestSchema> & {
  apiVersion: ExtensionApiVersion;
  permissions: ExtensionPermission[];
};

export const extensionSlugParamsSchema = z
  .object({
    slug: z
      .string()
      .min(3)
      .max(64)
      .regex(/^[a-z0-9][a-z0-9-]+$/)
  })
  .strict();

export const checkExtensionCapabilityBodySchema = z
  .object({
    capability: z.enum(EXTENSION_PERMISSIONS)
  })
  .strict();

export const installExtensionBodySchema = z
  .object({
    priority: z.number().int().min(1).max(100).default(10)
  })
  .strict();

function measureJsonDepth(value: unknown, current = 0): number {
  if (value === null || typeof value !== 'object') return current;
  if (current > MAX_MANIFEST_DEPTH + 1) return current;
  if (Array.isArray(value)) {
    let maxD = current + 1;
    for (const item of value) {
      maxD = Math.max(maxD, measureJsonDepth(item, current + 1));
    }
    return maxD;
  }
  let maxD = current + 1;
  for (const val of Object.values(value as Record<string, unknown>)) {
    maxD = Math.max(maxD, measureJsonDepth(val, current + 1));
  }
  return maxD;
}

function findExecutableKeys(value: unknown, pathPrefix = ''): string[] {
  if (value === null || typeof value !== 'object') return [];
  const hits: string[] = [];
  if (Array.isArray(value)) {
    value.forEach((item, idx) => {
      hits.push(...findExecutableKeys(item, `${pathPrefix}[${idx}]`));
    });
    return hits;
  }
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    const full = pathPrefix ? `${pathPrefix}.${k}` : k;
    if (FORBIDDEN_EXECUTABLE_KEYS.has(k.toLowerCase())) {
      hits.push(full);
    }
    hits.push(...findExecutableKeys(v, full));
  }
  return hits;
}

export type ManifestValidationResult =
  | { ok: true; manifest: DeclarativeExtensionManifest }
  | { ok: false; reason: string; details?: unknown };

/**
 * Strictly validates declarative-only v1 extension manifests (ADR-007 / TC-AH-P7-01):
 * - Enforces <= 32 KB size and <= 6 nesting depth (EC-137)
 * - Blocks ANY executable fields (`main`, `script`, `eval`, `wasm`, `worker`, etc.)
 * - Validates supported `apiVersion` (EC-140)
 * - Validates permission allow-list and checks that every contribution matches declared permissions (EC-038, EC-039)
 * - Validates theme hex colors (EC-088)
 */
export function validateExtensionManifest(raw: unknown): ManifestValidationResult {
  let serialized = '';
  try {
    serialized = JSON.stringify(raw);
  } catch {
    return { ok: false, reason: 'Manifest is not valid JSON' };
  }

  if (new TextEncoder().encode(serialized).byteLength > MAX_MANIFEST_BYTES) {
    return {
      ok: false,
      reason: `Extension manifest exceeds maximum size of ${MAX_MANIFEST_BYTES / 1024} KB (EC-137)`
    };
  }

  if (measureJsonDepth(raw) > MAX_MANIFEST_DEPTH) {
    return {
      ok: false,
      reason: `Extension manifest exceeds maximum nesting depth of ${MAX_MANIFEST_DEPTH} (EC-137)`
    };
  }

  const execHits = findExecutableKeys(raw);
  if (execHits.length > 0) {
    return {
      ok: false,
      reason: `Executable fields are forbidden in declarative v1 extensions (ADR-007): ${execHits.join(', ')}`,
      details: { forbiddenFields: execHits }
    };
  }

  const parsed = declarativeExtensionManifestSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      reason: parsed.error.issues
        .map((i) => `${i.path.join('.') || 'manifest'}: ${i.message}`)
        .join('; '),
      details: parsed.error.issues
    };
  }

  const data = parsed.data;

  // EC-140: Check supported apiVersion range
  if (!(SUPPORTED_EXTENSION_API_VERSIONS as readonly string[]).includes(data.apiVersion)) {
    return {
      ok: false,
      reason: `Unsupported apiVersion "${data.apiVersion}". Supported versions: ${SUPPORTED_EXTENSION_API_VERSIONS.join(', ')} (EC-140)`
    };
  }

  // Allow-list permission check
  const allowedSet = new Set<string>(EXTENSION_PERMISSIONS);
  const unknownPerms = data.permissions.filter((p) => !allowedSet.has(p));
  if (unknownPerms.length > 0) {
    return {
      ok: false,
      reason: `Unknown extension permission(s): ${unknownPerms.join(', ')}`,
      details: { unknownPermissions: unknownPerms }
    };
  }

  const declared = new Set(data.permissions);
  const requiredByContrib: Array<[boolean, ExtensionPermission]> = [
    [Boolean(data.contributes.snippets?.length), 'editor.snippets'],
    [Boolean(data.contributes.theme), 'editor.theme'],
    [Boolean(data.contributes.commands?.length), 'editor.commands'],
    [Boolean(data.contributes.keybindings?.length), 'editor.keybindings'],
    [
      Boolean(data.contributes.settings && Object.keys(data.contributes.settings).length > 0),
      'workspace.settings'
    ]
  ];

  for (const [present, perm] of requiredByContrib) {
    if (present && !declared.has(perm)) {
      return {
        ok: false,
        reason: `Manifest contributes feature requiring undeclared permission "${perm}"`
      };
    }
  }

  return {
    ok: true,
    manifest: {
      ...data,
      apiVersion: data.apiVersion as ExtensionApiVersion,
      permissions: [...new Set(data.permissions)] as ExtensionPermission[]
    }
  };
}

/**
 * Safely validates a contributed theme palette, falling back to default dark palette on invalid input (EC-088).
 */
export function resolveSafeThemePalette(theme: Record<string, unknown> | undefined): {
  palette: { background: string; foreground: string; accent: string; selection: string };
  usedFallback: boolean;
} {
  if (!theme) {
    return { palette: { ...DEFAULT_SAFE_THEME_PALETTE }, usedFallback: true };
  }
  const parsed = extensionThemeSchema.safeParse(theme);
  if (!parsed.success) {
    return { palette: { ...DEFAULT_SAFE_THEME_PALETTE }, usedFallback: true };
  }
  return {
    palette: {
      background: parsed.data.background,
      foreground: parsed.data.foreground,
      accent: parsed.data.accent,
      selection: parsed.data.selection
    },
    usedFallback: false
  };
}

export interface ExtensionConflict {
  kind: 'command' | 'keybinding' | 'snippet';
  identifier: string;
  conflictingExtensionSlug: string;
}

/**
 * Detects duplicate command IDs, keybindings, or snippet prefixes at install time (EC-136).
 */
export function detectExtensionConflicts(
  installed: Array<{ slug: string; manifest: DeclarativeExtensionManifest }>,
  candidate: DeclarativeExtensionManifest
): ExtensionConflict[] {
  const conflicts: ExtensionConflict[] = [];
  const candCommands = new Set((candidate.contributes.commands ?? []).map((c) => c.id));
  const candKeys = new Set(
    (candidate.contributes.keybindings ?? []).map((k) => k.key.toLowerCase())
  );
  const candSnippets = new Set(
    (candidate.contributes.snippets ?? []).map((s) => `${s.language}:${s.prefix}`)
  );

  for (const existing of installed) {
    if (existing.slug === candidate.slug) continue;
    for (const cmd of existing.manifest.contributes.commands ?? []) {
      if (candCommands.has(cmd.id)) {
        conflicts.push({
          kind: 'command',
          identifier: cmd.id,
          conflictingExtensionSlug: existing.slug
        });
      }
    }
    for (const kb of existing.manifest.contributes.keybindings ?? []) {
      if (candKeys.has(kb.key.toLowerCase())) {
        conflicts.push({
          kind: 'keybinding',
          identifier: kb.key,
          conflictingExtensionSlug: existing.slug
        });
      }
    }
    for (const snip of existing.manifest.contributes.snippets ?? []) {
      const key = `${snip.language}:${snip.prefix}`;
      if (candSnippets.has(key)) {
        conflicts.push({
          kind: 'snippet',
          identifier: key,
          conflictingExtensionSlug: existing.slug
        });
      }
    }
  }

  return conflicts;
}

export interface ExtensionCatalogDto {
  id: string;
  slug: string;
  name: string;
  version: string;
  apiVersion: string;
  description: string;
  permissions: ExtensionPermission[];
  status: 'private' | 'pending' | 'approved' | 'rejected' | 'removed';
  manifest: DeclarativeExtensionManifest;
  installed?: {
    enabled: boolean;
    installedVersion: string;
    needsReconsent: boolean;
    disabledReason: string | null;
    priority: number;
  } | null;
}
