import {
  CHECKER_MODES,
  type CheckerMode,
  DSA_DIFFICULTIES,
  DSA_TOPICS,
  type DsaDifficulty,
  type DsaTopic,
  MVP_LANGUAGE_IDS,
  type MvpLanguageId,
  type ProblemHintDto,
  type SubmissionTestResultDto,
  VERDICTS,
  type Verdict
} from '@codeorbit/shared';
import mongoose, { type HydratedDocument, Schema, type Types } from 'mongoose';

export interface ProblemAttrs {
  slug: string;
  title: string;
  topic: DsaTopic;
  difficulty: DsaDifficulty;
  statement: string;
  constraints: string[];
  starterCode: Record<MvpLanguageId, string>;
  hints: ProblemHintDto[];
  editorial: string;
  license: string;
  status: 'draft' | 'published';
  timeLimitSec: number;
  memoryLimitMb: number;
  stopOnFirstFail: boolean;
  checker: {
    mode: CheckerMode;
    floatTolerance?: number;
    specialCheckerCode?: string;
  };
  createdAt: Date;
  updatedAt: Date;
}

export type ProblemDoc = HydratedDocument<ProblemAttrs>;

const problemSchema = new Schema<ProblemAttrs>(
  {
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    topic: { type: String, enum: DSA_TOPICS, required: true, index: true },
    difficulty: { type: String, enum: DSA_DIFFICULTIES, required: true, index: true },
    statement: { type: String, required: true },
    constraints: { type: [String], default: [] },
    starterCode: {
      javascript: { type: String, required: true },
      python: { type: String, required: true },
      java: { type: String, required: true },
      cpp: { type: String, required: true }
    },
    hints: {
      type: [
        {
          level: { type: Number, enum: [1, 2, 3], required: true },
          title: { type: String, required: true },
          text: { type: String, required: true }
        }
      ],
      default: []
    },
    editorial: { type: String, required: true },
    license: { type: String, required: true, trim: true, minlength: 3 },
    status: { type: String, enum: ['draft', 'published'], default: 'published', index: true },
    timeLimitSec: { type: Number, default: 5, min: 1, max: 30 },
    memoryLimitMb: { type: Number, default: 256, min: 64, max: 1024 },
    stopOnFirstFail: { type: Boolean, default: true },
    checker: {
      mode: { type: String, enum: CHECKER_MODES, default: 'exact', required: true },
      floatTolerance: { type: Number, default: 1e-6 },
      specialCheckerCode: { type: String, select: false }
    }
  },
  { timestamps: true, collection: 'problems' }
);

export const ProblemModel =
  (mongoose.models.Problem as mongoose.Model<ProblemAttrs> | undefined) ??
  mongoose.model<ProblemAttrs>('Problem', problemSchema);

/**
 * Hidden test case protection (EC-036 / TC-SEC-P4-01):
 * `input` and `expectedOutput` are marked `select: false` so accidental unprojected
 * queries never leak hidden test data.
 */
export interface TestCaseAttrs {
  problemId: Types.ObjectId;
  orderIndex: number;
  input: string;
  expectedOutput: string;
  hidden: boolean;
  explanation?: string;
  weight: number;
  createdAt: Date;
  updatedAt: Date;
}

export type TestCaseDoc = HydratedDocument<TestCaseAttrs>;

const testCaseSchema = new Schema<TestCaseAttrs>(
  {
    problemId: { type: Schema.Types.ObjectId, required: true, index: true },
    orderIndex: { type: Number, required: true, min: 0 },
    input: { type: String, default: '', select: false },
    expectedOutput: { type: String, default: '', select: false },
    hidden: { type: Boolean, default: false, index: true },
    explanation: { type: String },
    weight: { type: Number, default: 1, min: 1 }
  },
  { timestamps: true, collection: 'testcases' }
);

testCaseSchema.index({ problemId: 1, orderIndex: 1 }, { unique: true });

export const TestCaseModel =
  (mongoose.models.TestCase as mongoose.Model<TestCaseAttrs> | undefined) ??
  mongoose.model<TestCaseAttrs>('TestCase', testCaseSchema);

export interface SubmissionAttrs {
  userId: Types.ObjectId;
  problemId: Types.ObjectId;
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
  createdAt: Date;
  updatedAt: Date;
}

export type SubmissionDoc = HydratedDocument<SubmissionAttrs>;

const submissionSchema = new Schema<SubmissionAttrs>(
  {
    userId: { type: Schema.Types.ObjectId, required: true, index: true },
    problemId: { type: Schema.Types.ObjectId, required: true, index: true },
    problemSlug: { type: String, required: true, index: true },
    problemTitle: { type: String, required: true },
    language: { type: String, enum: MVP_LANGUAGE_IDS, required: true },
    code: { type: String, required: true },
    verdict: { type: String, enum: VERDICTS, required: true, index: true },
    passedCount: { type: Number, required: true, min: 0 },
    totalCount: { type: Number, required: true, min: 1 },
    failedTestIndex: { type: Number, default: null },
    totalRunMs: { type: Number, default: 0 },
    maxMemoryKb: { type: Number, default: 0 },
    compileOutput: { type: String, default: '' },
    results: {
      type: [
        {
          testIndex: { type: Number, required: true },
          hidden: { type: Boolean, required: true },
          verdict: { type: String, enum: VERDICTS, required: true },
          runMs: { type: Number, default: 0 },
          input: { type: String },
          actualOutput: { type: String },
          expectedOutput: { type: String },
          stderr: { type: String }
        }
      ],
      default: []
    },
    idempotencyKey: { type: String, required: true, maxlength: 128 }
  },
  { timestamps: true, collection: 'submissions' }
);

submissionSchema.index({ userId: 1, idempotencyKey: 1 }, { unique: true });
submissionSchema.index({ userId: 1, _id: -1 });
submissionSchema.index({ userId: 1, problemId: 1, verdict: 1 });

export const SubmissionModel =
  (mongoose.models.Submission as mongoose.Model<SubmissionAttrs> | undefined) ??
  mongoose.model<SubmissionAttrs>('Submission', submissionSchema);

export interface DailyRecommendationAttrs {
  userId: Types.ObjectId;
  localDate: string; // YYYY-MM-DD in user's IANA timezone
  items: Array<{ problemSlug: string; reason: string }>;
  createdAt: Date;
  updatedAt: Date;
}

export type DailyRecommendationDoc = HydratedDocument<DailyRecommendationAttrs>;

const dailyRecommendationSchema = new Schema<DailyRecommendationAttrs>(
  {
    userId: { type: Schema.Types.ObjectId, required: true },
    localDate: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    items: {
      type: [
        {
          problemSlug: { type: String, required: true },
          reason: { type: String, required: true }
        }
      ],
      default: []
    }
  },
  { timestamps: true, collection: 'dailyrecommendations' }
);

dailyRecommendationSchema.index({ userId: 1, localDate: 1 }, { unique: true });

export const DailyRecommendationModel =
  (mongoose.models.DailyRecommendation as mongoose.Model<DailyRecommendationAttrs> | undefined) ??
  mongoose.model<DailyRecommendationAttrs>('DailyRecommendation', dailyRecommendationSchema);
