import {
  type CreateSubmissionBody,
  DSA_DIFFICULTIES,
  DSA_TOPICS,
  type DailyRecommendationItemDto,
  type DsaDifficulty,
  type DsaTopic,
  type LanguageLimitsDto,
  type PracticeDashboardDto,
  type ProblemDetailDto,
  type ProblemSummaryDto,
  type RunPracticeSampleBody,
  type SampleRunResultDto,
  type SubmissionDto,
  sanitizeSubmissionTestResult
} from '@codeorbit/shared';
import type { AppLimits } from '../../config/limits.js';
import { AppError } from '../../core/errors/AppError.js';
import type { ExecutionGuardStore, RunnerClient } from '../executions/index.js';
import type { LanguagesService } from '../languages/index.js';
import { PracticeJudge } from './judge.js';
import type { ProblemDoc, SubmissionDoc } from './model.js';
import type { PracticeRepository } from './repository.js';

function isValidTimeZone(tz: string): boolean {
  try {
    Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

function formatLocalDate(date: Date, timeZone: string): string {
  const safeTz = isValidTimeZone(timeZone) ? timeZone : 'UTC';
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: safeTz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(date);
}

function addDaysToIsoDate(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d! + deltaDays));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function computePracticeStreak(acceptedDates: Date[], timeZone: string, todayIso: string): number {
  const daySet = new Set(acceptedDates.map((d) => formatLocalDate(d, timeZone)));
  let cursor = todayIso;
  if (!daySet.has(cursor)) {
    const yesterday = addDaysToIsoDate(todayIso, -1);
    if (!daySet.has(yesterday)) {
      return 0;
    }
    cursor = yesterday;
  }
  let streak = 0;
  while (daySet.has(cursor)) {
    streak += 1;
    cursor = addDaysToIsoDate(cursor, -1);
  }
  return streak;
}

function toSubmissionDto(doc: SubmissionDoc): SubmissionDto {
  return {
    id: doc._id.toString(),
    problemId: doc.problemId.toString(),
    problemSlug: doc.problemSlug,
    problemTitle: doc.problemTitle,
    language: doc.language,
    code: doc.code,
    verdict: doc.verdict,
    passedCount: doc.passedCount,
    totalCount: doc.totalCount,
    failedTestIndex: doc.failedTestIndex,
    totalRunMs: doc.totalRunMs,
    maxMemoryKb: doc.maxMemoryKb,
    compileOutput: doc.compileOutput,
    results: doc.results.map(sanitizeSubmissionTestResult),
    createdAt: doc.createdAt.toISOString()
  };
}

function isMongoDuplicateKeyError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: unknown }).code === 11000
  );
}

export class PracticeService {
  private readonly judge: PracticeJudge;

  constructor(
    private readonly repo: PracticeRepository,
    private readonly languagesService: LanguagesService,
    runnerClient: RunnerClient,
    private readonly guardStore: ExecutionGuardStore,
    private readonly limits: AppLimits,
    private readonly featureExecutionEnabled: boolean
  ) {
    this.judge = new PracticeJudge(runnerClient);
  }

