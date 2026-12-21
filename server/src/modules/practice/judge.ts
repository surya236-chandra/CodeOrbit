import crypto from 'node:crypto';
import {
  type CheckerMode,
  type LanguageLimitsDto,
  type MvpLanguageId,
  type RunnerExecuteResult,
  type SubmissionTestResultDto,
  type Verdict,
  compareJudgeOutput,
  resolveOverallVerdict,
  sanitizeExecutionOutput,
  sanitizeSubmissionTestResult
} from '@codeorbit/shared';
import type { RunnerClient } from '../executions/index.js';
import type { JudgeTestCase } from './repository.js';

const ENTRY_FILES_BY_LANG: Record<MvpLanguageId, string> = {
  javascript: 'index.js',
  python: 'main.py',
  java: 'Main.java',
  cpp: 'main.cpp'
};

export interface JudgeEvaluationInput {
  submissionTag: string;
  language: MvpLanguageId;
  code: string;
  limits: LanguageLimitsDto;
  checker: {
    mode: CheckerMode;
    floatTolerance?: number;
    specialCheckerCode?: string;
  };
  tests: JudgeTestCase[];
  stopOnFirstFail: boolean;
  randomizeHiddenOrder?: boolean;
}

export interface JudgeEvaluationOutput {
  verdict: Verdict;
  passedCount: number;
  totalCount: number;
  failedTestIndex: number | null;
  totalRunMs: number;
  maxMemoryKb: number;
  compileOutput: string;
  results: SubmissionTestResultDto[];
}

function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(0, i + 1);
    const tmp = arr[i]!;
    arr[i] = arr[j]!;
    arr[j] = tmp;
  }
  return arr;
}

/**
 * Executes a single test in the isolated RunnerClient with automatic single retry
 * on INTERNAL_EXECUTION_ERROR so infrastructure faults never blame the user (EC-015 / TC-AH-P4-03).
 */
async function executeWithSingleFaultRetry(
  runnerClient: RunnerClient,
  jobId: string,
  language: MvpLanguageId,
  code: string,
  stdin: string,
  limits: LanguageLimitsDto
): Promise<RunnerExecuteResult> {
  const entryFile = ENTRY_FILES_BY_LANG[language];

  const attempt = async (attemptIdx: number): Promise<RunnerExecuteResult> => {
    try {
      return await runnerClient.execute({
        jobId: `${jobId}-a${attemptIdx}`,
        language,
        entryFile,
        files: [{ path: entryFile, content: code }],
        stdin,
        limits
      });
    } catch {
      return {
        jobId: `${jobId}-a${attemptIdx}`,
        status: 'error',
        verdict: 'INTERNAL_EXECUTION_ERROR',
        stdout: '',
        stderr: 'Runner execution fault',
        outputTruncated: false,
        exitCode: null,
        metrics: { compileMs: 0, runMs: 0, containerStartMs: 0, memoryKb: 0 }
      };
    }
  };

  const first = await attempt(1);
  if (first.verdict !== 'INTERNAL_EXECUTION_ERROR') {
    return first;
  }
  // Auto-retry once on runner infrastructure fault (PROJECT_PLAN §12 Phase 4.2)
  return attempt(2);
}

/**
 * Runs a problem's special checker inside the isolated sandbox container (EC-109 / TC-SEC-P4-03).
 * Exit code 0 => ACCEPTED, clean non-zero => WRONG_ANSWER, timeout/OOM/fault => INTERNAL_EXECUTION_ERROR.
 */
async function runSandboxedSpecialChecker(
  runnerClient: RunnerClient,
  jobId: string,
  checkerCode: string,
  payload: { input: string; expected: string; actual: string }
): Promise<Verdict> {
  try {
    const res = await runnerClient.execute({
      jobId: `${jobId}-checker`,
      language: 'javascript',
      entryFile: 'checker.mjs',
      files: [{ path: 'checker.mjs', content: checkerCode }],
      stdin: JSON.stringify(payload),
      limits: {
        timeoutSec: 3,
        memoryMb: 128,
        outputKb: 16,
        pidsLimit: 32,
        cpus: 0.5
      }
    });

    if (res.status === 'succeeded' && res.exitCode === 0) {
      return 'ACCEPTED';
    }
    if (res.status === 'failed' && res.verdict === 'RUNTIME_ERROR') {
      return 'WRONG_ANSWER';
    }
    return 'INTERNAL_EXECUTION_ERROR';
  } catch {
    return 'INTERNAL_EXECUTION_ERROR';
  }
}

