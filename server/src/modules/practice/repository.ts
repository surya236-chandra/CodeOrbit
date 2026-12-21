import type {
  DsaDifficulty,
  DsaTopic,
  MvpLanguageId,
  SubmissionTestResultDto,
  Verdict
} from '@codeorbit/shared';
import { Types } from 'mongoose';
import { AppError } from '../../core/errors/AppError.js';
import { ORIGINAL_DSA_PROBLEMS } from '../../seeds/problems/catalog.js';
import {
  type DailyRecommendationDoc,
  DailyRecommendationModel,
  type ProblemDoc,
  ProblemModel,
  type SubmissionDoc,
  SubmissionModel,
  type TestCaseDoc,
  TestCaseModel
} from './model.js';

export interface CreateSubmissionRecordInput {
  userId: string;
  problemId: string;
  problemSlug: string;
  problemTitle: string;
  language: MvpLanguageId;
  code: string;
  verdict: Verdict;
  passedCount: number;
  totalCount: number;
  failedTestIndex: number | null;
  totalRunMs: number;
  maxMemoryKb: number;
  compileOutput: string;
  results: SubmissionTestResultDto[];
  idempotencyKey: string;
}

export interface JudgeTestCase {
  orderIndex: number;
  input: string;
  expectedOutput: string;
  hidden: boolean;
  explanation?: string;
}

export class PracticeRepository {
  private seeded = false;

  /**
   * Idempotently seeds the original CC-BY-4.0 DSA problem set and their TestCases.
   * Safe across concurrent requests and repeated test runs.
   */
  async ensureSeeded(): Promise<void> {
    if (this.seeded) {
      const count = await ProblemModel.estimatedDocumentCount().exec();
      if (count >= ORIGINAL_DSA_PROBLEMS.length) return;
    }

    const existingSlugs = new Set(
      (await ProblemModel.find({}, { slug: 1 }).lean().exec()).map((d) => d.slug)
    );

    for (const def of ORIGINAL_DSA_PROBLEMS) {
      if (existingSlugs.has(def.slug)) continue;
      try {
        const problem = await ProblemModel.create({
          slug: def.slug,
          title: def.title,
          topic: def.topic,
          difficulty: def.difficulty,
          statement: def.statement,
          constraints: def.constraints,
          starterCode: def.starterCode,
          hints: def.hints,
          editorial: def.editorial,
          license: def.license,
          status: 'published',
          timeLimitSec: def.timeLimitSec,
          memoryLimitMb: def.memoryLimitMb,
          stopOnFirstFail: def.stopOnFirstFail,
          checker: def.checker
        });

        await TestCaseModel.insertMany(
          def.testCases.map((tc, index) => ({
            problemId: problem._id,
            orderIndex: index,
            input: tc.input,
            expectedOutput: tc.expectedOutput,
            hidden: tc.hidden,
            explanation: tc.explanation,
            weight: tc.weight ?? 1
          })),
          { ordered: true }
        );
      } catch (err) {
        // Ignore duplicate slug race across parallel seed invocations
        if (
          typeof err === 'object' &&
          err !== null &&
          'code' in err &&
          (err as { code?: unknown }).code === 11000
        ) {
          continue;
        }
        throw err;
      }
    }

    this.seeded = true;
  }

  async listPublishedProblems(filter: {
    topic?: DsaTopic;
    difficulty?: DsaDifficulty;
    search?: string;
    limit?: number;
  }): Promise<ProblemDoc[]> {
    const query: Record<string, unknown> = { status: 'published' };
    if (filter.topic) query.topic = filter.topic;
    if (filter.difficulty) query.difficulty = filter.difficulty;
    if (filter.search && filter.search.trim().length > 0) {
      const escaped = filter.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      query.$or = [
        { title: { $regex: escaped, $options: 'i' } },
        { slug: { $regex: escaped, $options: 'i' } }
      ];
    }

    const q = ProblemModel.find(query).sort({ difficulty: 1, slug: 1 });
    if (filter.limit) q.limit(filter.limit);
    return q.exec();
  }