  /**
   * Rule-based Daily Four recommender (Phase 4.3):
   * Selects up to 4 unsolved published problems balancing topics & difficulty ramp
   * (easy -> medium -> medium -> hard) and persists per `(userId, localDate)`.
   */
  private selectDailyFour(
    published: ProblemDoc[],
    solvedIds: Set<string>,
    topicSolvedRatio: Map<DsaTopic, number>
  ): Array<{ problemSlug: string; reason: string }> {
    const unsolved = published.filter((p) => !solvedIds.has(p._id.toString()));
    if (unsolved.length === 0) return [];

    const byDifficulty = (diff: DsaDifficulty) =>
      unsolved
        .filter((p) => p.difficulty === diff)
        .sort(
          (a, b) =>
            (topicSolvedRatio.get(a.topic) ?? 0) - (topicSolvedRatio.get(b.topic) ?? 0) ||
            a.slug.localeCompare(b.slug)
        );

    const targetSlots: Array<{ diff: DsaDifficulty; preferBasics?: boolean; reason: string }> =
      solvedIds.size < 4
        ? [
            { diff: 'easy', preferBasics: true, reason: 'Beginner real-world warm-up' },
            { diff: 'easy', preferBasics: true, reason: 'Everyday coding fundamentals' },
            { diff: 'easy', reason: 'Core DSA starter pattern' },
            { diff: 'medium', reason: 'Step-up interview challenge' }
          ]
        : [
            { diff: 'easy', reason: 'Warm-up · strengthen weak topic' },
            { diff: 'medium', reason: 'Core interview pattern' },
            { diff: 'medium', reason: 'Topic balance practice' },
            { diff: 'hard', reason: 'Daily stretch challenge' }
          ];

    const pickedSlugs = new Set<string>();
    const usedTopics = new Set<DsaTopic>();
    const results: Array<{ problemSlug: string; reason: string }> = [];

    for (const slot of targetSlots) {
      const candidates = byDifficulty(slot.diff).filter((p) => !pickedSlugs.has(p.slug));
      const chosen =
        (slot.preferBasics ? candidates.find((p) => p.topic === 'basics') : undefined) ??
        candidates.find((p) => !usedTopics.has(p.topic)) ??
        candidates[0];
      if (chosen) {
        pickedSlugs.add(chosen.slug);
        usedTopics.add(chosen.topic);
        results.push({ problemSlug: chosen.slug, reason: slot.reason });
      }
    }

    // Backfill up to 4 from any remaining unsolved problems if a tier was exhausted
    if (results.length < 4) {
      for (const p of unsolved) {
        if (results.length >= 4) break;
        if (pickedSlugs.has(p.slug)) continue;
        pickedSlugs.add(p.slug);
        results.push({ problemSlug: p.slug, reason: 'Recommended unsolved problem' });
      }
    }

    return results;
  }

  async getDashboard(userId: string, rawTimezone = 'UTC'): Promise<PracticeDashboardDto> {
    await this.repo.ensureSeeded();
    const safeTz = isValidTimeZone(rawTimezone) ? rawTimezone : 'UTC';
    const localDate = formatLocalDate(new Date(), safeTz);

    const [published, stats] = await Promise.all([
      this.repo.listPublishedProblems({}),
      this.repo.getUserSubmissionSummary(userId)
    ]);

    const topicTotals = new Map<DsaTopic, { solved: number; total: number }>();
    for (const t of DSA_TOPICS) {
      topicTotals.set(t, { solved: 0, total: 0 });
    }

    const difficultyProgress: Record<DsaDifficulty, { solved: number; total: number }> = {
      easy: { solved: 0, total: 0 },
      medium: { solved: 0, total: 0 },
      hard: { solved: 0, total: 0 }
    };

    const bySlug = new Map<string, ProblemDoc>();
    let solvedCount = 0;

    for (const p of published) {
      bySlug.set(p.slug, p);
      const isSolved = stats.solvedProblemIds.has(p._id.toString());
      if (isSolved) solvedCount += 1;

      const tBucket = topicTotals.get(p.topic);
      if (tBucket) {
        tBucket.total += 1;
        if (isSolved) tBucket.solved += 1;
      }

      difficultyProgress[p.difficulty].total += 1;
      if (isSolved) difficultyProgress[p.difficulty].solved += 1;
    }

    const topicSolvedRatio = new Map<DsaTopic, number>();
    const topicProgress = DSA_TOPICS.map((topic) => {
      const bucket = topicTotals.get(topic) ?? { solved: 0, total: 0 };
      topicSolvedRatio.set(topic, bucket.total > 0 ? bucket.solved / bucket.total : 1);
      return { topic, solved: bucket.solved, total: bucket.total };
    }).filter((row) => row.total > 0);

    // Load or persist today's stable Daily Four recommendation set
    let dailyDoc = await this.repo.findDailyRecommendation(userId, localDate);
    if (!dailyDoc) {
      const generated = this.selectDailyFour(published, stats.solvedProblemIds, topicSolvedRatio);
      dailyDoc = await this.repo.createDailyRecommendation(userId, localDate, generated);
    }

    const dailyFour: DailyRecommendationItemDto[] = [];
    for (const item of dailyDoc.items) {
      const prob = bySlug.get(item.problemSlug);
      if (!prob) continue;
      dailyFour.push({
        slug: prob.slug,
        title: prob.title,
        topic: prob.topic,
        difficulty: prob.difficulty,
        solved: stats.solvedProblemIds.has(prob._id.toString()),
        reason: item.reason
      });
    }

    const streakDays = computePracticeStreak(stats.acceptedDates, safeTz, localDate);

    // Count distinct attempted published problems
    let attemptedCount = 0;
    for (const p of published) {
      if ((stats.attemptCountByProblemId.get(p._id.toString()) ?? 0) > 0) {
        attemptedCount += 1;
      }
    }

    // Ensure difficulty ordering matches DSA_DIFFICULTIES
    for (const diff of DSA_DIFFICULTIES) {
      if (!difficultyProgress[diff]) {
        difficultyProgress[diff] = { solved: 0, total: 0 };
      }
    }

    return {
      totalProblems: published.length,
      solvedCount,
      attemptedCount,
      streakDays,
      topicProgress,
      difficultyProgress,
      dailyDate: localDate,
      dailyFour
    };
  }