export class PracticeJudge {
  constructor(private readonly runnerClient: RunnerClient) {}

  async evaluate(input: JudgeEvaluationInput): Promise<JudgeEvaluationOutput> {
    if (input.tests.length === 0) {
      throw new Error('Cannot judge submission against zero test cases');
    }

    const visibleTests = input.tests.filter((t) => !t.hidden);
    const hiddenTests = input.tests.filter((t) => t.hidden);
    // EC-106: Run hidden tests in randomized order so solutions cannot game fixed order
    const orderedTests = [
      ...visibleTests,
      ...(input.randomizeHiddenOrder !== false ? shuffleArray(hiddenTests) : hiddenTests)
    ];

    const maxOutputBytes = input.limits.outputKb * 1024;
    const rawResults: SubmissionTestResultDto[] = [];
    const verdicts: Verdict[] = [];
    let passedCount = 0;
    let failedTestIndex: number | null = null;
    let totalRunMs = 0;
    let maxMemoryKb = 0;
    let compileOutput = '';

    for (const tc of orderedTests) {
      const execResult = await executeWithSingleFaultRetry(
        this.runnerClient,
        `${input.submissionTag}-t${tc.orderIndex}`,
        input.language,
        input.code,
        tc.input,
        input.limits
      );

      totalRunMs += execResult.metrics.runMs;
      if (execResult.metrics.memoryKb > maxMemoryKb) {
        maxMemoryKb = execResult.metrics.memoryKb;
      }

      const cleanOut = sanitizeExecutionOutput(execResult.stdout, maxOutputBytes).text;
      const cleanErr = sanitizeExecutionOutput(execResult.stderr, maxOutputBytes).text;

      let testVerdict: Verdict = execResult.verdict;

      if (execResult.status === 'succeeded' && execResult.verdict === 'ACCEPTED') {
        if (input.checker.mode === 'special' && input.checker.specialCheckerCode) {
          testVerdict = await runSandboxedSpecialChecker(
            this.runnerClient,
            `${input.submissionTag}-t${tc.orderIndex}`,
            input.checker.specialCheckerCode,
            {
              input: tc.input,
              expected: tc.expectedOutput,
              actual: cleanOut
            }
          );
        } else {
          const mode = input.checker.mode === 'special' ? 'exact' : input.checker.mode;
          const matched = compareJudgeOutput(cleanOut, tc.expectedOutput, {
            mode,
            floatTolerance: input.checker.floatTolerance
          });
          testVerdict = matched ? 'ACCEPTED' : 'WRONG_ANSWER';
        }
      }

      verdicts.push(testVerdict);

      if (testVerdict === 'COMPILATION_ERROR' && !compileOutput) {
        compileOutput = cleanErr;
      }

      const rawEntry: SubmissionTestResultDto = tc.hidden
        ? {
            testIndex: tc.orderIndex,
            hidden: true,
            verdict: testVerdict,
            runMs: execResult.metrics.runMs
          }
        : {
            testIndex: tc.orderIndex,
            hidden: false,
            verdict: testVerdict,
            runMs: execResult.metrics.runMs,
            input: tc.input,
            actualOutput: cleanOut,
            expectedOutput: tc.expectedOutput,
            ...(cleanErr ? { stderr: cleanErr } : {})
          };

      rawResults.push(sanitizeSubmissionTestResult(rawEntry));

      if (testVerdict === 'ACCEPTED') {
        passedCount += 1;
      } else {
        if (failedTestIndex === null) {
          failedTestIndex = tc.orderIndex;
        }
        if (testVerdict === 'COMPILATION_ERROR' || input.stopOnFirstFail) {
          break;
        }
      }
    }

    // Sort reported results cleanly by testIndex while keeping hidden fields stripped
    rawResults.sort((a, b) => a.testIndex - b.testIndex);

    return {
      verdict: resolveOverallVerdict(verdicts),
      passedCount,
      totalCount: input.tests.length,
      failedTestIndex,
      totalRunMs,
      maxMemoryKb,
      compileOutput,
      results: rawResults
    };
  }
}
