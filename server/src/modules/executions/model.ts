import {
  EXECUTION_JOB_STATUSES,
  type ExecutionJobStatus,
  MVP_LANGUAGE_IDS,
  type MvpLanguageId,
  VERDICTS,
  type Verdict
} from '@codeorbit/shared';
import mongoose, { type HydratedDocument, Schema, type Types } from 'mongoose';

const JOB_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

export interface ExecutionJobAttrs {
  userId: Types.ObjectId;
  projectId: Types.ObjectId;
  language: MvpLanguageId;
  entryFile: string;
  stdin: string;
  status: ExecutionJobStatus;
  verdict: Verdict | null;
  stdout: string;
  stderr: string;
  outputTruncated: boolean;
  exitCode: number | null;
  metrics: {
    compileMs: number;
    runMs: number;
    containerStartMs: number;
    memoryKb: number;
  };
  idempotencyKey: string;
  queuedAt: Date;
  startedAt: Date | null;
  finishedAt: Date | null;
  lastHeartbeatAt: Date | null;
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

export type ExecutionJobDoc = HydratedDocument<ExecutionJobAttrs>;

const executionJobSchema = new Schema<ExecutionJobAttrs>(
  {
    userId: { type: Schema.Types.ObjectId, required: true, index: true },
    projectId: { type: Schema.Types.ObjectId, required: true, index: true },
    language: { type: String, enum: MVP_LANGUAGE_IDS, required: true },
    entryFile: { type: String, required: true, maxlength: 512 },
    stdin: { type: String, default: '' },
    status: {
      type: String,
      enum: EXECUTION_JOB_STATUSES,
      default: 'queued',
      required: true
    },
    verdict: {
      type: String,
      enum: [...VERDICTS, null],
      default: null
    },
    stdout: { type: String, default: '' },
    stderr: { type: String, default: '' },
    outputTruncated: { type: Boolean, default: false },
    exitCode: { type: Number, default: null },
    metrics: {
      compileMs: { type: Number, default: 0 },
      runMs: { type: Number, default: 0 },
      containerStartMs: { type: Number, default: 0 },
      memoryKb: { type: Number, default: 0 }
    },
    idempotencyKey: { type: String, required: true, maxlength: 128 },
    queuedAt: { type: Date, default: () => new Date(), required: true },
    startedAt: { type: Date, default: null },
    finishedAt: { type: Date, default: null },
    lastHeartbeatAt: { type: Date, default: null },
    expiresAt: {
      type: Date,
      default: () => new Date(Date.now() + JOB_TTL_MS),
      required: true
    }
  },
  {
    timestamps: true,
    collection: 'executionjobs'
  }
);

executionJobSchema.index({ userId: 1, idempotencyKey: 1 }, { unique: true });
executionJobSchema.index({ userId: 1, _id: -1 });
executionJobSchema.index({ userId: 1, projectId: 1, _id: -1 });
executionJobSchema.index({ status: 1, lastHeartbeatAt: 1 });
executionJobSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const ExecutionJobModel =
  (mongoose.models.ExecutionJob as mongoose.Model<ExecutionJobAttrs> | undefined) ??
  mongoose.model<ExecutionJobAttrs>('ExecutionJob', executionJobSchema);