  async listProblems(
    userId: string,
    query: {
      topic?: DsaTopic;
      difficulty?: DsaDifficulty;
      status?: 'all' | 'solved' | 'unsolved';
      search?: string;
      limit?: number;
    }
  ): Promise<{ problems: ProblemSummaryDto[] }> {
    await this.repo.ensureSeeded();
    const [published, stats] = await Promise.all([
      this.repo.listPublishedProblems({
        topic: query.topic,
        difficulty: query.difficulty,
        search: query.search,
        limit: query.limit
      }),
      this.repo.getUserSubmissionSummary(userId)
    ]);

    const mapped: ProblemSummaryDto[] = published
      .map((p) => {
        const pid = p._id.toString();
        return {
          id: pid,
          slug: p.slug,
          title: p.title,
          topic: p.topic,
          difficulty: p.difficulty,
          solved: stats.solvedProblemIds.has(pid),
          attemptCount: stats.attemptCountByProblemId.get(pid) ?? 0
        };
      })
      .filter((item) => {
        if (query.status === 'solved') return item.solved;
        if (query.status === 'unsolved') return !item.solved;
        return true;
      });

    return { problems: mapped };
  }

  async getProblemDetail(userId: string, slug: string): Promise<ProblemDetailDto> {
    await this.repo.ensureSeeded();
    const problem = await this.repo.findPublishedBySlug(slug);
    if (!problem) {
      throw new AppError('NOT_FOUND');
    }

    const problemId = problem._id.toString();
    const [sampleTests, hiddenTestCount, stats] = await Promise.all([
      this.repo.findVisibleSampleTests(problemId),
      this.repo.countHiddenTests(problemId),
      this.repo.getUserSubmissionSummary(userId)
    ]);

    return {
      id: problemId,
      slug: problem.slug,
      title: problem.title,
      topic: problem.topic,
      difficulty: problem.difficulty,
      statement: problem.statement,
      constraints: problem.constraints,
      starterCode: {
        javascript: problem.starterCode.javascript,
        python: problem.starterCode.python,
        java: problem.starterCode.java,
        cpp: problem.starterCode.cpp
      },
      hints: problem.hints.map((h) => ({ level: h.level, title: h.title, text: h.text })),
      editorial: problem.editorial,
      license: problem.license,
      sampleTests: sampleTests.map((t) => ({
        index: t.orderIndex,
        input: t.input,
        expectedOutput: t.expectedOutput,
        ...(t.explanation ? { explanation: t.explanation } : {})
      })),
      hiddenTestCount,
      timeLimitSec: problem.timeLimitSec,
      memoryLimitMb: problem.memoryLimitMb,
      stopOnFirstFailDefault: problem.stopOnFirstFail,
      checkerMode: problem.checker.mode,
      solved: stats.solvedProblemIds.has(problemId)
    };
  }

