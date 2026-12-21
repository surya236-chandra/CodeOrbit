import { describe, expect, it } from 'vitest';
import {
  ERROR_CATALOGUE,
  ERROR_CODES,
  FEATURE_FLAG_KEYS,
  VERDICTS,
  VERDICT_PRECEDENCE
} from '../index.js';

describe('Canonical Shared Constants (TC-AH-P0-01)', () => {
  it('shared/constants/errorCodes contains the exact 34 error codes and HTTP statuses from PROJECT_PLAN §22', () => {
    const expected: Record<string, number> = {
      VALIDATION_FAILED: 400,
      INVALID_PATH: 400,
      INVALID_MOVE: 400,
      UNSUPPORTED_FILE_TYPE: 415,
      UNAUTHENTICATED: 401,
      TOKEN_REUSED: 401,
      FORBIDDEN: 403,
      ACCOUNT_SUSPENDED: 403,
      EMAIL_NOT_VERIFIED: 403,
      NOT_FOUND: 404,
      VERSION_CONFLICT: 409,
      FILE_EXISTS: 409,
      ALREADY_FINISHED: 409,
      DUPLICATE_REQUEST: 409,
      TOKEN_EXPIRED: 410,
      FILE_TOO_LARGE: 413,
      QUOTA_EXCEEDED: 413,
      ARCHIVE_REJECTED: 422,
      LANGUAGE_UNAVAILABLE: 422,
      NO_ENTRYPOINT: 422,
      MANIFEST_INVALID: 422,
      PERMISSION_DENIED_EXT: 403,
      SECRET_DETECTED: 422,
      GITHUB_REAUTH_REQUIRED: 401,
      GITHUB_RATE_LIMITED: 429,
      NON_FAST_FORWARD: 409,
      MERGE_CONFLICT: 409,
      RATE_LIMITED: 429,
      DAILY_LIMIT_REACHED: 429,
      AI_UNAVAILABLE: 503,
      AI_CONTEXT_DENIED: 403,
      RUNNER_UNAVAILABLE: 503,
      SERVICE_UNAVAILABLE: 503,
      INTERNAL_ERROR: 500
    };

    expect(ERROR_CODES).toHaveLength(34);
    expect(Object.keys(ERROR_CATALOGUE).sort()).toEqual(Object.keys(expected).sort());

    for (const [code, status] of Object.entries(expected)) {
      const entry = ERROR_CATALOGUE[code as keyof typeof ERROR_CATALOGUE];
      expect(entry.httpStatus).toBe(status);
      expect(entry.defaultMessage.length).toBeGreaterThan(0);
    }
  });

  it('contains the exact 8 canonical judge verdicts and strict precedence order', () => {
    expect(VERDICTS).toHaveLength(8);
    expect(VERDICT_PRECEDENCE).toEqual([
      'INTERNAL_EXECUTION_ERROR',
      'COMPILATION_ERROR',
      'RUNTIME_ERROR',
      'TIME_LIMIT',
      'MEMORY_LIMIT',
      'OUTPUT_LIMIT',
      'WRONG_ANSWER',
      'ACCEPTED'
    ]);
  });

  it('contains the exact 6 feature flag keys from PROJECT_PLAN §18', () => {
    expect(FEATURE_FLAG_KEYS).toEqual([
      'FEATURE_EXECUTION',
      'FEATURE_TERMINAL',
      'FEATURE_AI',
      'FEATURE_GITHUB_PUSH',
      'FEATURE_EXTENSIONS',
      'FEATURE_PREVIEW'
    ]);
  });
});
