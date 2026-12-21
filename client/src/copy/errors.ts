import type { ErrorCode } from '@codeorbit/shared';

/**
 * Centralized user-facing error copy mapped from all 34 canonical ErrorCodes
 * (PROJECT_PLAN.md §21.4 item 3 & §22). Never hardcode inline API error strings in components.
 */
export const ERROR_COPY: Record<ErrorCode, string> = {
  VALIDATION_FAILED: 'Please review the highlighted fields and try again.',
  INVALID_PATH: 'That file path contains invalid or unsafe characters.',
  INVALID_MOVE: 'Cannot move a folder into itself or a disallowed location.',
  UNSUPPORTED_FILE_TYPE: 'Only UTF-8 text source files are supported.',
  UNAUTHENTICATED: 'Your session has expired. Please sign in again.',
  TOKEN_REUSED:
    'Security alert: your session was revoked due to token reuse. Please sign in again.',
  FORBIDDEN: 'You do not have permission to perform this action.',
  ACCOUNT_SUSPENDED: 'Your account has been suspended. Please contact support.',
  EMAIL_NOT_VERIFIED: 'Please verify your email address before continuing.',
  NOT_FOUND: 'The requested resource could not be found.',
  VERSION_CONFLICT: 'This file was updated elsewhere. Review the diff before saving.',
  FILE_EXISTS: 'A file or folder already exists at this path.',
  ALREADY_FINISHED: 'This execution job has already finished.',
  DUPLICATE_REQUEST: 'This request is already being processed.',
  TOKEN_EXPIRED: 'This link has expired or has already been used. Request a new one.',
  FILE_TOO_LARGE: 'This file or request exceeds the maximum allowed size.',
  QUOTA_EXCEEDED: 'You have reached your storage or project quota limit.',
  ARCHIVE_REJECTED: 'The uploaded archive failed safety checks.',
  LANGUAGE_UNAVAILABLE: 'This language runtime is currently unavailable.',
  NO_ENTRYPOINT: 'Select an entry file before running this multi-file project.',
  MANIFEST_INVALID: 'The extension manifest is invalid.',
  PERMISSION_DENIED_EXT: 'This extension does not have permission for that action.',
  SECRET_DETECTED: 'Potential secrets were detected in your diff. Review before pushing.',
  GITHUB_REAUTH_REQUIRED: 'Your GitHub authorization expired. Please reconnect GitHub.',
  GITHUB_RATE_LIMITED: 'GitHub API rate limit reached. Please wait until the reset window.',
  NON_FAST_FORWARD: 'Remote branch has new commits. Pull before pushing.',
  MERGE_CONFLICT: 'Git merge conflict detected. Resolve conflicts before continuing.',
  RATE_LIMITED: 'Too many attempts. Please wait a moment and try again.',
  DAILY_LIMIT_REACHED: 'You have reached your daily limit for this feature.',
  AI_UNAVAILABLE: 'The AI assistant is temporarily unavailable. Your IDE remains unaffected.',
  AI_CONTEXT_DENIED: 'Explicit approval is required before sharing sensitive files with AI.',
  RUNNER_UNAVAILABLE: 'Code execution is temporarily unavailable. Please retry shortly.',
  SERVICE_UNAVAILABLE: 'A required service is temporarily unavailable. Please retry shortly.',
  INTERNAL_ERROR:
    'Something unexpected went wrong. Please retry and share the Request ID if needed.'
};

export function getErrorCopy(code: string | undefined, fallback?: string): string {
  if (code && code in ERROR_COPY) {
    return ERROR_COPY[code as ErrorCode];
  }
  return fallback ?? ERROR_COPY.INTERNAL_ERROR;
}