  async runSampleTests(
    userId: string,
    slug: string,
    body: RunPracticeSampleBody
  ): Promise<SampleRunResultDto> {
    if (!this.featureExecutionEnabled) {
      throw new AppError('RUNNER_UNAVAILABLE', 'Code execution feature is disabled');
    }
    await this.repo.ensureSeeded();

    const language = await this.languagesService.assertLanguageAvailable(body.language);
    const problem = await this.repo.findPublishedForJudgeBySlug(slug);
    if (!problem) {
      throw new AppError('NOT_FOUND');
    }

    const problemId = problem._id.toString();
    const tests =
      body.customInput !== undefined
        ? [
            {
              orderIndex: 0,
              input: body.customInput,
              expectedOutput: '',
              hidden: false
            }
          ]
        : await this.repo.findVisibleSampleTests(problemId);

    if (tests.length === 0) {
      throw new AppError('VALIDATION_FAILED', 'Problem has no sample test cases');
    }

    const effectiveLimits: LanguageLimitsDto = {
      timeoutSec: Math.min(
        problem.timeLimitSec,
        language.limits.timeoutSec,
        this.limits.execTimeoutSec
      ),
      memoryMb: Math.max(language.limits.memoryMb, problem.memoryLimitMb),
      outputKb: Math.min(language.limits.outputKb, this.limits.outputKb),
      pidsLimit: language.limits.pidsLimit,
      cpus: language.limits.cpus
    };

    const acquired = await this.guardStore.acquireConcurrencySlot(
      userId,
      this.limits.concurrentExecPerUser,
      Math.max(60, effectiveLimits.timeoutSec * tests.length + 30)
    );
    if (!acquired) {
      throw new AppError('RATE_LIMITED', 'Another execution or submission is already running');
    }

    try {
      const evaluated = await this.judge.evaluate({
        submissionTag: `sample-${problem.slug}-${Date.now()}`,
        language: body.language,
        code: body.code,
        limits: effectiveLimits,
        checker:
          body.customInput !== undefined
            ? { mode: 'exact' }
            : {
                mode: problem.checker.mode,
                floatTolerance: problem.checker.floatTolerance,
                specialCheckerCode: problem.checker.specialCheckerCode
              },
        tests,
        stopOnFirstFail: false,
        randomizeHiddenOrder: false
      });

      return {
        verdict:
          body.customInput !== undefined && evaluated.verdict === 'WRONG_ANSWER'
            ? 'ACCEPTED'
            : evaluated.verdict,
        passedCount: evaluated.passedCount,
        totalCount: evaluated.totalCount,
        totalRunMs: evaluated.totalRunMs,
        compileOutput: evaluated.compileOutput,
        results: evaluated.results
      };
    } finally {
      await this.guardStore.releaseConcurrencySlot(userId);
    }
  }