  async findPublishedBySlug(slug: string): Promise<ProblemDoc | null> {
    return ProblemModel.findOne({ slug: slug.toLowerCase(), status: 'published' }).exec();
  }

  /**
   * Internal judge lookup: includes specialCheckerCode when checker.mode === 'special'.
   */
  async findPublishedForJudgeBySlug(slug: string): Promise<ProblemDoc | null> {
    return ProblemModel.findOne({ slug: slug.toLowerCase(), status: 'published' })
      .select('+checker.specialCheckerCode')
      .exec();
  }

  /**
   * Strictly returns ONLY non-hidden sample tests (EC-036).
   */
  async findVisibleSampleTests(problemId: string): Promise<JudgeTestCase[]> {
    const docs = await TestCaseModel.find({
      problemId: new Types.ObjectId(problemId),
      hidden: false
    })
      .select('+input +expectedOutput')
      .sort({ orderIndex: 1 })
      .exec();

    return docs.map((d) => ({
      orderIndex: d.orderIndex,
      input: d.input,
      expectedOutput: d.expectedOutput,
      hidden: false,
      explanation: d.explanation
    }));
  }

  async countHiddenTests(problemId: string): Promise<number> {
    return TestCaseModel.countDocuments({
      problemId: new Types.ObjectId(problemId),
      hidden: true
    }).exec();
  }

  /**
   * Internal judge-only retrieval of all test cases (visible + hidden).
   * MUST NEVER be serialized directly into any HTTP response (EC-036).
   */
  async findAllTestsForJudge(problemId: string): Promise<JudgeTestCase[]> {
    const docs: TestCaseDoc[] = await TestCaseModel.find({
      problemId: new Types.ObjectId(problemId)
    })
      .select('+input +expectedOutput')
      .sort({ orderIndex: 1 })
      .exec();

    return docs.map((d) => ({
      orderIndex: d.orderIndex,
      input: d.input,
      expectedOutput: d.expectedOutput,
      hidden: d.hidden,
      explanation: d.explanation
    }));
  }

  /**
   * Rejects publishing any problem with 0 test cases or missing license (Phase 4.1 / 4.2).
   */
  async publishProblem(problemId: string): Promise<ProblemDoc> {
    if (!Types.ObjectId.isValid(problemId)) {
      throw new AppError('NOT_FOUND');
    }
    const problem = await ProblemModel.findById(problemId).exec();
    if (!problem) {
      throw new AppError('NOT_FOUND');
    }
    if (!problem.license || problem.license.trim().length < 3) {
      throw new AppError(
        'VALIDATION_FAILED',
        'Problem license metadata is required before publish'
      );
    }
    const tcCount = await TestCaseModel.countDocuments({ problemId: problem._id }).exec();
    if (tcCount === 0) {
      throw new AppError('VALIDATION_FAILED', 'Cannot publish a problem with zero test cases');
    }
    problem.status = 'published';
    await problem.save();
    return problem;
  }

  async findSubmissionByIdempotencyKey(
    userId: string,
    idempotencyKey: string
  ): Promise<SubmissionDoc | null> {
    if (!Types.ObjectId.isValid(userId)) return null;
    return SubmissionModel.findOne({
      userId: new Types.ObjectId(userId),
      idempotencyKey
    }).exec();
  }

  async createSubmission(input: CreateSubmissionRecordInput): Promise<SubmissionDoc> {
    return SubmissionModel.create({
      userId: new Types.ObjectId(input.userId),
      problemId: new Types.ObjectId(input.problemId),
      problemSlug: input.problemSlug,
      problemTitle: input.problemTitle,
      language: input.language,
      code: input.code,
      verdict: input.verdict,
      passedCount: input.passedCount,
      totalCount: input.totalCount,
      failedTestIndex: input.failedTestIndex,
      totalRunMs: input.totalRunMs,
      maxMemoryKb: input.maxMemoryKb,
      compileOutput: input.compileOutput,
      results: input.results,
      idempotencyKey: input.idempotencyKey
    });
  }

