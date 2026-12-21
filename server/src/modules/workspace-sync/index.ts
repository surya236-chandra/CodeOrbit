import { pathSafe } from '@codeorbit/shared';

export interface SyncFileEntry {
  path: string;
  content: string;
}

export interface ImportFilterReport {
  accepted: SyncFileEntry[];
  skipped: Array<{ path: string; reason: string }>;
  warnings: string[];
}

export interface FileDiffSummary {
  added: SyncFileEntry[];
  modified: SyncFileEntry[];
  deleted: string[];
  hasChanges: boolean;
}

const LFS_POINTER_HEADER = 'version https://git-lfs.github.com/spec/v1';

/**
 * Parses basic `.gitignore` rules into matchers (EC-117).
 */
export function compileGitignoreRules(
  gitignoreContent: string
): Array<(filePath: string) => boolean> {
  const matchers: Array<(filePath: string) => boolean> = [];
  for (const rawLine of gitignoreContent.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#') || line.startsWith('!')) continue;
    const normalized = line.replace(/^\/+/, '');
    if (normalized.endsWith('/')) {
      const dirPrefix = normalized;
      matchers.push((p) => p.startsWith(dirPrefix) || p.includes(`/${dirPrefix}`));
    } else if (normalized.startsWith('*.')) {
      const ext = normalized.slice(1).toLowerCase();
      matchers.push((p) => p.toLowerCase().endsWith(ext));
    } else {
      matchers.push(
        (p) => p === normalized || p.endsWith(`/${normalized}`) || p.startsWith(`${normalized}/`)
      );
    }
  }
  return matchers;
}

export function findGitignoredFiles(files: SyncFileEntry[]): string[] {
  const ignoreFile = files.find((f) => f.path === '.gitignore');
  if (!ignoreFile) return [];
  const matchers = compileGitignoreRules(ignoreFile.content);
  if (matchers.length === 0) return [];
  return files
    .filter((f) => f.path !== '.gitignore' && matchers.some((m) => m(f.path)))
    .map((f) => f.path);
}

/**
 * Filters repository files during import per ADR-006 & EC-116 / EC-117 / EC-125:
 * - Rejects unsafe paths (`pathSafe`)
 * - Skips binary/NUL files and files exceeding `maxFileKb`
 * - Detects `.gitmodules` (submodules) and Git LFS pointers
 * - Respects `.gitignore` rules when present
 */
export function filterImportableRepoFiles(
  rawFiles: Array<{ path: string; content: string; isBinary?: boolean; sizeBytes?: number }>,
  maxFileKb: number
): ImportFilterReport {
  const maxBytes = maxFileKb * 1024;
  const accepted: SyncFileEntry[] = [];
  const skipped: Array<{ path: string; reason: string }> = [];
  const warnings: string[] = [];

  const gitignore = rawFiles.find((f) => f.path === '.gitignore');
  const ignoreMatchers = gitignore ? compileGitignoreRules(gitignore.content) : [];

  for (const item of rawFiles) {
    if (item.path === '.gitmodules') {
      warnings.push('Git submodules (.gitmodules) are unsupported and were skipped (EC-125).');
      skipped.push({ path: item.path, reason: 'Submodules unsupported' });
      continue;
    }

    const safe = pathSafe(item.path);
    if (!safe.ok) {
      skipped.push({ path: item.path, reason: safe.reason });
      continue;
    }

    if (
      safe.normalized !== '.gitignore' &&
      ignoreMatchers.some((match) => match(safe.normalized))
    ) {
      skipped.push({ path: safe.normalized, reason: 'Excluded by .gitignore' });
      continue;
    }

    if (item.isBinary || item.content.includes('\0')) {
      skipped.push({ path: safe.normalized, reason: 'Binary file skipped (EC-116)' });
      continue;
    }

    if (item.content.startsWith(LFS_POINTER_HEADER)) {
      warnings.push(`Git LFS pointer detected at "${safe.normalized}" and skipped (EC-125).`);
      skipped.push({ path: safe.normalized, reason: 'Git LFS pointer unsupported' });
      continue;
    }

    const byteLen = item.sizeBytes ?? Buffer.byteLength(item.content, 'utf8');
    if (byteLen > maxBytes) {
      skipped.push({
        path: safe.normalized,
        reason: `Exceeds ${maxFileKb} KB file size limit (EC-116)`
      });
      continue;
    }

    accepted.push({ path: safe.normalized, content: item.content });
  }

  return { accepted, skipped, warnings };
}

/**
 * Computes deterministic file-level diff between remote/base snapshot and current workspace files.
 */
export function computeWorkspaceDiff(
  baseFiles: SyncFileEntry[],
  currentFiles: SyncFileEntry[]
): FileDiffSummary {
  const baseMap = new Map(baseFiles.map((f) => [f.path, f.content]));
  const currentMap = new Map(currentFiles.map((f) => [f.path, f.content]));

  const added: SyncFileEntry[] = [];
  const modified: SyncFileEntry[] = [];
  const deleted: string[] = [];

  for (const [p, content] of currentMap.entries()) {
    if (!baseMap.has(p)) {
      added.push({ path: p, content });
    } else if (baseMap.get(p) !== content) {
      modified.push({ path: p, content });
    }
  }

  for (const p of baseMap.keys()) {
    if (!currentMap.has(p)) {
      deleted.push(p);
    }
  }

  return {
    added,
    modified,
    deleted,
    hasChanges: added.length > 0 || modified.length > 0 || deleted.length > 0
  };
}