  async submitSolution(
    userId: string,
    slug: string,
    body: CreateSubmissionBody,
    rawIdempotencyKey: string | undefined
  ): Promise<{ submission: SubmissionDto; deduplicated: boolean }> {
    if (!this.featureExecutionEnabled) {
      throw new AppError('RUNNER_UNAVAILABLE', 'Code execution feature is disabled');
    }
    await this.repo.ensureSeeded();

    const idempotencyKey = (rawIdempotencyKey ?? '').trim();
    if (!idempotencyKey || idempotencyKey.length > 128) {
      throw new AppError(
        'VALIDATION_FAILED',
        'Idempotency-Key header (1-128 characters) is required'
      );
    }

    const existing = await this.repo.findSubmissionByIdempotencyKey(userId, idempotencyKey);
    if (existing) {
      return { submission: toSubmissionDto(existing), deduplicated: true };
    }

    const language = await this.languagesService.assertLanguageAvailable(body.language);
    const problem = await this.repo.findPublishedForJudgeBySlug(slug);
    if (!problem) {
      throw new AppError('NOT_FOUND');
    }

    const problemId = problem._id.toString();
    const allTests = await this.repo.findAllTestsForJudge(problemId);
    if (allTests.length === 0) {
      throw new AppError('VALIDATION_FAILED', 'Problem has zero configured test cases');
    }

    const effectiveLimits: LanguageLimitsDto = {
      timeoutSec: Math.min(
        problem.timeLimitSec,
        language.limits.timeoutSec,
        this.limits.execTimeoutSec
      ),
      memoryMb: Math.max(language.limits.memoryMb, problem.memoryLimitMb),
      outputKb: Math.min(language.limits.outputKb, this.limits.outputKb),
      pidsLimit: language.limits.pidsLimit,
      cpus: language.limits.cpus
    };

    const acquired = await this.guardStore.acquireConcurrencySlot(
      userId,
      this.limits.concurrentExecPerUser,
      Math.max(60, effectiveLimits.timeoutSec * allTests.length + 30)
    );
    if (!acquired) {
      throw new AppError('RATE_LIMITED', 'Another execution or submission is already running');
    }

    try {
      const quota = await this.guardStore.consumeDailyQuota(userId, this.limits.dailyExecutions);
      if (!quota.allowed) {
        throw new AppError(
          'DAILY_LIMIT_REACHED',
          `Daily execution/submission quota (${this.limits.dailyExecutions}) reached`
        );
      }

      const evaluated = await this.judge.evaluate({
        submissionTag: `sub-${problem.slug}-${Date.now()}`,
        language: body.language,
        code: body.code,
        limits: effectiveLimits,
        checker: {
          mode: problem.checker.mode,
          floatTolerance: problem.checker.floatTolerance,
          specialCheckerCode: problem.checker.specialCheckerCode
        },
        tests: allTests,
        stopOnFirstFail: body.stopOnFirstFail ?? problem.stopOnFirstFail,
        randomizeHiddenOrder: true
      });

      const doc = await this.repo.createSubmission({
        userId,
        problemId,
        problemSlug: problem.slug,
        problemTitle: problem.title,
        language: body.language,
        code: body.code,
        verdict: evaluated.verdict,
        passedCount: evaluated.passedCount,
        totalCount: evaluated.totalCount,
        failedTestIndex: evaluated.failedTestIndex,
        totalRunMs: evaluated.totalRunMs,
        maxMemoryKb: evaluated.maxMemoryKb,
        compileOutput: evaluated.compileOutput,
        results: evaluated.results,
        idempotencyKey
      });

      return { submission: toSubmissionDto(doc), deduplicated: false };
    } catch (err) {
      if (isMongoDuplicateKeyError(err)) {
        const raced = await this.repo.findSubmissionByIdempotencyKey(userId, idempotencyKey);
        if (raced) {
          return { submission: toSubmissionDto(raced), deduplicated: true };
        }
      }
      throw err;
    } finally {
      await this.guardStore.releaseConcurrencySlot(userId);
    }
  }

  async getSubmission(userId: string, submissionId: string): Promise<SubmissionDto> {
    const doc = await this.repo.findOwnedSubmissionById(userId, submissionId);
    if (!doc) {
      throw new AppError('NOT_FOUND');
    }
    return toSubmissionDto(doc);
  }

  async listSubmissions(
    userId: string,
    query: { problemSlug?: string; limit: number; cursor?: string }
  ): Promise<{ submissions: SubmissionDto[]; nextCursor: string | null }> {
    const res = await this.repo.listSubmissionsByUser(userId, query);
    return {
      submissions: res.items.map(toSubmissionDto),
      nextCursor: res.nextCursor
    };
  }

  async publishProblem(problemId: string): Promise<{ slug: string; status: 'published' }> {
    const updated = await this.repo.publishProblem(problemId);
    return { slug: updated.slug, status: 'published' };
  }

  async countUserSubmissions(userId: string): Promise<number> {
    return this.repo.countSubmissionsByUser(userId);
  }

  async purgeUserSubmissions(userId: string): Promise<number> {
    return this.repo.purgeUserPracticeData(userId);
  }
}
