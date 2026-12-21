/**
 * Single source of truth for all CodeOrbit HTTP error codes and execution verdicts.
 * Source: PROJECT_PLAN.md §22 (34 HTTP Error Codes + 8 Verdicts).
 * Never return raw exceptions or invent ad-hoc error strings.
 */

export const ERROR_CATALOGUE = {
  VALIDATION_FAILED: { httpStatus: 400, defaultMessage: 'Request validation failed' },
  INVALID_PATH: { httpStatus: 400, defaultMessage: 'Invalid or unsafe file path' },
  INVALID_MOVE: { httpStatus: 400, defaultMessage: 'Invalid move target' },
  UNSUPPORTED_FILE_TYPE: { httpStatus: 415, defaultMessage: 'Binary or unsupported file type' },
  UNAUTHENTICATED: { httpStatus: 401, defaultMessage: 'Authentication required' },
  TOKEN_REUSED: { httpStatus: 401, defaultMessage: 'Session revoked due to token reuse' },
  FORBIDDEN: { httpStatus: 403, defaultMessage: 'You do not have permission for this action' },
  ACCOUNT_SUSPENDED: { httpStatus: 403, defaultMessage: 'Account is suspended' },
  EMAIL_NOT_VERIFIED: { httpStatus: 403, defaultMessage: 'Email verification required' },
  NOT_FOUND: { httpStatus: 404, defaultMessage: 'Resource not found' },
  VERSION_CONFLICT: { httpStatus: 409, defaultMessage: 'Version conflict detected' },
  FILE_EXISTS: { httpStatus: 409, defaultMessage: 'A file already exists at this path' },
  ALREADY_FINISHED: { httpStatus: 409, defaultMessage: 'Execution job has already finished' },
  DUPLICATE_REQUEST: {
    httpStatus: 409,
    defaultMessage: 'Duplicate request is already in progress'
  },
  TOKEN_EXPIRED: { httpStatus: 410, defaultMessage: 'Token has expired or was already used' },
  FILE_TOO_LARGE: { httpStatus: 413, defaultMessage: 'Payload or file exceeds size limit' },
  QUOTA_EXCEEDED: { httpStatus: 413, defaultMessage: 'Storage or project quota exceeded' },
  ARCHIVE_REJECTED: { httpStatus: 422, defaultMessage: 'Archive failed safety checks' },
  LANGUAGE_UNAVAILABLE: { httpStatus: 422, defaultMessage: 'Language runtime is unavailable' },
  NO_ENTRYPOINT: { httpStatus: 422, defaultMessage: 'No entrypoint specified for multi-file run' },
  MANIFEST_INVALID: { httpStatus: 422, defaultMessage: 'Extension manifest validation failed' },
  PERMISSION_DENIED_EXT: { httpStatus: 403, defaultMessage: 'Extension lacks required permission' },
  SECRET_DETECTED: { httpStatus: 422, defaultMessage: 'Potential secret detected in git diff' },
  GITHUB_REAUTH_REQUIRED: { httpStatus: 401, defaultMessage: 'GitHub re-authentication required' },
  GITHUB_RATE_LIMITED: { httpStatus: 429, defaultMessage: 'GitHub API rate limit exceeded' },
  NON_FAST_FORWARD: { httpStatus: 409, defaultMessage: 'Remote branch is ahead; pull first' },
  MERGE_CONFLICT: { httpStatus: 409, defaultMessage: 'Git merge conflict detected' },
  RATE_LIMITED: { httpStatus: 429, defaultMessage: 'Too many requests; please retry later' },
  DAILY_LIMIT_REACHED: { httpStatus: 429, defaultMessage: 'Daily usage quota reached' },
  AI_UNAVAILABLE: { httpStatus: 503, defaultMessage: 'AI provider is temporarily unavailable' },
  AI_CONTEXT_DENIED: { httpStatus: 403, defaultMessage: 'Sensitive AI context requires approval' },
  RUNNER_UNAVAILABLE: { httpStatus: 503, defaultMessage: 'Execution runner is unavailable' },
  SERVICE_UNAVAILABLE: { httpStatus: 503, defaultMessage: 'Required dependency is unavailable' },
  INTERNAL_ERROR: { httpStatus: 500, defaultMessage: 'An unexpected internal error occurred' }
} as const;

export type ErrorCode = keyof typeof ERROR_CATALOGUE;

export const ERROR_CODES = Object.keys(ERROR_CATALOGUE) as readonly ErrorCode[];

export const VERDICTS = [
  'ACCEPTED',
  'WRONG_ANSWER',
  'COMPILATION_ERROR',
  'RUNTIME_ERROR',
  'TIME_LIMIT',
  'MEMORY_LIMIT',
  'OUTPUT_LIMIT',
  'INTERNAL_EXECUTION_ERROR'
] as const;

export type Verdict = (typeof VERDICTS)[number];

/**
 * Precedence order (highest to lowest) per PROJECT_PLAN.md §12 Phase 4.2.
 * INTERNAL_EXECUTION_ERROR is isolated as a system fault (auto-retried once).
 */
export const VERDICT_PRECEDENCE: readonly Verdict[] = [
  'INTERNAL_EXECUTION_ERROR',
  'COMPILATION_ERROR',
  'RUNTIME_ERROR',
  'TIME_LIMIT',
  'MEMORY_LIMIT',
  'OUTPUT_LIMIT',
  'WRONG_ANSWER',
  'ACCEPTED'
] as const;
