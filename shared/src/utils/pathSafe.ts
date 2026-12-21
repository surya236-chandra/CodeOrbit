/**
 * Central filesystem path validator & ReDoS guard (PROJECT_PLAN.md §12 Phase 2.2, §14 100% coverage target).
 * Enforces EC-004, EC-005, EC-067, EC-068, EC-069, EC-070, EC-081.
 */

export const MAX_PATH_LENGTH = 255;
export const MAX_PATH_DEPTH = 12;

const RESERVED_SEGMENT_NAMES = new Set([
  '.git',
  'node_modules',
  'con',
  'prn',
  'aux',
  'nul',
  'com1',
  'com2',
  'com3',
  'com4',
  'com5',
  'com6',
  'com7',
  'com8',
  'com9',
  'lpt1',
  'lpt2',
  'lpt3',
  'lpt4',
  'lpt5',
  'lpt6',
  'lpt7',
  'lpt8',
  'lpt9'
]);

function hasControlChar(input: string): boolean {
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    if (code <= 31 || code === 127) {
      return true;
    }
  }
  return false;
}

const INVALID_WIN_CHARS_RE = /[<>:"|?*]/;
const DRIVE_PREFIX_RE = /^[a-zA-Z]:/;

export interface PathSafeSuccess {
  ok: true;
  normalized: string;
  folded: string;
}

export interface PathSafeFailure {
  ok: false;
  reason: string;
}

export type PathSafeResult = PathSafeSuccess | PathSafeFailure;

/**
 * Validates and normalizes a workspace-relative POSIX file path.
 */
export function pathSafe(rawPath: string): PathSafeResult {
  if (typeof rawPath !== 'string' || rawPath.length === 0) {
    return { ok: false, reason: 'Path must be a non-empty string' };
  }

  // Reject raw backslashes, NUL bytes, or ASCII control characters (EC-005)
  if (rawPath.includes('\\') || hasControlChar(rawPath)) {
    return { ok: false, reason: 'Path contains disallowed control characters or backslashes' };
  }

  const normalized = rawPath.normalize('NFC');

  if (normalized.length > MAX_PATH_LENGTH) {
    return { ok: false, reason: `Path exceeds maximum length of ${MAX_PATH_LENGTH} characters` };
  }

  if (normalized.startsWith('/') || normalized.endsWith('/') || DRIVE_PREFIX_RE.test(normalized)) {
    return { ok: false, reason: 'Path must be relative and cannot start or end with a slash' };
  }

  const segments = normalized.split('/');
  if (segments.length > MAX_PATH_DEPTH) {
    return { ok: false, reason: `Path exceeds maximum nesting depth of ${MAX_PATH_DEPTH}` };
  }

  for (const segment of segments) {
    if (segment.length === 0 || segment === '.' || segment === '..') {
      return { ok: false, reason: 'Path contains empty or traversal segments' };
    }
    if (segment.startsWith(' ') || segment.endsWith(' ') || segment.endsWith('.')) {
      return {
        ok: false,
        reason: 'Path segments cannot have leading/trailing spaces or trailing dots'
      };
    }
    if (INVALID_WIN_CHARS_RE.test(segment)) {
      return { ok: false, reason: 'Path segment contains disallowed filesystem characters' };
    }

    const lower = segment.toLowerCase();
    const baseName = lower.split('.')[0] ?? lower;
    if (RESERVED_SEGMENT_NAMES.has(lower) || RESERVED_SEGMENT_NAMES.has(baseName)) {
      return { ok: false, reason: `Segment "${segment}" is a reserved name` };
    }
  }

  return {
    ok: true,
    normalized,
    folded: normalized.toLowerCase()
  };
}

/**
 * Checks whether moving a folder from `sourcePrefix` to `targetPrefix` moves it into itself
 * or one of its own descendants (EC-067 -> 400 INVALID_MOVE).
 */
export function isInvalidFolderMove(sourcePrefix: string, targetPrefix: string): boolean {
  const src = sourcePrefix.normalize('NFC').toLowerCase();
  const dst = targetPrefix.normalize('NFC').toLowerCase();
  return dst === src || dst.startsWith(`${src}/`);
}

/**
 * Conservative ReDoS guard for user-supplied regex search patterns (EC-081).
 * Rejects overly long patterns, nested quantifiers, and overlapping alternations with repetition.
 */
export function isSafeRegexPattern(pattern: string): boolean {
  if (pattern.length === 0 || pattern.length > 120) {
    return false;
  }
  // Reject backreferences and lookbehinds
  if (/\\[1-9]|\(\?<[=!]/.test(pattern)) {
    return false;
  }
  // Reject nested quantifiers such as (a+)+, (a*)+, (.+)*, (a{1,5})+
  if (/\([^)]*[+*?][^)]*\)\s*[+*{]/.test(pattern)) {
    return false;
  }
  // Reject adjacent unbounded quantifiers like ++, *+, **, {1,9}+
  if (/[+*]\s*[+*]|\{[^}]*\}\s*[+*]/.test(pattern)) {
    return false;
  }
  // Reject alternation repeated with quantifier like (a|aa)+
  if (/\([^)]*\|[^)]*\)\s*[+*{]/.test(pattern)) {
    return false;
  }
  try {
    new RegExp(pattern, 'i');
    return true;
  } catch {
    return false;
  }
}
