import { describe, expect, it } from 'vitest';
import { VERDICTS } from '../../constants/errorCodes.js';
import {
  compareJudgeOutput,
  normalizeJudgeOutput,
  resolveOverallVerdict,
  sanitizeSubmissionTestResult
} from '../judge.js';

describe('Phase 4.2 Deterministic Judge Comparator & Verdict Precedence', () => {
  it('normalizes CRLF, trailing spaces, and trailing blank lines consistently (EC-071)', () => {
    expect(normalizeJudgeOutput('1 2   \r\n3 4\t \r\n\r\n')).toBe('1 2\n3 4');
    expect(compareJudgeOutput('42  \r\n', '42')).toBe(true);
    expect(compareJudgeOutput('42\n43', '42')).toBe(false);
  });

  it('supports float tolerance comparison mode and unordered-lines comparison mode', () => {
    expect(
      compareJudgeOutput('2.3333334\n', '2.333333', { mode: 'float', floatTolerance: 1e-5 })
    ).toBe(true);
    expect(compareJudgeOutput('2.34\n', '2.333333', { mode: 'float', floatTolerance: 1e-5 })).toBe(
      false
    );

    // Non-deterministic line order (e.g., hash map groups)
    expect(
      compareJudgeOutput('bat\nnat tan\nate eat tea\n', 'ate eat tea\nnat tan\nbat', {
        mode: 'unordered-lines'
      })
    ).toBe(true);
    expect(
      compareJudgeOutput('bat\nnat tan', 'ate eat tea\nnat tan\nbat', {
        mode: 'unordered-lines'
      })
    ).toBe(false);
  });

  it('enforces exact canonical §22 verdict precedence (TC-AH-P4-02)', () => {
    expect(resolveOverallVerdict(['ACCEPTED', 'ACCEPTED'])).toBe('ACCEPTED');
    expect(resolveOverallVerdict(['ACCEPTED', 'WRONG_ANSWER'])).toBe('WRONG_ANSWER');
    expect(resolveOverallVerdict(['WRONG_ANSWER', 'OUTPUT_LIMIT'])).toBe('OUTPUT_LIMIT');
    expect(resolveOverallVerdict(['OUTPUT_LIMIT', 'MEMORY_LIMIT'])).toBe('MEMORY_LIMIT');
    expect(resolveOverallVerdict(['MEMORY_LIMIT', 'TIME_LIMIT'])).toBe('TIME_LIMIT');
    expect(resolveOverallVerdict(['TIME_LIMIT', 'RUNTIME_ERROR'])).toBe('RUNTIME_ERROR');
    expect(resolveOverallVerdict(['RUNTIME_ERROR', 'COMPILATION_ERROR'])).toBe('COMPILATION_ERROR');
    expect(resolveOverallVerdict(['COMPILATION_ERROR', 'INTERNAL_EXECUTION_ERROR'])).toBe(
      'INTERNAL_EXECUTION_ERROR'
    );

    // Every canonical verdict resolves identically when singleton
    for (const v of VERDICTS) {
      expect(resolveOverallVerdict([v])).toBe(v);
    }

    expect(() => resolveOverallVerdict([])).toThrow();
  });

  it('strips all sensitive fields from hidden test results (EC-036)', () => {
    const hiddenSanitized = sanitizeSubmissionTestResult({
      testIndex: 2,
      hidden: true,
      verdict: 'WRONG_ANSWER',
      runMs: 14,
      input: 'SECRET_INPUT',
      expectedOutput: 'SECRET_EXPECTED',
      actualOutput: 'USER_OUT',
      stderr: 'traceback'
    });
    expect(hiddenSanitized).toEqual({
      testIndex: 2,
      hidden: true,
      verdict: 'WRONG_ANSWER',
      runMs: 14
    });

    const visibleSanitized = sanitizeSubmissionTestResult({
      testIndex: 0,
      hidden: false,
      verdict: 'WRONG_ANSWER',
      runMs: 11,
      input: '1 2',
      expectedOutput: '3',
      actualOutput: '4'
    });
    expect(visibleSanitized.input).toBe('1 2');
    expect(visibleSanitized.expectedOutput).toBe('3');
    expect(visibleSanitized.actualOutput).toBe('4');
  });
});