  async findOwnedSubmissionById(
    userId: string,
    submissionId: string
  ): Promise<SubmissionDoc | null> {
    if (!Types.ObjectId.isValid(userId) || !Types.ObjectId.isValid(submissionId)) {
      return null;
    }
    return SubmissionModel.findOne({
      _id: new Types.ObjectId(submissionId),
      userId: new Types.ObjectId(userId)
    }).exec();
  }

  async listSubmissionsByUser(
    userId: string,
    filter: { problemSlug?: string; limit: number; cursor?: string }
  ): Promise<{ items: SubmissionDoc[]; nextCursor: string | null }> {
    if (!Types.ObjectId.isValid(userId)) {
      return { items: [], nextCursor: null };
    }
    const query: Record<string, unknown> = { userId: new Types.ObjectId(userId) };
    if (filter.problemSlug) query.problemSlug = filter.problemSlug.toLowerCase();
    if (filter.cursor && Types.ObjectId.isValid(filter.cursor)) {
      query._id = { $lt: new Types.ObjectId(filter.cursor) };
    }

    const docs = await SubmissionModel.find(query)
      .sort({ _id: -1 })
      .limit(filter.limit + 1)
      .exec();

    const hasMore = docs.length > filter.limit;
    const items = hasMore ? docs.slice(0, filter.limit) : docs;
    const last = items[items.length - 1];
    return {
      items,
      nextCursor: hasMore && last ? last._id.toString() : null
    };
  }

  async getUserSubmissionSummary(userId: string): Promise<{
    solvedProblemIds: Set<string>;
    attemptCountByProblemId: Map<string, number>;
    acceptedDates: Date[];
  }> {
    if (!Types.ObjectId.isValid(userId)) {
      return {
        solvedProblemIds: new Set(),
        attemptCountByProblemId: new Map(),
        acceptedDates: []
      };
    }

    const docs = await SubmissionModel.find(
      { userId: new Types.ObjectId(userId) },
      { problemId: 1, verdict: 1, createdAt: 1 }
    )
      .lean()
      .exec();

    const solvedProblemIds = new Set<string>();
    const attemptCountByProblemId = new Map<string, number>();
    const acceptedDates: Date[] = [];

    for (const doc of docs) {
      const pid = doc.problemId.toString();
      attemptCountByProblemId.set(pid, (attemptCountByProblemId.get(pid) ?? 0) + 1);
      if (doc.verdict === 'ACCEPTED') {
        solvedProblemIds.add(pid);
        acceptedDates.push(doc.createdAt);
      }
    }

    return { solvedProblemIds, attemptCountByProblemId, acceptedDates };
  }

  async findDailyRecommendation(
    userId: string,
    localDate: string
  ): Promise<DailyRecommendationDoc | null> {
    if (!Types.ObjectId.isValid(userId)) return null;
    return DailyRecommendationModel.findOne({
      userId: new Types.ObjectId(userId),
      localDate
    }).exec();
  }

  async createDailyRecommendation(
    userId: string,
    localDate: string,
    items: Array<{ problemSlug: string; reason: string }>
  ): Promise<DailyRecommendationDoc> {
    try {
      return await DailyRecommendationModel.create({
        userId: new Types.ObjectId(userId),
        localDate,
        items
      });
    } catch (err) {
      if (
        typeof err === 'object' &&
        err !== null &&
        'code' in err &&
        (err as { code?: unknown }).code === 11000
      ) {
        const existing = await this.findDailyRecommendation(userId, localDate);
        if (existing) return existing;
      }
      throw err;
    }
  }

  async countSubmissionsByUser(userId: string): Promise<number> {
    if (!Types.ObjectId.isValid(userId)) return 0;
    return SubmissionModel.countDocuments({ userId: new Types.ObjectId(userId) }).exec();
  }

  async purgeUserPracticeData(userId: string): Promise<number> {
    if (!Types.ObjectId.isValid(userId)) return 0;
    const oid = new Types.ObjectId(userId);
    const [subsRes, recRes] = await Promise.all([
      SubmissionModel.deleteMany({ userId: oid }).exec(),
      DailyRecommendationModel.deleteMany({ userId: oid }).exec()
    ]);
    return (subsRes.deletedCount ?? 0) + (recRes.deletedCount ?? 0);
  }
}
