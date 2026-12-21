import { VERDICT_PRECEDENCE, type Verdict } from '../constants/errorCodes.js';
import type { CheckerMode, SubmissionTestResultDto } from '../schemas/practice.js';

/**
 * Normalizes stdout for deterministic judging:
 * - Converts CRLF / CR to LF (EC-071)
 * - Strips trailing horizontal whitespace from every line
 * - Removes trailing empty lines
 */
export function normalizeJudgeOutput(raw: string): string {
  const lines = raw
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/g, ''));

  while (lines.length > 0 && lines[lines.length - 1] === '') {
    lines.pop();
  }
  return lines.join('\n');
}

function compareFloatOutputs(actual: string, expected: string, tolerance: number): boolean {
  const aTokens = normalizeJudgeOutput(actual).split(/\s+/).filter(Boolean);
  const eTokens = normalizeJudgeOutput(expected).split(/\s+/).filter(Boolean);
  if (aTokens.length !== eTokens.length) return false;

  for (let i = 0; i < eTokens.length; i += 1) {
    const aTok = aTokens[i]!;
    const eTok = eTokens[i]!;
    const aNum = Number(aTok);
    const eNum = Number(eTok);
    if (Number.isFinite(aNum) && Number.isFinite(eNum)) {
      const diff = Math.abs(aNum - eNum);
      const scale = Math.max(1, Math.abs(eNum));
      if (diff > tolerance * scale) {
        return false;
      }
    } else if (aTok !== eTok) {
      return false;
    }
  }
  return true;
}

function compareUnorderedLines(actual: string, expected: string): boolean {
  const normA = normalizeJudgeOutput(actual);
  const normE = normalizeJudgeOutput(expected);
  const aLines = normA === '' ? [] : normA.split('\n').sort();
  const eLines = normE === '' ? [] : normE.split('\n').sort();
  if (aLines.length !== eLines.length) return false;
  for (let i = 0; i < eLines.length; i += 1) {
    if (aLines[i] !== eLines[i]) return false;
  }
  return true;
}

export interface CompareOutputOptions {
  mode: Exclude<CheckerMode, 'special'>;
  floatTolerance?: number;
}

/**
 * Deterministic output comparison supporting exact, float-tolerance,
 * and unordered-lines comparison modes (Phase 4.2).
 */
export function compareJudgeOutput(
  actual: string,
  expected: string,
  options: CompareOutputOptions = { mode: 'exact' }
): boolean {
  if (options.mode === 'float') {
    return compareFloatOutputs(actual, expected, options.floatTolerance ?? 1e-6);
  }
  if (options.mode === 'unordered-lines') {
    return compareUnorderedLines(actual, expected);
  }
  return normalizeJudgeOutput(actual) === normalizeJudgeOutput(expected);
}

/**
 * Resolves overall submission verdict strictly following canonical precedence
 * in PROJECT_PLAN.md §12 Phase 4.2 & §22:
 * INTERNAL_EXECUTION_ERROR > COMPILATION_ERROR > RUNTIME_ERROR >
 * TIME_LIMIT > MEMORY_LIMIT > OUTPUT_LIMIT > WRONG_ANSWER > ACCEPTED.
 */
export function resolveOverallVerdict(verdicts: readonly Verdict[]): Verdict {
  if (verdicts.length === 0) {
    throw new Error('Cannot resolve judge verdict from zero test cases');
  }
  let bestRank = VERDICT_PRECEDENCE.length - 1;
  for (const verdict of verdicts) {
    const rank = VERDICT_PRECEDENCE.indexOf(verdict);
    if (rank === -1) {
      throw new Error(`Non-canonical verdict encountered: ${String(verdict)}`);
    }
    if (rank < bestRank) {
      bestRank = rank;
    }
  }
  return VERDICT_PRECEDENCE[bestRank]!;
}

/**
 * Enforces EC-036 at the serialization boundary: strips input/expected/actual/stderr
 * whenever `hidden === true` so hidden test data can never escape into API responses.
 */
export function sanitizeSubmissionTestResult(
  result: SubmissionTestResultDto
): SubmissionTestResultDto {
  if (result.hidden) {
    return {
      testIndex: result.testIndex,
      hidden: true,
      verdict: result.verdict,
      runMs: result.runMs
    };
  }
  return {
    testIndex: result.testIndex,
    hidden: false,
    verdict: result.verdict,
    runMs: result.runMs,
    ...(result.input !== undefined ? { input: result.input } : {}),
    ...(result.actualOutput !== undefined ? { actualOutput: result.actualOutput } : {}),
    ...(result.expectedOutput !== undefined ? { expectedOutput: result.expectedOutput } : {}),
    ...(result.stderr !== undefined ? { stderr: result.stderr } : {})
  };
}
