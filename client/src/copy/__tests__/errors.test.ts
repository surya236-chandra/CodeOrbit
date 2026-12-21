import { ERROR_CODES } from '@codeorbit/shared';
import { describe, expect, it } from 'vitest';
import { ERROR_COPY, getErrorCopy } from '../errors';

describe('Centralized Client Error Copy (TC-AH-P2-01)', () => {
  it('provides non-empty user-facing copy for every single canonical ErrorCode in PROJECT_PLAN §22', () => {
    expect(Object.keys(ERROR_COPY).sort()).toEqual([...ERROR_CODES].sort());
    for (const code of ERROR_CODES) {
      expect(getErrorCopy(code).trim().length).toBeGreaterThan(5);
    }
    expect(getErrorCopy('UNKNOWN_CODE_FALLBACK')).toBe(ERROR_COPY.INTERNAL_ERROR);
  });
});
